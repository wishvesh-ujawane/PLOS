"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FilterChip } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { ApiError } from "@/lib/query";
import { DesignSection } from "./DesignSection";

type DemoState = "loading" | "empty" | "error" | "data";

/** QueryRegion in each state (IMPLEMENTATION-PLAN 4.6). */
export function DesignDataRegion() {
  const [state, setState] = React.useState<DemoState>("data");
  const query = useQuery({
    queryKey: ["design-demo", state],
    retry: false,
    queryFn: () =>
      new Promise<string[]>((resolve, reject) => {
        if (state === "loading") return;
        if (state === "error") reject(new ApiError(500, "INTERNAL", "x", "req-demo"));
        else resolve(state === "empty" ? [] : ["Pay rent", "Book checkup"]);
      }),
  });

  return (
    <DesignSection title="Data regions">
      <div role="group" aria-label="Region state" className="mb-3 flex flex-wrap gap-2">
        {(["data", "loading", "empty", "error"] as const).map((s) => (
          <FilterChip key={s} selected={state === s} onClick={() => setState(s)}>
            {s[0]!.toUpperCase() + s.slice(1)}
          </FilterChip>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Today&apos;s tasks</CardTitle>
        </CardHeader>
        <CardContent>
          <QueryRegion
            query={query}
            loadingLabel="Loading tasks"
            isEmpty={(items) => items.length === 0}
            empty={
              <EmptyState title="No tasks for today." description="Capture one from the top bar." />
            }
          >
            {(items) => (
              <ul className="list-disc pl-5 text-body">
                {items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            )}
          </QueryRegion>
        </CardContent>
      </Card>
    </DesignSection>
  );
}
