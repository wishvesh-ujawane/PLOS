"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import type { PillarKey } from "@/lib/pillars";
import { apiFetch, queryKeys } from "@/lib/query";
import { withPillarNames, type NavGroup } from "./nav";

/** Navigation groups with the owner's pillar names; the default names until they load. */
export function useNavGroups(): NavGroup[] {
  const { data } = useQuery({
    queryKey: queryKeys.pillars(),
    queryFn: () => apiFetch<Array<{ id: string; key: PillarKey; name: string }>>("/api/pillars"),
    staleTime: 5 * 60 * 1000,
  });
  return React.useMemo(
    () => withPillarNames(Object.fromEntries((data ?? []).map((p) => [p.key, p.name]))),
    [data],
  );
}
