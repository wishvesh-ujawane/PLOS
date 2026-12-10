import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  /** Page heading (the page's only h1). */
  title: React.ReactNode;
  /** Small accent label above the title, e.g. "DAILY PLANNER". */
  eyebrow?: React.ReactNode;
  /** One sentence of context under the title. */
  description?: React.ReactNode;
  /** Detail pages: a link back to their parent, shown instead of the eyebrow. */
  back?: { href: string; label: string };
  /** The page's main actions, on the right (below the title on mobile). */
  actions?: React.ReactNode;
  className?: string;
  /** v1 names, kept for older callers. */
  subtitle?: string;
  action?: React.ReactNode;
};

/**
 * Page header (DESIGN §7.4a): eyebrow or back link, a large title, one line of
 * context and the page's actions. It rises in on navigation.
 */
export function PageHeader({
  title,
  eyebrow,
  description,
  back,
  actions,
  className,
  subtitle,
  action,
}: Props) {
  const text = description ?? subtitle;
  const buttons = actions ?? action;
  return (
    <header
      className={cn(
        "mb-6 flex animate-rise flex-wrap items-end justify-between gap-x-6 gap-y-4 desktop:mb-8",
        className,
      )}
    >
      <div className="min-w-0 space-y-2">
        {back ? (
          <Link
            href={back.href}
            className="group inline-flex items-center gap-1.5 text-small font-semibold text-accent hover:underline"
          >
            <ArrowLeft
              aria-hidden="true"
              className="size-4 transition-transform duration-200 group-hover:-translate-x-0.5"
            />
            {back.label}
          </Link>
        ) : eyebrow ? (
          <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-page font-semibold text-ink desktop:text-hero">{title}</h1>
        {text ? <p className="max-w-[60ch] text-body text-ink-muted">{text}</p> : null}
      </div>
      {buttons ? <div className="flex flex-wrap items-center gap-2">{buttons}</div> : null}
    </header>
  );
}
