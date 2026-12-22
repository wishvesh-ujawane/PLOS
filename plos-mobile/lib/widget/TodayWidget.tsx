import { Column, Text } from "@expo/ui/jetpack-compose";
import {
  background,
  cornerRadius,
  fillMaxSize,
  openURL,
  paddingAll,
} from "@expo/ui/jetpack-compose/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import { SIGNED_OUT_WIDGET, type TodayWidgetProps } from "./content";

/**
 * The home-screen widget (PRD FR-MOB-12, DESIGN §17.8), 4 × 2 cells. Its
 * function runs in the widget's own runtime: it may use only its props and
 * Expo UI's Compose components, nothing from the rest of this file. Tapping
 * anywhere opens the Board.
 */
const TodayWidgetLayout = (props: TodayWidgetProps, environment: WidgetEnvironment) => {
  "widget";
  const p = environment.colorScheme === "light" ? props.palette.light : props.palette.dark;
  const s = props.sizes;
  return (
    <Column
      verticalArrangement={{ spacedBy: s.gap }}
      modifiers={[
        fillMaxSize(),
        cornerRadius(s.radius),
        background(p.surface),
        paddingAll(s.padding),
        openURL("plos://board"),
      ]}
    >
      {props.eyebrow ? (
        <Text color={p.inkMuted} style={{ fontSize: s.eyebrow, fontWeight: "600" }}>
          {props.eyebrow}
        </Text>
      ) : null}
      <Text
        color={p.ink}
        maxLines={2}
        overflow="ellipsis"
        style={{ fontSize: s.title, fontWeight: "600" }}
      >
        {props.title}
      </Text>
      {props.now ? (
        <Text color={p.inkMuted} maxLines={1} overflow="ellipsis" style={{ fontSize: s.line }}>
          {props.now}
        </Text>
      ) : null}
      {props.next ? (
        <Text color={p.inkMuted} maxLines={1} overflow="ellipsis" style={{ fontSize: s.line }}>
          {props.next}
        </Text>
      ) : null}
      {props.updated ? (
        <Text color={p.inkMuted} maxLines={1} overflow="ellipsis" style={{ fontSize: s.eyebrow }}>
          {props.updated}
        </Text>
      ) : null}
    </Column>
  );
};

/** The name matches the widget in app.config.ts. Until the app updates it, it asks to sign in. */
export const TodayWidget = createWidget("TodayWidget", TodayWidgetLayout, SIGNED_OUT_WIDGET);
