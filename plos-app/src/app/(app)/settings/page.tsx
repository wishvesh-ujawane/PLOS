"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bell,
  Brain,
  CalendarDays,
  Download,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  Sparkle,
  Target,
  User,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/field";
import { SettingsGroup, SettingsRow } from "@/components/ui/settings-row";
import { apiFetch, queryKeys } from "@/lib/query";
import { useAppStore } from "@/store/useAppStore";

export default function SettingsPage() {
  // Same key and unwrapped shape as every other `/api/me` reader, so the shared cache entry stays consistent.
  const { data } = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => apiFetch<{ user: { email: string } }>("/api/me"),
  });
  const shortcutsEnabled = useAppStore((s) => s.shortcutsEnabled);
  const setShortcutsEnabled = useAppStore((s) => s.setShortcutsEnabled);

  async function handleSignOut() {
    try {
      await fetch("/api/auth/sign-out", { method: "POST" });
    } catch {
      /* ignore — still redirect */
    }
    window.location.href = "/login";
  }

  return (
    <div className="mx-auto max-w-[1280px]">
      <PageHeader
        eyebrow="Workspace preferences"
        title="Settings"
        description="Manage your profile, preferences, and how PLOS works for you."
      />
      <div className="grid items-start gap-6 desktop:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <SettingsGroup
            title="Personal setup"
            description="Shape PLOS around your life and routine."
          >
            <SettingsRow
              icon={User}
              title="About me"
              description="What PLOS knows about you, your notes and life events."
              href="/profile"
            />
            <SettingsRow
              icon={CalendarDays}
              title="Profile & routine"
              description="Your work week and the default day for each type."
              href="/settings/routine"
            />
            <SettingsRow
              icon={LayoutGrid}
              title="Pillars"
              description="Rename the eight pillars and set their order."
              href="/settings/pillars"
            />
          </SettingsGroup>
          <SettingsGroup
            title="AI & memory"
            description="Review what PLOS remembers and how it uses AI."
          >
            <SettingsRow
              icon={Brain}
              title="Memory"
              description="What PLOS remembers about you, and what it shouldn't."
              href="/settings/memory"
            />
            <SettingsRow
              icon={Sparkle}
              title="AI model"
              description="Which AI model PLOS uses, without redeploying."
              href="/settings/ai"
            />
            <SettingsRow
              icon={BarChart3}
              title="AI usage"
              description="AI calls, tokens and cost by feature and month."
              href="/settings/ai-usage"
            />
          </SettingsGroup>
          <SettingsGroup
            title="Workspace"
            description="Manage integrations, imports, and system status."
          >
            <SettingsRow
              icon={Link2}
              title="Connections"
              description="Access tokens for the Master Planner sync."
              href="/settings/connections"
            />
            <SettingsRow
              icon={Download}
              title="Imports & mappings"
              description="Finance Clarity and planner imports, and your category mappings."
              href="/finance?tab=imports"
            />
            <SettingsRow
              icon={Activity}
              title="System health"
              description="Check imports, jobs, backups, AI, email and reviews."
              href="/settings/diagnostics"
            />
            <SettingsRow
              icon={Target}
              title="Success metrics"
              description="How PLOS is doing against its 8-week goals."
              href="/settings/metrics"
            />
          </SettingsGroup>
        </div>

        <div className="space-y-6">
          <SettingsGroup title="Account">
            <li className="space-y-3 px-5 py-4 desktop:px-6">
              <div className="flex items-center gap-4">
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-md bg-accent-soft text-accent"
                >
                  <User className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-small text-ink-muted">Signed in as</p>
                  <p className="truncate text-body font-semibold">
                    {data?.user.email ?? "Loading…"}
                  </p>
                </div>
              </div>
              <Button variant="secondary" onClick={handleSignOut}>
                <LogOut aria-hidden="true" />
                Sign out
              </Button>
            </li>
            <SettingsRow
              icon={Lock}
              title="Data & account"
              description="Export, restore, or delete your account."
              href="/settings/data"
            />
          </SettingsGroup>
          <SettingsGroup title="Preferences">
            <SettingsRow
              icon={Bell}
              title="Notifications"
              description="Push and email reminders, quiet hours and devices."
              href="/settings/notifications"
            />
            <li className="border-t border-line px-5 py-4 desktop:px-6">
              <Switch
                label="Single-key shortcuts"
                description="C to capture, G then a letter to jump. Ctrl K always opens the palette. Saved on this device."
                checked={shortcutsEnabled}
                onChange={setShortcutsEnabled}
              />
            </li>
          </SettingsGroup>
        </div>
      </div>
    </div>
  );
}
