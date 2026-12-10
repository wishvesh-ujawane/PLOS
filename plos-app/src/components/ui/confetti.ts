"use client";

/**
 * Confetti (DESIGN §11.2, owner request 9 Dec 2026): a short burst drawn on a
 * temporary canvas when a task or goal is completed. No library; the canvas
 * removes itself when the pieces have fallen. Colours come from the theme.
 */
const SIZES = { small: { pieces: 26, speed: 5 }, large: { pieces: 110, speed: 9 } } as const;
const DURATION_MS = 1_600;
const GRAVITY = 0.32;
const TOKENS = [
  "--accent",
  "--pillar-health",
  "--pillar-finance",
  "--pillar-career",
  "--pillar-relationships",
];

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  spin: number;
  angle: number;
  color: string;
}

function palette(): string[] {
  const style = getComputedStyle(document.documentElement);
  return TOKENS.map((t) => style.getPropertyValue(t).trim()).filter(Boolean);
}

/**
 * Bursts from `origin` (viewport pixels), or from the upper middle of the
 * screen. "small" for a tick, "large" for a goal or the One Thing.
 */
export function celebrate(
  origin?: { x: number; y: number },
  size: keyof typeof SIZES = "large",
): void {
  if (typeof window === "undefined") return;
  const canvas = document.createElement("canvas");
  const ratio = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * ratio;
  canvas.height = window.innerHeight * ratio;
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    zIndex: "70",
  });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(ratio, ratio);
  const colors = palette();
  const from = origin ?? { x: window.innerWidth / 2, y: window.innerHeight / 3 };
  const burst = SIZES[size];
  const pieces: Piece[] = Array.from({ length: burst.pieces }, (_, i) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
    const speed = burst.speed * (0.6 + Math.random());
    return {
      x: from.x,
      y: from.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: (size === "small" ? 4 : 5) + Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.4,
      angle: Math.random() * Math.PI,
      color: colors[i % colors.length] ?? "#9ef1cb",
    };
  });
  const started = performance.now();

  function frame(now: number) {
    const elapsed = now - started;
    ctx!.clearRect(0, 0, window.innerWidth, window.innerHeight);
    ctx!.globalAlpha = Math.max(0, 1 - elapsed / DURATION_MS);
    for (const p of pieces) {
      p.vy += GRAVITY;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.angle += p.spin;
      ctx!.save();
      ctx!.translate(p.x, p.y);
      ctx!.rotate(p.angle);
      ctx!.fillStyle = p.color;
      ctx!.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx!.restore();
    }
    if (elapsed < DURATION_MS) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}

/** The middle of an element, for bursting from what was just completed. */
export function originOf(el: Element | null | undefined): { x: number; y: number } | undefined {
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
