import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { FilesProvider } from "@/features/attachments/files-enabled";
import { queryKeys } from "@/lib/query";
import { listApprovals } from "@/server/approvals/service";
import { getPageSession } from "@/server/auth/require";
import { listPillars } from "@/server/pillars/service";
import { Prefetched } from "@/server/prefetch";
import { storageConfigured } from "@/server/storage";

// Every page in (app) reads the session cookie, so nothing here is prerendered.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // The proxy only checks that a cookie exists; this is the real check (ARCHITECTURE §7.2).
  const session = await getPageSession();
  if (!session) redirect("/login?reason=expired");
  const userId = session.user.id;
  // The navigation's approvals badge and pillar names, as `GET /api/approvals?limit=3`
  // and `GET /api/pillars` return them.
  return (
    <Prefetched
      queries={[
        {
          key: queryKeys.approvals(3),
          load: async () => {
            const { items, total } = await listApprovals(userId, { limit: 3 });
            return { items, total };
          },
        },
        { key: queryKeys.pillars(), load: () => listPillars(userId) },
      ]}
    >
      <FilesProvider enabled={storageConfigured()}>
        <AppShell>{children}</AppShell>
      </FilesProvider>
    </Prefetched>
  );
}
