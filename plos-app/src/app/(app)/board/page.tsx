import { redirect } from "next/navigation";
import { BoardPage } from "@/features/board/BoardPage";
import { getPageSession } from "@/server/auth/require";
import { needsDayStart } from "@/server/planning/start";

export const metadata = { title: "Board · PLOS" };

/** The home page (PRD §7.1). The first visit each day opens "Plan your day" (FR-PLN-10). */
export default async function Board() {
  const session = await getPageSession();
  if (session && (await needsDayStart(session.user.id))) redirect("/today");
  return <BoardPage />;
}
