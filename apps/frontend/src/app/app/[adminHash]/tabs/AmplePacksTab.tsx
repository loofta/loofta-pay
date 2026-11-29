"use client";

// Self-contained, same pattern as EarnTab.tsx. Free Ample packs: who has one, what they pulled, deposit progress and errors.

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { Loader2 } from "lucide-react";

interface Pack {
  pack_id: string;
  user_id: string;
  username: string | null;
  email: string | null;
  campaign: string | null;
  campaign_state: string | null;
  status: string;
  receipt_state: string | null;
  reward_id: string | null;
  reward_kind: string | null;
  reward_name: string | null;
  reward_amount_usd: number | null;
  min_deposit_usd: number | null;
  deposit_needed_usd: number | null;
  deposited_usd: number | null;
  issued_at: string | null;
  opened_at: string | null;
  funding_deadline: string | null;
  fulfillment_url: string | null;
  raw: unknown;
  last_error: string | null;
  last_error_at: string | null;
  updated_at: string;
}

const FILTERS = [["all", "All"], ["unopened", "Not ripped"], ["ripped", "Ripped"], ["prizes", "Cash and physical"], ["errors", "With errors"]] as const;
type Filter = (typeof FILTERS)[number][0];

const ripped = (p: Pack) => !["UNOPENED", "NO_PACK"].includes(p.status);
const isPrize = (p: Pack) => p.reward_kind === "CASH" || p.reward_kind === "PHYSICAL";
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "");

function pulled(p: Pack): string {
  if (p.status === "NO_PACK") return "No pack issued";
  if (!p.reward_kind) return ripped(p) ? "Unknown reward" : "Not ripped yet";
  if (p.reward_kind === "BONUS") return `$${p.reward_amount_usd} bonus tickets`;
  if (p.reward_kind === "CASH") return `$${p.reward_amount_usd} cash`;
  return p.reward_name ?? p.reward_id ?? "Physical prize";
}

