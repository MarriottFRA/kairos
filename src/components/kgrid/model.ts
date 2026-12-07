/**
 * Pure helpers for KGrid: value access, formatting, comparing, filtering,
 * clipboard parsing and column layout. No React, no DOM — unit-testable.
 */

import type {
  GridApi,
  GridColDef,
  GridColumnGroup,
  GridColumnGroupingModel,
  GridFilterItem,
  GridFilterModel,
  GridValidRowModel,
  ValueOption,
} from "./types";
import type { RefObject } from "react";

/** Synthetic column holding row-group / tree expanders. */
export const GRID_GROUPING_FIELD = "__row_group_by_columns_group__";
export const GRID_TREE_DATA_GROUPING_FIELD = "__tree_data_group__";
export const GRID_CHECKBOX_FIELD = "__check__";
export const GRID_CHECKBOX_SELECTION_COL_DEF: GridColDef = {
  field: GRID_CHECKBOX_FIELD,
  width: 50,
  sortable: false,
  filterable: false,
  resizable: false,
  disableColumnMenu: true,
  disableReorder: true,
  hideable: false,
};

export const DEFAULT_COL_WIDTH = 100;
export const DEFAULT_MIN_WIDTH = 50;

export const DENSITY_FACTOR = { compact: 0.7, standard: 1, comfortable: 1.3 } as const;

export function isInternalField(field: string): boolean {
  return (
    field === GRID_CHECKBOX_FIELD ||
    field === GRID_GROUPING_FIELD ||
    field === GRID_TREE_DATA_GROUPING_FIELD
  );
}

type ApiRef<R extends GridValidRowModel> = RefObject<GridApi<R> | null>;

export function getCellValue<R extends GridValidRowModel>(
  col: GridColDef<R>,
  row: R,
  apiRef: ApiRef<R>
): any {
  const raw = row == null ? undefined : (row as any)[col.field];
  return col.valueGetter ? col.valueGetter(raw, row, col, apiRef) : raw;
}

const NUMBER_FORMAT = new Intl.NumberFormat();

function optionValue(col: GridColDef, option: ValueOption): any {
  if (col.getOptionValue) return col.getOptionValue(option);
  return typeof option === "object" && option !== null ? option.value : option;
}
function optionLabel(col: GridColDef, option: ValueOption): string {
  if (col.getOptionLabel) return col.getOptionLabel(option);
  return typeof option === "object" && option !== null ? option.label : String(option);
}

export function resolveValueOptions<R extends GridValidRowModel>(
  col: GridColDef<R>,
  row?: R
): ValueOption[] {
  const options = col.valueOptions;
  if (!options) return [];
  return typeof options === "function"
    ? options({ row, field: col.field, id: row?.id })
    : options;
}

/** The text a cell shows (and copies) when the column has no renderCell. */
export function formatCellValue<R extends GridValidRowModel>(
  col: GridColDef<R>,
  value: any,
  row: R,
  apiRef: ApiRef<R>
): any {
  if (col.valueFormatter) return col.valueFormatter(value, row, col, apiRef);
  if (value == null) return "";
  switch (col.type) {
    case "number":
      return typeof value === "number" ? NUMBER_FORMAT.format(value) : value;
    case "date":
      return value instanceof Date ? value.toLocaleDateString() : value;
    case "dateTime":
      return value instanceof Date ? value.toLocaleString() : value;
    case "singleSelect": {
      const match = resolveValueOptions(col, row).find(
        (option) => optionValue(col, option) === value
      );
      return match ? optionLabel(col, match) : value;
    }
    default:
      return value;
  }
}

// ── Sorting ──────────────────────────────────────────────────────────────

const COLLATOR = new Intl.Collator();

function nullsFirst(a: any, b: any): number | null {
  const aNil = a == null || a === "";
  const bNil = b == null || b === "";
  if (aNil && bNil) return 0;
  if (aNil) return -1;
  if (bNil) return 1;
  return null;
}

export function comparatorFor(col: GridColDef): (a: any, b: any) => number {
  if (col.sortComparator) return col.sortComparator;
  switch (col.type) {
    case "number":
      return (a, b) => nullsFirst(a, b) ?? Number(a) - Number(b);
    case "date":
    case "dateTime":
      return (a, b) => nullsFirst(a, b) ?? +new Date(a) - +new Date(b);
    case "boolean":
      return (a, b) => Number(Boolean(a)) - Number(Boolean(b));
    default:
      return (a, b) => {
        const nil = nullsFirst(a, b);
        if (nil !== null) return nil;
        if (typeof a === "number" && typeof b === "number") return a - b;
        return COLLATOR.compare(String(a), String(b));
      };
  }
}

