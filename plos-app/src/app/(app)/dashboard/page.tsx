import { auth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function DashboardPage() {
  const session = await auth();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">
          Good day{session?.user?.name ? `, ${session.user.name}` : ""}.
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          AI greeting goes here in Phase 2. For now, here&apos;s your shell.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Top 3 priorities</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Morning planning lands with Daily Plan flow.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Habits today</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Hooks up after Habits module is built.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Stall alerts</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Surfaces from Phase 2 stall detector.
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
