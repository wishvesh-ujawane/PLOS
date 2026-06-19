"use client";

/**
 * AIProviderSection — Settings UI for per-user AI provider override (ADL #34).
 *
 * Lists every provider the server has configured (key present → enabled radio,
 * key missing → disabled radio with a hint). The "Use server default" choice
 * stores `aiProvider = null`, which falls back to DEFAULT_AI_PROVIDER + chain.
 */
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Bot, Check, Cpu, Lock, Loader2 } from "lucide-react";
import {
  useAiProvider,
  useUpdateAiProvider,
  type AiProviderId,
} from "@/hooks/useAiProvider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Choice = "default" | AiProviderId;

const PROVIDERS: ReadonlyArray<{
  id: AiProviderId;
  label: string;
  hint: string;
  isLocal: boolean;
}> = [
  {
    id: "ollama",
    label: "Ollama (local)",
    hint: "Runs on your home PC. Private, free, no cloud calls.",
    isLocal: true,
  },
  {
    id: "gemini",
    label: "Google Gemini",
    hint: "Cloud — fast, generous free tier. Default model: gemini-2.0-flash.",
    isLocal: false,
  },
  {
    id: "openai",
    label: "OpenAI",
    hint: "Cloud — paid. Default model: gpt-4o-mini.",
    isLocal: false,
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    hint: "Cloud — paid. Default model: claude-3-5-haiku-latest.",
    isLocal: false,
  },
];

export function AIProviderSection() {
  const { data, isLoading } = useAiProvider();
  const updateMut = useUpdateAiProvider();
  const [selected, setSelected] = useState<Choice>("default");

  // Sync local radio state when the server-side value loads or changes.
  useEffect(() => {
    if (!data) return;
    setSelected(data.aiProvider ?? "default");
  }, [data]);

  const dirty =
    data !== undefined && selected !== (data.aiProvider ?? "default");

  async function save() {
    try {
      await updateMut.mutateAsync(selected === "default" ? null : selected);
      toast.success("AI provider preference saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="h-4 w-4" />
          AI Provider
        </CardTitle>
        <CardDescription>
          Choose which AI engine answers your chat, planner, and patches. The
          choice applies to every AI feature for your account.{" "}
          <span className="block mt-1 text-amber-600 dark:text-amber-400">
            Cloud providers send your messages to a third party. Choose Ollama
            for local-only privacy (home PC required).
          </span>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Loading…
          </div>
        ) : (
          <>
            <ChoiceRow
              id="default"
              label="Use server default"
              hint="Falls back to the chain configured in the deploy's environment variables."
              icon={<Cpu className="h-4 w-4" />}
              enabled
              selected={selected === "default"}
              onSelect={() => setSelected("default")}
            />
            {PROVIDERS.map((p) => {
              const enabled = data?.available?.[p.id] ?? false;
              return (
                <ChoiceRow
                  key={p.id}
                  id={p.id}
                  label={p.label}
                  hint={
                    enabled
                      ? p.hint
                      : p.id === "ollama"
                        ? "Ollama provider is unreachable from this deploy."
                        : "Not configured on this deploy (no API key)."
                  }
                  icon={
                    p.isLocal ? (
                      <Cpu className="h-4 w-4" />
                    ) : (
                      <Bot className="h-4 w-4" />
                    )
                  }
                  enabled={enabled}
                  selected={selected === p.id}
                  onSelect={() => enabled && setSelected(p.id)}
                />
              );
            })}
            <div className="flex items-center justify-end pt-2">
              <Button
                onClick={save}
                disabled={!dirty || updateMut.isPending}
                size="sm"
                className="gap-1"
              >
                {updateMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Save
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ChoiceRow({
  id,
  label,
  hint,
  icon,
  enabled,
  selected,
  onSelect,
}: {
  id: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  enabled: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      disabled={!enabled}
      onClick={onSelect}
      className={cn(
        "flex w-full items-start gap-3 rounded-md border p-3 text-left transition-colors",
        enabled
          ? "hover:bg-accent cursor-pointer"
          : "cursor-not-allowed opacity-50",
        selected && enabled ? "border-primary bg-accent" : "border-input",
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
          selected && enabled
            ? "border-primary bg-primary text-primary-foreground"
            : "border-muted-foreground/40",
        )}
      >
        {selected && enabled ? <Check className="h-3 w-3" /> : null}
      </span>
      <span className="flex-1 space-y-0.5">
        <span className="flex items-center gap-2 text-sm font-medium">
          {icon}
          {label}
          {!enabled ? (
            <Lock className="h-3 w-3 text-muted-foreground" />
          ) : null}
        </span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <span className="sr-only">{id}</span>
    </button>
  );
}
