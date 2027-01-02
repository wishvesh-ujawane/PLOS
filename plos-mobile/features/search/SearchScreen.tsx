import { isPillarKey, PILLARS } from "@/lib/pillars";
import { SEARCH_MAX_LENGTH } from "@/lib/validations/search";
import { router, useNavigation } from "expo-router";
import { Clock, ExternalLink, Plus, X } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Keyboard,
  StyleSheet,
  View,
  type TextInputInstance,
} from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { ErrorState } from "~/components/ui/ErrorState";
import { Field } from "~/components/ui/Field";
import { IconButton } from "~/components/ui/IconButton";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { Skeleton } from "~/components/ui/Skeleton";
import { useToast } from "~/components/ui/Toast";
import { CaptureSheet } from "~/features/inbox/CaptureSheet";
import { appRouteFor, openLink } from "~/features/shell/links";
import { SETTINGS, shownGroups, type ShownDestination } from "~/features/shell/nav";
import { ApiError } from "~/lib/api/client";
import { pillarColour, radius, size, space, useTheme } from "~/lib/theme";
import { useRecentSearches, useSearch } from "./hooks";
import { kindIcon } from "./icons";
import { cleanQuery, matchingLabels, type Found, type SearchView } from "./results";

/**
 * Full-screen search (PRD FR-SRC-03, DESIGN §17.12): the palette's "Go to",
 * "Create" and results (§7.4), and the last five searches. Finding records needs
 * a connection; "Go to" and "Create" work offline.
 */
export function SearchScreen() {
  const toast = useToast();
  const [text, setText] = useState("");
  const [capturing, setCapturing] = useState(false);
  const input = useRef<TextInputInstance>(null);
  const { view, error, retry } = useSearch(text);
  const { recent, add, clear } = useRecentSearches();
  useKeyboardOnOpen(input);
  useAnnouncedCount(view);

  const typed = cleanQuery(text);
  const pages = matchingLabels([...shownGroups().flatMap((group) => group.items), SETTINGS], typed);
  const create = matchingLabels([{ label: "Capture" }], typed);

  function open(result: Found) {
    add(typed);
    Keyboard.dismiss();
    void openLink(result.href).catch(() => toast("Couldn't open that link."));
  }

  function goTo(page: ShownDestination) {
    Keyboard.dismiss();
    router.navigate(page.route);
  }

  return (
    <>
      <View style={styles.bar}>
        <View style={styles.grow}>
          <Field
            ref={input}
            label="Search your records"
            placeholder="Search or jump…"
            value={text}
            maxLength={SEARCH_MAX_LENGTH}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onChangeText={setText}
            onSubmitEditing={() => add(text)}
          />
        </View>
        {text ? (
          <IconButton
            icon={X}
            label="Clear the search text"
            onPress={() => {
              setText("");
              input.current?.focus();
            }}
          />
        ) : null}
      </View>

      {view.status === "offline" ? <Notice>Search needs a connection.</Notice> : null}
      {view.status === "offline" || view.status === "idle" ? (
        <RecentSearches
          recent={recent}
          onPick={setText}
          onClear={() => void clear().catch(() => toast("Couldn't clear them. Try again."))}
        />
      ) : null}

      {pages.length > 0 ? (
        <Section title="Go to">
          {pages.map((page, index) => (
            <ListRow
              key={page.label}
              first={index === 0}
              title={page.label}
              icon={page.icon}
              onPress={() => goTo(page)}
            />
          ))}
        </Section>
      ) : null}
      {create.length > 0 ? (
        <Section title="Create">
          <ListRow first title="Capture" icon={Plus} onPress={() => setCapturing(true)} />
        </Section>
      ) : null}

      {view.status === "searching" ? (
        <Card>
          <Skeleton label="Searching your records" />
        </Card>
      ) : null}
      {view.status === "failed" ? (
        <Card>
          <ErrorState
            message={`Couldn't search your records. ${
              error instanceof ApiError ? error.message : "Something went wrong on this phone."
            } Nothing was changed.`}
            onRetry={retry}
          />
        </Card>
      ) : null}
      {view.status === "done" ? <Results view={view} onOpen={open} /> : null}

      <CaptureSheet open={capturing} onClose={() => setCapturing(false)} />
    </>
  );
}

