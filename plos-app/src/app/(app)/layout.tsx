import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { TopLoader } from "@/components/layout/TopLoader";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let session: Awaited<ReturnType<typeof auth>> = null;
  try {
    session = await auth();
  } catch (err) {
    console.error("[app-layout] auth() failed:", err);
    redirect("/login?reason=auth_error");
  }
  if (!session?.user?.id) redirect("/login?reason=no_session");

  let user: { workMode: string } | null = null;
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
    <div className="flex h-screen overflow-hidden">
      <TopLoader />
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <TopBar initialWorkMode={user.workMode ?? "WFH"} />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
      <CommandPalette />
    </div>
  );
}
