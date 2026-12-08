import { EmptyState } from "@/components/ui/states";

export const metadata = { title: "Planning · PLOS" };

/** Replaced by the v2 planner in Phase 7.4 (PRD §7.20). */
export default function Planning() {
  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      <h1 className="text-title font-semibold">Planning</h1>
      <EmptyState
        title="The planner is being rebuilt."
        description="Your routine and day plans are ready on the server; the new timeline arrives in the next update."
      />
    </div>
  );
}
