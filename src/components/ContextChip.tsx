/**
 * ContextChip — one control shape for every app-bar scope selector.
 *
 * The bar carries three selections that together scope the whole app (hotel,
 * budget year, planning scenario). They are peers, so they must look and behave
 * like peers: same pill, same icon slot, same dropdown affordance, same menu.
 * Anything that renders its own TextField or IconButton up here breaks the row.
 *
 * Owns the trigger only — the caller supplies the menu items, so each selector
 * keeps its own list, footer actions and loading rules.
 */

import { ReactNode, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Chip, Menu, Tooltip } from "@/components/ui";

/**
 * The shared pill styling, exported so a selector that needs its own menu
 * (the hotel switcher's rich list) still renders an identical trigger.
 *
 * A `size="small"` Chip is 24px tall, which leaves a 16px icon touching the
 * border on both axes. The extra height plus the explicit label/icon gutters
 * are what let the icon breathe inside the pill.
 *
 * Pass it as the `className` of a `size="small" variant="outlined"` Chip. The
 * child selectors address the Chip's own slots: the leading icon is the first
 * child, the trailing (delete) affordance is the `role="button"` span.
 */
export const contextChipClassName = [
  "h-8 rounded-2xl border-line text-[0.875rem] font-medium text-muted",
  // Leading icon
  "[&>span:first-child:not(:last-child)]:ml-2 [&>span:first-child:not(:last-child)]:mr-0",
  "[&>span:first-child:not(:last-child)>svg]:size-[19px]",
  // Trailing dropdown affordance
  "[&>span[role=button]]:text-muted [&>span[role=button]:hover]:text-primary",
  "hover:border-primary hover:bg-primary/8",
].join(" ");

export interface ContextChipProps {
  icon: ReactNode;
  label: string;
  tooltip: string;
  disabled?: boolean;
  /** Rendered inside the menu; `close` dismisses it after a selection. */
  children: (close: () => void) => ReactNode;
}

export default function ContextChip({
  icon,
  label,
  tooltip,
  disabled = false,
  children,
}: ContextChipProps) {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);
  const close = () => setAnchorEl(null);

  return (
    <>
      <Tooltip title={tooltip}>
        <Chip
          icon={icon}
          label={label}
          size="small"
          variant="outlined"
          clickable={!disabled}
          disabled={disabled}
          onClick={(event) => setAnchorEl(event.currentTarget)}
          // deleteIcon is the only slot that puts an affordance on the trailing
          // edge of a Chip; it opens the menu rather than deleting anything.
          deleteIcon={<ChevronDown />}
          onDelete={disabled ? undefined : (event) => setAnchorEl(event.currentTarget)}
          className={contextChipClassName}
        />
      </Tooltip>
      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={close}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        paperClassName="mt-1 min-w-[220px]"
      >
        {children(close)}
      </Menu>
    </>
  );
}
