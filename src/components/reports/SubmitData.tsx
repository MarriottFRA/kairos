/**
 * Submit data — where a hotel submits its budget's staffing data to head
 * office. Opened from the top of the Reports rail, but it is not a report:
 * it has none of the settings bar and evaluates nothing.
 *
 * Pick a plan and the submission it goes into (BUD today; forecasts arrive
 * later as their own tags), laid out source → destination with an arrow
 * between. The year is NOT picked here: it is the app's budget year from the
 * app bar, and a year that is not open yet says so instead of building.
 * Main builds the submission — recalculating the plan first when its results
 * are missing or out of date — and the page shows what would go before
 * anything is sent. Sending REPLACES the hotel's
 * earlier submission for the same slot and year: one submission per hotel
 * per tag, by design (2026-09-11). No publish gate and no owner gate: a
 * delegate with the departments can submit, and so can a hotel that only
 * ever works locally.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronDown, ChevronUp, RefreshCw, Send } from "lucide-react";
import {
  Alert,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  MenuItem,
  Paper,
  Select,
  iconSize,
} from "@/components/ui";
import type { ScenarioDto } from "../../shared/positions/ipc";
import { SECURE_DB_LOCKED } from "../../shared/positions/ipc";
import { resolvePlanningScenario } from "../../shared/positions/scenarioResolve";
import type { SubmissionPreviewResponse, SubmissionReceipt, SubmissionStatusEntry } from "../../shared/submission/ipc";
import {
  ENABLED_SUBMISSION_SLOTS,
  ENABLED_SUBMISSION_YEARS,
  SUBMISSION_SLOTS,
  submissionHeaderOf,
  submissionTag,
} from "../../shared/submission/schema";
import { listScenarios } from "../../services/scenarioService";
import { usePlanningScenarioId } from "../../store/settings";
import { fetchSubmissionStatus, previewSubmission, sendSubmission } from "../../services/submissionService";

export interface SubmitDataProps {
  ou: string;
  hotelName: string;
  /** The app-wide budget year — the year picker's starting point when it is open. */
  budgetYear: number;
}

const SLOT_LABELS: Record<string, string> = { BUD: "Budget", FCST: "Forecast", ACT: "Actual" };

const enabledSlots = new Set<string>(ENABLED_SUBMISSION_SLOTS);
const enabledYears = new Set<number>(ENABLED_SUBMISSION_YEARS);

function describeError(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : fallback;
  return message === SECURE_DB_LOCKED
    ? "The secure store is locked — sign out and back in to build the submission."
    : message;
}

const when = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
};

const fmt = (value: unknown, decimals = 2): string => {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: decimals }) : "—";
};

