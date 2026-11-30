/**
 * The pack in plain HTML and CSS: no WebGL, no downloads. It is on screen from the first paint (server rendered) and
 * stays whenever the 3D pack cannot draw. `stage` runs the same opening: shake, the top tears off, then the result.
 */
export type Pack2DStage = "idle" | "charge" | "tear" | "flip";

const font = '"Clash Display", system-ui, sans-serif';
const metal = { fontFamily: font, fontWeight: 700, fontStyle: "italic", lineHeight: 1, color: "#F2FFF8", textShadow: "0 1px 0 #7BC49A, 0 3px 0 #0E3A25, 0 8px 18px rgba(0,0,0,.55)" } as const;
const TEAR = 15.5; // % of the pack above the tear line

const CSS = `
.p2d-float{animation:p2d-float 3.4s ease-in-out infinite}
.p2d-charge{animation:p2d-shake .14s linear infinite}
.p2d-strip{transition:transform .8s cubic-bezier(.3,.1,.7,1),opacity .8s ease-in}
.p2d-body{transition:transform .6s ease-in,opacity .6s ease-in}
.p2d-pop{animation:p2d-pop .7s cubic-bezier(.2,1.3,.3,1) both}
@keyframes p2d-float{0%,100%{transform:translateY(0) rotate(-1.5deg)}50%{transform:translateY(-12px) rotate(1.5deg)}}
@keyframes p2d-shake{0%,100%{transform:translate(0,0) rotate(0)}25%{transform:translate(-4px,2px) rotate(-1.6deg)}75%{transform:translate(4px,-2px) rotate(1.6deg)}}
@keyframes p2d-pop{0%{transform:scale(.2) rotate(-10deg);opacity:0}100%{transform:scale(1) rotate(0);opacity:1}}
@media (prefers-reduced-motion:reduce){.p2d-float,.p2d-charge,.p2d-pop{animation:none}}
`;

function Face() {
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: "linear-gradient(150deg,#6FD6A0,#2F9E6A 38%,#58C98E 62%,#1F6B47)", containerType: "inline-size", borderRadius: 6 }}>
      <svg viewBox="0 0 760 1120" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <path d="M0 0H760V132C486 322 228 292 0 196Z" fill="#0B1F16" />
        <path d="M0 1120H760V872C456 690 198 728 0 834Z" fill="#0B1F16" />
        <path d="M760 152C486 342 228 312 0 216M760 852C456 670 198 708 0 814" fill="none" stroke="#BFEBD3" strokeWidth="7" />
      </svg>
      <div className="absolute inset-x-0 text-center" style={{ top: "9%", fontSize: "19cqw", ...metal }}>AMPLE</div>
      <div className="absolute left-1/2 -translate-x-1/2" style={{ top: "31%", width: "52%" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/ample-pack/badge.svg" alt="" className="w-full" style={{ filter: "drop-shadow(0 10px 18px rgba(0,0,0,.45))" }} />
      </div>
      <div className="absolute inset-x-0 text-center" style={{ top: "73%", fontSize: "13cqw", ...metal }}>x LOOFTA</div>
      <div className="absolute inset-x-0 text-center" style={{ top: "84%", fontSize: "4.4cqw", fontFamily: font, fontWeight: 600, letterSpacing: ".2em", color: "#BFEBD3" }}>FREE PACK</div>
      {/* crimped ends */}
      {["top-0", "bottom-0"].map((pos) => <div key={pos} className={`absolute inset-x-0 ${pos}`} style={{ height: "4%", background: "repeating-linear-gradient(90deg,#0B1F16 0 5px,#2b4a3b 5px 7px)" }} />)}
      <div className="absolute inset-0" style={{ background: "linear-gradient(115deg,transparent 30%,rgba(255,255,255,.22) 46%,transparent 60%)" }} />
    </div>
  );
}

function CardFace({ card }: { card: Record<string, any> }) {
  const big = card.tickets !== undefined ? `$${card.tickets}` : String(card.title ?? card.name ?? "Your prize");
  const small = card.tickets !== undefined ? "BONUS TICKETS" : card.kind === "cash" ? "CASH" : String(card.sub ?? "");
  return (
    <div className="p2d-pop flex h-full w-full flex-col items-center justify-center gap-3 rounded-2xl px-3 text-center" style={{ background: "linear-gradient(150deg,#1F6B47,#0B1F16 50%,#1F6B47)", border: "5px solid #BFEBD3", boxShadow: "0 30px 60px rgba(0,0,0,.45)", containerType: "inline-size" }}>
      <p style={{ fontFamily: font, fontWeight: 600, fontSize: "6cqw", letterSpacing: ".2em", color: "#B8EBD0" }}>AMPLE x LOOFTA</p>
      <p style={{ fontFamily: font, fontWeight: 700, fontSize: big.length > 6 ? "13cqw" : "28cqw", lineHeight: 1.05, color: "#fff" }}>{big}</p>
      {small && <p style={{ fontFamily: font, fontWeight: 600, fontSize: "7cqw", letterSpacing: ".12em", color: "#7BE0A8" }}>{small}</p>}
    </div>
  );
}

export function Pack2D({ stage, card, hideCard }: { stage: Pack2DStage; card?: Record<string, unknown> | null; hideCard?: boolean }) {
  const torn = stage === "tear" || stage === "flip";
  return (
    <div aria-hidden={stage !== "flip"} className="pointer-events-none absolute inset-0">
      <style>{CSS}</style>
      {/* sits where the 3D pack does */}
      <div className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2" style={{ top: "41%", height: "min(50vh, 112vw)", aspectRatio: "760 / 1120" }}>
        {stage !== "flip" && (
          <div className={`absolute inset-0 ${stage === "charge" ? "p2d-charge" : stage === "idle" ? "p2d-float" : ""}`} style={{ filter: "drop-shadow(0 24px 30px rgba(0,0,0,.35))" }}>
            {/* two copies of the face, clipped on either side of the tear line */}
            <div className="p2d-body absolute inset-0" style={{ clipPath: `inset(${TEAR}% 0 0 0)`, ...(torn ? { transform: "translateY(18%)", opacity: 0 } : {}), transitionDelay: ".35s" }}><Face /></div>
            <div className="p2d-strip absolute inset-0" style={{ clipPath: `inset(0 0 ${100 - TEAR}% 0)`, ...(torn ? { transform: "translate(45%,-30%) rotate(24deg)", opacity: 0 } : {}) }}><Face /></div>
          </div>
        )}
        {stage === "flip" && !hideCard && card && <div className="absolute inset-x-0 inset-y-[4%]"><CardFace card={card} /></div>}
      </div>
    </div>
  );
}
