/**
 * AllocationsGrid — departments (rows) × allocations (columns), each column a
 * spread normalized to 100. Read-only values (computed in main); the only
 * interaction is per-column Edit / Delete from the header menu. A pinned bottom
 * row shows each column's total (≈100, or 0 when the base has no data).
 */

import { useMemo, useState } from "react";
import { MoreVertical } from "lucide-react";
import { IconButton, Menu, MenuItem, iconSize } from "@/components/ui";
import { KGrid } from "@/components/kgrid";
import type { GridColDef, GridRenderCellParams } from "@/components/kgrid";
import "./allocations.css";
import {
  AllocationDto,
  AllocationsViewResponse,
  spreadBaseLabel,
} from "../../shared/allocations/ipc";

interface GridRow {
  id: string;
  departmentName: string;
  values: Record<string, number>;
  isTotal?: boolean;
}

export interface AllocationsGridProps {
  view: AllocationsViewResponse;
  loading?: boolean;
  /**
   * The numbers are readable and not changeable.
   *
   * Offering Edit and Delete to somebody the save will refuse is the failure
   * this flag exists to prevent — the page explains why in a banner, and the
   * menu items go quiet rather than opening a dialog that ends in an error.
   */
  readOnly?: boolean;
  onEdit: (allocation: AllocationDto) => void;
  onDelete: (allocation: AllocationDto) => void;
}

function formatPercent(value: number | null | undefined): string {
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return "–";
  return `${num.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
}

/** Column header: allocation name + spread base, with an Edit/Delete menu. */
function AllocationHeader({
  allocation,
  readOnly,
  onEdit,
  onDelete,
}: {
  allocation: AllocationDto;
  readOnly?: boolean;
  onEdit: (allocation: AllocationDto) => void;
  onDelete: (allocation: AllocationDto) => void;
}) {
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  return (
    <div className="flex w-full items-center justify-between">
      <div className="flex flex-col overflow-hidden">
        <span className="truncate text-body2 font-semibold">
          {allocation.name}
        </span>
        <span className="truncate text-caption text-muted">
          {spreadBaseLabel(allocation.spreadBase)}
        </span>
      </div>
      <IconButton
        size="small"
        // The header cell owns mousedown (reorder drag); the menu button is
        // not a drag handle.
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => setAnchor(e.currentTarget)}
        aria-label={`${allocation.name} options`}
      >
        <MoreVertical size={iconSize.small} />
      </IconButton>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        <MenuItem
          disabled={readOnly}
          onClick={() => {
            setAnchor(null);
            onEdit(allocation);
          }}
        >
          Edit
        </MenuItem>
        <MenuItem
          disabled={readOnly}
          onClick={() => {
            setAnchor(null);
            onDelete(allocation);
          }}
        >
          Delete
        </MenuItem>
      </Menu>
    </div>
  );
}

export default function AllocationsGrid({
  view,
  loading,
  readOnly,
  onEdit,
  onDelete,
}: AllocationsGridProps) {
  const rows = useMemo<GridRow[]>(
    () =>
      view.departments.map((dept) => ({
        id: dept.departmentCode || "__none__",
        departmentName: dept.departmentName,
        values: dept.values,
      })),
    [view.departments]
  );

  // A pinned bottom row of column totals (each ≈100 unless the base has no data).
  const totalsRow = useMemo<GridRow>(() => {
    const values: Record<string, number> = {};
    for (const allocation of view.allocations) {
      values[allocation.id] = view.departments.reduce(
        (sum, dept) => sum + (dept.values[allocation.id] ?? 0),
        0
      );
    }
    return { id: "__total__", departmentName: "Total", values, isTotal: true };
  }, [view.allocations, view.departments]);

  const columns = useMemo<GridColDef<GridRow>[]>(() => {
    const deptColumn: GridColDef<GridRow> = {
      field: "departmentName",
      headerName: "Department",
      width: 220,
      sortable: false,
      cellClassName: (params) => (params.row.isTotal ? "alloc-cell--total" : ""),
    };
    const allocColumns = view.allocations.map(
      (allocation): GridColDef<GridRow> => ({
        field: allocation.id,
        headerName: allocation.name,
        width: 170,
        type: "number",
        sortable: false,
        headerAlign: "left",
        align: "right",
        valueGetter: (_value, row) => row.values[allocation.id] ?? 0,
        valueFormatter: (value: number) => formatPercent(value),
        cellClassName: (params) => (params.row.isTotal ? "alloc-cell--total" : ""),
        renderHeader: () => (
          <AllocationHeader
            allocation={allocation}
            readOnly={readOnly}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ),
        renderCell: (params: GridRenderCellParams<GridRow, number>) =>
          formatPercent(params.value),
      })
    );
    return [deptColumn, ...allocColumns];
  }, [view.allocations, readOnly, onEdit, onDelete]);

  return (
    <KGrid
      className="allocations-grid"
      rows={rows}
      columns={columns}
      loading={loading}
      disableRowSelectionOnClick
      disableColumnMenu
      columnHeaderHeight={64}
      pinnedRows={{ bottom: [totalsRow] }}
      hideFooter
    />
  );
}
