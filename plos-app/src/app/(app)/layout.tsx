import { redirect } from "next/navigation";
import type { Session } from "next-auth";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Sidebar, MobileSidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { TopLoader } from "@/components/layout/TopLoader";
import type { WorkMode } from "@/lib/validations/habit";

// All routes inside (app) require an authenticated session via auth() —
// which reads cookies(). Mark the whole group dynamic so Next.js does not
// attempt to prerender at build time. Without this, every page emits a
// noisy "Dynamic server usage" + "[app-layout] auth() failed" log line
// during `next build`, even though the build itself succeeds.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let session: Session | null = null;
  try {
    session = (await auth()) as Session | null;
  } catch (err) {
    console.error("[app-layout] auth() failed:", err);
    redirect("/login?reason=auth_error");
  }
  if (!session?.user?.id) redirect("/login?reason=no_session");

  let user: { workMode: WorkMode } | null = null;
  try {
    user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { workMode: true },
    });
  } catch (err) {
    console.error("[app-layout] user lookup failed:", err);
    redirect("/login?reason=db_error");
  }
  if (!user) redirect("/login?reason=user_missing");

  return (
    <div className="flex h-[100dvh] overflow-hidden">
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
