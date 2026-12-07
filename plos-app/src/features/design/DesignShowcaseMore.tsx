"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { BarChart, LineChart, Sparkline, StackedBarChart } from "@/components/ui/charts/charts";
import {
  Field,
  FileDrop,
  MoneyInput,
  MoodControl,
  NumberUnitInput,
  ScoreControl,
  SegmentedControl,
} from "@/components/ui/field";
import { Checklist, DayNavigator, Stepper } from "@/components/ui/flow";
import { Input, Select, Textarea } from "@/components/ui/input";
import { ActionItem, ListRow, TaskRow } from "@/components/ui/list-row";
import { notify } from "@/components/ui/toast";
import { Money } from "@/components/ui/stat";
import { addDays, todayIst } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { DesignSection } from "./DesignSection";

const money = (v: number) => formatMoney(v);
const compact = (v: number) => formatMoney(v, { compact: true });

/** Lists, forms, flows and charts (IMPLEMENTATION-PLAN 4.3–4.4). */
export function DesignShowcaseMore() {
  const today = todayIst();
  const [done, setDone] = React.useState(false);
  const [amount, setAmount] = React.useState<string | null>("185000.00");
  const [score, setScore] = React.useState<number | null>(7);
  const [mood, setMood] = React.useState<number | null>(null);
  const [view, setView] = React.useState<"today" | "week" | "overdue">("today");
  const [title, setTitle] = React.useState("");
  const [step, setStep] = React.useState(0);
  const [date, setDate] = React.useState(today);
  const [items, setItems] = React.useState([
    { id: "a", text: "Validate the idea with 5 people", doneLabel: "2 Dec" as string | null },
    { id: "b", text: "Build a landing page", doneLabel: null as string | null },
  ]);

  return (
    <>
      <DesignSection title="List rows">
        <ul aria-label="Example rows" className="rounded-lg border border-line bg-surface px-4">
          <TaskRow
            title="Pay credit card bill"
            done={done}
            onToggle={setDone}
            onOpen={() => notify("Open details")}
            dueLabel="2 days ago"
            overdue
            pillar="FINANCE"
            estimate="10 min"
            priority="P1"
          />
          <TaskRow
            title="Book annual health checkup"
            done={false}
            onToggle={() => notify("Done")}
            dueLabel="Tomorrow"
            pillar="HEALTH"
            aiCreated
          />
          <ListRow
            title="Groceries"
            secondary={<span>5 Dec · Card</span>}
            meta={<Money value="-1250.50" />}
            onOpen={() => notify("Open transaction")}
          />
        </ul>
        <ul aria-label="Do now" className="mt-4 rounded-lg border border-line bg-surface px-4">
          <ActionItem
            rank={1}
            title="Move ₹10,000 to the emergency fund"
            reason="Salary arrived; fund is 62% of target."
            pillar="FINANCE"
            effort="~5 min"
            done={false}
            onToggle={() => notify("Done")}
            onWhy={() => notify("From: budget rule")}
            onSnooze={(c) => notify(`Snoozed: ${c}`)}
            onNotRelevant={() => notify("Hidden")}
          />
        </ul>
      </DesignSection>

      <DesignSection title="Forms">
        <div className="grid gap-6 tablet:grid-cols-2">
          <Field
            label="Title"
            hint="Verb first, e.g. 'Call the bank'."
            error={title === "x" ? "Use at least 2 characters." : undefined}
          >
            {(p) => <Input {...p} value={title} onChange={(e) => setTitle(e.target.value)} />}
          </Field>
          <Field label="Amount" hint={amount ? `Saved as ${amount}` : "Not a valid amount yet"}>
            {(p) => <MoneyInput {...p} value={amount} onValueChange={setAmount} />}
          </Field>
          <Field label="Weight" optional>
            {(p) => <NumberUnitInput {...p} unit="kg" step="0.1" defaultValue="72.4" />}
          </Field>
          <Field label="Category">
            {(p) => (
              <Select {...p} defaultValue="food">
                <option value="food">Food</option>
                <option value="rent">Rent</option>
              </Select>
            )}
          </Field>
          <Field label="Note" optional className="tablet:col-span-2">
            {(p) => <Textarea {...p} placeholder="e.g. Paid with the HDFC card" />}
          </Field>
          <ScoreControl label="Health score" value={score} onChange={setScore} />
          <MoodControl label="Energy" value={mood} onChange={setMood} />
          <SegmentedControl
            label="Task view"
            value={view}
            onChange={setView}
            options={[
              { value: "today", label: "Today" },
              { value: "week", label: "Week" },
              { value: "overdue", label: "Overdue" },
            ]}
          />
          <FileDrop
            label="Choose file"
            accept=".csv,text/csv"
            acceptLabel="CSV"
            maxBytes={4 * 1024 * 1024}
            onFile={(f) => notify(`Selected ${f.name}`)}
          />
        </div>
      </DesignSection>

      <DesignSection title="Flows">
        <div className="grid gap-6 desktop:grid-cols-2">
          <Card>
            <CardContent>
              <Stepper
                steps={["Upload", "Map categories", "Confirm"]}
                current={step}
                onBack={() => setStep((s) => Math.max(0, s - 1))}
                onContinue={() => (step === 2 ? notify("Imported") : setStep((s) => s + 1))}
                continueLabel={step === 2 ? "Import 214 rows" : undefined}
              >
                <p className="text-body">Step content.</p>
              </Stepper>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-6">
              <DayNavigator
                date={date}
                onChange={setDate}
                today={today}
                strip={Array.from({ length: 7 }, (_, i) => {
                  const d = addDays(date, i - 6);
                  return { date: d, status: i % 3 === 0 ? "missed" : i === 6 ? "none" : "done" };
                })}
              />
              <Checklist
                title="Validate stage"
                items={items}
                onToggle={(id, checked) =>
                  setItems((cur) =>
                    cur.map((it) =>
                      it.id === id ? { ...it, doneLabel: checked ? "Today" : null } : it,
                    ),
                  )
                }
                completeMessage="All done. Move to Launch?"
                completeAction={
                  <Button variant="ghost" size="sm">
                    Move to Launch
                  </Button>
                }
              />
            </CardContent>
          </Card>
        </div>
      </DesignSection>

      <DesignSection title="Charts">
        <div className="grid gap-6 desktop:grid-cols-2">
          <LineChart
            summary="Net worth rose by ₹1.2 L over 6 months."
            categories={["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]}
            series={[
              {
                name: "Actual",
                kind: "actual",
                values: [1_620_000, 1_650_000, 1_700_000, 1_720_000, 1_790_000, 1_850_000],
              },
              {
                name: "Plan",
                kind: "plan",
                values: [1_600_000, 1_650_000, 1_700_000, 1_750_000, 1_800_000, 1_850_000],
              },
            ]}
            format={money}
            axisFormat={compact}
          />
          <BarChart
            summary="Spending was ₹12,000 over the ₹60,000 limit in November."
            data={[
              { label: "Aug", value: 52_000 },
              { label: "Sep", value: 58_500 },
              { label: "Oct", value: 49_000 },
              { label: "Nov", value: 72_000 },
            ]}
            limit={60_000}
            format={money}
            axisFormat={compact}
          />
          <StackedBarChart
            summary="Groceries and transport went over plan this month."
            data={[
              { label: "Groceries", actual: 14_200, plan: 10_000 },
              { label: "Rent", actual: 25_000, plan: 25_000 },
              { label: "Transport", actual: 4_800, plan: 4_000 },
              { label: "Eating out", actual: 3_100, plan: 5_000 },
            ]}
            format={money}
            axisFormat={compact}
          />
          <div className="flex items-center gap-3">
            <span className="text-body">Profit, 30 days</span>
            <Sparkline
              values={[2000, 2600, 2400, 3900, 4100, 5200, 6500]}
              label="Profit, last 30 days: rising from ₹2,000 to ₹6,500"
            />
          </div>
        </div>
      </DesignSection>
    </>
  );
}
