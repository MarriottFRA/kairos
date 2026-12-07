/**
 * DriftBanner — the nudge to push.
 *
 * Shown whenever the scenario's results differ from what the BST holds, in
 * BOTH source modes: reading the BST, it says the report is behind the plan;
 * reading the plan, it says the report is ahead of the record. Either way
 * the fix is the same button. Never blocking, never dismissible while the
 * difference stands.
 */

import { Alert, AlertTitle, Button, Chip } from "@/components/ui";
import type { PlanDrift } from "../../shared/reports/sources";
import type { SourceMode } from "../../shared/reports/columnConfig";
import { formatReportValue } from "./format";

export interface DriftBannerProps {
  drift: PlanDrift;
  mode: SourceMode;
  onGoToPush: () => void;
}

export default function DriftBanner({ drift, mode, onGoToPush }: DriftBannerProps) {
  const parts: string[] = [];
  if (drift.differing) parts.push(`${drift.differing} line${drift.differing === 1 ? "" : "s"} changed`);
  if (drift.onlyInPlan) parts.push(`${drift.onlyInPlan} not yet in the BST`);
  if (drift.onlyInBst) parts.push(`${drift.onlyInBst} the push would clear`);
  const top = drift.top.slice(0, 5);

  return (
    <Alert
      severity={mode === "plan" ? "error" : "warning"}
      className="mb-4"
      action={
        <Button color="inherit" size="small" onClick={onGoToPush}>
          Go to BST Push
        </Button>
      }
    >
      <AlertTitle>
        {mode === "plan"
          ? "UNPUSHED PLAN DATA — this report is ahead of the BST"
          : "The BST is behind your plan — push before reporting"}
      </AlertTitle>
      <p className="text-body2">
        {parts.join(", ")}. Total movement {formatReportValue(drift.absDelta[12], "number")} across the year.
        {mode === "plan"
          ? " These figures include Kairos results the BST does not hold yet."
          : " These figures are what the BST holds; the plan in Kairos has moved on."}
      </p>
      {top.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {top.map((entry) => (
            <Chip
              key={`${entry.dept}|${entry.account}`}
              size="small"
              variant="outlined"
              label={`${entry.dept} · ${entry.account}: ${entry.kind === "onlyInBst" ? "clear" : entry.kind === "onlyInPlan" ? "new" : "Δ"} ${formatReportValue(entry.delta[12], "number")}`}
              className="h-[22px] text-[0.6875rem]"
            />
          ))}
        </div>
      )}
    </Alert>
  );
}
