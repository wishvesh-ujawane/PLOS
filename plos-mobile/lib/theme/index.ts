import { createContext, useContext } from "react";
import { colors, radius as generatedRadius, text } from "./tokens";

/**
 * The app's design values (DESIGN §3–§6, §17.1). Colours, radii and the type
 * scale are generated from the web app's token file; spacing and sizes are the
 * DESIGN §6 tables. Components take every value from here.
 */
export type ThemeName = keyof typeof colors;
export type Palette = Record<keyof (typeof colors)["dark"], string>;
export type TextVariant = keyof typeof text;

/** Spacing scale (DESIGN §6.1): the only spacing values. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48 } as const;

/** Sizes (DESIGN §6.2, §17.1). */
export const size = {
  /** Buttons and inputs on a phone. */
  controlH: 44,
  rowH: 48,
  /** Smallest touch target on Android; smaller controls extend theirs with `hitSlop`. */
  touch: 48,
  border: 1,
  /** Focus ring width (DESIGN §13). */
  focusRing: 2,
  icon: 16,
  /** Forms and auth cards don't grow past this (DESIGN §14.14). */
  authCardMax: 400,
} as const;

/** Press and disabled feedback (DESIGN §11.2 `motion-fast`; disabled as on the web). */
export const feedback = { pressScale: 0.97, disabledOpacity: 0.5 } as const;

export const fontWeight = { regular: "400", semibold: "600" } as const;

/** Radii (DESIGN §6.2): the generated ones, plus `full` (999), which the web writes as a utility. */
export const radius = { ...generatedRadius, full: 999 } as const;

export { text };

/** Dark by default; light only when the owner picked it (DESIGN DD1). */
export function themeFor(preference: "SYSTEM" | "LIGHT" | "DARK" | undefined): ThemeName {
  return preference === "LIGHT" ? "light" : "dark";
}

export interface Theme {
  name: ThemeName;
  colors: Palette;
}

export function themeNamed(name: ThemeName): Theme {
  return { name, colors: colors[name] };
}

export const ThemeContext = createContext<Theme>(themeNamed("dark"));

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
