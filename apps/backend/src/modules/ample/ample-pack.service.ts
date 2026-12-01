import { BadRequestException, HttpException, Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '@/database/supabase.service';
import { AmpleService } from './ample.service';
import { AmpleCompanionService } from './ample-companion.service';

/**
 * Payments totalling this much (USD), made on or after the offer start, earn a pack. What counts: payments to a person (username,
 * social handle or email) and payments delivered to a payment app. Sends to a wallet address do not count.
 */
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
    // Payment app sends (Venmo, Revolut...) live in their own table. COMPLETE is only ever set by us, once the money is delivered.
    const { data: apps } = await this.supabase.getClient().from('offramp_requests').select('id, amount_usdc, created_at')
      .eq('user_id', userId).eq('status', 'COMPLETE').gte('created_at', PACK_OFFER_START).limit(500);
    const counted = [...(data ?? []), ...(apps ?? []).map((a: any) => ({ id: a.id, amount: a.amount_usdc, created_at: a.created_at }))];
    let total = 0;
    let id: string | null = null;
    for (const p of counted) {
      total += Number(p.amount) || 0;
      if (!id && total >= MIN_PAYMENT_USD) id = String(p.id);
    }
    return { id, totalUsd: total };
  }

  private closedCache: { at: number; closed: boolean; campaign: string | null } = { at: 0, closed: false, campaign: null };

  /**
   * Ample has no "is the campaign open" call, only the state carried on an issued pack. Read it from the newest pack among our most
   * recently linked users (cached 5 minutes), so nobody is asked to pay $10 for a pack that cannot be opened. Unknown counts as open.
   */
  private async campaignClosed(): Promise<boolean> {
    return (await this.liveCampaign()).closed;
  }

  /** The campaign Ample is issuing packs from now (the newest pack's campaign) and whether it is closed. Cached 5 minutes. */
  private async liveCampaign(): Promise<{ closed: boolean; campaign: string | null }> {
    if (Date.now() - this.closedCache.at < 5 * 60_000) return this.closedCache;
    this.closedCache.at = Date.now(); // one probe at a time, others use the last answer
    try {
      const { data } = await this.supabase.getClient().from('ample_companions').select('user_id').order('created_at', { ascending: false }).limit(8);
      const lists = await Promise.all((data ?? []).map((r: any) => this.ownPacks(String(r.user_id)).catch(() => [] as any[])));
      const newest = lists.flat().sort((a, b) => String(b.issuedAt ?? b.createdAt ?? '').localeCompare(String(a.issuedAt ?? a.createdAt ?? '')))[0];
      if (newest) {
        this.closedCache.closed = String(newest.lineup?.state ?? '') === 'CLOSED';
        this.closedCache.campaign = newest.campaign ? String(newest.campaign) : null;
      }
    } catch (e: any) {
      this.logger.warn(`campaign state probe failed: ${e?.message ?? e}`);
    }
    return this.closedCache;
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
      // ACTIVE is Ample's state once the deposit is in and the bonus counts.
      if (state === 'ACTIVE' || /UNLOCK|COMPLETE|SETTLED|FULFIL|DELIVER|WON|READY/i.test(state)) status = 'UNLOCKED';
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
        // First time on Ample: their Earn account has to be created and linked first, which takes a while. Do it in the background
        // and answer now, so the app can show the payment as received straight away.
        this.setUp(userId);
        return { eligible: false, pack: null, reason: 'AMPLE_PACK_PREPARING', progressUsd: MIN_PAYMENT_USD, requiredUsd: MIN_PAYMENT_USD };
      }
      const issued = await this.pickPack(userId, own);
      const id = String(issued?.id ?? '');
      const detail = id ? await this.ample.request('GET', `/me/packs/${encodeURIComponent(id)}`, this.read(userId)).catch(() => issued) : issued;
      const pack = this.normalize(detail ?? issued);
      void this.record(userId, pack);
      return { eligible: true, pack };
    } catch (e: any) {
      const code = e?.getResponse?.()?.code as string | undefined;
      void this.recordError(`none:${userId}`, userId, e);
      if (code?.startsWith('AMPLE_PACK_')) return { eligible: false, pack: null, reason: code, progressUsd: Math.min(totalUsd, MIN_PAYMENT_USD), requiredUsd: MIN_PAYMENT_USD };
      this.logger.warn(`pack lookup failed for ${userId}: ${e?.message ?? e}`);
      throw e;
    }
  }

  /** When issuing a pack for the live campaign last failed for a user, so it is not retried on every poll. */
  private readonly reissueFailed = new Map<string, number>();

  /**
   * One pack per user per campaign. Someone with none is issued one under a fixed reference, so asking twice can never create a
   * second. A pack from an earlier or test campaign does not stand in for the live one: if they hold only those, and the live
   * campaign is open, they get their own pack in it, under a reference that names the campaign (so, again, only ever one).
   */
  private async pickPack(userId: string, own: any[]): Promise<any> {
    const oldest = (l: any[]) => l[l.length - 1]; // Ample lists newest first
    if (!own.length) return this.issue(userId, this.reference(userId));
    const live = await this.liveCampaign();
    const inLive = live.campaign ? own.filter((x) => String(x.campaign) === live.campaign) : [];
    if (inLive.length) return oldest(inLive);
    if (live.campaign && !live.closed) {
      const failedAt = this.reissueFailed.get(userId);
      if (!failedAt || Date.now() - failedAt > 60_000) {
        try {
          return await this.issue(userId, `${this.reference(userId)}-${live.campaign.replace(/[^A-Za-z0-9]/g, '-')}`);
        } catch (e: any) {
          this.reissueFailed.set(userId, Date.now());
          this.logger.warn(`no pack in ${live.campaign} for ${userId}: ${e?.getResponse?.()?.code ?? e?.message ?? e}`);
          await this.recordError(`none:${userId}`, userId, e);
        }
      }
    }
    return oldest(own);
  }

  private reference(userId: string) { return `loofta-${userId.replace(/[^A-Za-z0-9]/g, '-')}`; }

  /** Accounts being set up right now (value 0), or the time of the last failed try, so retries are spaced out. */
  private readonly settingUp = new Map<string, number>();

  /** Creates and links the person's Earn account on Base (no signature from them, gas is sponsored), then issues their one pack. */
  private setUp(userId: string): void {
    const last = this.settingUp.get(userId);
    if (last === 0 || (last && Date.now() - last < 30_000)) return;
    this.settingUp.set(userId, 0);
    void (async () => {
      try {
        await this.companion.ready(userId);
        if (!(await this.ownPacks(userId)).length) await this.issue(userId, this.reference(userId));
        this.settingUp.delete(userId);
      } catch (e: any) {
        this.settingUp.set(userId, Date.now());
        this.logger.warn(`pack setup failed for ${userId}: ${e?.message ?? e}`);
        await this.recordError(`none:${userId}`, userId, e);
      }
    })();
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
      const opened = this.normalize(await this.ample.request('POST', `/me/packs/${encodeURIComponent(packId)}/open`, this.packs(userId), { body: {} }));
      // The open response may leave out fields the pack already had (campaign, lineup), keep those.
      // A successful open clears any earlier error.
      if (await this.record(userId, { ...mine.pack, ...opened, id: packId })) {
        void this.supabase.getClient().from('ample_packs').update({ last_error: null, last_error_at: null }).eq('pack_id', packId).then(() => undefined, () => undefined);
      }
      return opened;
    } catch (e: any) {
      await this.recordError(packId, userId, e);
      throw e;
    } finally {
      this.opening.delete(packId);
    }
  }

  /** Last row written per pack, so the frequent polling does not rewrite an unchanged row. */
  private readonly written = new Map<string, string>();

  /** Copies a pack into our own table for admin. Never throws: bookkeeping must not break the user's pack. */
  private async record(userId: string, p: any): Promise<boolean> {
    const id = String(p?.id ?? '');
    if (!id) return false;
    const rw = p.reward ?? p.receipt?.reward ?? null;
    const num = (v: unknown) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
    const row = {
      pack_id: id,
      user_id: userId,
      campaign: p.campaign ?? null,
      campaign_state: p.lineup?.state ?? null,
      status: String(p.status ?? 'UNKNOWN'),
      receipt_state: p.receiptState ?? p.receipt?.state ?? null,
      reward_id: rw?.id ?? null,
      reward_kind: rw?.kind ?? null,
      reward_name: rw?.displayName ?? null,
      reward_amount_usd: num(rw?.amountUsd),
      min_deposit_usd: num(p.minDepositUsd),
      deposit_needed_usd: num(p.receipt?.depositNeededUsd),
      deposited_usd: num(p.depositedUsd),
      issued_at: p.issuedAt ?? null,
      opened_at: p.openedAt ?? null,
      funding_deadline: p.fundingDeadline ?? null,
      draw_ends_at: p.drawEndsAt ?? null,
      fulfillment_url: p.receipt?.fulfillmentUrl ?? null,
    };
    const signature = JSON.stringify(row);
    if (this.written.get(id) === signature) return true;
    try {
      const db = this.supabase.getClient();
      const { lineup, ...rest } = p; // the reward list is the same for everyone, not worth storing per row
      const { error } = await db.from('ample_packs').upsert({ ...row, raw: rest, updated_at: new Date().toISOString() }, { onConflict: 'pack_id' });
      if (error) { this.logger.warn(`pack record failed ${id}: ${error.message}`); return false; }
      await db.from('ample_packs').delete().eq('pack_id', `none:${userId}`);
      this.written.set(id, signature);
      return true;
    } catch (e: any) {
      this.logger.warn(`pack record failed ${id}: ${e?.message ?? e}`);
      return false;
    }
  }

  /** Remembers why a pack could not be issued or opened. Never throws. */
  private async recordError(packId: string, userId: string, e: any): Promise<void> {
    try {
      const r = e?.getResponse?.();
      const text = [r?.code, r?.message ?? e?.message, r?.requestId].filter(Boolean).join(' | ').slice(0, 500);
      const db = this.supabase.getClient();
      const at = new Date().toISOString();
      if (packId.startsWith('none:')) {
        const { data } = await db.from('ample_packs').select('pack_id').eq('user_id', userId).neq('pack_id', packId).limit(1);
        // someone who already has a pack gets the error on that pack
        if (data?.length) await db.from('ample_packs').update({ last_error: text, last_error_at: at }).eq('pack_id', data[0].pack_id);
        else await db.from('ample_packs').upsert({ pack_id: packId, user_id: userId, status: 'NO_PACK', last_error: text, last_error_at: at, updated_at: at }, { onConflict: 'pack_id' });
      } else {
        await db.from('ample_packs').update({ last_error: text, last_error_at: at }).eq('pack_id', packId);
      }
    } catch (err: any) {
      this.logger.warn(`pack error record failed: ${err?.message ?? err}`);
    }
  }

  /** Admin: every pack we know of, newest first, with who it belongs to. */
  async adminList() {
    const db = this.supabase.getClient();
    const { data, error } = await db.from('ample_packs').select('*').order('updated_at', { ascending: false }).limit(2000);
    if (error) throw new BadRequestException(`Could not read the pack table (has the ample_packs migration been run?): ${error.message}`);
    const rows = data ?? [];
    const ids = [...new Set(rows.map((r: any) => r.user_id))];
    const names = new Map<string, any>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data: users } = await db.from('users').select('privy_user_id, username, email').in('privy_user_id', ids.slice(i, i + 200));
      for (const u of users ?? []) names.set(u.privy_user_id, u);
    }
    return { packs: rows.map((r: any) => ({ ...r, username: names.get(r.user_id)?.username ?? null, email: names.get(r.user_id)?.email ?? null })) };
  }

  /** Where the last sync stopped, so a large list is covered over several clicks. */
  private syncFrom = 0;

  /**
   * Admin: re-read from Ample the packs of everyone set up on Earn. This picks up deposits made after a user last looked, and packs
   * ripped before we kept this table. Read only on Ample's side: it never issues or opens a pack.
   */
  async adminSync() {
    const db = this.supabase.getClient();
    const userIds: string[] = [];
    for (let from = 0; from < 20_000; from += 1000) {
      const { data, error } = await db.from('ample_companions').select('user_id').order('created_at', { ascending: false }).range(from, from + 999);
      if (error) throw new BadRequestException(`Could not read Earn accounts: ${error.message}`);
      userIds.push(...(data ?? []).map((r: any) => String(r.user_id)));
      if (!data || data.length < 1000) break;
    }
    let packs = 0, failed = 0;
    const deadline = Date.now() + 45_000; // stay inside the request timeout
    let done = 0;
    const start = this.syncFrom < userIds.length ? this.syncFrom : 0;
    for (let i = start; i < userIds.length && Date.now() < deadline; i += 4) {
      const batch = userIds.slice(i, i + 4);
      this.syncFrom = i + batch.length;
      await Promise.all(batch.map(async (userId) => {
        try {
          for (const own of await this.ownPacks(userId)) {
            const detail = await this.ample.request('GET', `/me/packs/${encodeURIComponent(String(own.id))}`, this.read(userId)).catch(() => own);
            if (await this.record(userId, this.normalize(detail ?? own))) packs++; else failed++;
          }
        } catch (e: any) {
          if (e?.getResponse?.()?.code !== 'AMPLE_USER_NOT_LINKED') failed++;
        }
      }));
      done += batch.length;
    }
    return { users: userIds.length, checked: done, packs, failed };
  }
}
