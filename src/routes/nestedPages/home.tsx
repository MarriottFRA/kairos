/**
 * Home — Budget / Forecast calendar
 * -----------------------------------------------------------
 * The landing page is the calendar input grid: for the selected hotel OU and
 * year the user records public holidays and weekend days per month, and the
 * page derives net productive days (Calendar − Holidays − Weekends) plus the
 * year totals. Everything is persisted in the unencrypted local SQLite store
 * via the `calendar:*` IPC channels.
 *
 * Calendar Days are read-only (they are a fact about the year). Weekends are
 * seeded from a weekday pattern — Sat/Sun by default, but EMEA and beyond do
 * not all rest on the same days — and remain editable per month afterwards.
 */

import { ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Info, Link as LinkIcon, RotateCcw, Save, Unlink } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Collapse,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  cn,
  toast,
} from "@/components/ui";
import { KGrid } from "@/components/kgrid";
import type { GridCellParams, GridColDef } from "@/components/kgrid";
import "./home.css";
import {
  BankHolidayAppliesTo,
  CalendarYear,
  DEFAULT_BANK_HOLIDAY_APPLIES_TO,
  DEFAULT_BANK_HOLIDAY_PREMIUM_MULTIPLIER,
  DEFAULT_BANK_HOLIDAY_STAFF_FRACTION,
  DEFAULT_WEEKEND_MASK,
  MONTH_LABELS,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  buildDefaultCalendar,
  calendarTotals,
  clampFractionalDays,
  isWeekendDay,
  netProductiveDays,
  reseedWeekends,
} from "../../shared/calendar";
import { bankHolidayCoefficient } from "../../shared/engine/types";
import { loadCalendar, listCalendarYears, saveCalendar } from "../../services/calendarService";
import { loadAccounts } from "../../services/mappingTablesService";
import { loadBudgetDepartments } from "../../services/budgetImportService";
import { AccountOption } from "../../shared/mappingTables/types";
import { BudgetDepartmentOption } from "../../shared/budgetImport/ipc";
import AccountAutocomplete from "../../components/common/AccountAutocomplete";
import BetaNotice from "../../components/home/BetaNotice";
import {
  loadPositionDefaults,
  savePositionDefaults,
} from "../../services/positionDefaultsService";
import {
  DEFAULT_KEYS,
  DEFAULT_LABELS,
  DefaultKey,
  PositionDefaults,
  buildDefaultPositionDefaults,
  resolvePositionDefaults,
  fullTimeReference,
} from "../../shared/positionDefaults";
import {
  WEEKLY_HOURS_STAT_ACCOUNT,
  WEEKLY_HOURS_STAT_DEPARTMENT,
} from "../../shared/positions/systemAccounts";
import {
  useBudgetYear,
  useSelectedHotel,
  useSettingsStore,
  usePlanningScenarioId,
} from "../../store/settings";
import type { ScenarioDto } from "../../shared/positions/ipc";
import { resolvePlanningScenario } from "../../shared/positions/scenarioResolve";
import {
  EMPTY_ROSTER_VACATION,
  describeEffectiveWeek,
  effectiveWeekOf,
} from "../../shared/positions/effectiveWeek";
import type { EffectiveWeekResponse } from "../../shared/reports/ipc";
import { listScenarios } from "../../services/scenarioService";
import { loadEffectiveWeek } from "../../services/reportsService";

// One height for every interactive control in the toolbar, and one for the grid's
// rows/header. Sharing these constants is what keeps the row of controls reading
// as a single band rather than three differently-sized clusters.
const CONTROL_HEIGHT = 36;
// CONTROL_HEIGHT as a class, for the box of a TextField / Select.
const CONTROL_INPUT = "h-9";
const LABEL_HEIGHT = 18;
const ROW_HEIGHT = 44;

// The bank holiday premium books to an A5… account, same rule the Positions
// grid's salary/vacation account fields use (see fieldSeed AccountFilter). A
// module constant so the reference is stable across renders — a first, broad
// pass to be narrowed later.
const BANK_HOLIDAY_ACCOUNT_FILTER = { startsWith: ["A5"] };

// Row ids double as the metric key, so a cell edit maps straight onto the model.
type MetricId = "calendarDays" | "publicHolidays" | "weekendDays" | "netProductiveDays";

const EDITABLE_METRICS: MetricId[] = ["publicHolidays", "weekendDays"];

const METRIC_LABELS: Record<MetricId, string> = {
  calendarDays: "Calendar Days",
  publicHolidays: "Public Holidays",
  weekendDays: "Weekends",
  netProductiveDays: "Net Productive Days",
};

/** Row order in the grid, top to bottom. */
const METRIC_ORDER: MetricId[] = [
  "calendarDays",
  "publicHolidays",
  "weekendDays",
  "netProductiveDays",
];

interface CalendarGridRow extends Record<string, unknown> {
  id: MetricId;
  metric: string;
  total: number;
}

/** Column field for a 1-based month. */
const monthField = (month: number) => `m${month}`;

// Public holidays can be fractional, so the day cells and the totals they roll
// into are formatted rather than printed raw — a whole day stays "31", a half
// day reads "0.5", and summing decimals never leaks 10.700000000000001.
// Module scope so the Intl instance is built once, not per visible cell.
const DAYS_FORMAT = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const formatDays = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(Number(value))
    ? ""
    : DAYS_FORMAT.format(Number(value));

/** Years offered in the picker: a window around today plus anything saved. */
function yearOptions(savedYears: number[]): number[] {
  const thisYear = new Date().getFullYear();
  const window = Array.from({ length: 7 }, (_, i) => thisYear - 2 + i);
  return Array.from(new Set([...window, ...savedYears])).sort((a, b) => b - a);
}

function toGridRows(calendar: CalendarYear): CalendarGridRow[] {
  const totals = calendarTotals(calendar);

  return METRIC_ORDER.map((id) => {
    const row: CalendarGridRow = {
      id,
      metric: METRIC_LABELS[id],
      total: totals[id],
    };
    for (const month of calendar.months) {
      row[monthField(month.month)] =
        id === "netProductiveDays" ? netProductiveDays(month) : month[id];
    }
    return row;
  });
}

