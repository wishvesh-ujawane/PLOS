import { useEffect, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { size, space, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";

/**
 * Page-level tabs (DESIGN §7.6): underline style; on a phone they scroll
 * sideways, with the active tab scrolled into view.
 */
export function ScrollTabs<V extends string>({
  label,
  value,
  tabs,
  onChange,
}: {
  label: string;
  value: V;
  tabs: readonly { value: V; label: string }[];
  onChange: (value: V) => void;
}) {
  const { colors } = useTheme();
  const scroller = useRef<ScrollViewInstance>(null);
  const offsets = useRef(new Map<string, number>());

  useEffect(() => {
    const x = offsets.current.get(value);
    if (x !== undefined)
      scroller.current?.scrollTo({ x: Math.max(0, x - space[4]), animated: true });
  }, [value]);

  return (
    <View style={[styles.bar, { borderBottomColor: colors.line }]}>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        accessibilityLabel={label}
        contentContainerStyle={styles.row}
      >
        {tabs.map((tab) => {
          const active = tab.value === value;
          return (
            <Pressable
              key={tab.value}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onLayout={(e) => offsets.current.set(tab.value, e.nativeEvent.layout.x)}
              style={[styles.tab, { borderBottomColor: active ? colors.accent : "transparent" }]}
              onPress={() => onChange(tab.value)}
            >
              <AppText strong={active} tone={active ? "accent" : "inkMuted"}>
                {tab.label}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderBottomWidth: size.border },
  row: { gap: space[4] },
  tab: {
    minHeight: size.touch,
    justifyContent: "center",
    borderBottomWidth: size.focusRing,
  },
});
