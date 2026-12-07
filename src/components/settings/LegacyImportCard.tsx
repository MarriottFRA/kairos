/**
 * LegacyImportCard — the Settings entry point for the one-shot migration off
 * the Excel "Payroll Budget Tool".
 *
 * Three steps, deliberately: pick a file (which only reads it), review exactly
 * what would be created, then commit. An import stands a whole hotel up — ~160
 * positions, a dozen blocks, the manual-input sheet — and there is no undo, so
 * the middle step is the point of the feature rather than ceremony.
 *
 * Self-contained: this is the only place in the app that touches legacyImport,
 * so the whole feature can be removed by deleting its folders and this card.
 */

import { useState } from "react";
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
  BLOCKS_OMISSION_LABEL,
  DEFAULT_LEGACY_IMPORT_OPTIONS,
  LegacyBlockPreview,
  LegacyBlocksOmission,
  LegacyImportOptions,
  LegacyImportPreview,
  LegacyImportReport,
  LegacyVersionChoice,
  SUPPORTED_LEGACY_VERSIONS,
} from "../../shared/legacyImport/ipc";
import {
  commitLegacyImport,
  previewLegacyImport,
} from "../../services/legacyImportService";

export interface LegacyImportCardProps {
  /** The selected hotel; the import can only ever land here. */
  ou: string;
  /** The plan the positions go into. Must have no positions yet. */
  scenarioId: string;
}

/**
 * The block table, shared by the confirm dialog and the report.
 *
 * Doubles as the build-it-yourself recipe when `omitted` is set: the same
 * columns say what to create as what would have been created, which is the
 * whole reason the importer still reads the bands with the toggle off.
 */
