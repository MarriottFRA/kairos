/**
 * The grid's surroundings: toolbar, footer, column menu, filter panel, column
 * chooser. These are ordinary components from our UI folder — they sit around
 * the grid and render once, unlike cells.
 */

import { useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Columns3,
  Download,
  EyeOff,
  Filter,
  ListFilter,
  Pin,
  PinOff,
  Plus,
  Search,
  Sigma,
  Trash2,
  X,
} from "lucide-react";
import {
  Button,
  Checkbox,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuDivider,
  MenuItem,
  Popover,
  Select,
  TextField,
  Tooltip,
} from "@/components/ui";
import type {
  GridApi,
  GridColDef,
  GridColumnVisibilityModel,
  GridFilterItem,
  GridFilterModel,
  GridPinnedColumnFields,
  KGridColumnMenuItem,
} from "./types";
import { operatorsFor, resolveValueOptions } from "./model";
import type { GridCtx } from "./internal";

// ── toolbar ────────────────────────────────────────────────────────────────

export function GridToolbar({
  quickValue,
  filterCount,
  onQuickChange,
  onOpen,
}: {
  quickValue: string;
  filterCount: number;
  onQuickChange: (value: string) => void;
  onOpen: (kind: "filter" | "columns" | "export", anchor: HTMLElement) => void;
}) {
  return (
    <div className="kgrid-toolbar">
      <Tooltip title="Columns">
        <IconButton size="small" onClick={(event) => onOpen("columns", event.currentTarget)}>
          <Columns3 size={20} />
        </IconButton>
      </Tooltip>
      <Tooltip title={filterCount > 0 ? `Filters (${filterCount})` : "Filters"}>
        <IconButton
          size="small"
          color={filterCount > 0 ? "primary" : "default"}
          onClick={(event) => onOpen("filter", event.currentTarget)}
        >
          <ListFilter size={20} />
        </IconButton>
      </Tooltip>
      <Tooltip title="Export">
        <IconButton size="small" onClick={(event) => onOpen("export", event.currentTarget)}>
          <Download size={20} />
        </IconButton>
      </Tooltip>
      <div className="ml-2 flex h-8 w-56 items-center gap-1.5 rounded border border-outline px-2 focus-within:border-primary">
        <Search size={16} className="shrink-0 text-muted" />
        <input
          className="min-w-0 flex-1 border-0 bg-transparent text-body2 outline-none placeholder:text-disabled"
          placeholder="Search…"
          value={quickValue}
          onChange={(event) => onQuickChange(event.target.value)}
          aria-label="Search"
        />
        {quickValue !== "" && (
          <button
            type="button"
            className="flex border-0 bg-transparent p-0 text-muted"
            aria-label="Clear search"
            onClick={() => onQuickChange("")}
          >
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

// ── footer ─────────────────────────────────────────────────────────────────

export function GridFooter({
  ctx,
  rowCount,
  totalCount,
  showSelected,
}: {
  ctx: GridCtx;
  rowCount: number;
  totalCount: number;
  showSelected: boolean;
}) {
  useSyncExternalStore(ctx.subscribeRows, () => ctx.store.rowSelectionRev);
  const selected = showSelected ? (ctx.apiRef.current?.getSelectedRowIds().length ?? 0) : 0;
  return (
    <div className="kgrid-footer">
      <span>
        {selected > 0
          ? `${selected.toLocaleString()} row${selected === 1 ? "" : "s"} selected`
          : ""}
      </span>
      <span>
        Total Rows:{" "}
        {rowCount === totalCount
          ? totalCount.toLocaleString()
          : `${rowCount.toLocaleString()} of ${totalCount.toLocaleString()}`}
      </span>
    </div>
  );
}

// ── column menu ────────────────────────────────────────────────────────────

const AGGREGATION_CHOICES = [
  { value: "sum", label: "Aggregate: sum" },
  { value: "avg", label: "Aggregate: average" },
  { value: "min", label: "Aggregate: min" },
  { value: "max", label: "Aggregate: max" },
];

export function ColumnMenu({
  anchor,
  field,
  api,
  def,
  sort,
  pinned,
  canPin,
  extraItems,
  aggregation,
  canAggregate,
  onAggregate,
  onSort,
  onPin,
  onManageColumns,
  onClose,
}: {
  anchor: HTMLElement | null;
  field: string;
  api: GridApi;
  def: GridColDef | undefined;
  sort: "asc" | "desc" | undefined;
  pinned: GridPinnedColumnFields;
  canPin: boolean;
  extraItems?: (field: string, close: () => void) => KGridColumnMenuItem[];
  /** The column's current aggregation function, if any. */
  aggregation?: string;
  /** False when the model is controlled with nobody listening for changes. */
  canAggregate?: boolean;
  onAggregate?: (name: string | null) => void;
  onSort: (direction: "asc" | "desc" | null) => void;
  onPin: (side: "left" | "right" | null) => void;
  onManageColumns: () => void;
  onClose: () => void;
}) {
  const sortable = def?.sortable !== false;
  const side = pinned.left?.includes(field) ? "left" : pinned.right?.includes(field) ? "right" : null;
  const extra = extraItems ? extraItems(field, onClose) : [];
  const aggregable =
    Boolean(canAggregate && onAggregate) && def?.type === "number" && def.aggregable !== false;
  const run = (action: () => void) => () => {
    onClose();
    action();
  };
  const item = (key: string, icon: ReactNode, label: ReactNode, action: () => void, disabled?: boolean) => (
    <MenuItem key={key} dense onClick={run(action)} disabled={disabled}>
      <ListItemIcon>{icon}</ListItemIcon>
      <ListItemText>{label}</ListItemText>
    </MenuItem>
  );

  return (
    <Menu open anchorEl={anchor} onClose={onClose}>
      {sortable && sort !== "asc" && item("asc", <ArrowUp size={18} />, "Sort by ASC", () => onSort("asc"))}
      {sortable && sort !== "desc" && item("desc", <ArrowDown size={18} />, "Sort by DESC", () => onSort("desc"))}
      {sortable && sort && item("unsort", <span className="w-[18px]" />, "Unsort", () => onSort(null))}
      {sortable && <MenuDivider />}
      {canPin && def?.pinnable !== false && side !== "left" && item("pl", <Pin size={18} />, "Pin to left", () => onPin("left"))}
      {canPin && def?.pinnable !== false && side !== "right" && item("pr", <Pin size={18} className="-scale-x-100" />, "Pin to right", () => onPin("right"))}
      {canPin && side && item("unpin", <PinOff size={18} />, "Unpin", () => onPin(null))}
      {canPin && def?.pinnable !== false && <MenuDivider />}
      {def?.filterable !== false && item("filter", <Filter size={18} />, "Filter", () => api.showFilterPanel(field))}
      {def?.hideable !== false && item("hide", <EyeOff size={18} />, "Hide column", () => api.setColumnVisibility(field, false))}
      {item("manage", <Columns3 size={18} />, "Manage columns", onManageColumns)}
      {aggregable && <MenuDivider />}
      {aggregable &&
        AGGREGATION_CHOICES.filter((choice) => choice.value !== aggregation).map((choice) =>
          item("agg-" + choice.value, <Sigma size={18} />, choice.label, () => onAggregate?.(choice.value))
        )}
      {aggregable && aggregation && item("agg-none", <span className="w-[18px]" />, "Remove aggregation", () => onAggregate?.(null))}
      {extra.length > 0 && <MenuDivider />}
      {extra.map((entry) =>
        item(entry.key, entry.icon ?? <span className="w-[18px]" />, entry.label, entry.onClick, entry.disabled)
      )}
    </Menu>
  );
}

// ── export menu ────────────────────────────────────────────────────────────

export function ExportMenu({
  anchor,
  onCsv,
  onExcel,
  onClose,
}: {
  anchor: HTMLElement | null;
  onCsv: () => void;
  onExcel?: () => void;
  onClose: () => void;
}) {
  return (
    <Menu open anchorEl={anchor} onClose={onClose}>
      <MenuItem
        dense
        onClick={() => {
          onClose();
          onCsv();
        }}
      >
        Download as CSV
      </MenuItem>
      {onExcel && (
        <MenuItem
          dense
          onClick={() => {
            onClose();
            onExcel();
          }}
        >
          Download as Excel
        </MenuItem>
      )}
    </Menu>
  );
}

// ── column chooser ─────────────────────────────────────────────────────────

export function ColumnsPanel({
  anchor,
  columns,
  visibility,
  onChange,
  onClose,
}: {
  anchor: HTMLElement | null;
  columns: GridColDef[];
  visibility: GridColumnVisibilityModel;
  onChange: (model: GridColumnVisibilityModel) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const hideable = columns.filter((def) => def.hideable !== false);
  const shown = hideable.filter(
    (def) => needle === "" || (def.headerName ?? def.field).toLowerCase().includes(needle)
  );
  const allVisible = hideable.every((def) => visibility[def.field] !== false);

  return (
    <Popover open anchorEl={anchor} onClose={onClose} paperClassName="w-[300px]">
      <div className="p-2">
        <TextField
          size="small"
          fullWidth
          autoFocus
          placeholder="Search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <div className="max-h-[320px] overflow-auto px-1">
        {shown.map((def) => (
          <label key={def.field} className="flex cursor-pointer items-center gap-1 text-body2">
            <Checkbox
              size="small"
              checked={visibility[def.field] !== false}
              onChange={(_event, checked) => onChange({ ...visibility, [def.field]: checked })}
            />
            <span className="truncate">{def.headerName ?? def.field}</span>
          </label>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-line p-1">
        <label className="flex cursor-pointer items-center gap-1 text-body2">
          <Checkbox
            size="small"
            checked={allVisible}
            indeterminate={!allVisible && hideable.some((def) => visibility[def.field] !== false)}
            onChange={(_event, checked) =>
              onChange(
                checked
                  ? Object.fromEntries(Object.keys(visibility).map((field) => [field, true]))
                  : { ...visibility, ...Object.fromEntries(hideable.map((def) => [def.field, false])) }
              )
            }
          />
          Show/Hide All
        </label>
        <Button size="small" onClick={() => onChange({})}>
          Reset
        </Button>
      </div>
    </Popover>
  );
}

// ── filter panel ───────────────────────────────────────────────────────────

function defaultOperator(def: GridColDef | undefined): string {
  return operatorsFor(def ?? { field: "" })[0].value;
}

export function FilterPanel({
  anchor,
  columns,
  model,
  onChange,
  onClose,
}: {
  anchor: HTMLElement | null;
  columns: GridColDef[];
  model: GridFilterModel;
  onChange: (model: GridFilterModel) => void;
  onClose: () => void;
}) {
  const filterable = columns.filter((def) => def.filterable !== false && def.type !== "actions");
  const byField = new Map(filterable.map((def) => [def.field, def]));
  const items = model.items;

  const setItems = (next: GridFilterItem[]) => onChange({ ...model, items: next });
  const patch = (index: number, change: Partial<GridFilterItem>) =>
    setItems(items.map((entry, i) => (i === index ? { ...entry, ...change } : entry)));
  const add = () => {
    const first = filterable[0];
    if (!first) return;
    setItems([...items, { id: Date.now(), field: first.field, operator: defaultOperator(first) }]);
  };

  // An empty panel is a dead end; open it ready to type, as the old grid did.
  const rows = items.length > 0 ? items : [];

  return (
    <Popover open anchorEl={anchor} onClose={onClose} paperClassName="w-[640px] max-w-[92vw]">
      <div className="flex max-h-[360px] flex-col gap-2 overflow-auto p-3">
        {rows.length === 0 && <span className="text-body2 text-muted">No filters applied.</span>}
        {rows.map((entry, index) => {
          const def = byField.get(entry.field);
          const operators = operatorsFor(def ?? { field: entry.field });
          const operator = operators.find((op) => op.value === entry.operator) ?? operators[0];
          return (
            <div key={entry.id ?? index} className="flex items-end gap-2">
              <IconButton size="small" aria-label="Remove filter" onClick={() => setItems(items.filter((_, i) => i !== index))}>
                <X size={18} />
              </IconButton>
              <div className="w-[76px] shrink-0">
                {index > 0 && (
                  <Select
                    variant="standard"
                    size="small"
                    fullWidth
                    disabled={index > 1}
                    value={model.logicOperator ?? "and"}
                    onChange={(event) => onChange({ ...model, logicOperator: event.target.value as "and" | "or" })}
                  >
                    <MenuItem value="and">And</MenuItem>
                    <MenuItem value="or">Or</MenuItem>
                  </Select>
                )}
              </div>
              <div className="w-[170px] shrink-0">
                <Select
                  variant="standard"
                  size="small"
                  fullWidth
                  value={entry.field}
                  onChange={(event) => {
                    const next = byField.get(String(event.target.value));
                    patch(index, { field: String(event.target.value), operator: defaultOperator(next), value: undefined });
                  }}
                >
                  {filterable.map((option) => (
                    <MenuItem key={option.field} value={option.field}>
                      {option.headerName ?? option.field}
                    </MenuItem>
                  ))}
                </Select>
              </div>
              <div className="w-[140px] shrink-0">
                <Select
                  variant="standard"
                  size="small"
                  fullWidth
                  value={operator.value}
                  onChange={(event) => patch(index, { operator: String(event.target.value), value: undefined })}
                >
                  {operators.map((op) => (
                    <MenuItem key={op.value} value={op.value}>
                      {op.label}
                    </MenuItem>
                  ))}
                </Select>
              </div>
              <div className="min-w-0 flex-1">
                {!operator.unary && (
                  <FilterValue def={def} multi={Boolean(operator.multi)} value={entry.value} onChange={(value) => patch(index, { value })} />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between border-t border-line p-1">
        <Button size="small" startIcon={<Plus size={18} />} onClick={add}>
          Add filter
        </Button>
        <Button size="small" startIcon={<Trash2 size={18} />} disabled={items.length === 0} onClick={() => setItems([])}>
          Remove all
        </Button>
      </div>
    </Popover>
  );
}

function FilterValue({
  def,
  multi,
  value,
  onChange,
}: {
  def: GridColDef | undefined;
  multi: boolean;
  value: any;
  onChange: (value: any) => void;
}) {
  if (def?.type === "boolean") {
    return (
      <Select variant="standard" size="small" fullWidth value={value ?? "any"} onChange={(event) => onChange(event.target.value)}>
        <MenuItem value="any">any</MenuItem>
        <MenuItem value="true">true</MenuItem>
        <MenuItem value="false">false</MenuItem>
      </Select>
    );
  }
  if (def?.type === "singleSelect" && !multi) {
    const options = resolveValueOptions(def);
    return (
      <Select variant="standard" size="small" fullWidth value={value ?? ""} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => {
          const optionValue = typeof option === "object" && option !== null ? option.value : option;
          const label = typeof option === "object" && option !== null ? option.label : String(option);
          return (
            <MenuItem key={String(optionValue)} value={optionValue}>
              {label}
            </MenuItem>
          );
        })}
      </Select>
    );
  }
  if (multi) {
    // Comma-separated list: "a, b, c".
    return (
      <TextField
        variant="standard"
        size="small"
        fullWidth
        placeholder="Values, comma-separated"
        value={Array.isArray(value) ? value.join(", ") : ""}
        onChange={(event) =>
          onChange(
            event.target.value
              .split(",")
              .map((part) => part.trim())
              .filter((part, i, all) => part !== "" || i === all.length - 1)
          )
        }
      />
    );
  }
  return (
    <TextField
      variant="standard"
      size="small"
      fullWidth
      autoFocus
      placeholder="Filter value"
      type={def?.type === "number" ? "number" : def?.type === "date" || def?.type === "dateTime" ? "date" : "text"}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
