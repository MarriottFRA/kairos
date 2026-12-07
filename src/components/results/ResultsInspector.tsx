/**
 * ResultsInspector — "where did this number come from?"
 *
 * Results is a union of four origins (engine, manual input, allocations,
 * buyouts) aggregated to dept × account, and the BST push sends exactly these
 * rows. That makes traceability a requirement rather than a nicety: every number
 * that reaches the workbook has to be explainable on the page it came from.
 *
 * A docked panel rather than a dialog, because the question is usually asked
 * across several cells in a row ("why is February high — and March?"). The grid
 * stays visible and the panel re-reads as the selection moves.
 *
 * Three questions, one surface:
 *   - a month cell  -> the lines contributing to that month, biggest first
 *   - the Year cell -> the same lines with all twelve months
 *   - a department  -> which accounts roll up, and their totals
 *
 * It shows the JOB TITLE and the Count, never an employee name. The title is
 * not masked anywhere in this app (the field catalog is explicit that it
 * "describes the post, not the person"), and the drill-down query deliberately
 * never selects first_name / last_name. "Front Desk Agent x4" answers the
 * question; the individual behind it is not the question.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import {
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  Sheet,
  Tooltip,
  cn,
  iconSize,
} from "@/components/ui";
import { OutputLineDto, OutputValueKind } from "../../shared/positions/ipc";
import { loadOutputLines } from "../../services/outputsService";
import { MONTH_SHORT, ResultRow, ResultSelection } from "./ResultsGrid";
import { formatResultValue, yearValueOf } from "./format";
import { SourceChip } from "./sourceMeta";

export const INSPECTOR_WIDTH = 340;

/**
 * Below this viewport width the panel stops being a dock and becomes an
 * overlay. Derived, not picked: the grid's own columns (dept + account + source
 * + twelve months + Year ≈ 1500px) plus the panel plus the navigation rail —
 * past that the dock is taking space the table cannot spare.
 */
const MIN_WIDTH_FOR_DOCK = 1500;

export interface ResultsInspectorProps {
  selection: ResultSelection | null;
  /** Every visible row — the department view is assembled from these. */
  rows: ResultRow[];
  ou: string;
  scenarioId: string;
  onClose: () => void;
}

/** Whether a CSS media query matches right now, re-rendering when that flips. */
function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query]
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

/** A one-line explanation of a non-engine line, from its stored detail blob. */
function detailHint(line: OutputLineDto): string | null {
  const detail = line.detail ?? {};
  if (line.source === "MANUAL") {
    const side = detail.side === "stats" ? "units" : "amount";
    if (detail.rateDriven && typeof detail.rate === "number") {
      return `Manual ${side} · units x ${detail.rate}`;
    }
    return `Manual ${side} · typed`;
  }
  if (line.source === "ALLOCATION") {
    const percent =
      typeof detail.percent === "number" ? `${detail.percent.toFixed(2)}%` : null;
    const base = typeof detail.spreadBase === "string" ? detail.spreadBase : null;
    const parts = [percent, base ? `by ${base.toLowerCase().replace(/_/g, " ")}` : null]
      .filter(Boolean)
      .join(" · ");
    return detail.excluded ? `Excluded from this split${parts ? ` · ${parts}` : ""}` : parts || null;
  }
  if (line.source === "BUYOUT") return "Bypasses the engine";
  if (line.source === "SETUP") {
    const setting = typeof detail.setting === "string" ? detail.setting : "Setup value";
    return `${setting} · from the Home page`;
  }
  return null;
}

