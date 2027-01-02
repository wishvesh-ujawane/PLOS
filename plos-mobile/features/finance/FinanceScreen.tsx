import { addMonths, formatDay, formatMonth, todayIst } from "@/lib/dates";
import { formatMoney, fromPaise, parseMoneyInput, toPaise } from "@/lib/money";
import { router, useLocalSearchParams } from "expo-router";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { Field } from "~/components/ui/Field";
import { IconButton } from "~/components/ui/IconButton";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { Progress } from "~/components/ui/Progress";
import { ScrollTabs } from "~/components/ui/ScrollTabs";
import { SegmentedControl } from "~/components/ui/SegmentedControl";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { choiceFrom } from "~/features/shell/links";
import { useSaving } from "~/features/shared/use-save-edit";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { ApiError } from "~/lib/api/client";
import { useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import {
  useHoldings,
  useImportHistory,
  useLoanTerms,
  useLoans,
  useOverview,
  useTransactions,
} from "./hooks";
import { CLASS_LABELS, type BudgetLine, type Loan } from "./schemas";

type Tab = "overview" | "transactions" | "budgets" | "investments" | "imports";
const TABS: readonly { value: Tab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "transactions", label: "Transactions" },
  { value: "budgets", label: "Budgets" },
  { value: "investments", label: "Investments & loans" },
  { value: "imports", label: "Imports" },
];
const TAB_VALUES = TABS.map((t) => t.value);
const NEEDS_CONNECTION = "Needs a connection";

const money = (value: string | null | undefined) =>
  value === null || value === undefined ? "—" : formatMoney(value);
const shiftMonth = (month: string, by: number) => addMonths(`${month}-01`, by).slice(0, 7);

/** Finance (PRD §7.10, DESIGN §14.5). Read from the saved copy; imports and loan terms need a connection. */
export function FinanceScreen() {
  // The tab is in the route, as on the web, so a link can open one (`/finance?tab=budgets`).
  const params = useLocalSearchParams<{ tab?: string }>();
  const tab = choiceFrom(params.tab, TAB_VALUES, "overview");
  const setTab = (next: Tab) => router.setParams({ tab: next });
  const [month, setMonth] = useState(todayIst().slice(0, 7));
  return (
    <>
      <ScrollTabs label="Finance sections" value={tab} tabs={TABS} onChange={setTab} />
      {tab === "overview" || tab === "budgets" ? (
        <View style={styles.month}>
          <IconButton
            icon={ChevronLeft}
            label="Previous month"
            onPress={() => setMonth((m) => shiftMonth(m, -1))}
          />
          <AppText strong style={styles.monthLabel}>
            {formatMonth(month)}
          </AppText>
          <IconButton
            icon={ChevronRight}
            label="Next month"
            disabled={month >= todayIst().slice(0, 7)}
            onPress={() => setMonth((m) => shiftMonth(m, 1))}
          />
        </View>
      ) : null}
      {tab === "overview" ? <OverviewTab month={month} /> : null}
      {tab === "transactions" ? <TransactionsTab /> : null}
      {tab === "budgets" ? <BudgetsTab month={month} /> : null}
      {tab === "investments" ? <InvestmentsTab /> : null}
      {tab === "imports" ? <ImportsTab /> : null}
    </>
  );
}