/**
 * Canonical snapshot of the whole calendar for the dirty check: the twelve
 * months plus the bank-holiday premium config that lives on the calendar head.
 * Both feed the Save button, so both belong in the signature.
 */
function calendarSignature(calendar: CalendarYear): string {
  return JSON.stringify({
    months: calendar.months,
    bankHolidayEnabled: !!calendar.bankHolidayEnabled,
    bankHolidayStaffFraction: calendar.bankHolidayStaffFraction ?? null,
    bankHolidayPremiumMultiplier: calendar.bankHolidayPremiumMultiplier ?? null,
    bankHolidayAccount: (calendar.bankHolidayAccount ?? "").trim(),
    bankHolidayAppliesTo: calendar.bankHolidayAppliesTo ?? null,
    bankHolidayPaidWhenNotWorked: !!calendar.bankHolidayPaidWhenNotWorked,
    // Key-sorted so re-typing an override in a different order is not a change.
    bankHolidayCoverageByDepartment: Object.entries(
      calendar.bankHolidayCoverageByDepartment ?? {}
    ).sort(([a], [b]) => a.localeCompare(b)),
  });
}

/**
 * Canonical form of the *user-editable* part of the defaults for the dirty
 * check: weekly hours, each field's link flag, and the pinned value of any
 * unlinked field. Linked values are omitted — they track the calendar, whose
 * own dirty check already gates the Save button.
 */
function defaultsSignature(defaults: PositionDefaults): string {
  return JSON.stringify({
    weeklyHours: defaults.weeklyHours,
    fields: DEFAULT_KEYS.map((key) => {
      const field = defaults.fields[key];
      return field.linked ? { linked: true } : { linked: false, value: field.value };
    }),
  });
}

/**
 * A toolbar control with a caption above it. Every field uses the same label
 * height and the same control height, so controls sit on a shared baseline no
 * matter how wide they are.
 */
function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center gap-1" style={{ height: LABEL_HEIGHT }}>
        <span className="text-caption font-semibold uppercase leading-none tracking-[0.06em] text-muted">
          {label}
        </span>
        {hint && (
          <Tooltip title={hint}>
            <Info size={14} className="shrink-0 text-disabled" />
          </Tooltip>
        )}
      </div>
      {children}
    </div>
  );
}

/** Trim a default to at most 2 decimals for display (Daily Hours can be 7.5). */
function formatDefault(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "");
}

/**
 * One safe-default cell: a labelled value with a link toggle. Linked shows the
 * calendar-derived number read-only; unlinked turns into an editable input that
 * no longer tracks the calendar, with the same toggle to relink it.
 */
function DefaultCell({
  label,
  value,
  linked,
  disabled,
  onToggleLink,
  onValueChange,
}: {
  label: string;
  value: number;
  linked: boolean;
  disabled: boolean;
  onToggleLink: () => void;
  onValueChange: (value: number) => void;
}) {
  return (
    <div
      className={cn(
        "min-w-[150px] flex-[1_1_0] rounded-lg border px-3 py-2",
        linked ? "border-line" : "border-primary bg-primary/6"
      )}
    >
      <div className="mb-1 flex items-center justify-between">
        <span className="text-caption font-semibold uppercase leading-none tracking-[0.06em] text-muted">
          {label}
        </span>
        <Tooltip title={linked ? "Linked to calendar — click to set your own" : "Unlinked — click to follow the calendar"}>
          <IconButton
            size="small"
            onClick={onToggleLink}
            disabled={disabled}
            color={linked ? "default" : "primary"}
            className="p-0.5"
            aria-label={linked ? "Unlink from calendar" : "Relink to calendar"}
          >
            {linked ? (
              <LinkIcon size={18} />
            ) : (
              <Unlink size={18} />
            )}
          </IconButton>
        </Tooltip>
      </div>
      {linked ? (
        <h6 className="text-h6 font-bold leading-[1.2] text-muted">
          {formatDefault(value)}
        </h6>
      ) : (
        <TextField
          type="number"
          size="small"
          value={value}
          disabled={disabled}
          onChange={(event) => onValueChange(Number(event.target.value))}
          inputProps={{ min: 0 }}
          className="w-full"
          inputClassName={CONTROL_INPUT}
        />
      )}
    </div>
  );
}

