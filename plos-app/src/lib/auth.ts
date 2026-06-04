import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/db";
import { authConfig } from "@/lib/auth.config";
import { SESSION_COOKIE_NAME } from "@/lib/auth-cookie";

/**
 * Full NextAuth (v5) configuration — Node runtime only.
 * - Email/password auth is handled via our own /api/auth/sign-in and
 *   /api/auth/register routes (they hash with bcrypt and create Session rows
 *   directly, then set the session cookie). NextAuth here just reads those
 *   sessions via the Prisma adapter.
 * - The Credentials provider below exists only to satisfy NextAuth v5's
 *   requirement that at least one provider is registered; it never authorizes.
 * - We pin the cookie name to a single value across all environments so the
 *   cookie we set in /api/auth/* always matches the one NextAuth reads back,
 *   regardless of NEXTAUTH_URL or NODE_ENV mismatches (Codespaces HTTPS dev,
 *   Vercel prod, local http dev).
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  session: { strategy: "database" },
  cookies: {
    sessionToken: {
      name: SESSION_COOKIE_NAME,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        // `secure` is enforced at write time in auth-cookie.ts based on the
        // request protocol; here we leave it false so NextAuth's internal
        // reads don't accidentally drop the cookie on non-HTTPS dev.
        secure: false,
      },
    },
  },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      // Always return null — sign-in goes through /api/auth/sign-in instead.
      authorize: async () => null,
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
      }
      return session;
    },
  },
});
