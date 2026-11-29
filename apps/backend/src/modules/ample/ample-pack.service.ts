import { BadRequestException, HttpException, Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '@/database/supabase.service';
import { AmpleService } from './ample.service';
import { AmpleCompanionService } from './ample-companion.service';

/** Payments totalling this much (USD), made on or after the offer start, earn a pack. */
const MIN_PAYMENT_USD = 10;
const PACK_OFFER_START = '2026-11-24T00:00:00.000Z';

/**
 * Ample packs (https://api.ample.money/v1, "Ample packs"). One pack per user, ever, earned by paying
 * $10 in total. Packs live on the EVM side (the user's Earn account on
 * Base, partner user id `evm:<privy id>`), because the bonus only counts if new money is deposited there before the deadline.
 *
 * Opening needs the `packs` scope. The pack id is always checked against what Ample itself issues to this user, never trusted
 * from the request.
 */
@Injectable()
export class AmplePackService {
  private readonly logger = new Logger(AmplePackService.name);

  constructor(
    private readonly ample: AmpleService,
    private readonly companion: AmpleCompanionService,
    private readonly supabase: SupabaseService,
  ) {}

  private key(userId: string) { return `evm:${userId}`; }
  private read(userId: string) { return { kind: 'session' as const, userId: this.key(userId), scopes: ['read'] }; }
  private packs(userId: string) { return { kind: 'session' as const, userId: this.key(userId), scopes: ['read', 'packs'] }; }

  /** Payments made since the offer started add up toward $10. Earlier payments never count. `id` is set once $10 is reached. */
  private async paymentState(userId: string): Promise<{ id: string | null; totalUsd: number }> {
    // Some send flows only fill `created_by` (sender_user_id stays empty), so match either. `created_by` only counts for money the
    // person sent (direction from_sender), never a request they created. IN_FLIGHT and PRIVATE_TRANSFER_PENDING are private sends whose
    // sender leg is already paid, and they never get a paid_at.
    const uid = userId.replace(/[^A-Za-z0-9:_-]/g, '');
    const { data } = await this.supabase.getClient().from('payments').select('id, status, amount, created_at')
      .or(`sender_user_id.eq.${uid},and(created_by.eq.${uid},direction.eq.from_sender)`)
      .eq('is_devnet', false).in('status', ['SUCCESS', 'PRIVATE_TRANSFER_PENDING', 'IN_FLIGHT'])
      .gte('created_at', PACK_OFFER_START).order('created_at', { ascending: true }).limit(500);
    let total = 0;
    let id: string | null = null;
    for (const p of data ?? []) {
      total += Number(p.amount) || 0;
      if (!id && total >= MIN_PAYMENT_USD) id = String(p.id);
    }
    return { id, totalUsd: total };
  }

  private closedCache = { at: 0, closed: false };

  /**
   * Ample has no "is the campaign open" call, only the state carried on an issued pack. Read it from the newest pack among our most
   * recently linked users (cached 5 minutes), so nobody is asked to pay $10 for a pack that cannot be opened. Unknown counts as open.
   */
  private async campaignClosed(): Promise<boolean> {
    if (Date.now() - this.closedCache.at < 5 * 60_000) return this.closedCache.closed;
    this.closedCache.at = Date.now(); // one probe at a time, others use the last answer
    try {
      const { data } = await this.supabase.getClient().from('ample_companions').select('user_id').order('created_at', { ascending: false }).limit(8);
      const lists = await Promise.all((data ?? []).map((r: any) => this.ownPacks(String(r.user_id)).catch(() => [] as any[])));
      const newest = lists.flat().sort((a, b) => String(b.issuedAt ?? b.createdAt ?? '').localeCompare(String(a.issuedAt ?? a.createdAt ?? '')))[0];
      if (newest) this.closedCache.closed = String(newest.lineup?.state ?? '') === 'CLOSED';
    } catch (e: any) {
      this.logger.warn(`campaign state probe failed: ${e?.message ?? e}`);
    }
    return this.closedCache.closed;
  }

  /**
   * Ample's live pack is nested: `lineup.rewards` (what a pack can hold) and, once opened, `receipt` (what was rolled, the deposit
   * still needed, the deadline). The page reads a flat shape, so flatten it here. Unknown receipt states are logged so new ones show up.
   */
  private normalize(raw: any): any {
    if (!raw || typeof raw !== 'object') return raw;
    const r = raw.receipt ?? null;
    const rw = r?.reward ?? null;
    const rewards: any[] = Array.isArray(raw.lineup?.rewards) ? raw.lineup.rewards : [];
    const bonusAmounts = rewards.filter((x) => String(x?.kind) === 'BONUS').map((x) => Number(x.amountUsd)).filter((n) => Number.isFinite(n));
    const lowest = rewards.map((x) => Number(x.minDepositUsd)).filter((n) => Number.isFinite(n));
    const minDep = Number(rw?.minDepositUsd ?? (lowest.length ? Math.min(...lowest) : raw.minDepositUsd ?? 0)) || 0;
    const needed = r?.depositNeededUsd != null ? Number(r.depositNeededUsd) : minDep;
    const state = String(r?.state ?? '');
    let status = String(raw.status ?? '');
    if (status === 'OPENED' && state) {
      if (/UNLOCK|COMPLETE|SETTLED|FULFIL|DELIVER|WON|READY/i.test(state)) status = 'UNLOCKED';
      else if (/EXPIRE|LOST|FAIL|CANCEL/i.test(state)) status = 'EXPIRED';
      else if (state !== 'DEPOSIT_REQUIRED') this.logger.log(`unrecognised pack receipt state: ${state}`);
    }
    const isBonus = String(rw?.kind ?? '') === 'BONUS';
    return {
      ...raw,
      status,
      // An unopened pack cannot be opened while its campaign is closed. It is kept for if Ample opens it again.
      paused: status === 'UNOPENED' && String(raw.lineup?.state ?? '') === 'CLOSED',
      reward: rw,
      receiptState: state || null,
      // A BONUS reward is worth `amountUsd` in bonus tickets (the lineup is 10, 25, 50, 150).
      bonusTickets: raw.bonusTickets ?? (isBonus && Number.isFinite(Number(rw?.amountUsd)) ? Number(rw.amountUsd) : null),
      bonusTicketsRange: raw.bonusTicketsRange ?? (bonusAmounts.length ? { min: Math.min(...bonusAmounts), max: Math.max(...bonusAmounts) } : undefined),
      minDepositUsd: minDep,
      withdrawnBeforeOpenUsd: raw.withdrawnBeforeOpenUsd ?? Math.max(0, Math.round((needed - minDep) * 100) / 100),
      depositedUsd: raw.depositedUsd ?? r?.depositedUsd ?? null,
      fundingDeadline: raw.fundingDeadline ?? r?.fundingDeadline ?? null,
      drawEndsAt: raw.drawEndsAt ?? r?.drawEndsAt ?? null,
    };
  }

  /** The user's packs from us, newest first (Ample's order). */
  private async ownPacks(userId: string): Promise<any[]> {
    const r = await this.ample.request('GET', '/me/packs', this.read(userId), { query: { limit: '100' } });
    return Array.isArray(r?.data) ? r.data : [];
  }

  private issue(userId: string, reference: string) {
    return this.ample.request('POST', `/users/${encodeURIComponent(this.key(userId))}/packs`, { kind: 'key' }, { body: { reference } });
  }

  /** The caller's pack for their first payment, issued on first call. { eligible:false } until a payment confirms or while Ample has no campaign. */
  async myPack(userId: string): Promise<{ eligible: boolean; pack: any | null; reason?: string; progressUsd?: number; requiredUsd?: number }> {
    if (!this.ample.isEnabled()) return { eligible: false, pack: null };
    const { id: crossed, totalUsd } = await this.paymentState(userId);
    if (!crossed) {
      const reason = (await this.campaignClosed()) ? 'AMPLE_PACK_CAMPAIGN_CLOSED' : undefined;
      return { eligible: false, pack: null, reason, progressUsd: Math.min(totalUsd, MIN_PAYMENT_USD), requiredUsd: MIN_PAYMENT_USD };
    }
    try {
      let own: any[];
      try {
        own = await this.ownPacks(userId);
      } catch (e: any) {
        if (e?.getResponse?.()?.code !== 'AMPLE_USER_NOT_LINKED') throw e;
        // First time on Ample: set up and link the person's Earn account on Base (no signature from them, gas is sponsored).
        await this.companion.ready(userId);
        own = await this.ownPacks(userId);
      }
      // One pack per user: the first one they were ever given is theirs. Only someone with none is issued one, under a reference
      // that is fixed per user, so asking twice can never create a second.
      const issued = own.length ? own[own.length - 1] : await this.issue(userId, `loofta-${userId.replace(/[^A-Za-z0-9]/g, '-')}`);
      const id = String(issued?.id ?? '');
      const detail = id ? await this.ample.request('GET', `/me/packs/${encodeURIComponent(id)}`, this.read(userId)).catch(() => issued) : issued;
      return { eligible: true, pack: this.normalize(detail ?? issued) };
    } catch (e: any) {
      const code = e?.getResponse?.()?.code as string | undefined;
      if (code?.startsWith('AMPLE_PACK_')) return { eligible: false, pack: null, reason: code, progressUsd: Math.min(totalUsd, MIN_PAYMENT_USD), requiredUsd: MIN_PAYMENT_USD };
      this.logger.warn(`pack lookup failed for ${userId}: ${e?.message ?? e}`);
      throw e;
    }
  }

  /** Packs being opened right now, so a double click or two tabs can never open one pack twice. */
  private readonly opening = new Set<string>();

  /** One rip per pack. A pack that is already opened is returned as it is, Ample is not asked to open it again. */
  async openPack(userId: string, packId: string): Promise<any> {
    const mine = await this.myPack(userId);
    if (!mine.eligible || !mine.pack || String(mine.pack.id) !== packId) throw new BadRequestException('That pack is not yours');
    if (String(mine.pack.status) !== 'UNOPENED') return mine.pack;
    if (this.opening.has(packId)) throw new BadRequestException('This pack is already being opened');
    this.opening.add(packId);
    try {
      return this.normalize(await this.ample.request('POST', `/me/packs/${encodeURIComponent(packId)}/open`, this.packs(userId), { body: {} }));
    } finally {
      this.opening.delete(packId);
    }
  }
}
