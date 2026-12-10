import { notFound } from "next/navigation";
import { env } from "@/lib/env";
import { DesignShowcase } from "@/features/design/DesignShowcase";
import { DesignDataRegion } from "@/features/design/DesignDataRegion";
import { DesignShowcaseMore } from "@/features/design/DesignShowcaseMore";

export const metadata = { title: "Design system · PLOS" };

/**
 * `/_design` (IMPLEMENTATION-PLAN 4.1): every shared component and state in
 * both themes. Not linked anywhere; 404 in production unless
 * `ENABLE_DESIGN_PAGE=1` (CI E2E runs the production build).
 */
export default function DesignPage() {
  if (env.NODE_ENV === "production" && env.ENABLE_DESIGN_PAGE !== "1") notFound();
  return (
    <DesignShowcase>
      <DesignShowcaseMore />
      <DesignDataRegion />
    </DesignShowcase>
  );
}
