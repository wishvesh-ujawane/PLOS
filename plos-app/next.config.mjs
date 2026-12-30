/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // `next dev` only: lets the Replit preview host load dev resources, or pages never hydrate.
  allowedDevOrigins: process.env.REPLIT_DEV_DOMAIN ? [process.env.REPLIT_DEV_DOMAIN] : [],
  experimental: {
    // Reuse a visited page's server payload for 30 s on back-and-forth navigation,
    // the same freshness window as TanStack Query (src/lib/query.ts). Without it the
    // Board (prefilled on the server) would show its skeleton again on every return.
    staleTimes: { dynamic: 30 },
  },
  async headers() {
    return [
      {
        // Apply to all routes
        source: "/(.*)",
        headers: [
          // Prevent MIME-type sniffing
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Block framing entirely (no embedding in iframes)
          { key: "X-Frame-Options", value: "DENY" },
          // The full Content-Security-Policy (with a script nonce) is set per request in src/proxy.ts.
          // Minimal referrer info sent cross-origin
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Disable unnecessary browser features
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(self), geolocation=(), payment=()",
          },
          // HTTPS-only for 1 year (Vercel sets this too, but be explicit)
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          // Stop IE/Chrome from guessing content types
          { key: "X-DNS-Prefetch-Control", value: "on" },
        ],
      },
      {
        // Icons, manifest and robots rarely change: one day fresh, then refreshed in the
        // background. `/_next/static` is already immutable; `sw.js` stays uncached so
        // service-worker updates apply at once.
        source:
          "/:file(icon.svg|icon-192.svg|icon-512.svg|icon-maskable.svg|apple-icon.svg|manifest.json|robots.txt|favicon.ico)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
    ];
  },
};

export default nextConfig;
