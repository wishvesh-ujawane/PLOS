import type { NextAuthConfig } from "next-auth";

/**
 * Edge-safe NextAuth config. No Prisma, no Nodemailer.
 * Used by middleware (which runs in the Edge runtime).
 * The full config in `auth.ts` extends this with the Prisma adapter
 * and Email provider.
 */
export const authConfig = {
  // Trust the forwarded host (required for Codespaces, Vercel preview, etc.).
  trustHost: true,
  pages: {
    signIn: "/login",
    verifyRequest: "/verify",
  },
  // Providers are declared in the full config (auth.ts).
  // Middleware only needs to know how to read the session cookie.
  providers: [],
  callbacks: {
    authorized({ auth }) {
      return !!auth?.user;
    },
  },
} satisfies NextAuthConfig;
