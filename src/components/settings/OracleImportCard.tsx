/**
 * OracleImportCard — the Settings entry point for the Oracle report import.
 *
 * Three steps, deliberately: pick a file (which only reads it), review exactly
 * what would happen, then commit. Two things make the middle step the point of
 * the feature rather than ceremony. The macro this ports read most of its
 * columns by position rather than by heading, so the sample table is the only
 * way to see a shifted Oracle layout before it lands; and this import appends
 * into a plan someone is already working in, where there is no undo.
 *
 * Self-contained: this is the only place in the app that touches oracleImport,
 * so the whole feature can be removed by deleting its folders and this card.
 */

import { useEffect, useState } from "react";
import { Copy, FileUp } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
} from "@/components/ui";

import {
  DEFAULT_ORACLE_IMPORT_OPTIONS,
  ORACLE_BAND_KEYS,
  ORACLE_BAND_LABELS,
  OracleBandKey,
  OracleBandOverride,
  OracleImportOptions,
  OracleImportPreview,
  OracleImportReport,
  OracleSkippedRow,
} from "../../shared/oracleImport/ipc";
import {
  commitOracleImport,
  previewOracleImport,
} from "../../services/oracleImportService";

export interface OracleImportCardProps {
  /** The selected hotel; the import can only ever land here. */
  ou: string;
  /** The plan the positions are appended to. May already have positions. */
  scenarioId: string;
}

/** Sentinels for the block dropdown, which otherwise carries block ids. */
const CREATE_VALUE = "__create";
const OFF_VALUE = "__off";

const SKIP_REASON_LABELS: Record<OracleSkippedRow["reason"], string> = {
  duplicate_in_plan: "Already in this plan",
  duplicate_in_file: "Repeated in this file",
  no_emp_number: "No employee number",
  bad_days_per_week: "Days per week unusable",
  bad_contract_hours: "Contract hours unusable",
  bad_salary: "Salary unusable",
};

function formatNumber(value: number, decimals = 2): string {
  return Number.isFinite(value)
    ? value.toLocaleString(undefined, {
        minimumFractionDigits: 0,
        maximumFractionDigits: decimals,
      })
    : "—";
}