/**
 * `autoFocus` can focus the field while the screen is still sliding in without
 * showing the keyboard, so it's asked for once more when the screen has arrived.
 */
function useKeyboardOnOpen(input: { current: TextInputInstance | null }) {
  const navigation = useNavigation();
  const asked = useRef(false);
  useEffect(
    () =>
      // The stack's event; `useNavigation`'s generic type doesn't name it.
      navigation.addListener("transitionEnd" as "focus", () => {
        if (asked.current) return;
        asked.current = true;
        if (Keyboard.isVisible()) return;
        input.current?.blur();
        input.current?.focus();
      }),
    [navigation, input],
  );
}

/** TalkBack hears how many results arrived, without leaving the search field. */
function useAnnouncedCount(view: SearchView) {
  const count = view.status === "done" ? view.count : null;
  useEffect(() => {
    if (count === null) return;
    AccessibilityInfo.announceForAccessibility(
      count === 0 ? "No matches" : `${count} ${count === 1 ? "result" : "results"}`,
    );
  }, [count]);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card style={styles.section}>
      <AppText variant="eyebrow" strong tone="inkMuted" accessibilityRole="header">
        {title.toUpperCase()}
      </AppText>
      <View>{children}</View>
    </Card>
  );
}

function RecentSearches({
  recent,
  onPick,
  onClear,
}: {
  recent: string[];
  onPick: (text: string) => void;
  onClear: () => void;
}) {
  if (recent.length === 0) return null;
  return (
    <Section title="Recent searches">
      {recent.map((words, index) => (
        <ListRow
          key={words}
          first={index === 0}
          title={words}
          icon={Clock}
          accessibilityLabel={`Search again for ${words}`}
          onPress={() => onPick(words)}
        />
      ))}
      <Button label="Clear recent searches" variant="ghost" onPress={onClear} />
    </Section>
  );
}

function Results({
  view,
  onOpen,
}: {
  view: Extract<SearchView, { status: "done" }>;
  onOpen: (result: Found) => void;
}) {
  return (
    <>
      {view.partial ? <Notice tone="attention">Some results are missing.</Notice> : null}
      {view.count === 0 ? (
        <Card>
          <EmptyState
            title="No matches."
            explanation="Every word you type has to be in the record. Try fewer words."
          />
        </Card>
      ) : null}
      {view.groups.map((group) => (
        <Section key={group.type} title={group.label}>
          {group.items.map((result, index) => (
            <ResultRow
              key={`${result.type}-${result.id}`}
              result={result}
              first={index === 0}
              onPress={() => onOpen(result)}
            />
          ))}
        </Section>
      ))}
    </>
  );
}

function ResultRow({
  result,
  first,
  onPress,
}: {
  result: Found;
  first: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const pillar = result.pillarKey && isPillarKey(result.pillarKey) ? result.pillarKey : null;
  const website = appRouteFor(result.href) === null;
  const name = [
    result.title,
    result.group,
    result.mark,
    pillar ? `${PILLARS[pillar].name} pillar` : null,
    result.excerpt,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <ListRow
      first={first}
      title={result.title}
      secondary={result.excerpt ?? undefined}
      icon={kindIcon(result.type)}
      accessibilityLabel={name}
      accessibilityHint={website ? "Opens on the PLOS website" : undefined}
      trailing={
        result.mark || pillar || website ? (
          <View style={styles.trailing}>
            {result.mark ? <StatusChip label={result.mark} /> : null}
            {pillar ? (
              <View style={[styles.dot, { backgroundColor: pillarColour(colors, pillar) }]} />
            ) : null}
            {website ? <ExternalLink size={size.icon} color={colors.inkMuted} /> : null}
          </View>
        ) : undefined
      }
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
  grow: { flex: 1 },
  section: { gap: space[2] },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
  dot: { width: space[2], height: space[2], borderRadius: radius.full },
});