// ── Filtering ────────────────────────────────────────────────────────────

export interface FilterOperatorDef {
  value: string;
  label: string;
  /** No value input (isEmpty …). */
  unary?: boolean;
  /** Value is a list. */
  multi?: boolean;
}

const STRING_OPERATORS: FilterOperatorDef[] = [
  { value: "contains", label: "contains" },
  { value: "doesNotContain", label: "does not contain" },
  { value: "equals", label: "equals" },
  { value: "doesNotEqual", label: "does not equal" },
  { value: "startsWith", label: "starts with" },
  { value: "endsWith", label: "ends with" },
  { value: "isEmpty", label: "is empty", unary: true },
  { value: "isNotEmpty", label: "is not empty", unary: true },
  { value: "isAnyOf", label: "is any of", multi: true },
];
const NUMBER_OPERATORS: FilterOperatorDef[] = [
  { value: "=", label: "=" },
  { value: "!=", label: "!=" },
  { value: ">", label: ">" },
  { value: ">=", label: ">=" },
  { value: "<", label: "<" },
  { value: "<=", label: "<=" },
  { value: "isEmpty", label: "is empty", unary: true },
  { value: "isNotEmpty", label: "is not empty", unary: true },
  { value: "isAnyOf", label: "is any of", multi: true },
];
const DATE_OPERATORS: FilterOperatorDef[] = [
  { value: "is", label: "is" },
  { value: "not", label: "is not" },
  { value: "after", label: "is after" },
  { value: "onOrAfter", label: "is on or after" },
  { value: "before", label: "is before" },
  { value: "onOrBefore", label: "is on or before" },
  { value: "isEmpty", label: "is empty", unary: true },
  { value: "isNotEmpty", label: "is not empty", unary: true },
];
const BOOLEAN_OPERATORS: FilterOperatorDef[] = [{ value: "is", label: "is" }];
const SELECT_OPERATORS: FilterOperatorDef[] = [
  { value: "is", label: "is" },
  { value: "not", label: "is not" },
  { value: "isAnyOf", label: "is any of", multi: true },
];

export function operatorsFor(col: GridColDef): FilterOperatorDef[] {
  switch (col.type) {
    case "number":
      return NUMBER_OPERATORS;
    case "date":
    case "dateTime":
      return DATE_OPERATORS;
    case "boolean":
      return BOOLEAN_OPERATORS;
    case "singleSelect":
      return SELECT_OPERATORS;
    default:
      return STRING_OPERATORS;
  }
}

