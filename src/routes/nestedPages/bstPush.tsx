/**
 * BST Push — send the Results page's numbers into the hotel's Excel BST.
 * -----------------------------------------------------------
 * The mirror of BST Pull, and deliberately never automatic: the user may have a
 * different year or revision of the file open, so a push is always an explicit
 * act against a file they choose.
 *
 * The choose state offers back the BST this hotel was last pushed into, so the
 * routine monthly push is one click rather than a walk through the file dialog.
 * That is a shortcut to the DIALOG only: an offered file is read, guarded and
 * previewed exactly like one picked by hand, and only a file whose own OU and
 * budget year match the current selection is ever offered.
 *
 * The screen is one linear task in three states — choose, review, done — rather
 * than a dashboard, because that is the shape of the job. Everything on the
 * review state exists to answer one of four questions:
 *   "Is this the right file?"   → the identity card, matched against the app's
 *                                 own scope, with the guards as hard stops.
 *   "Which months change?"      → the month strip, where each column is chosen
 *                                 independently — protect the actualized head
 *                                 of the year, rework the tail.
 *   "What gets wiped?"          → the clear rules card, counted against THIS
 *                                 workbook, including what the rules miss.
 *   "What won't land?"          → the tiles, which are also the grid's filter.
 *
 * Month values are shown exactly as they will sit in the BST cell (currency
 * already divided by 1000), so nobody has to do that conversion in their head
 * to sanity-check a push.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CircleCheck,
  Copy,
  FileText,
  FileUp,
  FolderOpen,
  History,
} from "lucide-react";
import {
  Alert,
  AlertTitle,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  LinearProgress,
  Paper,
  Tooltip,
  cn,
  iconSize,
  toast,
} from "@/components/ui";

import ClearRulesCard, {
  ClearRulesPatch,
} from "../../components/bstPush/ClearRulesCard";
import MonthPlanBar, {
  MONTH_ACTION_META,
  describeMonthPlan,
} from "../../components/bstPush/MonthPlanBar";
import PushPlanGrid from "../../components/bstPush/PushPlanGrid";
import PushSettingsCard, {
  GUARD_MODE_META,
} from "../../components/bstPush/PushSettingsCard";
import {
  BstPushCommitResult,
  BstPushConfig,
  BstPushOptions,
  BstPushPlan,
  BstPushPreviewResult,
  BstPushRefusal,
  BstPushReport,
  DEFAULT_BST_PUSH_CONFIG,
  DEFAULT_BST_PUSH_OPTIONS,
  RecentBstFile,
  findRecentFile,
  isEmptyMonthPlan,
  parentPath,
} from "../../shared/bstPush/ipc";
import {
  commitBstPush,
  loadBstPushConfig,
  previewBstPush,
  revealBstFile,
  saveBstPushConfig,
} from "../../services/bstPushService";
import { getBudgetImportSummary } from "../../services/budgetImportService";
import { loadOutputs } from "../../services/outputsService";
import { listScenarios } from "../../services/scenarioService";
import { MONTH_LONG } from "../../shared/calendar";
import { OutputsResponse, ScenarioDto } from "../../shared/positions/ipc";
import { resolvePlanningScenario } from "../../shared/positions/scenarioResolve";
import {
  useBudgetYear,
  usePlanningScenarioId,
  useSelectedHotel,
} from "../../store/settings";
import { pushEligibility, logBstPush } from "../../services/kairosSyncService";
import { syncFailed } from "../../shared/kairosSync/ipc";
import { BstPushEligibility } from "../../shared/kairosSync/protocol";
import PushAdvisoryAlert from "../../components/sync/PushAdvisoryAlert";

type Stage = "idle" | "review" | "done";
type RowFilter = "all" | "problems" | "allocation" | "protected";

const count = (n: number) => n.toLocaleString();

// ── Small presentational pieces ─────────────────────────────────────

/** A stat tile's accent per tone: the number, the active state, the hover. */
const TILE_TONE = {
  bad: {
    value: "text-error",
    active: "border-error bg-error/8",
    hover: "hover:border-error hover:bg-error/6",
  },
  good: {
    value: "text-success",
    active: "border-success bg-success/8",
    hover: "hover:border-success hover:bg-success/6",
  },
  default: {
    value: "text-fg",
    active: "border-muted bg-fg-alpha-8",
    hover: "hover:border-muted hover:bg-fg-alpha-6",
  },
} as const;

/** One number from the plan, big enough to read at a glance and clickable
 *  when it corresponds to a row filter — the summary IS the filter. */
function StatTile({
  value,
  label,
  tone = "default",
  active = false,
  onClick,
  hint,
}: {
  value: string;
  label: string;
  tone?: "default" | "good" | "bad";
  active?: boolean;
  onClick?: () => void;
  hint?: string;
}) {
  const accent = TILE_TONE[tone];
  const tile = (
    <Paper
      variant="outlined"
      onClick={onClick}
      className={cn(
        "min-w-[132px] rounded-lg px-4 py-2.5 transition-[border-color,background-color] duration-300",
        onClick ? "cursor-pointer" : "cursor-default",
        active ? accent.active : "bg-transparent",
        onClick && accent.hover
      )}
    >
      <h5 className={cn("font-mono text-h5 font-bold leading-[1.1]", accent.value)}>
        {value}
      </h5>
      <span className="text-caption text-muted">
        {label}
      </span>
    </Paper>
  );
  return hint ? <Tooltip title={hint}>{tile}</Tooltip> : tile;
}

/** A `label · value` pair from the target file, with a tick when it matches
 *  what Kairos has selected. The tick is the "right file?" answer. */
