"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PackFacts } from "@/components/ample-pack/PackFacts";
import { AmplePackInfoDialog } from "@/components/ample-pack/AmplePackInfoDialog";
import { prizeOf } from "@/components/ample-pack/prizes";

const MONO = "var(--font-home-mono), 'JetBrains Mono', monospace";

type PackResp = { eligible: boolean; pack: Record<string, any> | null; reason?: string; progressUsd?: number; requiredUsd?: number };

/** Small green Ample pack. Grey and blurred while locked, sharp once the pack is earned. */
function MiniPack({ locked }: { locked: boolean }) {
  return (
    <svg viewBox="0 0 100 140" width={84} height={118} aria-hidden style={{ flex: "none", transform: "rotate(-6deg)", filter: locked ? "grayscale(1) blur(2.5px) brightness(.8)" : "drop-shadow(0 10px 16px rgba(30,160,100,.5))", transition: "filter .4s" }}>
      <defs>
        <linearGradient id="amp-mini" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#35C487" /><stop offset=".6" stopColor="#1B9E64" /><stop offset="1" stopColor="#0E6E48" /></linearGradient>
        <linearGradient id="amp-orb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4FB88A" /><stop offset="1" stopColor="#14925E" /></linearGradient>
        <clipPath id="amp-clip"><rect x="4" y="4" width="92" height="132" rx="9" /></clipPath>
      </defs>
      <rect x="4" y="4" width="92" height="132" rx="9" fill="url(#amp-mini)" />
      <g clipPath="url(#amp-clip)">
        {[18, 28, 38, 48, 58, 68].map((r) => <circle key={r} cx="50" cy="78" r={r} fill="none" stroke="#fff" strokeOpacity=".1" strokeWidth="3" />)}
        <rect x="4" y="4" width="92" height="12" fill="#fff" opacity=".16" />
        <rect x="4" y="124" width="92" height="12" fill="#fff" opacity=".16" />
        {Array.from({ length: 23 }).map((_, i) => (<g key={i}><rect x={6 + i * 4} y="4" width="2" height="12" fill="#fff" opacity=".35" /><rect x={6 + i * 4} y="124" width="2" height="12" fill="#fff" opacity=".35" /></g>))}
        <rect x="18" y="4" width="14" height="132" fill="#fff" opacity=".1" transform="skewX(-10)" />
      </g>
      <text x="50" y="42" textAnchor="middle" fontSize="16" fontWeight="900" fill="#fff" fontFamily="system-ui,sans-serif" letterSpacing="-0.5" fontStyle="italic">AMPLE</text>
      <circle cx="50" cy="78" r="23" fill="#fff" />
      <circle cx="58" cy="75" r="10" fill="url(#amp-orb)" /><circle cx="45" cy="81" r="6.5" fill="#5DBB93" /><circle cx="37" cy="84" r="3.6" fill="#6FC59E" />
      <text x="50" y="114" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#fff" fontFamily="system-ui,sans-serif" letterSpacing="2.2">FREE PACK</text>
    </svg>
  );
}

