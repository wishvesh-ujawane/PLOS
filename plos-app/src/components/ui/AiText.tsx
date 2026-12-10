import Link from "next/link";
import { cn } from "@/lib/utils";
import { parseAiText, type AiInline } from "@/lib/ai-text";

/**
 * Renders AI-written text as plain text with a small whitelist (ARCHITECTURE
 * §9.8): paragraphs, lists, bold and links to PLOS pages. Never raw HTML.
 */
export function AiText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2 text-body", className)}>
      {parseAiText(text).map((block, i) => {
        if (block.type === "p") {
          return (
            <p key={i}>
              <Inline parts={block.inline} />
            </p>
          );
        }
        const List = block.type;
        return (
          <List key={i} className={cn("pl-5", List === "ul" ? "list-disc" : "list-decimal")}>
            {block.items.map((item, j) => (
              <li key={j}>
                <Inline parts={item} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

function Inline({ parts }: { parts: AiInline[] }) {
  return (
    <>
      {parts.map((part, i) => {
        switch (part.type) {
          case "text":
            return <span key={i}>{part.text}</span>;
          case "bold":
            return <strong key={i}>{part.text}</strong>;
          case "link":
            return (
              <Link key={i} href={part.href} className="font-medium text-accent hover:underline">
                {part.text}
              </Link>
            );
          default: {
            const exhaustive: never = part;
            return exhaustive;
          }
        }
      })}
    </>
  );
}