export default function ResultsInspector({
  selection,
  rows,
  ou,
  scenarioId,
  onClose,
}: ResultsInspectorProps) {
  const [lines, setLines] = useState<OutputLineDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Docked beside the grid, or slid in over it?
   *
   * The dock costs the grid a fixed 340px. That is a fair trade at a desk and a
   * bad one on a laptop, where it would leave the table too narrow to read the
   * months the panel is explaining. The threshold is the width at which the
   * grid still shows a full year after paying for the panel.
   */
  const overlay = useMediaQuery(`(max-width:${MIN_WIDTH_FOR_DOCK}px)`);

  // Hold the last real selection through the close transition so the panel does
  // not flash empty on its way out (same trick as PositionFormDialog).
  const lastSelection = useRef<ResultSelection | null>(null);
  if (selection) lastSelection.current = selection;
  const shown = selection ?? lastSelection.current;

  const row = useMemo(
    () =>
      shown && !shown.isDeptGroup
        ? rows.find((r) => r.dept === shown.dept && r.account === shown.account)
        : undefined,
    [rows, shown]
  );

  /** The department view: which accounts make up this department. */
  const deptRows = useMemo(
    () =>
      shown?.isDeptGroup
        ? rows
            .filter((r) => r.dept === shown.dept)
            .slice()
            .sort((a, b) => Math.abs(yearValueOf(b)) - Math.abs(yearValueOf(a)))
        : [],
    [rows, shown]
  );

  useEffect(() => {
    if (!selection || selection.isDeptGroup || !ou || !scenarioId) {
      setLines([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    loadOutputLines(
      ou,
      scenarioId,
      selection.dept,
      selection.account,
      selection.month ?? undefined
    )
      .then((result) => {
        if (!cancelled) setLines(result);
      })
      .catch((err) => {
        console.error("Failed to load output lines:", err);
        if (!cancelled) {
          setError((err as Error).message ?? "Failed to load the breakdown");
          setLines([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selection, ou, scenarioId]);

  if (!shown) return null;

  const kind: OutputValueKind = row?.valueKind ?? "currency";
  const isMonth = shown.month !== null;
  const scopeLabel = shown.isDeptGroup
    ? "Department"
    : isMonth
      ? new Date(2000, shown.month as number, 1).toLocaleString("en", {
          month: "long",
        })
      : "Full year";

  /** One line's number under the current scope. */
  const valueOf = (line: OutputLineDto) =>
    isMonth ? line.months[shown.month as number] ?? 0 : line.total;

  const linesTotal = lines.reduce((sum, line) => sum + valueOf(line), 0);

  const panel = (
    <div
      className={
        overlay
          ? // Slid in over the grid: it owns its own edge and padding, since
            // there is no sibling column to sit beside.
            "flex h-full min-h-0 max-w-[100vw] flex-col p-4"
          : "ml-4 flex min-h-0 shrink-0 flex-col border-l border-line pl-4"
      }
      style={{ width: INSPECTOR_WIDTH }}
    >
      <div className="mb-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <span className="text-overline uppercase leading-[1.4] text-muted">Inspect</span>
          <h6 className="truncate text-subtitle2 font-bold">
            {shown.isDeptGroup
              ? shown.dept || "(No department)"
              : `${shown.dept || "—"} · ${shown.account}`}
          </h6>
          <span className="text-caption text-muted">{scopeLabel}</span>
          {/* The grid's Source cell is a summary; the full set of origins for
              this row is spelled out here, next to the lines it explains. */}
          {row?.sources && row.sources.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {row.sources.map((source) => (
                <SourceChip key={source} source={source} />
              ))}
            </div>
          )}
        </div>
        <IconButton size="small" onClick={onClose} aria-label="Close inspector">
          <X size={iconSize.small} />
        </IconButton>
      </div>

      <Divider />

      <div className="min-h-0 flex-1 overflow-y-auto py-3">
        {shown.isDeptGroup ? (
          <DepartmentBreakdown rows={deptRows} />
        ) : loading ? (
          <div className="flex flex-col items-center py-6">
            <CircularProgress size={20} />
          </div>
        ) : error ? (
          <p className="text-body2 text-error">{error}</p>
        ) : lines.length === 0 ? (
          <p className="text-body2 text-muted">
            No lines behind this cell. Recalculate if the results are out of
            date.
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {lines.map((line, index) => (
              <LineRow
                key={`${line.source}:${line.sourceRef}:${line.label}:${index}`}
                line={line}
                value={valueOf(line)}
                kind={kind}
                showMonths={!isMonth}
              />
            ))}
          </div>
        )}
      </div>

      {!shown.isDeptGroup && lines.length > 0 && (
        <>
          <Divider />
          <div className="flex items-baseline justify-between py-2.5">
            <p className="text-body2 font-bold">Total</p>
            <p className="font-mono text-body2 font-bold">
              {formatResultValue(linesTotal, kind)}
            </p>
          </div>
        </>
      )}
    </div>
  );

  if (!overlay) return panel;

  // Narrow window: slide the same panel in over the grid rather than taking a
  // third of it. Deliberately NOT a modal — no backdrop, no focus trap, no
  // scroll lock — because the grid underneath has to stay clickable: the
  // question is usually asked across several cells in a row, and the panel
  // re-reads as the selection moves.
  return (
    <Sheet
      anchor="right"
      open={!!selection}
      onClose={onClose}
      modal={false}
      keepMounted
      paperClassName="shadow-e4"
    >
      {panel}
    </Sheet>
  );
}

/** One contributing line: what it is, what it is worth, where it came from. */
function LineRow({
  line,
  value,
  kind,
  showMonths,
}: {
  line: OutputLineDto;
  value: number;
  kind: OutputValueKind;
  showMonths: boolean;
}) {
  const hint = detailHint(line);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <p className="truncate text-body2 font-semibold">{line.displayName}</p>
          {/* The Count multiplier — "x4" is the difference between one salary
              and four identical ones, and it is not visible anywhere else here. */}
          {line.headcount !== null && line.headcount !== 1 && (
            <Chip
              size="small"
              variant="outlined"
              label={`x${line.headcount}`}
              className="h-[17px] text-[0.625rem]"
            />
          )}
        </div>
        <p className="whitespace-nowrap font-mono text-body2">
          {formatResultValue(value, kind)}
        </p>
      </div>

      <div className="mt-0.5 flex items-center gap-1.5">
        <SourceChip source={line.source} dense />
        <span className="truncate text-caption text-muted">{hint ?? line.label}</span>
      </div>

      {showMonths && <MonthStrip months={line.months} kind={kind} />}
    </div>
  );
}

/** Twelve months at a glance — only shown when the whole year is in scope. */
function MonthStrip({
  months,
  kind,
}: {
  months: number[];
  kind: OutputValueKind;
}) {
  return (
    <div className="mt-1 grid grid-cols-6 gap-0.5">
      {months.map((value, index) => (
        <Tooltip key={index} title={MONTH_SHORT[index]}>
          <div
            className={cn(
              "truncate rounded-[2px] bg-hover px-1 py-0.5 text-right font-mono text-[0.625rem]",
              value === 0 ? "text-disabled" : "text-muted"
            )}
          >
            {formatResultValue(value, kind)}
          </div>
        </Tooltip>
      ))}
    </div>
  );
}

/**
 * A department group: which accounts roll up into it. Answered from the rows
 * already in memory — no round trip for a question the page can already see.
 */
function DepartmentBreakdown({ rows }: { rows: ResultRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-body2 text-muted">Nothing posted to this department.</p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <span className="text-caption text-muted">
        {rows.length} account{rows.length === 1 ? "" : "s"} · click an account
        row for its lines
      </span>
      {rows.map((row) => (
        <div
          key={`${row.dept}|${row.account}`}
          className="flex items-baseline justify-between gap-2"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <p className="truncate text-body2">{row.account}</p>
            {row.sources.map((source) => (
              <SourceChip key={source} source={source} dense />
            ))}
          </div>
          <p className="whitespace-nowrap font-mono text-body2">
            {formatResultValue(yearValueOf(row), row.valueKind)}
          </p>
        </div>
      ))}
    </div>
  );
}
