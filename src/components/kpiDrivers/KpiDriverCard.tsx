/**
 * KpiDriverCard — one KPI driver rendered as a collapsible accordion: a summary
 * row (label + mode/status chips + actions) always visible, its filter chips and
 * resolved series revealed when expanded. Expansion is controlled by the parent
 * so only one driver is open at a time. Built-ins are read-only (no edit/delete)
 * but can still be recomputed or duplicated into an editable user driver. A stale
 * chip appears when the cache predates the current budget or the definition
 * changed after its last compute.
 */

import { ChevronDown, Copy, Pencil, RefreshCw, Trash2 } from "lucide-react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Button,
  Chip,
  Tooltip,
} from "@/components/ui";
import { KpiDriverWithSeries } from "../../shared/kpiDrivers/ipc";
import { BucketMeta, bucketName } from "../../shared/budgetImport/ipc";
import KpiSeriesGrid from "./KpiSeriesGrid";

export interface KpiDriverCardProps {
  item: KpiDriverWithSeries;
  /** Whether this card is the currently expanded one. */
  expanded: boolean;
  /** Toggle expansion (parent enforces single-open). */
  onToggle: () => void;
  /** Current import's buckets, so the source chip can name the bucket. */
  buckets?: BucketMeta[];
  busy?: boolean;
  onEdit: (item: KpiDriverWithSeries) => void;
  onDuplicate: (item: KpiDriverWithSeries) => void;
  onDelete: (item: KpiDriverWithSeries) => void;
  onRecalc: (item: KpiDriverWithSeries) => void;
}

export default function KpiDriverCard({
  item,
  expanded,
  onToggle,
  buckets = [],
  busy,
  onEdit,
  onDuplicate,
  onDelete,
  onRecalc,
}: KpiDriverCardProps) {
  const { driver, series } = item;
  const bucketLabel = bucketName(buckets, driver.bucketIndex);

  // Buttons live inside the summary row; stop the click from toggling the panel.
  const act = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };

  return (
    <Accordion
      variant="outlined"
      expanded={expanded}
      onChange={onToggle}
      disableGutters
    >
      {/* The summary is a div with role="button", not a <button>: the row holds
          action buttons, and a <button> can't nest inside one. Enter/Space
          still toggle it from the keyboard. */}
      <AccordionSummary expandIcon={<ChevronDown />}>
        <div className="flex w-full flex-wrap items-center gap-2 pr-2">
          <h6 className="mr-1 text-subtitle1 font-semibold">{driver.label}</h6>
          {driver.isBuiltin && (
            <Chip size="small" label="Built-in" variant="outlined" />
          )}
          <Chip
            size="small"
            color="primary"
            variant="outlined"
            label={
              driver.deptMode === "EXPLICIT"
                ? "Typed department(s)"
                : "Position's department"
            }
          />
          {driver.isStale && (
            <Tooltip title="This driver's values are out of date with the current budget or its definition. Recalculate to refresh.">
              <Chip size="small" color="warning" label="Stale" />
            </Tooltip>
          )}

          <div className="grow" />

          <Button
            size="small"
            startIcon={<RefreshCw />}
            onClick={act(() => onRecalc(item))}
            disabled={busy}
          >
            Recalculate
          </Button>
          <Button
            size="small"
            startIcon={<Copy />}
            onClick={act(() => onDuplicate(item))}
            disabled={busy}
          >
            Duplicate
          </Button>
          {!driver.isBuiltin && (
            <>
              <Button
                size="small"
                startIcon={<Pencil />}
                onClick={act(() => onEdit(item))}
                disabled={busy}
              >
                Edit
              </Button>
              <Button
                size="small"
                color="error"
                startIcon={<Trash2 />}
                onClick={act(() => onDelete(item))}
                disabled={busy}
              >
                Delete
              </Button>
            </>
          )}
        </div>
      </AccordionSummary>

      <AccordionDetails>
        {driver.description && (
          <p className="mb-3 whitespace-pre-wrap text-body2 text-muted">
            {driver.description}
          </p>
        )}

        <div className="mb-3 flex flex-wrap items-center gap-2">
          {driver.deptMode === "EXPLICIT" &&
            driver.deptPatterns.map((p) => (
              <Chip key={`d-${p}`} size="small" label={`dept ${p}`} />
            ))}
          {driver.accountPrefixes.map((a) => (
            <Chip key={`a-${a}`} size="small" label={`acct ${a}*`} />
          ))}
          <Chip
            size="small"
            variant="outlined"
            label={
              bucketLabel
                ? `bucket ${driver.bucketIndex} — ${bucketLabel}`
                : `bucket ${driver.bucketIndex}`
            }
          />
          {driver.multiplier !== 1 && (
            // The series below is already multiplied, so say so — otherwise the
            // numbers won't reconcile against the accounts listed beside them.
            <Chip
              size="small"
              color="secondary"
              variant="outlined"
              label={`× ${driver.multiplier}`}
            />
          )}
        </div>

        {series.length > 0 ? (
          <KpiSeriesGrid series={series} />
        ) : (
          <span className="text-caption text-muted">
            No values yet — pull a budget for this hotel, then recalculate.
          </span>
        )}
      </AccordionDetails>
    </Accordion>
  );
}
