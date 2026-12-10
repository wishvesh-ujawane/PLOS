"use client";

import * as React from "react";
import { Ellipsis, Plus, Trash2 } from "lucide-react";
import {
  AiBadge,
  Badge,
  CountBadge,
  FilterChip,
  PillarChip,
  StatusChip,
} from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardEyebrow,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/menu";
import { Notice, PageBanner } from "@/components/ui/notice";
import { ProgressBar, ScoreScale } from "@/components/ui/progress";
import { Sheet } from "@/components/ui/sheet";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { Money, Stat } from "@/components/ui/stat";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { notify, notifyUndo } from "@/components/ui/toast";
import { IconButton } from "@/components/ui/tooltip";
import { PILLAR_KEYS } from "@/lib/pillars";
import { DesignSection } from "./DesignSection";

type Theme = "system" | "light" | "dark";

/** Every shared component and state (IMPLEMENTATION-PLAN 4.1–4.4). */
export function DesignShowcase({ children }: { children?: React.ReactNode }) {
  const [theme, setTheme] = React.useState<Theme>("system");
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [filters, setFilters] = React.useState<string[]>(["Overdue"]);

  React.useEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.theme;
    if (theme === "system") delete root.dataset.theme;
    else root.dataset.theme = theme;
    return () => {
      if (previous) root.dataset.theme = previous;
      else delete root.dataset.theme;
    };
  }, [theme]);

  return (
    <div className="mx-auto max-w-[1120px] space-y-8 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="animate-rise text-page font-semibold desktop:text-hero">Design system</h1>
        <div role="group" aria-label="Theme" className="flex gap-1">
          {(["system", "light", "dark"] as const).map((t) => (
            <FilterChip key={t} selected={theme === t} onClick={() => setTheme(t)}>
              {t[0]!.toUpperCase() + t.slice(1)}
            </FilterChip>
          ))}
        </div>
      </div>

      <DesignSection title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Create task</Button>
          <Button variant="secondary">Import file</Button>
          <Button variant="ghost">Snooze</Button>
          <Button variant="destructive">Delete</Button>
          <Button variant="destructive-ghost">
            <Trash2 aria-hidden="true" />
            Delete
          </Button>
          <Button loading>Saving</Button>
          <Button disabled>Disabled</Button>
          <IconButton label="More actions">
            <Ellipsis aria-hidden="true" />
          </IconButton>
          <Button variant="secondary" size="sm">
            <Plus aria-hidden="true" />
            Capture
          </Button>
        </div>
      </DesignSection>

      <DesignSection title="Badges and chips">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 text-body">
            Approvals <CountBadge count={3} label="approvals waiting" />
          </span>
          <StatusChip tone="ok">On track</StatusChip>
          <StatusChip tone="attention">At risk</StatusChip>
          <StatusChip tone="danger">Failed</StatusChip>
          <StatusChip>Paused</StatusChip>
          <AiBadge onClick={() => notify("Why this? Suggested from your weekly review.")} />
          <Badge variant="outline">v1 badge</Badge>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {PILLAR_KEYS.map((key) => (
            <PillarChip key={key} pillar={key} />
          ))}
        </div>
        <div role="group" aria-label="Filters" className="mt-3 flex flex-wrap gap-2">
          {["Overdue", "Today", "AI-created"].map((f) => (
            <FilterChip
              key={f}
              selected={filters.includes(f)}
              onClick={() =>
                setFilters((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]))
              }
            >
              {f}
            </FilterChip>
          ))}
        </div>
      </DesignSection>

      <DesignSection title="Cards">
        <div className="grid gap-4 tablet:grid-cols-2">
          <Card>
            <CardHeader>
              <CardEyebrow>Default</CardEyebrow>
              <CardTitle>Weekly review</CardTitle>
            </CardHeader>
            <CardContent className="text-body">Body text inside a default card.</CardContent>
            <CardFooter>
              <span className="text-small text-ink-muted">Updated 2 days ago</span>
              <Button variant="secondary" size="sm">
                Open review
              </Button>
            </CardFooter>
          </Card>
          <Card variant="alert">
            <CardHeader>
              <CardTitle>Needs attention</CardTitle>
            </CardHeader>
            <CardContent className="text-body">Budget for Groceries is ₹4,200 over.</CardContent>
          </Card>
          <Card variant="alert-clear">
            <CardHeader>
              <CardTitle>Nothing needs your attention</CardTitle>
            </CardHeader>
            <CardContent className="text-small text-ink-muted">Checked at 7:00 AM.</CardContent>
          </Card>
          <Card variant="focus">
            <CardHeader>
              <CardEyebrow>One thing today</CardEyebrow>
              <CardTitle>Draft the Q1 savings plan</CardTitle>
            </CardHeader>
            <CardContent className="text-small text-ink-muted">Set at 7:12 AM</CardContent>
          </Card>
          <Card variant="pillar" pillar="HEALTH">
            <CardHeader>
              <CardTitle>Health</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <ScoreScale score={7} label="Health score" />
              <p className="text-small text-ink-muted">+1 since last week</p>
            </CardContent>
          </Card>
          <Card variant="pillar" pillar="FINANCE">
            <CardHeader>
              <CardTitle>Finance</CardTitle>
            </CardHeader>
            <CardContent>
              <ScoreScale score={null} label="Finance score" />
              <p className="mt-2 text-small text-ink-muted">Not rated</p>
            </CardContent>
          </Card>
        </div>
      </DesignSection>

      <DesignSection title="Values and progress">
        <div className="grid gap-6 tablet:grid-cols-3">
          <Stat
            label="Net worth"
            value={<Money value="1850000" />}
            comparison={
              <>
                <Money value="32000" signed /> since last month
              </>
            }
          />
          <Stat
            label="Spent this month"
            value={<Money value="-2500" />}
            comparison="₹4,200 over plan"
          />
          <Stat label="Compact" value={<Money value="12000000" compact />} size="display" />
        </div>
        <div className="mt-6 grid gap-6 tablet:grid-cols-2">
          <ProgressBar
            label="Emergency fund"
            value={62000}
            max={100000}
            target={70000}
            valueText="62% · ₹62,000 of ₹1,00,000"
          />
          <ProgressBar
            label="Groceries budget"
            value={14200}
            max={10000}
            behind
            valueText="142% · ₹14,200 of ₹10,000"
          />
        </div>
      </DesignSection>

      <DesignSection title="Notices and states">
        <div className="space-y-3">
          <Notice>Last import was 9 days ago.</Notice>
          <Notice tone="success">Imported 214 transactions.</Notice>
          <Notice
            tone="attention"
            action={
              <Button variant="ghost" size="sm">
                Import now
              </Button>
            }
          >
            Planner data is 12 days old.
          </Notice>
          <Notice tone="danger">Couldn&apos;t save. Your data is safe. Try again.</Notice>
          <PageBanner tone="attention" onDismiss={() => notify("Banner dismissed")}>
            AI is paused. Showing rule-based suggestions.
          </PageBanner>
        </div>
        <div className="mt-4 grid gap-4 tablet:grid-cols-3">
          <Card>
            <CardContent>
              <SkeletonRegion label="Loading tasks" />
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <EmptyState
                title="No tasks for today."
                description="Capture one, or pick from your inbox."
                action={<Button variant="secondary">Capture</Button>}
              />
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <ErrorState onRetry={() => notify("Retrying")} code="INTERNAL-3f2a" />
            </CardContent>
          </Card>
        </div>
      </DesignSection>

      <DesignSection title="Overlays">
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setDialogOpen(true)}>
            Open dialog
          </Button>
          <Button variant="secondary" onClick={() => setConfirmOpen(true)}>
            Delete item
          </Button>
          <Button variant="secondary" onClick={() => setSheetOpen(true)}>
            Open sheet
          </Button>
          <Button variant="secondary" onClick={() => setPanelOpen(true)}>
            Open side panel
          </Button>
          <Menu>
            <MenuTrigger asChild>
              <Button variant="secondary">Open menu</Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => notify("Moved up")}>Move up</MenuItem>
              <MenuItem onSelect={() => notify("Moved down")}>Move down</MenuItem>
              <MenuSeparator />
              <MenuItem destructive onSelect={() => setConfirmOpen(true)}>
                Delete
              </MenuItem>
            </MenuContent>
          </Menu>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="secondary">Open popover</Button>
            </PopoverTrigger>
            <PopoverContent>
              <p className="text-body">Popover content.</p>
            </PopoverContent>
          </Popover>
          <Button
            variant="secondary"
            onClick={() => notifyUndo("Task done", () => notify("Undone"))}
          >
            Show undo toast
          </Button>
        </div>
        <Tabs defaultValue="overview" className="mt-6">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="transactions">Transactions</TabsTrigger>
            <TabsTrigger value="budgets">Budgets</TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="py-3 text-body">
            Overview panel
          </TabsContent>
          <TabsContent value="transactions" className="py-3 text-body">
            Transactions panel
          </TabsContent>
          <TabsContent value="budgets" className="py-3 text-body">
            Budgets panel
          </TabsContent>
        </Tabs>
      </DesignSection>

      {children}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setDirty(false);
        }}
        title="New task"
        dirty={dirty}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => setDialogOpen(false)}>Create task</Button>
          </>
        }
      >
        <label className="block text-small font-semibold" htmlFor="design-title">
          Title
        </label>
        <input
          id="design-title"
          className="mt-1 h-11 w-full rounded-md border border-line-strong bg-surface-sunken px-3 tablet:h-10"
          onChange={() => setDirty(true)}
        />
      </Dialog>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete 'Plot loan prepayment'?"
        description="This can't be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          setConfirmOpen(false);
          notify("Deleted");
        }}
      />
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen} title="Capture">
        <p className="text-body">Bottom sheet content.</p>
      </Sheet>
      <Sheet open={panelOpen} onOpenChange={setPanelOpen} side="right" title="Task details">
        <p className="text-body">Side panel content.</p>
      </Sheet>
    </div>
  );
}
