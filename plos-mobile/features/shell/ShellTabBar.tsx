import type { BottomTabBarProps } from "expo-router/tabs";
import { LayoutGrid, MessageSquare, SquareCheck, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { TabBar, type TabItem } from "~/components/layout/TabBar";
import { CaptureSheet } from "~/features/inbox/CaptureSheet";
import { MoreSheet } from "./MoreSheet";

/** The tab screens, by route name (`app/(tabs)`). Today opens Tasks, as on the web. */
const TABS: Record<"board" | "tasks" | "chat", { label: string; icon: LucideIcon }> = {
  board: { label: "Board", icon: LayoutGrid },
  tasks: { label: "Today", icon: SquareCheck },
  chat: { label: "Chat", icon: MessageSquare },
};

/** Connects the tab navigator to the tab bar, the Capture sheet and More. */
export function ShellTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const [captureOpen, setCaptureOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const active = state.routes[state.index]?.name;

  const tab = (name: keyof typeof TABS): TabItem => {
    const route = state.routes.find((r) => r.name === name);
    return {
      key: name,
      ...TABS[name],
      active: active === name,
      onPress: () => {
        if (!route) return;
        const event = emitter.emit({
          type: "tabPress",
          target: route.key,
          canPreventDefault: true,
        });
        if (active !== name && !event.defaultPrevented) navigateToTab(route.key);
      },
    };
  };

  return (
    <>
      <TabBar
        left={[tab("board"), tab("tasks")]}
        right={tab("chat")}
        onCapture={() => setCaptureOpen(true)}
        onMore={() => setMoreOpen(true)}
      />
      <CaptureSheet open={captureOpen} onClose={() => setCaptureOpen(false)} />
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} />
    </>
  );
}
