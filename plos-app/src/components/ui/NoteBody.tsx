"use client";

import * as React from "react";
import {
  formatJson,
  isFormatted,
  parseNote,
  type NoteBlock,
  type NoteInline,
} from "@/lib/note-format";
import { cn } from "@/lib/utils";
import { Button } from "./button";

const PRE = "overflow-x-auto whitespace-pre-wrap break-words rounded-md bg-surface-sunken p-3";
const DEPTH = ["", "ml-5", "ml-10"];

/** A saved note shown by its format, with the text as written one press away (DESIGN §8.31). */
export function NoteBody({ text }: { text: string }) {
  const [original, setOriginal] = React.useState(false);
  const json = React.useMemo(() => formatJson(text), [text]);
  const blocks = React.useMemo(() => (json === null ? parseNote(text) : []), [json, text]);
  const formatted = json !== null || isFormatted(blocks);

  return (
    <div className="space-y-3 break-words text-body">
      {original || !formatted ? (
        <p className="whitespace-pre-wrap">{text}</p>
      ) : json !== null ? (
        <pre className={cn(PRE, "text-small")}>{json}</pre>
      ) : (
        blocks.map((block, i) => <Block key={i} block={block} />)
      )}
      {formatted ? (
        <Button variant="ghost" size="sm" onClick={() => setOriginal((v) => !v)}>
          {original ? "Show formatted" : "Show original"}
        </Button>
      ) : null}
    </div>
  );
}

function Block({ block }: { block: NoteBlock }) {
  switch (block.type) {
    case "heading": {
      const Heading = block.level === 1 ? "h3" : block.level === 2 ? "h4" : "h5";
      return (
        <Heading className={cn("font-semibold", block.level < 3 && "text-subheading")}>
          <Inline parts={block.inline} />
        </Heading>
      );
    }
    case "p":
    case "quote":
      return (
        <p className={cn(block.type === "quote" && "border-l-2 border-line pl-3 text-ink-muted")}>
          {block.lines.map((line, i) => (
            <React.Fragment key={i}>
              {i > 0 ? <br /> : null}
              <Inline parts={line} />
            </React.Fragment>
          ))}
        </p>
      );
    case "pre":
      return <pre className={cn(PRE, "text-small")}>{block.text}</pre>;
    case "rule":
      return <hr className="border-line" />;
    case "list": {
      const List = block.ordered ? "ol" : "ul";
      return (
        <List className={cn("pl-5", block.ordered ? "list-decimal" : "list-disc")}>
          {block.items.map((item, i) => (
            <li
              key={i}
              value={item.number}
              className={cn(DEPTH[item.depth], item.checked !== undefined && "list-none")}
            >
              {item.checked === undefined ? null : (
                <>
                  <span aria-hidden="true">{item.checked ? "☑ " : "☐ "}</span>
                  <span className="sr-only">{item.checked ? "Done: " : "Not done: "}</span>
                </>
              )}
              <Inline parts={item.inline} />
            </li>
          ))}
        </List>
      );
    }
    default: {
      const exhaustive: never = block;
      return exhaustive;
    }
  }
}

function Inline({ parts }: { parts: NoteInline[] }) {
  return (
    <>
      {parts.map((part, i) => {
        switch (part.type) {
          case "text":
            return <React.Fragment key={i}>{part.text}</React.Fragment>;
          case "code":
            return (
              <code key={i} className="rounded-sm bg-surface-sunken px-1">
                {part.text}
              </code>
            );
          case "bold":
            return (
              <strong key={i}>
                <Inline parts={part.parts} />
              </strong>
            );
          case "italic":
            return (
              <em key={i}>
                <Inline parts={part.parts} />
              </em>
            );
          case "link":
            return (
              <a
                key={i}
                href={part.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent underline"
              >
                {part.text}
              </a>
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
