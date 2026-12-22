import { Tabs } from "expo-router/tabs";
import { ShellTabBar } from "~/features/shell/ShellTabBar";
import { useTheme } from "~/lib/theme";

/**
 * The tab shell (DESIGN §7.3). Android Back from another tab returns to the
 * Board; from the Board it leaves the app (§17.1).
 */
export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      backBehavior="firstRoute"
      tabBar={(props) => <ShellTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="board" />
      <Tabs.Screen name="tasks" />
      <Tabs.Screen name="chat" />
    </Tabs>
  );
}
