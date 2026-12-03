import { NextResponse } from "next/server";

const WSOL = "So11111111111111111111111111111111111111112";

/** Live SOL/USD price from Jupiter, cached for a minute so it costs no RPC calls. */
export async function GET() {
  try {
    const res = await fetch(`https://lite-api.jup.ag/price/v3?ids=${WSOL}`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(6_000),
    });
    const price = Number((await res.json())?.[WSOL]?.usdPrice);
    if (res.ok && price > 0) return NextResponse.json({ price });
  } catch {
    // fall through to the error response
  }
  return NextResponse.json({ error: "SOL price unavailable" }, { status: 502 });
}
