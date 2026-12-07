/**
 * BlockDialog — add or edit a block (the positions grid's calculation bands).
 *
 * Create runs two steps inside one dialog: pick a block type from the palette
 * tiles, then fill the type's config form. Edit opens straight on the form
 * (the type is fixed once created — the stored inputs depend on it). The
 * language is finance-director-first: "Same account for every row", "Apply
 * merit increase", "Calculation only — not included in output".
 *
 * Step one has two tabs. "Build your own" is the type palette. "Ready-made" is
 * a catalogue of named starting points (Pension, Overtime, the country social
 * security schemes) that insert ORDINARY blocks with the fiddly parts already
 * chosen — nothing about them is special once inserted, which is why the pane's
 * copy leads with that. Statutory rows are the exception to one-click insert:
 * they open the scheme dialog pre-filled so someone reads the rates first.
 */

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Award,
  Bus,
  Calculator,
  CalendarDays,
  CircleDollarSign,
  ClockPlus,
  Gift,
  GraduationCap,
  Grid3x3,
  Hospital,
  House,
  IdCard,
  Landmark,
  Percent,
  PiggyBank,
  Plus,
  Shirt,
  Sigma,
  Trash2,
  Users,
  Utensils,
  Wallet,
} from "lucide-react";
import {
  Button,
  ButtonBase,
  Checkbox,
  Chip,
  Combobox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  ListSubheader,
  MenuItem,
  Paper,
  Switch,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  cn,
  iconSize,
} from "@/components/ui";
import {
  BLOCK_COMBINE_OPS,
  BLOCK_COMBINE_OP_META,
  BLOCK_SPREAD_META,
  BlockBaseRef,
  BlockCombineOp,
  BlockDepartmentMode,
  BlockDto,
  BlockInput,
  BlockSpread,
  BlockType,
  POOL_MONTHS,
  POOL_SPREAD_BASES,
  POOL_SPREAD_BASE_META,
  POOL_WEIGHT_MAX,
  PoolEligibilityMode,
  PoolSource,
  PoolSpreadBase,
} from "../../shared/blocks/ipc";
import {
  BLOCK_PRESETS,
  BLOCK_PRESET_GROUP_LABELS,
  BlockPreset,
  BlockPresetGroup,
  BlockPresetStep,
} from "../../shared/blocks/presets";
import {
  SS_COUNTRY_PRESETS,
  SS_PRESET_DISCLAIMER,
  SsCountryPreset,
} from "../../shared/socialSecurity/presets";
import { JOB_TYPE_OPTIONS } from "../../shared/positions/fieldSeed";
import type { FieldCatalog } from "../../shared/positions/fields";
import {
  formatMonthRanges,
  isWeekendDay,
  toggleWeekendDay,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
} from "../../shared/calendar";
import {
  RateRuleTerm,
  RateRulesConfig,
  operatorNeedsValue,
} from "../../shared/blocks/rateRules";
import {
  AccountOption,
  DepartmentOption,
} from "../../shared/mappingTables/types";
import AccountAutocomplete from "../common/AccountAutocomplete";
import DepartmentAutocomplete from "../common/DepartmentAutocomplete";
import BlockAccountSection from "./BlockAccountSection";
import FieldConditionPicker from "./FieldConditionPicker";

export interface BlockDialogProps {
  open: boolean;
  /** Null = create (starts on the type palette); a block = edit its config. */
  block: BlockDto | null;
  /** Existing blocks — the "multiply another block" base options. */
  blocks: BlockDto[];
  /** KPI drivers for the KPI base options. */
  kpiDrivers: Array<{ id: string; label: string }>;
  /** Field catalog — the rate-rules condition picker offers position fields
   *  (including user columns) from it. Null while loading: the rules editor
   *  still works, the field menu just lists only the built-in sources. */
  catalog?: FieldCatalog | null;
  /** Synced account cache for the account pickers; empty = free-text entry. */
  accounts: AccountOption[];
  /** Department reference data for a pooled block's eligibility rule. */
  departments?: DepartmentOption[];
  saving?: boolean;
  onClose: () => void;
  onSave: (input: BlockInput) => void;
  /** Edit mode only — soft delete (page shows the undo snackbar). */
  onDelete?: (block: BlockDto) => void;
  /** Palette picked "Social Security / NI" — the parent opens the scheme dialog
   *  (rich brackets/caps/base config) instead of the generic block form. A
   *  country preset seeds that dialog's bands, caps and account. */
  onPickSocialSecurity?: (preset?: SsCountryPreset) => void;
  /** Ready-made tab picked a block preset — the parent inserts its blocks. */
  onApplyPreset?: (presetId: string) => void;
}

/** A fresh, deliberately incomplete condition — the pickers fill it in. The
 *  seeded field is the first "Position" entry so the row renders ready to use. */
const NEW_RULE_TERM = (): RateRuleTerm => ({
  source: { kind: "FIELD", fieldKey: "departmentCode", dataType: "TEXT" },
  op: "EQ",
  value: undefined,
});

/** The outcome select's sentinel for "type a number" (vs a block id). */
const NUMBER_OUTCOME = "__number__";

/** Block spread options, grouped for the dropdown's subheaders. */
const SPREAD_GROUPS: Record<
  "byTime" | "byWeekday" | "byCurve",
  readonly BlockSpread[]
> = {
  byTime: ["ACTIVE_MONTHS", "DAYS"],
  byWeekday: ["WEEKDAYS"],
  byCurve: [
    "WEIGHTED_BASE",
    "VACATION_PATTERN",
    "WEIGHTED_HOURS_WORKED",
    "WEIGHTED_HOURS_PAID",
    "WEIGHTED_FTE",
  ],
};

/**
 * FLAT_MONTHLY hint overrides. Load-bearing copy: for a fixed block the spread
 * choice changes what the typed amount MEANS (per month / a yearly total / per
 * occurrence), so each hint must say the unit out loud. COUNT_RATE keeps the
 * generic BLOCK_SPREAD_META wording, whose figures are always yearly.
 */
const FLAT_MONTHLY_SPREAD_HINTS: Partial<Record<BlockSpread, string>> = {
  ACTIVE_MONTHS:
    "The amount is booked each month the position is active — amount PER MONTH, the classic fixed block.",
  DAYS: "The amount becomes a YEARLY total, spread by working days — longer months carry more.",
  VACATION_PATTERN:
    "The amount becomes a YEARLY total, following the position's vacation weights.",
  WEEKDAYS:
    "The amount is booked once PER SELECTED WEEKDAY — a month with five Fridays books five times the amount.",
  WEIGHTED_BASE:
    "The amount becomes a YEARLY total, spread like the monthly base-salary curve.",
  WEIGHTED_HOURS_WORKED:
    "The amount becomes a YEARLY total, spread like hours actually at work.",
  WEIGHTED_HOURS_PAID:
    "The amount becomes a YEARLY total, spread like hours paid, vacation included.",
  WEIGHTED_FTE:
    "The amount becomes a YEARLY total, spread like the full-time-equivalent curve.",
};

const TYPE_TILES: Array<{
  type: BlockType;
  title: string;
  blurb: string;
  icon: React.ReactNode;
}> = [
  {
    type: "MULTIPLIER",
    title: "Multiplier of…",
    blurb: "Each row enters a multiplier against a base — salary, another block, hours, days or vacation cost. 0.1 = 10% of salary.",
    icon: <Percent />,
  },
  {
    type: "FLAT_MONTHLY",
    title: "Fixed monthly amount",
    blurb: "Each row enters one amount booked every working month. Total = amount × working months.",
    icon: <CircleDollarSign />,
  },
  {
    type: "COUNT_RATE",
    title: "Count × Rate",
    blurb: "Each row enters a count and a rate. Cost goes to one account, the count itself to a statistics account.",
    icon: <Grid3x3 />,
  },
  {
    type: "CUSTOM_MONTHLY",
    title: "Custom monthly amounts",
    blurb: "Each row types an amount for each of the twelve months — full manual control of the spread.",
    icon: <CalendarDays />,
  },
  {
    type: "SOCIAL_SECURITY",
    title: "Social Security / NI",
    blurb: "An employer contribution (NI, pension, levy…) charged as progressive rate bands over a contributory base you choose. One column per scheme.",
    icon: <Landmark />,
  },
  {
    type: "POOL_SPREAD",
    title: "Shared pool",
    blurb: "One pot — a KPI or a typed amount — divided among the positions that earn it. Gratuities, service charge, a bonus fund.",
    icon: <Users />,
  },
];

/** Short type wording for a preset step that is not a multiplier. */
const TYPE_SHAPE: Record<BlockType, string> = {
  MULTIPLIER: "Multiplier",
  FLAT_MONTHLY: "One amount each month",
  COUNT_RATE: "Count × rate",
  CUSTOM_MONTHLY: "Twelve monthly amounts",
  SOCIAL_SECURITY: "Rate bands",
  POOL_SPREAD: "Shared pot",
};

/**
 * One icon per preset. Keyed by id rather than group so the list scans as a
 * set of recognizable things rather than four repeated glyphs.
 */
const PRESET_ICONS: Record<string, React.ReactNode> = {
  pension: <PiggyBank />,
  overtime: <ClockPlus />,
  bonus: <Award />,
  thirteenthMonth: <Gift />,
  servicePool: <Users />,
  agencyLabour: <IdCard />,
  housing: <House />,
  transport: <Bus />,
  dutyMeals: <Utensils />,
  uniform: <Shirt />,
  medical: <Hospital />,
  eosGratuity: <Wallet />,
  trainingLevy: <GraduationCap />,
  costPerHour: <Calculator />,
};

