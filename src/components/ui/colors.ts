/*
 * Palette colour → CSS custom properties.
 *
 * Components that take a MUI-style `color` prop set three variables on their
 * root and style themselves from those, instead of carrying one class list per
 * colour × variant:
 *   --c       the colour itself
 *   --c-fg    text drawn on top of it ("contrastText")
 *   --c-dark  its hover shade when used as a solid background
 *
 * The class strings are written out in full so Tailwind's scanner sees them.
 */

export type PaletteColor =
  | "primary"
  | "secondary"
  | "error"
  | "warning"
  | "info"
  | "success";

export type Severity = "error" | "warning" | "info" | "success";

export const colorVars: Record<PaletteColor | "inherit" | "default", string> = {
  primary:
    "[--c:var(--primary)] [--c-fg:var(--primary-fg)] [--c-dark:var(--primary-dark)]",
  secondary:
    "[--c:var(--secondary)] [--c-fg:var(--secondary-fg)] [--c-dark:color-mix(in_srgb,var(--secondary)_82%,black)]",
  error:
    "[--c:var(--error)] [--c-fg:var(--error-fg)] [--c-dark:color-mix(in_srgb,var(--error)_82%,black)]",
  warning:
    "[--c:var(--warning)] [--c-fg:var(--warning-fg)] [--c-dark:color-mix(in_srgb,var(--warning)_82%,black)]",
  info:
    "[--c:var(--info)] [--c-fg:var(--info-fg)] [--c-dark:color-mix(in_srgb,var(--info)_82%,black)]",
  success:
    "[--c:var(--success)] [--c-fg:var(--success-fg)] [--c-dark:color-mix(in_srgb,var(--success)_82%,black)]",
  inherit:
    "[--c:currentColor] [--c-fg:var(--paper)] [--c-dark:currentColor]",
  default:
    "[--c:var(--fg)] [--c-fg:var(--paper)] [--c-dark:var(--fg)]",
};
