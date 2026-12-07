"use client";

import { useEffect } from "react";
import { Command } from "cmdk";
import { useAppStore } from "@/store/useAppStore";
import { useRouter } from "next/navigation";

const NAV: { label: string; href: string }[] = [
  { label: "Dashboard", href: "/dashboard" },
  { label: "Projects", href: "/projects" },
  { label: "Tasks", href: "/tasks" },
  { label: "Habits", href: "/habits" },
  { label: "Journal", href: "/journal" },
  { label: "Goals", href: "/goals" },
  { label: "Learning", href: "/learning" },
  { label: "Health", href: "/health" },
  { label: "Finance", href: "/finance" },
  { label: "Relations", href: "/relations" },
  { label: "Ideas", href: "/ideas" },
  { label: "PLOS Chat", href: "/chat" },
  { label: "Settings", href: "/settings" },
];

export function CommandPalette() {
  const open = useAppStore((s) => s.paletteOpen);
  const setOpen = useAppStore((s) => s.setPaletteOpen);
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!open);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-start pt-24 bg-black/60 backdrop-blur-xs"
      onClick={() => setOpen(false)}
    >
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg mx-auto">
        <Command className="rounded-lg border bg-popover text-popover-foreground shadow-lg">
          <Command.Input
            placeholder="Jump to… or type to create (rules-based in v1)"
            className="w-full px-4 py-3 bg-transparent outline-hidden text-sm border-b"
          />
          <Command.List className="max-h-80 overflow-y-auto p-1">
            <Command.Empty className="px-3 py-6 text-center text-xs text-muted-foreground">
              No matches. (Natural-language create lands in Phase 2.)
            </Command.Empty>
            <Command.Group
              heading="Navigate"
              className="text-[10px] uppercase tracking-wider text-muted-foreground px-2 py-1"
            >
              {NAV.map((n) => (
                <Command.Item
                  key={n.href}
                  onSelect={() => {
                    setOpen(false);
                    router.push(n.href);
                  }}
                  className="cursor-pointer rounded px-2 py-1.5 text-sm aria-selected:bg-surface-sunken"
                >
                  {n.label}
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
