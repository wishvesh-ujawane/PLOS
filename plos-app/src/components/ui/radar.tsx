import { cn } from "@/lib/utils";

/**
 * Decorative radar (DESIGN §8.29): rings, slowly orbiting dots and a breathing
 * star. Used behind the One Thing and the chat welcome. Position it with `className`.
 */
export function Radar({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 240 240"
      className={cn("pointer-events-none absolute text-accent", className)}
    >
      <g fill="none" stroke="currentColor" opacity="0.28">
        <circle cx="120" cy="120" r="110" />
        <circle cx="120" cy="120" r="84" />
        <circle cx="120" cy="120" r="58" />
        <circle cx="120" cy="120" r="34" />
        <path d="M120 0v240M0 120h240" strokeDasharray="3 5" />
      </g>
      <g className="origin-center animate-[plos-orbit_18s_linear_infinite] [transform-box:view-box]">
        <circle cx="120" cy="10" r="4" fill="currentColor" />
        <circle cx="204" cy="120" r="3" fill="currentColor" opacity="0.7" />
      </g>
      <g className="origin-center animate-[plos-orbit_30s_linear_infinite_reverse] [transform-box:view-box]">
        <circle cx="62" cy="62" r="3.5" fill="currentColor" opacity="0.8" />
      </g>
      <circle
        cx="120"
        cy="120"
        r="34"
        fill="currentColor"
        opacity="0.18"
        className="origin-center animate-[plos-ping_3.2s_var(--ease-enter)_infinite] [transform-box:fill-box]"
      />
      <path
        d="M120 92 L127 113 L148 120 L127 127 L120 148 L113 127 L92 120 L113 113 Z"
        fill="currentColor"
        className="origin-center animate-[plos-breathe_4s_ease-in-out_infinite] [transform-box:fill-box]"
      />
    </svg>
  );
}
