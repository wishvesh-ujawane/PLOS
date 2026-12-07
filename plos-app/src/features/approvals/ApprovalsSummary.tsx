"use client";

import Link from "next/link";
import { CountBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { eyebrowFor, useApprovals } from "./use-approvals";

/**
 * Board panel (PRD FR-BRD-01): approvals count + the top 3. Hidden when
 * nothing waits, so the Board doesn't show an empty card.
 */
export function ApprovalsSummary() {
  const approvals = useApprovals(3);
  if (approvals.isPending) return <SkeletonRegion label="Loading approvals" />;
  const data = approvals.data;
  if (!data || data.total === 0) return null;
  return (
    <Card as="section" aria-labelledby="approvals-summary">
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle id="approvals-summary" className="flex items-center gap-2">
          Approvals
          <CountBadge count={data.total} label="waiting" />
        </CardTitle>
        <Link href="/approvals" className="text-small font-semibold text-accent hover:underline">
          Open approvals
        </Link>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2">
          {data.items.map((a) => (
            <li key={a.id} className="text-body">
              <span className="mr-2 text-eyebrow font-semibold uppercase text-ink-muted">
                {eyebrowFor(a)}
              </span>
              {a.title}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
