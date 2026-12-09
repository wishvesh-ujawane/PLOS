"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api } from "@/lib/fetcher";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/field";
import { useAppStore } from "@/store/useAppStore";

export default function SettingsPage() {
  const { data } = useQuery({
    queryKey: ["me"],
    queryFn: () => api<{ data: { user: { email: string } } }>("/api/me"),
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
    <div className="space-y-4 max-w-2xl">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>{data?.data.user.email ?? "Loading…"}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={handleSignOut}>
            Sign out
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>About me</CardTitle>
          <CardDescription>What PLOS knows about you, your notes and life events.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/profile"
            className="font-semibold text-accent underline-offset-4 hover:underline"
          >
            Open About me
          </Link>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Profile &amp; routine</CardTitle>
          <CardDescription>Your work week and the default day for each type.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/settings/routine"
            className="font-semibold text-accent underline-offset-4 hover:underline"
          >
            Edit routine
          </Link>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Notifications</CardTitle>
          <CardDescription>Reminders by push and email, quiet hours and devices.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/settings/notifications"
            className="font-semibold text-accent underline-offset-4 hover:underline"
          >
            Manage notifications
          </Link>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Connections</CardTitle>
          <CardDescription>Access tokens for the Master Planner sync.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/settings/connections"
            className="font-semibold text-accent underline-offset-4 hover:underline"
          >
            Manage connections
          </Link>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Memory</CardTitle>
          <CardDescription>
            What PLOS remembers about you, and what it shouldn&apos;t.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/settings/memory"
            className="font-semibold text-accent underline-offset-4 hover:underline"
          >
            Manage memory
          </Link>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Keyboard</CardTitle>{" "}
        </CardHeader>
        <CardContent>
          <Switch
            label="Single-key shortcuts"
            description="C to capture, G then a letter to jump. Ctrl K always opens the palette. Saved on this device."
            checked={shortcutsEnabled}
            onChange={setShortcutsEnabled}
          />
        </CardContent>
      </Card>
    </div>
  );
}
