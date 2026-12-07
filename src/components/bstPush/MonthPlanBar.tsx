/**
 * The twelve month columns of the push, as twelve tiles.
 *
 * This is the whole control surface for what a push does. It replaced a global
 * overwrite/add toggle, a "clear first" switch and a "from month N" dropdown,
 * because none of those could express the thing a hotel actually needs by
 * autumn: Jan–Sep hold actuals and must not be touched, Oct–Dec are still being
 * re-forecast and should be wiped and rewritten. That is a per-column decision,
 * so the control is per column.
 *
 * Each tile carries its own numbers — what Kairos would write into that month,
 * how many cells it writes, how many it clears — so the consequence of an
 * action is visible on the thing you click rather than in a sentence somewhere
 * else. The same component renders the result afterwards (`readOnly`), so
 * "what will happen" and "what happened" are read in the same place, in the
 * same shape.
 */

import { useState } from "react";
import { ChevronDown, CircleCheck } from "lucide-react";
import {
  Button,
  Chip,
  Divider,
  Menu,
  MenuItem,
  Paper,
  Tooltip,
  cn,
} from "@/components/ui";

import {
  MONTH_ACTIONS,
  MonthAction,
  MonthPlanEntry,
  PUSH_MONTHS,
  clearsColumn,
  writesValues,
} from "../../shared/bstPush/ipc";
import { MONTH_LONG, MONTH_SHORT, formatMonthRanges } from "../../shared/calendar";

type ActionColor = "default" | "primary" | "info" | "warning";

/** Label, colour and the plain-English consequence of each action, in one place
 *  — the same pattern STATUS_META established for the plan grid. */
export const MONTH_ACTION_META: Record<
  MonthAction,
  { label: string; short: string; color: ActionColor; hint: string }
> = {
  skip: {
    label: "Leave alone",
    short: "Skip",
    color: "default",
    hint: "This column is never touched. Use it to protect actuals.",
  },
  replace: {
    label: "Replace",
    short: "Replace",
    color: "primary",
    hint:
      "Clear every row the clear rules cover in this column, then write " +
      "Kairos values. The BST ends up equal to Kairos.",
  },
  add: {
    label: "Add to",
    short: "Add",
    color: "info",
    hint:
      "Add Kairos values on top of what the BST already holds. Nothing is " +
      "cleared, so pushing this month twice double-counts it.",
  },
  clear: {
    label: "Clear out",
    short: "Clear",
    color: "warning",
    hint:
      "Zero every row the clear rules cover in this column and write nothing " +
      "back, leaving it empty.",
  },
};

/** The action's colour, as the three utilities a tile and its legend dot use. */
const ACTION_TINT: Record<ActionColor, { text: string; bg: string; borderLeft: string }> = {
  default: { text: "text-disabled", bg: "bg-disabled", borderLeft: "border-l-disabled" },
  primary: { text: "text-primary", bg: "bg-primary", borderLeft: "border-l-primary" },
  info: { text: "text-info", bg: "bg-info", borderLeft: "border-l-info" },
  warning: { text: "text-warning", bg: "bg-warning", borderLeft: "border-l-warning" },
};

function compact(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "–";
  const abs = Math.abs(value);
  if (abs >= 1000) return `${Math.round(value / 1000).toLocaleString()}k`;
  return value.toLocaleString(undefined, { maximumFractionDigits: abs < 10 ? 1 : 0 });
}

