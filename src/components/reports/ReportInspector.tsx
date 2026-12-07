/**
 * ReportInspector — "how is this line built?"
 *
 * A docked panel beside the report grid (the Results inspector's shape).
 * For the selected line it shows the measure's formula and what it reads —
 * other measures, atoms, params — with each one's value under the chosen
 * series column; an atom expands into the department × account combos it
 * summed, named from the mapping tables, largest first. That is the whole
 * chain from a P&L line back to the rows of the BST or the results cache.
 */

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import {
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  MenuItem,
  Select,
  cn,
  iconSize,
} from "@/components/ui";
import type { SeriesColumnSpec } from "../../shared/reports/columns";
import { isSeriesColumn } from "../../shared/reports/columns";
import type {
  ReportDefinitionDetail,
  ReportsAtomCombosResponse,
  ReportsEvaluateColumnsResponse,
} from "../../shared/reports/ipc";
import type { AtomFilter, Format } from "../../shared/reports/types";
import { AtomCombosOptions, listAtomCombos } from "../../services/reportsService";
import { formatReportValue } from "./format";

export const INSPECTOR_WIDTH = 380;

export interface ReportInspectorProps {
  detail: ReportDefinitionDetail | null;
  grid: ReportsEvaluateColumnsResponse;
  rowIndex: number;
  ou: string;
  definitionId: string;
  /** Includes `pack` for a generated page, so the atom resolves against it. */
  options: AtomCombosOptions;
  onClose: () => void;
}

function describeFilter(filter: AtomFilter): string {
  const side = filter.kind.startsWith("dept_") ? "Dept" : "Account";
  switch (filter.kind) {
    case "dept_base":
    case "acc_base":
      return `${side} in ${filter.codes.join(", ")}`;
    case "dept_base_not_in":
    case "acc_base_not_in":
      return `${side} not in ${filter.codes.join(", ")}`;
    case "dept_prefix":
    case "acc_prefix":
      return `${side} starts with ${filter.prefixes.join(", ")}`;
    case "dept_level":
    case "acc_level":
      return `${side} level ${filter.level} = ${filter.values.join(" | ")}`;
    case "dept_level_not_in":
    case "acc_level_not_in":
      return `${side} level ${filter.level} ≠ ${filter.values.join(" | ")}`;
  }
}

const Mono = ({ children }: { children: React.ReactNode }) => (
  <span className="whitespace-nowrap font-mono text-body2">{children}</span>
);

