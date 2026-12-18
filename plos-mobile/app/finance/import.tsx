import { useState } from "react";
import { ImportScreen } from "~/features/finance/ImportScreen";
import { takeSharedFile } from "~/features/share/pending";
import { AppScreen } from "~/features/shell/AppScreen";

/** The CSV import (`/finance/import`, DESIGN §9.5): full screen, or a shared file's preview (§17.7). */
export default function FinanceImport() {
  // Read once: going back and forth doesn't upload the shared file again.
  const [shared] = useState(takeSharedFile);
  return (
    <AppScreen title="Import transactions" detail>
      <ImportScreen shared={shared ?? undefined} />
    </AppScreen>
  );
}
