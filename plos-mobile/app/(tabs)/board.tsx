import { BoardScreen } from "~/features/board/BoardScreen";
import { AppScreen } from "~/features/shell/AppScreen";
import { UpdateNotice } from "~/features/updates/UpdateNotice";

/** Board (`/board`, DESIGN §14.1). The update notice sits above the first section (§17.5). */
export default function Board() {
  return (
    <AppScreen title="Today" wide search>
      <BoardScreen top={<UpdateNotice />} />
    </AppScreen>
  );
}