/** Home card: the free Ample pack offer. Locked with a progress bar until $10 of payments, then rip it, then unlock it with a deposit. */
export function AmplePackCard({ userId, getAccessToken, demoPack }: { userId?: string; getAccessToken: () => Promise<string | null>; demoPack?: PackResp }) {
  const [infoOpen, setInfoOpen] = useState(false);
  const q = useQuery({
    queryKey: ["ample-pack", userId],
    enabled: !!userId && !demoPack,
    retry: 0,
    staleTime: 5_000,
    // Paint the last known state at once, so a return visit never flashes "0% paid" while loading.
    placeholderData: () => {
      try { const v = userId ? localStorage.getItem(`ample-pack:${userId}`) : null; return v ? (JSON.parse(v) as PackResp) : undefined; } catch { return undefined; }
    },
    refetchOnWindowFocus: true,
    // Fast while they are waiting for a payment to count or the campaign to start, slow once it is in their hands.
    refetchInterval: (query) => {
      const x = query.state.data as PackResp | undefined;
      return x?.eligible && x.pack ? 60_000 : 6_000;
    },
    queryFn: async () => {
      const token = await getAccessToken().catch(() => null);
      const r = await fetch("/api/ample-pack", { headers: token ? { authorization: `Bearer ${token}` } : {}, cache: "no-store" });
      if (!r.ok) throw new Error("pack");
      return (await r.json()) as PackResp;
    },
  });

  useEffect(() => {
    if (!userId || !q.data || q.isPlaceholderData) return;
    try { localStorage.setItem(`ample-pack:${userId}`, JSON.stringify(q.data)); } catch { /* private mode */ }
  }, [userId, q.data, q.isPlaceholderData]);

  const d = demoPack ?? q.data;
  const checking = !d && !q.isError; // nothing known yet: say so, never show an unpaid state we have not checked
  const p = d?.pack;
  const st = String(p?.status ?? "");
  // Shown while loading or if the lookup fails, so the offer is never invisible. Only an explicit "no campaign" or a finished pack hides it.
  // Paid $10 but Ample has not switched the campaign on yet: keep the card, say the pack is being prepared. Any other reason hides it.
  // Closed campaign: hidden from people who have not paid, shown as paused to those who have.
  const settingUp = d?.reason === "AMPLE_PACK_PREPARING";
  const preparing = settingUp || d?.reason === "AMPLE_PACK_NO_CAMPAIGN" || (d?.reason === "AMPLE_PACK_CAMPAIGN_CLOSED" && (d.progressUsd ?? 0) >= (d.requiredUsd ?? 10));
  if (d && d.reason && !preparing) return null;
  const paused = !!p?.paused || (preparing && d?.reason === "AMPLE_PACK_CAMPAIGN_CLOSED");
  const drawOver = p?.drawEndsAt && new Date(String(p.drawEndsAt)).getTime() < Date.now();
  // Stays on the home screen from the rip until the campaign ends (the bonus draw has finished).
  if (d?.eligible && (!p || !["UNOPENED", "OPENED", "UNLOCKED", "EXPIRED"].includes(st) || (st !== "OPENED" && drawOver && (st === "EXPIRED" || p?.reward?.kind === "BONUS" || !p?.reward)))) return null;

  const locked = !d?.eligible;
  const unlocked = st === "UNLOCKED";
  const expired = st === "EXPIRED";
  const deposited = Number(p?.depositedUsd ?? 0);
  const depNeed = Number(p?.minDepositUsd ?? 0) + Number(p?.withdrawnBeforeOpenUsd ?? 0);
  const depPct = unlocked ? 100 : depNeed > 0 ? Math.min(100, Math.round((deposited / depNeed) * 100)) : 0;
  const fd = (v: unknown) => { try { return new Date(String(v)).toLocaleDateString(undefined, { month: "short", day: "numeric" }); } catch { return ""; } };
  const need = d?.requiredUsd ?? 10;
  const done = Math.min(d?.progressUsd ?? 0, need);
  const pct = Math.round((done / need) * 100);

  const won = prizeOf(p);
  const tickets = !won || won.type === "tickets";
  const prize = won?.title ?? "prize";
  const paidUp = (d?.progressUsd ?? 0) >= need;
  const title = checking ? "FREE Ample pack" : settingUp ? "Payment received" : paused ? "Pack campaign paused" : preparing && paidUp ? "Your free Ample pack is coming" : unlocked ? (p?.reward?.kind === "BONUS" ? "Your bonus tickets are in" : "Your gift is on the way") : expired ? "Ample pack expired" : st === "OPENED" ? "Unlock your Ample pack" : "FREE Ample pack";
  const sub = checking ? "Checking your payments..."
    : settingUp ? "Your $10 is in. Setting up your pack, this can take up to a minute."
    : paused ? "Your pack is saved. You can rip it when the campaign opens again."
    : preparing && paidUp ? "Your $10 is in. Your pack is being prepared, it will be ready to rip here soon."
    : locked ? `Pay $${need} in total to rip it.`
    : unlocked ? (tickets ? `Your ${prize} count in the draw ending ${fd(p?.drawEndsAt)}. Keep your deposit in until then.` : `You won: ${prize}. Keep your deposit in until it is delivered.`)
    : expired ? "The deposit window passed, so this prize will not count."
    : st === "OPENED" ? `Deposit $${depNeed.toFixed(2)} into Earn${p?.fundingDeadline ? ` by ${fd(p.fundingDeadline)}` : ""} to unlock your ${prize}.${Number(p?.withdrawnBeforeOpenUsd) > 0 ? ` That is $${Number(p?.minDepositUsd).toFixed(2)} plus $${Number(p?.withdrawnBeforeOpenUsd).toFixed(2)} you took out of Earn recently.` : ""}`
    : "Rip it open to see your prize.";
  const cta = checking || paused || (preparing && paidUp) ? "" : locked ? "Send to unlock" : st === "OPENED" ? "Add to Earn" : unlocked || expired ? "See your pack" : "Rip your pack";
  const href = locked ? "/app/send" : st === "OPENED" ? "/app/stake" : "/app/pack";
  const showDeposit = st === "OPENED" || unlocked;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px 18px", borderRadius: 24, background: "linear-gradient(135deg,rgba(47,122,82,.22),rgba(22,26,24,.9))", border: "1px solid rgba(92,196,140,.28)" }}>
      <div style={{ position: "relative", flex: "none" }}>
        <MiniPack locked={locked} />
        {locked && !checking && <span style={{ position: "absolute", left: 6, bottom: 2, fontFamily: MONO, fontSize: 12, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: "#0E1411", border: "1px solid rgba(92,196,140,.4)", color: "#E8F5EE" }}>{pct}%</span>}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0, flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontWeight: 800, fontSize: 19, letterSpacing: "-0.02em" }}>{title}</span>
            <button type="button" onClick={() => setInfoOpen(true)} aria-label="What is in the pack" style={{ cursor: "pointer", flex: "none", width: 22, height: 22, borderRadius: "50%", border: "1px solid rgba(255,255,255,.35)", background: "transparent", color: "#C9D6CE", fontSize: 13, fontWeight: 800, lineHeight: 1 }}>i</button>
          </span>
          <span style={{ fontSize: 15, color: "#B7C4BC" }}>{sub}</span>
        </div>
        {(locked || st === "UNOPENED") && <PackFacts className="text-[15px] text-[#B7C4BC]" />}
        {locked && !checking && (
          <>
            <div style={{ height: 8, borderRadius: 999, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
              <div style={{ width: `${Math.max(pct, done > 0 ? 4 : 0)}%`, height: "100%", borderRadius: 999, background: "linear-gradient(90deg,#3FA874,#7BE0A8)", transition: "width .7s ease" }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: MONO, fontSize: 13, color: "#9AA8A0" }}>
              <span>${done.toFixed(2)}</span>
              <span>${need.toFixed(2)}</span>
            </div>
          </>
        )}
        {showDeposit && (
          <>
            <div style={{ height: 8, borderRadius: 999, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
              <div style={{ width: `${Math.max(depPct, deposited > 0 ? 4 : 0)}%`, height: "100%", borderRadius: 999, background: unlocked ? "linear-gradient(90deg,#7BE0A8,#D6FFE6)" : "linear-gradient(90deg,#3FA874,#7BE0A8)", transition: "width .7s ease" }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: MONO, fontSize: 13, color: "#9AA8A0" }}>
              <span>{unlocked ? "Deposit counted" : `$${deposited.toFixed(2)} counted`}</span>
              <span>{unlocked ? (p?.reward?.kind === "BONUS" ? "In the draw" : "On the way") : `$${depNeed.toFixed(2)}`}</span>
            </div>
          </>
        )}
        <style>{`
          .amp-cta{position:relative;overflow:hidden;display:block;text-align:center;padding:13px 12px;border-radius:14px;background:linear-gradient(90deg,#FF4A26,#F5B70C);color:#1a0a05;font-weight:800;font-size:16px;box-shadow:0 6px 18px rgba(255,90,30,.25);transition:transform .18s ease,box-shadow .18s ease,filter .18s ease}
          .amp-cta::after{content:"";position:absolute;top:0;left:-60%;width:40%;height:100%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);transform:skewX(-20deg);transition:left .55s ease}
          .amp-cta:hover{transform:translateY(-2px) scale(1.02);box-shadow:0 12px 30px rgba(255,120,30,.5);filter:brightness(1.08)}
          .amp-cta:hover::after{left:130%}
          .amp-cta:active{transform:translateY(0) scale(.98)}
          @media (prefers-reduced-motion:reduce){.amp-cta,.amp-cta::after{transition:none}}
        `}</style>
        {cta && <Link href={href} className="amp-cta">{cta}</Link>}
      </div>
      <AmplePackInfoDialog open={infoOpen} onOpenChange={setInfoOpen} />
    </div>
  );
}
