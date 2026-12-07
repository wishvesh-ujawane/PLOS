import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getPageSession } from "@/server/auth/require";
import { Sidebar, MobileSidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { TopLoader } from "@/components/layout/TopLoader";

// Every page in (app) reads the session cookie, so nothing here is prerendered.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // The proxy only checks that a cookie exists; this is the real check (ARCHITECTURE §7.2).
  const session = await getPageSession();
  if (!session) redirect("/login?reason=expired");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { workMode: true },
  });
  if (!user) redirect("/login?reason=expired");

  return (
    <div className="flex h-dvh overflow-hidden">
      <TopLoader />
      <Sidebar />
      <MobileSidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <TopBar initialWorkMode={user.workMode ?? "WFH"} />
        <main className="flex-1 overflow-y-auto p-3 sm:p-4 md:p-6 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {children}
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}
