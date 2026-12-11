import { redirect } from "next/navigation";
import { BoardPage } from "@/features/board/BoardPage";
import { todayIst } from "@/lib/dates";
import { runAfterResponse } from "@/lib/http";
import { queryKeys } from "@/lib/query";
import { getPageSession } from "@/server/auth/require";
import { getBoard } from "@/server/board/service";
import { recordBoardView } from "@/server/metrics/tracking";
import { needsDayStart } from "@/server/planning/start";
import { Prefetched } from "@/server/prefetch";
import { getMe } from "@/server/user/service";

export const metadata = { title: "Board · PLOS" };

/**
 * The home page (PRD §7.1). The first visit each day opens "Plan your day" (FR-PLN-10).
 * Its data is filled in on the server, so the Board paints with content (PRD §9).
 */
export default async function Board() {
  const session = await getPageSession();
  if (!session) return <BoardPage />;
  const userId = session.user.id;
  if (await needsDayStart(userId)) {
    // Opening the app counts for the success metrics (14.8) even on the way to "Plan your day".
    await runAfterResponse(() => recordBoardView(userId, todayIst(), []));
    redirect("/today");
  }
  const today = todayIst();
  // One aggregate (PRD §9); focus and visions come from it, as `/api/focus` and
  // `/api/visions` would return them. (The approvals badge lives in the shell, above
  // this boundary, so it keeps its own request.)
  const board = getBoard(userId, today);
  board.catch(() => undefined);
  return (
    <Prefetched
      queries={[
        { key: queryKeys.board(today), load: () => board },
        { key: queryKeys.focus(), load: async () => (await board).focus },
        { key: queryKeys.visions(), load: async () => (await board).visions },
        { key: queryKeys.me(), load: async () => ({ user: await getMe(userId) }) },
      ]}
    >
      <BoardPage />
    </Prefetched>
  );
}
