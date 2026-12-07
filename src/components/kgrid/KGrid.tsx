/**
 * KGrid — the app's one data grid.
 *
 * A screen hands it rows and column definitions. KGrid owns everything else:
 *   - TanStack Table: sorting, row grouping, tree expansion, column order and
 *     visibility.
 *   - TanStack Virtual: which rows and centre columns are on screen.
 *   - Its own store (./store): focus, range selection, the active edit and row
 *     checkboxes — kept out of React rendering so a drag repaints an overlay,
 *     not cells.
 *
 * PERFORMANCE CONTRACT (what keeps a thousand-row plan instant)
 *   - Scrolling re-renders only <Viewport>; rows already on screen are memoised
 *     on their row object and do not re-render.
 *   - A committed edit re-renders one row (plus group/total rows).
 *   - Selection, focus and hover never re-render a row.
 *   - Column definitions are read at render time; pass stable `columns` and put
 *     fast-moving derived data behind a ref, then call `api.updateRows([{id}])`
 *     for the rows that need re-reading.
 */

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import type { ClipboardEvent, KeyboardEvent, MouseEvent, ReactNode, RefObject } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  columnGroupingFeature,
  columnOrderingFeature,
  columnVisibilityFeature,
  createExpandedRowModel,
  createGroupedRowModel,
  createSortedRowModel,
  rowExpandingFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import "./kgrid.css";
import type {
  GridApi,
  GridCellCoordinates,
  GridColDef,
  GridColumnVisibilityModel,
  GridFilterModel,
  GridInitialState,
  GridPinnedColumnFields,
  GridRowId,
  GridValidRowModel,
  KGridEventName,
  KGridProps,
  KGridEvent,
} from "./types";
import {
  AGGREGATION_FUNCTIONS,
  buildRowFilter,
  comparatorFor,
  computeLayout,
  defaultParse,
  DENSITY_FACTOR,
  emptyValueFor,
  formatCellValue,
  getCellValue,
  GRID_CHECKBOX_FIELD,
  GRID_CHECKBOX_SELECTION_COL_DEF,
  GRID_GROUPING_FIELD,
  GRID_TREE_DATA_GROUPING_FIELD,
  groupPaths,
  isInternalField,
  splitClipboardText,
  toClipboardText,
} from "./model";
import type { ColLayout, KCol } from "./model";
import { GridStore } from "./store";
import type { CellPos } from "./store";
import { CellParams, GridApiContext } from "./internal";
import type { GridCtx, KNode } from "./internal";
import { Row } from "./Row";
import { Header } from "./Header";
import type { HeaderActions } from "./Header";
import { rangeBounds, SelectionOverlay } from "./Overlay";
import type { Geometry, RangeBounds } from "./Overlay";
import { ColumnMenu, ColumnsPanel, ExportMenu, FilterPanel, GridFooter, GridToolbar } from "./chrome";

// Stable at module scope: TanStack rebuilds its models when these change identity.
const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  columnGroupingFeature,
  groupedRowModel: createGroupedRowModel(),
  rowExpandingFeature,
  expandedRowModel: createExpandedRowModel(),
  columnVisibilityFeature,
  columnOrderingFeature,
});

const EMPTY_OBJECT: Record<string, any> = {};
const EMPTY_ARRAY: any[] = [];
const EMPTY_FILTER: GridFilterModel = { items: [] };
const EMPTY_PINNED: GridPinnedColumnFields = {};
const GROUP_ROW_PREFIX = "auto-generated-row-";
const FOOTER_ID = "auto-generated-group-footer-root";

interface TreeItem<R> {
  id: GridRowId;
  row: R;
  synthetic: boolean;
  key: string;
  kids: TreeItem<R>[];
}

function buildTree<R extends GridValidRowModel>(
  rows: readonly R[],
  getPath: (row: R) => readonly string[]
): TreeItem<R>[] {
  const roots: TreeItem<R>[] = [];
  const byPath = new Map<string, TreeItem<R>>();
  for (const row of rows) {
    const path = getPath(row);
    let siblings = roots;
    let acc = "";
    for (let i = 0; i < path.length; i += 1) {
      acc = i === 0 ? path[0] : acc + "/" + path[i];
      const last = i === path.length - 1;
      let item = byPath.get(acc);
      if (!item) {
        const id = last ? row.id : GROUP_ROW_PREFIX + acc;
        item = {
          id,
          row: last ? row : ({ id } as R),
          synthetic: !last,
          key: path[i],
          kids: [],
        };
        byPath.set(acc, item);
        siblings.push(item);
      } else if (last) {
        item.id = row.id;
        item.row = row;
        item.synthetic = false;
      }
      siblings = item.kids;
    }
  }
  return roots;
}

type Change<R> = { id: GridRowId; before: R; after: R };

/** Everything event handlers and the API read; refreshed every render. */
interface Engine<R extends GridValidRowModel> {
  props: KGridProps<R>;
  nodes: KNode<R>[];
  layout: ColLayout<R>;
  geo: Geometry;
  data: R[];
  filtered: R[];
  columnsByField: Map<string, GridColDef<R>>;
  nodeByKey: (key: string) => KNode<R> | undefined;
  rowById: (id: GridRowId) => R | undefined;
  table: any;
  treeMode: boolean;
  visibility: GridColumnVisibilityModel;
  setVisibility: (model: GridColumnVisibilityModel) => void;
  filterModel: GridFilterModel;
  setFilter: (model: GridFilterModel) => void;
  setAggregation: (model: Record<string, string>) => void;
  pinned: GridPinnedColumnFields;
  sizes: Record<string, number>;
  sorting: Array<{ id: string; desc: boolean }>;
  aggregationModel: Record<string, string>;
  density: "compact" | "standard" | "comfortable";
  headerTotalH: number;
  pinnedTopH: number;
  pinnedBottomH: number;
  rowH: number;
  orderedFields: string[];
}

