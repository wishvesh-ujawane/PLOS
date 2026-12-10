import type { ReactNode } from "react";

/**
 * Auth layout (DESIGN §11 "Auth"): a centred card up to 400 px on `bg`, the
 * product name as text, and an optional reason banner above the card.
 */
export function AuthCard({
  title,
  description,
  banner,
  children,
}: {
  title: string;
  description?: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-4 py-10">
      <div className="w-full max-w-[400px] space-y-4">
        <p className="text-center text-sm font-semibold tracking-wide text-ink">PLOS</p>
        {banner}
        <section
          aria-labelledby="auth-title"
          className="rounded-lg border border-line bg-surface p-6 shadow-xs"
        >
          <h1 id="auth-title" className="text-lg font-semibold text-ink">
            {title}
          </h1>
          {description ? <p className="mt-1 text-sm text-ink-muted">{description}</p> : null}
          <div className="mt-5">{children}</div>
        </section>
      </div>
    </main>
  );
}

/** Notice above the card (session ended) or at the top of a form (server errors). */
export function AuthNotice({
  tone,
  children,
}: {
  tone: "info" | "error" | "success";
  children: ReactNode;
}) {
  const styles = {
    info: "border-line bg-surface-sunken text-ink",
    error: "border-danger bg-danger-soft text-ink",
    success: "border-line bg-accent-soft text-ink",
  }[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-md border px-3 py-2 text-sm ${styles}`}
    >
      {children}
    </div>
  );
}
