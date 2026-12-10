/**
 * Public (browser-safe) environment values. Only `NEXT_PUBLIC_*` variables may
 * appear here; Next.js inlines them at build time (ARCHITECTURE §11.2).
 */
export const publicEnv = {
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "",
  vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "",
} as const;