function Fact({
  label,
  value,
  matched,
}: {
  label: string;
  value: string;
  matched?: boolean;
}) {
  return (
    <div className="min-w-0">
      <span className="block text-caption leading-[1.4] text-muted">
        {label}
      </span>
      <div className="flex items-center gap-1">
        <p className="truncate text-body2 font-semibold">
          {value}
        </p>
        {matched && (
          <CircleCheck size={15} className="shrink-0 text-success" />
        )}
      </div>
    </div>
  );
}

// ── Copy for every way a push can be refused ─────────────────────────

function refusalCopy(
  refusal: BstPushRefusal
): { title: string; body: string } | null {
  switch (refusal.outcome) {
    case "cancelled":
      return null;
    case "ou_mismatch":
      return {
        title: "That BST belongs to a different hotel",
        body:
          `"${refusal.sourceFileName}" declares ${refusal.fileOu}, but Kairos ` +
          `has ${refusal.selectedOu} selected. Switch hotel in the top bar, or ` +
          `pick that hotel's BST. Nothing was changed.`,
      };
    case "year_mismatch":
      return {
        title:
          refusal.fileYear == null
            ? "That BST does not state its budget year"
            : `That BST is a ${refusal.fileYear} budget`,
        body:
          refusal.fileYear == null
            ? `"${refusal.sourceFileName}" has no budget year in Setup Fields, so ` +
              `Kairos cannot confirm it matches your ${refusal.selectedYear} plan. ` +
              `Nothing was changed.`
            : `You are pushing the ${refusal.selectedYear} plan. Change the budget ` +
              `year in the top bar, or pick the ${refusal.selectedYear} BST. ` +
              `Nothing was changed.`,
      };
    case "file_locked":
      return {
        title: "That file is open in Excel",
        body:
          `Close "${refusal.sourceFileName}" and try again. Excel writes the ` +
          `whole workbook when it saves, so it would discard the push.`,
      };
    case "file_missing":
      return {
        title: "That BST is no longer where it was",
        body:
          `Kairos could not find "${refusal.sourceFileName}" at ${refusal.filePath}. ` +
          `It may have been moved or renamed, or its drive may not be connected. ` +
          `Choose the file again and Kairos will remember the new location.`,
      };
    case "not_bst_file":
      return { title: "That is not a BST", body: refusal.reason };
    case "unsupported_layout":
      return {
        title: "Kairos will not write to that workbook",
        body: `${refusal.reason} Nothing was changed.`,
      };
    case "no_outputs":
      return {
        title: "There is nothing to push",
        body:
          "This scenario has no results. Add positions and recalculate on the " +
          "Results page first.",
      };
    case "no_months":
      return {
        title: "Every month is set to leave alone",
        body:
          "Nothing was changed. Choose at least one month to replace, add to " +
          "or clear before pushing.",
      };
    default:
      return { title: "The push could not start", body: "" };
  }
}

/** One sentence describing precisely what the button will do. */
function consequence(plan: BstPushPlan): string {
  const parts = [`${describeMonthPlan(plan.options.months)}.`];

  if (plan.cellCount > 0) {
    parts.push(
      `Writes ${count(plan.cellCount)} cell${plan.cellCount === 1 ? "" : "s"}` +
        ` across ${count(plan.writeCount)} row${plan.writeCount === 1 ? "" : "s"}` +
        ` on ${count(plan.departmentCount)} sheet${plan.departmentCount === 1 ? "" : "s"}.`
    );
  }
  if (plan.zeroCellCount > 0) {
    parts.push(
      `Zeroes ${count(plan.zeroCellCount)} cell${plan.zeroCellCount === 1 ? "" : "s"}` +
        ` under the clear rules and push settings.`
    );
  }
  if (plan.guardedCellCount > 0) {
    parts.push(
      `Leaves ${count(plan.guardedCellCount)} cell${plan.guardedCellCount === 1 ? "" : "s"}` +
        ` untouched (allocation rows / locked cells).`
    );
  }
  if (plan.skippedCount > 0) {
    parts.push(
      `Writes no values to ${count(plan.skippedCount)} unused combo ` +
        `row${plan.skippedCount === 1 ? "" : "s"}.`
    );
  }
  parts.push(
    plan.options.backup
      ? "A backup is saved beside the file first."
      : "No backup will be made."
  );
  return parts.join(" ");
}

/** Plain-text report for the clipboard. */
function reportText(report: BstPushReport): string {
  const lines: string[] = [
    `BST Push — ${report.file.sourceFileName}`,
    `Hotel: ${report.file.hotelName ?? "—"} (${report.file.ou})`,
    `Budget year: ${report.file.year ?? "—"}`,
    `Months: ${describeMonthPlan(report.options.months)}`,
    `Clear rules: ${report.clearScope.prefixes.join(", ") || "none"}`,
    `Kept from clearing: ${report.clearScope.excludes.join(", ") || "none"}`,
    `Allocation rows: ${GUARD_MODE_META[report.options.allocationRows].label}`,
    `Protected cells: ${GUARD_MODE_META[report.options.protectedCells].label}`,
    `Rows written: ${report.writeCount}`,
    `Cells written: ${report.cellCount}`,
    `Cells cleared: ${report.zeroCellCount}`,
    `Cells left alone by the guards: ${report.guardedCellCount}`,
    `Unused combos not written: ${report.skippedCount}`,
    `Sheets touched: ${report.sheetsTouched}`,
    `Rows not written: ${report.problemCount}`,
    `Backup: ${report.backupPath ?? "none"}`,
    "",
    "Per month:",
    ...report.monthPlan.map(
      (entry) =>
        `  ${MONTH_LONG[entry.month - 1].padEnd(10)} ` +
        `${MONTH_ACTION_META[entry.action].label.padEnd(13)} ` +
        `${entry.writeCells} written, ${entry.clearCells} cleared`
    ),
  ];
  const problems = report.rows.filter(
    (row) => row.status === "no_row" || row.status === "no_sheet"
  );
  if (problems.length > 0) {
    lines.push("", "Not written:");
    for (const row of problems) {
      lines.push(
        `  ${row.combo}  ${row.accountName || row.departmentName || ""} — ` +
          `${row.status === "no_sheet" ? "no department sheet" : "no account row"}`
      );
    }
  }
  if (report.warnings.length > 0) {
    lines.push("", "Worth knowing:");
    for (const warning of report.warnings) lines.push(`  • ${warning}`);
  }
  return lines.join("\n");
}