function MonthTile({
  entry,
  readOnly,
  disabled,
  onPick,
}: {
  entry: MonthPlanEntry;
  readOnly: boolean;
  disabled: boolean;
  onPick: (action: MonthAction) => void;
}) {
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const meta = MONTH_ACTION_META[entry.action];
  const tint = ACTION_TINT[meta.color];
  const isIdle = entry.action === "skip";

  // Clicking the tile body cycles; the caret picks directly. Cycling is what
  // makes setting nine months to "skip" quick, which is the common edit.
  const cycle = () => {
    const next = MONTH_ACTIONS[(MONTH_ACTIONS.indexOf(entry.action) + 1) % MONTH_ACTIONS.length];
    onPick(next);
  };

  return (
    <div
      className={cn(
        "rounded-md border border-l-[3px] border-line px-2 py-1.5 transition-[opacity,background-color] duration-[120ms]",
        isIdle ? "opacity-[0.62]" : cn("bg-hover", tint.borderLeft)
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-caption font-bold tracking-[0.3px]">
          {MONTH_SHORT[entry.month - 1]}
        </span>
        {readOnly ? (
          (entry.writeCells > 0 || entry.clearCells > 0) && (
            <CircleCheck size={15} className={cn("shrink-0", tint.text)} />
          )
        ) : (
          <Tooltip title={`Choose what happens to ${MONTH_LONG[entry.month - 1]}`}>
            <span className="inline-flex">
              <ChevronDown
                size={16}
                onClick={(event) => {
                  if (disabled) return;
                  event.stopPropagation();
                  setAnchor(event.currentTarget as unknown as HTMLElement);
                }}
                className={cn(
                  "shrink-0 text-muted",
                  disabled ? "cursor-default" : "cursor-pointer"
                )}
              />
            </span>
          </Tooltip>
        )}
      </div>

      <Tooltip
        title={
          <>
            <strong>{MONTH_LONG[entry.month - 1]} — {meta.label}.</strong> {meta.hint}
            <br />
            {entry.writeCells.toLocaleString()} cell(s) written,{" "}
            {entry.clearCells.toLocaleString()} cleared.
          </>
        }
      >
        <div
          onClick={readOnly || disabled ? undefined : cycle}
          className={cn("mt-0.5", readOnly || disabled ? "cursor-default" : "cursor-pointer")}
        >
          <p
            className={cn(
              "font-mono text-[0.8125rem] font-semibold leading-normal tracking-[0.00938em]",
              writesValues(entry.action) ? "text-fg" : "text-disabled"
            )}
          >
            {writesValues(entry.action) ? compact(entry.writeTotal) : "–"}
          </p>
          <Chip
            size="small"
            label={meta.short}
            color={meta.color === "default" ? undefined : meta.color}
            variant={meta.color === "default" ? "outlined" : "filled"}
            className="mt-1 h-[19px] w-full text-[0.625rem] font-bold"
          />
          <span className="mt-0.5 block text-[0.625rem] leading-[1.66] tracking-[0.03333em] text-muted">
            {clearsColumn(entry.action)
              ? `${entry.clearCells.toLocaleString()} cleared`
              : " "}
          </span>
        </div>
      </Tooltip>

      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {MONTH_ACTIONS.map((action) => (
          <MenuItem
            key={action}
            selected={action === entry.action}
            onClick={() => {
              onPick(action);
              setAnchor(null);
            }}
          >
            <div className="flex flex-col">
              <p className="text-body2 font-semibold">
                {MONTH_ACTION_META[action].label}
              </p>
              <span className="max-w-[320px] text-caption text-muted">
                {MONTH_ACTION_META[action].hint}
              </span>
            </div>
          </MenuItem>
        ))}
      </Menu>
    </div>
  );
}

/** "Replacing Oct–Dec · leaving Jan–Sep alone" — the plan in one line. */
export function describeMonthPlan(months: MonthAction[]): string {
  const phrases: string[] = [];
  const byAction: Record<MonthAction, number[]> = {
    skip: [], replace: [], add: [], clear: [],
  };
  months.forEach((action, index) => byAction[action].push(index));

  const verb: Record<MonthAction, string> = {
    replace: "Replacing",
    add: "Adding to",
    clear: "Clearing",
    skip: "Leaving alone",
  };
  for (const action of ["replace", "add", "clear", "skip"] as MonthAction[]) {
    const indices = byAction[action];
    if (indices.length === 0) continue;
    phrases.push(
      indices.length === PUSH_MONTHS
        ? `${verb[action]} every month`
        : `${verb[action]} ${formatMonthRanges(indices)}`
    );
  }
  return phrases.join(" · ");
}

export interface MonthPlanBarProps {
  monthPlan: MonthPlanEntry[];
  /**
   * The live selection, when it is ahead of `monthPlan`. Recomputing the plan
   * is a round-trip to main, so binding the tiles to what came back would leave
   * a click looking like it did nothing for as long as the recalculation takes.
   * The verb answers instantly; only the counts underneath catch up.
   */
  actions?: MonthAction[];
  onChange?: (months: MonthAction[]) => void;
  /** Report mode: no editing, ticks on the columns that changed. */
  readOnly?: boolean;
  disabled?: boolean;
}

export default function MonthPlanBar({
  monthPlan,
  actions,
  onChange,
  readOnly = false,
  disabled = false,
}: MonthPlanBarProps) {
  const months = actions ?? monthPlan.map((entry) => entry.action);

  const setAll = (action: MonthAction) =>
    onChange?.(Array.from({ length: PUSH_MONTHS }, () => action));

  const setLastThree = () =>
    onChange?.(
      Array.from({ length: PUSH_MONTHS }, (_unused, index) =>
        index >= PUSH_MONTHS - 3 ? "replace" : "skip"
      )
    );

  const setOne = (index: number, action: MonthAction) => {
    const next = [...months];
    next[index] = action;
    onChange?.(next);
  };

  const totalWrite = monthPlan.reduce((sum, entry) => sum + entry.writeCells, 0);
  const totalClear = monthPlan.reduce((sum, entry) => sum + entry.clearCells, 0);

  return (
    <Paper variant="outlined" className="rounded-lg p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h6 className="text-subtitle2 font-bold">
          {readOnly ? "What landed" : "Months to push"}
        </h6>
        {!readOnly && (
          <div className="flex flex-wrap gap-1.5">
            <Button size="small" disabled={disabled} onClick={() => setAll("replace")}
              className="normal-case">
              Replace all
            </Button>
            <Button size="small" disabled={disabled} onClick={setLastThree}
              className="normal-case">
              Last 3 months only
            </Button>
            <Button size="small" disabled={disabled} onClick={() => setAll("clear")}
              className="normal-case">
              Clear every month
            </Button>
            <Button size="small" disabled={disabled} onClick={() => setAll("skip")}
              className="normal-case">
              Touch nothing
            </Button>
          </div>
        )}
      </div>

      <div className="mt-2.5 grid grid-cols-[repeat(3,1fr)] gap-1.5 min-[600px]:grid-cols-[repeat(6,1fr)] min-[1200px]:grid-cols-[repeat(12,1fr)]">
        {monthPlan.map((entry, index) => (
          <MonthTile
            key={entry.month}
            entry={{ ...entry, action: months[index] ?? entry.action }}
            readOnly={readOnly}
            disabled={disabled}
            onPick={(action) => setOne(index, action)}
          />
        ))}
      </div>

      <Divider className="my-2.5" />

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-body2 text-muted">
          {describeMonthPlan(months)}
        </p>
        <span className="text-caption text-muted">
          {totalWrite.toLocaleString()} cell(s) {readOnly ? "written" : "to write"} ·{" "}
          {totalClear.toLocaleString()} {readOnly ? "cleared" : "to clear"}
        </span>
      </div>

      {!readOnly && (
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {MONTH_ACTIONS.map((action) => (
            <Tooltip key={action} title={MONTH_ACTION_META[action].hint}>
              <div className="flex items-center gap-1">
                <span
                  className={cn(
                    "block size-[9px] rounded-full border border-line",
                    ACTION_TINT[MONTH_ACTION_META[action].color].bg
                  )}
                />
                <span className="text-caption text-muted">
                  {MONTH_ACTION_META[action].label}
                </span>
              </div>
            </Tooltip>
          ))}
        </div>
      )}
    </Paper>
  );
}