function BlockTable({
  blocks,
  omitted,
}: {
  blocks: LegacyBlockPreview[];
  omitted?: LegacyBlocksOmission | null;
}) {
  if (blocks.length === 0) return null;
  return (
    <>
      {omitted && (
        <Alert severity="warning" className="mb-2">
          {BLOCKS_OMISSION_LABEL[omitted]}
        </Alert>
      )}
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Block</TableCell>
            <TableCell>How it calculates</TableCell>
            <TableCell>Account</TableCell>
            <TableCell align="right">Rows</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {blocks.map((block) => (
            <TableRow key={block.label}>
              <TableCell>{block.label}</TableCell>
              <TableCell className="text-muted">
                {block.baseSummary
                  ? `% of ${block.baseSummary}`
                  : block.spreadSummary ?? "—"}
              </TableCell>
              <TableCell className="text-muted">
                {block.accountSummary}
              </TableCell>
              <TableCell align="right">{block.usedRows}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

/** How the column map was chosen, in the user's terms. */
function versionLine(preview: LegacyImportPreview): string {
  if (preview.versionSource === "unknown") {
    return preview.fileVersion
      ? `This file says it is version ${preview.fileVersion}, which this tool ` +
          `has no column map for.`
      : `This file does not say which version of the tool it is.`;
  }
  const how =
    preview.versionSource === "forced"
      ? "you selected it"
      : preview.versionSource === "headers"
        ? "read from the sheet's own column headings"
        : "read from the file's version cell";
  return `Reading this file as version ${preview.resolvedVersion} (${how}).`;
}

function WarningList({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return null;
  return (
    <Alert severity="info" className="mt-4">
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

/** The report as plain text, for the Copy button. */
function reportText(report: LegacyImportReport): string {
  const lines = [
    `Imported from ${report.sourceFileName}`,
    `Read as Excel tool version: ${report.resolvedVersion ?? "not recognised"}`,
    `Positions: ${report.positionsCreated}`,
    `Manual input rows: ${report.manualInputRowsCreated}`,
    `Allocations: ${report.allocationsCreated.join(", ") || "none"}`,
    `Calendar months updated: ${report.calendarMonthsUpdated}`,
    `Full-time weekly hours: ${report.weeklyHoursUpdated ?? "unchanged"}`,
    "",
    report.blocksOmitted
      ? "Blocks found but NOT imported — build these by hand:"
      : "Blocks:",
    ...report.blocksDetected.map(
      (block) =>
        `  - ${block.label} (${block.blockType}) — ${
          block.baseSummary ? `% of ${block.baseSummary}` : block.spreadSummary ?? ""
        }; account ${block.accountSummary}; ${block.usedRows} rows`
    ),
    "",
    "Worth knowing:",
    ...report.warnings.map((warning) => `  - ${warning}`),
  ];
  return lines.join("\n");
}

export default function LegacyImportCard({ ou, scenarioId }: LegacyImportCardProps) {
  const [options, setOptions] = useState<LegacyImportOptions>(
    DEFAULT_LEGACY_IMPORT_OPTIONS
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    severity: "info" | "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const [preview, setPreview] = useState<LegacyImportPreview | null>(null);
  const [report, setReport] = useState<LegacyImportReport | null>(null);

  const disabled = !ou || !scenarioId || busy;

  const setOption = (key: keyof LegacyImportOptions, value: boolean) =>
    setOptions((current) => ({ ...current, [key]: value }));

  const handlePick = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await previewLegacyImport(ou, scenarioId, options);
      switch (result.outcome) {
        case "cancelled":
          break;
        case "not_legacy_file":
          setMessage({ severity: "error", text: result.reason });
          break;
        case "scenario_not_empty":
          setMessage({
            severity: "warning",
            text:
              `This plan already has ${result.positionCount} position(s). The ` +
              `import only runs into an empty plan — create a new one and select ` +
              `it first.`,
          });
          break;
        case "ready":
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
      const result = await commitLegacyImport(
        ou,
        scenarioId,
        preview.filePath,
        options
      );
      setPreview(null);
      if (result.outcome === "ok") {
        setReport(result.report);
        setMessage({
          severity: "success",
          text: result.report.blocksOmitted
            ? `Imported ${result.report.positionsCreated} positions. ` +
              `${result.report.blocksDetected.length} benefit block(s) were ` +
              `found but not imported — see the report.`
            : `Imported ${result.report.positionsCreated} positions and ${result.report.blocksCreated.length} blocks.`,
        });
      } else if (result.outcome === "scenario_not_empty") {
        setMessage({
          severity: "warning",
          text: `This plan now has ${result.positionCount} position(s) — nothing was imported.`,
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

  return (
    <>
      <Card
        variant="outlined"
        className="rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
      >
        <CardContent>
          <div className="mb-4 flex items-center justify-between">
            <h6 className="text-h6 font-semibold">Import from the Excel tool</h6>
            <Button
              variant="outlined"
              size="small"
              startIcon={
                busy ? <CircularProgress size={16} /> : <FileUp />
              }
              onClick={handlePick}
              disabled={disabled}
              className="rounded px-4 normal-case"
            >
              {busy ? "Reading…" : "Choose file…"}
            </Button>
          </div>
          <Divider className="mb-4" />

          <p className="mb-4 text-body2 text-muted">
            Bring an existing Payroll Budget Tool workbook (.xlsm) across in one
            go: every associate, the manual-input sheet, allocations, public
            holidays and the full-time week. Nothing is written until you have
            seen exactly what it would create. It only runs into a plan that has
            no positions yet.
          </p>

          <div className="flex flex-col">
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={options.calendarAndHours}
                  onChange={(event) =>
                    setOption("calendarAndHours", event.target.checked)
                  }
                />
              }
              label="Public holidays and full-time weekly hours"
            />
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={options.manualInput}
                  onChange={(event) =>
                    setOption("manualInput", event.target.checked)
                  }
                />
              }
              label="Buyout & Manual Input sheet"
            />
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={options.allocations}
                  onChange={(event) =>
                    setOption("allocations", event.target.checked)
                  }
                />
              }
              label="Allocations sheet"
            />
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={options.blocks}
                  onChange={(event) => setOption("blocks", event.target.checked)}
                />
              }
              label="Benefit blocks (pension, allowances, incentives…)"
            />
          </div>

          {options.blocks ? (
            <Alert severity="warning" className="mt-2">
              The import reads each band's columns, but it cannot know what your
              hotel has <em>used</em> them for — one hotel's "Custom Allowance 2"
              is another's shift differential, and a band's total formula may
              have been edited. Blocks created this way need checking against
              your workbook. Building them yourself is usually more accurate, and
              the preview lists every band it found either way, so you can create
              them on the Positions page and paste each column in from Excel.
            </Alert>
          ) : (
            <p className="mt-2 text-body2 text-muted">
              Blocks are left off by default. The preview still lists every
              benefit band in the file — with the base and account each one uses
              — so you can build them yourself and paste the values in.
            </p>
          )}

          <TextField
            select
            size="small"
            fullWidth
            className="mt-4"
            label="Excel tool version"
            value={options.version}
            onChange={(event) =>
              setOptions((current) => ({
                ...current,
                version: event.target.value as LegacyVersionChoice,
              }))
            }
            helperText={
              options.version === "auto"
                ? "Read from the file. 3.6.1 has no Overtime band, which moves every column after it — getting this wrong imports the wrong values."
                : `Forced to ${options.version}. Only override this if the file's own headings are wrong.`
            }
          >
            <MenuItem value="auto">Detect automatically (recommended)</MenuItem>
            {SUPPORTED_LEGACY_VERSIONS.map((version) => (
              <MenuItem key={version} value={version}>
                {version}
                {version === "3.6.1" ? " — no Overtime band" : " — with Overtime"}
              </MenuItem>
            ))}
          </TextField>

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

      {/* ── Confirm: what this would create ── */}
      <Dialog
        open={!!preview}
        onClose={busy ? undefined : () => setPreview(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>Import {preview?.sourceFileName}</DialogTitle>
        <DialogContent dividers>
          {preview && (
            // `[&>*]:m-0`: the stack owns the spacing between its children.
            <div className="flex flex-col gap-4 [&>*]:m-0">
              <Alert severity="warning">
                This workbook was last used for{" "}
                <strong>{preview.fileHotelName ?? "an unnamed hotel"}</strong>
                {preview.fileOu ? ` (${preview.fileOu})` : ""}
                {preview.fileYear ? `, budget year ${preview.fileYear}` : ""}.
                Everything below will be created against the hotel and plan you
                currently have selected. There is no undo.
              </Alert>

              <Alert
                severity={
                  preview.versionSource === "unknown" ? "warning" : "info"
                }
              >
                {versionLine(preview)}
              </Alert>

              <div className="flex flex-wrap gap-2">
                <Chip label={`${preview.positionCount} positions`} />
                <Chip
                  label={
                    preview.blocksOmitted
                      ? `${preview.blocks.length} blocks found, none imported`
                      : `${preview.blocks.length} blocks`
                  }
                  color={preview.blocksOmitted ? "default" : "primary"}
                  variant={preview.blocksOmitted ? "outlined" : "filled"}
                />
                <Chip label={`${preview.manualInputRowCount} manual rows`} />
                <Chip
                  label={`${preview.allocationNames.length} allocations`}
                />
                {preview.fullTimeWeeklyHours != null && (
                  <Chip label={`${preview.fullTimeWeeklyHours}h week`} />
                )}
              </div>

              {preview.blocks.length > 0 ? (
                <div>
                  <h6 className="mb-2 text-subtitle2">
                    {preview.blocksOmitted
                      ? "Benefit blocks found in this file"
                      : "Blocks it would create"}
                  </h6>
                  <BlockTable
                    blocks={preview.blocks}
                    omitted={preview.blocksOmitted}
                  />
                </div>
              ) : (
                preview.blocksOmitted === "layout_unknown" && (
                  <Alert severity="warning">
                    {BLOCKS_OMISSION_LABEL.layout_unknown}
                  </Alert>
                )
              )}

              {preview.skippedBlocks.length > 0 && (
                <p className="text-body2 text-muted">
                  Empty in this file, so not created:{" "}
                  {preview.skippedBlocks.join(", ")}.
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
          <Button variant="contained" onClick={handleConfirm} disabled={busy}>
            {busy ? "Importing…" : "Import"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Report: what it actually did ── */}
      <Dialog
        open={!!report}
        onClose={() => setReport(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>Imported {report?.sourceFileName}</DialogTitle>
        <DialogContent dividers>
          {report && (
            // `[&>*]:m-0`: the stack owns the spacing between its children.
            <div className="flex flex-col gap-4 [&>*]:m-0">
              <div className="flex flex-wrap gap-2">
                <Chip
                  color="success"
                  label={`${report.positionsCreated} positions`}
                />
                <Chip
                  color={report.blocksOmitted ? "default" : "success"}
                  variant={report.blocksOmitted ? "outlined" : "filled"}
                  label={
                    report.blocksOmitted
                      ? `${report.blocksDetected.length} blocks not imported`
                      : `${report.blocksCreated.length} blocks`
                  }
                />
                <Chip
                  color="success"
                  label={`${report.manualInputRowsCreated} manual rows`}
                />
                {report.allocationsCreated.length > 0 && (
                  <Chip
                    color="success"
                    label={`${report.allocationsCreated.length} allocations`}
                  />
                )}
              </div>
              <BlockTable
                blocks={report.blocksDetected}
                omitted={report.blocksOmitted}
              />
              <WarningList warnings={report.warnings} />
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            startIcon={<Copy />}
            className="normal-case"
            onClick={() =>
              report && navigator.clipboard.writeText(reportText(report))
            }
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
