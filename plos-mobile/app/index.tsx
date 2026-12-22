import { Redirect } from "expo-router";

/** The app opens on the Board (DESIGN §7.1). */
export default function Index() {
  return <Redirect href="/board" />;
}