export function AmplePacksTab() {
  const { getAccessToken } = usePrivy();
  const [packs, setPacks] = useState<Pack[] | null>(null);
  const [busy, setBusy] = useState<"load" | "sync" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const call = useCallback(async (path: string, method = "GET") => {
    const token = await getAccessToken().catch(() => null);
    const res = await fetch(path, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, cache: "no-store" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.message ?? body?.error ?? "Request failed");
    return body;
  }, [getAccessToken]);

  const load = useCallback(async () => {
    setBusy("load");
    setError(null);
    try {
      setPacks((await call("/api/admin/ample/packs")).packs);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load packs");
    } finally {
      setBusy(null);
    }
  }, [call]);

  async function sync() {
    setBusy("sync");
    setError(null);
    setNote(null);
    try {
      const r = await call("/api/admin/ample/packs/sync", "POST");
      setNote(`Checked ${r.checked} of ${r.users} Earn accounts, ${r.packs} packs read${r.failed ? `, ${r.failed} failed` : ""}.`);
      await load();
    } catch (e: any) {
      setError(e?.message ?? "Sync failed");
      setBusy(null);
    }
  }

  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (packs ?? []).filter((p) =>
      (filter === "all" || (filter === "unopened" && p.status === "UNOPENED") || (filter === "ripped" && ripped(p)) || (filter === "prizes" && isPrize(p)) || (filter === "errors" && !!p.last_error))
      && (!needle || [p.username, p.email, p.user_id, p.pack_id].some((v) => (v ?? "").toLowerCase().includes(needle))));
  }, [packs, q, filter]);

  const all = packs ?? [];
  const totals = [
    ["Packs", all.filter((p) => p.status !== "NO_PACK").length],
    ["Ripped", all.filter(ripped).length],
    ["Unlocked", all.filter((p) => p.status === "UNLOCKED").length],
    ["Cash and physical", all.filter(isPrize).length],
    ["With errors", all.filter((p) => p.last_error).length],
  ];

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-gray-800 p-4">
        <div className="text-base font-semibold text-gray-200 mb-3">Ample packs</div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {totals.map(([k, v]) => (
            <div key={k}>
              <div className="text-sm text-gray-500">{k}</div>
              <div className="text-lg font-bold text-gray-200 tabular-nums">{v}</div>
            </div>
          ))}
        </div>
        <div className="text-sm text-gray-500 pt-2">A copy of what Ample told us. &quot;Read from Ample&quot; refreshes it; it never issues, opens or changes a pack.</div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, pack id" className="flex-1 min-w-[200px] rounded-lg bg-white/5 border border-gray-800 px-3 py-2 text-base text-gray-200 outline-none" />
        {FILTERS.map(([id, label]) => (
          <button key={id} onClick={() => setFilter(id)} className={`px-3 py-2 rounded-lg text-sm ${filter === id ? "bg-emerald-500/20 text-emerald-300" : "bg-white/5 text-gray-400"}`}>{label}</button>
        ))}
        <button onClick={() => void sync()} disabled={!!busy} className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-sm text-gray-300 disabled:opacity-40">{busy === "sync" ? "Reading from Ample..." : "Read from Ample"}</button>
      </div>

      {note && <div className="text-sm text-gray-400">{note}</div>}
      {error && <div className="text-sm text-red-400">{error}</div>}

      <div className="rounded-xl border border-gray-800 divide-y divide-gray-800">
        {busy === "load" && !packs && <div className="p-4 flex items-center gap-2 text-gray-500 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Loading...</div>}
        {packs && rows.length === 0 && <div className="p-4 text-sm text-gray-500">No packs found.</div>}
        {rows.map((p) => (
          <div key={p.pack_id} className="p-4 space-y-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-base font-medium text-gray-200 truncate">{p.username ? `@${p.username}` : p.email ?? p.user_id.replace(/^did:privy:/, "")}</div>
                {p.username && p.email && <div className="text-sm text-gray-500 truncate">{p.email}</div>}
              </div>
              <div className="text-right shrink-0">
                <div className={`text-base font-bold ${isPrize(p) ? "text-amber-300" : "text-gray-200"}`}>{pulled(p)}</div>
                <div className="text-sm text-gray-500">{p.status}{p.receipt_state ? ` · ${p.receipt_state}` : ""}</div>
              </div>
            </div>
            {ripped(p) && (
              <div className="text-sm text-gray-400 tabular-nums">
                Deposit: ${Number(p.deposited_usd ?? 0)} counted of ${Number(p.deposit_needed_usd ?? p.min_deposit_usd ?? 0)}
                {p.funding_deadline ? ` · by ${when(p.funding_deadline)}` : ""}
              </div>
            )}
            <div className="text-sm text-gray-600">
              {p.campaign ?? "no campaign"}{p.campaign_state ? ` (${p.campaign_state})` : ""}
              {p.opened_at ? ` · ripped ${when(p.opened_at)}` : p.issued_at ? ` · issued ${when(p.issued_at)}` : ""}
              {` · updated ${when(p.updated_at)}`}
            </div>
            {p.last_error && <div className="text-sm text-red-400 break-words">Last error {when(p.last_error_at)}: {p.last_error}</div>}
            <details className="text-sm text-gray-500">
              <summary className="cursor-pointer">Details</summary>
              <div className="pt-1 font-mono break-all">user {p.user_id}</div>
              <div className="font-mono break-all">pack {p.pack_id}</div>
              {p.fulfillment_url?.startsWith("https://") && <a href={p.fulfillment_url} target="_blank" rel="noopener noreferrer" className="underline">Claim link</a>}
              {p.raw ? <pre className="mt-1 overflow-x-auto rounded-lg bg-black/40 p-3 text-gray-400">{JSON.stringify(p.raw, null, 2)}</pre> : null}
            </details>
          </div>
        ))}
      </div>
    </div>
  );
}
