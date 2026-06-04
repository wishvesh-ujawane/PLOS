import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

/**
 * Edge-safe NextAuth instance for middleware.
 * Does NOT load the Prisma adapter or Nodemailer (those are Node-only).
 * It can still read the session cookie and gate routes.
 */
const { auth: middleware } = NextAuth(authConfig);

export default middleware;

export const config = {
  // Protect pages only. API routes handle auth via requireUserId().
  matcher: [
    "/((?!api|login|verify|_next/static|_next/image|favicon.ico|icons).*)",
  ],
};