function WarningList({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return null;
  return (
    <Alert severity="info">
      <h6 className="mb-1 text-subtitle2">Worth knowing ({warnings.length})</h6>
      <ul className="m-0 list-disc pl-5">
        {warnings.map((warning) => (
          <li key={warning} className="mb-1 text-body2">
            {warning}
          </li>
        ))}
      </ul>
    </Alert>
  );
}

/** The skipped-row table, shared by the confirm dialog and the report. */
function SkippedTable({ rows }: { rows: OracleSkippedRow[] }) {
  const [open, setOpen] = useState(false);
  if (rows.length === 0) return null;
  return (
    <div>
      <Button size="small" className="pl-0 normal-case" onClick={() => setOpen((v) => !v)}>
        {open ? "Hide" : `${rows.length} row(s) will not be imported — show`}
      </Button>
      {open && (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell align="right">Row</TableCell>
              <TableCell>Employee</TableCell>
              <TableCell>Name</TableCell>
              <TableCell>Why</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={`${row.sheetRow}-${row.empNumber}`}>
                <TableCell align="right">{row.sheetRow}</TableCell>
                <TableCell>{row.empNumber || "—"}</TableCell>
                <TableCell>{row.name}</TableCell>
                <TableCell className="text-muted">
                  <strong>{SKIP_REASON_LABELS[row.reason]}.</strong> {row.detail}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

/** The report as plain text, for the Copy button. */
function reportText(report: OracleImportReport): string {
  return [
    `Imported from ${report.sourceFileName}`,
    `Positions created: ${report.positionsCreated}`,
    `Rows skipped: ${report.skipped.length}`,
    `Blocks created: ${report.blocksCreated.join(", ") || "none"}`,
    `Blocks reused: ${report.blocksReused.join(", ") || "none"}`,
    "",
    "Percentages:",
    ...report.bands.map(
      (band) =>
        `  - ${band.label}: ${(band.rate * 100).toFixed(3)}% of ${band.baseSummary}` +
        `, account ${band.accountCode || "none"} (${band.disposition}), ${band.rowCount} rows`
    ),
    "",
    "Skipped rows:",
    ...report.skipped.map(
      (row) => `  - row ${row.sheetRow} ${row.empNumber} ${row.name}: ${row.detail}`
    ),
    "",
    "Worth knowing:",
    ...report.warnings.map((warning) => `  - ${warning}`),
  ].join("\n");
}

export default function OracleImportCard({ ou, scenarioId }: OracleImportCardProps) {
  const [inheritAccounts, setInheritAccounts] = useState(
    DEFAULT_ORACLE_IMPORT_OPTIONS.inheritAccounts
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    severity: "info" | "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const [preview, setPreview] = useState<OracleImportPreview | null>(null);
  const [report, setReport] = useState<OracleImportReport | null>(null);
  const [bands, setBands] = useState<Record<OracleBandKey, OracleBandOverride>>(
    DEFAULT_ORACLE_IMPORT_OPTIONS.bands
  );

  const disabled = !ou || !scenarioId || busy;

  // Seed the per-band controls from whatever analyze resolved, so the dialog
  // opens on the right answer and the user only touches it to disagree.
  useEffect(() => {
    if (!preview) return;
    const seeded = {} as Record<OracleBandKey, OracleBandOverride>;
    for (const band of preview.bands) {
      seeded[band.key] = {
        mode: band.disposition === "existing" ? "existing" : band.disposition,
        blockId: band.blockId,
        rate: band.rate,
        accountCode: band.accountCode,
      };
    }
    setBands(seeded);
  }, [preview]);

  const options = (): OracleImportOptions => ({ bands, inheritAccounts });

  const setBand = (key: OracleBandKey, patch: Partial<OracleBandOverride>) =>
    setBands((current) => ({ ...current, [key]: { ...current[key], ...patch } }));

  const handlePick = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await previewOracleImport(ou, scenarioId, {
        bands: DEFAULT_ORACLE_IMPORT_OPTIONS.bands,
        inheritAccounts,
      });
      switch (result.outcome) {
        case "cancelled":
          break;
        case "not_oracle_file":
          setMessage({ severity: "error", text: result.reason });
          break;
        case "no_hotel_standards":
          setMessage({
            severity: "warning",
            text:
              `This hotel has no defaults or calendar set up for ${result.year}. ` +
              `The import prorates each row's public holidays against them, so ` +
              `set them on the Home page first.`,
          });
          break;
        case "ready":
          if (result.preview.positionCount === 0) {
            setMessage({
              severity: "info",
              text:
                `Nothing to import: all ${result.preview.fileRowCount} row(s) in ` +
                `that file are already in this plan or could not be read.`,
            });
          }
          setPreview(result.preview);
          break;
      }
    } catch (error) {
      setMessage({
        severity: "error",
        text: error instanceof Error ? error.message : "Could not read the file.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const result = await commitOracleImport(
        ou,
        scenarioId,
        preview.filePath,
        options()
      );
      setPreview(null);
      if (result.outcome === "ok") {
        setReport(result.report);
        setMessage({
          severity: "success",
          text:
            `Imported ${result.report.positionsCreated} position(s); ` +
            `${result.report.skipped.length} row(s) skipped.`,
        });
      }
    } catch (error) {
      setPreview(null);
      setMessage({
        severity: "error",
        text: error instanceof Error ? error.message : "The import failed.",
      });
    } finally {
      setBusy(false);
    }
  };

  const bandRowValue = (key: OracleBandKey): string => {
    const band = bands[key];
    if (!band || band.mode === "off") return OFF_VALUE;
    if (band.mode === "existing" && band.blockId) return band.blockId;
    return CREATE_VALUE;
  };

  return (
    <>
      <Card
        variant="outlined"
        className="rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
      >
        <CardContent>
          <div className="mb-4 flex items-center justify-between">
            <h6 className="text-h6 font-semibold">Import an Oracle report</h6>
            <Button
              variant="outlined"
              size="small"
              startIcon={busy ? <CircularProgress size={16} /> : <FileUp />}
              onClick={handlePick}
              disabled={disabled}
              className="rounded px-4 normal-case"
            >
              {busy ? "Reading…" : "Choose file…"}
            </Button>
          </div>
          <Divider className="mb-4" />

          <p className="mb-4 text-body2 text-muted">
            Add the associates an Oracle HR export lists to the plan you have
            selected — name, employee number, department, contract hours, days
            off, public holidays, salary and annual leave. Anyone already in the
            plan is skipped, so you can re-run it against a refreshed extract.
            Nothing already in the plan is changed or removed.
          </p>

          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={inheritAccounts}
                onChange={(event) => setInheritAccounts(event.target.checked)}
              />
            }
            label="Copy posting accounts from the rows already in each department"
          />

          {!scenarioId && (
            <Alert severity="info" className="mt-4">
              Select a plan on the Positions page first — the import needs
              somewhere to put the positions.
            </Alert>
          )}
          {message && (
            <Alert severity={message.severity} className="mt-4">
              {message.text}
            </Alert>
          )}
          {report && (
            <Button
              size="small"
              className="mt-2 normal-case"
              onClick={() => setReport({ ...report })}
            >
              Show the full report again
            </Button>
          )}
        </CardContent>
      </Card>

      {/* ── Confirm: what this would do ── */}
      <Dialog
        open={!!preview}
        onClose={busy ? undefined : () => setPreview(null)}
        maxWidth="lg"
        fullWidth
      >
        <DialogTitle>Import {preview?.sourceFileName}</DialogTitle>
        <DialogContent dividers>
          {preview && (
            <div className="flex flex-col gap-4">
              <Alert severity="warning">
                This adds <strong>{preview.positionCount}</strong> position(s) to a
                plan that already has <strong>{preview.existingPositionCount}</strong>
                . Nothing already in the plan will be changed or removed. There is
                no undo.
              </Alert>

              <div className="flex flex-wrap gap-2">
                <Chip label={`${preview.positionCount} to add`} />
                <Chip label={`${preview.skipped.length} skipped`} />
                <Chip
                  label={`sheet "${preview.sheetName}", headings on row ${preview.headerRow}`}
                />
              </div>

              <div>
                <h6 className="mb-1 text-subtitle2">The first rows as they were read</h6>
                <p className="mb-2 text-body2 text-muted">
                  The old macro read most of these columns by position rather than
                  by heading. Check them against the file before importing.
                </p>
                <div className="overflow-x-auto">
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell align="right">Row</TableCell>
                        <TableCell>Name</TableCell>
                        <TableCell>Employee</TableCell>
                        <TableCell>Department</TableCell>
                        <TableCell align="right">Hrs/wk</TableCell>
                        <TableCell align="right">Days/wk</TableCell>
                        <TableCell align="right">Salary</TableCell>
                        <TableCell align="right">Leave</TableCell>
                        <TableCell align="right">→ Daily hrs</TableCell>
                        <TableCell align="right">→ Monthly basic</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {preview.sampleRows.map((row) => (
                        <TableRow key={row.sheetRow}>
                          <TableCell align="right">{row.sheetRow}</TableCell>
                          <TableCell>
                            {[row.lastName, row.firstName].filter(Boolean).join(", ")}
                          </TableCell>
                          <TableCell>{row.empNumber}</TableCell>
                          <TableCell>
                            {row.departmentCode}
                            {row.departmentName ? ` ${row.departmentName}` : ""}
                          </TableCell>
                          <TableCell align="right">{formatNumber(row.weeklyHours)}</TableCell>
                          <TableCell align="right">{formatNumber(row.daysPerWeek)}</TableCell>
                          <TableCell align="right">{formatNumber(row.salary)}</TableCell>
                          <TableCell align="right">
                            {formatNumber(row.annualEntitlement)}
                          </TableCell>
                          <TableCell align="right">
                            {formatNumber(row.dailyContractHours)}
                          </TableCell>
                          <TableCell align="right">
                            {formatNumber(row.monthlyBaseSalary)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>

              <div>
                <h6 className="mb-2 text-subtitle2">Percentages the macro applied</h6>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Band</TableCell>
                      <TableCell>Goes on</TableCell>
                      <TableCell align="right">Rate</TableCell>
                      <TableCell>Account</TableCell>
                      <TableCell>Applies to</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {ORACLE_BAND_KEYS.map((key) => {
                      const band = preview.bands.find((b) => b.key === key);
                      const state = bands[key] ?? { mode: "auto" as const };
                      // Follow the dropdown, not the auto-resolved answer: the
                      // base is the whole point of this column, so it has to
                      // change when the user picks a different block.
                      const chosen =
                        state.mode === "existing" && state.blockId
                          ? preview.blockOptions.find(
                              (option) => option.blockId === state.blockId
                            )
                          : undefined;
                      const baseSummary = chosen
                        ? chosen.baseSummary
                        : state.mode === "create"
                          ? "Base Salary"
                          : (band?.baseSummary ?? "Base Salary");
                      const baseDiffers = chosen
                        ? chosen.baseSummary !== "Base Salary"
                        : state.mode === "create"
                          ? false
                          : !!band?.baseDiffers;
                      return (
                        <TableRow key={key}>
                          <TableCell>{ORACLE_BAND_LABELS[key]}</TableCell>
                          <TableCell className="min-w-[240px]">
                            <TextField
                              select
                              size="small"
                              fullWidth
                              value={bandRowValue(key)}
                              onChange={(event) => {
                                const value = event.target.value;
                                if (value === OFF_VALUE) setBand(key, { mode: "off" });
                                else if (value === CREATE_VALUE)
                                  setBand(key, { mode: "create", blockId: undefined });
                                else setBand(key, { mode: "existing", blockId: value });
                              }}
                            >
                              <MenuItem value={CREATE_VALUE}>
                                Create a new block
                              </MenuItem>
                              {preview.blockOptions.map((option) => (
                                <MenuItem key={option.blockId} value={option.blockId}>
                                  {option.label} — % of {option.baseSummary}
                                </MenuItem>
                              ))}
                              <MenuItem value={OFF_VALUE}>Don&apos;t import</MenuItem>
                            </TextField>
                          </TableCell>
                          <TableCell align="right" className="w-[120px]">
                            <TextField
                              size="small"
                              type="number"
                              value={((state.rate ?? 0) * 100).toString()}
                              disabled={state.mode === "off"}
                              onChange={(event) => {
                                const percent = Number(event.target.value);
                                setBand(key, {
                                  rate: Number.isFinite(percent) ? percent / 100 : 0,
                                });
                              }}
                              endAdornment="%"
                            />
                          </TableCell>
                          <TableCell className="w-[140px]">
                            <TextField
                              size="small"
                              value={state.accountCode ?? ""}
                              disabled={state.mode === "off"}
                              onChange={(event) =>
                                setBand(key, { accountCode: event.target.value })
                              }
                            />
                          </TableCell>
                          <TableCell className="text-muted">
                            {state.mode === "off" ? "—" : baseSummary}
                            {state.mode !== "off" && baseDiffers ? " ⚠" : ""}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              <SkippedTable rows={preview.skipped} />

              <div>
                <h6 className="mb-1 text-subtitle2">What filled the gaps</h6>
                <ul className="m-0 list-disc pl-5">
                  {preview.sourcedFields.map((field) => (
                    <li key={field.label} className="mb-0.5 text-body2 text-muted">
                      <strong>{field.label}</strong> — {field.summary}
                    </li>
                  ))}
                </ul>
              </div>

              {preview.unknownDepartments.length > 0 && (
                <p className="text-body2 text-muted">
                  Not in the mapping tables:{" "}
                  {preview.unknownDepartments.join(", ")}.
                </p>
              )}

              <WarningList warnings={preview.warnings} />
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPreview(null)} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleConfirm}
            disabled={busy || !preview || preview.positionCount === 0}
          >
            {busy
              ? "Importing…"
              : `Import ${preview?.positionCount ?? 0} position(s)`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Report: what it actually did ── */}
      <Dialog open={!!report} onClose={() => setReport(null)} maxWidth="lg" fullWidth>
        <DialogTitle>Imported {report?.sourceFileName}</DialogTitle>
        <DialogContent dividers>
          {report && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                <Chip color="success" label={`${report.positionsCreated} positions`} />
                <Chip label={`${report.skipped.length} skipped`} />
                {report.blocksCreated.length > 0 && (
                  <Chip
                    color="success"
                    label={`${report.blocksCreated.length} block(s) created`}
                  />
                )}
                {report.blocksReused.length > 0 && (
                  <Chip label={`${report.blocksReused.length} block(s) reused`} />
                )}
              </div>

              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Band</TableCell>
                    <TableCell>Block</TableCell>
                    <TableCell align="right">Rate</TableCell>
                    <TableCell>Account</TableCell>
                    <TableCell align="right">Rows</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {report.bands.map((band) => (
                    <TableRow key={band.key}>
                      <TableCell>{ORACLE_BAND_LABELS[band.key]}</TableCell>
                      <TableCell>
                        {band.disposition === "off" ? "not imported" : band.label}
                      </TableCell>
                      <TableCell align="right">
                        {(band.rate * 100).toFixed(3)}%
                      </TableCell>
                      <TableCell>{band.accountCode || "—"}</TableCell>
                      <TableCell align="right">{band.rowCount}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <SkippedTable rows={report.skipped} />
              <WarningList warnings={report.warnings} />
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            startIcon={<Copy />}
            className="normal-case"
            onClick={() => report && navigator.clipboard.writeText(reportText(report))}
          >
            Copy report
          </Button>
          <Button variant="contained" onClick={() => setReport(null)}>
            Done
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
