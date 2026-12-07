import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { getPageSession } from "@/server/auth/require";

// Every page in (app) reads the session cookie, so nothing here is prerendered.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // The proxy only checks that a cookie exists; this is the real check (ARCHITECTURE §7.2).
  const session = await getPageSession();
  if (!session) redirect("/login?reason=expired");
  return <AppShell>{children}</AppShell>;
}
