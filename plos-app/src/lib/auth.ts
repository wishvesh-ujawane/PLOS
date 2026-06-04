import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/db";
import { authConfig } from "@/lib/auth.config";

/**
 * Full NextAuth (v5) configuration — Node runtime only.
 * - Email/password auth is handled via our own /api/auth/sign-in and
 *   /api/auth/register routes (they hash with bcrypt and create Session rows
 *   directly, then set the `authjs.session-token` cookie). NextAuth here just
 *   reads those sessions via the Prisma adapter.
 * - The Credentials provider below exists only to satisfy NextAuth v5's
 *   requirement that at least one provider is registered; it never authorizes.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  session: { strategy: "database" },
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
