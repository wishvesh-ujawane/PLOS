import * as React from "react";
import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card } from "./card";

/**
 * Settings group (DESIGN §8.28): a card with a title, one line of context and
 * rows separated by hairlines.
 */
export function SettingsGroup({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const id = React.useId();
  return (
    <Card as="section" aria-labelledby={id} className={cn("overflow-hidden", className)}>
      <div className="space-y-1 border-b border-line px-5 py-4 desktop:px-6">
        <h2 id={id} className="text-heading font-semibold">
          {title}
        </h2>
        {description ? <p className="text-body text-ink-muted">{description}</p> : null}
      </div>
      <ul className="stagger">{children}</ul>
    </Card>
  );
}

/**
 * Settings row (DESIGN §8.28): icon tile, title and description; either a
 * link (the title, covering the whole row, with a chevron) or a control on the
 * right, such as a switch or a button.
 */
export function SettingsRow({
  icon: Icon,
  title,
  description,
  href,
  control,
}: {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  href?: string;
  control?: React.ReactNode;
}) {
  const descId = React.useId();
  return (
    <li className="group relative flex items-center gap-4 border-t border-line px-5 py-4 transition-colors duration-200 first:border-t-0 hover:bg-surface-sunken desktop:px-6">
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-md bg-accent-soft text-accent transition-transform duration-300 group-hover:scale-110"
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        {href ? (
          <Link
            href={href}
            aria-describedby={description ? descId : undefined}
            className="text-body font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
          >
            {title}
          </Link>
        ) : (
          <p className="text-body font-semibold">{title}</p>
        )}
        {description ? (
          <p id={descId} className="text-small text-ink-muted">
            {description}
          </p>
        ) : null}
      </div>
      {href ? (
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent"
        />
      ) : null}
      {control ? <div className="relative shrink-0">{control}</div> : null}
    </li>
  );
}
