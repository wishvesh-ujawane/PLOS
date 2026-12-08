import { redirect } from "next/navigation";
import { ImportWizard } from "@/features/imports/ImportWizard";
import { getPageSession } from "@/server/auth/require";

export const dynamic = "force-dynamic";
export const metadata = { title: "Import · PLOS" };

/** Full-screen stepper, outside the app shell (DESIGN §9.5, §14.5). */
export default async function ImportPage() {
  const session = await getPageSession();
  if (!session) redirect("/login?reason=expired");
  return <ImportWizard />;
}
