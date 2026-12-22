import { ApprovalsScreen } from "~/features/approvals/ApprovalsScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Approvals (`/approvals`, DESIGN §8.22). */
export default function Approvals() {
  return (
    <AppScreen title="Approvals" detail scroll={false} wide>
      <ApprovalsScreen />
    </AppScreen>
  );
}
