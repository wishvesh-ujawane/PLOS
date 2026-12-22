import { redirect } from "next/navigation";
import { systemHref } from "@/features/settings/system-tabs";

/** Now a tab of Settings → System; bookmarks and links from the phone app still open it here. */
export default function DiagnosticsPage() {
  redirect(systemHref("health"));
}
