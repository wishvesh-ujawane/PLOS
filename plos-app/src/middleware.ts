export { auth as middleware } from "@/lib/auth";

export const config = {
  // Protect everything except auth pages, api/auth, static assets, and the marketing/root.
  matcher: [
    "/((?!api/auth|login|verify|_next/static|_next/image|favicon.ico|icons).*)",
  ],
};