function OverviewTab({ month }: { month: string }) {
  const overview = useOverview(month);
  const today = todayIst();
  return (
    <QueryRegion query={overview} what="your finances" isEmpty={() => false} empty={null}>
      {(o) => (
        <>
          <Card>
            <Stat label="Net worth" value={money(o.netWorth)} />
            <Stat label="Liquid assets" value={money(o.liquidAssets)} />
            <Stat label="Spent this month" value={money(o.monthSpend)} />
            <Stat label="Income this month" value={money(o.monthIncome)} />
            {o.monthPlanned ? (
              <Stat label="Planned spending" value={money(o.monthPlanned)} />
            ) : null}
            {o.emergencyFund ? (
              <Stat
                label="Emergency fund"
                value={`${money(o.emergencyFund.current)} of ${money(o.emergencyFund.target)}`}
              />
            ) : null}
            <AppText variant="small" tone="inkMuted">
              {[
                o.freshness.lastCsvImportAt
                  ? `Last import ${formatDay(o.freshness.lastCsvImportAt.slice(0, 10), { today })}`
                  : "No transactions imported yet",
                o.freshness.lastPlannerSnapshotAt
                  ? `planner ${formatDay(o.freshness.lastPlannerSnapshotAt.slice(0, 10), { today })}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </AppText>
          </Card>
          {o.goalFunding.length > 0 ? (
            <Card>
              <AppText variant="heading" strong accessibilityRole="header">
                Goal funding
              </AppText>
              {o.goalFunding.map((g, index) => (
                <ListRow
                  key={g.goalKey}
                  first={index === 0}
                  title={g.name}
                  secondary={`${money(g.saved)} of ${money(g.target)} · needs ${money(g.monthlyNeeded)} a month`}
                  trailing={g.behind ? <StatusChip label="Behind" tone="attention" /> : null}
                />
              ))}
            </Card>
          ) : null}
        </>
      )}
    </QueryRegion>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText tone="inkMuted">{label}</AppText>
      <AppText strong style={styles.number}>
        {value}
      </AppText>
    </View>
  );
}

function TransactionsTab() {
  const [direction, setDirection] = useState<"ALL" | "EXPENSE" | "INCOME">("ALL");
  const list = useTransactions(direction === "ALL" ? null : direction);
  const { online } = useSyncStatus();
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      <SegmentedControl
        label="Show"
        value={direction}
        options={[
          { value: "ALL", label: "All" },
          { value: "EXPENSE", label: "Spending" },
          { value: "INCOME", label: "Income" },
        ]}
        onChange={setDirection}
      />
      <Card>
        <QueryRegion
          query={{ ...list, data: list.data ? rows : undefined }}
          what="your transactions"
          isEmpty={(r) => r.length === 0}
          empty={
            <AppText tone="inkMuted">No transactions yet. Import a Finance Clarity CSV.</AppText>
          }
        >
          {(r) =>
            r.map((t, index) => (
              <ListRow
                key={t.id}
                first={index === 0}
                title={t.note || t.categoryName}
                secondary={`${formatDay(t.occurredOn)} · ${t.categoryName} · ${CLASS_LABELS[t.class]}`}
                trailing={
                  <AppText
                    strong
                    tone={t.direction === "INCOME" ? "accent" : "ink"}
                    style={styles.number}
                  >
                    {`${t.direction === "INCOME" ? "+" : "−"}${money(t.amount)}`}
                  </AppText>
                }
              />
            ))
          }
        </QueryRegion>
        {list.hasNextPage ? (
          <Button
            label="Load more"
            variant="secondary"
            disabled={!online}
            loading={list.isFetchingNextPage}
            accessibilityHint={online ? undefined : NEEDS_CONNECTION}
            onPress={() => void list.fetchNextPage()}
          />
        ) : null}
      </Card>
    </>
  );
}

function BudgetsTab({ month }: { month: string }) {
  const overview = useOverview(month);
  const line = (b: BudgetLine) => {
    // Paise are whole numbers, so the share and the overspend are exact (AGENTS §5.1).
    const planned = toPaise(b.planned);
    const actual = toPaise(b.actual);
    const share = planned > 0 ? Math.min(actual / planned, 1) : null;
    const over = b.section === "OUTFLOW" && actual > planned;
    return (
      <View key={b.planLineKey} style={styles.budget}>
        <Progress
          label={b.name}
          value={share}
          caption={`${money(b.actual)} of ${money(b.planned)}${over ? ` · over by ${money(fromPaise(actual - planned))}` : ""}`}
        />
      </View>
    );
  };
  return (
    <QueryRegion
      query={overview}
      what="your budgets"
      isEmpty={(o) => o.budgets.length === 0}
      empty={
        <Card>
          <AppText tone="inkMuted">
            No budget yet. Sync the Master Planner on the web to bring in your plan.
          </AppText>
        </Card>
      }
    >
      {(o) => (
        <>
          <Card>
            <AppText variant="heading" strong accessibilityRole="header">
              Spending
            </AppText>
            {o.budgets.filter((b) => b.section === "OUTFLOW").map(line)}
          </Card>
          <Card>
            <AppText variant="heading" strong accessibilityRole="header">
              Income
            </AppText>
            {o.budgets.filter((b) => b.section === "INFLOW").map(line)}
          </Card>
        </>
      )}
    </QueryRegion>
  );
}

function InvestmentsTab() {
  const holdings = useHoldings();
  const loans = useLoans();
  const { online } = useSyncStatus();
  const [terms, setTerms] = useState<Loan | null>(null);
  return (
    <>
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Holdings
        </AppText>
        <QueryRegion
          query={holdings}
          what="your holdings"
          isEmpty={(h) => !h || h.holdings.length === 0}
          empty={<AppText tone="inkMuted">No planner snapshot yet.</AppText>}
        >
          {(h) =>
            h
              ? h.holdings.map((x, index) => (
                  <ListRow
                    key={x.id}
                    first={index === 0}
                    title={x.name}
                    secondary={`${x.category} · invested ${money(x.invested)}${toPaise(x.monthlySip) > 0 ? ` · SIP ${money(x.monthlySip)}` : ""}`}
                    trailing={
                      <AppText strong style={styles.number}>
                        {money(x.currentValue)}
                      </AppText>
                    }
                  />
                ))
              : null
          }
        </QueryRegion>
      </Card>
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Loans
        </AppText>
        <QueryRegion
          query={loans}
          what="your loans"
          isEmpty={(l) => l.length === 0}
          empty={<AppText tone="inkMuted">No loans.</AppText>}
        >
          {(l) =>
            l.map((x, index) => (
              <ListRow
                key={x.liabilityKey}
                first={index === 0}
                title={x.name}
                secondary={[
                  `${money(x.outstanding)} left`,
                  x.emi ? `EMI ${money(x.emi)}` : "EMI not set",
                  x.annualRatePct !== null ? `${x.annualRatePct}%` : null,
                  x.monthsLeft !== null ? `${x.monthsLeft} months left` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                accessibilityHint={online ? "Set the EMI and rate" : NEEDS_CONNECTION}
                onPress={online ? () => setTerms(x) : undefined}
              />
            ))
          }
        </QueryRegion>
      </Card>
      <LoanTermsSheet loan={terms} onClose={() => setTerms(null)} />
    </>
  );
}

function LoanTermsSheet({ loan, onClose }: { loan: Loan | null; onClose: () => void }) {
  const save = useLoanTerms();
  const toast = useToast();
  const [emi, setEmi] = useState("");
  const [rate, setRate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const saving = useSaving(loan?.liabilityKey ?? null);
  const [shownFor, setShownFor] = useState<Loan | null>(null);
  if (loan !== shownFor) {
    setShownFor(loan);
    setEmi(loan?.emi ?? "");
    setRate(loan?.annualRatePct?.toString() ?? "");
    setError(null);
  }
  const typed = emi !== (loan?.emi ?? "") || rate !== (loan?.annualRatePct?.toString() ?? "");
  return (
    <Sheet
      open={loan !== null}
      title={`Loan terms: ${loan?.name ?? ""}`}
      onClose={() => void closeIfAllowed(typed, onClose)}
      busy={saving.pending}
      footer={
        <Button
          label="Save terms"
          fill
          loading={saving.pending}
          onPress={() => {
            if (!loan) return;
            const r = rate.trim() ? Number(rate) : null;
            const amount = parseMoneyInput(emi);
            if (!amount || (r !== null && Number.isNaN(r))) {
              return setError("Enter the EMI, and the rate as a number.");
            }
            setError(null);
            saving.run(
              () => save.mutateAsync({ key: loan.liabilityKey, emi: amount, annualRatePct: r }),
              {
                saved: () => {
                  toast("Loan terms saved");
                  onClose();
                },
                failed: (err) =>
                  setError(err instanceof ApiError ? err.message : "Couldn't save. Try again."),
              },
            );
          }}
        />
      }
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label="EMI (₹)" value={emi} keyboardType="decimal-pad" onChangeText={setEmi} />
      <Field
        label="Interest rate (% a year, optional)"
        value={rate}
        keyboardType="decimal-pad"
        onChangeText={setRate}
      />
    </Sheet>
  );
}

function ImportsTab() {
  const history = useImportHistory();
  const { online } = useSyncStatus();
  const today = todayIst();
  return (
    <>
      <Button
        label="Import a Finance Clarity CSV"
        disabled={!online}
        accessibilityHint={online ? undefined : "Importing needs a connection"}
        onPress={() => router.push("/finance/import")}
      />
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Import history
        </AppText>
        <QueryRegion
          query={history}
          what="your imports"
          isEmpty={(h) => h.length === 0}
          empty={<AppText tone="inkMuted">Nothing imported yet.</AppText>}
        >
          {(h) =>
            h.map((b, index) => (
              <ListRow
                key={b.id}
                first={index === 0}
                title={b.source === "PLANNER_JSON" ? "Planner backup" : "Finance Clarity CSV"}
                secondary={`${formatDay(b.createdAt.slice(0, 10), { today })} · ${b.counts.new} new, ${b.counts.duplicate} already in PLOS`}
                trailing={
                  <StatusChip
                    label={
                      b.errorCode === "UNDONE"
                        ? "Undone"
                        : b.status.charAt(0) + b.status.slice(1).toLowerCase()
                    }
                    tone={
                      b.status === "APPLIED"
                        ? "accent"
                        : b.status === "FAILED"
                          ? "danger"
                          : "neutral"
                    }
                  />
                }
              />
            ))
          }
        </QueryRegion>
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  month: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  monthLabel: { flex: 1, textAlign: "center" },
  stat: { flexDirection: "row", justifyContent: "space-between", gap: space[3] },
  number: { fontVariant: ["tabular-nums"] },
  budget: { paddingVertical: space[1] },
});
