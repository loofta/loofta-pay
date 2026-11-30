"use client";

import { useEffect, useRef, useState } from "react";
import { Pack2D, type Pack2DStage } from "./Pack2D";

const TAG = "ample-pack-3d-v9";
// If the 3D opening has not finished by now, the 2D pack takes over (the full sequence is about 6.5s).
const OPEN_TIMEOUT_MS = 12_000;
// A rip tapped before the 3D pack is on screen waits this long for it, then opens in 2D.
const READY_GRACE_MS = 1_500;

/** Weak phone or slow connection: the pack without HDRI, light shafts and the extra pixels. */
function isLowEnd(): boolean {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  return (n.deviceMemory ?? 8) <= 4 || (n.hardwareConcurrency ?? 8) <= 4 || !!n.connection?.saveData || /(^|-)(2g|3g)$/.test(n.connection?.effectiveType ?? "");
}

/**
 * The green Ample x Loofta pack in 3D (three.js, from public/ample-pack-3d.js, adapted from the PoolRip pack), over a
 * 2D pack that shows until the 3D one has really drawn, and takes over if it cannot (no WebGL, weak GPU, failed download).
 * phase "open" runs the whole show: the pack charges and shakes, the top tears off, the card rises and flips to show the bonus.
 * Events: charge, tear, cue, flip (the sound hook listens) and "revealed" when it settles.
 */
export default function AmplePack3D({ phase, card, rarity, hideCard, onRevealed, onFlip }: { phase: "idle" | "open"; card?: Record<string, unknown> | null; rarity?: string; hideCard?: boolean; onRevealed?: () => void; onFlip?: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLElement | null>(null);
  const cb = useRef(onRevealed);
  cb.current = onRevealed;
  const flipCb = useRef(onFlip);
  flipCb.current = onFlip;
  const latest = useRef({ phase, card, rarity, hideCard });
  latest.current = { phase, card, rarity, hideCard };

  const [ready, setReady] = useState(false); // the 3D pack is on screen
  const [flat, setFlat] = useState(false); // 3D gave up: 2D for good
  const [stage, setStage] = useState<Pack2DStage>("idle");
  const done = useRef({ flip: false, revealed: false });

  useEffect(() => {
    let cancelled = false;
    const fail = () => { if (!cancelled) setFlat(true); };
    // Clash Display is the pack's lettering font.
    if (!document.getElementById("ample-pack-font")) {
      const st = document.createElement("style");
      st.id = "ample-pack-font";
      st.textContent = `@font-face{font-family:"Clash Display";src:url(/fonts/ClashDisplay-Variable.ttf) format("truetype");font-weight:200 700;font-style:normal;font-display:swap}`;
      document.head.appendChild(st);
    }
    const mount = () => {
      if (cancelled || !host.current || el.current) return;
      const lite = isLowEnd();
      const e = document.createElement(TAG);
      e.setAttribute("theme", "ample");
      e.setAttribute("label", "Free pack");
      e.setAttribute("sub", "");
      e.setAttribute("interactive", "true");
      e.setAttribute("yaw", "0");
      e.setAttribute("distance", "10.2");
      e.setAttribute("phase", "idle");
      e.setAttribute("lite", String(lite));
      e.setAttribute("atmosphere", String(!lite));
      e.setAttribute("card", JSON.stringify({}));
      e.addEventListener("pack-ready", () => { if (!cancelled) setReady(true); });
      e.addEventListener("pack-failed", fail);
      e.addEventListener("revealed", () => { done.current.revealed = true; cb.current?.(); });
      e.addEventListener("flip", () => { done.current.flip = true; flipCb.current?.(); });
      host.current.appendChild(e);
      el.current = e;
      const L = latest.current;
      if (L.card) e.setAttribute("card", JSON.stringify({ ...L.card, rarity: L.rarity ?? "rare" }));
      e.setAttribute("hidecard", String(!!L.hideCard));
      e.setAttribute("phase", L.phase);
    };
    if (customElements.get(TAG)) mount();
    else {
      let s = document.querySelector<HTMLScriptElement>('script[data-ample-pack="9"]');
      if (!s) {
        s = document.createElement("script");
        s.src = "/ample-pack-3d.js?v=13";
        s.async = true;
        s.dataset.amplePack = "9";
        document.head.appendChild(s);
      }
      const script = s;
      script.addEventListener("error", () => { script.remove(); fail(); }); // removed so the next visit tries again
      void customElements.whenDefined(TAG).then(mount);
    }
    return () => { cancelled = true; el.current?.remove(); el.current = null; };
  }, []);

  useEffect(() => {
    const e = el.current;
    if (!e) return;
    if (card) e.setAttribute("card", JSON.stringify({ ...card, rarity: rarity ?? "rare" }));
    e.setAttribute("hidecard", String(!!hideCard));
    e.setAttribute("phase", phase);
  });

  useEffect(() => {
    if (flat) el.current?.remove();
  }, [flat]);

  // Opening: never leave the person waiting on a 3D pack that is not there or has stalled.
  useEffect(() => {
    if (phase !== "open") { done.current = { flip: false, revealed: false }; setStage("idle"); return; }
    if (flat || done.current.revealed) return;
    const t = setTimeout(() => { if (!done.current.revealed) setFlat(true); }, ready ? OPEN_TIMEOUT_MS : READY_GRACE_MS);
    return () => clearTimeout(t);
  }, [phase, ready, flat]);

  // The 2D opening, with the same events as the 3D one so sounds and the result panel follow.
  useEffect(() => {
    if (!flat || phase !== "open") return;
    if (done.current.revealed) { setStage("flip"); return; } // 3D was lost after the reveal
    const send = (name: string, detail?: object) => root.current?.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
    const r = latest.current.rarity ?? "rare";
    if (done.current.flip) { setStage("flip"); done.current.revealed = true; cb.current?.(); return; }
    setStage("charge");
    send("charge", { seconds: 1.4, rarity: r });
    const timers = [
      setTimeout(() => { setStage("tear"); send("tear"); }, 1400),
      setTimeout(() => { setStage("flip"); done.current.flip = true; send("flip", { rarity: r }); flipCb.current?.(); }, 2500),
      setTimeout(() => { done.current.revealed = true; cb.current?.(); }, 3300),
    ];
    return () => timers.forEach(clearTimeout);
  }, [flat, phase]);

  const show2d = flat || !ready;
  return (
    <div ref={root} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <div ref={host} style={{ position: "absolute", inset: 0, opacity: show2d ? 0 : 1 }} />
      {show2d && <Pack2D stage={stage} card={card} hideCard={hideCard} />}
    </div>
  );
}