export default function Home() {
  const selectedHotelOu = useSelectedHotel();
  // Budget year is a persisted setting shared with the app bar's picker; this
  // page also uses it as the calendar being edited below. The scenario picker
  // moved to the app bar — it had no second role here.
  const year = useBudgetYear();
  const setBudgetYear = useSettingsStore((s) => s.setBudgetYear);
  const [calendar, setCalendar] = useState<CalendarYear | null>(null);
  // Safe defaults that seed new positions; edited alongside the calendar and
  // saved by the same button. Linked fields track the calendar (see resolved
  // below); this is the raw editable model.
  const [defaults, setDefaults] = useState<PositionDefaults | null>(null);
  const [savedDefaultsSig, setSavedDefaultsSig] = useState<string | null>(null);
  // JSON snapshot of what is in the database, for the dirty check.
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const [savedYears, setSavedYears] = useState<number[]>([]);
  // Account options (the whole account_maps cache) for the bank-holiday premium
  // account picker; narrowed to A5… by the field's filter. Empty until synced,
  // which degrades the field to free text rather than blocking.
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  // Departments for the per-department coverage overrides. These come from the
  // hotel's own BST pull, NOT the mapping tables: the company-wide chart runs to
  // 200-plus departments, which is unusable as a picker and mostly irrelevant to
  // any one hotel. Empty (never pulled) hides the overrides panel behind a note.
  const [departments, setDepartments] = useState<BudgetDepartmentOption[]>([]);
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load the saved calendar + defaults for the current hotel/year from the
  // store. Shared by the initial load effect and the Reset button, which is
  // just a reload — it discards unsaved edits by fetching the saved state again.
  const loadData = useCallback(
    async (signal?: { cancelled: boolean }) => {
      if (!selectedHotelOu) {
        setCalendar(null);
        setSavedSnapshot(null);
        setDefaults(null);
        setSavedDefaultsSig(null);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const [{ calendar: loaded, saved }, years, loadedDefaults] = await Promise.all([
          loadCalendar(selectedHotelOu, year),
          listCalendarYears(selectedHotelOu),
          loadPositionDefaults(selectedHotelOu, year),
        ]);
        if (signal?.cancelled) return;
        setCalendar(loaded);
        setSavedSnapshot(saved ? calendarSignature(loaded) : null);
        setSavedYears(years);
        setDefaults(loadedDefaults.defaults);
        setSavedDefaultsSig(
          loadedDefaults.saved ? defaultsSignature(loadedDefaults.defaults) : null
        );
      } catch (err) {
        if (signal?.cancelled) return;
        console.error("Failed to load calendar:", err);
        setError(err instanceof Error ? err.message : "Failed to load calendar");
        setCalendar(buildDefaultCalendar(selectedHotelOu, year));
        setSavedSnapshot(null);
        setDefaults(buildDefaultPositionDefaults(selectedHotelOu, year));
        setSavedDefaultsSig(null);
      } finally {
        if (!signal?.cancelled) setLoading(false);
      }
    },
    [selectedHotelOu, year]
  );

  // Load the calendar whenever the hotel or year changes.
  useEffect(() => {
    const signal = { cancelled: false };
    void loadData(signal);
    return () => {
      signal.cancelled = true;
    };
  }, [loadData]);

  // Account reference data (global, not OU-scoped): loaded once for the bank
  // holiday premium account picker. Best-effort — a never-synced cache resolves
  // to [], which degrades the field to free text.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const options = await loadAccounts();
        if (!cancelled) setAccounts(options);
      } catch (err) {
        console.error("Failed to load accounts:", err);
        if (!cancelled) setAccounts([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The hotel's own departments for the coverage overrides, from its BST pull.
  // OU-scoped, so it reloads with the hotel switcher. Best-effort: a hotel that
  // has never pulled resolves to [] and the panel says so.
  useEffect(() => {
    if (!selectedHotelOu) {
      setDepartments([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const options = await loadBudgetDepartments(selectedHotelOu);
        if (!cancelled) setDepartments(options);
      } catch (err) {
        console.error("Failed to load budget departments:", err);
        if (!cancelled) setDepartments([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedHotelOu]);

  // Linked defaults resolved against the *live* calendar model, so previews
  // update as the user edits holidays/weekends before saving. Also what gets
  // persisted, so stored linked values stay in step with the calendar.
  const resolvedDefaults = useMemo(
    () => (defaults && calendar ? resolvePositionDefaults(defaults, calendar) : null),
    [defaults, calendar]
  );

  // ── Effective week ──
  // The roster's share of the derivation (its FTE-weighted average vacation)
  // comes from the planning scenario of this year, read the way the run reads
  // it; the contract week and the day defaults are the ones being edited on
  // this page, so the cell follows every keystroke. Best-effort: no scenario
  // for the year, or a locked store, degrades to the setup alone and says so.
  const planningScenarioId = usePlanningScenarioId();
  const [rosterScenario, setRosterScenario] = useState<ScenarioDto | null>(null);
  const [roster, setRoster] = useState<EffectiveWeekResponse | null>(null);
  const [rosterError, setRosterError] = useState<string | null>(null);
  useEffect(() => {
    if (!selectedHotelOu) {
      setRosterScenario(null);
      setRoster(null);
      setRosterError(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const scenarios = await listScenarios(selectedHotelOu, year);
        const scenario = resolvePlanningScenario(scenarios, year, planningScenarioId);
        if (cancelled) return;
        setRosterScenario(scenario);
        if (!scenario) {
          setRoster(null);
          setRosterError(null);
          return;
        }
        const response = await loadEffectiveWeek(selectedHotelOu, scenario.id);
        if (cancelled) return;
        setRoster(response);
        setRosterError(null);
      } catch (err) {
        if (cancelled) return;
        console.error("Failed to derive the effective week:", err);
        setRoster(null);
        setRosterError(err instanceof Error ? err.message : "The positions could not be read");
      }
    })();
    return () => {
      cancelled = true;
    };
    // savedDefaultsSig: a save may follow a calculation elsewhere; re-read what was posted.
  }, [selectedHotelOu, year, planningScenarioId, savedDefaultsSig]);

  const effectiveWeek = useMemo(() => {
    if (!defaults || !resolvedDefaults) return null;
    const contractWeek = Number(defaults.weeklyHours);
    if (!Number.isFinite(contractWeek) || contractWeek <= 0) return null;
    return effectiveWeekOf(
      contractWeek,
      fullTimeReference(resolvedDefaults),
      roster?.derivation ?? EMPTY_ROSTER_VACATION
    );
  }, [defaults, resolvedDefaults, roster]);

  const effectiveWeekStatus = useMemo((): { text: string; tone: "success" | "warning" | "neutral" } => {
    if (!effectiveWeek) return { text: "Enter a contract week to derive it.", tone: "neutral" };
    if (rosterError) return { text: `Derived from the setup alone — ${rosterError}.`, tone: "warning" };
    if (!rosterScenario) return { text: `No ${year} scenario yet — derived from the setup alone.`, tone: "neutral" };
    if (!roster || roster.posted === null) {
      return { text: `Not yet posted — calculate ${rosterScenario.label} to post it.`, tone: "warning" };
    }
    if (Math.abs(roster.posted - effectiveWeek.effectiveWeek) > 0.005) {
      return {
        text: `The last calculation posted ${roster.posted.toFixed(2)}h — recalculate ${rosterScenario.label} to post ${effectiveWeek.effectiveWeek.toFixed(2)}h.`,
        tone: "warning",
      };
    }
    return { text: `Posted by the last calculation of ${rosterScenario.label}.`, tone: "success" };
  }, [effectiveWeek, roster, rosterScenario, rosterError, year]);

  const calendarDirty = useMemo(
    () => !!calendar && calendarSignature(calendar) !== savedSnapshot,
    [calendar, savedSnapshot]
  );

  const defaultsDirty = useMemo(
    () => !!defaults && defaultsSignature(defaults) !== savedDefaultsSig,
    [defaults, savedDefaultsSig]
  );

  const dirty = calendarDirty || defaultsDirty;

  const rows = useMemo(() => (calendar ? toGridRows(calendar) : []), [calendar]);

  const columns = useMemo<GridColDef<CalendarGridRow>[]>(
    () => [
      {
        field: "metric",
        headerName: "Budget / Forecast Year",
        width: 210,
        display: "flex",
        sortable: false,
        disableColumnMenu: true,
      },
      // The twelve months share the leftover width equally, so the grid always
      // fills the card instead of trailing off with an empty strip on the right.
      ...MONTH_LABELS.map<GridColDef<CalendarGridRow>>((label, index) => ({
        field: monthField(index + 1),
        headerName: label,
        type: "number",
        flex: 1,
        minWidth: 64,
        editable: true,
        sortable: false,
        disableColumnMenu: true,
        headerAlign: "center",
        align: "center",
        display: "flex",
        valueFormatter: formatDays,
      })),
      {
        field: "total",
        headerName: "Total",
        type: "number",
        width: 104,
        sortable: false,
        disableColumnMenu: true,
        headerAlign: "center",
        align: "center",
        display: "flex",
        valueFormatter: formatDays,
        cellClassName: "calendar-cell--total",
        headerClassName: "calendar-cell--total",
      },
    ],
    []
  );

  /** Only the two typed rows accept edits; the derived rows stay locked. */
  const isCellEditable = useCallback(
    (params: GridCellParams) => EDITABLE_METRICS.includes(params.row.id as MetricId),
    []
  );

  /**
   * Apply one edited cell to the calendar model. Values are clamped to
   * 0…calendar days for that month so a typo cannot produce a negative or
   * impossible count; the grid row is rebuilt from the updated model so the
   * Net and Total cells refresh together.
   */
  const processRowUpdate = useCallback(
    (newRow: CalendarGridRow, oldRow: CalendarGridRow): CalendarGridRow => {
      if (!calendar) return oldRow;

      const metric = newRow.id;
      const changed = MONTH_LABELS.map((_, index) => monthField(index + 1)).find(
        (field) => newRow[field] !== oldRow[field]
      );
      if (!changed || !EDITABLE_METRICS.includes(metric)) return oldRow;

      const month = Number(changed.slice(1));
      const next: CalendarYear = {
        ...calendar,
        months: calendar.months.map((row) => {
          if (row.month !== month) return row;
          // Public holidays may be fractional (half-day closures); weekends are
          // whole days off the weekday pattern, so those still truncate.
          const value =
            metric === "publicHolidays"
              ? clampFractionalDays(newRow[changed], row.calendarDays)
              : Math.min(
                  row.calendarDays,
                  Math.max(0, Math.trunc(Number(newRow[changed]) || 0))
                );
          return { ...row, [metric]: value };
        }),
      };

      setCalendar(next);
      return toGridRows(next).find((row) => row.id === metric) ?? oldRow;
    },
    [calendar]
  );

  /** Re-seed the Weekends row from a new weekday pattern (overwrites edits). */
  const handleWeekendPatternChange = useCallback(
    (_event: React.MouseEvent<HTMLElement>, weekdays: number[]) => {
      if (!calendar) return;
      const mask = weekdays.reduce((acc, day) => acc | (1 << day), 0);
      setCalendar(reseedWeekends(calendar, mask));
    },
    [calendar]
  );

  // ── Bank-holiday premium (lives on the calendar head) ──
  const handleToggleBankHoliday = useCallback((enabled: boolean) => {
    setCalendar((current) =>
      current
        ? {
            ...current,
            bankHolidayEnabled: enabled,
            // Seed sensible knobs the first time it is switched on, so the
            // revealed inputs are never blank.
            bankHolidayStaffFraction:
              current.bankHolidayStaffFraction ?? DEFAULT_BANK_HOLIDAY_STAFF_FRACTION,
            bankHolidayPremiumMultiplier:
              current.bankHolidayPremiumMultiplier ?? DEFAULT_BANK_HOLIDAY_PREMIUM_MULTIPLIER,
          }
        : current
    );
  }, []);

  const handleBankHolidayStaffPct = useCallback((pct: number) => {
    const fraction = Math.min(1, Math.max(0, (Number(pct) || 0) / 100));
    setCalendar((current) =>
      current ? { ...current, bankHolidayStaffFraction: fraction } : current
    );
  }, []);

  const handleBankHolidayMultiplier = useCallback((value: number) => {
    setCalendar((current) =>
      current
        ? { ...current, bankHolidayPremiumMultiplier: Math.max(0, Number(value) || 0) }
        : current
    );
  }, []);

  const handleBankHolidayAccount = useCallback((value: string) => {
    setCalendar((current) => (current ? { ...current, bankHolidayAccount: value } : current));
  }, []);

  const handleBankHolidayAppliesTo = useCallback((value: BankHolidayAppliesTo) => {
    setCalendar((current) => (current ? { ...current, bankHolidayAppliesTo: value } : current));
  }, []);

  const handleBankHolidayPaidWhenNotWorked = useCallback((paid: boolean) => {
    setCalendar((current) =>
      current ? { ...current, bankHolidayPaidWhenNotWorked: paid } : current
    );
  }, []);

  /** Set or clear one department's coverage override. A blank field removes the
   *  key entirely, which is what makes the map sparse — the department then
   *  follows the hotel-wide number, including when that number later changes. */
  const handleBankHolidayCoverage = useCallback((code: string, raw: string) => {
    setCalendar((current) => {
      if (!current) return current;
      const next = { ...(current.bankHolidayCoverageByDepartment ?? {}) };
      if (raw.trim() === "") {
        delete next[code];
      } else {
        next[code] = Math.min(1, Math.max(0, (Number(raw) || 0) / 100));
      }
      return { ...current, bankHolidayCoverageByDepartment: next };
    });
  }, []);

  const handleClearBankHolidayCoverage = useCallback(() => {
    setCalendar((current) =>
      current ? { ...current, bankHolidayCoverageByDepartment: {} } : current
    );
  }, []);

  // Discard unsaved edits by reloading the saved state from the store.
  const handleReset = useCallback(() => {
    void loadData();
  }, [loadData]);

  // ── Safe defaults ──
  const handleWeeklyHoursChange = useCallback((value: number) => {
    setDefaults((current) =>
      current ? { ...current, weeklyHours: Math.max(0, value) } : current
    );
  }, []);

  /** Unlink a default (pinning the current calendar-derived value so the user
   *  starts from it) or relink it back to the calendar. */
  const handleToggleLink = useCallback(
    (key: DefaultKey) => {
      setDefaults((current) => {
        if (!current) return current;
        const field = current.fields[key];
        const nextLinked = !field.linked;
        // Pin the value showing right now when unlinking; on relink the value is
        // recomputed by resolvePositionDefaults, so what we store is moot.
        const pinned = calendar
          ? resolvePositionDefaults(current, calendar).fields[key].value
          : field.value;
        return {
          ...current,
          fields: {
            ...current.fields,
            [key]: { value: pinned, linked: nextLinked },
          },
        };
      });
    },
    [calendar]
  );

  const handleDefaultValueChange = useCallback((key: DefaultKey, value: number) => {
    setDefaults((current) =>
      current
        ? {
            ...current,
            fields: {
              ...current.fields,
              [key]: { value: Math.max(0, value), linked: false },
            },
          }
        : current
    );
  }, []);

  const handleSave = useCallback(async () => {
    if (!calendar) return;
    setSaving(true);
    setError(null);
    try {
      const persisted = await saveCalendar(calendar);
      setCalendar(persisted);
      setSavedSnapshot(calendarSignature(persisted));
      setSavedYears((years) =>
        years.includes(persisted.year) ? years : [...years, persisted.year].sort((a, b) => b - a)
      );

      // Persist the safe defaults in the same action, with linked fields
      // resolved against the calendar we just saved.
      if (defaults) {
        const resolved = resolvePositionDefaults(defaults, persisted);
        const persistedDefaults = await savePositionDefaults(resolved);
        setDefaults(persistedDefaults);
        setSavedDefaultsSig(defaultsSignature(persistedDefaults));
      }

      toast(`Calendar saved for ${persisted.year}`, { duration: 3000 });
    } catch (err) {
      console.error("Failed to save calendar:", err);
      setError(err instanceof Error ? err.message : "Failed to save calendar");
    } finally {
      setSaving(false);
    }
  }, [calendar, defaults]);

  const weekendPattern = useMemo(() => {
    const mask = calendar?.weekendMask ?? DEFAULT_WEEKEND_MASK;
    return WEEKDAY_LABELS.map((_, day) => day).filter((day) => isWeekendDay(mask, day));
  }, [calendar]);

  const totals = calendar ? calendarTotals(calendar) : null;

  // Bank-holiday premium display state. Percent is the friendly unit; the model
  // stores a 0..1 fraction.
  const bankHolidayEnabled = !!calendar?.bankHolidayEnabled;
  const bankHolidayStaffPct = Math.round(
    (calendar?.bankHolidayStaffFraction ?? DEFAULT_BANK_HOLIDAY_STAFF_FRACTION) * 100
  );
  const bankHolidayMultiplier =
    calendar?.bankHolidayPremiumMultiplier ?? DEFAULT_BANK_HOLIDAY_PREMIUM_MULTIPLIER;
  const bankHolidayAccount = calendar?.bankHolidayAccount ?? "";
  const bankHolidayAppliesTo =
    calendar?.bankHolidayAppliesTo ?? DEFAULT_BANK_HOLIDAY_APPLIES_TO;
  const bankHolidayPaidWhenNotWorked = !!calendar?.bankHolidayPaidWhenNotWorked;
  const bankHolidayCoverage = calendar?.bankHolidayCoverageByDepartment ?? {};
  const bankHolidayOverrideCount = Object.keys(bankHolidayCoverage).length;

  // The rows the coverage panel shows: the hotel's budget departments, plus any
  // override whose department has since dropped out of the file. Those would
  // otherwise keep pricing a department with no way to see or clear them.
  const coverageRows = useMemo(() => {
    const known = new Set(departments.map((department) => department.code));
    const orphans = Object.keys(bankHolidayCoverage)
      .filter((code) => !known.has(code))
      .sort()
      .map((code) => ({ code, name: `${code} (not in the budget file)` }));
    return [...departments, ...orphans];
  }, [departments, bankHolidayCoverage]);
  const bankHolidayAccountMissing = bankHolidayEnabled && !bankHolidayAccount.trim();

  // How many days of pay one public holiday costs per head, at the hotel-wide
  // coverage. Computed by the engine's own coefficient function against two
  // probe positions, so the preview can never drift from what actually gets
  // booked — an empty override map makes both probes read the hotel-wide value.
  const bankHolidayProbe = useMemo(
    () => ({
      bankHolidayStaffFraction: calendar?.bankHolidayStaffFraction ?? 0,
      bankHolidayPremiumMultiplier: calendar?.bankHolidayPremiumMultiplier ?? 0,
      bankHolidayAppliesTo,
      bankHolidayPaidWhenNotWorked,
      bankHolidayCoverageByDepartment: {},
    }),
    [
      calendar?.bankHolidayStaffFraction,
      calendar?.bankHolidayPremiumMultiplier,
      bankHolidayAppliesTo,
      bankHolidayPaidWhenNotWorked,
    ]
  );
  const bankHolidayHourlyDays = bankHolidayCoefficient(bankHolidayProbe, {
    hourlyRate: 1,
    departmentCode: "",
  });
  const bankHolidaySalariedDays = bankHolidayCoefficient(bankHolidayProbe, {
    hourlyRate: 0,
    departmentCode: "",
  });

  return (
    <div className="mx-auto max-w-[1600px] p-6">
      <div className="mb-6">
        <h4 className="mb-1 text-h4 font-bold">
          Budget / Forecast Calendar
        </h4>
        <p className="max-w-[720px] text-body1 text-muted">
          Record public holidays and weekend days per month. Net productive days and
          the yearly totals are calculated for you.
        </p>
      </div>

      {!selectedHotelOu && (
        <Alert severity="info" className="mb-6">
          Select a hotel from the switcher in the top bar to load its calendar.
        </Alert>
      )}

      {error && (
        <Alert severity="error" className="mb-6" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Card className="rounded-xl border border-line">
        <CardContent className="p-6">
          <div className="flex flex-col items-stretch justify-between gap-6 min-[1200px]:flex-row min-[1200px]:items-end">
            {/* Inputs — each labelled, all on one baseline. */}
            <div className="flex items-end gap-5">
              <Field label="Year" hint="The budget year everything plans against — persisted, and shared with the Positions grid.">
                <TextField
                  select
                  size="small"
                  value={year}
                  onChange={(event) => void setBudgetYear(Number(event.target.value))}
                  disabled={!selectedHotelOu}
                  className="w-[132px]"
                  inputClassName={CONTROL_INPUT}
                >
                  {yearOptions(savedYears).map((option) => (
                    <MenuItem key={option} value={option}>
                      <div className="flex w-full items-center gap-2">
                        <span>{option}</span>
                        {savedYears.includes(option) && (
                          <span className="block size-1.5 rounded-full bg-success" />
                        )}
                      </div>
                    </MenuItem>
                  ))}
                </TextField>
              </Field>

              <Field
                label="Weekend days"
                hint="Seeds the Weekends row from the real calendar. Individual months can still be overridden afterwards."
              >
                <ToggleButtonGroup
                  size="small"
                  value={weekendPattern}
                  onChange={handleWeekendPatternChange}
                  disabled={!calendar}
                  aria-label="Weekend days"
                >
                  {WEEKDAY_ORDER.map((day) => {
                    const label = WEEKDAY_LABELS[day];
                    return (
                      <ToggleButton
                        key={label}
                        value={day}
                        aria-label={label}
                        className="p-0 font-semibold"
                        style={{ width: CONTROL_HEIGHT, height: CONTROL_HEIGHT }}
                      >
                        {label[0]}
                      </ToggleButton>
                    );
                  })}
                </ToggleButtonGroup>
              </Field>

            </div>

            {/* Status + actions — same height band as the inputs. */}
            <div className="flex items-center gap-3" style={{ height: CONTROL_HEIGHT }}>
              {totals && (
                <Chip
                  size="small"
                  variant="outlined"
                  color="primary"
                  label={`${totals.netProductiveDays} net productive days`}
                  className="h-7 font-semibold"
                />
              )}
              <Chip
                size="small"
                variant={dirty ? "filled" : "outlined"}
                color={dirty ? "warning" : savedSnapshot ? "success" : "default"}
                label={dirty ? "Unsaved changes" : savedSnapshot ? "Saved" : "Not saved yet"}
                className="h-7 font-semibold"
              />
              <Divider orientation="vertical" flexItem className="my-1" />
              <Button
                variant="outlined"
                startIcon={<RotateCcw />}
                onClick={handleReset}
                disabled={!calendar || !dirty || saving}
                className="px-4"
                style={{ height: CONTROL_HEIGHT }}
              >
                Reset
              </Button>
              <Button
                variant="contained"
                disableElevation
                startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <Save />}
                onClick={handleSave}
                disabled={!calendar || !dirty || saving}
                className="min-w-[108px] px-5"
                style={{ height: CONTROL_HEIGHT }}
              >
                Save
              </Button>
            </div>
          </div>

          <Divider className="my-6" />

          {/* Header + one row per metric, so the grid never scrolls vertically.
              The extra pixels are the grid's own border and header rule. */}
          <div className="w-full" style={{ height: ROW_HEIGHT * (METRIC_ORDER.length + 1) + 3 }}>
            <KGrid
              className="calendar-grid"
              rows={rows}
              columns={columns}
              loading={loading}
              hideFooter
              disableRowSelectionOnClick
              rowHeight={ROW_HEIGHT}
              columnHeaderHeight={ROW_HEIGHT}
              isCellEditable={isCellEditable}
              processRowUpdate={processRowUpdate}
              onProcessRowUpdateError={(err) => {
                console.error("Calendar cell update failed:", err);
                setError("Could not apply that change");
              }}
              initialState={{ pinnedColumns: { left: ["metric"], right: ["total"] } }}
              getCellClassName={(params) => {
                const editable = isCellEditable(params);
                // Editable cells read as inputs (see home.css).
                if (editable && params.colDef.editable) return "calendar-cell--editable";
                return editable || params.field === "metric" ? "" : "calendar-cell--derived";
              }}
              getRowClassName={(params) =>
                params.id === "netProductiveDays" ? "calendar-row--net" : ""
              }
            />
          </div>

          <span className="mt-4 block text-caption text-muted">
            Net Productive Days = Calendar Days − Public Holidays − Weekends. Double-click
            a Public Holidays or Weekends cell to edit it. Public Holidays accept part
            days (e.g. 0.5 for a half-day closure).
          </span>

          {/* ── Bank holiday premium ── */}
          <Divider className="my-6" />

          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="mb-0.5 flex items-center gap-2">
                <h6 className="text-subtitle1 font-bold">
                  Bank holiday premium
                </h6>
                <Chip
                  size="small"
                  label={
                    bankHolidayAppliesTo === "ALL" ? "All staff" : "Hourly staff only"
                  }
                  className="h-5 text-[11px] font-semibold"
                />
              </div>
              <p className="max-w-[640px] text-body2 text-muted">
                Add the cost of the staff who work each public holiday. Set a hotel-wide
                starting point here and refine it per department — or leave it off and
                build the cost yourself with a block.
              </p>
            </div>
            <Switch
              checked={bankHolidayEnabled}
              onChange={(event) => handleToggleBankHoliday(event.target.checked)}
              disabled={!calendar}
              aria-label="Enable bank holiday premium"
            />
          </div>

          <Collapse in={bankHolidayEnabled} unmountOnExit>
            <div className="mt-4 rounded-lg border border-line bg-primary/4 p-4">
              <div className="flex flex-col gap-5 min-[600px]:flex-row min-[600px]:items-start">
                <Field
                  label="Staff working"
                  hint="Share of a position's staff rostered to work a public holiday — the rest have the day off and earn no premium. A 5-day rota in a 7-day operation already puts about 70% of a team on duty on any given day; departments that close on holidays are far lower, which is what the per-department overrides below are for."
                >
                  <TextField
                    type="number"
                    size="small"
                    value={bankHolidayStaffPct}
                    onChange={(event) => handleBankHolidayStaffPct(Number(event.target.value))}
                    inputProps={{ min: 0, max: 100, step: 5 }}
                    endAdornment={<InputAdornment position="end">%</InputAdornment>}
                    className="w-32"
                    inputClassName={CONTROL_INPUT}
                  />
                </Field>

                <Field
                  label="Pay rate"
                  hint="Pay multiplier for a worked holiday — e.g. 1.5× (time and a half) or 2× (double time)."
                >
                  <TextField
                    type="number"
                    size="small"
                    value={bankHolidayMultiplier}
                    onChange={(event) => handleBankHolidayMultiplier(Number(event.target.value))}
                    inputProps={{ min: 0, step: 0.5 }}
                    startAdornment={<InputAdornment position="start">×</InputAdornment>}
                    className="w-[120px]"
                    inputClassName={CONTROL_INPUT}
                  />
                </Field>

                <Field
                  label="Applies to"
                  hint="Hourly pay is calculated on net productive days, which already exclude public holidays — so a worked holiday is entirely additional and is charged at the full pay rate. Salaried pay spreads over the whole year and already covers the day, so including them charges only the uplift over a normal day."
                >
                  <TextField
                    select
                    size="small"
                    value={bankHolidayAppliesTo}
                    onChange={(event) =>
                      handleBankHolidayAppliesTo(event.target.value as BankHolidayAppliesTo)
                    }
                    className="w-[190px]"
                    inputClassName={CONTROL_INPUT}
                  >
                    <MenuItem value="HOURLY">Hourly-paid staff</MenuItem>
                    <MenuItem value="ALL">All staff</MenuItem>
                  </TextField>
                </Field>

                <Field
                  label="Post to account"
                  hint="The GL account the premium is booked to, using each position's own department. Search by description; the account code is stored."
                >
                  <AccountAutocomplete
                    options={accounts}
                    filter={BANK_HOLIDAY_ACCOUNT_FILTER}
                    value={bankHolidayAccount}
                    onChange={handleBankHolidayAccount}
                    placeholder="Search account…"
                    error={bankHolidayAccountMissing}
                    helperText={bankHolidayAccountMissing ? "Add an account to book the cost" : " "}
                    className="w-[220px]"
                  />
                </Field>
              </div>

              <FormControlLabel
                className="mt-3 items-start"
                control={
                  <Switch
                    size="small"
                    checked={bankHolidayPaidWhenNotWorked}
                    onChange={(event) =>
                      handleBankHolidayPaidWhenNotWorked(event.target.checked)
                    }
                    className="mr-2 mt-0.5"
                  />
                }
                label={
                  <div>
                    <p className="text-body2">
                      The holiday is paid even when it is not worked
                    </p>
                    <span className="text-caption text-muted">
                      Hourly pay is calculated on net productive days, so a public holiday
                      is not in base pay at all. Switch this on where the law or the
                      contract pays the day regardless — it adds a normal day&rsquo;s pay
                      for the staff who are off, which the budget would otherwise miss.
                    </span>
                  </div>
                }
              />

              {departments.length === 0 ? (
                <span className="mt-3 block text-caption text-muted">
                  Coverage can be set per department once this hotel&rsquo;s budget file
                  has been pulled — the departments come from the file, not the
                  company-wide chart.
                </span>
              ) : (
                <div className="mt-3">
                  <div className="flex items-center gap-2">
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => setCoverageOpen((open) => !open)}
                    >
                      {coverageOpen ? "Hide" : "Coverage by department"}
                      {bankHolidayOverrideCount > 0 && ` (${bankHolidayOverrideCount})`}
                    </Button>
                    {bankHolidayOverrideCount > 0 && (
                      <Button
                        size="small"
                        variant="text"
                        color="inherit"
                        onClick={handleClearBankHolidayCoverage}
                      >
                        Clear overrides
                      </Button>
                    )}
                  </div>

                  <Collapse in={coverageOpen} unmountOnExit>
                    <span className="mb-2 mt-1 block text-caption text-muted">
                      A hotel does not staff a holiday evenly: Rooms and F&amp;B run close
                      to normal while the back office closes. Leave a department blank to
                      follow the hotel-wide {bankHolidayStaffPct}%.
                    </span>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
                      {coverageRows.map((department) => {
                        const override = bankHolidayCoverage[department.code];
                        return (
                          <div
                            key={department.code}
                            className="flex items-center gap-2"
                          >
                            <p
                              className={cn(
                                "min-w-0 flex-1 truncate text-body2",
                                override === undefined ? "text-muted" : "text-fg"
                              )}
                              title={`${department.code} — ${department.name}`}
                            >
                              {department.name}
                            </p>
                            <TextField
                              type="number"
                              size="small"
                              value={override === undefined ? "" : Math.round(override * 100)}
                              placeholder={String(bankHolidayStaffPct)}
                              onChange={(event) =>
                                handleBankHolidayCoverage(department.code, event.target.value)
                              }
                              inputProps={{
                                min: 0,
                                max: 100,
                                step: 5,
                                "aria-label": `${department.name} coverage`,
                              }}
                              endAdornment={
                                <InputAdornment position="end">%</InputAdornment>
                              }
                              className="w-24"
                              inputClassName={CONTROL_INPUT}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </Collapse>
                </div>
              )}

              <div className="mt-3 flex items-start gap-2">
                <Info size={16} className="mt-[3px] shrink-0 text-primary" />
                <p className="text-body2 text-muted">
                  {bankHolidayHourlyDays > 0 || bankHolidaySalariedDays > 0 ? (
                    <>
                      At {bankHolidayStaffPct}% coverage, each public holiday costs about{" "}
                      <span className="font-bold text-fg">
                        {formatDefault(bankHolidayHourlyDays)} days
                      </span>{" "}
                      of pay per hourly employee
                      {bankHolidayAppliesTo === "ALL" && (
                        <>
                          {" "}and{" "}
                          <span className="font-bold text-fg">
                            {formatDefault(bankHolidaySalariedDays)} days
                          </span>{" "}
                          per salaried employee
                        </>
                      )}
                      {totals && totals.publicHolidays > 0 ? (
                        <>
                          {" "}— roughly{" "}
                          <span className="font-bold text-fg">
                            {formatDefault(bankHolidayHourlyDays * totals.publicHolidays)} days
                          </span>{" "}
                          each across the {totals.publicHolidays} bank holiday
                          {totals.publicHolidays === 1 ? "" : "s"} recorded this year.
                        </>
                      ) : (
                        <>. Record public holidays in the grid above to see the yearly cost.</>
                      )}
                      {bankHolidayOverrideCount > 0 && (
                        <>
                          {" "}
                          {bankHolidayOverrideCount} department
                          {bankHolidayOverrideCount === 1 ? " is" : "s are"} priced at their
                          own coverage.
                        </>
                      )}
                    </>
                  ) : (
                    "Set a staff share and pay rate above to price the premium."
                  )}
                </p>
              </div>
            </div>
          </Collapse>

          {/* ── Safe defaults for new positions ── */}
          <Divider className="my-6" />

          <div className="flex flex-col items-stretch justify-between gap-4 min-[900px]:flex-row min-[900px]:items-end">
            <div>
              <h6 className="text-subtitle1 font-bold">
                Safe defaults for new positions
              </h6>
              <p className="max-w-[640px] text-body2 text-muted">
                These seed each new position's Contract columns (Yearly Days, Days Off,
                Public Holidays, Daily Hours) on the Positions tab. Linked values follow
                the calendar above; unlink any to pin your own. Rows stay independent once
                created.
              </p>
            </div>
            <div className="flex items-start gap-4">
              <Field
                label="Contract week"
                hint="What a full-time contract says, in hours. Sets the Daily Hours default for new positions (÷ 5) and is the yardstick every position's FTE is measured against. Not posted — the effective week beside it is."
              >
                <TextField
                  type="number"
                  size="small"
                  value={defaults?.weeklyHours ?? ""}
                  disabled={!defaults}
                  onChange={(event) => handleWeeklyHoursChange(Number(event.target.value))}
                  inputProps={{ min: 0 }}
                  className="w-[132px]"
                  inputClassName={CONTROL_INPUT}
                />
              </Field>
              {/* Derived, never typed: the contract week over the days a
                  full-timer actually works once the roster's average vacation
                  and the public holidays are out. This is what posts to the
                  budget and what every FTE-from-hours line divides by, so the
                  field says where it goes and whether the last run posted it. */}
              <Field
                label="Effective week (posted)"
                hint="The contract week scaled by the days a full-timer actually works: (productive days − the positions' average vacation) × daily hours ÷ 52. Reports read FTE as hours ÷ (this × 52), so a full-timer on the average entitlement is 1.00 FTE on the ledger, exactly as on the Positions grid."
              >
                <TextField
                  size="small"
                  value={effectiveWeek ? effectiveWeek.effectiveWeek.toFixed(2) : "—"}
                  readOnly
                  className="w-[132px]"
                  inputClassName={cn(CONTROL_INPUT, "font-bold text-muted")}
                />
              </Field>
            </div>
          </div>
          <span
            className={cn(
              "mt-2 block text-caption",
              effectiveWeekStatus.tone === "warning"
                ? "text-warning"
                : effectiveWeekStatus.tone === "success"
                  ? "text-success"
                  : "text-muted"
            )}
          >
            Effective week reports to {WEEKLY_HOURS_STAT_DEPARTMENT} / {WEEKLY_HOURS_STAT_ACCOUNT} in January.{" "}
            {effectiveWeekStatus.text}
          </span>
          {effectiveWeek && (
            <span className="block text-caption text-muted">
              Working: {describeEffectiveWeek(effectiveWeek)}
            </span>
          )}

          <div className="mt-4 flex flex-wrap gap-4">
            {resolvedDefaults &&
              DEFAULT_KEYS.map((key) => (
                <DefaultCell
                  key={key}
                  label={DEFAULT_LABELS[key]}
                  value={resolvedDefaults.fields[key].value}
                  linked={resolvedDefaults.fields[key].linked}
                  disabled={!defaults}
                  onToggleLink={() => handleToggleLink(key)}
                  onValueChange={(value) => handleDefaultValueChange(key, value)}
                />
              ))}
          </div>
        </CardContent>
      </Card>

      {/* Below the inputs, not above them: the calendar is why the page exists. */}
      <BetaNotice />
    </div>
  );
}