const lower = (value: unknown) => String(value ?? "").toLowerCase().trim();
const isNil = (value: unknown) => value == null || value === "";
const dayOf = (value: unknown) => {
  const date = value instanceof Date ? value : new Date(value as any);
  return Number.isNaN(+date) ? NaN : new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

/** A predicate over the cell VALUE for one filter item, or null when inert. */
function itemPredicate(col: GridColDef, item: GridFilterItem): ((value: any) => boolean) | null {
  const { operator, value } = item;
  if (operator === "isEmpty") return (cell) => isNil(cell);
  if (operator === "isNotEmpty") return (cell) => !isNil(cell);
  // An item with no value yet filters nothing — the panel row is still being typed.
  if (isNil(value) || (Array.isArray(value) && value.length === 0)) return null;

  if (col.type === "number") {
    if (operator === "isAnyOf") {
      const wanted = (value as any[]).map(Number);
      return (cell) => cell != null && wanted.includes(Number(cell));
    }
    const target = Number(value);
    if (Number.isNaN(target)) return null;
    switch (operator) {
      case "=": return (cell) => cell != null && Number(cell) === target;
      case "!=": return (cell) => cell == null || Number(cell) !== target;
      case ">": return (cell) => cell != null && Number(cell) > target;
      case ">=": return (cell) => cell != null && Number(cell) >= target;
      case "<": return (cell) => cell != null && Number(cell) < target;
      case "<=": return (cell) => cell != null && Number(cell) <= target;
      default: return null;
    }
  }

  if (col.type === "date" || col.type === "dateTime") {
    const target = dayOf(value);
    if (Number.isNaN(target)) return null;
    switch (operator) {
      case "is": return (cell) => !isNil(cell) && dayOf(cell) === target;
      case "not": return (cell) => isNil(cell) || dayOf(cell) !== target;
      case "after": return (cell) => !isNil(cell) && dayOf(cell) > target;
      case "onOrAfter": return (cell) => !isNil(cell) && dayOf(cell) >= target;
      case "before": return (cell) => !isNil(cell) && dayOf(cell) < target;
      case "onOrBefore": return (cell) => !isNil(cell) && dayOf(cell) <= target;
      default: return null;
    }
  }

  if (col.type === "boolean") {
    if (value === "any") return null;
    const target = value === true || value === "true";
    return (cell) => Boolean(cell) === target;
  }

  if (col.type === "singleSelect") {
    switch (operator) {
      case "is": return (cell) => String(cell) === String(value);
      case "not": return (cell) => String(cell) !== String(value);
      case "isAnyOf": {
        const wanted = new Set((value as any[]).map(String));
        return (cell) => wanted.has(String(cell));
      }
      default: return null;
    }
  }

  const needle = lower(value);
  switch (operator) {
    case "contains": return (cell) => lower(cell).includes(needle);
    case "doesNotContain": return (cell) => !lower(cell).includes(needle);
    case "equals": return (cell) => lower(cell) === needle;
    case "doesNotEqual": return (cell) => lower(cell) !== needle;
    case "startsWith": return (cell) => lower(cell).startsWith(needle);
    case "endsWith": return (cell) => lower(cell).endsWith(needle);
    case "isAnyOf": {
      const wanted = new Set((value as any[]).map(lower));
      return (cell) => wanted.has(lower(cell));
    }
    default: return null;
  }
}

/**
 * Build one row predicate from a filter model, or null when nothing filters.
 * `quickColumns` are the columns the quick filter may search.
 */
export function buildRowFilter<R extends GridValidRowModel>(
  model: GridFilterModel | undefined,
  columnsByField: Map<string, GridColDef<R>>,
  quickColumns: GridColDef<R>[],
  apiRef: ApiRef<R>
): ((row: R) => boolean) | null {
  if (!model) return null;

  const itemTests: Array<(row: R) => boolean> = [];
  for (const item of model.items ?? []) {
    const col = columnsByField.get(item.field);
    if (!col) continue;
    const test = itemPredicate(col, item);
    if (test) itemTests.push((row) => test(getCellValue(col, row, apiRef)));
  }

  const quickValues = (model.quickFilterValues ?? [])
    .map((value) => lower(value))
    .filter((value) => value !== "");

  // Per quick value: the columns that can match it, each with its own test.
  const quickTests: Array<(row: R) => boolean> = quickValues.map((needle) => {
    const perColumn: Array<(row: R) => boolean> = [];
    for (const col of quickColumns) {
      if (col.getApplyQuickFilterFn) {
        const custom = col.getApplyQuickFilterFn(needle, col);
        if (custom === null) continue;
        perColumn.push((row) => custom(getCellValue(col, row, apiRef), row));
        continue;
      }
      perColumn.push((row) => {
        const value = getCellValue(col, row, apiRef);
        if (value == null) return false;
        const text = formatCellValue(col, value, row, apiRef);
        return lower(text).includes(needle) || lower(value).includes(needle);
      });
    }
    return (row) => {
      for (let i = 0; i < perColumn.length; i += 1) if (perColumn[i](row)) return true;
      return false;
    };
  });

  if (itemTests.length === 0 && quickTests.length === 0) return null;

  const itemsOr = model.logicOperator === "or";
  const quickOr = model.quickFilterLogicOperator === "or";

  return (row) => {
    if (itemTests.length > 0) {
      let pass = !itemsOr;
      for (let i = 0; i < itemTests.length; i += 1) {
        const hit = itemTests[i](row);
        if (itemsOr && hit) { pass = true; break; }
        if (!itemsOr && !hit) { pass = false; break; }
      }
      if (!pass) return false;
    }
    if (quickTests.length > 0) {
      let pass = !quickOr;
      for (let i = 0; i < quickTests.length; i += 1) {
        const hit = quickTests[i](row);
        if (quickOr && hit) { pass = true; break; }
        if (!quickOr && !hit) { pass = false; break; }
      }
      if (!pass) return false;
    }
    return true;
  };
}

// ── Aggregation ──────────────────────────────────────────────────────────

export type AggregationFn = (values: any[]) => any;

export const AGGREGATION_FUNCTIONS: Record<string, AggregationFn> = {
  sum: (values) => {
    let total = 0;
    for (let i = 0; i < values.length; i += 1) {
      const value = values[i];
      if (typeof value === "number" && !Number.isNaN(value)) total += value;
    }
    return total;
  },
  avg: (values) => {
    let total = 0;
    let count = 0;
    for (let i = 0; i < values.length; i += 1) {
      const value = values[i];
      if (typeof value === "number" && !Number.isNaN(value)) { total += value; count += 1; }
    }
    return count === 0 ? null : total / count;
  },
  min: (values) => {
    let best: number | null = null;
    for (const value of values) if (typeof value === "number" && (best === null || value < best)) best = value;
    return best;
  },
  max: (values) => {
    let best: number | null = null;
    for (const value of values) if (typeof value === "number" && (best === null || value > best)) best = value;
    return best;
  },
  size: (values) => values.length,
};

// ── Clipboard ────────────────────────────────────────────────────────────

/** Excel-shaped TSV → matrix. Handles quoted fields with embedded tabs/newlines. */
export function splitClipboardText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/\r\n?/g, "\n");
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === "") { quoted = true; continue; }
    if (ch === "\t") { row.push(field); field = ""; continue; }
    if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; continue; }
    field += ch;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

