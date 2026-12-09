import { redirect } from "next/navigation";
import { ReviewScreen } from "@/features/reviews/ReviewScreen";
import { getPageSession } from "@/server/auth/require";

export const dynamic = "force-dynamic";
export const metadata = { title: "Weekly review · PLOS" };

/** Full screen, outside the app shell (DESIGN §14.10, §7.3). */
export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getPageSession();
  if (!session) redirect("/login?reason=expired");
  const { id } = await params;
  return <ReviewScreen id={id} />;
}
