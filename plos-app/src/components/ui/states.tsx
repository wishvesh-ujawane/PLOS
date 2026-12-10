"use client";

import * as React from "react";
import { CircleX } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

/**
 * Empty state (DESIGN §8.18): inside the region it belongs to. One sentence
 * saying what goes here, an optional one-line explanation and one action.
 */
export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-start gap-2 py-6", className)}>
      <p className="text-subheading font-semibold text-ink">{title}</p>
      {description ? <p className="text-small text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

/**
 * Region error (DESIGN §8.19): what happened, whether data is safe, what to do;
 * "Try again"; optional details showing only an error code and time.
 */
export function ErrorState({
  message = "Couldn't load this. Your data is safe. Try again.",
  onRetry,
  code,
  at,
  className,
}: {
  message?: string;
  onRetry?: () => void;
  /** Error code or request id for support; never raw server text. */
  code?: string;
  at?: Date;
  className?: string;
}) {
  return (
    <div role="alert" className={cn("flex flex-col items-start gap-3 py-4", className)}>
      <p className="flex items-start gap-2 text-body text-ink">
        <CircleX aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger" />
        <span>{message}</span>
      </p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
      {code ? (
        <details className="text-small text-ink-muted">
          <summary className="cursor-pointer">Details</summary>
          <p className="mt-1 tabular">
            Code {code}
            {at ? ` · ${at.toISOString()}` : ""}
          </p>
        </details>
      ) : null}
    </div>
  );
}
