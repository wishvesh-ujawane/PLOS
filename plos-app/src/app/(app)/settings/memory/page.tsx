import { Suspense } from "react";
import { MemorySettings } from "@/features/memory/MemorySettings";

export const metadata = { title: "Memory · Settings · PLOS" };

export default function MemoryPage() {
  return (
    <Suspense>
      <MemorySettings />
    </Suspense>
  );
}
