import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
  type DimensionValue,
} from "react-native";
import { feedback, radius, size, space, text, useTheme } from "~/lib/theme";

/** DESIGN §8.17: one sweep of the sheen. */
const SHEEN_MS = 1400;

function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (mounted) setReduce(on);
    });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/**
 * Skeleton (DESIGN §8.17): `surface-sunken` blocks in the shape of list rows
 * (title line and a shorter second line), with a sheen sweeping across. The
 * sheen stops when Android's "Remove animations" is on.
 */
export function Skeleton({ rows = 3, label }: { rows?: number; label: string }) {
  const { colors } = useTheme();
  const reduce = useReduceMotion();
  // Made once; held in state so render never reads a ref.
  const [sweep] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (reduce || width === 0) return;
    const loop = Animated.loop(
      Animated.timing(sweep, {
        toValue: 1,
        duration: SHEEN_MS,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, sweep, width]);

  const line = (w: DimensionValue, h: number) => (
    <View style={[styles.line, { width: w, height: h, backgroundColor: colors.surfaceSunken }]} />
  );
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={styles.region}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          {line("70%", text.body.fontSize)}
          {line("40%", text.small.fontSize)}
        </View>
      ))}
      {reduce || width === 0 ? null : (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sheen,
            {
              width: width / 3,
              backgroundColor: colors.surface,
              transform: [
                {
                  translateX: sweep.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-width / 3, width],
                  }),
                },
              ],
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  region: { overflow: "hidden" },
  row: { minHeight: size.rowH, justifyContent: "center", gap: space[2] },
  line: { borderRadius: radius.sm },
  sheen: { position: "absolute", top: 0, bottom: 0, opacity: feedback.sheenOpacity },
});
