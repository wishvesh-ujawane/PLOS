/**
 * Where to go after signing in (ARCHITECTURE §7.5 #20). Only same-site paths
 * are honoured, so a crafted `callbackUrl` can't send the user to another site.
 */
export const HOME_PATH = "/dashboard";

const BASE = "http://plos.invalid";

export function safeRedirectPath(candidate: string | null | undefined): string {
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//")) return HOME_PATH;
  if (candidate.includes("\\") || /[\u0000-\u001f]/.test(candidate)) return HOME_PATH;
  let url: URL;
  try {
    url = new URL(candidate, BASE);
  } catch {
    return HOME_PATH;
  }
  if (url.origin !== BASE) return HOME_PATH;
  const path = `${url.pathname}${url.search}${url.hash}`;
  // URL parsing removes dot segments (`/.//evil.example` becomes `//evil.example`),
  // so the returned value is checked again: it must stay a same-site path.
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return HOME_PATH;
  if (new URL(path, BASE).origin !== BASE) return HOME_PATH;
  if (path.startsWith("/login") || path.startsWith("/api/")) return HOME_PATH;
  return path;
}
