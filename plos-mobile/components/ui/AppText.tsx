import type { ComponentRef, Ref } from "react";
import { Text, type TextProps } from "react-native";
import { fontWeight, text, useTheme, type Palette, type TextVariant } from "~/lib/theme";

export type TextHandle = ComponentRef<typeof Text>;

/** Text in the type scale (DESIGN §4.2). Only weights 400 and 600. */
export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: Extract<keyof Palette, "ink" | "inkMuted" | "accent" | "danger" | "attention">;
  strong?: boolean;
  /** To move the screen reader's focus here. */
  ref?: Ref<TextHandle>;
}

export function AppText({
  variant = "body",
  tone = "ink",
  strong = false,
  style,
  ...props
}: AppTextProps) {
  const { colors } = useTheme();
  return (
    <Text
      // DESIGN §17.10: text follows Android's font size up to 200%.
      maxFontSizeMultiplier={2}
      style={[
        text[variant],
        { color: colors[tone], fontWeight: strong ? fontWeight.semibold : fontWeight.regular },
        style,
      ]}
      {...props}
    />
  );
}