// ── The page ────────────────────────────────────────────────────────

export default function BstPush() {
  const ou = useSelectedHotel();
  const budgetYear = useBudgetYear();
  const planningScenarioId = usePlanningScenarioId();

  const [scenario, setScenario] = useState<ScenarioDto | null>(null);
  const [outputs, setOutputs] = useState<OutputsResponse | null>(null);

  const [stage, setStage] = useState<Stage>("idle");
  const [options, setOptions] = useState<BstPushOptions>(DEFAULT_BST_PUSH_OPTIONS);
  const [plan, setPlan] = useState<BstPushPlan | null>(null);
  const [report, setReport] = useState<BstPushReport | null>(null);
  const [refusal, setRefusal] = useState<BstPushRefusal | null>(null);

  const [busy, setBusy] = useState<null | "preview" | "refresh" | "commit">(null);
  const [filter, setFilter] = useState<RowFilter>("all");
  // The "Worth knowing" list is tall; once read it may be put away for the rest
  // of this review. A new file brings it back — its warnings are new facts.
  const [warningsDismissed, setWarningsDismissed] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The saved clear rules + last-used month plan. Main owns it; this is a
  // display copy, and `rulesRevision` is what makes a rule edit re-preview.
  const [pushConfig, setPushConfig] = useState<BstPushConfig>(
    DEFAULT_BST_PUSH_CONFIG
  );
  const [savingRules, setSavingRules] = useState(false);
  const [rulesRevision, setRulesRevision] = useState(0);

  /**
   * What the server would have to say about this push — advisory only.
   *
   * It does NOT decide whether the push may happen; the push is a local write
   * into a file the user picks, so nothing on the server can make it wrong. The
   * reasons are worth showing because each one means the local copy might not be
   * the whole picture, which is a reason to sync first. Asked once per scenario,
   * and dismissible, because a nudge that cannot be silenced is not a nudge.
   */
  const [eligibility, setEligibility] = useState<BstPushEligibility | null>(null);
  const [advisoryDismissed, setAdvisoryDismissed] = useState(false);

  useEffect(() => {
    if (!ou || !planningScenarioId) {
      setEligibility(null);
      return;
    }
    let cancelled = false;
    setAdvisoryDismissed(false);
    void pushEligibility(ou, planningScenarioId).then((result) => {
      if (cancelled) return;
      setEligibility(syncFailed(result) ? null : result.data);
    });
    return () => {
      cancelled = true;
    };
  }, [ou, planningScenarioId]);

  /**
   * Whether this machine holds a BST Pull, which the server cannot answer: its
   * `NO_BST_IMPORT` means "nothing published", and publishing is optional. The
   * summary rather than `getCurrent` — the rows would be a few thousand wide
   * rows fetched to answer a yes/no. `null` means not asked yet.
   */
  const [hasLocalImport, setHasLocalImport] = useState<boolean | null>(null);

  useEffect(() => {
    if (!ou) {
      setHasLocalImport(null);
      return;
    }
    let cancelled = false;
    getBudgetImportSummary(ou)
      .then((summary) => {
        if (!cancelled) setHasLocalImport(summary !== null);
      })
      .catch(() => {
        // A failed lookup must not invent a missing workbook — treat it as
        // present and stay quiet.
        if (!cancelled) setHasLocalImport(true);
      });
    return () => {
      cancelled = true;
    };
  }, [ou]);

  // ── Resolve the planning scenario (same ladder as Results) ──
  useEffect(() => {
    if (!ou) {
      setScenario(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const scenarios = await listScenarios(ou, budgetYear);
        if (!cancelled) {
          setScenario(resolvePlanningScenario(scenarios, budgetYear, planningScenarioId));
        }
      } catch (err) {
        console.error("Failed to resolve scenario for BST push:", err);
        if (!cancelled) setScenario(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ou, budgetYear, planningScenarioId]);

  // ── What is available to push (the run stamp shown before choosing a file) ──
  useEffect(() => {
    if (!ou || !scenario) {
      setOutputs(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const response = await loadOutputs(ou, scenario.id);
        if (!cancelled) setOutputs(response);
      } catch (err) {
        console.error("Failed to load outputs for BST push:", err);
        if (!cancelled) setOutputs(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ou, scenario]);

  // ── The saved rules and month plan ──
  // Restored rather than reset, because the same hotel repeats a very similar
  // selection every month and rebuilding it each visit would be the single most
  // annoying thing about this page.
  useEffect(() => {
    if (!ou) return;
    let cancelled = false;
    (async () => {
      try {
        const saved = await loadBstPushConfig(ou);
        if (cancelled) return;
        setPushConfig(saved);
        setOptions({
          months: saved.months,
          allocationRows: saved.allocationRows,
          protectedCells: saved.protectedCells,
          backup: saved.backup,
          skipUnusedCombos: saved.skipUnusedCombos,
        });
      } catch (err) {
        console.error("Failed to read the saved BST push config:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ou]);

  // Leaving the scope invalidates any in-flight review.
  useEffect(() => {
    setStage("idle");
    setPlan(null);
    setReport(null);
    setRefusal(null);
  }, [ou, budgetYear, planningScenarioId]);

  const scopeReady = Boolean(ou && scenario);

  const applyPreview = useCallback((result: BstPushPreviewResult) => {
    if (result.outcome === "ready") {
      setPlan(result.plan);
      setOptions(result.plan.options);
      setRefusal(null);
      setWarningsDismissed(false);
      setStage("review");
      return;
    }
    if (result.outcome !== "cancelled") setRefusal(result);
  }, []);

  /**
   * Open a BST and preview a push against it.
   *
   * With no path, main shows the file dialog; with one, it opens that file
   * directly — which is all "use the file I used last time" is. The two are the
   * same call because they must stay the same act: an offered file goes through
   * exactly the same read, the same OU and year guards and the same preview as
   * one picked by hand, so remembering a path can never loosen anything.
   */
  const handleOpenFile = useCallback(
    async (filePath?: string) => {
      if (!ou || !scenario) return;
      setBusy("preview");
      setError(null);
      setRefusal(null);
      try {
        applyPreview(
          await previewBstPush(
            { ou, year: budgetYear, scenarioId: scenario.id },
            options,
            filePath
          )
        );
        // Main records (or drops) the remembered path as part of opening the
        // file, so the offer on the idle screen is refreshed from the same
        // round-trip rather than left describing the previous visit.
        void loadBstPushConfig(ou)
          .then(setPushConfig)
          .catch((err) =>
            console.error("Failed to refresh the BST push config:", err)
          );
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusy(null);
      }
    },
    [ou, scenario, budgetYear, options, applyPreview]
  );

  const handleChooseFile = useCallback(() => {
    void handleOpenFile();
  }, [handleOpenFile]);

  /** Change an option and remember it for next time. */
  const updateOptions = useCallback(
    (next: BstPushOptions) => {
      setOptions(next);
      if (!ou) return;
      void saveBstPushConfig(ou, {
        months: next.months,
        allocationRows: next.allocationRows,
        protectedCells: next.protectedCells,
        backup: next.backup,
        skipUnusedCombos: next.skipUnusedCombos,
      })
        .then(setPushConfig)
        .catch((err) =>
          console.error("Failed to save the BST push config:", err)
        );
    },
    [ou]
  );

  /**
   * Save a changed rule set — the rules, the exceptions, or both. The plan's
   * cell counts depend on it, so bumping `rulesRevision` deliberately falls
   * into the same debounced re-preview an option change uses — the numbers on
   * screen are never left describing rules that are no longer in force.
   */
  const handleSaveRules = useCallback(
    async (patch: ClearRulesPatch) => {
      if (!ou) return;
      setSavingRules(true);
      try {
        setPushConfig(await saveBstPushConfig(ou, patch));
        setRulesRevision((revision) => revision + 1);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setSavingRules(false);
      }
    },
    [ou]
  );

  // ── Re-preview when something that changes the plan changes ──
  // The numbers on this screen must be true, and only main can recompute them
  // against the real file. Held in a ref so the effect below can depend on the
  // month plan and the rule set alone — `backup` is deliberately absent,
  // because it changes nothing about what gets written.
  //
  // The month strip stays live while this runs — a recalculation against a
  // 90 MB workbook is not quick, and locking the tiles for its duration would
  // make setting nine months a nine-round-trip chore. That means several
  // previews can be in flight at once, so each carries a sequence number and
  // only the newest is allowed to land; a slow earlier one is dropped rather
  // than left to overwrite the plan the user is actually looking at.
  const planFilePath = plan?.file.filePath ?? null;
  const refreshSeq = useRef(0);
  const refreshRef = useRef<() => void>(() => undefined);
  refreshRef.current = () => {
    if (!planFilePath || !ou || !scenario) return;
    const seq = ++refreshSeq.current;
    setBusy("refresh");
    void (async () => {
      try {
        const result = await previewBstPush(
          { ou, year: budgetYear, scenarioId: scenario.id },
          options,
          planFilePath
        );
        if (seq !== refreshSeq.current) return;
        if (result.outcome === "ready") setPlan(result.plan);
        else applyPreview(result);
      } catch (err) {
        if (seq === refreshSeq.current) setError((err as Error).message);
      } finally {
        if (seq === refreshSeq.current) setBusy(null);
      }
    })();
  };

  // A newly chosen file already arrives with its options applied, so the first
  // run after one lands must not re-fetch.
  const settledOptions = useRef<string | null>(null);
  // `skipUnusedCombos` and the guard modes are here and `backup` is not: the
  // former change what the plan writes, the latter changes nothing about it.
  const optionKey =
    `${planFilePath}|${options.months.join(",")}` +
    `|u${options.skipUnusedCombos ? 1 : 0}|r${rulesRevision}` +
    `|a${options.allocationRows}|p${options.protectedCells}`;
  useEffect(() => {
    if (!planFilePath) {
      settledOptions.current = null;
      return;
    }
    if (settledOptions.current === null) {
      settledOptions.current = optionKey;
      return;
    }
    if (settledOptions.current === optionKey) return;
    settledOptions.current = optionKey;
    const timer = setTimeout(() => refreshRef.current(), 350);
    return () => clearTimeout(timer);
  }, [optionKey, planFilePath]);

  const handleCommit = useCallback(async () => {
    if (!ou || !scenario || !plan) return;
    setConfirmOpen(false);
    setBusy("commit");
    setError(null);
    try {
      const result: BstPushCommitResult = await commitBstPush(
        { ou, year: budgetYear, scenarioId: scenario.id },
        plan.file.filePath,
        options
      );
      if (result.outcome === "ok") {
        setReport(result.report);
        setStage("done");
        setFilter("all");
        // The only record that Kairos changed the hotel's real workbook. It is
        // what answers "why does the workbook disagree with the plan?" months
        // later, so it is sent whenever the plan is published — and its failure
        // is swallowed, because a logging outage must not make a successful push
        // look like a failed one.
        void logBstPush(ou, scenario.id, {
          targetFile: result.report.file.sourceFileName,
          rowsWritten: result.report.writeCount,
          backupTaken: result.report.backupPath !== null,
          monthPlan: { months: options.months },
        });
      } else if (result.outcome !== "cancelled") {
        setRefusal(result);
        setStage("idle");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }, [ou, scenario, budgetYear, plan, options]);

  const startOver = useCallback(() => {
    setStage("idle");
    setPlan(null);
    setReport(null);
    setRefusal(null);
    setFilter("all");
    setWarningsDismissed(false);
  }, []);

  const shownRows = useMemo(() => {
    const rows = stage === "done" ? (report?.rows ?? []) : (plan?.rows ?? []);
    if (filter === "problems") {
      return rows.filter(
        (row) => row.status === "no_row" || row.status === "no_sheet"
      );
    }
    if (filter === "allocation") return rows.filter((row) => row.isAllocation);
    if (filter === "protected") {
      return rows.filter((row) => row.lockedMonths.some(Boolean));
    }
    return rows;
  }, [stage, report, plan, filter]);

  const refusalMessage = refusal ? refusalCopy(refusal) : null;
  const working = busy !== null;

  // ── Header, shared by every state ──
  const header = (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
      <FileUp size={iconSize.medium} className="shrink-0 text-primary" />
      <h6 className="text-h6 font-semibold">
        BST Push
      </h6>
      {stage !== "idle" && (
        <Button size="small" startIcon={<ArrowLeft />} onClick={startOver}>
          {stage === "done" ? "Push another" : "Choose a different file"}
        </Button>
      )}
      <div className="ml-auto flex items-center gap-2">
        <Chip
          size="small"
          variant="outlined"
          label={ou ?? "No hotel"}
          className="h-7 font-semibold"
        />
        <Chip
          size="small"
          variant="outlined"
          label={`Budget ${budgetYear}`}
          className="h-7 font-semibold"
        />
        <Chip
          size="small"
          variant="outlined"
          color="primary"
          label={scenario?.label ?? "No scenario"}
          className="h-7 font-semibold"
        />
      </div>
    </div>
  );

  return (
    <div
      // The review state stacks a lot above the grid — file card, tiles, the
      // month strip, the rules card. Scroll rather than crush the grid.
      className="flex h-[calc(100vh-64px)] min-h-0 flex-col overflow-y-auto p-4"
    >
      {header}

      {!ou && (
        <Alert severity="info" className="mb-4">
          Select a hotel from the switcher in the top bar to push its budget.
        </Alert>
      )}
      {error && (
        <Alert severity="error" className="mb-4" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {!advisoryDismissed && (
        <PushAdvisoryAlert
          eligibility={eligibility}
          hasLocalImport={hasLocalImport}
          onDismiss={() => setAdvisoryDismissed(true)}
        />
      )}

      {refusalMessage && (
        <Alert
          severity="warning"
          className="mb-4"
          onClose={() => setRefusal(null)}
          action={
            <Button color="inherit" size="small" onClick={handleChooseFile}>
              Choose another file
            </Button>
          }
        >
          <AlertTitle>{refusalMessage.title}</AlertTitle>
          {refusalMessage.body}
        </Alert>
      )}

      {stage === "idle" && (
        <IdleState
          scopeReady={scopeReady}
          busy={busy}
          outputs={outputs}
          budgetYear={budgetYear}
          recent={findRecentFile(pushConfig.recentFiles, ou, budgetYear)}
          onChoose={handleChooseFile}
          onUseRecent={(filePath) => void handleOpenFile(filePath)}
        />
      )}

      {stage !== "idle" && (plan || report) && (
        <>
          <FileCard
            file={(stage === "done" ? report! : plan!).file}
            ou={ou}
            budgetYear={budgetYear}
            done={stage === "done"}
            report={stage === "done" ? report : null}
            onReveal={async (target) => {
              try {
                await revealBstFile(ou ?? "", target);
              } catch (err) {
                toast.error((err as Error).message, { duration: 4000 });
              }
            }}
          />

          <SummaryTiles
            source={stage === "done" ? report! : plan!}
            filter={filter}
            onFilter={setFilter}
          />

          {stage === "review" && plan && (
            <div className="mb-3 flex flex-col gap-3">
              {/* Only a commit locks these — a refresh must not, or every
                  edit would cost a full round-trip before the next one. */}
              <MonthPlanBar
                monthPlan={plan.monthPlan}
                actions={options.months}
                disabled={busy === "commit"}
                onChange={(months) => updateOptions({ ...options, months })}
              />
              <ClearRulesCard
                prefixes={pushConfig.clearPrefixes}
                excludes={pushConfig.clearExcludes}
                clearScope={plan.clearScope}
                options={options}
                saving={savingRules}
                disabled={busy === "commit"}
                onSave={(patch) => void handleSaveRules(patch)}
                onSkipUnusedCombos={() =>
                  updateOptions({ ...options, skipUnusedCombos: true })
                }
              />
              {/* A refresh must not lock the plan options either — same
                  reason as the month strip above. Backup keeps its stricter
                  gate: it changes nothing about the plan. */}
              <PushSettingsCard
                options={options}
                onChange={updateOptions}
                allocationRowCount={plan.allocationRowCount}
                protectedRowCount={plan.protectedRowCount}
                clearPrefixes={pushConfig.clearPrefixes}
                clearExcludes={pushConfig.clearExcludes}
                disabled={busy === "commit"}
                backupDisabled={working}
              />
            </div>
          )}

          {stage === "done" && report && (
            <div className="mb-3">
              <MonthPlanBar monthPlan={report.monthPlan} readOnly />
            </div>
          )}

          {!warningsDismissed &&
            (stage === "done" ? report! : plan!).warnings.length > 0 && (
              <Alert
                severity="info"
                className="mb-3"
                onClose={() => setWarningsDismissed(true)}
              >
                <AlertTitle className="mb-1">
                  Worth knowing ({(stage === "done" ? report! : plan!).warnings.length})
                </AlertTitle>
                <ul className="m-0 list-disc pl-5">
                  {(stage === "done" ? report! : plan!).warnings.map((warning) => (
                    <li key={warning}>
                      <p className="text-body2">{warning}</p>
                    </li>
                  ))}
                </ul>
              </Alert>
            )}

          <div className="relative min-h-[320px] flex-1">
            {busy === "refresh" && (
              <LinearProgress className="absolute inset-x-0 top-0 z-3" />
            )}
            <PushPlanGrid
              rows={shownRows}
              monthActions={(stage === "done" ? report! : plan!).options.months}
              loading={busy === "refresh" || busy === "commit"}
              emptyMessage={
                filter === "problems"
                  ? "Every row found its place in the BST."
                  : filter === "allocation"
                    ? "No plan row lands on an allocation row."
                    : filter === "protected"
                      ? "No plan row carries protection-locked cells."
                      : "No rows to push."
              }
            />
          </div>

          {stage === "review" && plan && (
            <CommitBar
              plan={plan}
              busy={busy}
              onPush={() => setConfirmOpen(true)}
              onCancel={startOver}
            />
          )}

          {stage === "done" && report && (
            <DoneBar
              report={report}
              onCopy={async () => {
                await navigator.clipboard.writeText(reportText(report));
                toast.success("Report copied.", { duration: 4000 });
              }}
              onDone={startOver}
            />
          )}
        </>
      )}

      <ConfirmPushDialog
        open={confirmOpen}
        plan={plan}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleCommit}
      />
    </div>
  );
}

// ── States ──────────────────────────────────────────────────────────

/**
 * The remembered BST, offered back.
 *
 * The same hotel pushes into the same workbook every month, and that workbook
 * usually lives several folders deep on a shared drive — so the file dialog is
 * pure repetition, not a decision. This turns it back into a decision only when
 * there is one to make: the known file is one click, everything else is behind
 * "Choose a different file".
 *
 * It shows the full path, not just the name, because "is this the right file?"
 * is exactly the question a one-click shortcut must not let anyone skip. And
 * only a file whose own OU and budget year match what is selected is ever
 * offered, so the click cannot land on a refusal.
 */
function RecentFileCard({
  recent,
  busy,
  disabled,
  onUse,
}: {
  recent: RecentBstFile;
  busy: boolean;
  disabled: boolean;
  onUse: () => void;
}) {
  const folder = parentPath(recent.filePath);
  return (
    <Paper
      variant="outlined"
      className="rounded-lg border-primary/40 bg-primary/4 p-3.5"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-2.5">
          <FileText size={iconSize.medium} className="mt-0.5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body2 font-semibold">
              {recent.fileName}
            </p>
            <Tooltip title={recent.filePath}>
              <span className="block truncate text-caption text-muted">
                {folder || recent.filePath}
              </span>
            </Tooltip>
          </div>
          {recent.usedAt > 0 && (
            <Chip
              size="small"
              variant="outlined"
              icon={<History size={15} />}
              label={`Last used ${new Date(recent.usedAt).toLocaleDateString()}`}
              className="shrink-0"
            />
          )}
        </div>
        <Button
          variant="contained"
          size="large"
          disableElevation
          fullWidth
          startIcon={
            busy ? (
              <CircularProgress size={18} color="inherit" />
            ) : (
              <FileUp />
            )
          }
          onClick={onUse}
          disabled={disabled}
        >
          {busy ? "Reading the BST…" : "Use this BST"}
        </Button>
      </div>
    </Paper>
  );
}

function IdleState({
  scopeReady,
  busy,
  outputs,
  budgetYear,
  recent,
  onChoose,
  onUseRecent,
}: {
  scopeReady: boolean;
  busy: Stage | null | string;
  outputs: OutputsResponse | null;
  budgetYear: number;
  recent: RecentBstFile | null;
  onChoose: () => void;
  onUseRecent: (filePath: string) => void;
}) {
  const rowCount = outputs?.rows.length ?? 0;
  const nothingToPush = Boolean(outputs) && rowCount === 0;

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center">
      <Paper
        variant="outlined"
        className="w-full max-w-[620px] rounded-xl p-8"
      >
        <div className="flex flex-col gap-5">
          <div>
            <h6 className="mb-1 text-h6 font-semibold">
              Push this plan into the BST
            </h6>
            <p className="text-body2 text-muted">
              Kairos recalculates the scenario, opens the BST you pick, and writes
              the Results rows into each department sheet&apos;s budget columns
              (Jan–Dec). Currency lands in thousands and statistics in units, just
              as the BST stores them.
            </p>
          </div>

          <Divider />

          {/* What is on its way — answers "is this current?" before any file is picked. */}
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-body2 text-muted">
              Ready to send:
            </p>
            <Chip
              size="small"
              variant="outlined"
              label={`${count(rowCount)} result row${rowCount === 1 ? "" : "s"}`}
              className="font-semibold"
            />
            {outputs?.run && (
              <Chip
                size="small"
                variant="outlined"
                color={outputs.stale ? "warning" : "success"}
                label={
                  outputs.stale
                    ? "Inputs changed since the last calculation"
                    : `Calculated ${new Date(outputs.run.computedAt).toLocaleString()}`
                }
              />
            )}
          </div>
          <span className="-mt-3 text-caption text-muted">
            {outputs?.stale
              ? "No need to recalculate first — the push always recalculates before it writes."
              : "The push recalculates before it writes, so what lands is always current."}
          </span>

          {nothingToPush && (
            <Alert severity="info">
              This scenario has no results for {budgetYear}. Add positions and
              recalculate on the Results page first.
            </Alert>
          )}

          {/* The known file first, the dialog second — the common case is one
              click, and picking a different workbook stays one click away. */}
          {recent && (
            <RecentFileCard
              recent={recent}
              busy={busy === "preview"}
              disabled={!scopeReady || Boolean(busy) || nothingToPush}
              onUse={() => onUseRecent(recent.filePath)}
            />
          )}

          <Button
            variant={recent ? "outlined" : "contained"}
            size="large"
            disableElevation
            startIcon={
              busy === "preview" && !recent ? (
                <CircularProgress size={18} color="inherit" />
              ) : recent ? (
                <FolderOpen />
              ) : (
                <FileUp />
              )
            }
            onClick={onChoose}
            disabled={!scopeReady || Boolean(busy) || nothingToPush}
          >
            {recent
              ? "Choose a different file…"
              : busy === "preview"
                ? "Reading the BST…"
                : "Choose BST file…"}
          </Button>

          <span className="text-caption text-muted">
            Nothing is written until you review the plan and confirm. You choose
            which months are touched, and which accounts are cleared, on the next
            screen — counted against the file you pick. Kairos refuses any file
            whose own hotel or budget year disagrees with your selection.
          </span>
        </div>
      </Paper>
    </div>
  );
}

function FileCard({
  file,
  ou,
  budgetYear,
  done,
  report,
  onReveal,
}: {
  file: BstPushPlan["file"];
  ou: string | null;
  budgetYear: number;
  done: boolean;
  report: BstPushReport | null;
  onReveal: (path: string) => void;
}) {
  return (
    <Paper
      variant="outlined"
      className={cn(
        "mb-3 rounded-lg p-4",
        done ? "border-success bg-success/6" : "bg-transparent"
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {done ? (
          <CircleCheck size={iconSize.medium} className="shrink-0 text-success" />
        ) : (
          <FileText size={iconSize.medium} className="shrink-0 fg-alpha-54" />
        )}
        <div className="min-w-[220px] flex-[1_1_260px]">
          <h6 className="truncate text-subtitle1 font-semibold">
            {file.sourceFileName}
          </h6>
          <span className="text-caption text-muted">
            {done ? "Pushed · " : ""}
            {file.filePath}
          </span>
        </div>

        <Fact
          label="Hotel"
          value={file.hotelName ?? "—"}
          matched={Boolean(ou) && file.ou === ou}
        />
        <Fact label="OU" value={file.ou} matched={Boolean(ou) && file.ou === ou} />
        <Fact
          label="Budget year"
          value={file.year ? String(file.year) : "—"}
          matched={file.year === budgetYear}
        />
        <Fact label="Currency" value={file.currency ?? "—"} />
        <Fact
          label="Dept sheets"
          value={count(file.departmentSheetCount)}
        />

        {done && report?.backupPath && (
          <Button
            size="small"
            startIcon={<FolderOpen />}
            onClick={() => onReveal(report.backupPath as string)}
            className="ml-auto"
          >
            Show backup
          </Button>
        )}
        {done && (
          <Button
            size="small"
            startIcon={<FolderOpen />}
            onClick={() => onReveal(file.filePath)}
            className={report?.backupPath ? "ml-0" : "ml-auto"}
          >
            Show BST
          </Button>
        )}
      </div>
    </Paper>
  );
}

function SummaryTiles({
  source,
  filter,
  onFilter,
}: {
  source: BstPushPlan | BstPushReport;
  filter: RowFilter;
  onFilter: (next: RowFilter) => void;
}) {
  const written = "departmentCount" in source ? source.departmentCount : null;
  const past = !("departmentCount" in source);

  return (
    <div className="mb-3 flex flex-wrap gap-3">
      {written !== null && (
        <StatTile value={count(written)} label="Department sheets" />
      )}
      <StatTile
        value={count(source.writeCount)}
        label={past ? "Rows written" : "Rows to write"}
        tone="good"
        active={filter === "all"}
        onClick={() => onFilter("all")}
        hint="Show every row"
      />
      <StatTile
        value={count(source.cellCount)}
        label={past ? "Cells written" : "Cells to write"}
      />
      {source.zeroCellCount > 0 && (
        <StatTile
          value={count(source.zeroCellCount)}
          label={past ? "Cells cleared" : "Cells to clear"}
          hint={
            `Rows matching the clear rules (${source.clearScope.prefixes.join(", ") || "none"})` +
            (source.clearScope.excludes.length > 0
              ? `, except ${source.clearScope.excludes.join(", ")}`
              : "") +
            `, zeroed in every cleared month`
          }
        />
      )}
      {source.skippedCount > 0 && (
        <StatTile
          value={count(source.skippedCount)}
          label={past ? "Unused combos skipped" : "Unused combos to skip"}
          hint="Kairos holds no data for these rows, so no values are written to them. A clear rule that matches them still zeroes them."
        />
      )}
      {source.allocationRowCount > 0 && (
        <StatTile
          value={count(source.allocationRowCount)}
          label="Allocation rows"
          active={filter === "allocation"}
          onClick={() =>
            onFilter(filter === "allocation" ? "all" : "allocation")
          }
          hint={`Plan rows landing on the BST's own allocation rows ("Allocated from…"). Current setting: ${GUARD_MODE_META[source.options.allocationRows].label}. Click to show only these.`}
        />
      )}
      {source.protectedRowCount > 0 && (
        <StatTile
          value={count(source.protectedRowCount)}
          label="Rows with locked cells"
          active={filter === "protected"}
          onClick={() => onFilter(filter === "protected" ? "all" : "protected")}
          hint={`Plan rows whose month cells are locked by the BST's sheet protection. Current setting: ${GUARD_MODE_META[source.options.protectedCells].label}. Click to show only these.`}
        />
      )}
      {source.guardedCellCount > 0 && (
        <StatTile
          value={count(source.guardedCellCount)}
          label={past ? "Cells left alone" : "Cells to leave alone"}
          hint="Cells holding Kairos values that are NOT written: they sit on allocation rows or locked cells, and the push settings say to leave those alone."
        />
      )}
      <StatTile
        value={count(source.problemCount)}
        label={past ? "Rows not written" : "Rows that can't land"}
        tone={source.problemCount > 0 ? "bad" : "default"}
        active={filter === "problems"}
        onClick={() => onFilter(source.problemCount > 0 ? "problems" : "all")}
        hint={
          source.problemCount > 0
            ? "Show only the rows the BST has no home for"
            : "Every row found its place"
        }
      />
    </div>
  );
}

function CommitBar({
  plan,
  busy,
  onPush,
  onCancel,
}: {
  plan: BstPushPlan;
  busy: string | null;
  onPush: () => void;
  onCancel: () => void;
}) {
  return (
    <Paper
      elevation={0}
      className="mt-3 rounded-lg border border-line bg-primary/4 px-4 py-3"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="flex-[1_1_320px] text-body2">
          {consequence(plan)}
        </p>
        <Button onClick={onCancel} disabled={Boolean(busy)}>
          Cancel
        </Button>
        <Button
          variant="contained"
          disableElevation
          size="large"
          startIcon={
            busy === "commit" ? (
              <CircularProgress size={18} color="inherit" />
            ) : (
              <FileUp />
            )
          }
          onClick={onPush}
          disabled={
            Boolean(busy) ||
            isEmptyMonthPlan(plan.options.months) ||
            // A clear-only push writes no rows but still changes the file, so
            // the row count alone is not the test for "does anything happen".
            (plan.cellCount === 0 && plan.zeroCellCount === 0)
          }
        >
          {busy === "commit" ? "Writing…" : "Push to BST"}
        </Button>
      </div>
    </Paper>
  );
}

function DoneBar({
  report,
  onCopy,
  onDone,
}: {
  report: BstPushReport;
  onCopy: () => void;
  onDone: () => void;
}) {
  return (
    <Paper
      elevation={0}
      className="mt-3 rounded-lg border border-success bg-success/6 px-4 py-3"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="flex-[1_1_320px] text-body2">
          Wrote {count(report.cellCount)} cell
          {report.cellCount === 1 ? "" : "s"} across{" "}
          {count(report.writeCount)} row{report.writeCount === 1 ? "" : "s"}
          {report.zeroCellCount > 0
            ? ` and cleared ${count(report.zeroCellCount)}`
            : ""}
          , on {count(report.sheetsTouched)} department sheet
          {report.sheetsTouched === 1 ? "" : "s"}.
          {report.backupPath
            ? " The original was backed up beside the file."
            : " No backup was made."}{" "}
          Open the BST in Excel — it recalculates itself on open.
        </p>
        <Button startIcon={<Copy />} onClick={onCopy}>
          Copy report
        </Button>
        <Button variant="contained" disableElevation onClick={onDone}>
          Done
        </Button>
      </div>
    </Paper>
  );
}

function ConfirmPushDialog({
  open,
  plan,
  onClose,
  onConfirm,
}: {
  open: boolean;
  plan: BstPushPlan | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!plan) return null;
  const untouched: string[] = plan.options.months
    .map((action, index) => (action === "skip" ? String(MONTH_LONG[index]) : null))
    .filter((name): name is string => name !== null);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Push into {plan.file.sourceFileName}?</DialogTitle>
      <DialogContent>
        <Alert severity="warning" className="mb-4">
          The budget columns you chose are replaced with values. Any driver
          formula the BST had in those cells is gone afterwards — that is what a
          push is for, but there is no undo inside Excel.
        </Alert>
        <p className="mb-3 text-body2">
          {consequence(plan)}
        </p>

        {/* The highest-stakes fact on the screen: what is NOT being touched. */}
        <Alert severity={untouched.length > 0 ? "success" : "info"} className="mb-3">
          {untouched.length > 0
            ? `${untouched.join(", ")} ${untouched.length === 1 ? "is" : "are"} left exactly as ${untouched.length === 1 ? "it is" : "they are"}.`
            : "Every month is being written or cleared — nothing is left as it is."}
        </Alert>

        <div className="flex flex-wrap gap-2">
          <Chip
            size="small"
            label={`${count(plan.writeCount)} rows`}
            variant="outlined"
          />
          <Chip
            size="small"
            label={`${count(plan.cellCount)} cells`}
            variant="outlined"
          />
          {plan.zeroCellCount > 0 && (
            <Chip
              size="small"
              color="warning"
              label={`${count(plan.zeroCellCount)} cells cleared`}
              variant="outlined"
            />
          )}
          {plan.guardedCellCount > 0 && (
            <Chip
              size="small"
              label={`${count(plan.guardedCellCount)} cells left alone`}
              variant="outlined"
            />
          )}
          <Chip
            size="small"
            label={`${count(plan.departmentCount)} sheets`}
            variant="outlined"
          />
          {plan.problemCount > 0 && (
            <Chip
              size="small"
              color="error"
              label={`${count(plan.problemCount)} rows can't land`}
            />
          )}
        </div>
        {plan.problemCount > 0 && (
          <span className="mt-3 block text-caption text-muted">
            The rows that can&apos;t land are listed in the report afterwards, so
            you can add them in the BST and push again.
          </span>
        )}
      </DialogContent>
      <DialogActions className="px-6 pb-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disableElevation onClick={onConfirm}>
          Push to BST
        </Button>
      </DialogActions>
    </Dialog>
  );
}
