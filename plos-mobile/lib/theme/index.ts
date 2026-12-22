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

export { space } from "./space";

/** Sizes (DESIGN §6.2, §17.1). */
export const size = {
  /** Buttons and inputs on a phone. */
  controlH: 44,
  rowH: 48,
  /** Smallest touch target on Android; smaller controls extend theirs with `hitSlop`. */
  touch: 48,
  border: 1,
  /** The rule on the left of the open or active item (DESIGN §7.2). */
  activeRule: 3,
  /** Focus ring width (DESIGN §13). */
  focusRing: 2,
  icon: 16,
  /** Icons in toolbars, the app bar and the tab bar (DESIGN §8.1). */
  iconLg: 20,
  /** The mobile app bar and the bottom tab bar, before the safe-area inset (DESIGN §7.3, §7.4a). */
  barH: 56,
  /** The Capture circle in the tab bar (DESIGN §7.3). */
  capture: 48,
  /** The PLOS mark in the app bar. */
  mark: 28,
  /** Count badge height (DESIGN §8.5). */
  badgeH: 18,
  /** The sheet's drag handle (DESIGN §8.15). */
  handleW: 36,
  handleH: 4,
  /** Forms and auth cards don't grow past this (DESIGN §14.14). */
  authCardMax: 400,
} as const;

/** Widths of the layout (DESIGN §6.3), in dp. */
export const layout = {
  /** From here the window counts as a tablet. */
  tablet: 700,
  /** Reading and writing screens. */
  readingMax: 720,
  /** Screens that use the whole width, such as the Board. */
  contentMax: 1120,
  /** The list beside an open item: 40% of the window within these. */
  listShare: 0.4,
  listMin: 280,
  listMax: 400,
} as const;

/** `elevation-1` (DESIGN §6.2): floating layers such as sheets and toasts. */
export function elevation1(colors: Palette) {
  return { boxShadow: `0 4px 16px ${colors.shadowColor}` } as const;
}

/** Toast timing (DESIGN §8.14). */
export const toastMs = { plain: 6000, withAction: 10000 } as const;

/** Press and disabled feedback (DESIGN §11.2 `motion-fast`; disabled as on the web). */
export const feedback = { pressScale: 0.97, disabledOpacity: 0.5, sheenOpacity: 0.35 } as const;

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

const PILLAR_COLOURS = {
  HEALTH: "pillarHealth",
  FINANCE: "pillarFinance",
  CAREER: "pillarCareer",
  BUSINESS: "pillarBusiness",
  RELATIONSHIPS: "pillarRelationships",
  LEARNING: "pillarLearning",
  MIND: "pillarMind",
  HOME: "pillarHome",
} as const satisfies Record<string, keyof Palette>;

export type PillarColourKey = keyof typeof PILLAR_COLOURS;

/** A pillar's marker colour (DESIGN §3.3): markers only, never the only signal. */
export function pillarColour(colors: Palette, key: PillarColourKey): string {
  return colors[PILLAR_COLOURS[key]];
}
