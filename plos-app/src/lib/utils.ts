import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * The design system's type scale (globals.css `--text-*`) is font sizes, not
 * colours; without this `text-small` would knock out `text-on-accent`.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["body", "display", "eyebrow", "heading", "small", "subheading", "title"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