export function toClipboardText(matrix: any[][]): string {
  return matrix
    .map((line) =>
      line
        .map((value) => {
          const text = value == null ? "" : String(value);
          return /["\t\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        })
        .join("\t")
    )
    .join("\n");
}

/** Text → value for a column with no parser of its own. */
export function defaultParse(col: GridColDef, text: string): any {
  switch (col.type) {
    case "number": {
      if (text.trim() === "") return null;
      const value = Number(text.replace(/[\s,]/g, ""));
      return Number.isNaN(value) ? null : value;
    }
    case "boolean": {
      const value = text.trim().toLowerCase();
      return value === "true" || value === "yes" || value === "1";
    }
    case "date":
    case "dateTime": {
      if (text.trim() === "") return null;
      const value = new Date(text);
      return Number.isNaN(+value) ? null : value;
    }
    case "singleSelect": {
      const options = resolveValueOptions(col);
      const match = options.find(
        (option) =>
          String(optionValue(col, option)) === text ||
          optionLabel(col, option) === text
      );
      return match ? optionValue(col, match) : text;
    }
    default:
      return text;
  }
}

/** The value a cleared cell gets (Delete key). */
export function emptyValueFor(col: GridColDef): any {
  switch (col.type) {
    case "boolean":
      return false;
    case "number":
    case "date":
    case "dateTime":
    case "singleSelect":
      return null;
    default:
      return "";
  }
}

// ── Column layout ────────────────────────────────────────────────────────

export type Section = "left" | "center" | "right";

export interface KCol<R extends GridValidRowModel = any> {
  def: GridColDef<R>;
  field: string;
  /** Position in display order across all three sections. */
  index: number;
  section: Section;
  /** Position within its section. */
  sectionIndex: number;
  width: number;
  /** Offset from the start of its section. */
  start: number;
  align: "left" | "right" | "center";
  headerAlign: "left" | "right" | "center";
  /** Prebuilt style objects, so cells allocate nothing per render. */
  absStyle: { left: number; width: number };
  relStyle: { width: number };
  /** `kgrid-cell` plus the alignment / flex modifiers. */
  baseClass: string;
}

export interface ColLayout<R extends GridValidRowModel = any> {
  cols: KCol<R>[];
  left: KCol<R>[];
  center: KCol<R>[];
  right: KCol<R>[];
  leftW: number;
  centerW: number;
  rightW: number;
  totalW: number;
  byField: Map<string, KCol<R>>;
}

export function computeLayout<R extends GridValidRowModel>(
  ordered: GridColDef<R>[],
  pinnedLeft: readonly string[],
  pinnedRight: readonly string[],
  sizes: Record<string, number>,
  viewportWidth: number
): ColLayout<R> {
  const leftSet = new Set(pinnedLeft);
  const rightSet = new Set(pinnedRight);
  const byFieldDef = new Map(ordered.map((def) => [def.field, def]));

  const leftDefs: GridColDef<R>[] = [];
  // The checkbox / grouping columns travel with the left pin when anything is pinned there.
  for (const def of ordered) {
    if (isInternalField(def.field) && pinnedLeft.length > 0) leftDefs.push(def);
  }
  for (const field of pinnedLeft) {
    const def = byFieldDef.get(field);
    if (def && !leftDefs.includes(def)) leftDefs.push(def);
  }
  const rightDefs = pinnedRight
    .map((field) => byFieldDef.get(field))
    .filter((def): def is GridColDef<R> => Boolean(def));
  const leftDefSet = new Set(leftDefs);
  const centerDefs = ordered.filter(
    (def) => !leftDefSet.has(def) && !leftSet.has(def.field) && !rightSet.has(def.field)
  );

  // Fixed widths first, then flex columns share what the viewport has left.
  const all = [...leftDefs, ...centerDefs, ...rightDefs];
  const widths = new Map<GridColDef<R>, number>();
  let fixed = 0;
  let flexTotal = 0;
  for (const def of all) {
    const sized = sizes[def.field];
    if (sized !== undefined) {
      widths.set(def, sized);
      fixed += sized;
    } else if (def.flex && def.flex > 0) {
      flexTotal += def.flex;
    } else {
      const width = clampWidth(def, def.width ?? DEFAULT_COL_WIDTH);
      widths.set(def, width);
      fixed += width;
    }
  }
  if (flexTotal > 0) {
    const spare = Math.max(0, viewportWidth - fixed);
    for (const def of all) {
      if (widths.has(def)) continue;
      const share = Math.floor((spare * (def.flex as number)) / flexTotal);
      widths.set(def, clampWidth(def, Math.max(share, def.minWidth ?? DEFAULT_MIN_WIDTH)));
    }
  }

  const cols: KCol<R>[] = [];
  const byField = new Map<string, KCol<R>>();
  const build = (defs: GridColDef<R>[], section: Section) => {
    let start = 0;
    const out: KCol<R>[] = [];
    defs.forEach((def, sectionIndex) => {
      const width = widths.get(def) as number;
      const numeric = def.type === "number";
      const col: KCol<R> = {
        def,
        field: def.field,
        index: cols.length,
        section,
        sectionIndex,
        width,
        start,
        align: def.align ?? (numeric ? "right" : "left"),
        headerAlign: def.headerAlign ?? def.align ?? (numeric ? "right" : "left"),
        absStyle: { left: start, width },
        relStyle: { width },
        baseClass: "",
      };
      col.baseClass =
        "kgrid-cell" +
        (col.align === "right" ? " kgrid-cell--right" : col.align === "center" ? " kgrid-cell--center" : "") +
        (def.display === "flex" ? " kgrid-cell--flex" : "");
      start += width;
      cols.push(col);
      out.push(col);
      byField.set(def.field, col);
    });
    return { out, width: start };
  };
  const left = build(leftDefs, "left");
  const center = build(centerDefs, "center");
  const right = build(rightDefs, "right");

  return {
    cols,
    left: left.out,
    center: center.out,
    right: right.out,
    leftW: left.width,
    centerW: center.width,
    rightW: right.width,
    totalW: left.width + center.width + right.width,
    byField,
  };
}

function clampWidth(def: GridColDef, width: number): number {
  const min = def.minWidth ?? DEFAULT_MIN_WIDTH;
  const max = def.maxWidth ?? Infinity;
  return Math.max(min, Math.min(max, width));
}

// ── Column group headers ─────────────────────────────────────────────────

export interface GroupHeaderCell {
  /** null = a gap above ungrouped columns. */
  group: GridColumnGroup | null;
  key: string;
  start: number;
  width: number;
  fields: string[];
  depth: number;
}

/** field → its chain of groups, outermost first. */
export function groupPaths(model: GridColumnGroupingModel | undefined): {
  paths: Map<string, GridColumnGroup[]>;
  maxDepth: number;
} {
  const paths = new Map<string, GridColumnGroup[]>();
  let maxDepth = 0;
  const walk = (group: GridColumnGroup, chain: GridColumnGroup[]) => {
    const next = [...chain, group];
    for (const child of group.children) {
      if ("field" in child) {
        paths.set(child.field, next);
        if (next.length > maxDepth) maxDepth = next.length;
      } else walk(child, next);
    }
  };
  for (const group of model ?? []) walk(group, []);
  return { paths, maxDepth };
}

/** One row of merged group header cells per depth, for one section's columns. */
export function groupHeaderRows(
  cols: KCol[],
  paths: Map<string, GridColumnGroup[]>,
  maxDepth: number
): GroupHeaderCell[][] {
  const rows: GroupHeaderCell[][] = [];
  for (let depth = 0; depth < maxDepth; depth += 1) {
    const cells: GroupHeaderCell[] = [];
    let current: GroupHeaderCell | null = null;
    for (const col of cols) {
      const group = paths.get(col.field)?.[depth] ?? null;
      if (current && current.group === group && group !== null) {
        current.width += col.width;
        current.fields.push(col.field);
      } else if (current && current.group === null && group === null) {
        current.width += col.width;
        current.fields.push(col.field);
      } else {
        current = {
          group,
          key: `${depth}:${group?.groupId ?? "∅"}:${col.field}`,
          start: col.start,
          width: col.width,
          fields: [col.field],
          depth,
        };
        cells.push(current);
      }
    }
    rows.push(cells);
  }
  return rows;
}
