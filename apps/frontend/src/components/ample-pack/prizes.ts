/** What a pulled reward is, read from the `reward` Ample returns on an opened pack. */
export type PrizeType = "tickets" | "cash" | "stocks" | "airpods" | "gta" | "other";
export type Pulled = { type: PrizeType; title: string; amount: number };

export function prizeOf(p: Record<string, any> | null | undefined): Pulled | null {
  const r = p?.reward;
  const kind = String(r?.kind ?? "");
  const id = String(r?.id ?? "");
  const amount = Number(r?.amountUsd ?? 0);
  if (kind === "CASH") return { type: "cash", title: `$${amount} cash`, amount };
  if (kind === "PHYSICAL") {
    if (id === "stocks") return { type: "stocks", title: r.displayName ?? "Stocks", amount };
    if (id === "airpods") return { type: "airpods", title: "AirPods", amount };
    if (id === "gta-vi") return { type: "gta", title: "GTA VI", amount };
    return { type: "other", title: r.displayName ?? "Your prize", amount };
  }
  const tickets = p?.bonusTickets;
  return tickets != null ? { type: "tickets", title: `$${tickets} in bonus tickets`, amount: Number(tickets) } : null;
}