function KGridImpl<R extends GridValidRowModel>(props: KGridProps<R>) {
  const { rows, columns } = props;
  // Read once, like the grid it replaces: later changes to initialState are ignored.
  const init = useRef<GridInitialState>(props.initialState ?? EMPTY_OBJECT).current;

  const ownApiRef = useRef<GridApi<R> | null>(null);
  const apiRef = (props.apiRef ?? ownApiRef) as RefObject<GridApi<R> | null>;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const guideRef = useRef<HTMLDivElement | null>(null);

  const store = useMemo(() => new GridStore(), []);
  const listeners = useMemo(() => new Map<KGridEventName, Set<() => void>>(), []);
  const emit = useCallback(
    (name: KGridEventName) => {
      const set = listeners.get(name);
      if (set) for (const handler of [...set]) handler();
    },
    [listeners]
  );

  // ── state ──────────────────────────────────────────────────────────────
  const [densityState] = useState(init.density ?? "standard");
  const density = props.density ?? densityState;
  const [sizes, setSizes] = useState<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    const dims = init.columns?.dimensions ?? {};
    for (const field of Object.keys(dims)) {
      const width = dims[field]?.width;
      // A saved flex column keeps flexing; only an explicit drag pins a width.
      if (typeof width === "number" && !dims[field]?.flex) out[field] = width;
    }
    return out;
  });
  const [visibilityState, setVisibilityState] = useState<GridColumnVisibilityModel>(
    init.columns?.columnVisibilityModel ?? EMPTY_OBJECT
  );
  const visibility = props.columnVisibilityModel ?? visibilityState;
  const [columnOrder, setColumnOrder] = useState<string[]>(init.columns?.orderedFields ?? EMPTY_ARRAY);
  const [pinnedState, setPinnedState] = useState<GridPinnedColumnFields>(init.pinnedColumns ?? EMPTY_PINNED);
  const pinned = props.pinnedColumns ?? pinnedState;
  const [sorting, setSorting] = useState<Array<{ id: string; desc: boolean }>>(() =>
    (init.sorting?.sortModel ?? [])
      .filter((item) => item.sort)
      .map((item) => ({ id: item.field, desc: item.sort === "desc" }))
  );
  const [expanded, setExpanded] = useState<true | Record<string, boolean>>(() =>
    props.defaultGroupingExpansionDepth === -1 ? true : {}
  );
  const [filterState, setFilterState] = useState<GridFilterModel>(init.filter?.filterModel ?? EMPTY_FILTER);
  const filterModel = props.filterModel ?? filterState;
  const [aggregationState, setAggregationState] = useState<Record<string, string>>(
    init.aggregation?.model ?? EMPTY_OBJECT
  );
  const aggregationModel: Record<string, string> = props.aggregationModel ?? aggregationState;
  const grouping: string[] = props.rowGroupingModel ?? init.rowGrouping?.model ?? EMPTY_ARRAY;
  const treeMode = Boolean(props.treeData && props.getTreeDataPath);
  const [viewportW, setViewportW] = useState(0);
  const [dataVersion, bumpData] = useReducer((n: number) => n + 1, 0);
  const rowVersions = useRef(new Map<GridRowId, number>()).current;
  const [panel, setPanel] = useState<
    | { kind: "filter" | "columns" | "export"; anchor: HTMLElement | null }
    | { kind: "menu"; anchor: HTMLElement | null; field: string }
    | null
  >(null);

  // ── data ───────────────────────────────────────────────────────────────
  // Rows returned by processRowUpdate show at once, until the parent's own
  // `rows` catches up (any new `rows` array clears them).
  const overrides = useRef(new Map<GridRowId, R>()).current;
  const overridesBase = useRef(rows);
  if (overridesBase.current !== rows) {
    overridesBase.current = rows;
    if (overrides.size > 0) overrides.clear();
  }
  const data = useMemo(
    () => (overrides.size > 0 ? rows.map((row) => overrides.get(row.id) ?? row) : (rows as R[])),
    // eslint-disable-next-line
    [rows, dataVersion]
  );

  const columnsByField = useMemo(
    () => new Map(columns.map((def) => [def.field, def as GridColDef<R>])),
    [columns]
  );

  const quickColumns = useMemo(() => {
    const excludeHidden = filterModel.quickFilterExcludeHiddenColumns !== false;
    return (columns as GridColDef<R>[]).filter(
      (def) => !excludeHidden || visibility[def.field] !== false
    );
  }, [columns, visibility, filterModel.quickFilterExcludeHiddenColumns]);

  const rowFilter = useMemo(
    () => buildRowFilter(filterModel, columnsByField, quickColumns, apiRef),
    [filterModel, columnsByField, quickColumns, apiRef]
  );
  const filtered = useMemo(
    () => (rowFilter ? data.filter(rowFilter) : data),
    // dataVersion: derived values behind a ref may have moved without new rows.
    // eslint-disable-next-line
    [data, rowFilter, dataVersion]
  );

  // ── TanStack Table: sort → group → expand ──────────────────────────────
  const tsColumns = useMemo(
    () =>
      (columns as GridColDef<R>[]).map((def) => {
        const compare = comparatorFor(def);
        return {
          id: def.field,
          accessorFn: treeMode
            ? (item: TreeItem<R>) => (item.synthetic ? undefined : getCellValue(def, item.row, apiRef))
            : (row: R) => getCellValue(def, row, apiRef),
          enableSorting: def.sortable !== false,
          enableHiding: def.hideable !== false,
          sortUndefined: false as const,
          sortFn: (a: any, b: any, id: string) => compare(a.getValue(id), b.getValue(id)),
        };
      }),
    [columns, treeMode, apiRef]
  );

  const getTreeDataPath = props.getTreeDataPath;
  const tsData = useMemo(
    () =>
      treeMode
        ? buildTree(filtered, getTreeDataPath as (row: R) => readonly string[])
        : dataVersion > 0
          ? filtered.slice()
          : filtered,
    [filtered, treeMode, getTreeDataPath, dataVersion]
  );

  const setVisibility = useCallback(
    (next: GridColumnVisibilityModel) => {
      setVisibilityState(next);
      engine.current.props.onColumnVisibilityModelChange?.(next);
      // Listeners read the model through the API, so let the render land first.
      queueMicrotask(() => emit("columnVisibilityModelChange"));
    },
    // eslint-disable-next-line
    [emit]
  );

  const table: any = useTable<any, any>({
    features,
    columns: tsColumns as any,
    data: tsData as any[],
    getRowId: (treeMode ? (item: TreeItem<R>) => String(item.id) : (row: R) => String(row.id)) as any,
    getSubRows: (treeMode ? (item: TreeItem<R>) => item.kids : undefined) as any,
    state: { sorting, columnVisibility: visibility, columnOrder, grouping, expanded },
    onSortingChange: setSorting as any,
    onColumnOrderChange: setColumnOrder as any,
    onExpandedChange: setExpanded as any,
    // "Open the first N levels": a row nobody has toggled yet follows the depth.
    getIsRowExpanded:
      (props.defaultGroupingExpansionDepth ?? 0) > 0
        ? (row: any) =>
            expanded === true ||
            (expanded[row.id] ?? row.depth < (props.defaultGroupingExpansionDepth as number))
        : undefined,
    onColumnVisibilityChange: ((updater: any) => {
      const current = engine.current.visibility;
      setVisibility(typeof updater === "function" ? updater(current) : updater);
    }) as any,
    onGroupingChange: (() => {}) as any,
    groupedColumnMode: false,
    sortDescFirst: false,
    enableSortingRemoval: true,
    enableMultiSort: true,
    isMultiSortEvent: (event: any) => Boolean(event?.shiftKey || event?.ctrlKey || event?.metaKey),
    autoResetExpanded: false,
    autoResetAll: false,
  } as any);

  const tsRows: any[] = table.getRowModel().rows;

  const nodes = useMemo<KNode<R>[]>(() => {
    const out: KNode<R>[] = new Array(tsRows.length);
    for (let i = 0; i < tsRows.length; i += 1) {
      const tsRow = tsRows[i];
      const parentTs = tsRow.parentId as string | undefined;
      if (treeMode) {
        const item = tsRow.original as TreeItem<R>;
        const expandable = tsRow.subRows.length > 0;
        const isExpanded = expandable && tsRow.getIsExpanded();
        out[i] = {
          id: item.id,
          key: String(item.id),
          type: expandable ? "group" : "leaf",
          row: item.row,
          synthetic: item.synthetic,
          depth: tsRow.depth,
          expandable,
          expanded: isExpanded,
          tsId: tsRow.id,
          leafCount: expandable ? tsRow.getLeafRows().length : undefined,
          leafRows: expandable
            ? () =>
                tsRow
                  .getLeafRows()
                  .filter((leaf: any) => !leaf.original.synthetic && leaf.subRows.length === 0)
                  .map((leaf: any) => leaf.original.row)
            : undefined,
          rowNode: {
            id: item.id,
            type: expandable ? "group" : "leaf",
            depth: tsRow.depth,
            groupingKey: item.key,
            groupingField: null,
            childrenExpanded: isExpanded,
            children: expandable ? tsRow.subRows.map((sub: any) => sub.original.id) : undefined,
            parent: parentTs ?? null,
          },
        };
      } else if (tsRow.getIsGrouped()) {
        const id = GROUP_ROW_PREFIX + tsRow.id;
        const isExpanded = tsRow.getIsExpanded();
        out[i] = {
          id,
          key: id,
          type: "group",
          row: { id } as R,
          synthetic: true,
          depth: tsRow.depth,
          expandable: true,
          expanded: isExpanded,
          tsId: tsRow.id,
          leafCount: tsRow.getLeafRows().length,
          leafRows: () => tsRow.getLeafRows().map((leaf: any) => leaf.original),
          rowNode: {
            id,
            type: "group",
            depth: tsRow.depth,
            groupingKey: tsRow.groupingValue,
            groupingField: tsRow.groupingColumnId ?? null,
            childrenExpanded: isExpanded,
            children: tsRow.subRows.map((sub: any) =>
              sub.getIsGrouped() ? GROUP_ROW_PREFIX + sub.id : sub.original.id
            ),
            parent: parentTs ? GROUP_ROW_PREFIX + parentTs : null,
          },
        };
      } else {
        const row = tsRow.original as R;
        out[i] = {
          id: row.id,
          key: String(row.id),
          type: "leaf",
          row,
          synthetic: false,
          depth: tsRow.depth,
          expandable: false,
          expanded: false,
          rowNode: {
            id: row.id,
            type: "leaf",
            depth: tsRow.depth,
            parent: parentTs ? GROUP_ROW_PREFIX + parentTs : null,
          },
        };
      }
    }
    return out;
  }, [tsRows, treeMode]);

  // Pinned rows and the totals footer sit outside the scrolling body.
  const pinnedTop = useMemo<KNode<R>[]>(
    () => (props.pinnedRows?.top ?? EMPTY_ARRAY).map((row: R) => pinnedNode(row)),
    [props.pinnedRows?.top]
  );
  const hasAggregation = useMemo(
    () => Object.keys(aggregationModel).some((field) => columnsByField.has(field)),
    [aggregationModel, columnsByField]
  );
  const pinnedBottom = useMemo<KNode<R>[]>(() => {
    const out = (props.pinnedRows?.bottom ?? EMPTY_ARRAY).map((row: R) => pinnedNode(row));
    if (hasAggregation && filtered.length > 0) {
      out.unshift({
        id: FOOTER_ID,
        key: FOOTER_ID,
        type: "footer",
        row: { id: FOOTER_ID } as unknown as R,
        synthetic: true,
        depth: 0,
        expandable: false,
        expanded: false,
        leafRows: () => filtered,
        rowNode: { id: FOOTER_ID, type: "footer", depth: 0 },
      });
    }
    return out;
  }, [props.pinnedRows?.bottom, hasAggregation, filtered]);

  // ── sizes ──────────────────────────────────────────────────────────────
  const factor = DENSITY_FACTOR[density];
  const rowH = Math.floor((props.rowHeight ?? 52) * factor);
  const headerH = Math.floor((props.columnHeaderHeight ?? 56) * factor);
  const groupHeaderH = Math.floor(
    (props.columnGroupHeaderHeight ?? props.columnHeaderHeight ?? 56) * factor
  );
  const { paths, maxDepth } = useMemo(
    () => groupPaths(props.columnGroupingModel),
    [props.columnGroupingModel]
  );
  const headerTotalH = headerH + maxDepth * groupHeaderH + 1;

  const getRowHeight = props.getRowHeight;
  const heights = useMemo<number[] | null>(() => {
    if (!getRowHeight) return null;
    return nodes.map((node) => {
      const height = getRowHeight({ id: node.id, model: node.row, densityFactor: factor });
      return typeof height === "number" ? Math.floor(height * factor) : rowH;
    });
  }, [nodes, getRowHeight, factor, rowH]);
  const offsets = useMemo<number[] | null>(() => {
    if (!heights) return null;
    const out = new Array(heights.length + 1);
    out[0] = 0;
    for (let i = 0; i < heights.length; i += 1) out[i + 1] = out[i] + heights[i];
    return out;
  }, [heights]);
  const bodyHeight = offsets ? offsets[nodes.length] : nodes.length * rowH;

  const geo = useMemo<Geometry>(() => {
    let index: Map<GridRowId, number> | null = null;
    return {
      indexOf: (id) => {
        if (!index) {
          index = new Map();
          for (let i = 0; i < nodes.length; i += 1) index.set(nodes[i].id, i);
        }
        return index.get(id) ?? -1;
      },
      rowTop: (i) => (offsets ? offsets[i] : i * rowH),
      rowHeight: (i) => (heights ? heights[i] : rowH),
    };
  }, [nodes, offsets, heights, rowH]);

  // ── columns ────────────────────────────────────────────────────────────
  const groupingColDef = props.groupingColDef;
  const groupingActive = treeMode || grouping.length > 0;
  const groupingDef = useMemo<GridColDef<R> | null>(() => {
    if (!groupingActive) return null;
    const { leafField: _leafField, hideDescendantCount: _hide, ...rest } = groupingColDef ?? {};
    return {
      headerName: treeMode ? "Group" : columnsByField.get(grouping[0])?.headerName ?? "Group",
      width: 200,
      sortable: false,
      ...rest,
      field: treeMode ? GRID_TREE_DATA_GROUPING_FIELD : GRID_GROUPING_FIELD,
      disableColumnMenu: true,
      editable: false,
    } as GridColDef<R>;
  }, [groupingActive, groupingColDef, treeMode, columnsByField, grouping]);

  const orderedDefs = useMemo(() => {
    const lead: GridColDef<R>[] = [];
    if (props.checkboxSelection) lead.push(GRID_CHECKBOX_SELECTION_COL_DEF as GridColDef<R>);
    if (groupingDef) lead.push(groupingDef);
    const visible: GridColDef<R>[] = [];
    for (const column of table.getVisibleLeafColumns() as any[]) {
      const def = columnsByField.get(column.id);
      if (def) visible.push(def);
    }
    return [...lead, ...visible];
    // table reads `visibility` and `columnOrder` from its controlled state.
    // eslint-disable-next-line
  }, [columnsByField, tsColumns, visibility, columnOrder, props.checkboxSelection, groupingDef]);

  const layout = useMemo(
    () => computeLayout(orderedDefs, pinned.left ?? EMPTY_ARRAY, pinned.right ?? EMPTY_ARRAY, sizes, viewportW),
    [orderedDefs, pinned, sizes, viewportW]
  );

  // ── lookups, context, engine ───────────────────────────────────────────
  const lookups = useMemo(() => {
    let byKey: Map<string, KNode<R>> | null = null;
    let byId: Map<GridRowId, R> | null = null;
    return {
      nodeByKey: (key: string) => {
        if (!byKey) {
          byKey = new Map();
          for (const node of nodes) byKey.set(node.key, node);
          for (const node of pinnedTop) byKey.set(node.key, node);
          for (const node of pinnedBottom) byKey.set(node.key, node);
        }
        return byKey.get(key);
      },
      rowById: (id: GridRowId) => {
        if (!byId) {
          byId = new Map();
          for (const row of data) byId.set(row.id, row);
        }
        return byId.get(id) ?? byId.get(String(id)) ?? undefined;
      },
    };
  }, [nodes, pinnedTop, pinnedBottom, data]);

  const setFilter = useCallback((next: GridFilterModel) => {
    if (engine.current.props.filterModel === undefined) setFilterState(next);
    engine.current.props.onFilterModelChange?.(next);
  }, []);

  const setAggregation = useCallback((next: Record<string, string>) => {
    if (engine.current.props.aggregationModel === undefined) setAggregationState(next);
    engine.current.props.onAggregationModelChange?.(next);
  }, []);

  const engine = useRef<Engine<R>>(null as unknown as Engine<R>);
  engine.current = {
    props,
    nodes,
    layout,
    geo,
    data,
    filtered,
    columnsByField,
    nodeByKey: lookups.nodeByKey,
    rowById: lookups.rowById,
    table,
    treeMode,
    visibility,
    setVisibility,
    filterModel,
    setFilter,
    setAggregation,
    pinned,
    sizes,
    sorting,
    aggregationModel,
    density,
    headerTotalH,
    pinnedTopH: pinnedTop.length * rowH,
    pinnedBottomH: pinnedBottom.length * rowH,
    rowH,
    orderedFields: (table.getAllLeafColumns() as any[]).map((column) => column.id),
  };

  const aggregateCache = useMemo(
    () => new WeakMap<KNode<R>, Map<string, any>>(),
    // eslint-disable-next-line
    [nodes, pinnedBottom, aggregationModel, dataVersion]
  );

  const ctx: GridCtx<R> = useMemo<GridCtx<R>>(
    (): GridCtx<R> => ({
      apiRef,
      store,
      props,
      treeMode,
      groupingActive,
      aggregationModel,
      isEditable: (node: KNode<R>, col: KCol<R>): boolean => {
        if (node.synthetic || node.type === "footer" || node.type === "pinnedRow") return false;
        if (!col.def.editable || isInternalField(col.field)) return false;
        const check = engine.current.props.isCellEditable;
        if (!check) return true;
        return check(new CellParams(ctxRef.current, node, col, getCellValue(col.def, node.row, apiRef)));
      },
      aggregate: () => undefined,
      subscribeEdit: (listener) => store.subscribe("edit", listener),
      subscribeRows: (listener) => store.subscribe("rows", listener),
      subscribeSelection: (listener) => store.subscribe("selection", listener),
    }),
    // One object for the grid's lifetime; its fields are refreshed below.
    // eslint-disable-next-line
    [store]
  );
  const ctxRef: { current: GridCtx<R> } = useRef<GridCtx<R>>(ctx);
  ctx.props = props;
  ctx.treeMode = treeMode;
  ctx.groupingActive = groupingActive;
  ctx.aggregationModel = aggregationModel;
  ctx.aggregate = (node, col) => {
    const name = aggregationModel[col.field];
    const fn = name ? AGGREGATION_FUNCTIONS[name] : undefined;
    if (!fn || !node.leafRows) return undefined;
    let byField = aggregateCache.get(node);
    if (!byField) {
      byField = new Map();
      aggregateCache.set(node, byField);
    }
    if (byField.has(col.field)) return byField.get(col.field);
    const leaves = node.leafRows();
    const values = new Array(leaves.length);
    for (let i = 0; i < leaves.length; i += 1) values[i] = getCellValue(col.def, leaves[i], apiRef);
    const total = fn(values);
    byField.set(col.field, total);
    return total;
  };

  // Rows re-render when one of these changes identity, and only then.
  const epoch = useRef(0);
  const epochDeps = useRef<unknown[]>([]);
  const nextEpochDeps = [
    props.getRowClassName,
    props.getCellClassName,
    props.isCellEditable,
    props.groupingColDef,
    props.checkboxSelection,
    aggregationModel,
    treeMode,
  ];
  if (nextEpochDeps.some((dep, i) => dep !== epochDeps.current[i])) {
    epochDeps.current = nextEpochDeps;
    epoch.current += 1;
  }

  // ── scrolling helpers ──────────────────────────────────────────────────
  const ensureVisible = useCallback((rowIndex: number, col: KCol<R> | undefined) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const e = engine.current;
    if (rowIndex >= 0 && rowIndex < e.nodes.length) {
      const top = e.geo.rowTop(rowIndex);
      const bottom = top + e.geo.rowHeight(rowIndex);
      const viewTop = scroller.scrollTop;
      const viewHeight = scroller.clientHeight - e.headerTotalH - e.pinnedTopH - e.pinnedBottomH;
      if (top < viewTop) scroller.scrollTop = top;
      else if (bottom > viewTop + viewHeight) scroller.scrollTop = bottom - viewHeight;
    }
    if (col && col.section === "center") {
      const left = col.start;
      const right = left + col.width;
      const viewLeft = scroller.scrollLeft;
      const viewWidth = scroller.clientWidth - e.layout.leftW - e.layout.rightW;
      if (left < viewLeft) scroller.scrollLeft = left;
      else if (right > viewLeft + viewWidth) scroller.scrollLeft = right - viewWidth;
    }
  }, []);

  const focusRoot = useCallback(() => {
    const root = rootRef.current;
    if (root && document.activeElement !== root) root.focus({ preventScroll: true });
  }, []);

  // ── editing, clipboard, history ────────────────────────────────────────
  const history = useRef<{ undo: Change<R>[][]; redo: Change<R>[][] }>({ undo: [], redo: [] }).current;

  const applyUpdates = useCallback(
    async (
      changes: Array<{ id: GridRowId; oldRow: R; newRow: R }>,
      mode: "record" | "undo" | "redo"
    ) => {
      const done: Change<R>[] = [];
      for (const change of changes) {
        try {
          const process = engine.current.props.processRowUpdate;
          let result: any = process ? process(change.newRow, change.oldRow) : change.newRow;
          if (result && typeof result.then === "function") result = await result;
          const final = (result ?? change.newRow) as R;
          overrides.set(change.id, final);
          rowVersions.set(change.id, (rowVersions.get(change.id) ?? 0) + 1);
          done.push({ id: change.id, before: change.oldRow, after: final });
        } catch (error) {
          const onError = engine.current.props.onProcessRowUpdateError;
          if (onError) onError(error);
          else console.error("[KGrid] processRowUpdate failed", error);
        }
      }
      if (done.length === 0) return;
      if (mode === "record") {
        history.undo.push(done);
        if (history.undo.length > 100) history.undo.shift();
        history.redo.length = 0;
      } else if (mode === "undo") history.redo.push(done);
      else history.undo.push(done);
      bumpData();
    },
    [overrides, rowVersions, history]
  );

  const setCellValueOnRow = useCallback(
    (row: R, def: GridColDef<R>, value: any): R =>
      def.valueSetter
        ? def.valueSetter(value, row, def, apiRef)
        : ({ ...row, [def.field]: value } as R),
    [apiRef]
  );

  /** The rectangle keyboard actions apply to: the last range, else the focused cell. */
  const activeBounds = useCallback((): RangeBounds | null => {
    const e = engine.current;
    const last = store.ranges[store.ranges.length - 1];
    if (last) {
      const bounds = rangeBounds(last, e.layout, e.geo);
      if (bounds) return bounds;
    }
    if (!store.focus) return null;
    const r = e.geo.indexOf(store.focus.id);
    const c = e.layout.byField.get(store.focus.field)?.index;
    if (r < 0 || c === undefined) return null;
    return { r0: r, r1: r, c0: c, c1: c };
  }, [store]);

  /** Write a (row, col) → value plan through isCellEditable and processRowUpdate. */
  const writeCells = useCallback(
    async (
      plan: (node: KNode<R>, col: KCol<R>, row: R) => { value: any } | undefined,
      bounds: RangeBounds,
      paste: boolean
    ) => {
      const e = engine.current;
      const changes: Array<{ id: GridRowId; oldRow: R; newRow: R }> = [];
      const lastRow = Math.min(bounds.r1, e.nodes.length - 1);
      const lastCol = Math.min(bounds.c1, e.layout.cols.length - 1);
      for (let r = bounds.r0; r <= lastRow; r += 1) {
        const node = e.nodes[r];
        if (node.synthetic || node.type === "footer") continue;
        let next = node.row;
        for (let c = bounds.c0; c <= lastCol; c += 1) {
          const col = e.layout.cols[c];
          if (isInternalField(col.field) || !ctx.isEditable(node, col)) continue;
          const planned = plan(node, col, next);
          if (!planned || planned.value === undefined) continue;
          next = setCellValueOnRow(next, col.def, planned.value);
        }
        if (next !== node.row) changes.push({ id: node.id, oldRow: node.row, newRow: next });
      }
      if (changes.length === 0) return;
      if (paste) e.props.onClipboardPasteStart?.();
      try {
        await applyUpdates(changes, "record");
      } finally {
        if (paste) e.props.onClipboardPasteEnd?.();
      }
    },
    [ctx, setCellValueOnRow, applyUpdates]
  );

  const pasteText = useCallback(
    async (text: string) => {
      const e = engine.current;
      const matrix = e.props.splitClipboardPastedText
        ? e.props.splitClipboardPastedText(text)
        : splitClipboardText(text);
      if (!matrix || matrix.length === 0) return;
      const selection = activeBounds();
      if (!selection) return;
      const dataRows = matrix.length;
      const dataCols = Math.max(...matrix.map((line) => line.length));
      const selRows = selection.r1 - selection.r0 + 1;
      const selCols = selection.c1 - selection.c0 + 1;
      // Excel's rule: a selection that is a whole multiple of the copied block
      // is filled by repeating it; otherwise the block lands once at the corner.
      const tile = selRows % dataRows === 0 && selCols % dataCols === 0;
      const bounds: RangeBounds = tile
        ? selection
        : {
            r0: selection.r0,
            c0: selection.c0,
            r1: selection.r0 + dataRows - 1,
            c1: selection.c0 + dataCols - 1,
          };
      await writeCells(
        (node, col, row) => {
          const r = (e.geo.indexOf(node.id) - bounds.r0) % dataRows;
          const c = (col.index - bounds.c0) % dataCols;
          const raw = matrix[r]?.[c];
          if (raw === undefined) return undefined;
          const def = col.def;
          const value = def.pastedValueParser
            ? def.pastedValueParser(raw, row, def, apiRef)
            : def.valueParser
              ? def.valueParser(raw, row, def, apiRef)
              : defaultParse(def, raw);
          return { value };
        },
        bounds,
        true
      );
      // Show what was filled, as a spreadsheet does.
      if (!tile && e.props.cellSelection) {
        const lastRow = Math.min(bounds.r1, e.nodes.length - 1);
        const lastCol = Math.min(bounds.c1, e.layout.cols.length - 1);
        store.setRanges([
          {
            anchor: { id: e.nodes[bounds.r0].id, field: e.layout.cols[bounds.c0].field },
            end: { id: e.nodes[lastRow].id, field: e.layout.cols[lastCol].field },
          },
        ]);
      }
    },
    [activeBounds, writeCells, apiRef, store]
  );

  const copySelection = useCallback(async () => {
    const e = engine.current;
    const bounds = activeBounds();
    if (!bounds) return;
    const matrix: any[][] = [];
    for (let r = bounds.r0; r <= bounds.r1; r += 1) {
      const node = e.nodes[r];
      const line: any[] = [];
      for (let c = bounds.c0; c <= bounds.c1; c += 1) {
        const col = e.layout.cols[c];
        if (isInternalField(col.field)) {
          line.push("");
          continue;
        }
        if (node.synthetic) {
          const total = ctx.aggregate(node, col);
          line.push(total == null ? "" : formatCellValue(col.def, total, node.row, apiRef));
          continue;
        }
        const value = getCellValue(col.def, node.row, apiRef);
        const text = formatCellValue(col.def, value, node.row, apiRef);
        line.push(typeof text === "object" && text !== null && !(text instanceof Date) ? value : text);
      }
      matrix.push(line);
    }
    try {
      await navigator.clipboard.writeText(toClipboardText(matrix));
    } catch (error) {
      console.warn("[KGrid] clipboard write failed", error);
    }
  }, [activeBounds, ctx, apiRef]);

  const fill = useCallback(
    (direction: "down" | "right") => {
      const e = engine.current;
      const bounds = activeBounds();
      if (!bounds) return;
      if (direction === "down" && bounds.r1 === bounds.r0) return;
      if (direction === "right" && bounds.c1 === bounds.c0) return;
      const sourceNode = e.nodes[bounds.r0];
      void writeCells(
        (node, col) => {
          if (direction === "down") {
            if (node === sourceNode || sourceNode.synthetic) return undefined;
            return { value: getCellValue(col.def, sourceNode.row, apiRef) };
          }
          if (col.index === bounds.c0) return undefined;
          return { value: getCellValue(e.layout.cols[bounds.c0].def, node.row, apiRef) };
        },
        bounds,
        false
      );
    },
    [activeBounds, writeCells, apiRef]
  );

  const clearSelectedCells = useCallback(() => {
    const bounds = activeBounds();
    if (!bounds) return;
    void writeCells((_node, col) => ({ value: emptyValueFor(col.def) }), bounds, false);
  }, [activeBounds, writeCells]);

  const replay = useCallback(
    (direction: "undo" | "redo") => {
      const stack = direction === "undo" ? history.undo : history.redo;
      const entry = stack.pop();
      if (!entry) return;
      const changes: Array<{ id: GridRowId; oldRow: R; newRow: R }> = [];
      for (const change of entry) {
        const current = engine.current.rowById(change.id);
        if (!current) continue;
        changes.push({
          id: change.id,
          oldRow: current,
          newRow: direction === "undo" ? change.before : change.after,
        });
      }
      void applyUpdates(changes, direction);
    },
    [history, applyUpdates]
  );

  // ── the API ────────────────────────────────────────────────────────────
  const api = useMemo<GridApi<R>>(() => {
    const E = () => engine.current;
    const nodeOf = (id: GridRowId) => E().nodeByKey(String(id));
    const expandableIds = () =>
      (E().table.getPreExpandedRowModel().flatRows as any[])
        .filter((row) => row.subRows.length > 0)
        .map((row) => row.id as string);

    // Callers walk this on held-down keys; it only changes when the row list does.
    let visibleRowsCache: { nodes: KNode<R>[]; value: ReturnType<GridApi<R>["getVisibleRows"]> } | null = null;

    const self: GridApi<R> = {
      rootElementRef: rootRef,
      getRow: (id) => E().rowById(id) ?? null,
      getRowNode: (id) => nodeOf(id)?.rowNode ?? (E().rowById(id) ? { id, type: "leaf", depth: 0 } : null),
      updateRows: (updates) => {
        for (const update of updates) {
          const keys = Object.keys(update);
          if (keys.length > 1) {
            const current = E().rowById(update.id);
            if (current) overrides.set(current.id, { ...current, ...update } as R);
          }
          rowVersions.set(update.id, (rowVersions.get(update.id) ?? 0) + 1);
        }
        bumpData();
      },
      getSortedRowIds: () => (E().table.getPreExpandedRowModel().flatRows as any[])
        .filter((row) => !row.getIsGrouped?.())
        .map((row) => (E().treeMode ? row.original.id : row.original.id)),
      getVisibleRows: () => {
        const { nodes: list } = E();
        if (visibleRowsCache && visibleRowsCache.nodes === list) return visibleRowsCache.value;
        const map = new Map<GridRowId, number>();
        const out = new Array(list.length);
        for (let i = 0; i < list.length; i += 1) {
          out[i] = { id: list[i].id, model: list[i].row };
          map.set(list[i].id, i);
        }
        visibleRowsCache = { nodes: list, value: { rows: out, rowIdToIndexMap: map } };
        return visibleRowsCache.value;
      },
      getRowIndexRelativeToVisibleRows: (id) => E().geo.indexOf(nodeOf(id)?.id ?? id),
      setRowChildrenExpansion: (id, isExpanded) => {
        const key = String(id);
        const tsId = nodeOf(id)?.tsId ?? (key.startsWith(GROUP_ROW_PREFIX) ? key.slice(GROUP_ROW_PREFIX.length) : key);
        setExpanded((previous) => {
          const base: Record<string, boolean> =
            previous === true ? Object.fromEntries(expandableIds().map((rowId) => [rowId, true])) : { ...previous };
          if (isExpanded) base[tsId] = true;
          else base[tsId] = false;
          return base;
        });
      },
      getCellValue: (id, field) => {
        const def = E().columnsByField.get(field);
        if (!def) return undefined;
        const node = nodeOf(id);
        if (node?.synthetic) {
          const col = E().layout.byField.get(field);
          return col ? ctx.aggregate(node, col) : undefined;
        }
        const row = node?.row ?? E().rowById(id);
        return row ? getCellValue(def, row, apiRef) : undefined;
      },
      getCellElement: (id, field) =>
        rootRef.current?.querySelector<HTMLElement>(
          `.kgrid-row[data-id="${CSS.escape(String(id))}"] .kgrid-cell[data-field="${CSS.escape(field)}"]`
        ) ?? null,
      setCellFocus: (id, field) => {
        const node = nodeOf(id);
        const pos = { id: node?.id ?? id, field };
        store.setFocus(pos);
        ensureVisible(E().geo.indexOf(pos.id), E().layout.byField.get(field));
        if (!store.edit) focusRoot();
      },
      scrollToIndexes: ({ rowIndex, colIndex }) => {
        ensureVisible(rowIndex ?? -1, colIndex === undefined ? undefined : E().layout.cols[colIndex]);
      },
      startCellEditMode: ({ id, field, deleteValue, initialValue }) => {
        const node = nodeOf(id);
        const col = E().layout.byField.get(field);
        if (!node || !col || !ctx.isEditable(node, col)) return;
        if (store.edit && (store.edit.id !== node.id || store.edit.field !== field)) {
          self.stopCellEditMode({ id: store.edit.id, field: store.edit.field, cellToFocusAfter: "none" });
        }
        let value = getCellValue(col.def, node.row, apiRef);
        // The key that opened the editor. It seeds the value only where a
        // single typed character can BE a value: a pick-list, a checkbox or a
        // date would otherwise commit that stray character on Enter or
        // click-away, so those open on the value they already hold.
        let seed = initialValue;
        if (seed !== undefined) {
          const type = col.def.type;
          if (col.def.valueParser) {
            value = col.def.valueParser(seed, node.row, col.def, apiRef);
          } else if (type === "number") {
            const typed = String(seed).trim();
            const parsed = Number(typed);
            value = typed === "" || Number.isNaN(parsed) ? null : parsed;
          } else if (type === "boolean" || type === "date" || type === "dateTime" || type === "singleSelect") {
            seed = undefined;
          } else value = seed;
        } else if (deleteValue) value = emptyValueFor(col.def);
        store.setFocus({ id: node.id, field });
        ensureVisible(E().geo.indexOf(node.id), col);
        store.startEdit({ id: node.id, field, value, initialValue: seed, openedWith: initialValue });
      },
      stopCellEditMode: ({ id, field, ignoreModifications, cellToFocusAfter }) => {
        const edit = store.edit;
        if (!edit || String(edit.id) !== String(id) || edit.field !== field) return;
        const node = nodeOf(edit.id);
        const col = E().layout.byField.get(field) ?? undefined;
        const def = E().columnsByField.get(field);
        store.clearEdit();
        focusRoot();
        if (!ignoreModifications && node && def) {
          const before = getCellValue(def, node.row, apiRef);
          if (!Object.is(before, edit.value)) {
            const next = setCellValueOnRow(node.row, def, edit.value);
            void applyUpdates([{ id: node.id, oldRow: node.row, newRow: next }], "record");
          }
        }
        if (cellToFocusAfter && cellToFocusAfter !== "none" && col) {
          const r = E().geo.indexOf(edit.id);
          const dr = cellToFocusAfter === "below" ? 1 : 0;
          const dc = cellToFocusAfter === "right" ? 1 : cellToFocusAfter === "left" ? -1 : 0;
          const nr = Math.max(0, Math.min(E().nodes.length - 1, r + dr));
          const nc = Math.max(0, Math.min(E().layout.cols.length - 1, col.index + dc));
          const target = E().nodes[nr];
          if (target) {
            store.setFocus({ id: target.id, field: E().layout.cols[nc].field });
            store.setRanges([]);
            ensureVisible(nr, E().layout.cols[nc]);
          }
        }
      },
      setEditCellValue: ({ id, field, value }) => {
        const edit = store.edit;
        if (!edit || String(edit.id) !== String(id) || edit.field !== field) return;
        store.setEditValue(value);
      },
      getCellMode: (id, field) =>
        store.edit && String(store.edit.id) === String(id) && store.edit.field === field ? "edit" : "view",
      selectCellRange: (start, end, keepOtherSelected) => {
        const a = { id: nodeOf(start.id)?.id ?? start.id, field: start.field };
        const b = { id: nodeOf(end.id)?.id ?? end.id, field: end.field };
        store.setRanges(keepOtherSelected ? [...store.ranges, { anchor: a, end: b }] : [{ anchor: a, end: b }]);
      },
      setCellSelectionModel: (model) => {
        const cells: CellPos[] = [];
        for (const key of Object.keys(model)) {
          const node = nodeOf(key);
          for (const field of Object.keys(model[key])) {
            if (model[key][field]) cells.push({ id: node?.id ?? key, field });
          }
        }
        store.setRanges(cells.map((cell) => ({ anchor: cell, end: cell })));
      },
      getSelectedCellsAsArray: () => {
        const e = E();
        const out: GridCellCoordinates[] = [];
        const seen = store.ranges.length > 1 ? new Set<string>() : null;
        for (const range of store.ranges) {
          const bounds = rangeBounds(range, e.layout, e.geo);
          if (!bounds) continue;
          for (let r = bounds.r0; r <= bounds.r1; r += 1) {
            const id = e.nodes[r].id;
            for (let c = bounds.c0; c <= bounds.c1; c += 1) {
              const field = e.layout.cols[c].field;
              if (seen) {
                const key = id + "\u0000" + field;
                if (seen.has(key)) continue;
                seen.add(key);
              }
              out.push({ id, field });
            }
          }
        }
        return out;
      },
      isCellSelected: (id, field) => {
        const e = E();
        const r = e.geo.indexOf(nodeOf(id)?.id ?? id);
        const c = e.layout.byField.get(field)?.index;
        if (r < 0 || c === undefined) return false;
        for (const range of store.ranges) {
          const bounds = rangeBounds(range, e.layout, e.geo);
          if (bounds && r >= bounds.r0 && r <= bounds.r1 && c >= bounds.c0 && c <= bounds.c1) return true;
        }
        return false;
      },
      copySelection,
      pasteFromClipboard: async (text) => {
        let value = text;
        if (value === undefined) {
          try {
            value = await navigator.clipboard.readText();
          } catch (error) {
            console.warn("[KGrid] clipboard read failed", error);
            return;
          }
        }
        focusRoot();
        if (value) await pasteText(value);
      },
      getSelectedRowIds: () =>
        store.rowSelectionType === "include"
          ? [...store.rowSelectionIds]
          : E().data.map((row) => row.id).filter((id) => !store.rowSelectionIds.has(id)),
      setRowSelection: (ids) => store.setRowSelection("include", new Set(ids)),
      getColumn: (field) => E().columnsByField.get(field),
      getVisibleColumns: () => E().layout.cols.map((col) => col.def),
      getAllColumns: () => [...E().columnsByField.values()],
      getColumnVisibilityModel: () => E().visibility,
      setColumnVisibilityModel: (model) => E().setVisibility(model),
      setColumnVisibility: (field, visible) =>
        E().setVisibility({ ...E().visibility, [field]: visible }),
      showFilterPanel: (field) => {
        if (field) {
          const model = E().filterModel;
          if (!model.items.some((item) => item.field === field)) {
            const def = E().columnsByField.get(field);
            E().setFilter({
              ...model,
              items: [
                ...model.items,
                { id: Date.now(), field, operator: def?.type === "number" ? "=" : def?.type === "boolean" || def?.type === "singleSelect" || def?.type === "date" ? "is" : "contains" },
              ],
            });
          }
        }
        setPanel({ kind: "filter", anchor: rootRef.current });
      },
      hideFilterPanel: () => setPanel((current) => (current?.kind === "filter" ? null : current)),
      setFilterModel: (model) => E().setFilter(model),
      setAggregationModel: (model) => E().setAggregation(model),
      exportState: () => {
        const e = E();
        const dimensions: Record<string, { width: number }> = {};
        for (const col of e.layout.cols) {
          if (!isInternalField(col.field)) dimensions[col.field] = { width: col.width };
        }
        for (const field of Object.keys(e.sizes)) dimensions[field] = { width: e.sizes[field] };
        return {
          columns: {
            columnVisibilityModel: e.visibility,
            orderedFields: e.orderedFields,
            dimensions,
          },
          pinnedColumns: e.pinned,
          sorting: {
            sortModel: e.sorting.map((item) => ({ field: item.id, sort: item.desc ? "desc" : "asc" })),
          },
          filter: { filterModel: e.filterModel },
          aggregation: { model: e.aggregationModel },
          density: e.density,
        } as GridInitialState;
      },
      subscribeEvent: (event, handler) => {
        let set = listeners.get(event);
        if (!set) {
          set = new Set();
          listeners.set(event, set);
        }
        set.add(handler);
        const bucket = set;
        return () => {
          bucket.delete(handler);
        };
      },
      undo: () => replay("undo"),
      redo: () => replay("redo"),
      getDataAsMatrix: () => {
        const e = E();
        const cols = e.layout.cols.filter((col) => !isInternalField(col.field) && !col.def.disableExport);
        const body = e.nodes
          .filter((node) => !node.synthetic)
          .map((node) => cols.map((col) => getCellValue(col.def, node.row, apiRef)));
        return {
          headers: cols.map((col) => col.def.headerName ?? col.field),
          rows: body,
          columns: cols.map((col) => col.def),
        };
      },
      exportDataAsCsv: (options) => {
        const e = E();
        const { headers, rows: body, columns: cols } = self.getDataAsMatrix();
        const quote = (value: any) => {
          const text = value == null ? "" : value instanceof Date ? value.toISOString() : String(value);
          return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        };
        const lines = [headers.map(quote).join(",")];
        for (const line of body) lines.push(line.map(quote).join(","));
        void cols;
        const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = (options?.fileName ?? e.props.exportFileName ?? "export") + ".csv";
        link.click();
        URL.revokeObjectURL(url);
      },
    };
    return self;
    // Built once: every member reads live state through `engine`.
    // eslint-disable-next-line
  }, []);
  apiRef.current = api;

  // ── effects: events out ────────────────────────────────────────────────
  useEffect(() => store.subscribe("selection", () => emit("cellSelectionChange")), [store, emit]);
  useEffect(
    () =>
      store.subscribe("rows", () => {
        emit("rowSelectionChange");
        engine.current.props.onRowSelectionModelChange?.({
          type: store.rowSelectionType,
          ids: new Set(store.rowSelectionIds),
        });
      }),
    [store, emit]
  );
  useEffect(() => {
    emit("filteredRowsSet");
  }, [filtered, emit]);
  useEffect(() => {
    emit("sortedRowsSet");
  }, [sorting, emit]);
  const firstLayoutEvents = useRef(true);
  useEffect(() => {
    if (!firstLayoutEvents.current) emit("columnOrderChange");
  }, [columnOrder, emit]);
  useEffect(() => {
    if (!firstLayoutEvents.current) emit("columnWidthChange");
  }, [sizes, emit]);
  useEffect(() => {
    if (!firstLayoutEvents.current) emit("pinnedColumnsChange");
  }, [pinned, emit]);
  useEffect(() => {
    if (!firstLayoutEvents.current) emit("densityChange");
  }, [density, emit]);
  useEffect(() => {
    if (!firstLayoutEvents.current) emit("aggregationModelChange");
  }, [aggregationModel, emit]);
  useEffect(() => {
    firstLayoutEvents.current = false;
  }, []);

  // Drop checkbox selections whose rows are gone.
  useEffect(() => {
    if (store.rowSelectionIds.size === 0) return;
    let stale = false;
    for (const id of store.rowSelectionIds) {
      if (!lookups.rowById(id)) {
        stale = true;
        break;
      }
    }
    if (!stale) return;
    const kept = new Set<GridRowId>();
    for (const id of store.rowSelectionIds) if (lookups.rowById(id)) kept.add(id);
    store.setRowSelection(store.rowSelectionType, kept);
  }, [lookups, store]);

  // Track the viewport width for flex columns.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;
    const measure = () => setViewportW(scroller.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  // A click outside the grid commits the open editor, as leaving a cell does.
  useEffect(() => {
    const onDown = (event: globalThis.MouseEvent) => {
      const edit = store.edit;
      if (!edit) return;
      const target = event.target as Element | null;
      if (!target || rootRef.current?.contains(target)) return;
      // Editor popups (pickers, selects) render in a portal outside the grid.
      if (target.closest('[role="listbox"],[role="menu"],[role="dialog"],[role="option"],[data-kgrid-popup]')) return;
      api.stopCellEditMode({ id: edit.id, field: edit.field, cellToFocusAfter: "none" });
    };
    document.addEventListener("mousedown", onDown, true);
    return () => document.removeEventListener("mousedown", onDown, true);
  }, [store, api]);

  // ── mouse ──────────────────────────────────────────────────────────────
  const hit = useCallback((target: EventTarget | null) => {
    const element = (target as Element | null)?.closest?.(".kgrid-cell") as HTMLElement | null;
    if (!element || !rootRef.current?.contains(element)) return null;
    const rowElement = element.closest(".kgrid-row") as HTMLElement | null;
    if (!rowElement) return null;
    const node = engine.current.nodeByKey(rowElement.dataset.id as string);
    const col = engine.current.layout.byField.get(element.dataset.field as string);
    return node && col ? { node, col, element } : null;
  }, []);

  const paramsFor = useCallback(
    (node: KNode<R>, col: KCol<R>) => {
      const editing = store.edit !== null && store.edit.id === node.id && store.edit.field === col.field;
      const value = isInternalField(col.field)
        ? undefined
        : node.synthetic
          ? ctx.aggregate(node, col)
          : getCellValue(col.def, node.row, apiRef);
      return new CellParams(ctx, node, col, value, editing ? "edit" : "view");
    },
    [ctx, store, apiRef]
  );

  const drag = useRef<{ active: boolean; frame: number; x: number; y: number }>({
    active: false,
    frame: 0,
    x: 0,
    y: 0,
  }).current;

  const onBodyMouseDown = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const found = hit(event.target);
      if (!found) return;
      const { node, col, element } = found;
      if (element.classList.contains("kgrid-cell--editing")) return;

      const edit = store.edit;
      if (edit) api.stopCellEditMode({ id: edit.id, field: edit.field, cellToFocusAfter: "none" });

      const e = engine.current;
      const inBody = e.geo.indexOf(node.id) >= 0;
      if (!inBody) return;
      const pos = { id: node.id, field: col.field };
      const interactive = (event.target as Element).closest(
        'button,a,input,select,textarea,[role="button"],[role="checkbox"],[data-kgrid-interactive]'
      );

      if (!e.props.cellSelection || isInternalField(col.field) || interactive) {
        store.setFocus(pos);
        if (!interactive) store.setRanges([]);
        return;
      }

      if (event.shiftKey && store.focus) {
        if (store.ranges.length === 0) store.setRanges([{ anchor: store.focus, end: pos }]);
        else store.extendTo(pos);
      } else if (event.ctrlKey || event.metaKey) {
        store.setFocus(pos);
        store.setRanges([...store.ranges, { anchor: pos, end: pos }]);
      } else {
        store.setFocus(pos);
        store.setRanges([{ anchor: pos, end: pos }]);
      }

      // Drag to extend. Pointer position is sampled once per frame.
      drag.active = true;
      const step = () => {
        drag.frame = 0;
        if (!drag.active) return;
        const scroller = scrollerRef.current;
        if (scroller) {
          const rect = scroller.getBoundingClientRect();
          const edge = 24;
          const top = rect.top + engine.current.headerTotalH;
          if (drag.y < top + edge) scroller.scrollTop -= 12;
          else if (drag.y > rect.bottom - edge) scroller.scrollTop += 12;
          if (drag.x < rect.left + engine.current.layout.leftW + edge) scroller.scrollLeft -= 16;
          else if (drag.x > rect.right - engine.current.layout.rightW - edge) scroller.scrollLeft += 16;
        }
        const under = hit(document.elementFromPoint(drag.x, drag.y));
        if (under && !isInternalField(under.col.field) && engine.current.geo.indexOf(under.node.id) >= 0) {
          store.extendTo({ id: under.node.id, field: under.col.field });
        }
      };
      const onMove = (moveEvent: globalThis.MouseEvent) => {
        drag.x = moveEvent.clientX;
        drag.y = moveEvent.clientY;
        if (!drag.frame) drag.frame = requestAnimationFrame(step);
      };
      const onUp = () => {
        drag.active = false;
        if (drag.frame) cancelAnimationFrame(drag.frame);
        drag.frame = 0;
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
      };
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    },
    [hit, store, api, drag]
  );

  const onBodyClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const toggle = (event.target as Element).closest?.("[data-kgrid-toggle]") as HTMLElement | null;
      if (toggle) {
        const node = engine.current.nodeByKey(toggle.dataset.kgridToggle as string);
        if (node) api.setRowChildrenExpansion(node.id, !node.expanded);
        return;
      }
      const found = hit(event.target);
      if (!found) return;
      const { node, col, element } = found;
      if (element.classList.contains("kgrid-cell--editing")) return;
      const e = engine.current;

      if (col.field === GRID_CHECKBOX_FIELD) {
        if (node.type === "leaf") store.toggleRow(node.id);
        return;
      }

      const muiEvent = event as KGridEvent<MouseEvent>;
      e.props.onCellClick?.(paramsFor(node, col), muiEvent);
      if (muiEvent.defaultGridPrevented) return;
      e.props.onRowClick?.(
        { id: node.id, row: node.row, columns: e.layout.cols.map((c) => c.def) },
        muiEvent
      );
      if (e.props.checkboxSelection && !e.props.disableRowSelectionOnClick && node.type === "leaf") {
        store.setRowSelection("include", new Set([node.id]));
      }
    },
    [hit, store, api, paramsFor]
  );

  const onBodyDoubleClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const found = hit(event.target);
      if (!found) return;
      const { node, col, element } = found;
      if (element.classList.contains("kgrid-cell--editing")) return;
      const muiEvent = event as KGridEvent<MouseEvent>;
      engine.current.props.onCellDoubleClick?.(paramsFor(node, col), muiEvent);
      if (muiEvent.defaultGridPrevented) return;
      if (ctx.isEditable(node, col)) api.startCellEditMode({ id: node.id, field: col.field });
    },
    [hit, ctx, api, paramsFor]
  );

  // ── keyboard ───────────────────────────────────────────────────────────
  const moveFocus = useCallback(
    (dr: number, dc: number, extend: boolean, absolute?: { row?: number; col?: number }) => {
      const e = engine.current;
      if (e.nodes.length === 0 || e.layout.cols.length === 0) return;
      const clampRow = (r: number) => Math.max(0, Math.min(e.nodes.length - 1, r));
      const clampCol = (c: number) => Math.max(0, Math.min(e.layout.cols.length - 1, c));
      const focus = store.focus;
      if (!focus) {
        const first = { id: e.nodes[0].id, field: e.layout.cols[0].field };
        store.setFocus(first);
        ensureVisible(0, e.layout.cols[0]);
        return;
      }
      const lastRange = store.ranges[store.ranges.length - 1];
      const from = extend && lastRange ? lastRange.end : focus;
      const r = Math.max(0, e.geo.indexOf(from.id));
      const c = e.layout.byField.get(from.field)?.index ?? 0;
      const nr = clampRow(absolute?.row ?? r + dr);
      const nc = clampCol(absolute?.col ?? c + dc);
      const target = { id: e.nodes[nr].id, field: e.layout.cols[nc].field };
      if (extend && e.props.cellSelection) {
        if (!lastRange) store.setRanges([{ anchor: focus, end: target }]);
        else store.extendTo(target);
      } else {
        store.setFocus(target);
        store.setRanges([]);
      }
      ensureVisible(nr, e.layout.cols[nc]);
    },
    [store, ensureVisible]
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const e = engine.current;
      const target = event.target as HTMLElement;
      const edit = store.edit;
      const inField =
        target !== rootRef.current &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      // Typing in the toolbar search, a header control or a just-closed editor.
      if (!edit && inField) return;
      if (!edit && target !== rootRef.current && target.closest(".kgrid-toolbar,.kgrid-footer")) return;
      // The column menu and the panels are portalled out of the grid's DOM but
      // not out of its React tree, so their keys bubble here too. They are not
      // cell keys. (An open editor's popup is: Enter/Escape/Tab still commit.)
      if (!edit && target !== rootRef.current && !rootRef.current?.contains(target)) return;

      const focus = store.focus;
      const node = focus ? e.nodeByKey(String(focus.id)) : undefined;
      const col = focus ? e.layout.byField.get(focus.field) : undefined;

      if (node && col && e.props.onCellKeyDown) {
        const muiEvent = event as KGridEvent<KeyboardEvent>;
        e.props.onCellKeyDown(paramsFor(node, col), muiEvent);
        if (muiEvent.defaultGridPrevented) return;
      }

      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key;

      if (edit) {
        // The editor (a picker, say) already used this key.
        if (event.defaultPrevented) return;
        if (key === "Escape") {
          event.preventDefault();
          api.stopCellEditMode({ id: edit.id, field: edit.field, ignoreModifications: true });
        } else if (key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          api.stopCellEditMode({ id: edit.id, field: edit.field, cellToFocusAfter: "below" });
        } else if (key === "Tab") {
          event.preventDefault();
          api.stopCellEditMode({
            id: edit.id,
            field: edit.field,
            cellToFocusAfter: event.shiftKey ? "left" : "right",
          });
        }
        return;
      }

      if (ctrl && !event.altKey) {
        const lower = key.toLowerCase();
        if (lower === "c") {
          event.preventDefault();
          void copySelection();
          return;
        }
        if (lower === "z") {
          event.preventDefault();
          replay(event.shiftKey ? "redo" : "undo");
          return;
        }
        if (lower === "y") {
          event.preventDefault();
          replay("redo");
          return;
        }
        if (lower === "d") {
          event.preventDefault();
          fill("down");
          return;
        }
        if (lower === "r") {
          event.preventDefault();
          fill("right");
          return;
        }
        if (lower === "a") {
          event.preventDefault();
          if (e.props.checkboxSelection) {
            store.setRowSelection("include", new Set(e.filtered.map((row) => row.id)));
          } else if (e.props.cellSelection && e.nodes.length > 0) {
            const cols = e.layout.cols.filter((c) => !isInternalField(c.field));
            if (cols.length > 0) {
              store.setRanges([
                {
                  anchor: { id: e.nodes[0].id, field: cols[0].field },
                  end: { id: e.nodes[e.nodes.length - 1].id, field: cols[cols.length - 1].field },
                },
              ]);
            }
          }
          return;
        }
      }

      const page = Math.max(1, Math.floor(((scrollerRef.current?.clientHeight ?? 400) - e.headerTotalH) / e.rowH) - 1);
      switch (key) {
        case "ArrowDown":
          event.preventDefault();
          moveFocus(1, 0, event.shiftKey, ctrl ? { row: e.nodes.length - 1 } : undefined);
          return;
        case "ArrowUp":
          event.preventDefault();
          moveFocus(-1, 0, event.shiftKey, ctrl ? { row: 0 } : undefined);
          return;
        case "ArrowRight":
          event.preventDefault();
          moveFocus(0, 1, event.shiftKey, ctrl ? { col: e.layout.cols.length - 1 } : undefined);
          return;
        case "ArrowLeft":
          event.preventDefault();
          moveFocus(0, -1, event.shiftKey, ctrl ? { col: 0 } : undefined);
          return;
        case "Tab":
          if (!focus) return;
          event.preventDefault();
          moveFocus(0, event.shiftKey ? -1 : 1, false);
          return;
        case "Home":
          event.preventDefault();
          moveFocus(0, 0, event.shiftKey, ctrl ? { row: 0, col: 0 } : { col: 0 });
          return;
        case "End":
          event.preventDefault();
          moveFocus(
            0,
            0,
            event.shiftKey,
            ctrl ? { row: e.nodes.length - 1, col: e.layout.cols.length - 1 } : { col: e.layout.cols.length - 1 }
          );
          return;
        case "PageDown":
          event.preventDefault();
          moveFocus(page, 0, event.shiftKey);
          return;
        case "PageUp":
          event.preventDefault();
          moveFocus(-page, 0, event.shiftKey);
          return;
        case "Escape":
          store.setRanges([]);
          return;
        default:
          break;
      }

      if (!node || !col) return;

      if (key === "Enter" || key === "F2") {
        if (ctx.isEditable(node, col)) {
          event.preventDefault();
          api.startCellEditMode({ id: node.id, field: col.field });
        } else if (node.expandable && key === "Enter") {
          api.setRowChildrenExpansion(node.id, !node.expanded);
        }
        return;
      }
      if (key === " " && col.field === GRID_CHECKBOX_FIELD && node.type === "leaf") {
        event.preventDefault();
        store.toggleRow(node.id);
        return;
      }
      if (key === "Delete" || key === "Backspace") {
        event.preventDefault();
        clearSelectedCells();
        return;
      }
      // Type-to-edit: a printable key opens the editor seeded with it.
      if (key.length === 1 && !ctrl && !event.altKey && ctx.isEditable(node, col)) {
        event.preventDefault();
        api.startCellEditMode({ id: node.id, field: col.field, initialValue: key });
      }
    },
    [store, api, ctx, paramsFor, moveFocus, copySelection, replay, fill, clearSelectedCells]
  );

  const onPaste = useCallback(
    (event: ClipboardEvent<HTMLDivElement>) => {
      if (store.edit) return;
      const target = event.target as HTMLElement;
      if (target !== rootRef.current && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const text = event.clipboardData.getData("text/plain");
      if (!text) return;
      event.preventDefault();
      void pasteText(text);
    },
    [store, pasteText]
  );

  // ── header actions: sort, resize, reorder, menu ────────────────────────
  const headerDrag = useRef<{ moved: boolean }>({ moved: false }).current;

  const headerActions = useMemo<HeaderActions>(
    () => ({
      onHeaderClick: (field, event) => {
        if (headerDrag.moved) return;
        const column = engine.current.table.getColumn(field);
        column?.toggleSorting(undefined, event.shiftKey || event.ctrlKey || event.metaKey);
      },
      onMenuClick: (field, anchor) => setPanel({ kind: "menu", anchor, field }),
      onToggleAll: () => {
        const e = engine.current;
        const all = e.filtered.length > 0 && e.filtered.every((row) => store.isRowSelected(row.id));
        store.setRowSelection("include", all ? new Set() : new Set(e.filtered.map((row) => row.id)));
      },
      selectionState: () => {
        const e = engine.current;
        if (e.filtered.length === 0) return "none";
        let count = 0;
        for (const row of e.filtered) if (store.isRowSelected(row.id)) count += 1;
        return count === 0 ? "none" : count === e.filtered.length ? "all" : "some";
      },
      onSeparatorMouseDown: (field, event) => {
        event.preventDefault();
        const e = engine.current;
        const col = e.layout.byField.get(field);
        const main = scrollerRef.current?.parentElement;
        const guide = guideRef.current;
        if (!col || !main || !guide) return;
        const mainRect = main.getBoundingClientRect();
        const startX = event.clientX;
        const min = col.def.minWidth ?? 50;
        const max = col.def.maxWidth ?? Infinity;
        let width = col.width;
        guide.className = "kgrid-resize-guide";
        guide.style.display = "block";
        guide.style.left = startX - mainRect.left + "px";
        const onMove = (moveEvent: globalThis.MouseEvent) => {
          width = Math.max(min, Math.min(max, col.width + moveEvent.clientX - startX));
          guide.style.left = startX + (width - col.width) - mainRect.left + "px";
        };
        const onUp = () => {
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          guide.style.display = "none";
          if (width !== col.width) setSizes((current) => ({ ...current, [field]: Math.round(width) }));
        };
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      },
      onHeaderMouseDown: (field, event) => {
        headerDrag.moved = false;
        if (event.button !== 0) return;
        const e = engine.current;
        const def = e.columnsByField.get(field);
        if (!def || e.props.disableColumnReorder || def.disableReorder) return;
        if ((event.target as Element).closest("button,input,a,[role=button]")) return;
        const main = scrollerRef.current?.parentElement;
        const guide = guideRef.current;
        if (!main || !guide) return;
        const startX = event.clientX;
        let dropField: string | null = null;
        let after = false;
        const onMove = (moveEvent: globalThis.MouseEvent) => {
          if (!headerDrag.moved && Math.abs(moveEvent.clientX - startX) < 6) return;
          headerDrag.moved = true;
          const under = (document.elementFromPoint(moveEvent.clientX, moveEvent.clientY) as Element | null)?.closest?.(
            ".kgrid-header-cell"
          ) as HTMLElement | null;
          const targetField = under?.dataset.field;
          const targetDef = targetField ? engine.current.columnsByField.get(targetField) : undefined;
          if (!under || !targetField || !targetDef || targetDef.disableReorder || targetField === field) {
            dropField = null;
            guide.style.display = "none";
            return;
          }
          const rect = under.getBoundingClientRect();
          after = moveEvent.clientX > rect.left + rect.width / 2;
          dropField = targetField;
          guide.className = "kgrid-drop-guide";
          guide.style.display = "block";
          guide.style.left = (after ? rect.right : rect.left) - main.getBoundingClientRect().left - 1 + "px";
        };
        const onUp = () => {
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          guide.style.display = "none";
          if (!headerDrag.moved || !dropField) return;
          const order = engine.current.orderedFields.filter((id) => id !== field);
          const at = order.indexOf(dropField);
          if (at < 0) return;
          order.splice(after ? at + 1 : at, 0, field);
          setColumnOrder(order);
        };
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      },
    }),
    [store, headerDrag]
  );

  const sortingMap = useMemo(() => {
    const out: Record<string, "asc" | "desc"> = {};
    for (const item of sorting) out[item.id] = item.desc ? "desc" : "asc";
    return out;
  }, [sorting]);

  const closePanel = useCallback(() => setPanel(null), []);
  const menuField = panel?.kind === "menu" ? panel.field : null;

  // ── render ─────────────────────────────────────────────────────────────
  const quickValue = (filterModel.quickFilterValues ?? EMPTY_ARRAY).join(" ");
  const rowCount = filtered.length;

  return (
    <GridApiContext.Provider value={apiRef}>
      <div
        ref={rootRef}
        className={"kgrid" + (props.className ? " " + props.className : "")}
        data-density={density}
        tabIndex={0}
        role="grid"
        aria-rowcount={nodes.length}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        style={{ ["--kgrid-row-h" as any]: rowH + "px", ["--kgrid-header-h" as any]: headerH + "px" }}
      >
        {props.showToolbar && (
          <GridToolbar
            quickValue={quickValue}
            filterCount={filterModel.items.length}
            onQuickChange={(value) =>
              setFilter({
                ...filterModel,
                quickFilterValues: value.trim() === "" ? [] : value.trim().split(/\s+/),
              })
            }
            onOpen={(kind, anchor) => setPanel({ kind, anchor })}
          />
        )}
        <div className="kgrid-main">
          <div ref={scrollerRef} className="kgrid-scroller">
            {viewportW > 0 && (
              <Viewport
                scrollerRef={scrollerRef}
                nodes={nodes}
                pinnedTop={pinnedTop}
                pinnedBottom={pinnedBottom}
                layout={layout}
                geo={geo}
                heights={heights}
                rowH={rowH}
                bodyHeight={bodyHeight}
                headerH={headerH}
                groupHeaderH={groupHeaderH}
                headerTotalH={headerTotalH}
                paths={paths}
                maxDepth={maxDepth}
                ctx={ctx}
                epoch={epoch.current}
                tick={dataVersion}
                rowVersions={rowVersions}
                sorting={sortingMap}
                menuField={menuField}
                headerActions={headerActions}
                buffer={props.rowBufferPx ?? 150}
                cellSelection={Boolean(props.cellSelection)}
                onMouseDown={onBodyMouseDown}
                onClick={onBodyClick}
                onDoubleClick={onBodyDoubleClick}
              />
            )}
          </div>
          <div ref={guideRef} style={{ display: "none" }} />
          {props.loading && <div className="kgrid-loading-bar" style={{ top: headerTotalH }} />}
          {!props.loading && nodes.length === 0 && (
            <div className="kgrid-state" style={{ top: headerTotalH }}>
              {props.noRowsLabel ?? (data.length > 0 ? "No results found." : "No rows")}
            </div>
          )}
        </div>
        {!props.hideFooter && (
          <GridFooter
            ctx={ctx}
            rowCount={rowCount}
            totalCount={data.length}
            showSelected={Boolean(props.checkboxSelection) && !props.hideFooterSelectedRowCount}
          />
        )}
        {panel?.kind === "menu" && (
          <ColumnMenu
            anchor={panel.anchor}
            field={panel.field}
            api={api}
            def={columnsByField.get(panel.field)}
            sort={sortingMap[panel.field]}
            pinned={pinned}
            canPin={props.pinnedColumns === undefined}
            extraItems={props.columnMenuItems}
            aggregation={aggregationModel[panel.field]}
            canAggregate={props.aggregationModel === undefined || Boolean(props.onAggregationModelChange)}
            onAggregate={(name) => {
              const next = { ...aggregationModel };
              if (name) next[panel.field] = name;
              else delete next[panel.field];
              setAggregation(next);
            }}
            onSort={(direction) => {
              setSorting(direction ? [{ id: panel.field, desc: direction === "desc" }] : []);
            }}
            onPin={(side) => {
              const field = panel.field;
              const left = (pinned.left ?? []).filter((id) => id !== field);
              const right = (pinned.right ?? []).filter((id) => id !== field);
              if (side === "left") left.push(field);
              if (side === "right") right.unshift(field);
              setPinnedState({ left, right });
            }}
            onManageColumns={() => setPanel({ kind: "columns", anchor: rootRef.current })}
            onClose={closePanel}
          />
        )}
        {panel?.kind === "filter" && (
          <FilterPanel
            anchor={panel.anchor}
            columns={columns as GridColDef[]}
            model={filterModel}
            onChange={setFilter}
            onClose={closePanel}
          />
        )}
        {panel?.kind === "columns" && (
          <ColumnsPanel
            anchor={panel.anchor}
            columns={columns as GridColDef[]}
            visibility={visibility}
            onChange={setVisibility}
            onClose={closePanel}
          />
        )}
        {panel?.kind === "export" && (
          <ExportMenu
            anchor={panel.anchor}
            onCsv={() => api.exportDataAsCsv()}
            onExcel={props.onExportExcel ? () => props.onExportExcel?.(api.getDataAsMatrix()) : undefined}
            onClose={closePanel}
          />
        )}
      </div>
    </GridApiContext.Provider>
  );

  function pinnedNode(row: R): KNode<R> {
    return {
      id: row.id,
      key: "pinned:" + String(row.id),
      type: "pinnedRow",
      row,
      synthetic: false,
      depth: 0,
      expandable: false,
      expanded: false,
      rowNode: { id: row.id, type: "pinnedRow", depth: 0 },
    };
  }
}

