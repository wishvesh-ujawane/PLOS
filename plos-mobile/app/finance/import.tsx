import { ImportScreen } from "~/features/finance/ImportScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** The CSV import (`/finance/import`, DESIGN §9.5): full screen. */
export default function FinanceImport() {
  return (
    <AppScreen title="Import transactions" detail>
      <ImportScreen />
    </AppScreen>
  );
}
