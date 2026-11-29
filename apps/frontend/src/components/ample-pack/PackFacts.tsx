/** The whole offer, in three lines. */
export const PACK_FACTS = ["Win cash, stocks, AirPods, GTA VI or bonus tickets.", "A prize unlocks with a deposit of $10 to $150, depending on what you pull.", "One pack per user."];

export function PackFacts({ className = "text-base text-white/90" }: { className?: string }) {
  return (
    <p className={className}>
      {PACK_FACTS.map((f) => <span key={f} className="block">{f}</span>)}
    </p>
  );
}