export default function SubmitData({ ou, hotelName, budgetYear }: SubmitDataProps) {
  const [slot, setSlot] = useState<string>(ENABLED_SUBMISSION_SLOTS[0]);
  // The year is the app's budget year (the chip in the app bar), never a
  // second choice here: one year for the whole app, so a plan and its
  // submission can't disagree about it.
  const year = budgetYear;
  const yearOpen = enabledYears.has(year);
  const planningScenarioId = usePlanningScenarioId();
  const [scenarios, setScenarios] = useState<ScenarioDto[]>([]);
  const [scenarioId, setScenarioId] = useState<string>("");

  const [preview, setPreview] = useState<SubmissionPreviewResponse | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);

  const [status, setStatus] = useState<SubmissionStatusEntry[] | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmissionReceipt | null>(null);

  // ── Plans for the chosen year ──
  useEffect(() => {
    if (!ou) {
      setScenarios([]);
      setScenarioId("");
      return;
    }
    let cancelled = false;
    listScenarios(ou, year)
      .then((all) => {
        if (cancelled) return;
        // The list comes back with EVERY year's plans (the year only makes
        // sure that year's default "Planning" exists), so filter it here the
        // way the app bar's ScenarioPicker does. Otherwise a hotel sees
        // "Planning" once per year it has ever planned, with no way to tell
        // them apart, and could send last year's plan as this year's.
        const list = all.filter((s) => s.year === year);
        setScenarios(list);
        setScenarioId((current) =>
          current && list.some((s) => s.id === current)
            ? current
            : resolvePlanningScenario(list, year, planningScenarioId)?.id ?? ""
        );
      })
      .catch((err) => {
        if (!cancelled) setPreviewError(describeError(err, "Failed to list the plans"));
      });
    return () => {
      cancelled = true;
    };
  }, [ou, year, planningScenarioId]);

  // ── What the server holds ──
  const loadStatus = useCallback(() => {
    if (!ou) return;
    setStatusError(null);
    fetchSubmissionStatus(ou)
      .then((response) => setStatus(response.submissions))
      .catch((err) => {
        setStatus(null);
        setStatusError(describeError(err, "The submission status could not be read"));
      });
  }, [ou]);
  useEffect(loadStatus, [loadStatus]);

  // ── The preview: built afresh whenever the choice changes ──
  const loadPreview = useCallback(() => {
    if (!ou || !scenarioId || !yearOpen) {
      setPreview(null);
      setPreviewing(false);
      return;
    }
    let cancelled = false;
    setPreviewing(true);
    setPreviewError(null);
    previewSubmission({ ou, scenarioId, slot, year, hotelName })
      .then((response) => {
        if (!cancelled) setPreview(response);
      })
      .catch((err) => {
        if (cancelled) return;
        setPreview(null);
        setPreviewError(describeError(err, "Failed to build the submission"));
      })
      .finally(() => {
        if (!cancelled) setPreviewing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ou, scenarioId, slot, year, yearOpen, hotelName]);
  useEffect(loadPreview, [loadPreview]);

  // Anything that changes the choice retires the last receipt.
  useEffect(() => {
    setReceipt(null);
    setSendError(null);
  }, [ou, scenarioId, slot, year]);

  const scenario = scenarios.find((s) => s.id === scenarioId) ?? null;
  const tag = submissionTag(slot, year);
  const current = useMemo(
    () => status?.find((entry) => entry.slot === slot && entry.year === year) ?? null,
    [status, slot, year]
  );
  const header = preview ? submissionHeaderOf(preview.payload) : null;

  const submit = async () => {
    setConfirmOpen(false);
    if (!ou || !scenarioId) return;
    setSending(true);
    setSendError(null);
    try {
      const response = await sendSubmission({ ou, scenarioId, slot, year, hotelName });
      setReceipt(response.receipt);
      loadStatus();
    } catch (err) {
      setSendError(describeError(err, "Failed to submit"));
    } finally {
      setSending(false);
    }
  };

  const canSubmit = Boolean(ou && scenarioId && yearOpen && preview && !previewing && !sending);

  return (
    <div className="max-w-[760px] pt-2">
      <div className="mb-4 flex items-center gap-3">
        <Send size={iconSize.medium} className="shrink-0 text-primary" />
        <div>
          <h1 className="text-h6">Submit data</h1>
          {hotelName && <p className="text-body2 text-muted">{hotelName}</p>}
        </div>
      </div>

      {/* ── The choice ── */}
      <Paper variant="outlined" className="mb-4 p-5">
        <p className="mb-4 text-body2 text-muted">
          Sends the plan's staffing data — every active position with its contract, pay inputs and
          calculated heads, FTE and hours, plus the manual input and buyout rows. Names and employee
          numbers never leave the hotel. Money by account is not included; the ledger carries that.
        </p>
        {/* Source → destination: the plan goes INTO the submission. */}
        <div className="flex flex-col items-stretch gap-3 min-[600px]:flex-row min-[600px]:items-start">
          <Select
            size="small"
            className="min-w-0 flex-1"
            id="submit-plan-select"
            label="Plan"
            value={scenarioId}
            onChange={(e) => setScenarioId(String(e.target.value))}
            displayEmpty={scenarios.length === 0}
            helperText="The plan whose data is sent"
          >
            {scenarios.length === 0 && (
              <MenuItem value="" disabled>
                No plans for {year}
              </MenuItem>
            )}
            {scenarios.map((s) => (
              <MenuItem key={s.id} value={s.id}>
                {s.label}
              </MenuItem>
            ))}
          </Select>

          <div
            aria-hidden
            className="flex rotate-90 items-center justify-center text-muted min-[600px]:h-10 min-[600px]:rotate-0"
          >
            <ArrowRight size={iconSize.medium} />
          </div>

          <Select
            size="small"
            className="min-w-0 flex-1"
            id="submit-slot-select"
            label="Submission"
            value={slot}
            onChange={(e) => setSlot(String(e.target.value))}
            renderValue={(value) => `${SLOT_LABELS[value] ?? value} ${year}`}
            helperText={`Year ${year} comes from the budget year in the top bar`}
          >
            {SUBMISSION_SLOTS.map((s) => (
              <MenuItem key={s} value={s} disabled={!enabledSlots.has(s)}>
                {SLOT_LABELS[s] ?? s} {year} ({submissionTag(s, year)})
                {!enabledSlots.has(s) ? " — not open yet" : ""}
              </MenuItem>
            ))}
          </Select>
        </div>

        {!yearOpen && (
          <Alert severity="info" className="mt-4">
            Submissions for {year} are not open yet. To submit{" "}
            {ENABLED_SUBMISSION_YEARS.join(" or ")}, switch the budget year in the top bar.
          </Alert>
        )}
      </Paper>

      {/* ── What would go ── */}
      <Paper variant="outlined" className="mb-4 p-5">
        <div className="mb-3 flex items-center gap-2">
          <h6 className="flex-1 text-subtitle1">What will be sent</h6>
          {previewing && <CircularProgress size={18} />}
          <Button size="small" startIcon={<RefreshCw />} onClick={loadPreview} disabled={!scenarioId || previewing}>
            Rebuild
          </Button>
        </div>

        {previewError && (
          <Alert severity="error" className="mb-3">
            {previewError}
          </Alert>
        )}

        {!scenarioId && !previewError && (
          <p className="text-body2 text-muted">Choose a plan to see what it would submit.</p>
        )}

        {preview && header && (
          <>
            <div className="mb-3 flex flex-wrap gap-2">
              <Chip label={`${tag} · ${scenario?.label ?? "plan"}`} color="primary" variant="outlined" />
              <Chip label={`${preview.counts.positions} positions`} />
              <Chip label={`${preview.counts.manualRows} manual rows`} />
              <Chip label={`${preview.counts.buyoutRows} buyout rows`} />
            </div>
            <p className="text-body2 text-muted">
              Contract week {fmt(header.contract_week)} h · effective week {fmt(header.effective_week, 4)} h ·
              full-timer {fmt(header.full_time_hours_year, 0)} h a year · calculated {when(String(header.engine_computed_at ?? ""))}
            </p>
            <p className="text-body2 text-muted">
              Heads at December {fmt(sumColumn(preview, "calc_heads_year"), 0)} · FTE {fmt(sumColumn(preview, "calc_fte_year"))} ·
              hours {fmt(sumColumn(preview, "calc_hours_total_year"), 0)}
            </p>

            {preview.warnings.length > 0 && (
              <div className="mt-3 flex flex-col gap-2">
                {preview.warnings.map((w) => (
                  <Alert key={`${w.code}|${w.message}`} severity="warning">
                    {w.message}
                  </Alert>
                ))}
              </div>
            )}

            <Button
              size="small"
              className="mt-3"
              onClick={() => setColumnsOpen((open) => !open)}
              endIcon={columnsOpen ? <ChevronUp /> : <ChevronDown />}
            >
              Columns
            </Button>
            <Collapse in={columnsOpen}>
              <div className="mt-2 flex flex-col gap-2">
                {(
                  [
                    ["Submission", preview.payload.submission],
                    ["Positions", preview.payload.positions],
                    ["Manual rows", preview.payload.manualRows],
                    ["Buyout rows", preview.payload.buyoutRows],
                  ] as const
                ).map(([label, table]) => (
                  <div key={label}>
                    <span className="text-caption text-muted">
                      {label} — {table.rows.length} rows × {table.columns.length} columns
                    </span>
                    <p className="font-[monospace] text-[12px] leading-[1.43] tracking-[0.01071em] [word-break:break-word]">
                      {table.columns.join(", ")}
                    </p>
                  </div>
                ))}
              </div>
            </Collapse>
          </>
        )}
      </Paper>

      {/* ── Send ── */}
      <Paper variant="outlined" className="p-5">
        <div className="flex items-center gap-4">
          <div className="flex-1">
            {statusError ? (
              <p className="text-body2 text-muted">
                Submission status unavailable: {statusError}
              </p>
            ) : status === null ? (
              <p className="text-body2 text-muted">Checking what has been submitted…</p>
            ) : current ? (
              <p className="text-body2 text-muted">
                {tag} last submitted {when(current.submittedAt)} by {current.submittedBy || "unknown"}
                {current.scenarioLabel ? ` from "${current.scenarioLabel}"` : ""}. Submitting again replaces it.
              </p>
            ) : (
              <p className="text-body2 text-muted">
                {tag} has not been submitted for this hotel yet.
              </p>
            )}
          </div>
          <Button
            variant="contained"
            startIcon={sending ? <CircularProgress size={16} color="inherit" /> : <Send />}
            disabled={!canSubmit}
            onClick={() => setConfirmOpen(true)}
          >
            {sending ? "Submitting…" : "Submit"}
          </Button>
        </div>

        {sendError && (
          <Alert severity="error" className="mt-3">
            {sendError}
          </Alert>
        )}
        {receipt && (
          <Alert severity="success" className="mt-3">
            {receipt.replaced ? "Replaced" : "Submitted"} {submissionTag(receipt.slot, receipt.year)} at {when(receipt.receivedAt)}
            {receipt.submittedBy ? ` as ${receipt.submittedBy}` : ""} — {receipt.counts.positions} positions,{" "}
            {receipt.counts.manualRows} manual rows, {receipt.counts.buyoutRows} buyout rows received.
          </Alert>
        )}
      </Paper>

      <Divider className="my-4" />
      <span className="text-caption text-muted">
        If the plan's results are out of date, submitting calculates it first — the same as Recalculate on
        the Results page.
      </span>

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)}>
        <DialogTitle>Submit {tag}?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            This sends "{scenario?.label ?? "the plan"}" for {hotelName || ou} as the {tag} submission
            {current ? ", replacing the one submitted " + when(current.submittedAt) : ""}. One submission is kept
            per hotel and tag.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={submit}>
            Submit
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}

/** Σ of one numeric column over the positions table. */
function sumColumn(preview: SubmissionPreviewResponse, column: string): number {
  const index = preview.payload.positions.columns.indexOf(column);
  if (index < 0) return 0;
  let total = 0;
  for (const row of preview.payload.positions.rows) total += Number(row[index]) || 0;
  return total;
}
