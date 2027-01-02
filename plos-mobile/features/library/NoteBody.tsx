import {
  formatJson,
  isFormatted,
  parseNote,
  type NoteBlock,
  type NoteInline,
} from "@/lib/note-format";
import * as Linking from "expo-linking";
import { useMemo, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { useToast } from "~/components/ui/Toast";
import { noteChunks } from "~/features/inbox/long-note";
import { fontWeight, radius, size, space, useTheme } from "~/lib/theme";
import { firstParts, PARTS_FIRST, PARTS_MORE } from "./parts";

/** Lines of one paragraph drawn as one block, so a huge one stays usable. */
const LINES_AT_ONCE = 40;

/**
 * A saved note shown by its format, with the text as written one tap away
 * (DESIGN §8.31, §17.13): the web's reading of it, drawn with native parts.
 */
export function NoteBody({ text }: { text: string }) {
  const [original, setOriginal] = useState(false);
  const [limit, setLimit] = useState(PARTS_FIRST);
  const json = useMemo(() => formatJson(text), [text]);
  const blocks = useMemo(() => (json === null ? parseNote(text) : []), [json, text]);
  const formatted = json !== null || isFormatted(blocks);
  const { shown, left } = useMemo(() => firstParts(blocks, limit), [blocks, limit]);

  return (
    <View style={styles.body}>
      {original || !formatted ? (
        <Chunks text={text} />
      ) : json !== null ? (
        <Code text={json} />
      ) : (
        <>
          {shown.map((block, index) => (
            <Block key={index} block={block} />
          ))}
          {left > 0 ? (
            <Button
              label="Show more"
              variant="secondary"
              accessibilityHint={`${left.toLocaleString("en-IN")} more lines are not shown yet`}
              onPress={() => setLimit((now) => now + PARTS_MORE)}
            />
          ) : null}
        </>
      )}
      {formatted ? (
        <Button
          label={original ? "Show formatted" : "Show original"}
          variant="ghost"
          onPress={() => setOriginal((shown) => !shown)}
        />
      ) : null}
    </View>
  );
}

/** Long plain text, in pieces (`noteChunks`). */
function Chunks({ text, mono = false }: { text: string; mono?: boolean }) {
  return (
    <View>
      {noteChunks(text).map((chunk, index) => (
        <AppText
          key={index}
          selectable
          variant={mono ? "small" : "body"}
          style={mono ? styles.mono : undefined}
        >
          {chunk}
        </AppText>
      ))}
    </View>
  );
}

function Code({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.code, { backgroundColor: colors.surfaceSunken }]}>
      <Chunks text={text} mono />
    </View>
  );
}

function Block({ block }: { block: NoteBlock }) {
  const { colors } = useTheme();
  const inline = useInline();
  switch (block.type) {
    case "heading":
      return (
        <AppText
          variant={block.level < 3 ? "subheading" : "body"}
          strong
          selectable
          accessibilityRole="header"
        >
          {inline(block.inline)}
        </AppText>
      );
    case "p":
    case "quote": {
      const quote = block.type === "quote";
      const groups = [];
      for (let from = 0; from < block.lines.length; from += LINES_AT_ONCE) {
        groups.push(block.lines.slice(from, from + LINES_AT_ONCE));
      }
      return (
        <View style={quote ? [styles.quote, { borderLeftColor: colors.line }] : undefined}>
          {groups.map((lines, index) => (
            <AppText key={index} selectable tone={quote ? "inkMuted" : "ink"}>
              {lines.map((line, i) => (
                <Text key={i}>
                  {i > 0 ? "\n" : ""}
                  {inline(line)}
                </Text>
              ))}
            </AppText>
          ))}
        </View>
      );
    }
    case "pre":
      return <Code text={block.text} />;
    case "rule":
      return <View style={[styles.rule, { backgroundColor: colors.line }]} />;
    case "list":
      return (
        <View style={styles.list}>
          {block.items.map((item, index) => (
            <View key={index} style={[styles.item, { paddingLeft: space[4] * item.depth }]}>
              <AppText
                style={styles.marker}
                accessibilityLabel={
                  item.checked === undefined ? undefined : item.checked ? "Done" : "Not done"
                }
              >
                {item.checked !== undefined
                  ? item.checked
                    ? "☑"
                    : "☐"
                  : block.ordered
                    ? `${item.number}.`
                    : "•"}
              </AppText>
              <AppText selectable style={styles.itemText}>
                {inline(item.inline)}
              </AppText>
            </View>
          ))}
        </View>
      );
    default: {
      const exhaustive: never = block;
      return exhaustive;
    }
  }
}

/** The runs of one line; web links open in the browser. */
function useInline() {
  const { colors } = useTheme();
  const toast = useToast();
  const draw = (parts: NoteInline[]): ReactNode[] =>
    parts.map((part, index) => {
      switch (part.type) {
        case "text":
          return part.text;
        case "code":
          return (
            <Text key={index} style={[styles.mono, { backgroundColor: colors.surfaceSunken }]}>
              {part.text}
            </Text>
          );
        case "bold":
          return (
            <Text key={index} style={styles.bold}>
              {draw(part.parts)}
            </Text>
          );
        case "italic":
          return (
            <Text key={index} style={styles.italic}>
              {draw(part.parts)}
            </Text>
          );
        case "link":
          return (
            <Text
              key={index}
              accessibilityRole="link"
              style={[styles.link, { color: colors.accent }]}
              onPress={() =>
                void Linking.openURL(part.href).catch(() => toast("Couldn't open that link."))
              }
            >
              {part.text}
            </Text>
          );
        default: {
          const exhaustive: never = part;
          return exhaustive;
        }
      }
    });
  return draw;
}

const styles = StyleSheet.create({
  body: { gap: space[3] },
  code: { borderRadius: radius.md, padding: space[3] },
  // Android's own monospace font.
  mono: { fontFamily: "monospace" },
  quote: { borderLeftWidth: size.focusRing, paddingLeft: space[3] },
  rule: { height: size.border },
  list: { gap: space[1] },
  item: { flexDirection: "row", gap: space[2] },
  marker: { minWidth: space[4] },
  itemText: { flex: 1 },
  bold: { fontWeight: fontWeight.semibold },
  italic: { fontStyle: "italic" },
  link: { textDecorationLine: "underline" },
});