// ── viewport: the only part that re-renders on scroll ─────────────────────

interface ViewportProps {
  scrollerRef: RefObject<HTMLDivElement | null>;
  nodes: KNode[];
  pinnedTop: KNode[];
  pinnedBottom: KNode[];
  layout: ColLayout;
  geo: Geometry;
  heights: number[] | null;
  rowH: number;
  bodyHeight: number;
  headerH: number;
  groupHeaderH: number;
  headerTotalH: number;
  paths: Map<string, any>;
  maxDepth: number;
  ctx: GridCtx;
  epoch: number;
  /** Bumps when rows were refreshed in place. */
  tick: number;
  rowVersions: Map<GridRowId, number>;
  sorting: Record<string, "asc" | "desc">;
  menuField: string | null;
  headerActions: HeaderActions;
  buffer: number;
  cellSelection: boolean;
  onMouseDown: (event: MouseEvent<HTMLDivElement>) => void;
  onClick: (event: MouseEvent<HTMLDivElement>) => void;
  onDoubleClick: (event: MouseEvent<HTMLDivElement>) => void;
}

const Viewport = memo(function Viewport(props: ViewportProps) {
  const {
    scrollerRef, nodes, pinnedTop, pinnedBottom, layout, geo, heights, rowH, bodyHeight,
    headerH, groupHeaderH, headerTotalH, paths, maxDepth, ctx, epoch, tick, rowVersions,
    sorting, menuField, headerActions, buffer,
  } = props;

  const getScrollElement = useCallback(() => scrollerRef.current, [scrollerRef]);
  const pinnedTopH = pinnedTop.length * rowH;

  const rowVirtualizer = useVirtualizer({
    count: nodes.length,
    getScrollElement,
    estimateSize: useCallback((index: number) => (heights ? heights[index] : rowH), [heights, rowH]),
    getItemKey: useCallback((index: number) => nodes[index]?.key ?? index, [nodes]),
    overscan: Math.max(2, Math.ceil(buffer / rowH)),
    scrollMargin: headerTotalH + pinnedTopH,
  });
  const colVirtualizer = useVirtualizer({
    horizontal: true,
    count: layout.center.length,
    getScrollElement,
    estimateSize: useCallback((index: number) => layout.center[index]?.width ?? 100, [layout]),
    getItemKey: useCallback((index: number) => layout.center[index]?.field ?? index, [layout]),
    overscan: 3,
    scrollMargin: layout.leftW,
  });

  // Sizes are known exactly, so nothing is measured from the DOM — but the
  // virtualizers cache them and must be told when they change.
  useLayoutEffect(() => {
    rowVirtualizer.measure();
  }, [rowVirtualizer, heights, rowH]);
  useLayoutEffect(() => {
    colVirtualizer.measure();
  }, [colVirtualizer, layout]);

  const colItems = colVirtualizer.getVirtualItems();
  const c0 = colItems.length > 0 ? colItems[0].index : 0;
  const c1 = colItems.length > 0 ? colItems[colItems.length - 1].index : -1;

  const rowItems = rowVirtualizer.getVirtualItems();
  const rendered: ReactNode[] = [];
  for (const item of rowItems) {
    const node = nodes[item.index];
    if (!node) continue;
    rendered.push(
      <Row
        key={node.key}
        node={node}
        index={item.index}
        top={geo.rowTop(item.index)}
        height={geo.rowHeight(item.index)}
        layout={layout}
        c0={c0}
        c1={c1}
        ctx={ctx}
        epoch={epoch}
        version={node.synthetic ? tick : rowVersions.get(node.id) ?? 0}
      />
    );
  }

  const pinnedRow = (node: KNode, index: number) => (
    <Row
      key={node.key}
      node={node}
      index={index}
      height={rowH}
      layout={layout}
      c0={c0}
      c1={c1}
      ctx={ctx}
      epoch={epoch}
      version={tick}
    />
  );

  return (
    <div
      className="kgrid-content"
      style={{ width: layout.totalW }}
      onMouseDown={props.onMouseDown}
      onClick={props.onClick}
      onDoubleClick={props.onDoubleClick}
    >
      <Header
        ctx={ctx}
        layout={layout}
        c0={c0}
        c1={c1}
        paths={paths}
        maxDepth={maxDepth}
        headerHeight={headerH}
        groupHeaderHeight={groupHeaderH}
        sorting={sorting}
        menuField={menuField}
        actions={headerActions}
        epoch={epoch}
      />
      {pinnedTop.length > 0 && (
        <div className="kgrid-pinned-rows kgrid-pinned-rows--top" style={{ top: headerTotalH }}>
          {pinnedTop.map(pinnedRow)}
        </div>
      )}
      <div className="kgrid-body" style={{ height: bodyHeight }} role="rowgroup">
        {rendered}
        <SelectionOverlay ctx={ctx} layout={layout} geo={geo} />
      </div>
      {pinnedBottom.length > 0 && (
        <div className="kgrid-pinned-rows kgrid-pinned-rows--bottom">{pinnedBottom.map(pinnedRow)}</div>
      )}
    </div>
  );
});

/**
 * Memoised: the pages that own a grid hold a great deal of unrelated state, and
 * none of it should reach the grid. Keep every prop's identity stable (module
 * constants or memos) and a re-render of the page costs nothing here.
 */
export const KGrid = memo(KGridImpl) as typeof KGridImpl;
