/**
 * Spacing scale (DESIGN §6.1): the only spacing values. In its own file without
 * imports, so the widget's first layout can read it (lib/widget/content.ts).
 */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48 } as const;