export default function ReportInspector({
  detail,
  grid,
  rowIndex,
  ou,
  definitionId,
  options,
  onClose,
}: ReportInspectorProps) {
  const seriesColumns = useMemo(
    () => grid.columns.filter((c) => isSeriesColumn(c.spec)),
    [grid.columns]
  );
  const [columnId, setColumnId] = useState<string>(seriesColumns[0]?.id ?? "");
  useEffect(() => {
    if (!seriesColumns.some((c) => c.id === columnId)) setColumnId(seriesColumns[0]?.id ?? "");
  }, [seriesColumns, columnId]);

  const column = seriesColumns.find((c) => c.id === columnId) ?? seriesColumns[0];
  const row = grid.rows[rowIndex];
  const measureId = row?.measureId ?? null;
  const measure = detail?.definition.measures.find((m) => m.id === measureId) ?? null;
  const refs = measureId ? detail?.refs[measureId] ?? [] : [];

  const [openAtom, setOpenAtom] = useState<string | null>(null);
  const [combos, setCombos] = useState<ReportsAtomCombosResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setOpenAtom(null);
    setCombos(null);
  }, [rowIndex, columnId]);

  useEffect(() => {
    if (!openAtom || !column) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    listAtomCombos(ou, definitionId, openAtom, column.spec as SeriesColumnSpec, options)
      .then((result) => {
        if (!cancelled) setCombos(result);
      })
      .catch((err) => {
        if (!cancelled) {
          setError((err as Error).message ?? "Failed to resolve the atom");
          setCombos(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [openAtom, column, ou, definitionId, options]);

  if (!row || row.type !== "measure") return null;

  const format: Format = row.format ?? "number";
  const rowValues = column ? column.values[rowIndex] : null;

  const kindOf = (id: string): "measure" | "atom" | "param" =>
    detail?.definition.measures.some((m) => m.id === id)
      ? "measure"
      : detail?.definition.params?.some((p) => p.id === id)
        ? "param"
        : "atom";

  const labelOf = (id: string): string => {
    const m = detail?.definition.measures.find((x) => x.id === id);
    if (m) return m.label ?? id;
    const a = detail?.definition.atoms.find((x) => x.id === id);
    if (a) return a.label ?? id;
    const p = detail?.definition.params?.find((x) => x.id === id);
    return p?.label ?? id;
  };

  const valueOf = (id: string): number | null => {
    if (!column) return null;
    const kind = kindOf(id);
    if (kind === "atom") return column.atoms[id]?.[12] ?? null;
    if (kind === "param") return column.params[id]?.[12] ?? null;
    const index = grid.rows.findIndex((r) => r.measureId === id);
    return index >= 0 ? column.values[index]?.[12] ?? null : null;
  };

  const formatOf = (id: string): Format => {
    const kind = kindOf(id);
    if (kind === "measure") return detail?.definition.measures.find((m) => m.id === id)?.format ?? "number";
    return "number";
  };

  return (
    <div
      className="ml-4 flex min-h-0 shrink-0 flex-col border-l border-line pl-4"
      style={{ width: INSPECTOR_WIDTH }}
    >
      <div className="mb-2 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <span className="text-overline uppercase leading-[1.4] text-muted">
            How this line is built
          </span>
          <h6 className="truncate text-subtitle2 font-bold">{row.label}</h6>
          {measure && (
            <span className="mt-1 block font-mono text-caption text-muted">
              {measure.formula}
            </span>
          )}
        </div>
        <IconButton size="small" onClick={onClose} aria-label="Close inspector">
          <X size={iconSize.small} />
        </IconButton>
      </div>

      {seriesColumns.length > 1 && (
        <Select
          size="small"
          className="mb-3"
          label="Column"
          value={column?.id ?? ""}
          onChange={(event) => setColumnId(String(event.target.value))}
        >
          {seriesColumns.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.label}
            </MenuItem>
          ))}
        </Select>
      )}

      <div className="flex items-baseline justify-between pb-2">
        <p className="text-body2 font-bold">Total</p>
        <Mono>{formatReportValue(rowValues?.[12] ?? null, format)}</Mono>
      </div>
      <Divider />

      <div className="min-h-0 flex-1 overflow-y-auto py-3">
        {!detail ? (
          <CircularProgress size={20} />
        ) : refs.length === 0 ? (
          <p className="text-body2 text-muted">This line reads nothing.</p>
        ) : (
          <div className="flex flex-col gap-2">
            <span className="text-caption text-muted">Reads</span>
            {refs.map((id) => {
              const kind = kindOf(id);
              const open = openAtom === id;
              return (
                <div key={id}>
                  <div
                    className={cn(
                      "flex items-center justify-between gap-2",
                      kind === "atom" ? "cursor-pointer" : "cursor-default"
                    )}
                    onClick={kind === "atom" ? () => setOpenAtom(open ? null : id) : undefined}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Chip
                        size="small"
                        variant="outlined"
                        label={kind}
                        className="h-[18px] text-[0.625rem]"
                      />
                      <p className="truncate text-body2" title={id}>
                        {labelOf(id)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Mono>{formatReportValue(valueOf(id), formatOf(id))}</Mono>
                      {kind === "atom" &&
                        (open ? <ChevronUp size={iconSize.small} /> : <ChevronDown size={iconSize.small} />)}
                    </div>
                  </div>
                  {open && (
                    <div className="pl-2 pt-1.5">
                      {loading ? (
                        <CircularProgress size={16} />
                      ) : error ? (
                        <p className="text-body2 text-error">{error}</p>
                      ) : combos ? (
                        <AtomCombos combos={combos} />
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

const MAX_COMBOS = 60;

function AtomCombos({ combos }: { combos: ReportsAtomCombosResponse }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? combos.combos : combos.combos.slice(0, MAX_COMBOS);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1">
        {combos.filters.map((filter, index) => (
          <Chip key={index} size="small" label={describeFilter(filter)} className="h-5 text-[0.6875rem]" />
        ))}
        {combos.negate && <Chip size="small" color="warning" label="negated" className="h-5 text-[0.6875rem]" />}
        <Chip
          size="small"
          variant="outlined"
          label={combos.sourceId ? `source: ${combos.sourceId}` : "source unavailable"}
          className="h-5 text-[0.6875rem]"
        />
      </div>
      {combos.warnings.length > 0 && (
        <span className="text-caption text-warning">
          {combos.warnings.map((w) => w.message).join(" ")}
        </span>
      )}
      <span className="text-caption text-muted">
        {combos.combos.length} combo{combos.combos.length === 1 ? "" : "s"} · Total{" "}
        {formatReportValue(combos.total[12], "number")}
      </span>
      {shown.map((combo) => (
        <div
          key={`${combo.dept}|${combo.account}`}
          className="flex items-baseline justify-between gap-2"
        >
          <div className="min-w-0">
            <div className="truncate text-body2">
              {combo.dept} · {combo.account}
              {combo.encoding === "LEVEL" && (
                <Chip size="small" variant="outlined" label="level" className="ml-1 h-4 text-[0.6rem]" />
              )}
            </div>
            <span className="block truncate text-caption text-muted">
              {[combo.deptName, combo.accountName].filter(Boolean).join(" · ")}
            </span>
          </div>
          <Mono>{formatReportValue(combo.values[12], "number")}</Mono>
        </div>
      ))}
      {combos.combos.length > MAX_COMBOS && !showAll && (
        <span className="cursor-pointer text-caption underline" onClick={() => setShowAll(true)}>
          Show all {combos.combos.length}
        </span>
      )}
    </div>
  );
}
