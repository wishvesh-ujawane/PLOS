"use client";

import * as React from "react";
import { CircleX, Info, TriangleAlert, CircleCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Notices and banners (DESIGN §8.13). Icon + text; colour is never the only signal. */
export type NoticeTone = "neutral" | "success" | "attention" | "danger";

const TONES: Record<
  NoticeTone,
  { bg: string; icon: React.ComponentType<{ className?: string }>; iconColor: string }
> = {
  neutral: { bg: "bg-surface-sunken", icon: Info, iconColor: "text-ink-muted" },
  success: { bg: "bg-accent-soft", icon: CircleCheck, iconColor: "text-accent" },
  attention: { bg: "bg-attention-soft", icon: TriangleAlert, iconColor: "text-attention" },
  danger: { bg: "bg-danger-soft", icon: CircleX, iconColor: "text-danger" },
};

interface NoticeProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  tone?: NoticeTone;
  /** Optional action, e.g. a ghost button "Import now". */
  action?: React.ReactNode;
}

/** Inline notice inside a card or form. Errors are announced (`role="alert"`). */
export function Notice({ tone = "neutral", action, className, children, ...props }: NoticeProps) {
  const { bg, icon: Icon, iconColor } = TONES[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-md px-3 py-2 text-body text-ink",
        bg,
        className,
      )}
      {...props}
    >
      <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", iconColor)} />
      <div className="min-w-0 flex-1">{children}</div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/**
 * Full-width page banner below the top bar (offline, session, AI paused,
 * stale data). Only one shows at a time; see `PageBannerProvider`.
 */
export function PageBanner({
  tone = "neutral",
  action,
  onDismiss,
  className,
  children,
}: NoticeProps & { onDismiss?: () => void }) {
  const { bg, icon: Icon, iconColor } = TONES[tone];
  return (
    <div
      role={tone === "danger" || tone === "attention" ? "alert" : "status"}
      className={cn(
        "flex items-center gap-2 border-b border-line px-3 py-2 text-body text-ink tablet:px-4 desktop:px-6",
        bg,
        className,
      )}
    >
      <Icon aria-hidden="true" className={cn("size-4 shrink-0", iconColor)} />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-surface/60 tablet:size-8"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
