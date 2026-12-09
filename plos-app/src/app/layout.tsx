import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { getPageSession } from "@/server/auth/require";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "PLOS — Personal Life OS",
  description: "Your second brain. Projects, habits, journal, AI coach.",
  applicationName: "PLOS",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "PLOS",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.svg", sizes: "192x192", type: "image/svg+xml" },
      { url: "/icon-512.svg", sizes: "512x512", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-icon.svg", sizes: "180x180", type: "image/svg+xml" }],
    shortcut: ["/icon.svg"],
  },
  formatDetection: {
    telephone: false,
    address: false,
    email: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#101718" },
    { media: "(prefers-color-scheme: dark)", color: "#101718" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Reading the request headers renders every page per request, which the CSP
  // nonce set in proxy.ts needs (Next.js adds it to its own scripts).
  await headers();
  // The owner's theme (DESIGN DD1) is applied on the server, so there's no flash.
  // Dark is the default (owner decision 9 Dec 2026, ADL #51); only LIGHT opts out.
  const theme = (await getPageSession())?.user.theme;
  const dataTheme = theme === "LIGHT" ? "light" : "dark";
  return (
    <html lang="en-IN" data-theme={dataTheme}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
