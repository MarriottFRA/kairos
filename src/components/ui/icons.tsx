/**
 * Pixel sizes matching MUI's SvgIcon `fontSize` values, for lucide icons:
 * `<Trash2 size={iconSize.small} />`.
 */
export const iconSize = {
  small: 20,
  medium: 24,
  large: 35,
  inherit: "1em",
} as const;

export type IconSize = keyof typeof iconSize;
