/**
 * PositionsGrid — the KGrid wrapper for the Positions page.
 * -----------------------------------------------------------
 * Columns and section groups are generated from the field catalog
 * (columnFactory). The grid owns editing mechanics: cell edits and clipboard
 * pastes both flow through processRowUpdate, so sanitization and the save
 * queue get every change for free. Masked PII cells are non-editable — that
 * closes typing AND paste in one place.
 */

import { memo, useCallback, useMemo, useRef, useState } from "react";
import {
  CircleAlert,
  CircleCheck,
  ClipboardPaste,
  Columns3,
  Copy,
  MoreVertical,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  CircularProgress,
  iconSize,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
} from "@/components/ui";
import { KGrid, GRID_CHECKBOX_SELECTION_COL_DEF } from "@/components/kgrid";
import type {
  GridApiRef,
  GridCellParams,
  GridColDef,
  GridFilterModel,
  GridInitialState,
  GridRenderCellParams,
  GridRowClassNameParams,
  GridRowId,
  GridRowSelectionModel,
  GridVisibleRows,
  KGridColumnMenuItem,
  KGridEvent,
} from "@/components/kgrid";
import "./positionsGrid.css";
import {
  COLLAPSIBLE_MONTH_FAMILIES,
  collapsibleMonthKeys,
  FieldCatalog,
  INPUT_BASIS_KEY,
  SectionId,
  vectorKey,
} from "../../shared/positions/fields";
import { AccountOption, DepartmentOption } from "../../shared/mappingTables/types";
import { HotelClusterDto } from "../../shared/hotelClusters/ipc";
import { clusterMapById } from "../../shared/hotelClusters/resolve";
import { BlockDto } from "../../shared/blocks/ipc";
import type { DerivedRowValuesRef } from "../../shared/positions/derivedRowValues";
import { PositionRow } from "../../shared/positions/rowModel";
import {
  departmentCodeOf,
  departmentUnassigned,
  rowDepartmentWritable,
} from "../../shared/positions/writeScope";
import { DepartmentPickList } from "../../shared/positions/departmentPickList";
import type { DepartmentWritePolicy } from "../../shared/kairosSync/writePolicy";
import { RowSaveStatus } from "../../services/positionsWriteQueue";
import CellSelectionStats from "../common/CellSelectionStats";
import {
  copyGridSelectionToClipboard,
  pasteClipboardIntoGrid,
} from "../common/gridClipboardActions";
import {
  buildColumnGroupingModel,
  buildColumns,
  cellEditable,
} from "./columnFactory";
import {
  buildBlockColumns,
  buildBlockGroupingEntries,
  poolWeightGate,
} from "./blockColumns";
import {
  healCollapsedFamilies,
  healMovedColumn,
  healNewColumn,
} from "./gridLayout";

export const ROW_HEIGHT = 36;
/** Two lines: the short name (up to 2 rows) over the muted unit tag. */
export const HEADER_HEIGHT = 54;
/** One short line — plus room for the "Add column" button the PII band carries. */
export const GROUP_HEADER_HEIGHT = 34;

// ── Stable prop identities ──
// KGrid is memoised on its props and asks that every non-primitive one keep a
// stable reference between renders (see the note on the KGrid export). Every
// object literal handed to the grid inline is a NEW identity each render, and
// the grid reacts to identity, not content — most damagingly filterModel, whose
// memo is keyed by reference and re-runs the whole row pipeline
// (filter -> sort -> group -> aggregate) over every row.
// At a thousand positions that turns any incidental parent render into real
// lag, so these live at module scope or behind a memo, never inline.

const NO_GROUPING: string[] = [];
const DEPT_GROUPING = ["departmentCode"];
const NO_QUICK_FILTER: string[] = [];
const NO_VISIBLE_ROWS: GridVisibleRows = { rows: [], rowIdToIndexMap: new Map() };

/**
 * Row classes: retained-but-inactive, and locked.
 *
 * `locked` is passed in rather than closed over because this function is called
 * for every rendered row on every store update — building a new closure per
 * render would defeat the grid's own memoisation of the prop.
 */
function rowClassNameFor(
  locked: (row: PositionRow) => boolean,
  needsDepartment: (row: PositionRow) => boolean
): (params: GridRowClassNameParams) => string {
  return (params) => {
    const row = params.row as PositionRow | undefined;
    if (!row) return "";
    const classes: string[] = [];
    if (row.active === false) classes.push("pos-row--inactive");
    // Somebody else is editing this department. Without a visual cue the only
    // signal is that double-click quietly does nothing, which reads as a broken
    // grid rather than as a rule.
    if (locked(row)) classes.push("pos-row--locked");
    // Mutually exclusive with locked by construction: a row with no department
    // is writable for anyone who holds one, and this only applies to people who
    // cannot publish it as it stands.
    else if (needsDepartment(row)) classes.push("pos-row--needsDepartment");
    return classes.join(" ");
  };
}

// The grid's look — section tints, row states, the editable-cell affordance —
// lives in ./positionsGrid.css, keyed off the `pos-grid` class given to KGrid.

