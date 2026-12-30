/** Pure parts of speaking instead of typing (DESIGN §8.32). */

/** What was heard goes after what's already there, on the same line. */
export function appendSpoken(current: string, heard: string): string {
  const words = heard.trim();
  if (!words) return current;
  if (!current) return words;
  return /\s$/.test(current) ? `${current}${words}` : `${current} ${words}`;
}

/** Why listening stopped, or `null` when there's nothing to tell (silence, or stopped). */
export function dictationProblem(code: string): string | null {
  switch (code) {
    case "no-speech":
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return "Voice is blocked. Allow the microphone for this site in your browser's settings.";
    case "audio-capture":
      return "No microphone found.";
    case "network":
      return "Voice needs a connection. Check yours and try again.";
    default:
      return "Voice stopped working. Try again, or type instead.";
  }
}

/** Reply text as it should be read aloud: the words, without Markdown marks. */
export function speakable(text: string): string {
  return text
    .replace(/\[([^\]\n]{0,300})\]\([^)\s]{0,2000}\)/g, "$1")
    .replace(/^[ \t]*(?:[-*•]|#{1,6})[ \t]+/gm, "")
    .replace(/\*\*|`/g, "")
    .trim();
}

/**
 * The next stretch of a reply that can be read out: up to the last finished
 * sentence or line, or everything once the reply is complete.
 */
export function nextToSpeak(text: string, from: number, complete: boolean) {
  let upto = complete ? text.length : from;
  if (!complete) {
    for (const end of text.slice(from).matchAll(/[.!?।](?=\s)|\n/g)) {
      upto = from + end.index + end[0].length;
    }
  }
  return { say: speakable(text.slice(from, upto)), upto };
}

/** How much of a reply to show after `ms` more, so it looks written rather than dropped in. */
export function reveal(shown: number, total: number, ms: number): number {
  // Faster when far behind, so long replies don't keep the owner waiting.
  const perSecond = Math.min(400, Math.max(40, (total - shown) * 1.2));
  return Math.min(total, shown + Math.max(1, Math.round((perSecond * ms) / 1000)));
}
