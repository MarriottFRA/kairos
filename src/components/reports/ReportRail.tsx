/**
 * ReportRail — the list of reports, as a rail that collapses to icons.
 *
 * Mirrors the app's navigation drawer: open, each entry shows its name and
 * a one-line description; collapsed, the icon alone with the same text in
 * a tooltip. It defaults to OPEN and remembers the choice per install — a
 * user who finds the collapse button will find the expand one, but a rail
 * that first loads collapsed is a rail nobody finds (decided 2026-09-09).
 */

import { useCallback, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Chip,
  Divider,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Tooltip,
  cn,
  iconSize,
} from "@/components/ui";

export const RAIL_OPEN_WIDTH = 240;
export const RAIL_CLOSED_WIDTH = 52;

const STORAGE_KEY = "kairos.reports.railOpen";

/** Matches the drawer's "Soon" chip: an annotation on the row, not a control. */
const COMING_SOON_CHIP =
  "ml-2 h-[18px] shrink-0 text-[0.625rem] font-semibold tracking-[0.04em] text-muted [&>span]:px-1.5";

function readStored(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "closed";
  } catch {
    return true;
  }
}

/** Open by default; the stored choice wins once one has been made. */
export function useRailOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpenState] = useState<boolean>(readStored);
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "open" : "closed");
    } catch {
      // A private window or blocked storage: the choice lasts the session.
    }
  }, []);
  return [open, setOpen];
}

export interface RailEntry {
  id: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  /**
   * A report we have designed but not built. It renders greyed and refuses
   * selection rather than routing to an empty pane — a dead-end screen reads
   * as a bug, a greyed row reads as a roadmap (the drawer does the same).
   */
  comingSoon?: boolean;
  /** Draws a rule under the row — sets a non-report page apart from the reports. */
  dividerAfter?: boolean;
}

export interface ReportRailProps {
  entries: RailEntry[];
  selectedId: string;
  onSelect: (id: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function ReportRail({ entries, selectedId, onSelect, open, onOpenChange }: ReportRailProps) {
  return (
    <div
      // Full height of the page: its top padding lines the collapse button
      // up with the pane's first row, and it carries the gap to the pane.
      className="mr-3 flex shrink-0 flex-col overflow-hidden border-r border-line pl-2 pt-2 transition-[width] duration-200 ease-in-out"
      style={{ width: open ? RAIL_OPEN_WIDTH : RAIL_CLOSED_WIDTH }}
    >
      <div className={cn("flex", open ? "justify-end pr-2" : "justify-center")}>
        <Tooltip title={open ? "Collapse the report list" : "Expand the report list"} placement="right">
          <IconButton size="small" onClick={() => onOpenChange(!open)} aria-label={open ? "Collapse" : "Expand"}>
            {open ? <ChevronLeft size={iconSize.small} /> : <ChevronRight size={iconSize.small} />}
          </IconButton>
        </Tooltip>
      </div>
      <List dense disablePadding className={cn("flex-1 overflow-y-auto overflow-x-hidden", open && "pr-2")}>
        {entries.map((entry) => {
          const button = (
            <ListItemButton
              key={entry.id}
              selected={!entry.comingSoon && entry.id === selectedId}
              disabled={entry.comingSoon}
              onClick={entry.comingSoon ? undefined : () => onSelect(entry.id)}
              className={cn("min-h-[44px] rounded", open ? "px-3" : "justify-center px-2.5")}
            >
              <ListItemIcon className={cn("min-w-0 justify-center", open && "mr-3")}>
                {entry.icon}
              </ListItemIcon>
              {open && (
                <ListItemText
                  primary={entry.name}
                  secondary={entry.description}
                  primaryClassName="truncate"
                  secondaryClassName="truncate"
                />
              )}
              {open && entry.comingSoon && (
                <Chip label="Soon" size="small" variant="outlined" className={COMING_SOON_CHIP} />
              )}
            </ListItemButton>
          );
          const tip = (
            <>
              <strong>{entry.name}</strong>
              {entry.comingSoon && " — coming soon"}
              <br />
              {entry.description}
            </>
          );
          // A disabled button swallows its own hover events, so a tooltip on
          // one has to hang off a wrapper that is still live. Open, only the
          // greyed rows need a tooltip; collapsed, every row does.
          const needsTip = entry.comingSoon || !open;
          return (
            <div key={entry.id}>
              {needsTip ? (
                <Tooltip placement="right" title={tip}>
                  {entry.comingSoon ? <span className="block">{button}</span> : button}
                </Tooltip>
              ) : (
                button
              )}
              {entry.dividerAfter && <Divider className="my-1.5" />}
            </div>
          );
        })}
      </List>
    </div>
  );
}