export interface PositionsGridProps {
  rows: PositionRow[];
  catalog: FieldCatalog;
  /** Options for the Department type-ahead; empty = free-text fallback. */
  departments: DepartmentOption[];
  /** Whole account_maps cache for the account type-aheads; empty = free-text
   *  fallback. Each account field narrows it to its own subset (A9…, A5…). */
  accounts: AccountOption[];
  /**
   * Vacation cost, derived manhours, derived FTE and live block totals per row
   * — everything the grid shows but does not store.
   *
   * One ref rather than four maps because all four change on every committed
   * edit: as props they were column-memo dependencies, so a single cell commit
   * rebuilt ~100 colDefs and re-rendered every mounted row. The ref's identity
   * never changes, so the columns survive; the cell callbacks read through it
   * when they run. See shared/positions/derivedRowValues.
   */
  derived: DerivedRowValuesRef;
  /** Hotel-cluster definitions for the Cluster picker + Multiplier column;
   *  empty until loaded (the Cluster field then degrades to plain text). */
  hotelClusters: HotelClusterDto[];
  /** The selected hotel — whose weight in an assigned cluster flexes a row. */
  currentOu: string | null;
  /** OU -> hotel name, for naming the hotels a cluster position is shared with. */
  hotelNames?: ReadonlyMap<string, string>;
  /** The hotel's blocks — each renders as a column band after the sections. */
  blocks: BlockDto[];
  masked: boolean;
  /**
   * What this user may write, from the published plan's
   * `/department-ownership`. Omit (undefined) when the plan was never published:
   * the local file is then the only copy and every row is editable, which is how
   * the app behaved before server sync and how it must keep behaving for a hotel
   * that never opts in.
   *
   * Sets inside, because `cellEditable` consults it for every rendered cell on
   * every grid store update — see the resolver in columnFactory.
   */
  writePolicy?: DepartmentWritePolicy;
  /**
   * Which departments the picker may OFFER, and which it shows greyed.
   *
   * Separate from `writePolicy` and from `departments` on purpose. The lock
   * answers "may I edit this row"; this answers "what may I turn it into". Both
   * are now derived from the same policy — an owner can assign a department that
   * has no rows in it yet, and cannot assign one they have delegated away — but
   * this one also has to decide what to grey and what to hide. Omit for no
   * restriction.
   */
  departmentPicks?: DepartmentPickList;
  /** An administrator holds a support lease, or the plan is archived. */
  planLocked?: boolean;
  /**
   * Why each locked department is locked, in the words for whoever is reading.
   *
   * The grid greys what it cannot write and there is deliberately no banner
   * listing the departments somebody else holds — the Sync page answers who has
   * them and why. But the row menu was already going to say something, and
   * "not yours to edit" is the one sentence that fits every case and explains
   * none of them. Same map the department picker uses, so the two cannot drift.
   *
   * Omit for no restriction; a code that is not in the map falls back.
   */
  lockReasonByDepartment?: ReadonlyMap<string, string>;
  /**
   * Ask the server again, ignoring anything this computer remembers.
   *
   * Offered on locked rows only, and it disappears the moment the row is
   * writable. A lock that is wrong is invisible from here — the grid cannot tell
   * a stale cached answer from a current one — so the escape hatch belongs on
   * the screen where somebody actually hits the wall, not only on the Sync page
   * they would have to think to visit.
   */
  onRecheckAccess?: () => void;
  /**
   * May this user change the hotel's setup — columns, blocks, schemes?
   *
   * Used here only to decide whether an unassigned row is worth flagging: a row
   * with no department can be published by somebody with structure rights and by
   * nobody else, so for an owner it is a choice and for a delegate it is an
   * unfinished row. Defaults to true, which flags nothing.
   */
  structureEditable?: boolean;
  groupByDept: boolean;
  /** False (the default) filters the grid down to budgeted positions. */
  showInactive: boolean;
  loading: boolean;
  quickFilter: string;
  /**
   * The column filters the user built in the filter panel — owned by the page
   * so they survive the remount an added column forces (see `gridEpoch`).
   *
   * This must be paired with `onFilterModelChange`: a passed model is controlled
   * state, and a controlled model with no change handler makes the prop win
   * over every write the panel attempts — which silently breaks the whole
   * panel, not just the filters we set ourselves.
   */
  filterModel: GridFilterModel;
  onFilterModelChange: (model: GridFilterModel) => void;
  statusByRow: ReadonlyMap<string, RowSaveStatus>;
  restoredState: GridInitialState | null;
  apiRef: GridApiRef;
  /** Sanitize + optimistic update + enqueue; returns the row the grid keeps. */
  onRowUpdate: (newRow: PositionRow, oldRow: PositionRow) => PositionRow;
  onRowUpdateError: (error: unknown) => void;
  /** Checked row ids, for the toolbar's bulk actions. */
  onSelectionChange: (ids: string[]) => void;
  onDuplicate: (row: PositionRow) => void;
  onDelete: (row: PositionRow) => void;
  /** Opens the row as a form. `field` is the cell the user was on, so the
   *  dialog can focus it — the grid itself stays fully editable either way. */
  onEditRow: (row: PositionRow, field?: string) => void;
  onPasteStart: () => void;
  onPasteEnd: () => void;
  /** "+" on an extendable section banner (Employee PII). */
  onAddField: (section: SectionId) => void;
  /** Column-menu "Remove column" — only offered for user-added columns. */
  onRemoveField: (key: string) => void;
  /** The gear on the banner — opens the "Recently removed" surface. */
  onManageColumns: () => void;
  /** The cog on the Vacation band — opens the hotel-year vacation policy. */
  onVacationSettings?: () => void;
  /** The cog on a block band — opens the block's config dialog. */
  onEditBlock: (block: BlockDto) => void;
}

/** The gutter columns and the grid's own — status dot, row menu, checkbox, the
 *  row-grouping column. None of them hold a value, and the grid's own range
 *  selection refuses its internal ones too, so neither the keyboard shortcuts
 *  nor the menu item offer to select them. */
function isDataColumn(field: string): boolean {
  return (
    field !== "_status" &&
    field !== "_actions" &&
    field !== GRID_CHECKBOX_SELECTION_COL_DEF.field &&
    !field.startsWith("__")
  );
}

