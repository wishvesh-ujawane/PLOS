/**
 * Web addresses in a saved text (B-03, DESIGN §14.3, §14.9a). Only the text is read:
 * an address is never opened or looked up. Pure.
 */
export interface FoundLink {
  /** As written, without the punctuation and brackets around it. */
  url: string;
  /** The host without "www.", e.g. "example.com". */
  site: string;
}

// `git+https://` and the like aren't web addresses.
const CANDIDATE = /(?<![a-z0-9+])https?:\/\/[^\s<>"`\u200B]+/gi;
const TRAILING = /[.,;:!?'*([{…”’»。、，]/;
const OPENER: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/** Drops what ends a sentence or closes a bracket that was opened before the address. */
function trimAddress(text: string): string {
  const count = (mark: string) => text.split(mark).length - 1;
  const unopened: Record<string, number> = {};
  for (const [close, open] of Object.entries(OPENER)) unopened[close] = count(close) - count(open);
  let end = text.length;
  for (; end > 0; end -= 1) {
    const last = text[end - 1]!;
    if (TRAILING.test(last)) continue;
    if (!((unopened[last] ?? 0) > 0)) break;
    unopened[last]! -= 1;
  }
  return text.slice(0, end);
}

/** The site of an http or https address; `null` for anything else. */
export function siteName(url: string): string | null {
  try {
    const { protocol, hostname } = new URL(url);
    if ((protocol !== "http:" && protocol !== "https:") || !/[a-z0-9]/.test(hostname)) return null;
    return hostname.replace(/^www\.(?=.*\.)/, "");
  } catch {
    return null;
  }
}

/** The first web address in the text. */
export function findLink(text: string): FoundLink | null {
  for (const [candidate] of text.matchAll(CANDIDATE)) {
    const url = trimAddress(candidate);
    const site = siteName(url);
    if (site !== null) return { url, site };
  }
  return null;
}

/** The link, when the line holds nothing else. */
function onlyLink(line: string): FoundLink | null {
  const link = findLink(line);
  if (!link) return null;
  const at = line.indexOf(link.url);
  const before = line.slice(0, at);
  const after = line.slice(at + link.url.length);
  return /^[<([{"']*$/.test(before) && /^[.,;:!?>)\]}"']*$/.test(after) ? link : null;
}

/**
 * A text that is a saved link: only a link (`title` is `null`), or a title line and a
 * link line, as the phone's share sends them (FR-MOB-11).
 */
export function sharedLink(text: string): (FoundLink & { title: string | null }) | null {
  const [first, second, ...more] = text
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (first === undefined || more.length > 0) return null;
  if (second === undefined) {
    const link = onlyLink(first);
    return link ? { ...link, title: null } : null;
  }
  const link = findLink(first) ? null : onlyLink(second);
  return link ? { ...link, title: first } : null;
}