/** The order the Ready-made tab's sections appear in. */
const PRESET_GROUP_ORDER: readonly BlockPresetGroup[] = [
  "PAY",
  "ALLOWANCE",
  "STATUTORY",
  "RATIO",
];

const MONTH_LABELS = Array.from({ length: POOL_MONTHS }, (_unused, m) =>
  new Date(2000, m, 1).toLocaleString("en", { month: "short" })
);

const JOB_TYPE_CODES = JOB_TYPE_OPTIONS.map((option) => option.value);

/**
 * Encode a base ref as a stable Select value. A composite's contents change as
 * the user ticks boxes, so it collapses to a sentinel — the Select only picks
 * the KIND, and the checkbox list below it owns the members.
 */
const COMPOSITE_OPTION = "COMPOSITE";
function baseValue(base: BlockBaseRef | undefined): string {
  if (!base) return "";
  if (base.kind === "COMPOSITE") return COMPOSITE_OPTION;
  if (base.kind === "COMBINE") return COMBINE_OPTION;
  return JSON.stringify(base);
}

/** A composite with nothing ticked multiplies against zero — treat as unset. */
function isEmptyComposite(base: BlockBaseRef | undefined): boolean {
  return (
    base?.kind === "COMPOSITE" &&
    !base.includeBaseSalary &&
    base.blockIds.length === 0
  );
}

/** Sentinel for the compound option — its sides live in the editor below. */
const COMBINE_OPTION = "COMBINE";

/** A compound needs both sides chosen before it means anything. */
function isIncompleteCombine(base: BlockBaseRef | undefined): boolean {
  return base?.kind === "COMBINE" && (!base.left || !base.right);
}

const CALENDAR_LABELS: Record<
  Extract<BlockBaseRef, { kind: "CALENDAR" }>["series"],
  string
> = {
  PAY_DAYS: "Working days",
  REAL_DAYS: "Productive days",
  HOLIDAY_DAYS: "Public holidays",
};

const SERVICE_LABELS: Record<
  Extract<BlockBaseRef, { kind: "SERVICE" }>["mode"],
  string
> = {
  MONTH: "Service days",
  TOTAL: "Total service days",
};

const STAT_LABELS: Record<
  Extract<BlockBaseRef, { kind: "STAT" }>["stat"],
  string
> = {
  HOURS: "Hours worked",
  HOURS_PAID: "Hours paid",
  HEADCOUNT: "Headcount",
  FTE: "FTE",
};

/**
 * The plain base options, in menu order. One source for the main picker, the
 * compound's two side pickers, and the closed field's read-out — the three
 * would otherwise drift apart every time a base kind is added.
 */
const SALARY_BASES: Array<{ base: BlockBaseRef; label: string }> = [
  { base: { kind: "BASE_SALARY" }, label: "Basic salary (gross)" },
  { base: { kind: "VACATION" }, label: "Vacation cost" },
  { base: { kind: "ACCRUAL" }, label: "Vacation accrual" },
];

const DAY_HOUR_BASES: Array<{ base: BlockBaseRef; label: string }> = [
  { base: { kind: "CALENDAR", series: "PAY_DAYS" }, label: "Working days in month" },
  { base: { kind: "CALENDAR", series: "REAL_DAYS" }, label: "Productive days in month" },
  { base: { kind: "CALENDAR", series: "HOLIDAY_DAYS" }, label: "Public holidays in month" },
  { base: { kind: "STAT", stat: "HOURS" }, label: "Hours worked" },
  { base: { kind: "STAT", stat: "HOURS_PAID" }, label: "Hours paid" },
  { base: { kind: "STAT", stat: "FTE" }, label: "FTE" },
  // Length of service, from the row's Hiring Date. Calendar days, not worked
  // days — indemnity/end-of-service accruals are written against service.
  { base: { kind: "SERVICE", mode: "MONTH" }, label: "Service days in month" },
  { base: { kind: "SERVICE", mode: "TOTAL" }, label: "Total service days to date" },
];

/** Encoded value -> the menu's own wording, for the closed field. */
const SIMPLE_BASE_LABELS = new Map(
  [...SALARY_BASES, ...DAY_HOUR_BASES].map(
    (option) => [JSON.stringify(option.base), option.label] as const
  )
);

interface BaseNames {
  blocks: Map<string, string>;
  kpis: Map<string, string>;
}

/**
 * Short human wording for a base ref. The two builder bases have no fixed
 * label — what they mean is whatever the user assembled — so this is what the
 * closed dropdown and the builders' formula line both read out.
 */
function describeBase(base: BlockBaseRef | undefined, names: BaseNames): string {
  if (!base) return "…";
  switch (base.kind) {
    case "BASE_SALARY":
      return "Basic salary";
    case "VACATION":
      return "Vacation cost";
    case "ACCRUAL":
      return "Vacation accrual";
    case "CALENDAR":
      return CALENDAR_LABELS[base.series];
    case "SERVICE":
      return SERVICE_LABELS[base.mode];
    case "STAT":
      return STAT_LABELS[base.stat];
    case "BLOCK":
      return names.blocks.get(base.blockId) ?? "a block";
    case "KPI":
      return names.kpis.get(base.kpiDriverId) ?? "a KPI";
    case "COMPOSITE": {
      const parts = [
        ...(base.includeBaseSalary ? ["Basic salary"] : []),
        ...base.blockIds.map((id) => names.blocks.get(id) ?? "a block"),
      ];
      return parts.length > 0 ? parts.join(" + ") : "nothing ticked yet";
    }
    case "COMBINE":
      return `${describeBase(base.left, names)} ${
        BLOCK_COMBINE_OP_META[base.op].symbol
      } ${describeBase(base.right, names)}`;
  }
}

/**
 * The composite/compound rows are a different kind of answer from the rest of
 * the base menu: every other option IS the base, these two open a builder that
 * makes one. They lead the menu as cards — tinted, bordered, two lines, with
 * the shape of the formula they produce — so it reads as "build a base, or pick
 * a ready-made one" rather than as eleven equal-weight lines.
 */
const BUILDER_ITEM_CLASS =
  "mx-2 my-1 w-auto items-start whitespace-normal rounded-md border border-solid border-primary/35 bg-primary/5 px-2.5 py-2 hover:border-primary hover:bg-primary/12 data-[highlighted]:border-primary data-[highlighted]:bg-primary/12 data-[selected]:border-primary data-[selected]:bg-primary/16!";

/** The 18px chips used as tags on the builder rows and the preset cards. */
const TAG_CHIP_CLASS = "h-[18px] [&>span]:px-1.5 [&>span]:text-[10.5px]";

function BuilderItemBody({
  icon,
  title,
  shape,
  blurb,
}: {
  icon: React.ReactNode;
  title: string;
  shape: string;
  blurb: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <div className="mt-0.5 flex text-primary">{icon}</div>
      {/* A menu's paper is sized to its widest item's max-content, so an
          unbounded blurb would stretch the whole dropdown and leave every
          short option swimming in white space. Capping the text column wraps
          it to two or three lines and keeps the popup at the field's width. */}
      <div className="min-w-0 max-w-[232px] min-[600px]:max-w-[336px]">
        <div className="flex items-center gap-1.5">
          <span className="text-subtitle2">{title}</span>
          <Chip
            label={shape}
            size="small"
            color="primary"
            variant="outlined"
            className={cn(TAG_CHIP_CLASS, "font-mono")}
          />
        </div>
        <span className="block text-caption leading-[1.4] text-muted">{blurb}</span>
      </div>
    </div>
  );
}

/** The tinted, accented frame the two builders' editors sit in. */
const BUILDER_PANEL_CLASS =
  "rounded-md border border-solid border-primary/30 border-l-[3px] border-l-primary bg-primary/4 p-3.5";

/** "= multiplier × (Basic salary ÷ Hours worked)" — what the builder built. */
function FormulaLine({ text, error }: { text: string; error?: boolean }) {
  return (
    <div
      className={cn(
        "overflow-x-auto whitespace-nowrap rounded border border-solid bg-paper px-2.5 py-1.5 font-mono text-[12.5px] leading-[1.5]",
        error ? "border-error text-error" : "border-line text-fg"
      )}
    >
      <span className="mr-2 text-disabled">=</span>
      {text}
    </div>
  );
}

/**
 * A preset's steps reference each other as `$key`, so the describeBase lookup
 * is keyed the same way — the card reads "Overtime Hours × Overtime Hourly
 * Rate" rather than "$otHours × $otRate".
 */
function presetBaseNames(preset: BlockPreset): BaseNames {
  return {
    blocks: new Map(
      preset.steps.map((step) => [`$${step.key}`, step.block.label] as const)
    ),
    kpis: new Map(),
  };
}

/** What a single preset step will produce, in the base picker's own wording. */
function describeStep(step: BlockPresetStep, names: BaseNames): string {
  return step.block.blockType === "MULTIPLIER"
    ? describeBase(step.block.base, names)
    : TYPE_SHAPE[step.block.blockType];
}

/** The account chip on a preset row, or the honest absence of one. */
function AccountTag({ code }: { code: string }) {
  return code ? (
    <Chip
      label={code}
      size="small"
      variant="outlined"
      className={cn(TAG_CHIP_CLASS, "font-mono")}
    />
  ) : (
    <span className="text-[10.5px] leading-[1.66] tracking-[0.03333em] text-disabled">no account</span>
  );
}

/** The shared frame for every row in the Ready-made tab. */
const PRESET_CARD_CLASS =
  "flex w-full flex-col items-stretch gap-1.5 rounded-lg border border-solid border-line p-3.5 text-left hover:border-primary hover:bg-hover disabled:opacity-50";