/** Take a keystroke off both the grid and the browser. `defaultGridPrevented`
 *  only stops the grid's own handlers — and since the grid is the thing that
 *  would normally have called preventDefault for an arrow or a space,
 *  suppressing it without this leaves the scroller free to scroll underneath
 *  the shortcut. */
function claim(event: KGridEvent<React.KeyboardEvent>): void {
  event.defaultGridPrevented = true;
  event.preventDefault();
}

function partition<T>(items: T[], predicate: (item: T) => boolean): [T[], T[]] {
  const yes: T[] = [];
  const no: T[] = [];
  for (const item of items) (predicate(item) ? yes : no).push(item);
  return [yes, no];
}

function StatusCell({ status }: { status: RowSaveStatus | undefined }) {
  if (!status) return null;
  switch (status) {
    case "dirty":
      return (
        <Tooltip title="Unsaved changes">
          <span className="block size-2 rounded-full bg-warning" />
        </Tooltip>
      );
    case "saving":
      return <CircularProgress size={12} thickness={5} />;
    case "saved":
      return <CircleCheck size={16} className="text-success" />;
    case "error":
      return (
        <Tooltip title="Save failed — will retry">
          <span className="inline-flex">
            <CircleAlert size={16} className="text-error" />
          </span>
        </Tooltip>
      );
  }
}

