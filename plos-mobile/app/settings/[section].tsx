import { useLocalSearchParams } from "expo-router";
import type { ComponentType } from "react";
import { EmptyState } from "~/components/ui/EmptyState";
import { MemoryScreen } from "~/features/memory/MemoryScreen";
import { AiSection, AiUsageSection } from "~/features/settings/AiSettings";
import { ConnectionsSection } from "~/features/settings/ConnectionsSettings";
import { DataSection } from "~/features/settings/DataSettings";
import { NotificationsSection } from "~/features/settings/NotificationsSettings";
import { PillarsSection } from "~/features/settings/PillarsSettings";
import { RoutineSection } from "~/features/settings/RoutineSettings";
import {
  isSettingsSection,
  SETTINGS_SECTIONS,
  type SettingsSectionKey,
} from "~/features/settings/sections";
import { DiagnosticsSection, MetricsSection } from "~/features/settings/StatusSettings";
import { AppScreen } from "~/features/shell/AppScreen";

const SCREENS: Record<SettingsSectionKey, ComponentType> = {
  routine: RoutineSection,
  pillars: PillarsSection,
  memory: MemoryScreen,
  ai: AiSection,
  "ai-usage": AiUsageSection,
  connections: ConnectionsSection,
  diagnostics: DiagnosticsSection,
  metrics: MetricsSection,
  data: DataSection,
  notifications: NotificationsSection,
};

/** A Settings section (`/settings/[section]`, the web's paths). Sync and About have their own routes. */
export default function SettingsSection() {
  const { section } = useLocalSearchParams<{ section: string }>();
  if (!isSettingsSection(section)) {
    return (
      <AppScreen title="Settings" detail>
        <EmptyState title="This setting doesn't exist." />
      </AppScreen>
    );
  }
  const Screen = SCREENS[section];
  return (
    <AppScreen title={SETTINGS_SECTIONS[section].title} detail>
      <Screen />
    </AppScreen>
  );
}
