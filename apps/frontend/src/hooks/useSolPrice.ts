import { useQuery } from "@tanstack/react-query";

export async function fetchSolPrice(): Promise<number> {
  const r = await fetch("/api/sol-price");
  if (!r.ok) throw new Error("SOL price unavailable");
  return Number((await r.json()).price) || 0;
}

/** Live SOL/USD price. */
export function useSolPrice(): number {
  return useSolPriceOrNull() ?? 150;
}

/**
 * Same live price, but `null` when it genuinely isn't available (still loading, request failed,
 * or a nonsense value came back) instead of silently substituting a default. Use this where the
 * caller needs to *know* the price is unknown — e.g. to fall back to a flat quoted fee rather
 * than derive a number from a made-up price.
 */
export function useSolPriceOrNull(): number | null {
  const { data } = useQuery({
    queryKey: ["sol-price"],
    queryFn: fetchSolPrice,
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  return data && data > 0 ? data : null;
}