function PositionsGrid({
  rows,
  catalog,
  departments,
  accounts,
  derived,
  hotelClusters,
  currentOu,
  hotelNames,
  blocks,
  masked,
  writePolicy,
  departmentPicks,
  planLocked,
  lockReasonByDepartment,
  onRecheckAccess,
  structureEditable = true,
  groupByDept,
  showInactive,
  loading,
  quickFilter,
  filterModel,
  onFilterModelChange,
  statusByRow,
  restoredState,
  apiRef,
  onRowUpdate,
  onRowUpdateError,
  onSelectionChange,
  onDuplicate,
  onDelete,
  onEditRow,
  onPasteStart,
  onPasteEnd,
  onAddField,
  onRemoveField,
  onManageColumns,
  onVacationSettings,
  onEditBlock,
}: PositionsGridProps) {
  // How many times this component rendered, in dev only (statically eliminated
  // from production). Pairs with the [liveSim] line on the Positions page: a
  // committed edit should move this by one (two under StrictMode), and an
  // unrelated toast or dialog should not move it at all. Deliberately per
  // COMPONENT, never per row or per cell — electron-log writes to disk, and a
  // per-cell log turns a slow frame into thousands of writes and makes the app
  // look hung, which misattributes the very problem you are measuring.
  const renderCount = useRef(0);
  if (import.meta.env.DEV) {
    renderCount.current += 1;
    console.debug(`[grid] render #${renderCount.current} — ${rows.length} rows`);
  }

  const numberFormat = useMemo(() => new Intl.NumberFormat(), []);

  const controlKeys = useMemo(
    () =>
      new Set(
        catalog.fields
          .filter((def) => def.section === "control")
          .map((def) => def.key)
      ),
    [catalog]
  );

  // Only user-added columns can be removed; the menu item hides for the rest.
  const removableKeys = useMemo(
    () =>
      new Set(
        catalog.fields
          .filter((def) => def.origin === "USER")
          .map((def) => def.key)
      ),
    [catalog]
  );

  // ── Excel-style column navigation and selection ──
  //
  // Setting a merit increase down four hundred rows must not mean four hundred
  // keystrokes or a mouse drag the length of the plan, so the modified vertical
  // arrows jump and extend to the end of the column. KGrid has its own
  // Ctrl+Arrow, but it lands on whatever row is last — a group header included
  // — where these stop on the last POSITION; so the vertical family is claimed
  // here, ahead of the grid (onCellKeyDown runs first). Everything else stays
  // the grid's: horizontal arrows, Ctrl+C/V, Ctrl+D fill-down, Ctrl+R
  // fill-right, Ctrl+A select-all-rows, Ctrl+Z/Y.
  //
  // All of it hangs off the onCellKeyDown handler that already exists and one
  // ref, so the grid gains no listener, no memo and no prop: the cost is a few
  // comparisons per keydown and nothing whatsoever per render.

  /** Rows in the order the grid shows them, plus the id -> index map. This is
   *  the very list `selectCellRange` and `getRowIndexRelativeToVisibleRows`
   *  read, so indices taken from it always line up; and the grid caches it per
   *  row list, so reading it on a held-down key recomputes nothing. */
  const visibleRows = useCallback(
    () => apiRef.current?.getVisibleRows() ?? NO_VISIBLE_ROWS,
    [apiRef]
  );

  /** Group headers are real entries in that list but are not cells anyone
   *  means to land on. */
  const isLeafRow = useCallback(
    (id: GridRowId) => apiRef.current?.getRowNode(id)?.type === "leaf",
    [apiRef]
  );

  /** The first (up) or last (down) row the cursor can occupy. Walks inward from
   *  the end rather than filtering the list — in practice it stops on the first
   *  or second entry, so a thousand-row plan costs the same as a ten-row one. */
  const edgeRowId = useCallback(
    (direction: 1 | -1): GridRowId | null => {
      const { rows } = visibleRows();
      const from = direction === 1 ? rows.length - 1 : 0;
      for (let i = from; i >= 0 && i < rows.length; i -= direction) {
        if (isLeafRow(rows[i].id)) return rows[i].id;
      }
      return null;
    },
    [visibleRows, isLeafRow]
  );

  /** One row along from `fromId`, skipping group headers, or null at the end. */
  const stepRowId = useCallback(
    (fromId: GridRowId, direction: 1 | -1): GridRowId | null => {
      const { rows, rowIdToIndexMap } = visibleRows();
      const index = rowIdToIndexMap.get(fromId);
      if (index === undefined) return null;
      for (let i = index + direction; i >= 0 && i < rows.length; i += direction) {
        if (isLeafRow(rows[i].id)) return rows[i].id;
      }
      return null;
    },
    [visibleRows, isLeafRow]
  );

  const scrollToRow = useCallback(
    (id: GridRowId) => {
      const index = visibleRows().rowIdToIndexMap.get(id);
      if (index !== undefined) apiRef.current?.scrollToIndexes({ rowIndex: index });
    },
    [apiRef, visibleRows]
  );

  /** Every cell of one column. Shared by Ctrl+Space and the column menu item. */
  const onSelectColumn = useCallback(
    (field: string) => {
      if (!isDataColumn(field)) return;
      const top = edgeRowId(-1);
      const bottom = edgeRowId(1);
      if (top === null || bottom === null) return;
      apiRef.current?.selectCellRange({ id: top, field }, { id: bottom, field });
    },
    [apiRef, edgeRowId]
  );

  // The moving end of a keyboard-built range. The grid keeps the same thing in
  // its own store and does not expose it, so the moment we handle any
  // Shift+Arrow ourselves we own the whole vertical family — one ref, read by
  // both directions, so the Shift+Up after a Ctrl+Shift+Down trims the range
  // by one instead of collapsing it.
  //
  // The grid deliberately leaves focus on the anchor while a range is being
  // extended, so `params` still reports the anchor on every one of these
  // keystrokes. That gives the staleness check for free: if params no longer
  // matches, the user clicked or navigated away and this is a new range.
  const rangeEnd = useRef<{ anchorId: GridRowId; anchorField: string; endId: GridRowId } | null>(
    null
  );

  // Two entries of our own on the column header menu, after the grid's:
  // "Select column" — the mouse route to what Ctrl+Space does from the
  // keyboard — and "Remove column", offered only for user-added columns.
  // The grid closes the menu before running the pick.
  const columnMenuItems = useCallback(
    (field: string): KGridColumnMenuItem[] => {
      const items: KGridColumnMenuItem[] = [];
      if (isDataColumn(field)) {
        items.push({
          key: "select-column",
          label: "Select column (Ctrl+Space)",
          icon: <Columns3 size={18} />,
          onClick: () => onSelectColumn(field),
        });
      }
      if (removableKeys.has(field)) {
        items.push({
          key: "remove-column",
          label: "Remove column…",
          icon: <Trash2 size={18} />,
          onClick: () => onRemoveField(field),
        });
      }
      return items;
    },
    [removableKeys, onRemoveField, onSelectColumn]
  );

  const maskableKeys = useMemo(
    () =>
      new Set(
        catalog.fields.filter((def) => def.maskable).map((def) => def.key)
      ),
    [catalog]
  );

  /**
   * Is this row in a department the user may write?
   *
   * The row-menu counterpart to `cellEditable`'s department gate, kept as one
   * inline predicate rather than another cache: it runs once per row render for
   * the row class, and once when a row's menu is opened.
   */
  const rowWritable = useCallback(
    (row: PositionRow): boolean =>
      rowDepartmentWritable(row, { writePolicy, planLocked }),
    [writePolicy, planLocked]
  );

  /**
   * Created, editable, and not finished: no department yet.
   *
   * Only worth marking for somebody who cannot publish a department-less row —
   * an owner can, so for them an unclassified row is a choice rather than an
   * omission. Warning-tinted rather than disabled-tinted, because unlike a
   * locked row this one IS editable.
   */
  const rowNeedsDepartment = useCallback(
    (row: PositionRow): boolean =>
      !structureEditable && departmentUnassigned(row, { writePolicy }),
    [writePolicy, structureEditable]
  );

  const getRowClassName = useMemo(
    () => rowClassNameFor((row) => !rowWritable(row), rowNeedsDepartment),
    [rowWritable, rowNeedsDepartment]
  );

  // ── The row menu (the gutter's "⋮") ──
  // One menu for the whole grid, anchored where the button was, rather than a
  // menu per row: the cell is a bare button, and opening the menu re-renders
  // this wrapper only — every prop handed to KGrid keeps its identity. The
  // items are built for the one row whose menu is open, when it opens.
  const [rowMenu, setRowMenu] = useState<{
    position: { top: number; left: number };
    row: PositionRow;
  } | null>(null);
  // What the menu last showed, so its items do not vanish while it fades out.
  const lastRowMenu = useRef(rowMenu);
  if (rowMenu) lastRowMenu.current = rowMenu;
  const closeRowMenu = useCallback(() => setRowMenu(null), []);
  const openRowMenu = useCallback((row: PositionRow, anchor: Element) => {
    const rect = anchor.getBoundingClientRect();
    setRowMenu({ position: { top: rect.bottom, left: rect.left }, row });
  }, []);

  const columns = useMemo<GridColDef<PositionRow>[]>(() => {
    const statusColumn: GridColDef<PositionRow> = {
      field: "_status",
      headerName: "",
      width: 40,
      minWidth: 40,
      sortable: false,
      filterable: false,
      editable: false,
      disableColumnMenu: true,
      disableReorder: true,
      disableExport: true,
      align: "center",
      display: "flex",
      renderCell: (params: GridRenderCellParams<PositionRow>) => (
        <StatusCell status={statusByRow.get(String(params.id))} />
      ),
    };

    // Both row actions live behind the one overflow menu in the gutter — an
    // inline duplicate icon would double the gutter's width for an action
    // nobody reaches for mid-scan.
    // The cell itself is one bare button — the gutter leads the grid, so it is
    // on screen for every visible row until you scroll well to the right, and
    // anything heavier would be paid per row. The menu it opens is the single
    // one this component renders (see `rowMenu` above). Out of the tab order:
    // the grid owns keyboard focus, and Enter/Space on this cell opens the menu
    // (handleCellKeyDown).
    const actionsColumn: GridColDef<PositionRow> = {
      field: "_actions",
      headerName: "",
      width: 44,
      minWidth: 44,
      sortable: false,
      filterable: false,
      editable: false,
      resizable: false,
      disableColumnMenu: true,
      disableReorder: true,
      disableExport: true,
      align: "center",
      display: "flex",
      renderCell: (params: GridRenderCellParams<PositionRow>) => (
        <button
          type="button"
          className="pos-row-menu"
          aria-label="Row actions"
          aria-haspopup="menu"
          tabIndex={-1}
          onClick={(event) => openRowMenu(params.row, event.currentTarget)}
        >
          <MoreVertical size={18} />
        </button>
      ),
    };

    // The gutter's members lead the array, which is the only thing keeping them
    // together now that nothing is pinned.
    const [controlColumns, dataColumns] = partition(
      buildColumns(catalog, { masked, numberFormat, departments, departmentPicks, accounts, derived, hotelClusters, currentOu, hotelNames }),
      (column) => controlKeys.has(column.field)
    );

    // Block bands trail the catalog sections — user-defined calculations after
    // the built-in data, in the user's own order.
    const blockColumns = buildBlockColumns(blocks, { numberFormat, accounts, departments, derived });

    return [statusColumn, ...controlColumns, actionsColumn, ...dataColumns, ...blockColumns];
    // `derived` is a ref whose identity never changes — it is listed for
    // honesty, not because it can fire. Nothing left in this array moves on a
    // committed cell edit, which is the point: rebuilding these ~100 colDefs
    // re-runs the grid's whole column pipeline and re-renders every mounted row.
    // Before adding a dependency here, check it cannot change per edit.
  }, [catalog, controlKeys, masked, numberFormat, departments, departmentPicks, accounts, derived, hotelClusters, currentOu, hotelNames, blocks, statusByRow, openRowMenu]);

  const columnGroupingModel = useMemo(
    () => [
      ...buildColumnGroupingModel(catalog, onAddField, onManageColumns, onVacationSettings),
      ...buildBlockGroupingEntries(blocks, onEditBlock),
    ],
    [catalog, onAddField, onManageColumns, onVacationSettings, blocks, onEditBlock]
  );

  // The row-aware half of "can this be edited" (masked PII, the locked basic-
  // salary faces, the single-hotel cluster rule) lives in columnFactory so the
  // Edit Position form applies exactly the same rules to the same row.
  const editabilityCtx = useMemo(
    () => ({
      masked,
      maskableKeys,
      hotelClusters,
      currentOu,
      // cellEditable runs per rendered cell (and again per cell of a paste or
      // a fill) — so the cluster lookup it does must be O(1).
      clusterById: clusterMapById(hotelClusters),
      // Server-side write scope. A new ownership answer produces a new ctx, and
      // therefore fresh per-row caches both here and in columnFactory — which is
      // what makes a revoked delegation lock the grid on the next render rather
      // than at the next remount.
      writePolicy,
      planLocked,
      // Pooled blocks whose rule decides membership: the weight cell of a row
      // the rule leaves out has nothing to set.
      poolWeightEditable: poolWeightGate(blocks),
    }),
    [masked, maskableKeys, hotelClusters, currentOu, writePolicy, planLocked, blocks]
  );

  // Memo for the answer above, keyed row -> field.
  //
  // The grid asks isCellEditable for every editable cell it renders (the answer
  // paints the input affordance), and again for every cell a paste, a fill or a
  // Delete touches and on every double-click and keystroke that might open an
  // editor — for a value that cannot change unless the row object or the
  // context does.
  //
  // Keyed on the row object, same copy-on-write argument as the caches in
  // columnFactory: sanitizeRow and setRows always produce fresh objects rather
  // than mutating in place, so a stale row can never be read back. The cache
  // hangs off editabilityCtx, so a mask toggle, a new OU or a changed cluster
  // set builds a new ctx and therefore a new, empty cache.
  const editableCache = useMemo(
    () => new WeakMap<PositionRow, Map<string, boolean>>(),
    [editabilityCtx]
  );

  const isCellEditable = useCallback(
    (params: GridCellParams) => {
      const row = params.row as PositionRow | undefined;
      // Group and aggregation rows are not PositionRows — answer directly
      // rather than caching against a row object the grid rebuilds anyway.
      if (!row) return cellEditable(row, params.colDef, editabilityCtx);
      let byField = editableCache.get(row);
      if (!byField) {
        byField = new Map<string, boolean>();
        editableCache.set(row, byField);
      }
      const cached = byField.get(params.colDef.field);
      if (cached !== undefined) return cached;
      const editable = cellEditable(row, params.colDef, editabilityCtx);
      byField.set(params.colDef.field, editable);
      return editable;
    },
    [editabilityCtx, editableCache]
  );

  // The read-only Department (code) cell is a mirror of the Dept Name pick, so
  // trying to edit it hands you the picker where the choice actually happens:
  // code field -> its `departments` picker field (deptName).
  const editRedirect = useMemo(() => {
    const map = new Map<string, string>();
    // Only when the picker exists — with no reference data both fields are plain
    // text, so there is nowhere better to send the edit.
    if (departments.length === 0) return map;
    for (const def of catalog.fields) {
      const source = def.dropdownSource;
      if (source?.kind === "departments" && source.codeField) {
        map.set(source.codeField, def.key);
      }
    }
    return map;
  }, [catalog, departments]);

  const openPicker = useCallback(
    (id: GridRowId, field: string) => {
      // Defer a frame so the redirect runs after the grid finishes its own
      // click/key handling for the source cell.
      requestAnimationFrame(() => {
        try {
          apiRef.current?.startCellEditMode({ id, field });
          apiRef.current?.setCellFocus(id, field);
        } catch {
          /* focus is best-effort */
        }
      });
    },
    [apiRef]
  );

  const handleCellDoubleClick = useCallback(
    (params: GridCellParams) => {
      const target = editRedirect.get(params.field);
      if (target) openPicker(params.id, target);
    },
    [editRedirect, openPicker]
  );

  const handleCellKeyDown = useCallback(
    (params: GridCellParams, event: KGridEvent<React.KeyboardEvent>) => {
      // The gutter's row menu, from the keyboard. A key that lands on the
      // button itself (it keeps DOM focus after a click) is left to the
      // button's own click, or the menu would open twice.
      if (
        params.field === "_actions" &&
        (event.key === "Enter" || event.key === " ") &&
        params.rowNode.type === "leaf" &&
        !(event.target as HTMLElement).closest?.("button")
      ) {
        claim(event);
        const cell = apiRef.current?.getCellElement(params.id, params.field);
        if (cell) openRowMenu(params.row as PositionRow, cell);
        return;
      }

      // Alt+Enter opens the row as a form, focused on the cell you were on.
      // Deliberately a modifier: the redirect below swallows bare printable
      // keys for type-to-edit, so a plain letter would collide with it.
      if (event.altKey && event.key === "Enter") {
        event.defaultGridPrevented = true;
        onEditRow(params.row as PositionRow, params.field);
        return;
      }

      // ── Column navigation and selection ──
      // Skipped wholesale inside an open editor (where the arrows belong to the
      // input) and for Alt chords (Alt+Enter above, Alt+Up/Down in the form).
      const vertical =
        event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      const ctrl = event.ctrlKey || event.metaKey;
      if (
        params.cellMode !== "edit" &&
        !event.altKey &&
        isDataColumn(params.field) &&
        (vertical !== 0 || (ctrl && event.key === " "))
      ) {
        // Ctrl+Space — the whole column, from anywhere in it. Must be claimed,
        // or the browser's own space handling scrolls the page underneath.
        if (vertical === 0) {
          claim(event);
          onSelectColumn(params.field);
          rangeEnd.current = null;
          return;
        }

        // Plain Ctrl+Arrow — jump to the far end of the column: clear the
        // range, move focus, bring the row into view.
        if (ctrl && !event.shiftKey) {
          claim(event);
          const target = edgeRowId(vertical);
          if (target === null || target === params.id) return;
          apiRef.current?.setCellSelectionModel({});
          apiRef.current?.setCellFocus(target, params.field);
          scrollToRow(target);
          rangeEnd.current = null;
          return;
        }

        // Shift+Arrow extends the range: to the far end with Ctrl, by one row
        // without it. The unmodified case reproduces what the grid already
        // does — taken over only so both directions read the same end from one
        // ref (and skip group headers).
        if (event.shiftKey) {
          claim(event);
          const anchorField = params.field;
          const anchorId = params.id;
          const state = rangeEnd.current;
          const from =
            state && state.anchorId === anchorId && state.anchorField === anchorField
              ? state.endId
              : anchorId;
          const target = ctrl ? edgeRowId(vertical) : stepRowId(from, vertical);
          // Already against the edge — holding the chord down then costs
          // nothing rather than rebuilding the same model on every repeat.
          if (target === null || target === from) return;
          apiRef.current?.selectCellRange(
            { id: anchorId, field: anchorField },
            { id: target, field: anchorField }
          );
          scrollToRow(target);
          rangeEnd.current = { anchorId, anchorField, endId: target };
          return;
        }

        // An unmodified arrow moves focus, which starts any next range afresh.
        rangeEnd.current = null;
      }

      const target = editRedirect.get(params.field);
      if (!target) return;
      // Leave shortcuts (Ctrl/⌘+C to copy the code, etc.) to the grid.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Enter or the first printable key on the code cell jumps into the picker,
      // matching how the grid's own type-to-edit works on editable cells.
      if (event.key === "Enter" || event.key.length === 1) {
        event.defaultGridPrevented = true;
        openPicker(params.id, target);
      }
    },
    [
      editRedirect,
      openPicker,
      openRowMenu,
      onEditRow,
      apiRef,
      edgeRowId,
      stepRowId,
      scrollToRow,
      onSelectColumn,
    ]
  );

  // (One copied row fills every row of the pasted-into range: KGrid's paste
  // repeats a block over a selection that is a whole multiple of it.)

  // ── Right-click Copy / Paste ──
  // Chording Ctrl+C/Ctrl+V is not comfortable for everyone, so both clipboard
  // actions are also on the cell's context menu. The menu calls the grid's own
  // clipboard functions (see gridClipboardActions), so a menu Copy/Paste and a
  // keyboard one are indistinguishable: same range serializer, same Excel-
  // shaped splitter, and every write still passes isCellEditable +
  // processRowUpdate — pasting onto a masked or locked cell stays a no-op.
  //
  // The menu lives on the wrapper div, outside the grid: opening it re-renders
  // the wrapper only, and every prop handed to KGrid keeps its identity, so
  // the grid's own memo skips the render entirely.
  const [cellMenu, setCellMenu] = useState<{
    position: { top: number; left: number };
    id: GridRowId;
    field: string;
  } | null>(null);

  const closeCellMenu = useCallback(() => setCellMenu(null), []);

  const handleGridContextMenu = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      const target = event.target as HTMLElement;
      const cellEl = target.closest<HTMLElement>(".kgrid-cell[data-field]");
      const field = cellEl?.dataset.field;
      const id = cellEl?.closest<HTMLElement>(".kgrid-row[data-id]")?.dataset.id;
      // Headers, the gutter columns and empty space keep the default menu.
      if (!cellEl || !field || id === undefined || !isDataColumn(field)) return;
      // Group headers and the aggregation footer are cells too, but not ones
      // a clipboard action can mean anything on.
      if (apiRef.current?.getRowNode(id)?.type !== "leaf") return;
      event.preventDefault();
      // Excel's convention: right-click inside the selected range acts on the
      // range; outside it, the selection moves to the clicked cell first — so
      // "Paste" always lands where the user just pointed.
      if (!apiRef.current?.isCellSelected(id, field)) {
        apiRef.current?.selectCellRange({ id, field }, { id, field });
        apiRef.current?.setCellFocus(id, field);
      }
      setCellMenu({
        position: { top: event.clientY - 4, left: event.clientX + 2 },
        id,
        field,
      });
    },
    [apiRef]
  );

  const handleMenuCopy = useCallback(() => {
    closeCellMenu();
    copyGridSelectionToClipboard(apiRef);
  }, [apiRef, closeCellMenu]);

  const handleMenuPaste = useCallback(() => {
    const menu = cellMenu;
    closeCellMenu();
    // Fire-and-forget: the paste helper resolves after the clipboard read, by
    // which point the menu has closed and returned focus to the grid.
    if (menu) void pasteClipboardIntoGrid(apiRef, menu);
  }, [apiRef, cellMenu, closeCellMenu]);

  // ── Undo/redo (Ctrl+Z / Ctrl+Y) ──
  // Nothing to wire: KGrid's history records the row each processRowUpdate
  // call replaced, and an undo (or redo) hands that row back through
  // processRowUpdate — the same onRowUpdate pipeline as a typed edit. So an
  // undo sanitizes, cascades (department-code autofill, the salary pair),
  // persists and cluster-syncs exactly as if the user had typed the old value
  // back; it can never look applied while the write queue, the live sim and
  // the store keep the typed value. A paste undoes as one step, row by row
  // through the same path.

  // Inactive positions are hidden rather than removed — they stay in the store,
  // roll forward to next year, and come back with the toggle.
  //
  // Withheld from the grid rather than expressed as a filter item, because the
  // filter model belongs to the user now: an item here would show up as an
  // editable "Active is true" row that snaps back when deleted, and switching
  // the panel's logic operator to OR would OR this rule in and bring the
  // inactive rows straight back.
  const gridRows = useMemo(
    () => (showInactive ? rows : rows.filter((row) => row.active !== false)),
    [rows, showInactive]
  );

  // Selection arrives as {type, ids}: an "exclude" model means everything
  // except `ids`. Resolved to a flat id list before it leaves the grid.
  const handleSelectionChange = useCallback(
    (model: GridRowSelectionModel) => {
      const ids =
        model.type === "exclude"
          ? gridRows.map((row) => row.id).filter((id) => !model.ids.has(id))
          : [...model.ids].map(String);
      onSelectionChange(ids);
    },
    [gridRows, onSelectionChange]
  );

  // Identity matters more than content for all four of these: the grid diffs
  // them by reference and re-runs real work when they change (see the module
  // constants above). Kept behind memos so an unrelated parent render — a save
  // status tick, a toast, a dialog opening — costs the grid nothing.
  const rowGroupingModel = useMemo(
    () => (groupByDept ? DEPT_GROUPING : NO_GROUPING),
    [groupByDept]
  );

  // Two owners, one model: the toolbar's search box owns quickFilterValues, the
  // filter panel owns items. Merged behind a memo so the grid still sees a
  // stable reference (see the stable-prop note above); the search box stays the
  // source of truth for its half either way, since this re-applies it over
  // whatever the panel last sent up.
  const gridFilterModel = useMemo(
    () => ({
      ...filterModel,
      quickFilterValues: quickFilter ? quickFilter.split(/\s+/) : NO_QUICK_FILTER,
    }),
    [filterModel, quickFilter]
  );

  const initialState = useMemo<GridInitialState>(() => {
    // Twelve Additional Cost columns is a lot of width for a family most rows
    // leave empty — they start folded behind their summary column and expand
    // from the chevron on its header (see COLLAPSIBLE_MONTH_FAMILIES).
    const monthKeys = collapsibleMonthKeys();

    const defaults: GridInitialState = {
      columns: {
        columnVisibilityModel: Object.fromEntries(
          monthKeys.map((key) => [key, false])
        ),
      },
      aggregation: {
        model: {
          headcount: "sum",
          fte: "sum",
          budgetYearBasicSalary: "sum",
        },
      },
    };
    // Deliberately computed once per mount: the grid only reads initialState
    // on mount, so later changes to restoredState must not retrigger this.
    const merged = restoredState ? { ...defaults, ...restoredState } : defaults;
    // A restored `columns` replaces the defaults wholesale, so the collapse
    // default and the summary column's slot are re-applied over it here.
    let healed = healCollapsedFamilies(merged, monthKeys);
    for (const [summaryKey, vector] of Object.entries(COLLAPSIBLE_MONTH_FAMILIES)) {
      healed = healNewColumn(healed, summaryKey, vectorKey(vector, 1));
    }
    // Standard Title arrived with seed v22, so any layout saved before it lists
    // every other column and not this one — which strands it at the far right,
    // past Vacation, instead of beside the Job Title it belongs to.
    healed = healNewColumn(healed, "standardJobTitle", "payType");
    // Input Basis moved bands in v31 (end of Basic Salary → head of Contract).
    // Only relocated in layouts that still have it in its old slot, right after
    // Hourly Rate; anyone who dragged it keeps where they put it.
    return healMovedColumn(healed, INPUT_BASIS_KEY, "contractYearlyDays", "hourlyRate");
  }, []);

  // The row menu's verdict for the row it was opened on. Duplicating or
  // deleting a row in a department somebody else holds would be accepted
  // locally and then rejected at publish as DEPARTMENT_OUT_OF_SCOPE. Disabling
  // here rather than at save time means the answer is the same one the server
  // would give, given now.
  const menuRow = (rowMenu ?? lastRowMenu.current)?.row ?? null;
  const menuRowWritable = menuRow ? rowWritable(menuRow) : true;
  // The reason, not the fact. A greyed row already says it cannot be edited;
  // what the menu can add is which of the several quite different situations
  // this is — and, when the answer is one nobody should be seeing, the way to
  // make this computer ask again.
  const menuLockReason =
    menuRow && !menuRowWritable
      ? lockReasonByDepartment?.get(departmentCodeOf(menuRow)) ?? "not yours to edit"
      : null;

  // The wrapper exists to anchor the selection readout, which is absolutely
  // positioned, and to host the two menus. Its state never reaches the grid:
  // no prop on it changes, and the pill re-renders on its own.
  return (
    <div className="relative h-full w-full" onContextMenu={handleGridContextMenu}>
      <KGrid
        apiRef={apiRef}
        className="pos-grid"
        rows={gridRows}
        columns={columns}
        loading={loading}
        columnGroupingModel={columnGroupingModel}
        columnMenuItems={columnMenuItems}
        rowGroupingModel={rowGroupingModel}
        cellSelection
        checkboxSelection
        // Clicking a cell must not clear a selection the user built to act on.
        disableRowSelectionOnClick
        onRowSelectionModelChange={handleSelectionChange}
        rowHeight={ROW_HEIGHT}
        columnHeaderHeight={HEADER_HEIGHT}
        columnGroupHeaderHeight={GROUP_HEADER_HEIGHT}
        isCellEditable={isCellEditable}
        onCellDoubleClick={handleCellDoubleClick}
        onCellKeyDown={handleCellKeyDown}
        processRowUpdate={onRowUpdate}
        onProcessRowUpdateError={onRowUpdateError}
        onClipboardPasteStart={onPasteStart}
        onClipboardPasteEnd={onPasteEnd}
        initialState={initialState}
        getRowClassName={getRowClassName}
        filterModel={gridFilterModel}
        // Non-negotiable while filterModel is passed: without it the model is
        // controlled-with-no-owner and every write the panel makes is dropped.
        onFilterModelChange={onFilterModelChange}
      />
      {/* Cleared of the footer, which prints the row and selected-row counts. */}
      <CellSelectionStats apiRef={apiRef} bottom={56} />
      <Menu
        open={cellMenu !== null}
        onClose={closeCellMenu}
        anchorReference="anchorPosition"
        anchorPosition={cellMenu?.position}
      >
        <MenuItem onClick={handleMenuCopy}>
          <ListItemIcon>
            <Copy size={iconSize.small} />
          </ListItemIcon>
          <ListItemText>Copy</ListItemText>
          {/* The hint teaches the shortcut without requiring it. */}
          <span className="ml-6 text-body2 text-muted">Ctrl+C</span>
        </MenuItem>
        <MenuItem onClick={handleMenuPaste}>
          <ListItemIcon>
            <ClipboardPaste size={iconSize.small} />
          </ListItemIcon>
          <ListItemText>Paste</ListItemText>
          <span className="ml-6 text-body2 text-muted">Ctrl+V</span>
        </MenuItem>
      </Menu>
      <Menu
        open={rowMenu !== null}
        onClose={closeRowMenu}
        anchorReference="anchorPosition"
        anchorPosition={(rowMenu ?? lastRowMenu.current)?.position}
      >
        <MenuItem
          disabled={!menuRowWritable}
          onClick={() => menuRow && onEditRow(menuRow)}
        >
          <ListItemIcon>
            <Pencil size={iconSize.small} />
          </ListItemIcon>
          <ListItemText>
            {menuRowWritable
              ? "Edit position (Alt+Enter)"
              : `Cannot edit — ${menuLockReason}`}
          </ListItemText>
        </MenuItem>
        <MenuItem
          disabled={!menuRowWritable}
          onClick={() => menuRow && onDuplicate(menuRow)}
        >
          <ListItemIcon>
            <Copy size={iconSize.small} />
          </ListItemIcon>
          <ListItemText>Duplicate position</ListItemText>
        </MenuItem>
        <MenuItem
          disabled={!menuRowWritable}
          onClick={() => menuRow && onDelete(menuRow)}
        >
          <ListItemIcon>
            <Trash2 size={iconSize.small} />
          </ListItemIcon>
          <ListItemText>Delete position</ListItemText>
        </MenuItem>
        {!menuRowWritable && onRecheckAccess && (
          <MenuItem onClick={() => onRecheckAccess()}>
            <ListItemIcon>
              <RefreshCw size={iconSize.small} />
            </ListItemIcon>
            <ListItemText>Re-check my access</ListItemText>
          </MenuItem>
        )}
      </Menu>
    </div>
  );
}

/**
 * Memoized because the page that owns it holds ~45 pieces of unrelated state —
 * toasts, dialogs, snackbars, the pending-delete confirm — and every one of them
 * re-rendered this grid for nothing. Worth doing only now that the four derived
 * maps are behind one stable ref: while they were props, every prop-identity
 * check here failed on every edit anyway.
 *
 * The remaining props that legitimately move (`rows`, `quickFilter`,
 * `filterModel`, `loading`, `restoredState`) are exactly the ones that SHOULD
 * re-render it. Verify with the dev render counter above: a toast must not move
 * it, a committed edit must move it by one.
 */
export default memo(PositionsGrid);
