import type { ReactNode } from "react";

export function DesignSection({ title, children }: { title: string; children: ReactNode }) {
  const id = `design-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-heading font-semibold">
        {title}
      </h2>
      <div className="rounded-lg border border-line bg-bg p-4 desktop:p-6">{children}</div>
    </section>
  );
}
