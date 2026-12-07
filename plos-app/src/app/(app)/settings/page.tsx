"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { MemorySection } from "@/components/settings/MemorySection";
import { AIProviderSection } from "@/components/settings/AIProviderSection";

export default function SettingsPage() {
  const { data } = useQuery({
    queryKey: ["me"],
    queryFn: () => api<{ data: { user: { email: string } } }>("/api/me"),
  });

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
      <MemorySection />
      <AIProviderSection />
    </div>
  );
}