/**
 * One ready-made block preset. Every block it will create is listed, with its
 * shape and its account — a three-block Overtime should never arrive as a
 * surprise, since clicking inserts it there and then.
 */
function BlockPresetCard({
  preset,
  disabled,
  onPick,
}: {
  preset: BlockPreset;
  disabled?: boolean;
  onPick: () => void;
}) {
  const names = presetBaseNames(preset);
  const multi = preset.steps.length > 1;
  return (
    <ButtonBase disabled={disabled} onClick={onPick} className={PRESET_CARD_CLASS}>
      <div className="flex items-center gap-2">
        <div className="flex text-primary">
          {PRESET_ICONS[preset.id] ?? <Sigma />}
        </div>
        <span className="text-subtitle2">{preset.title}</span>
        <div className="flex-1" />
        {multi && (
          <Chip
            label={`${preset.steps.length} blocks`}
            size="small"
            color="primary"
            variant="outlined"
            className={TAG_CHIP_CLASS}
          />
        )}
      </div>
      <span className="text-caption leading-[1.4] text-muted">{preset.blurb}</span>
      <div className="mt-0.5 flex flex-col gap-0.5">
        {preset.steps.map((step, index) => (
          <div key={step.key} className="flex min-w-0 items-center gap-2">
            {multi && (
              <span className="font-mono text-[10.5px] leading-[1.66] tracking-[0.03333em] text-disabled">
                {index + 1}.
              </span>
            )}
            <span className="truncate font-mono text-[11px] leading-[1.66] tracking-[0.03333em]">
              {multi ? `${step.block.label} — ` : ""}
              {describeStep(step, names)}
            </span>
            <div className="flex-1" />
            <AccountTag code={step.block.accountCode} />
          </div>
        ))}
      </div>
    </ButtonBase>
  );
}

/**
 * One statutory scheme. Unlike a block preset this does NOT insert on click —
 * it opens the scheme dialog pre-filled, because the rates are jurisdiction and
 * year specific and somebody has to look at them before they reach a budget.
 */
function SsPresetCard({
  preset,
  disabled,
  onPick,
}: {
  preset: SsCountryPreset;
  disabled?: boolean;
  onPick: () => void;
}) {
  const top = preset.scheme.brackets[preset.scheme.brackets.length - 1];
  return (
    <ButtonBase disabled={disabled} onClick={onPick} className={PRESET_CARD_CLASS}>
      <div className="flex items-center gap-2">
        <div className="flex text-[18px] leading-none">{preset.flag}</div>
        <span className="text-subtitle2">{preset.title}</span>
        <div className="flex-1" />
        <Chip
          label={`${(top.rate * 100).toFixed(2).replace(/\.?0+$/, "")}%`}
          size="small"
          color="primary"
          variant="outlined"
          className={cn(TAG_CHIP_CLASS, "font-mono")}
        />
      </div>
      <span className="text-caption leading-[1.4] text-muted">{preset.blurb}</span>
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] leading-[1.66] tracking-[0.03333em] text-disabled">
          Opens the scheme settings — check the rates, then save.
        </span>
        <div className="flex-1" />
        <AccountTag code={preset.defaultAccountCode} />
      </div>
    </ButtonBase>
  );
}

/**
 * The "Build your own" tab — one tile per block type. Social Security is the
 * odd one out: it hands off to the scheme dialog rather than the generic form,
 * because its config is brackets and caps rather than a base and a rate.
 */
function TypePalette({
  onPickType,
  onPickSocialSecurity,
}: {
  onPickType: (type: BlockType) => void;
  onPickSocialSecurity?: (preset?: SsCountryPreset) => void;
}) {
  return (
    <>
      <p className="text-body2 text-muted">
        A block adds a set of columns to the positions grid and generates a cost
        or statistics line for every position.
      </p>
      <div className="grid grid-cols-1 gap-3 min-[600px]:grid-cols-2">
        {TYPE_TILES.map((tile) => (
          <ButtonBase
            key={tile.type}
            onClick={() =>
              tile.type === "SOCIAL_SECURITY"
                ? onPickSocialSecurity?.()
                : onPickType(tile.type)
            }
            className="flex flex-col items-start gap-1.5 rounded-lg border border-solid border-line p-3.5 text-left hover:border-primary hover:bg-hover"
          >
            <div className="flex items-center gap-2">
              <div className="flex text-primary">{tile.icon}</div>
              <span className="text-subtitle2">{tile.title}</span>
            </div>
            <span className="text-caption text-muted">{tile.blurb}</span>
          </ButtonBase>
        ))}
      </div>
    </>
  );
}

/** Section heading inside the Ready-made tab. */
function PresetSectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <span className="block text-overline leading-[2] tracking-[0.8px] text-muted">
      {children}
    </span>
  );
}

/**
 * The "Ready-made" tab. Block presets insert on click; the statutory rows hand
 * off to the scheme dialog instead. Grouped so the list reads as a small
 * catalogue rather than eighteen equal-weight rows.
 */
