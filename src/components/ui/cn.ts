import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/*
 * Our type-scale utilities (`text-body2`, …) share the `text-` prefix with
 * colours. tailwind-merge has to be told they are font sizes, or it would drop
 * `text-body2` when a colour such as `text-muted` follows it.
 */
const isAlpha = (value: string) => /^\d+$/.test(value);

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "body1",
            "body2",
            "caption",
            "subtitle1",
            "subtitle2",
            "overline",
            "h4",
            "h5",
            "h6",
            "button",
          ],
        },
      ],
      // The `fg-alpha-<n>` helpers from globals.css are colours too: without
      // this, `fg-alpha-54` and a later `text-error` would both survive.
      "text-color": [{ "fg-alpha": [isAlpha] }],
      "bg-color": [{ "bg-fg-alpha": [isAlpha] }],
      "border-color": [{ "border-fg-alpha": [isAlpha] }],
      shadow: [{ shadow: ["e1", "e2", "e4", "e8", "e24"] }],
    },
  },
});

/** Join class names; later Tailwind classes win over earlier conflicting ones. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
