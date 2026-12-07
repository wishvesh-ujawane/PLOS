"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Link from "next/link";
import {
  Bot,
  User as UserIcon,
  Send,
  StopCircle,
  Plus,
  Trash2,
  Pin,
  PinOff,
  Pencil,
  MoreHorizontal,
  Bookmark,
  CheckSquare,
  Target,
  Lightbulb,
  BookOpen,
  Brain,
  AlertCircle,
  Loader2,
  Menu,
  X,
  FolderKanban,
  Repeat,
  CalendarCheck,
  Sun,
  CheckCircle2,
  RotateCw,
  TrendingUp,
  TrendingDown,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  useChatSessions,
  useChatSession,
  useUpdateChatSession,
  useDeleteChatSession,
  sendChatStream,
  type ChatSession,
  type ChatMessageRow,
  type SavedAs,
  type PersonaIdClient,
} from "@/hooks/useChat";
import { PersonaSwitcher } from "@/components/chat/PersonaSwitcher";
import { getPersona, type PersonaId } from "@/lib/ai/personas";
import { useAppStore } from "@/store/useAppStore";
import { cn } from "@/lib/utils";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function relativeBucket(dateIso: string): string {
  const d = new Date(dateIso);
  const today = new Date();
  const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const startYday = new Date(startToday.getTime() - 86400_000);
  const startWeek = new Date(startToday.getTime() - 7 * 86400_000);
  if (d >= startToday) return "Today";
  if (d >= startYday) return "Yesterday";
  if (d >= startWeek) return "This week";
  return "Older";
}

function groupSessions(sessions: ChatSession[]) {
  const pinned: ChatSession[] = [];
  const buckets: Record<string, ChatSession[]> = {};
  for (const s of sessions) {
    if (s.pinned) {
      pinned.push(s);
      continue;
    }
    const b = relativeBucket(s.updatedAt);
    (buckets[b] ||= []).push(s);
  }
  return { pinned, buckets };
}

// ─── Sidebar ─────────────────────────────────────────────────────────────────

function ChatSidebar({
  activeId,
  onSelect,
  onNew,
  mobileOpen,
  onCloseMobile,
}: {
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const { data: sessions = [], isLoading } = useChatSessions();
  const grouped = useMemo(() => groupSessions(sessions), [sessions]);
  const updateMut = useUpdateChatSession();
  const deleteMut = useDeleteChatSession();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");

  function startEdit(s: ChatSession) {
    setEditingId(s.id);
    setEditTitle(s.title);
  }
  function commitEdit() {
    if (!editingId) return;
    const t = editTitle.trim();
    if (t) updateMut.mutate({ id: editingId, title: t });
    setEditingId(null);
  }

  const bucketOrder = ["Today", "Yesterday", "This week", "Older"];

  return (
    <>
      {/* Mobile backdrop — only visible when the drawer is open on small screens. */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close conversation list"
          onClick={onCloseMobile}
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
        />
      )}
      <aside
        className={cn(
          // Mobile: fixed overlay drawer, slides in from the left.
          // Desktop (md+): inline flex column, no transform.
          "fixed left-0 top-0 z-40 flex h-full w-72 max-w-[85vw] shrink-0 flex-col border-r border-border bg-card transition-transform duration-200 ease-out",
          "md:static md:z-auto md:w-72 md:max-w-none md:translate-x-0 md:bg-card/40 md:transition-none",
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
        )}
      >
        <div className="flex items-center gap-2 border-b border-border p-3">
          <Button onClick={onNew} className="flex-1 justify-start gap-2" size="sm">
            <Plus className="h-4 w-4" />
            New chat
          </Button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close conversations"
            className="rounded p-1.5 hover:bg-accent md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-2 py-2">
          {isLoading ? (
            <div className="flex items-center gap-2 px-2 py-4 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" /> Loading…
            </div>
          ) : sessions.length === 0 ? (
            <div className="px-2 py-4 text-xs text-muted-foreground">
              No conversations yet.
            </div>
          ) : (
            <>
              {grouped.pinned.length > 0 && (
                <SidebarGroup label="Pinned">
                  {grouped.pinned.map((s) => (
                    <SessionRow
                      key={s.id}
                      session={s}
                      active={s.id === activeId}
                      editing={editingId === s.id}
                      editTitle={editTitle}
                      onEditTitle={setEditTitle}
                      onSelect={() => onSelect(s.id)}
                      onStartEdit={() => startEdit(s)}
                      onCommitEdit={commitEdit}
                      onTogglePin={() =>
                        updateMut.mutate({ id: s.id, pinned: !s.pinned })
                      }
                      onDelete={() => {
                        if (confirm(`Delete chat "${s.title}"?`)) {
                          deleteMut.mutate(s.id, {
                            onSuccess: () => {
                              if (s.id === activeId) onNew();
                            },
                          });
                        }
                      }}
                    />
                  ))}
                </SidebarGroup>
              )}
              {bucketOrder.map(
                (b) =>
                  grouped.buckets[b]?.length > 0 && (
                    <SidebarGroup key={b} label={b}>
                      {grouped.buckets[b].map((s) => (
                        <SessionRow
                          key={s.id}
                          session={s}
                          active={s.id === activeId}
                          editing={editingId === s.id}
                          editTitle={editTitle}
                          onEditTitle={setEditTitle}
                          onSelect={() => onSelect(s.id)}
                          onStartEdit={() => startEdit(s)}
                          onCommitEdit={commitEdit}
                          onTogglePin={() =>
                            updateMut.mutate({ id: s.id, pinned: !s.pinned })
                          }
                          onDelete={() => {
                            if (confirm(`Delete chat "${s.title}"?`)) {
                              deleteMut.mutate(s.id, {
                                onSuccess: () => {
                                  if (s.id === activeId) onNew();
                                },
                              });
                            }
                          }}
                        />
                      ))}
                    </SidebarGroup>
                  ),
              )}
            </>
          )}
        </div>
      </aside>
    </>
  );
}

function SidebarGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-3">
      <div className="px-2 pb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function SessionRow({
  session,
  active,
  editing,
  editTitle,
  onEditTitle,
  onSelect,
  onStartEdit,
  onCommitEdit,
  onTogglePin,
  onDelete,
}: {
  session: ChatSession;
  active: boolean;
  editing: boolean;
  editTitle: string;
  onEditTitle: (s: string) => void;
  onSelect: () => void;
  onStartEdit: () => void;
  onCommitEdit: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  function handleSelectAction(fn: () => void) {
    setMenuOpen(false);
    // Defer slightly so the menu closes visually before any modal/confirm fires.
    setTimeout(fn, 0);
  }

  return (
    <div
      className={cn(
        "group relative flex items-center gap-1 rounded-md pl-2 pr-1 py-1.5 text-sm transition-colors",
        active
          ? "bg-accent text-accent-foreground"
          : "hover:bg-accent/60 text-foreground/85",
      )}
    >
      {editing ? (
        <input
          autoFocus
          value={editTitle}
          onChange={(e) => onEditTitle(e.target.value)}
          onBlur={onCommitEdit}
          onKeyDown={(e) => {
            if (e.key === "Enter") onCommitEdit();
            if (e.key === "Escape") onCommitEdit();
          }}
          className="w-full bg-transparent text-sm outline-hidden"
        />
      ) : (
        <>
          <button
            onClick={onSelect}
            className="min-w-0 flex-1 truncate text-left"
            title={session.title}
          >
            <span className="flex items-center gap-1.5">
              {session.pinned && <Pin className="h-3 w-3 shrink-0 text-primary" />}
              <span className="truncate">{session.title}</span>
            </span>
            <span className="block text-[10px] text-muted-foreground">
              {session._count.messages} msg
            </span>
          </button>

          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              aria-label="Chat options"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((v) => !v);
              }}
              className={cn(
                "rounded p-1 transition-colors",
                menuOpen
                  ? "bg-background text-foreground"
                  : "opacity-0 hover:bg-background group-hover:opacity-100 focus:opacity-100 focus-visible:opacity-100",
                active && "opacity-100",
              )}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full z-50 mt-1 w-40 overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-md"
              >
                <MenuItem
                  icon={Pencil}
                  label="Rename"
                  onClick={() => handleSelectAction(onStartEdit)}
                />
                <MenuItem
                  icon={session.pinned ? PinOff : Pin}
                  label={session.pinned ? "Unpin" : "Pin"}
                  onClick={() => handleSelectAction(onTogglePin)}
                />
                <div className="my-1 h-px bg-border" />
                <MenuItem
                  icon={Trash2}
                  label="Delete"
                  destructive
                  onClick={() => handleSelectAction(onDelete)}
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  destructive,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm transition-colors",
        destructive
          ? "text-destructive hover:bg-destructive/10"
          : "hover:bg-accent",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

// ─── Message bubble ──────────────────────────────────────────────────────────

const SAVED_META: Record<
  SavedAs["kind"],
  { label: string; icon: React.ElementType; href?: (s: SavedAs) => string; variant: "outline" | "secondary" }
> = {
  backlog: { label: "backlog", icon: Bookmark, href: () => "/backlog", variant: "outline" },
  task: { label: "task", icon: CheckSquare, href: () => "/tasks", variant: "outline" },
  goal: { label: "goal", icon: Target, href: () => "/goals", variant: "outline" },
  idea: { label: "idea", icon: Lightbulb, href: () => "/ideas", variant: "outline" },
  journal: { label: "journal", icon: BookOpen, href: () => "/journal", variant: "outline" },
  memory: { label: "memory", icon: Brain, href: () => "/settings", variant: "secondary" },
  project: { label: "project", icon: FolderKanban, href: () => "/projects", variant: "outline" },
  habit: { label: "habit", icon: Repeat, href: () => "/habits", variant: "outline" },
  habit_log: { label: "logged", icon: CalendarCheck, href: () => "/habits", variant: "outline" },
  task_today: { label: "today", icon: Sun, href: () => "/tasks", variant: "outline" },
  task_done: { label: "done", icon: CheckCircle2, href: () => "/tasks", variant: "outline" },
  expense: { label: "expense", icon: TrendingDown, href: () => "/finance?tab=transactions", variant: "outline" },
  income: { label: "income", icon: TrendingUp, href: () => "/finance?tab=transactions", variant: "outline" },
  budget: { label: "budget", icon: Target, href: () => "/finance?tab=budgets", variant: "outline" },
  error: { label: "error", icon: AlertCircle, variant: "secondary" },
};

function formatMoneyForChip(amount: string, currency: string): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return `${currency} ${amount}`;
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
      minimumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

function formatBudgetMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function SavedChip({ saved }: { saved: SavedAs }) {
  const meta = SAVED_META[saved.kind];
  const Icon = meta.icon;
  const label =
    saved.kind === "error"
      ? `Couldn't save: ${saved.error.slice(0, 80)}`
      : saved.kind === "journal"
        ? `Journal · ${saved.date}`
        : saved.kind === "memory"
          ? `Remembered: ${saved.content.slice(0, 60)}`
          : saved.kind === "habit_log"
            ? `${saved.completed ? "Logged" : "Skipped"}: ${saved.title} · ${saved.date}`
            : saved.kind === "task_today"
              ? `Today: ${saved.title}`
              : saved.kind === "task_done"
                ? `Done: ${saved.title}`
                : saved.kind === "expense"
                  ? `Logged ${formatMoneyForChip(saved.amount, saved.currency)} — ${saved.account}${saved.category ? ` · ${saved.category}` : " · uncategorised"}`
                  : saved.kind === "income"
                    ? `Logged ${formatMoneyForChip(saved.amount, saved.currency)} — ${saved.account}${saved.category ? ` · ${saved.category}` : " · uncategorised"}`
                    : saved.kind === "budget"
                      ? `Budget · ${saved.category} · ${formatMoneyForChip(saved.amount, "INR")} for ${formatBudgetMonth(saved.month)}`
                      : `${meta.label}: ${saved.title}`;
  const body = (
    <Badge
      variant={meta.variant}
      className="gap-1 max-w-full truncate text-[11px]"
      title={label}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span className="truncate">{label}</span>
    </Badge>
  );
  if (meta.href && saved.kind !== "error") {
    return (
      <Link href={meta.href(saved)} className="inline-block max-w-full">
        {body}
      </Link>
    );
  }
  return body;
}

function MessageBubble({
  role,
  content,
  actions,
  streaming,
  error,
  onRetry,
  canRetry,
}: {
  role: "USER" | "ASSISTANT" | "SYSTEM";
  content: string;
  actions?: SavedAs[];
  streaming?: boolean;
  error?: string | null;
  /** When provided, a Retry icon button is rendered next to the assistant bubble. */
  onRetry?: () => void;
  /** Disables the Retry button (e.g. another stream is in flight). */
  canRetry?: boolean;
}) {
  const isUser = role === "USER";
  const Icon = isUser ? UserIcon : Bot;
  const isThinking = !isUser && streaming && content.length === 0 && !error;
  return (
    <div className={cn("flex w-full gap-3", isUser && "justify-end")}>
      {!isUser && (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <Icon className="h-4 w-4" />
        </div>
      )}
      <div className={cn("flex max-w-[min(92%,720px)] flex-col gap-1.5 md:max-w-[min(80%,720px)]", isUser && "items-end")}>
        <div
          className={cn(
            "whitespace-pre-wrap wrap-break-word rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
            isUser
              ? "bg-primary text-primary-foreground"
              : "bg-card text-foreground border border-border",
            error && "border-destructive/60",
          )}
        >
          {isThinking ? (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span className="italic">Thinking</span>
              <span className="inline-flex gap-0.5" aria-hidden>
                <span className="inline-block h-1 w-1 animate-bounce rounded-full bg-current [animation-delay:-0.3s]" />
                <span className="inline-block h-1 w-1 animate-bounce rounded-full bg-current [animation-delay:-0.15s]" />
                <span className="inline-block h-1 w-1 animate-bounce rounded-full bg-current" />
              </span>
            </span>
          ) : (
            <>
              {content}
              {streaming && content.length > 0 && (
                <span className="ml-1 inline-block h-3.5 w-1.5 -mb-0.5 animate-pulse bg-current align-middle opacity-70" />
              )}
            </>
          )}
          {error && (
            <div className="mt-1 text-xs text-destructive">{error}</div>
          )}
        </div>
        {actions && actions.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {actions.map((a, i) => (
              <SavedChip key={i} saved={a} />
            ))}
          </div>
        )}
        {onRetry && !streaming && (
          <button
            type="button"
            onClick={onRetry}
            disabled={!canRetry}
            className={cn(
              "inline-flex w-fit items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors",
              canRetry
                ? "hover:bg-accent hover:text-foreground"
                : "cursor-not-allowed opacity-40",
            )}
            title={
              canRetry
                ? "Regenerate this reply"
                : "Wait for the current reply to finish"
            }
          >
            <RotateCw className="h-3 w-3" />
            <span>Retry</span>
          </button>
        )}
      </div>
      {isUser && (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="h-4 w-4" />
        </div>
      )}
    </div>
  );
}

// ─── Intro card ──────────────────────────────────────────────────────────────

const INTRO_SUGGESTIONS = [
  "Help me plan tomorrow",
  "I want a Pomodoro timer on the planning page",
  "Add a task to call mum this Friday",
  "Remember that I'm a Next.js developer",
];

function IntroCard({
  personaId,
  onPick,
}: {
  personaId: PersonaId;
  onPick: (s: string) => void;
}) {
  const persona = getPersona(personaId);
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center gap-4 py-8 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/15 text-primary">
        <Bot className="h-7 w-7" />
      </div>
      <div>
        <h2 className="text-lg font-semibold">{persona.label}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{persona.description}</p>
      </div>
      <div className="grid w-full gap-2 sm:grid-cols-2">
        {INTRO_SUGGESTIONS.map((s) => (
          <button
            key={s}
            onClick={() => onPick(s)}
            className="rounded-lg border border-border bg-card/40 px-3 py-2 text-left text-sm hover:bg-accent"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Main ────────────────────────────────────────────────────────────────────

export function ChatPanel() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();

  const sessionIdFromUrl = params.get("s");
  const [activeId, setActiveId] = useState<string | null>(sessionIdFromUrl);

  // Mobile-only: controls the sidebar drawer. On md+ the sidebar is always
  // inline and this state is effectively ignored by the CSS.
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Persona state (ADL #23). For a new chat the active persona is what the
  // user picked in the switcher (persisted in Zustand). Once a chat exists
  // with messages, the persona is locked to whatever the session was created
  // with — switching means starting a new chat.
  const storedPersonaId = useAppStore((s) => s.activePersonaId) as PersonaId | null;
  const setStoredPersonaId = useAppStore((s) => s.setActivePersonaId);
  const [pendingPersonaId, setPendingPersonaId] = useState<PersonaId>(
    storedPersonaId ?? "builder",
  );

  // Local streaming state. We merge this with persisted DB messages.
  const [draftMessages, setDraftMessages] = useState<
    Array<
      Pick<ChatMessageRow, "id" | "role" | "content"> & {
        streaming?: boolean;
        actions?: SavedAs[];
        error?: string | null;
      }
    >
  >([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  // Audit B2 fix (2026-06-15): captured by send().finally so the post-stream
  // invalidation can refetch the brand-new session's history even when
  // `activeId` was null at the time the send started. Without this the chips
  // from the just-completed turn flashed off when draftMessages cleared.
  const liveSessionIdRef = useRef<string | null>(null);

  // Sync URL → activeId. IMPORTANT: do NOT wipe `draftMessages` if a stream
  // is currently in flight. When the server emits its first SSE `session`
  // event we call `router.replace(?s=<id>)` to put the new session id in the
  // URL, which would re-fire this effect and erase the in-progress assistant
  // bubble — dropping every subsequent token on the floor. The `finally`
  // block of `send()` handles the legitimate post-stream cleanup.
  useEffect(() => {
    setActiveId(sessionIdFromUrl);
    setDraftMessages((prev) => {
      const stillStreaming = prev.some(
        (m) => "streaming" in m && (m as { streaming?: boolean }).streaming,
      );
      return stillStreaming ? prev : [];
    });
  }, [sessionIdFromUrl]);

  const { data: session, isLoading: loadingSession } = useChatSession(activeId);

  // When a saved session loads, its persona is the source of truth — sync the
  // switcher to it so the locked badge shows the correct label. (ADL #23)
  // Audit B1 fix (2026-06-15): gate on `activeId` so a `New chat` click can't
  // be re-overridden by a still-cached session query from the previous view.
  useEffect(() => {
    if (activeId && session?.persona) {
      setPendingPersonaId(session.persona as PersonaId);
    }
  }, [activeId, session?.persona]);

  // Combined list: persisted + draft (last assistant draft if streaming)
  const persisted = session?.messages ?? [];
  const messages = useMemo(() => {
    if (draftMessages.length === 0) return persisted;
    // draftMessages includes the just-sent user + the streaming assistant.
    // Persisted may already contain the user (after first reload of stream).
    return [...persisted, ...draftMessages];
  }, [persisted, draftMessages]);

  // Auto-scroll on new content
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, draftMessages]);

  function selectSession(id: string) {
    abortRef.current?.abort();
    setActiveId(id);
    setDraftMessages([]);
    setSidebarOpen(false);
    router.push(`/chat?s=${id}`);
  }

  function newChat() {
    abortRef.current?.abort();
    setActiveId(null);
    setDraftMessages([]);
    setInput("");
    setSidebarOpen(false);
    router.push("/chat");
    composerRef.current?.focus();
  }

  // Persona is locked once the session has at least one persisted message
  // (ADL #23). For a brand-new chat the switcher is fully interactive.
  const persistedMessageCount = session?.messages?.length ?? 0;
  const personaLocked = Boolean(activeId) && persistedMessageCount > 0;
  const activePersona = getPersona(pendingPersonaId);

  function handlePersonaChange(id: PersonaId) {
    setPendingPersonaId(id);
    setStoredPersonaId(id);
  }

  // Derive the real provider/model from the most recent assistant message in
  // the session. ADL #29 (2026-06-15) leaves only Ollama wired, but historical
  // messages may still carry "gemini"/"openai" provider labels from before the
  // removal — we render whatever the row says without remapping.
  const lastAssistant = [...(session?.messages ?? [])]
    .reverse()
    .find((m) => m.role === "ASSISTANT" && (m.provider || m.model));
  const providerLabel = lastAssistant
    ? `${lastAssistant.provider ?? "?"}${lastAssistant.model ? ` · ${lastAssistant.model}` : ""}`
    : "—";

  async function send(message: string) {
    const text = message.trim();
    if (!text || sending) return;
    setSending(true);
    setInput("");

    const userTurn = {
      id: `draft-user-${Date.now()}`,
      role: "USER" as const,
      content: text,
    };
    const assistantTurn = {
      id: `draft-asst-${Date.now()}`,
      role: "ASSISTANT" as const,
      content: "",
      streaming: true,
      actions: undefined as SavedAs[] | undefined,
      error: null as string | null,
    };
    setDraftMessages([userTurn, assistantTurn]);

    const aborter = new AbortController();
    abortRef.current = aborter;

    let liveAssistantText = "";
    let liveActions: SavedAs[] = [];
    let liveError: string | null = null;

    try {
      await sendChatStream({
        sessionId: activeId ?? undefined,
        content: text,
        persona: pendingPersonaId as PersonaIdClient,
        signal: aborter.signal,
        events: {
          onSession: (id) => {
            liveSessionIdRef.current = id;
            if (!activeId) {
              setActiveId(id);
              router.replace(`/chat?s=${id}`);
            }
          },
          onToken: (delta) => {
            liveAssistantText += delta;
            setDraftMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last) next[next.length - 1] = { ...last, content: liveAssistantText };
              return next;
            });
          },
          // `done` now fires the instant the model stops yielding tokens AND
          // the assistant row is persisted (chat route audit fix 2026-06-15).
          // `actions` is always [] here — intent extraction runs after this
          // and fires `done-actions` separately. Flip the bubble out of
          // `streaming: true` so the typing cursor disappears immediately.
          onDone: () => {
            setDraftMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last)
                next[next.length - 1] = {
                  ...last,
                  streaming: false,
                };
              return next;
            });
          },
          // Fires after server-side intent extraction (15s timeout). Patch
          // the assistant bubble's chips and refresh affected module queries.
          onDoneActions: ({ actions }) => {
            liveActions = actions;
            setDraftMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last)
                next[next.length - 1] = {
                  ...last,
                  actions,
                };
              return next;
            });
            if (actions.length) {
              const kinds = actions.reduce<Record<string, number>>((acc, a) => {
                acc[a.kind] = (acc[a.kind] ?? 0) + 1;
                return acc;
              }, {});
              const summary = Object.entries(kinds)
                .map(([k, n]) => `${n} ${k}${n > 1 ? "s" : ""}`)
                .join(", ");
              toast.success(`Saved: ${summary}`);
              // Invalidate affected module queries.
              for (const a of actions) {
                qc.invalidateQueries({ queryKey: [a.kind] });
                if (a.kind === "backlog") qc.invalidateQueries({ queryKey: ["backlog"] });
                if (a.kind === "task") qc.invalidateQueries({ queryKey: ["tasks"] });
                if (a.kind === "goal") qc.invalidateQueries({ queryKey: ["goals"] });
                if (a.kind === "idea") qc.invalidateQueries({ queryKey: ["ideas"] });
                if (a.kind === "journal") qc.invalidateQueries({ queryKey: ["journal"] });
                if (a.kind === "memory") qc.invalidateQueries({ queryKey: ["ai-memory"] });
              }
            }
          },
          onError: ({ status, message }) => {
            liveError = `${status === 503 ? "AI temporarily unavailable" : "Error"}: ${message}`;
            setDraftMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last)
                next[next.length - 1] = {
                  ...last,
                  streaming: false,
                  error: liveError,
                };
              return next;
            });
          },
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Stream failed";
      setDraftMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last) next[next.length - 1] = { ...last, streaming: false, error: msg };
        return next;
      });
    } finally {
      setSending(false);
      abortRef.current = null;
      // Refresh persisted history so the draft messages get replaced by real rows.
      // Audit B2 fix (2026-06-15): read the LIVE session id from the ref so a
      // brand-new chat (where `activeId` was null when send() started but the
      // server emitted onSession mid-stream) still gets its history refetched.
      // Without this the chips from the turn we just completed flashed off.
      setTimeout(() => {
        const finalId = liveSessionIdRef.current ?? activeId;
        qc.invalidateQueries({ queryKey: ["chat-sessions"] });
        if (finalId) qc.invalidateQueries({ queryKey: ["chat-session", finalId] });
        setDraftMessages([]);
      }, 250);
      // Silence unused-variable warnings in dev — these are kept for clarity.
      void liveAssistantText;
      void liveActions;
      void liveError;
    }
  }

  function stop() {
    abortRef.current?.abort();
    setSending(false);
    // The server deliberately keeps generating + persisting after a client
    // disconnect (chat route comment); the user just stopped SEEING tokens.
    // Make that contract visible so they don't think the reply was discarded.
    toast("Stopped showing tokens — reply continues generating in the background.");
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  }

  const showIntro = !activeId && messages.length === 0 && !sending;

  // Pending-generation detection (audit follow-up 2026-06-15):
  // If the persisted session ends on a USER message and we're not currently
  // streaming a draft, the server is still mid-stream / mid-extraction from
  // a previous visit (the user clicked away and came back). Show a
  // placeholder "still generating\u2026" bubble and lock the composer so
  // they can't accidentally trigger a parallel duplicate reply. The
  // useChatSession hook is already polling every 2s in this state.
  const lastPersisted = persisted.length > 0 ? persisted[persisted.length - 1] : null;
  const hasStreamingDraft = draftMessages.some(
    (m) => "streaming" in m && (m as { streaming?: boolean }).streaming,
  );
  const serverPending =
    !!lastPersisted && lastPersisted.role === "USER" && !hasStreamingDraft && !sending;

  // Retry: re-send the USER message whose ASSISTANT reply you're looking at.
  // For a draft message, fall back to the most recent userTurn we sent in
  // this session. canRetry is gated on "no other stream in flight".
  function retryAtIndex(idx: number) {
    if (sending || serverPending) return;
    // Walk back from `idx` to find the nearest preceding USER message.
    for (let i = idx - 1; i >= 0; i--) {
      const prev = messages[i];
      if (prev.role === "USER") {
        send(prev.content);
        return;
      }
    }
    toast.error("Couldn't find the original prompt to retry.");
  }

  return (
    <div className="relative flex h-[calc(100vh-7rem)] -m-6 overflow-hidden border-t border-border">
      <ChatSidebar
        activeId={activeId}
        onSelect={selectSession}
        onNew={newChat}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
      />
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Header */}
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-card/40 px-3 md:px-4">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open conversations"
            className="-ml-1 rounded p-1.5 hover:bg-accent md:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">
              {session?.title ?? (activeId ? "Loading…" : "New chat")}
            </div>
            <div className="truncate text-[10px] text-muted-foreground">
              {activePersona.label} · {providerLabel}
            </div>
          </div>
          <PersonaSwitcher
            activeId={pendingPersonaId}
            onChange={handlePersonaChange}
            locked={personaLocked}
          />
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-4 md:px-4">
          {loadingSession && activeId && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" /> Loading conversation…
            </div>
          )}
          {showIntro && <IntroCard personaId={pendingPersonaId} onPick={(s) => send(s)} />}
          <div className="mx-auto flex max-w-3xl flex-col gap-4">
            {messages.map((m, idx) => {
              const isDraft = "streaming" in m;
              const actions = isDraft
                ? m.actions
                : ((m as ChatMessageRow).actionsJson as SavedAs[] | null) ?? undefined;
              const streaming = isDraft ? m.streaming : false;
              const error = isDraft ? m.error : null;
              // Retry is offered on every ASSISTANT bubble (and the user can
              // also click it on an errored draft to re-run the prompt).
              const canShowRetry = m.role === "ASSISTANT" && !streaming;
              return (
                <MessageBubble
                  key={m.id}
                  role={m.role}
                  content={m.content}
                  actions={actions ?? undefined}
                  streaming={streaming}
                  error={error}
                  onRetry={canShowRetry ? () => retryAtIndex(idx) : undefined}
                  canRetry={!sending && !serverPending}
                />
              );
            })}
            {serverPending && (
              <MessageBubble
                role="ASSISTANT"
                content=""
                streaming
              />
            )}
            {serverPending && (
              <div className="mx-auto text-[11px] text-muted-foreground">
                Reply still generating from your previous visit… this view auto-refreshes.
              </div>
            )}
          </div>
        </div>

        {/* Composer */}
        <div className="shrink-0 border-t border-border bg-card/40 p-2 md:p-3">
          <div className="mx-auto flex max-w-3xl items-end gap-2">
            <Textarea
              ref={composerRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                serverPending
                  ? "Reply still generating\u2026 wait for it to finish"
                  : `Talk to ${activePersona.label}\u2026 (Shift+Enter for new line)`
              }
              rows={1}
              disabled={serverPending}
              className="max-h-40 min-h-[40px] resize-none"
            />
            {sending ? (
              <Button
                onClick={stop}
                variant="destructive"
                size="icon"
                title="Stop"
              >
                <StopCircle className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                onClick={() => send(input)}
                disabled={!input.trim() || serverPending}
                size="icon"
                title={
                  serverPending
                    ? "A reply is still generating— wait for it before sending"
                    : "Send (Enter)"
                }
              >
                <Send className="h-4 w-4" />
              </Button>
            )}
          </div>
          <div className="mx-auto mt-1.5 max-w-3xl text-[10px] text-muted-foreground">
            Replies stream live. Press the stop button to interrupt.
            Feature requests, tasks, goals, ideas, journal moments and personal
            facts are captured automatically.
          </div>
        </div>
      </div>
    </div>
  );
}
