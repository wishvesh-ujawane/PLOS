/**
 * Server-sent events (API §7.15): each event is an `event: <name>` line and a
 * `data: <json>` line, separated by a blank line. The same rule as the web's
 * `parseSse` in lib/query.ts (a web-only file). Pure.
 */
export interface SseEvent {
  event: string;
  data: unknown;
}

/** Splits buffered text into complete events and the unfinished rest. */
export function parseSse(buffer: string): { events: SseEvent[]; rest: string } {
  const blocks = buffer.replace(/\r\n/g, "\n").split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: SseEvent[] = [];
  for (const block of blocks) {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (data.length === 0) continue;
    try {
      events.push({ event, data: JSON.parse(data.join("\n")) });
    } catch {
      // Not JSON: the event still arrives, with no data, so the reply can end cleanly.
      events.push({ event, data: null });
    }
  }
  return { events, rest };
}
