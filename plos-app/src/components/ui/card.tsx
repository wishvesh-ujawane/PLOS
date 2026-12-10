import * as React from "react";
import { cn } from "@/lib/utils";
import type { PillarKey } from "@/lib/pillars";
import { PILLARS } from "@/lib/pillars";

/**
 * Card (DESIGN §8.2): `surface`, 1 px `line`, `radius-lg`, no shadow; it rises
 * in when it appears. Accent variants add a left rule: alert (5 px attention,
 * or accent when empty), focus (5 px accent) and pillar (3 px pillar colour).
 * `hero` is the green feature card (One Thing, Day at a glance). Cards never nest.
 */
type CardVariant = "default" | "alert" | "alert-clear" | "focus" | "pillar" | "hero";

export interface CardProps extends React.HTMLAttributes<HTMLElement> {
  variant?: CardVariant;
  pillar?: PillarKey;
  /** Render as `section` (default `div`) when the card is a page region. */
  as?: "div" | "section" | "article" | "li" | "aside";
}

const RULES: Record<CardVariant, string> = {
  default: "",
  alert: "border-l-[5px] border-l-attention",
  "alert-clear": "border-l-[5px] border-l-accent",
  focus: "border-l-[5px] border-l-accent",
  pillar: "border-l-[3px]",
  hero: "border-accent-line bg-accent-soft",
};

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, variant = "default", pillar, as = "div", style, ...props }, ref) => {
    const Tag = as as "div";
    return (
      <Tag
        ref={ref}
        className={cn(
          "animate-rise rounded-lg border border-line bg-surface text-ink",
          RULES[variant],
          className,
        )}
        style={
          variant === "pillar" && pillar
            ? { ...style, borderLeftColor: PILLARS[pillar].color }
            : style
        }
        {...props}
      />
    );
  },
);
Card.displayName = "Card";

export const CardHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("flex flex-col gap-1 p-4 pb-0 desktop:p-6 desktop:pb-0", className)}
      {...props}
    />
  ),
);
CardHeader.displayName = "CardHeader";

/** Optional small label above the title, e.g. "ONE THING TODAY". */
export function CardEyebrow({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn(
        "text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent",
        className,
      )}
      {...props}
    />
  );
}

export const CardTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement> & { as?: "h2" | "h3" }
>(({ className, as = "h3", ...props }, ref) => {
  const Tag = as;
  return <Tag ref={ref} className={cn("text-heading font-semibold", className)} {...props} />;
});
CardTitle.displayName = "CardTitle";

export const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p ref={ref} className={cn("text-small text-ink-muted", className)} {...props} />
));
CardDescription.displayName = "CardDescription";

export const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("p-4 desktop:p-6 [*+&]:pt-3", className)} {...props} />
  ),
);
CardContent.displayName = "CardContent";

/** Meta on the left, actions on the right. */
export const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 desktop:px-6",
        className,
      )}
      {...props}
    />
  ),
);
CardFooter.displayName = "CardFooter";
