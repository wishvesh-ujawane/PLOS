"use client";

import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { MemorySection } from "@/components/settings/MemorySection";
import { AIProviderSection } from "@/components/settings/AIProviderSection";

export default function SettingsPage() {
  const { data } = useSession();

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
          <CardDescription>{data?.user?.email ?? "Loading…"}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={handleSignOut}>
            Sign out
          </Button>
        </CardContent>
      </Card>
      <MemorySection />
      <AIProviderSection />
    </div>
  );
}