function ReadyMadePane({
  disabled,
  onApplyPreset,
  onPickSocialSecurity,
}: {
  disabled?: boolean;
  onApplyPreset?: (presetId: string) => void;
  onPickSocialSecurity?: (preset?: SsCountryPreset) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body2 text-muted">
        These create ordinary blocks with the fiddly parts already chosen. Change
        the name, the account or anything else with the cog afterwards — and type
        each position&apos;s own figures into the columns they add.
      </p>

      {PRESET_GROUP_ORDER.map((group) => {
        const presets = BLOCK_PRESETS.filter((preset) => preset.group === group);
        const statutory = group === "STATUTORY";
        if (presets.length === 0 && !statutory) return null;
        return (
          <div key={group} className="flex flex-col gap-1.5">
            <PresetSectionTitle>
              {BLOCK_PRESET_GROUP_LABELS[group]}
            </PresetSectionTitle>
            {presets.map((preset) => (
              <BlockPresetCard
                key={preset.id}
                preset={preset}
                disabled={disabled}
                onPick={() => onApplyPreset?.(preset.id)}
              />
            ))}
            {statutory && (
              <>
                <span className="block pt-1 text-caption leading-[1.4] text-warning">
                  {SS_PRESET_DISCLAIMER}
                </span>
                {SS_COUNTRY_PRESETS.map((preset) => (
                  <SsPresetCard
                    key={preset.id}
                    preset={preset}
                    disabled={disabled}
                    onPick={() => onPickSocialSecurity?.(preset)}
                  />
                ))}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * One side of a compound base. Deliberately a narrower menu than the top-level
 * base picker: no KPI (it compiles to a different engine path and cannot act as
 * a base series) and no composite/compound (the members would need their own
 * nested editor, and the VM holds only one saved operand).
 */
function CombineSideSelect({
  label,
  value,
  onChange,
  blockOptions,
}: {
  label: string;
  value: BlockBaseRef | undefined;
  onChange: (next: BlockBaseRef) => void;
  blockOptions: BlockDto[];
}) {
  return (
    <TextField
      select
      label={label}
      value={value ? JSON.stringify(value) : ""}
      onChange={(event) => onChange(JSON.parse(event.target.value) as BlockBaseRef)}
      error={!value}
      size="small"
      fullWidth
    >
      <ListSubheader>Salary</ListSubheader>
      {SALARY_BASES.map((option) => (
        <MenuItem key={option.label} value={JSON.stringify(option.base)}>
          {option.label}
        </MenuItem>
      ))}
      <ListSubheader>Days &amp; hours</ListSubheader>
      {DAY_HOUR_BASES.map((option) => (
        <MenuItem key={option.label} value={JSON.stringify(option.base)}>
          {option.label}
        </MenuItem>
      ))}
      {blockOptions.length > 0 && <ListSubheader>Your blocks</ListSubheader>}
      {blockOptions.map((candidate) => (
        <MenuItem
          key={candidate.id}
          value={JSON.stringify({ kind: "BLOCK", blockId: candidate.id })}
        >
          {candidate.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

export default function BlockDialog({
  open,
  block,
  blocks,
  kpiDrivers,
  catalog,
  accounts,
  departments = [],
  saving,
  onClose,
  onSave,
  onDelete,
  onPickSocialSecurity,
  onApplyPreset,
}: BlockDialogProps) {
  const isEdit = !!block;
  const [type, setType] = useState<BlockType | null>(null);
  // Step one only: 0 = the type palette, 1 = the ready-made catalogue.
  const [paletteTab, setPaletteTab] = useState(0);
  const [label, setLabel] = useState("");
  const [accountCode, setAccountCode] = useState("");
  const [accountLocked, setAccountLocked] = useState(true);
  // Follow another block / a position column instead of typing an account.
  const [accountSource, setAccountSource] = useState<BlockInput["accountSource"]>(undefined);
  const [statsAccountCode, setStatsAccountCode] = useState("");
  const [base, setBase] = useState<BlockBaseRef | undefined>(undefined);
  // Compound-base options; ignored for every other base kind.
  const [useRowRate, setUseRowRate] = useState(true);
  const [ratioNoHeadcount, setRatioNoHeadcount] = useState(false);
  // MULTIPLIER rate source: typed per row, or derived from if/then rules.
  // Rule rates are held as TEXT so a half-typed "0.0" survives the keystroke
  // (the poolAmounts precedent); parsed once on save.
  const [rateMode, setRateMode] = useState<"ROW" | "RULES">("ROW");
  const [ruleDrafts, setRuleDrafts] = useState<
    Array<{ when: RateRuleTerm[]; rate: string; rateBlockId?: string }>
  >([]);
  const [otherwiseRate, setOtherwiseRate] = useState("0");
  const [otherwiseBlockId, setOtherwiseBlockId] = useState<string | undefined>(undefined);
  // MULTIPLIER booking: spread with the base as usual, land the whole yearly
  // figure in chosen months (13th-month salary), or book the month-on-month
  // movement of the result (a provision charge).
  const [collapseMode, setCollapseMode] = useState<"SPREAD" | "MONTHS" | "MOVEMENT">(
    "SPREAD"
  );
  const [collapseMonths, setCollapseMonths] = useState<number[]>([]);
  // MOVEMENT only: the opening balance worked out from last year (the
  // default) or typed per row.
  const [autoOpening, setAutoOpening] = useState(true);
  const [spread, setSpread] = useState<BlockSpread>("ACTIVE_MONTHS");
  // WEEKDAYS spread only: 7-bit Sunday-first mask (calendar.ts convention).
  const [weekdayMask, setWeekdayMask] = useState(0);
  const [increaseAware, setIncreaseAware] = useState(false);
  // Where the cost books. The control is MULTIPLIER-only, but the STATE is
  // seeded and submitted for every type: a FIXED block created by an importer
  // or arriving from a sync peer must survive a trip through this dialog.
  const [departmentMode, setDepartmentMode] =
    useState<BlockDepartmentMode>("POSITION");
  const [fixedDepartment, setFixedDepartment] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // Pooled-block config.
  const [poolSource, setPoolSource] = useState<PoolSource>("KPI");
  const [poolKpiDriverId, setPoolKpiDriverId] = useState("");
  // Held as text so a half-typed "1200." survives the keystroke.
  const [poolAmounts, setPoolAmounts] = useState<string[]>(
    Array(POOL_MONTHS).fill("")
  );
  const [poolSpreadBase, setPoolSpreadBase] =
    useState<PoolSpreadBase>("HEADCOUNT");
  const [poolEligibilityMode, setPoolEligibilityMode] =
    useState<PoolEligibilityMode>("MANUAL");
  const [poolDepartments, setPoolDepartments] = useState<string[]>([]);
  const [poolJobTypes, setPoolJobTypes] = useState<string[]>([]);
  // Classification -> share weight, as text for the same half-typed reason.
  // Absent or blank means one whole share; only the exceptions are stored.
  const [poolWeights, setPoolWeights] = useState<Record<string, string>>({});

  // Seed the form each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setType(block?.blockType ?? null);
    setPaletteTab(0);
    setLabel(block?.label ?? "");
    setAccountCode(block?.accountCode ?? "");
    setAccountLocked(block?.accountLocked ?? true);
    setAccountSource(block?.accountSource);
    setStatsAccountCode(block?.statsAccountCode ?? "");
    setBase(block?.base);
    setRateMode(block?.rateRules ? "RULES" : "ROW");
    setRuleDrafts(
      (block?.rateRules?.rules ?? []).map((rule) => ({
        when: rule.when,
        rate: String(rule.rate),
        rateBlockId: rule.rateBlockId,
      }))
    );
    setOtherwiseRate(String(block?.rateRules?.otherwise ?? 0));
    setOtherwiseBlockId(block?.rateRules?.otherwiseBlockId);
    setCollapseMode(
      block?.movement ? "MOVEMENT" : block?.collapseMonths?.length ? "MONTHS" : "SPREAD"
    );
    setCollapseMonths(block?.collapseMonths ?? []);
    setAutoOpening(block?.autoOpeningBalance ?? true);
    setUseRowRate(block?.useRowRate ?? true);
    setRatioNoHeadcount(
      block?.ratioNoHeadcount ??
        (block?.base?.kind === "COMBINE" && block.base.op === "DIV")
    );
    setSpread(block?.spread ?? "ACTIVE_MONTHS");
    setWeekdayMask(block?.weekdayMask ?? 0);
    setIncreaseAware(block?.increaseAware ?? false);
    setDepartmentMode(block?.departmentMode ?? "POSITION");
    setFixedDepartment(block?.fixedDepartment ?? "");
    setConfirmingDelete(false);
    setPoolSource(block?.poolSource ?? "KPI");
    setPoolKpiDriverId(block?.poolKpiDriverId ?? "");
    setPoolAmounts(
      Array.from({ length: POOL_MONTHS }, (_unused, m) => {
        const amount = block?.poolMonthlyAmounts?.[m];
        return typeof amount === "number" && amount !== 0 ? String(amount) : "";
      })
    );
    setPoolSpreadBase(block?.poolSpreadBase ?? "HEADCOUNT");
    setPoolEligibilityMode(block?.poolEligibilityMode ?? "MANUAL");
    setPoolDepartments(block?.poolDepartments ?? []);
    setPoolJobTypes(block?.poolJobTypes ?? []);
    setPoolWeights(
      Object.fromEntries(
        Object.entries(block?.poolJobTypeWeights ?? {}).map(([code, weight]) => [
          code,
          String(weight),
        ])
      )
    );
  }, [open, block]);

  const baseOptions = useMemo(() => {
    const blockOptions = blocks.filter((candidate) => candidate.id !== block?.id);
    return { blockOptions, kpiDrivers };
  }, [blocks, block, kpiDrivers]);

  // Lookup for describeBase — the closed dropdown and the builders' formula
  // line read block/KPI names out of here.
  const baseNames = useMemo<BaseNames>(
    () => ({
      blocks: new Map(blocks.map((candidate) => [candidate.id, candidate.label])),
      kpis: new Map(kpiDrivers.map((driver) => [driver.id, driver.label])),
    }),
    [blocks, kpiDrivers]
  );

  const departmentNameByCode = useMemo(
    () => new Map(departments.map((dept) => [dept.code, dept.name])),
    [departments]
  );
  // A saved code the mapping tables no longer carry stays selectable, so
  // editing something unrelated cannot silently drop it from the rule.
  const departmentCodes = useMemo(() => {
    const codes = departments.map((dept) => dept.code);
    const known = new Set(codes);
    return [...codes, ...poolDepartments.filter((code) => !known.has(code))];
  }, [departments, poolDepartments]);
  const jobTypeCodes = useMemo(() => {
    const known = new Set(JOB_TYPE_CODES);
    return [
      ...JOB_TYPE_CODES,
      ...poolJobTypes.filter((code) => !known.has(code)),
    ];
  }, [poolJobTypes]);
  // Which classifications get a weight box: the ones the rule selects, or every
  // classification when the rule selects "any". A weight saved against a
  // classification the rule no longer names stays on screen rather than
  // lingering invisibly in the config — it can be cleared where it was set.
  const weightedJobTypes = useMemo(() => {
    const listed = poolJobTypes.length > 0 ? poolJobTypes : jobTypeCodes;
    const known = new Set(listed);
    return [
      ...listed,
      ...Object.keys(poolWeights).filter((code) => !known.has(code)),
    ];
  }, [poolJobTypes, jobTypeCodes, poolWeights]);

  const labelError = label.trim() === "";
  const baseError =
    type === "MULTIPLIER" &&
    (!base || isEmptyComposite(base) || isIncompleteCombine(base));
  const isPool = type === "POOL_SPREAD";
  const poolAmountValues = useMemo(
    () =>
      poolAmounts.map((text) => {
        const value = Number(text.trim());
        return text.trim() === "" ? 0 : value;
      }),
    [poolAmounts]
  );
  const poolAmountError =
    isPool &&
    poolSource === "MANUAL" &&
    poolAmountValues.some((value) => !Number.isFinite(value));
  const poolKpiError = isPool && poolSource === "KPI" && !poolKpiDriverId;
  // Only the classifications the user actually weighted travel: a blank box is
  // "one whole share", which is the default the spread already applies.
  const poolWeightValues = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [code, text] of Object.entries(poolWeights)) {
      if (text.trim() === "") continue;
      out[code] = Number(text.trim());
    }
    return out;
  }, [poolWeights]);
  const poolWeightError =
    isPool &&
    poolEligibilityMode === "RULE" &&
    Object.values(poolWeightValues).some(
      (weight) => !Number.isFinite(weight) || weight <= 0 || weight > POOL_WEIGHT_MAX
    );
  // "One department" needs one chosen; the other two modes need nothing.
  const departmentError =
    departmentMode === "FIXED" && fixedDepartment.trim() === "";
  // Rate rules: every rule needs at least one condition, every condition that
  // takes a value needs one, and every rate must parse. Local gating only —
  // the repo's validateInput (with the catalog in hand) stays authoritative.
  const rulesActive = type === "MULTIPLIER" && rateMode === "RULES";
  const rulesError =
    rulesActive &&
    ((!otherwiseBlockId && !Number.isFinite(Number(otherwiseRate.trim() || "x"))) ||
      ruleDrafts.some(
        (rule) =>
          rule.when.length === 0 ||
          (!rule.rateBlockId && !Number.isFinite(Number(rule.rate.trim() || "x"))) ||
          rule.when.some(
            (term) =>
              operatorNeedsValue(term.op) &&
              (term.value === undefined ||
                (typeof term.value === "string" && term.value.trim() === "") ||
                (Array.isArray(term.value) && term.value.length === 0))
          )
      ));
  // "Lands in chosen months" with nothing chosen books nowhere at all.
  const collapseError =
    type === "MULTIPLIER" && collapseMode === "MONTHS" && collapseMonths.length === 0;
  // Which types the spread choice applies to (and submits for).
  const spreadActive = type === "COUNT_RATE" || type === "FLAT_MONTHLY";
  // "On chosen weekdays" with no day chosen books nowhere at all.
  const weekdayError = spreadActive && spread === "WEEKDAYS" && weekdayMask === 0;
  const valid =
    !!type &&
    !labelError &&
    !baseError &&
    !rulesError &&
    !collapseError &&
    !weekdayError &&
    !poolAmountError &&
    !poolKpiError &&
    !poolWeightError &&
    !departmentError;

  // The formula read-out under a built base. Outside movement mode a simple or
  // composite base always has its multiplier column, so the text there is
  // unchanged; a compound base already reads `useRowRate`.
  const formulaText = (inner: string) => {
    const core = `${useRowRate ? "multiplier × " : ""}(${inner})`;
    return collapseMode === "MOVEMENT" ? `movement of ${core}` : core;
  };

  const handleSave = () => {
    if (!type || !valid) return;
    onSave({
      id: isEdit ? block!.id : undefined,
      blockType: type,
      label: label.trim(),
      accountCode,
      // A follower is always locked — the source decides per row.
      accountLocked: accountSource ? true : accountLocked,
      accountSource,
      statsAccountCode: type === "COUNT_RATE" ? statsAccountCode : undefined,
      // Echoed rather than edited — there is no switch for it, and omitting it
      // silently re-locked every per-row stats account on save.
      statsAccountLocked:
        type === "COUNT_RATE" ? block?.statsAccountLocked ?? true : undefined,
      // Sent for EVERY type, not just MULTIPLIER. The control below is
      // Multiplier-only, but a FIXED block from an importer or a sync peer
      // would otherwise be silently reset to the row's department on save —
      // moving real money with no message.
      departmentMode,
      fixedDepartment:
        departmentMode === "FIXED" ? fixedDepartment.trim() : undefined,
      base: type === "MULTIPLIER" ? base : undefined,
      ...(type === "MULTIPLIER" && base?.kind === "COMBINE"
        ? { useRowRate, ratioNoHeadcount }
        : {}),
      ...(rulesActive
        ? {
            rateRules: {
              rules: ruleDrafts.map((rule) => ({
                when: rule.when,
                rate: rule.rateBlockId ? 0 : Number(rule.rate.trim()),
                rateBlockId: rule.rateBlockId,
              })),
              otherwise: otherwiseBlockId ? 0 : Number(otherwiseRate.trim()),
              otherwiseBlockId,
            } satisfies RateRulesConfig,
          }
        : {}),
      // Omitted entirely in SPREAD mode so the stored config stays minimal.
      ...(type === "MULTIPLIER" && collapseMode === "MONTHS"
        ? { collapseMonths: [...collapseMonths].sort((a, b) => a - b) }
        : {}),
      // The per-row multiplier is a real choice for a movement block on any
      // base (it is the balance ×1 almost always), so it travels with the flag.
      ...(type === "MULTIPLIER" && collapseMode === "MOVEMENT"
        ? { movement: true, useRowRate, autoOpeningBalance: autoOpening }
        : {}),
      spread: spreadActive ? spread : undefined,
      weekdayMask: spreadActive && spread === "WEEKDAYS" ? weekdayMask : undefined,
      // A pooled block's share IS the pot; a merit increase would inflate it.
      increaseAware:
        type === "MULTIPLIER" || isPool ? undefined : increaseAware,
      poolSource: isPool ? poolSource : undefined,
      poolKpiDriverId:
        isPool && poolSource === "KPI" ? poolKpiDriverId : undefined,
      poolMonthlyAmounts:
        isPool && poolSource === "MANUAL" ? poolAmountValues : undefined,
      poolSpreadBase: isPool ? poolSpreadBase : undefined,
      poolEligibilityMode: isPool ? poolEligibilityMode : undefined,
      poolDepartments:
        isPool && poolEligibilityMode === "RULE" ? poolDepartments : undefined,
      poolJobTypes:
        isPool && poolEligibilityMode === "RULE" ? poolJobTypes : undefined,
      poolJobTypeWeights:
        isPool && poolEligibilityMode === "RULE" ? poolWeightValues : undefined,
    });
  };

  const title = isEdit
    ? `Edit "${block!.label}"`
    : type
      ? `New block — ${TYPE_TILES.find((tile) => tile.type === type)?.title}`
      : "Add a block";

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      // Wider while the rule builder is on screen — a condition row is three
      // coordinated inputs and cramping them wraps every card.
      maxWidth={rulesActive ? "md" : "sm"}
      fullWidth
    >
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        {!type ? (
          // ── Step 1: the palette ──
          <div className="mt-2 flex flex-col gap-3">
            <Tabs
              value={paletteTab}
              onChange={(_event, next: number) => setPaletteTab(next)}
              className="-mt-2 border-b border-line"
            >
              <Tab value={0} label="Build your own" />
              <Tab value={1} label="Ready-made" />
            </Tabs>
            {paletteTab === 1 ? (
              <ReadyMadePane
                disabled={saving}
                onApplyPreset={onApplyPreset}
                onPickSocialSecurity={onPickSocialSecurity}
              />
            ) : (
              <TypePalette
                onPickType={setType}
                onPickSocialSecurity={onPickSocialSecurity}
              />
            )}
          </div>
        ) : (
          // ── Step 2: the config form ──
          <div className="mt-2 flex flex-col gap-5">
            <TextField
              label="Name"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              error={labelError}
              size="small"
              fullWidth
              autoFocus={!isEdit}
              helperText="Shown as the column band's title, e.g. Pension, Uniforms, Meals."
            />

            {type === "MULTIPLIER" && (
              <TextField
                select
                label="Multiply against"
                value={baseValue(base)}
                onChange={(event) => {
                  const picked = event.target.value;
                  if (!picked) return setBase(undefined);
                  if (picked === COMPOSITE_OPTION) {
                    // Keep the members if the user is re-picking "several
                    // things" after straying to another kind and back.
                    return setBase(
                      base?.kind === "COMPOSITE"
                        ? base
                        : { kind: "COMPOSITE", includeBaseSalary: true, blockIds: [] }
                    );
                  }
                  if (picked === COMBINE_OPTION) {
                    if (base?.kind === "COMBINE") return setBase(base);
                    // Seed the commonest compound: something ÷ hours worked,
                    // which is also why the ratio tick starts on.
                    setRatioNoHeadcount(true);
                    return setBase({
                      kind: "COMBINE",
                      op: "DIV",
                      left: { kind: "BASE_SALARY" },
                      right: { kind: "STAT", stat: "HOURS" },
                    });
                  }
                  setBase(JSON.parse(picked) as BlockBaseRef);
                }}
                error={baseError}
                size="small"
                fullWidth
                helperText="Each row's multiplier is applied to this value, month by month. Plain number: 0.1 = 10%, 2 = double."
                SelectProps={{
                  // Without this the closed field would show a builder card's
                  // whole two-line body — and, worse, would say "Composite"
                  // without saying composite of what. "" keeps the untouched
                  // field empty so the label still sits inside it.
                  renderValue: (value) => {
                    const picked = value as string;
                    if (!picked) return "";
                    if (picked === COMPOSITE_OPTION || picked === COMBINE_OPTION) {
                      return (
                        <span className="flex min-w-0 items-center gap-1.5">
                          {picked === COMPOSITE_OPTION ? (
                            <Sigma size={iconSize.small} className="shrink-0 text-primary" />
                          ) : (
                            <Calculator
                              size={iconSize.small}
                              className="shrink-0 text-primary"
                            />
                          )}
                          <span className="overflow-hidden text-ellipsis font-mono text-[13px]">
                            {describeBase(base, baseNames)}
                          </span>
                        </span>
                      );
                    }
                    // A plain base reads back in the menu's own words; only
                    // blocks and KPIs need naming from the lookup.
                    return (
                      SIMPLE_BASE_LABELS.get(picked) ??
                      describeBase(JSON.parse(picked) as BlockBaseRef, baseNames)
                    );
                  },
                }}
              >
                <ListSubheader>Build a base</ListSubheader>
                <MenuItem value={COMPOSITE_OPTION} className={BUILDER_ITEM_CLASS}>
                  <BuilderItemBody
                    icon={<Sigma size={iconSize.small} />}
                    title="Composite"
                    shape="a + b + c"
                    blurb="Add any number of bases together, then multiply the total — “% of salary + allowances”."
                  />
                </MenuItem>
                <MenuItem value={COMBINE_OPTION} className={BUILDER_ITEM_CLASS}>
                  <BuilderItemBody
                    icon={<Calculator size={iconSize.small} />}
                    title="Compound"
                    shape="a ÷ b"
                    blurb="Two bases either side of + − × ÷ — a difference, a product, or a rate like salary ÷ hours."
                  />
                </MenuItem>
                <ListSubheader>Salary</ListSubheader>
                {SALARY_BASES.map((option) => (
                  <MenuItem key={option.label} value={baseValue(option.base)}>
                    {option.label}
                  </MenuItem>
                ))}
                <ListSubheader>Days &amp; hours</ListSubheader>
                {DAY_HOUR_BASES.map((option) => (
                  <MenuItem key={option.label} value={baseValue(option.base)}>
                    {option.label}
                  </MenuItem>
                ))}
                {baseOptions.blockOptions.length > 0 && (
                  <ListSubheader>Your blocks</ListSubheader>
                )}
                {baseOptions.blockOptions.map((candidate) => (
                  <MenuItem
                    key={candidate.id}
                    value={baseValue({ kind: "BLOCK", blockId: candidate.id })}
                  >
                    {candidate.label}
                  </MenuItem>
                ))}
                {baseOptions.kpiDrivers.length > 0 && <ListSubheader>KPIs</ListSubheader>}
                {baseOptions.kpiDrivers.map((driver) => (
                  <MenuItem
                    key={driver.id}
                    value={baseValue({ kind: "KPI", kpiDriverId: driver.id })}
                  >
                    {driver.label}
                  </MenuItem>
                ))}
              </TextField>
            )}

            {type === "MULTIPLIER" && base?.kind === "COMPOSITE" && (
              <div className={cn("flex flex-col gap-0.5", BUILDER_PANEL_CLASS)}>
                <div className="flex items-center gap-2 pb-1">
                  <Sigma size={iconSize.small} className="shrink-0 text-primary" />
                  <h6 className="text-subtitle2">Composite base — add up</h6>
                </div>
                <FormControlLabel
                  className="mx-0"
                  control={
                    <Checkbox
                      size="small"
                      checked={base.includeBaseSalary}
                      onChange={(event) =>
                        setBase({ ...base, includeBaseSalary: event.target.checked })
                      }
                    />
                  }
                  label="Basic salary (gross)"
                />
                {baseOptions.blockOptions.map((candidate) => (
                  <FormControlLabel
                    className="mx-0"
                    key={candidate.id}
                    control={
                      <Checkbox
                        size="small"
                        checked={base.blockIds.includes(candidate.id)}
                        onChange={(event) =>
                          setBase({
                            ...base,
                            blockIds: event.target.checked
                              ? [...base.blockIds, candidate.id]
                              : base.blockIds.filter((id) => id !== candidate.id),
                          })
                        }
                      />
                    }
                    label={candidate.label}
                  />
                ))}
                <div className="pt-2">
                  <FormulaLine
                    error={baseError}
                    text={formulaText(describeBase(base, baseNames))}
                  />
                </div>
                <span className="pt-1.5 text-caption text-muted">
                  {baseError
                    ? "Tick at least one thing to multiply against."
                    : "The multiplier applies to the sum of everything ticked, month by month."}
                </span>
              </div>
            )}

            {type === "MULTIPLIER" && base?.kind === "COMBINE" && (
              <div className={cn("flex flex-col gap-3", BUILDER_PANEL_CLASS)}>
                <div className="flex items-center gap-2">
                  <Calculator size={iconSize.small} className="shrink-0 text-primary" />
                  <h6 className="text-subtitle2">Compound base — combine two</h6>
                </div>
                <div className="flex items-start gap-2">
                  <CombineSideSelect
                    label="First"
                    value={base.left}
                    onChange={(left) => setBase({ ...base, left })}
                    blockOptions={baseOptions.blockOptions}
                  />
                  <TextField
                    select
                    label="Operation"
                    value={base.op}
                    onChange={(event) => {
                      const op = event.target.value as BlockCombineOp;
                      setBase({ ...base, op });
                      // A ratio is the only one that must not be multiplied by
                      // headcount, so follow the operation unless the user has
                      // already overridden it below.
                      setRatioNoHeadcount(op === "DIV");
                    }}
                    size="small"
                    className="min-w-[132px] shrink-0"
                  >
                    {BLOCK_COMBINE_OPS.map((op) => (
                      <MenuItem key={op} value={op}>
                        {BLOCK_COMBINE_OP_META[op].symbol}{" "}
                        {BLOCK_COMBINE_OP_META[op].label}
                      </MenuItem>
                    ))}
                  </TextField>
                  <CombineSideSelect
                    label="Second"
                    value={base.right}
                    onChange={(right) => setBase({ ...base, right })}
                    blockOptions={baseOptions.blockOptions}
                  />
                </div>
                {rateMode !== "RULES" && (
                  <FormControlLabel
                    className="mx-0"
                    control={
                      <Checkbox
                        size="small"
                        checked={useRowRate}
                        onChange={(event) => setUseRowRate(event.target.checked)}
                      />
                    }
                    label="Also use a per-row multiplier"
                  />
                )}
                <FormControlLabel
                  className="mx-0"
                  control={
                    <Checkbox
                      size="small"
                      checked={ratioNoHeadcount}
                      onChange={(event) => setRatioNoHeadcount(event.target.checked)}
                    />
                  }
                  label="This is a ratio — don't multiply by headcount"
                />
                <FormulaLine
                  error={isIncompleteCombine(base)}
                  text={formulaText(describeBase(base, baseNames))}
                />
                <span className="text-caption text-muted">
                  {base.op === "DIV"
                    ? "Dividing by zero in any month books nothing for that month rather than an error."
                    : "The two are combined month by month."}
                  {useRowRate
                    ? " Each row's multiplier is then applied to the result."
                    : " No multiplier column is added to the grid — the block is the combination itself."}
                  {ratioNoHeadcount
                    ? " A row standing for several people shows the per-person figure, not a multiple of it."
                    : ""}
                </span>
              </div>
            )}

            {type === "MULTIPLIER" && (
              <div className="flex flex-col gap-2">
                <h6 className="text-subtitle2">Each row's multiplier</h6>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={rateMode}
                  onChange={(_event, next: "ROW" | "RULES" | null) =>
                    next && setRateMode(next)
                  }
                >
                  <ToggleButton value="ROW">Typed per row</ToggleButton>
                  <ToggleButton value="RULES">By rules</ToggleButton>
                </ToggleButtonGroup>
                <span className="text-caption text-muted">
                  {rateMode === "RULES"
                    ? "The rules below set each row's multiplier from its own fields — the grid shows the result read-only. Rules are checked top to bottom; the first match wins."
                    : useRowRate
                      ? "A multiplier column is typed on each row in the grid."
                      : "No multiplier column: the block is its base as it is."}
                </span>

                {rateMode === "RULES" && (
                  <div className="flex flex-col gap-2.5">
                    {ruleDrafts.map((rule, index) => (
                      <Paper key={index} variant="outlined" className="p-3">
                        <div className="flex flex-col gap-2">
                          <div className="flex items-center gap-1">
                            <Chip size="small" label={`Rule ${index + 1}`} />
                            <div className="flex-1" />
                            <IconButton
                              size="small"
                              aria-label="Move rule up"
                              disabled={saving || index === 0}
                              onClick={() =>
                                setRuleDrafts((current) => {
                                  const next = [...current];
                                  [next[index - 1], next[index]] = [next[index], next[index - 1]];
                                  return next;
                                })
                              }
                            >
                              <ArrowUp size={iconSize.small} />
                            </IconButton>
                            <IconButton
                              size="small"
                              aria-label="Move rule down"
                              disabled={saving || index === ruleDrafts.length - 1}
                              onClick={() =>
                                setRuleDrafts((current) => {
                                  const next = [...current];
                                  [next[index], next[index + 1]] = [next[index + 1], next[index]];
                                  return next;
                                })
                              }
                            >
                              <ArrowDown size={iconSize.small} />
                            </IconButton>
                            <IconButton
                              size="small"
                              aria-label="Delete rule"
                              disabled={saving}
                              onClick={() =>
                                setRuleDrafts((current) =>
                                  current.filter((_entry, i) => i !== index)
                                )
                              }
                            >
                              <Trash2 size={iconSize.small} />
                            </IconButton>
                          </div>
                          {rule.when.map((term, termIndex) => (
                            <div key={termIndex} className="flex items-start gap-2">
                              <span className="w-7 shrink-0 pt-2.5 text-caption text-muted">
                                {termIndex === 0 ? "If" : "and"}
                              </span>
                              <div className="min-w-0 flex-1">
                                <FieldConditionPicker
                                  catalog={catalog}
                                  kpiDrivers={kpiDrivers}
                                  departments={departments}
                                  term={term}
                                  disabled={saving}
                                  onChange={(next) =>
                                    setRuleDrafts((current) =>
                                      current.map((entry, i) =>
                                        i === index
                                          ? {
                                              ...entry,
                                              when: entry.when.map((existing, j) =>
                                                j === termIndex ? next : existing
                                              ),
                                            }
                                          : entry
                                      )
                                    )
                                  }
                                />
                              </div>
                              {rule.when.length > 1 && (
                                <IconButton
                                  size="small"
                                  aria-label="Remove condition"
                                  disabled={saving}
                                  onClick={() =>
                                    setRuleDrafts((current) =>
                                      current.map((entry, i) =>
                                        i === index
                                          ? {
                                              ...entry,
                                              when: entry.when.filter(
                                                (_term, j) => j !== termIndex
                                              ),
                                            }
                                          : entry
                                      )
                                    )
                                  }
                                >
                                  <Trash2 size={iconSize.small} />
                                </IconButton>
                              )}
                            </div>
                          ))}
                          <div className="flex items-center gap-2">
                            <Button
                              size="small"
                              startIcon={<Plus />}
                              disabled={saving}
                              onClick={() =>
                                setRuleDrafts((current) =>
                                  current.map((entry, i) =>
                                    i === index
                                      ? { ...entry, when: [...entry.when, NEW_RULE_TERM()] }
                                      : entry
                                  )
                                )
                              }
                            >
                              And condition
                            </Button>
                            <div className="flex-1" />
                            <TextField
                              select
                              label="then multiplier is"
                              size="small"
                              value={rule.rateBlockId ?? NUMBER_OUTCOME}
                              disabled={saving}
                              onChange={(event) =>
                                setRuleDrafts((current) =>
                                  current.map((entry, i) =>
                                    i === index
                                      ? {
                                          ...entry,
                                          rateBlockId:
                                            event.target.value === NUMBER_OUTCOME
                                              ? undefined
                                              : event.target.value,
                                        }
                                      : entry
                                  )
                                )
                              }
                              className="w-[176px]"
                            >
                              <MenuItem value={NUMBER_OUTCOME}>A number…</MenuItem>
                              {baseOptions.blockOptions.length > 0 && (
                                <ListSubheader>A block's value</ListSubheader>
                              )}
                              {baseOptions.blockOptions.map((candidate) => (
                                <MenuItem key={candidate.id} value={candidate.id}>
                                  {candidate.label}
                                </MenuItem>
                              ))}
                            </TextField>
                            {!rule.rateBlockId && (
                              <TextField
                                label="Number"
                                size="small"
                                value={rule.rate}
                                error={!Number.isFinite(Number(rule.rate.trim() || "x"))}
                                disabled={saving}
                                onChange={(event) =>
                                  setRuleDrafts((current) =>
                                    current.map((entry, i) =>
                                      i === index
                                        ? { ...entry, rate: event.target.value }
                                        : entry
                                    )
                                  )
                                }
                                className="w-[110px]"
                              />
                            )}
                          </div>
                        </div>
                      </Paper>
                    ))}
                    <div className="flex items-center gap-2">
                      <Button
                        size="small"
                        startIcon={<Plus />}
                        disabled={saving}
                        onClick={() =>
                          setRuleDrafts((current) => [
                            ...current,
                            { when: [NEW_RULE_TERM()], rate: "" },
                          ])
                        }
                      >
                        Add rule
                      </Button>
                      <div className="flex-1" />
                      <TextField
                        select
                        label="Otherwise, multiplier is"
                        size="small"
                        value={otherwiseBlockId ?? NUMBER_OUTCOME}
                        disabled={saving}
                        onChange={(event) =>
                          setOtherwiseBlockId(
                            event.target.value === NUMBER_OUTCOME
                              ? undefined
                              : event.target.value
                          )
                        }
                        className="w-[196px]"
                      >
                        <MenuItem value={NUMBER_OUTCOME}>A number…</MenuItem>
                        {baseOptions.blockOptions.length > 0 && (
                          <ListSubheader>A block's value</ListSubheader>
                        )}
                        {baseOptions.blockOptions.map((candidate) => (
                          <MenuItem key={candidate.id} value={candidate.id}>
                            {candidate.label}
                          </MenuItem>
                        ))}
                      </TextField>
                      {!otherwiseBlockId && (
                        <TextField
                          label="Number"
                          size="small"
                          value={otherwiseRate}
                          error={!Number.isFinite(Number(otherwiseRate.trim() || "x"))}
                          disabled={saving}
                          onChange={(event) => setOtherwiseRate(event.target.value)}
                          className="w-[110px]"
                        />
                      )}
                    </div>
                    <span className="text-caption text-muted">
                      Plain number, like the rate column: 0.1 = 10% of the base, 2 =
                      double — or pick a block to multiply the base by that block's
                      monthly value. "Days in position" counts calendar days since the
                      hiring date, and KPI conditions follow the KPI's own months, so
                      both can change a row's multiplier part-way through the year.
                    </span>
                  </div>
                )}
              </div>
            )}

            {type === "MULTIPLIER" && (
              <div className="flex flex-col gap-2">
                <h6 className="text-subtitle2">How it books</h6>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={collapseMode}
                  onChange={(_event, next: "SPREAD" | "MONTHS" | "MOVEMENT" | null) => {
                    if (!next) return;
                    // The movement is almost always the balance itself (×1):
                    // drop the per-row multiplier on the way in and restore
                    // the default on the way out, so a simple base never ends
                    // up without a column. A compound base keeps its own
                    // checkbox in the builder panel and is left alone.
                    if (base?.kind !== "COMBINE") {
                      if (next === "MOVEMENT" && collapseMode !== "MOVEMENT") {
                        setUseRowRate(false);
                      } else if (next !== "MOVEMENT" && collapseMode === "MOVEMENT") {
                        setUseRowRate(true);
                      }
                    }
                    // Leaving the movement puts the opening back on its
                    // default, so coming back later starts worked-out again.
                    if (next !== "MOVEMENT") setAutoOpening(true);
                    setCollapseMode(next);
                  }}
                  className="flex-wrap"
                >
                  <ToggleButton value="SPREAD">Spreads with the base</ToggleButton>
                  <ToggleButton value="MONTHS">Lands in chosen months</ToggleButton>
                  <ToggleButton value="MOVEMENT">Books the movement</ToggleButton>
                </ToggleButtonGroup>
                {collapseMode === "MOVEMENT" &&
                  rateMode !== "RULES" &&
                  base?.kind !== "COMBINE" && (
                    <FormControlLabel
                      className="mx-0"
                      control={
                        <Checkbox
                          size="small"
                          checked={useRowRate}
                          onChange={(event) => setUseRowRate(event.target.checked)}
                        />
                      }
                      label="Also use a per-row multiplier"
                    />
                  )}
                {collapseMode === "MOVEMENT" && (
                  <FormControlLabel
                    className="mx-0"
                    control={
                      <Checkbox
                        size="small"
                        checked={autoOpening}
                        onChange={(event) => setAutoOpening(event.target.checked)}
                      />
                    }
                    label={
                      <span className="text-body2">
                        Work out each row's opening balance from last year
                        <span className="ml-2 text-caption text-muted">
                          {autoOpening ? "" : "— typed on each row instead"}
                        </span>
                      </span>
                    }
                  />
                )}
                {collapseMode === "MONTHS" && (
                  <ToggleButtonGroup
                    size="small"
                    value={collapseMonths}
                    onChange={(_event, next: number[]) => setCollapseMonths(next)}
                    disabled={saving}
                    className="flex-wrap"
                  >
                    {MONTH_LABELS.map((monthLabel, m) => (
                      <ToggleButton key={monthLabel} value={m + 1} className="px-2.5">
                        {monthLabel}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                )}
                <span
                  className={cn("text-caption", collapseError ? "text-error" : "text-muted")}
                >
                  {collapseMode === "SPREAD"
                    ? "The result follows the base's own months — a bigger base month means a bigger figure."
                    : collapseMode === "MOVEMENT"
                      ? `The result is read as a balance and only its change is booked: each month is the balance less the previous worked month's, January less the row's opening balance. ${
                          autoOpening
                            ? "A blank Opening balance cell is worked out for you — the same block run for last year, with last year's length of service and this year's pay before any increase, read at last year's last worked month — and a row with no balance in January starts from nothing. Type a figure on a row to use it instead; 0 means nothing brought forward."
                            : "The opening is typed on each row in the Opening balance column; blank = 0."
                        } The year adds up to closing balance minus opening. A month the position is out of the plan books nothing; the next worked month picks up the whole change.${
                          useRowRate ? "" : " No multiplier column: the block is the balance as it is."
                        }`
                      : collapseError
                        ? "Choose at least one month."
                        : `The year's whole figure is booked in ${formatMonthRanges(
                            collapseMonths.map((month) => month - 1)
                          )}${collapseMonths.length > 1 ? ", split evenly" : ""}.`}
                </span>
              </div>
            )}

            {spreadActive && (
              <div className="flex flex-col gap-2">
                <TextField
                  select
                  label={
                    type === "FLAT_MONTHLY"
                      ? "How the amount is applied"
                      : "Spread the year's figures"
                  }
                  value={spread}
                  onChange={(event) => setSpread(event.target.value as BlockSpread)}
                  size="small"
                  fullWidth
                  helperText={
                    (type === "FLAT_MONTHLY"
                      ? FLAT_MONTHLY_SPREAD_HINTS[spread]
                      : undefined) ?? BLOCK_SPREAD_META[spread].hint
                  }
                >
                  <ListSubheader>By time</ListSubheader>
                  {SPREAD_GROUPS.byTime.map((option) => (
                    <MenuItem key={option} value={option}>
                      {BLOCK_SPREAD_META[option].label}
                    </MenuItem>
                  ))}
                  <ListSubheader>By weekday</ListSubheader>
                  {SPREAD_GROUPS.byWeekday.map((option) => (
                    <MenuItem key={option} value={option}>
                      {BLOCK_SPREAD_META[option].label}
                    </MenuItem>
                  ))}
                  <ListSubheader>By a curve</ListSubheader>
                  {SPREAD_GROUPS.byCurve.map((option) => (
                    <MenuItem key={option} value={option}>
                      {BLOCK_SPREAD_META[option].label}
                    </MenuItem>
                  ))}
                </TextField>
                {spread === "WEEKDAYS" && (
                  <>
                    <ToggleButtonGroup
                      size="small"
                      disabled={saving}
                      className="flex-wrap"
                    >
                      {WEEKDAY_ORDER.map((day) => {
                        const dayLabel = WEEKDAY_LABELS[day];
                        return (
                          <ToggleButton
                            key={dayLabel}
                            value={day}
                            aria-label={dayLabel}
                            selected={isWeekendDay(weekdayMask, day)}
                            onClick={() =>
                              setWeekdayMask((mask) => toggleWeekendDay(mask, day))
                            }
                            className="px-2.5"
                          >
                            {dayLabel}
                          </ToggleButton>
                        );
                      })}
                    </ToggleButtonGroup>
                    <span
                      className={cn("text-caption", weekdayError ? "text-error" : "text-muted")}
                    >
                      {weekdayError
                        ? "Choose at least one weekday."
                        : `Booked once per selected day — Fridays alone means 4× in a 4-Friday month, 5× in a 5-Friday one. ${
                            type === "FLAT_MONTHLY"
                              ? "The amount is the cost of one occurrence."
                              : "Count × rate is the cost of one occurrence."
                          }`}
                    </span>
                  </>
                )}
              </div>
            )}

            {isPool && (
              <>
                <div className="flex flex-col gap-2">
                  <h6 className="text-subtitle2">The pot</h6>
                  <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={poolSource}
                    onChange={(_event, next: PoolSource | null) =>
                      next && setPoolSource(next)
                    }
                  >
                    <ToggleButton value="KPI">From a KPI</ToggleButton>
                    <ToggleButton value="MANUAL">Typed amounts</ToggleButton>
                  </ToggleButtonGroup>

                  {poolSource === "KPI" ? (
                    <>
                      <TextField
                        select
                        label="KPI"
                        value={poolKpiDriverId}
                        onChange={(event) =>
                          setPoolKpiDriverId(event.target.value)
                        }
                        error={poolKpiError}
                        size="small"
                        fullWidth
                      >
                        {kpiDrivers.map((driver) => (
                          <MenuItem key={driver.id} value={driver.id}>
                            {driver.label}
                          </MenuItem>
                        ))}
                      </TextField>
                      <span className="text-caption text-muted">
                        The KPI's monthly value is the pot for that month. Give
                        the KPI its own multiplier to turn a revenue figure into
                        a fund — 0.12 over the F&amp;B revenue accounts is a
                        gratuity pot.
                      </span>
                    </>
                  ) : (
                    <>
                      <div className="grid grid-cols-4 gap-2">
                        {poolAmounts.map((amount, index) => (
                          <TextField
                            key={MONTH_LABELS[index]}
                            label={MONTH_LABELS[index]}
                            value={amount}
                            onChange={(event) =>
                              setPoolAmounts((current) =>
                                current.map((existing, m) =>
                                  m === index ? event.target.value : existing
                                )
                              )
                            }
                            size="small"
                          />
                        ))}
                      </div>
                      <Button
                        size="small"
                        onClick={() =>
                          setPoolAmounts((current) =>
                            Array(POOL_MONTHS).fill(current[0] ?? "")
                          )
                        }
                        className="self-start"
                      >
                        Copy January to every month
                      </Button>
                      {poolAmountError && (
                        <span className="text-caption text-error">
                          Every month must be a number (or blank for nothing).
                        </span>
                      )}
                    </>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <h6 className="text-subtitle2">Divide it by</h6>
                  <TextField
                    select
                    value={poolSpreadBase}
                    onChange={(event) =>
                      setPoolSpreadBase(event.target.value as PoolSpreadBase)
                    }
                    size="small"
                    fullWidth
                    helperText={POOL_SPREAD_BASE_META[poolSpreadBase].hint}
                  >
                    {POOL_SPREAD_BASES.map((option) => (
                      <MenuItem key={option} value={option}>
                        {POOL_SPREAD_BASE_META[option].label}
                      </MenuItem>
                    ))}
                  </TextField>
                  <span className="text-caption text-muted">
                    Each position's share also follows its share weight, working
                    months and hotel-cluster share, and the whole pot is always
                    spread — if someone drops out of a month, the others take
                    more.
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  <h6 className="text-subtitle2">Who shares it</h6>
                  <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={poolEligibilityMode}
                    onChange={(_event, next: PoolEligibilityMode | null) =>
                      next && setPoolEligibilityMode(next)
                    }
                  >
                    <ToggleButton value="MANUAL">Weight each position</ToggleButton>
                    <ToggleButton value="RULE">By department / classification</ToggleButton>
                  </ToggleButtonGroup>

                  {poolEligibilityMode === "MANUAL" ? (
                    <span className="text-caption text-muted">
                      The grid gets a "Share weight" column. Type 1 for a normal
                      share, 1.5 for one-and-a-half, 2 for a double share; blank
                      leaves the position out of the pot.
                    </span>
                  ) : (
                    <>
                      <Combobox
                        multiple
                        size="small"
                        options={departmentCodes}
                        value={poolDepartments}
                        onChange={(next) => setPoolDepartments(next)}
                        getOptionLabel={(code) =>
                          departmentNameByCode.get(code)
                            ? `${code} — ${departmentNameByCode.get(code)}`
                            : code
                        }
                        // The chips carry the bare code; the list spells it out.
                        getTagLabel={(code) => code}
                        label="Departments"
                        placeholder="Any department"
                      />
                      <Combobox
                        multiple
                        size="small"
                        options={jobTypeCodes}
                        value={poolJobTypes}
                        onChange={(next) => setPoolJobTypes(next)}
                        label="Classifications"
                        placeholder="Any classification"
                      />
                      <span className="text-caption text-muted">
                        Leave a list empty to mean "any". In the grid, everyone
                        this rule selects shares the pot; the others' Share
                        weight cells are locked.
                      </span>

                      <Divider flexItem />

                      <h6 className="text-subtitle2">
                        Share weight by classification
                      </h6>
                      <span className="text-caption text-muted">
                        How many shares each classification takes. Leave blank
                        for one whole share — set 1.5 for managers, 2 for
                        directors, and they draw that much more of the pot than
                        everyone else. A weight typed on a position's own row
                        beats these, so one person can still be an exception.
                      </span>
                      <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-2">
                        {weightedJobTypes.map((code) => (
                          <TextField
                            key={code}
                            size="small"
                            label={code}
                            value={poolWeights[code] ?? ""}
                            placeholder="1"
                            onChange={(event) =>
                              setPoolWeights((current) => ({
                                ...current,
                                [code]: event.target.value,
                              }))
                            }
                            inputProps={{
                              inputMode: "decimal",
                              "aria-label": `Share weight for ${code}`,
                            }}
                          />
                        ))}
                      </div>
                      {poolWeightError && (
                        <span className="text-caption text-error">
                          A share weight must be a positive number (up to{" "}
                          {POOL_WEIGHT_MAX}). To leave a classification out
                          entirely, remove it from the rule above.
                        </span>
                      )}
                    </>
                  )}
                </div>
              </>
            )}

            <Divider />

            <BlockAccountSection
              title={type === "COUNT_RATE" ? "Cost account" : "Account"}
              accountCode={accountCode}
              accountLocked={accountLocked}
              accountSource={accountSource}
              blocks={blocks}
              selfId={block?.id}
              accounts={accounts}
              onChange={(patch) => {
                if ("accountCode" in patch) setAccountCode(patch.accountCode ?? "");
                if ("accountLocked" in patch) setAccountLocked(patch.accountLocked ?? true);
                if ("accountSource" in patch) setAccountSource(patch.accountSource);
              }}
            />

            {/* Department and account are the two halves of one output key, so
                this sits directly under the account section. Multiplier only —
                the rare "this cost belongs elsewhere" case. */}
            {type === "MULTIPLIER" && (
              <div className="flex flex-col gap-2">
                <h6 className="text-subtitle2">Where it books</h6>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={departmentMode}
                  onChange={(_event, next: BlockDepartmentMode | null) =>
                    next && setDepartmentMode(next)
                  }
                >
                  <ToggleButton value="POSITION">The row's department</ToggleButton>
                  <ToggleButton value="FIXED">One department</ToggleButton>
                  <ToggleButton value="PER_ROW">Each row picks</ToggleButton>
                </ToggleButtonGroup>

                {departmentMode === "POSITION" && (
                  <span className="text-caption text-muted">
                    Each row's cost books to that row's own department. The
                    normal choice.
                  </span>
                )}
                {departmentMode === "FIXED" && (
                  <>
                    <DepartmentAutocomplete
                      options={departments}
                      value={fixedDepartment}
                      onChange={setFixedDepartment}
                      size="small"
                      error={departmentError}
                    />
                    <span className="text-caption text-muted">
                      Every row using this block books here, whatever department
                      the row itself is in.
                    </span>
                  </>
                )}
                {departmentMode === "PER_ROW" && (
                  <span className="text-caption text-muted">
                    The grid gets a "Department" column for this block. Leave a
                    row blank and it books to that row's own department.
                  </span>
                )}
              </div>
            )}

            {type === "COUNT_RATE" && (
              <div className="flex flex-col gap-2">
                <h6 className="text-subtitle2">Statistics account (for the count)</h6>
                <AccountAutocomplete
                  options={accounts}
                  value={statsAccountCode}
                  onChange={setStatsAccountCode}
                  size="small"
                />
                <span className="text-caption text-muted">
                  The count itself (not the cost) posts here — statistics accounts
                  usually start with 9.
                </span>
              </div>
            )}

            {type !== "MULTIPLIER" && !isPool && (
              <FormControlLabel
                className="mx-0"
                control={
                  <Switch
                    size="small"
                    checked={increaseAware}
                    onChange={(event) => setIncreaseAware(event.target.checked)}
                  />
                }
                label={
                  <span className="text-body2">
                    Apply merit increase
                    <span className="ml-2 text-caption text-muted">
                      — amounts grow with each position's increase from its increase month
                    </span>
                  </span>
                }
              />
            )}
          </div>
        )}
      </DialogContent>
      <DialogActions className="px-6 pb-4">
        {isEdit && onDelete && (
          <Button
            color="error"
            onClick={() => {
              if (!confirmingDelete) {
                setConfirmingDelete(true);
                return;
              }
              onDelete(block!);
            }}
            disabled={saving}
            className="mr-auto"
          >
            {confirmingDelete ? "Really delete?" : "Delete block"}
          </Button>
        )}
        {!isEdit && type && (
          <Button onClick={() => setType(null)} disabled={saving} className="mr-auto">
            Back
          </Button>
        )}
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        {type && (
          <Button variant="contained" onClick={handleSave} disabled={!valid || saving}>
            {saving ? "Saving…" : isEdit ? "Save changes" : "Add block"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
