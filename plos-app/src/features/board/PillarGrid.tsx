"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Money } from "@/components/ui/stat";
import { PILLARS, isPillarKey } from "@/lib/pillars";

/** The Board's pillar card fields (API §7.3 `PillarCard`). */
export interface BoardPillar {
  id: string;
  key: string;
  name: string;
  score: number | null;
  scoreDelta: number | null;
  headlineSignal: string | null;
  nextText: string | null;
}

/**
 * "Life pillars" on the Board (FR-BRD-02, DESIGN §8.8): one card per pillar
 * with its icon tile, score or "Not rated", the headline signal and "Next".
 * The pillar name is the link; it covers the whole card.
 */
export function PillarGrid({
  pillars,
  secondIncome,
}: {
  pillars: BoardPillar[];
  secondIncome: { last30Days: string; target: string | null };
}) {
  return (
    <section aria-labelledby="pillars-heading" className="space-y-4">
      <div className="space-y-1">
        <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
          Look beyond today
        </p>
        <h2 id="pillars-heading" className="text-title font-semibold tablet:text-page">
          Life pillars
        </h2>
        <p className="text-body text-ink-muted">Check in on the areas that matter to you.</p>
      </div>
      <ul className="stagger grid grid-cols-2 gap-3 desktop:grid-cols-4">
        {pillars.map((p) => {
          const meta = isPillarKey(p.key) ? PILLARS[p.key] : null;
          const Icon = meta?.icon;
          return (
            <li
              key={p.id}
              className="lift group relative rounded-lg border border-line bg-surface p-4"
            >
              <h3 className="flex items-center gap-2 text-body font-semibold tablet:gap-3 tablet:text-subheading">
                {Icon ? (
                  <span
                    aria-hidden="true"
                    className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-sunken transition-transform duration-300 group-hover:scale-110"
                    style={meta ? { color: meta.color } : undefined}
                  >
                    <Icon className="size-4" />
                  </span>
                ) : null}
                <Link
                  href={`/pillars/${meta?.slug ?? p.key.toLowerCase()}`}
                  className="min-w-0 flex-1 truncate after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
                >
                  {p.name}
                </Link>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent"
                />
              </h3>
              <p className="mt-2 text-body tabular">
                {p.score !== null ? (
                  <>
                    <span className="text-heading font-semibold">{`${p.score}/10`}</span>
                    {p.scoreDelta ? (
                      <span className="ml-2 text-small text-ink-muted">
                        {`${p.scoreDelta > 0 ? "+" : "−"}${Math.abs(p.scoreDelta)} since last week`}
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="text-ink-muted">Not rated</span>
                )}
              </p>
              {p.headlineSignal ? (
                <p className="mt-1 text-small font-semibold text-attention">{p.headlineSignal}</p>
              ) : null}
              {p.nextText ? (
                <p className="mt-1 text-small text-ink-muted">Next: {p.nextText}</p>
              ) : null}
              {p.key === "BUSINESS" ? (
                <p className="relative z-10 mt-2 text-small">
                  <Link href="/businesses" className="text-ink-muted hover:underline">
                    Second income: <Money value={secondIncome.last30Days} compact />
                    {secondIncome.target ? (
                      <>
                        {" "}
                        of <Money value={secondIncome.target} compact /> a month
                      </>
                    ) : (
                      " in 30 days · set a target"
                    )}
                  </Link>
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
