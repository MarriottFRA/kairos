/**
 * The push plan, as a grid.
 *
 * One row per dept×account combo, grouped by department the same way the
 * Results page groups it — the user is looking at the same numbers, so they
 * must be arranged the same way. Two things make this grid do its job:
 *
 *   1. The month columns show the value EXACTLY as it will sit in the BST cell,
 *      already divided by 1000 for currency. Users otherwise do that conversion
 *      in their head to sanity-check a push, and get it wrong.
 *   2. Status is a first-class, colour-coded column pinned beside the account,
 *      because "what won't land" is the only question this screen really answers.
 */

import { useMemo } from "react";
import {
  CircleAlert,
  CircleCheck,
  Lock,
  Minus,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { Chip, Tooltip } from "@/components/ui";
import { GRID_GROUPING_FIELD, KGrid } from "@/components/kgrid";
import type { GridColDef } from "@/components/kgrid";
import "./pushPlanGrid.css";

import {
  ComboStatus,
  MonthAction,
  PushComboRow,
  writesValues,
} from "../../shared/bstPush/ipc";
import { MONTH_SHORT } from "../../shared/calendar";
import { MONTH_ACTION_META } from "./MonthPlanBar";

/** Label, colour and explanation for each status — the grid's legend, in one place. */
export const STATUS_META: Record<
  ComboStatus,
  {
    label: string;
    color: "success" | "warning" | "error" | "default";
    hint: string;
    icon: LucideIcon;
  }
> = {
  write: {
    label: "Will write",
    color: "success",
    hint: "Matched a row on the department sheet.",
    icon: CircleCheck,
  },
  duplicate_row: {
    label: "Duplicate row",
    color: "warning",
    hint:
      "This combo appears on more than one row of the sheet. The first row " +
      "gets the value, matching the old macro.",
    icon: TriangleAlert,
  },
  no_row: {
    label: "No account row",
    color: "error",
    hint:
      "The department sheet exists but has no row for this account. Add the " +
      "account in the BST, then push again.",
    icon: CircleAlert,
  },
  no_sheet: {
    label: "No department sheet",
    color: "error",
    hint:
      "This BST has no sheet for the department. Enable it in the BST's " +
      '"Dept Settings", then push again.',
    icon: CircleAlert,
  },
  no_data: {
    label: "No data",
    color: "default",
    hint:
      "Not in this BST, but Kairos has nothing to push here either — " +
      "no need to add it.",
    icon: Minus,
  },
  skipped: {
    label: "Not written",
    color: "default",
    hint:
      "Kairos has no data for this combo and unused combos are being " +
      "skipped, so no values are written to the row. If a clear rule matches " +
      "its account, the clear pass still zeroes it.",
    icon: Minus,
  },
  guarded: {
    label: "Left alone",
    color: "default",
    hint:
      "Kairos computed values for this row, but it is an allocation row or " +
      "its cells are locked by sheet protection, and the push settings say " +
      "to leave those alone.",
    icon: Lock,
  },
  zeroed: {
    label: "Cleared only",
    color: "default",
    hint:
      "Cleared to 0 — by the clear rules or the push settings — with no " +
      "Kairos values written on top.",
    icon: TriangleAlert,
  },
};

function StatusCell({ status }: { status: ComboStatus | undefined }) {
  const meta = status ? STATUS_META[status] : undefined;
  // Row grouping generates a department row per sheet. Those rows are real
  // objects — so a `params.row ?` guard does not catch them — but they carry no
  // combo and no status, and must render an empty cell rather than a chip.
  if (!meta) return null;

  const Icon = meta.icon;
  return (
    <Tooltip title={meta.hint}>
      <Chip
        size="small"
        // Only the states that need action get a filled chip; everything else
        // stays an outline so the red ones carry the visual weight.
        variant={meta.color === "error" || meta.color === "warning" ? "filled" : "outlined"}
        color={meta.color}
        icon={<Icon size={15} />}
        label={meta.label}
        className="h-[22px] text-[0.6875rem] font-semibold"
      />
    </Tooltip>
  );
}

export interface PushPlanGridProps {
  rows: PushComboRow[];
  /**
   * The month plan, so a column the user chose not to write reads as inert
   * rather than as a column of zeroes. Without this the grid and the month
   * strip would disagree about what a push does.
   */
  monthActions?: MonthAction[];
  loading?: boolean;
  /** Rendered when `rows` is empty — the caller knows why it is empty. */
  emptyMessage?: string;
}

export default function PushPlanGrid({
  rows,
  monthActions,
  loading = false,
  emptyMessage,
}: PushPlanGridProps) {
  const columns = useMemo<GridColDef<PushComboRow>[]>(() => {
    const monthColumn = (index: number): GridColDef<PushComboRow> => {
      const action = monthActions?.[index];
      const inert = action !== undefined && !writesValues(action);
      return {
        field: `m${index + 1}`,
        headerName: MONTH_SHORT[index],
        description: action
          ? `${MONTH_SHORT[index]} — ${MONTH_ACTION_META[action].label}. ${MONTH_ACTION_META[action].hint}`
          : undefined,
        width: 88,
        type: "number",
        sortable: false,
        cellClassName: (params) => {
          const base = inert
            ? "bst-cell--num bst-cell--inert"
            : "bst-cell--num";
          // A guard changed what happens to this cell — dim it so the row
          // reads as partially withheld rather than as a row of zeroes.
          return params.row?.guardedMonths?.[index]
            ? `${base} bst-cell--guarded`
            : base;
        },
        headerClassName: inert ? "bst-head--inert" : undefined,
        // Grouping adds auto-generated department rows that carry no months —
        // their value comes from the aggregation model, not this getter.
        valueGetter: (_value, row) => row?.months?.[index] ?? null,
        valueFormatter: (value: number | null | undefined) => {
          // A skipped or cleared column writes nothing, so showing the value
          // Kairos happens to hold would be a lie about what lands in the file.
          if (inert) return action === "clear" ? "0" : "";
          const num = Number(value);
          if (!Number.isFinite(num)) return "";
          if (num === 0) return "–";
          return num.toLocaleString(undefined, { maximumFractionDigits: 2 });
        },
      };
    };

    return [
      {
        field: "sheet",
        headerName: "Sheet",
        width: 84,
        cellClassName: "bst-cell--num",
      },
      {
        field: "departmentName",
        headerName: "Department",
        width: 190,
        valueGetter: (_value, row) => row?.departmentName || row?.dept || "",
      },
      {
        field: "combo",
        headerName: "Combo",
        width: 128,
        cellClassName: "bst-cell--num",
        renderCell: (params) =>
          params.row ? (
            <div className="flex items-center gap-1.5">
              <span>{params.row.combo}</span>
              {params.row.isStats && (
                <Tooltip title="Statistical account — written in units, not thousands">
                  <Chip
                    label="units"
                    size="small"
                    variant="outlined"
                    className="h-[17px] text-[0.5625rem]"
                  />
                </Tooltip>
              )}
              {params.row.isAllocation && (
                <Tooltip
                  title={
                    params.row.allocationText
                      ? `Allocation row: "${params.row.allocationText}"`
                      : "Allocation row"
                  }
                >
                  <Chip
                    label="alloc"
                    size="small"
                    variant="outlined"
                    color="info"
                    className="h-[17px] text-[0.5625rem]"
                  />
                </Tooltip>
              )}
              {Array.isArray(params.row.lockedMonths) &&
                params.row.lockedMonths.some(Boolean) && (
                  <Tooltip
                    title={`${params.row.lockedMonths.filter(Boolean).length} of 12 month cells are locked by sheet protection`}
                  >
                    <Lock size={13} className="shrink-0 text-muted" />
                  </Tooltip>
                )}
            </div>
          ) : null,
      },
      {
        field: "accountName",
        headerName: "Account",
        flex: 1,
        minWidth: 180,
      },
      {
        field: "status",
        headerName: "Status",
        width: 168,
        renderCell: (params) =>
          params.row ? <StatusCell status={params.row.status} /> : null,
      },
      ...MONTH_SHORT.map((_name, index) => monthColumn(index)),
      {
        field: "total",
        headerName: "Year",
        width: 118,
        type: "number",
        cellClassName: "bst-cell--num bst-cell--total",
        valueFormatter: (value: number | null | undefined) => {
          const num = Number(value);
          if (!Number.isFinite(num)) return "";
          return num.toLocaleString(undefined, { maximumFractionDigits: 2 });
        },
      },
    ];
  }, [monthActions]);

  if (rows.length === 0) {
    return (
      <div className="flex h-full min-h-[220px] items-center justify-center rounded-lg border border-dashed border-line">
        <p className="text-body2 text-muted">
          {emptyMessage ?? "Nothing to show."}
        </p>
      </div>
    );
  }

  return (
    <KGrid
      className="push-plan-grid"
      rows={rows}
      columns={columns}
      loading={loading}
      rowGroupingModel={["sheet"]}
      defaultGroupingExpansionDepth={-1}
      initialState={{
        aggregation: {
          model: Object.fromEntries([
            ...MONTH_SHORT.map((_name, index) => [`m${index + 1}`, "sum"]),
            ["total", "sum"],
          ]),
        },
        pinnedColumns: { left: [GRID_GROUPING_FIELD], right: ["total"] },
      }}
      getRowClassName={(params) =>
        params.row?.status === "no_row" || params.row?.status === "no_sheet"
          ? "bst-row--problem"
          : params.row?.status === "no_data" ||
              params.row?.status === "skipped" ||
              params.row?.status === "guarded"
            ? "bst-row--muted"
            : ""
      }
      rowHeight={32}
      columnHeaderHeight={40}
      hideFooter
    />
  );
}
