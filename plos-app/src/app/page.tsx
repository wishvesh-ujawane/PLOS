import { redirect } from "next/navigation";
import { HOME_PATH } from "@/lib/redirect";
import { getPageSession } from "@/server/auth/require";

export default async function RootPage() {
  redirect((await getPageSession()) ? HOME_PATH : "/login");
}
