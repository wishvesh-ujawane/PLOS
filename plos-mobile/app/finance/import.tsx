import { useLocalSearchParams } from "expo-router";
import { ImportScreen, type SharedFile } from "~/features/finance/ImportScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** The CSV import (`/finance/import`, DESIGN §9.5): full screen; a shared file arrives as params (§17.7). */
export default function FinanceImport() {
  const params = useLocalSearchParams<{
    sharedUri?: string;
    sharedName?: string;
    sharedType?: string;
  }>();
  const shared: SharedFile | undefined = params.sharedUri
    ? {
        uri: params.sharedUri,
        name: params.sharedName ?? "shared.csv",
        mimeType: params.sharedType ?? "text/csv",
      }
    : undefined;
  return (
    <AppScreen title="Import transactions" detail>
      <ImportScreen shared={shared} />
    </AppScreen>
  );
}
