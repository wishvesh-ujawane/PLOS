/**
 * Stand-in for lucide-react in unit tests (vitest.config.mts). The shared pillar
 * list (`@/lib/pillars`) names its icons from lucide-react; the app bundles
 * lucide-react-native instead (metro.config.js), which can't load in Node.
 * Tests never draw icons, so each one is an empty component.
 */
const icon = () => null;

export type LucideIcon = typeof icon;

export const BookOpen = icon;
export const Briefcase = icon;
export const HeartPulse = icon;
export const House = icon;
export const Leaf = icon;
export const Store = icon;
export const Users = icon;
export const Wallet = icon;
