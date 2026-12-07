"use client";

/**
 * PersonaSwitcher — chat header control to pick the active persona.
 *
 * ADL #23: persona is immutable per ChatSession. The switcher is interactive
 * only when `locked` is false (empty / not-yet-saved chat). On any session
 * with persisted history we render the locked persona as a static badge.
 */

import { useEffect, useRef, useState } from "react";
import { Bot, Trophy, Compass, Crosshair, Lock, Check, ChevronDown } from "lucide-react";
import { PERSONA_LIST, getPersona, type Persona, type PersonaId } from "@/lib/ai/personas";
import { cn } from "@/lib/utils";

const ICONS = {
  Bot,
  Trophy,
  Compass,
  Crosshair,
} as const;

function PersonaIcon({ persona, className }: { persona: Persona; className?: string }) {
  const Icon = ICONS[persona.iconKey];
  return <Icon className={className} />;
}

interface PersonaSwitcherProps {
  activeId: PersonaId;
  onChange: (id: PersonaId) => void;
  /** When true the switcher is read-only (chat already has messages). */
  locked: boolean;
}

export function PersonaSwitcher({ activeId, onChange, locked }: PersonaSwitcherProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const persona = getPersona(activeId);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Locked: static, compact badge. No popover.
  if (locked) {
    return (
      <div
        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card/60 px-2 py-1 text-xs text-foreground/80"
        title={`${persona.label} · persona is locked for this chat. Start a new chat to switch.`}
      >
        <PersonaIcon persona={persona} className="h-3.5 w-3.5 text-primary" />
        <span className="font-medium">{persona.shortLabel}</span>
        <Lock className="h-3 w-3 text-muted-foreground" />
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md border border-border bg-card/60 px-2 py-1 text-xs transition-colors hover:bg-surface-sunken",
          open && "bg-surface-sunken",
        )}
      >
        <PersonaIcon persona={persona} className="h-3.5 w-3.5 text-primary" />
        <span className="font-medium">{persona.shortLabel}</span>
        <ChevronDown className={cn("h-3 w-3 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1.5 w-[min(18rem,calc(100vw-1.5rem))] overflow-hidden rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {PERSONA_LIST.map((p) => {
            const active = p.id === activeId;
            return (
              <button
                key={p.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onChange(p.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left transition-colors",
                  active ? "bg-surface-sunken text-ink" : "hover:bg-surface-sunken/60",
                )}
              >
                <div
                  className={cn(
                    "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
                    active ? "bg-primary text-primary-foreground" : "bg-primary/15 text-primary",
                  )}
                >
                  <PersonaIcon persona={p} className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-medium">{p.label}</span>
                    {active && <Check className="h-3 w-3 text-primary" />}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                    {p.description}
                  </p>
                </div>
              </button>
            );
          })}
          <div className="mt-1 border-t border-border px-2 py-1.5 text-[10px] text-muted-foreground">
            Persona locks once you send the first message in a chat.
          </div>
        </div>
      )}
    </div>
  );
}
