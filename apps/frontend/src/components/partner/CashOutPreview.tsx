"use client";

import { useEffect, useState } from "react";
import { feeFor } from "@/app/partner-tutorial/setup-shared";
import { WithdrawPage, type WithdrawView } from "@/app/partner-tutorial/WithdrawPage";
import { usePartnerApi } from "./usePartnerApi";

type Look = {
  name?: string;
  logo_url?: string | null;
  fee_fixed_usd?: number | string;
  fee_percent_bps?: number | string;
  disabled_withdraw_methods?: string[] | null;
};

const SAMPLE_USD = 400;
const ALL = ["usdc", "token", "bank", "p2p"];
const STEPS: Array<{ view: WithdrawView; label: string }> = [
  { view: "list", label: "1. Pick how to receive" },
  { view: "usdc", label: "2. Check fees and confirm" },
  { view: "sent", label: "3. Done" },
];

/** The sample withdraw page takes the name, fees and routes from the link, so it looks like yours with a $400 payout. */
export function cashOutDemoLink(look: Look = {}): string {
  const q = new URLSearchParams({ orgId: "demo", prize: String(SAMPLE_USD) });
  if (look.name) q.set("name", look.name);
  if (look.fee_fixed_usd !== undefined) q.set("fee", String(Number(look.fee_fixed_usd)));
  if (look.fee_percent_bps !== undefined) q.set("pct", String(Number(look.fee_percent_bps) / 100));
  const off = look.disabled_withdraw_methods ?? [];
  if (off.length) q.set("methods", ALL.filter((m) => !off.includes(m)).join(","));
  return `https://pay.loofta.com/withdraw?${q.toString()}`;
}

/** What a recipient sees when they cash out, clickable right here with no sign-in, plus the direct link to the full sample page. */
export function CashOutPreview({ orgId }: { orgId?: string }) {
  const call = usePartnerApi();
  const [look, setLook] = useState<Look>({});
  const [view, setView] = useState<WithdrawView>("list");
  const [group, setGroup] = useState<"crypto" | "cash">("crypto");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!orgId) return;
    call<Look>(`partners/${encodeURIComponent(orgId)}`).then(setLook).catch(() => undefined);
  }, [call, orgId]);

  const enabled = ALL.filter((m) => !look.disabled_withdraw_methods?.includes(m));
  const steps = enabled.includes("usdc") ? STEPS : STEPS.slice(0, 1);
  const shownView = steps.some((s) => s.view === view) ? view : "list";
  const setup = { fee: Number(look.fee_fixed_usd ?? 0.25), pct: Number(look.fee_percent_bps ?? 100) / 100 };
  // Your fee plus Loofta's $0.05 and 0.3%, shown as one amount like the live page.
  const fee = feeFor(setup, SAMPLE_USD) + 0.05 + SAMPLE_USD * 0.003;
  const link = cashOutDemoLink(look);

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-[15px] leading-[1.6] text-[#4F4F57]">
        This is what your recipient sees after opening the email, with a sample ${SAMPLE_USD} payout. Click through it. Nothing is sent.
      </p>

      <div className="flex flex-wrap gap-1.5">
        {steps.map((s) => (
          <button
            key={s.view}
            type="button"
            onClick={() => setView(s.view)}
            className={`rounded-full px-3.5 py-2 text-[14px] ${shownView === s.view ? "bg-[#1D1D1F] font-semibold text-white" : "bg-[#F2F2F4] text-[#4F4F57] hover:bg-[#E8E8ED]"}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="w-full max-w-[480px] self-center">
        <WithdrawPage
          brand={look.name || "Acme"}
          logo="ring"
          logoUrl={orgId ? look.logo_url ?? null : undefined}
          amount={SAMPLE_USD}
          fee={fee}
          view={shownView}
          enabled={enabled}
          group={group}
          onGroup={setGroup}
          onPick={(id) => { if (id === "usdc") setView("usdc"); else window.open(link, "_blank", "noopener,noreferrer"); }}
          onBack={() => setView("list")}
          onConfirm={() => setView("sent")}
          wallet={shownView === "usdc" ? "7xKQ4tPz9mVd2cYhRb8LwNfA3sUeJgX6qTn1oZk9fKp" : ""}
        />
      </div>

      <div className="flex items-center gap-3 rounded-2xl bg-[#F5F5F7] py-2 pl-[18px] pr-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="text-[13px] text-[#86868B]">Direct link to the sample withdraw page</div>
          <a href={link} target="_blank" rel="noopener noreferrer" className="truncate font-mono text-[14px] text-[#E8461A] hover:underline">{link}</a>
        </div>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(link).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          className="min-w-[84px] shrink-0 rounded-xl bg-white px-[18px] py-2.5 text-[14px] font-medium text-[#1D1D1F] shadow-[0_0_0_1px_rgba(0,0,0,0.06)] transition hover:bg-[#FAFAFB]"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="m-0 text-[14px] text-[#86868B]">The full sample page asks for any email to sign in, as a real recipient would.</p>
    </div>
  );
}
