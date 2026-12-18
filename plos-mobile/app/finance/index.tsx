import { FinanceScreen } from "~/features/finance/FinanceScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Finance (`/finance`, DESIGN §14.5). */
export default function Finance() {
  return (
    <AppScreen title="Finance" detail>
      <FinanceScreen />
    </AppScreen>
  );
}
