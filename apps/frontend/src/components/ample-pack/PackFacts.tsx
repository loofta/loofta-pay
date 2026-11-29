/** Which payments earn the pack. Must match `paymentState` in the backend's ample-pack.service.ts. */
export const PAYMENT_RULE = "Pay $10 to a username or a payment app. Sends to a wallet address do not count.";

/** The whole offer, in four lines. */
export const PACK_FACTS = [PAYMENT_RULE, "Win cash, stocks, AirPods, GTA VI or bonus tickets.", "A prize unlocks with a deposit of $10 to $150, depending on what you pull.", "One pack per user."];

export function PackFacts({ className = "text-base text-white/90" }: { className?: string }) {
  return (
    <p className={className}>
      {PACK_FACTS.map((f) => <span key={f} className="block">{f}</span>)}
    </p>
  );
}
