import { ArrowDown, ArrowUp } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Field } from "~/components/ui/Field";
import { IconButton } from "~/components/ui/IconButton";
import { Notice } from "~/components/ui/Notice";
import { useToast } from "~/components/ui/Toast";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { space } from "~/lib/theme";
import { errorText, useOnline, usePillars, useSettingsChanges } from "./hooks";

type PillarRow = { id: string; name: string };

/** Pillars (DESIGN §14.13): rename the eight pillars and set their order. */
export function PillarsSection() {
  const pillars = usePillars();
  return (
    <QueryRegion query={pillars} what="your pillars" isEmpty={(l) => l.length === 0} empty={null}>
      {(list) => (
        <>
          <NamesCard list={list} />
          <OrderCard list={list} />
        </>
      )}
    </QueryRegion>
  );
}

/** Also the first step of setup (FR-ONB-01 (1)). */
export function NamesCard({ list }: { list: PillarRow[] }) {
  const { online, hint } = useOnline();
  const changes = useSettingsChanges();
  const toast = useToast();
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const edited = list.filter((p) => names[p.id] !== undefined && names[p.id]?.trim() !== p.name);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Names
      </AppText>
      {list.map((p, index) => (
        <Field
          key={p.id}
          label={`Pillar ${index + 1}`}
          value={names[p.id] ?? p.name}
          maxLength={40}
          onChangeText={(v) => setNames((n) => ({ ...n, [p.id]: v }))}
        />
      ))}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button
        label="Save names"
        disabled={!online || edited.length === 0 || edited.some((p) => !names[p.id]?.trim())}
        accessibilityHint={hint}
        loading={changes.renamePillar.isPending}
        onPress={async () => {
          setError(null);
          try {
            for (const p of edited)
              await changes.renamePillar.mutateAsync({ id: p.id, name: names[p.id]?.trim() ?? "" });
            setNames({});
            toast("Names saved");
          } catch (e) {
            setError(errorText(e));
          }
        }}
      />
    </Card>
  );
}

function OrderCard({ list }: { list: PillarRow[] }) {
  const { online } = useOnline();
  const changes = useSettingsChanges();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const busy = changes.reorderPillars.isPending;

  function move(index: number, by: -1 | 1) {
    const ids = list.map((p) => p.id);
    const target = index + by;
    const a = ids[index];
    const b = ids[target];
    if (a === undefined || b === undefined) return;
    ids[index] = b;
    ids[target] = a;
    setError(null);
    changes.reorderPillars.mutate(ids, {
      onSuccess: () => toast("Order saved"),
      onError: (e) => setError(errorText(e)),
    });
  }

  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Order
      </AppText>
      <AppText variant="small" tone="inkMuted">
        The Board shows the pillars in this order.
      </AppText>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {list.map((p, i) => (
        <View key={p.id} style={styles.row}>
          <AppText style={styles.grow}>{p.name}</AppText>
          <IconButton
            icon={ArrowUp}
            label={`Move ${p.name} up`}
            disabled={!online || busy || i === 0}
            onPress={() => move(i, -1)}
          />
          <IconButton
            icon={ArrowDown}
            label={`Move ${p.name} down`}
            disabled={!online || busy || i === list.length - 1}
            onPress={() => move(i, 1)}
          />
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space[1] },
  grow: { flex: 1 },
});
