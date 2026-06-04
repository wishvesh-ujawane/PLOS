import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default function VerifyPage() {
  return (
    <main className="min-h-screen grid place-items-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-base">Check your inbox</CardTitle>
          <CardDescription>
            We sent you a sign-in link. Click it from this device to continue.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">
            Didn’t receive it? Check spam, or try again in a minute.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
