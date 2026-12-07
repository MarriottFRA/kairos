/**
 * BudgetValuesGrid — the KGrid that visualizes one import's rows
 * (or a preview sample). One row per combo, 36 month cells grouped by bucket.
 */

import { useMemo } from "react";
import { KGrid } from "@/components/kgrid";
import "./budgetSync.css";
import { BucketMeta, WideBudgetRow } from "../../shared/budgetImport/ipc";
import { buildBudgetColumns } from "./columns";

export interface BudgetValuesGridProps {
  rows: WideBudgetRow[];
  buckets: BucketMeta[];
  loading?: boolean;
  /** Compact height for the preview sample; omit for the full-height viewer. */
  height?: number | string;
  /** Show the built-in toolbar (filter / density / export). */
  showToolbar?: boolean;
}

export default function BudgetValuesGrid({
  rows,
  buckets,
  loading = false,
  height = "100%",
  showToolbar = false,
}: BudgetValuesGridProps) {
  const { columns, grouping } = useMemo(
    () => buildBudgetColumns(buckets),
    [buckets]
  );

  return (
    <div className="w-full" style={{ height }}>
      <KGrid
        className="budget-values-grid"
        rows={rows}
        columns={columns}
        columnGroupingModel={grouping}
        loading={loading}
        density="compact"
        disableRowSelectionOnClick
        showToolbar={showToolbar}
        initialState={{
          pinnedColumns: { left: ["combo", "dept", "account"] },
        }}
        hideFooter
        rowBufferPx={200}
      />
    </div>
  );
}
