import { redirect } from "next/navigation";

/** The v1 dashboard became the Board (Phase 8.7); old links and installs still land home. */
export default function Dashboard() {
  redirect("/board");
}
