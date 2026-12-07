/**
 * KGrid public types.
 *
 * The shapes deliberately follow the column-definition and API contract the
 * app's grids were written against (field / valueGetter / renderCell /
 * processRowUpdate / apiRef …), so a screen describes its grid the same way it
 * always has and KGrid owns everything underneath: TanStack Table for the row
 * pipeline and column state, TanStack Virtual for windowing.
 */

import type { ReactNode, KeyboardEvent, MouseEvent, RefObject } from "react";

export type GridRowId = string | number;

/** Rows must carry a stable `id`. */
export type GridValidRowModel = { id: GridRowId } & Record<string, any>;

export type GridColType =
  | "string"
  | "number"
  | "date"
  | "dateTime"
  | "boolean"
  | "singleSelect"
  | "actions"
  | "custom";

export type GridAlignment = "left" | "right" | "center";

export type ValueOption = string | number | { value: any; label: string };

export type GridRowNodeType = "leaf" | "group" | "footer" | "pinnedRow";

export interface GridRowNode {
  id: GridRowId;
  type: GridRowNodeType;
  depth: number;
  /** Group rows: the value the group was formed on. */
  groupingKey?: unknown;
  groupingField?: string | null;
  /** Group rows: ids of direct children in the current view. */
  children?: GridRowId[];
  childrenExpanded?: boolean;
  parent?: GridRowId | null;
}

export interface GridCellParams<R extends GridValidRowModel = any, V = any> {
  id: GridRowId;
  field: string;
  row: R;
  value: V;
  formattedValue: any;
  colDef: GridColDef<R>;
  rowNode: GridRowNode;
  cellMode: "view" | "edit";
  hasFocus: boolean;
  isEditable: boolean;
  api: GridApi<R>;
}

export type GridRenderCellParams<R extends GridValidRowModel = any, V = any> =
  GridCellParams<R, V>;

export interface GridRenderEditCellParams<R extends GridValidRowModel = any, V = any>
  extends GridCellParams<R, V> {
  /** True while the row update triggered by this editor is in flight. */
  isProcessingProps?: boolean;
  /**
   * The printable key that opened the editor, when one did. Pick-list, boolean
   * and date columns do not take it as their value (see startCellEditMode), so
   * a type-ahead editor reads it here to seed its own search box.
   */
  initialValue?: any;
}

export interface GridColumnHeaderParams<R extends GridValidRowModel = any> {
  field: string;
  colDef: GridColDef<R>;
}

export interface GridColumnGroupHeaderParams {
  groupId: string | null;
  headerName?: string;
  description?: string;
  depth: number;
  maxDepth: number;
  fields: string[];
  colDef: GridColumnGroup;
  isLastColumn: boolean;
}

export interface GridRowParams<R extends GridValidRowModel = any> {
  id: GridRowId;
  row: R;
  columns: GridColDef<R>[];
}

export interface GridRowClassNameParams<R extends GridValidRowModel = any> {
  id: GridRowId;
  row: R;
  isFirstVisible: boolean;
  isLastVisible: boolean;
  indexRelativeToCurrentPage: number;
}

export interface GridRowHeightParams<R extends GridValidRowModel = any> {
  id: GridRowId;
  model: R;
  densityFactor: number;
}

export type GridCellClassNamePropType<R extends GridValidRowModel = any> =
  | string
  | ((params: GridCellParams<R>) => string);

export interface GridColDef<R extends GridValidRowModel = any, V = any, F = V> {
  field: string;
  headerName?: string;
  description?: string;
  type?: GridColType;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  flex?: number;
  align?: GridAlignment;
  headerAlign?: GridAlignment;
  /** `flex` centres custom cell content vertically, as the old grid did. */
  display?: "text" | "flex";
  editable?: boolean;
  sortable?: boolean;
  filterable?: boolean;
  resizable?: boolean;
  hideable?: boolean;
  pinnable?: boolean;
  disableColumnMenu?: boolean;
  disableReorder?: boolean;
  disableExport?: boolean;
  /** `false` keeps the column out of the header menu's Aggregation entries. */
  aggregable?: boolean;
  cellClassName?: GridCellClassNamePropType<R>;
  headerClassName?: string | ((params: GridColumnHeaderParams<R>) => string);
  valueOptions?: ValueOption[] | ((params: { row?: R; field: string; id?: GridRowId }) => ValueOption[]);
  getOptionLabel?: (option: ValueOption) => string;
  getOptionValue?: (option: ValueOption) => any;
  valueGetter?: (value: any, row: R, column: GridColDef<R>, apiRef: RefObject<GridApi<R> | null>) => V;
  valueSetter?: (value: any, row: R, column: GridColDef<R>, apiRef: RefObject<GridApi<R> | null>) => R;
  valueFormatter?: (value: any, row: R, column: GridColDef<R>, apiRef: RefObject<GridApi<R> | null>) => F;
  valueParser?: (value: any, row: R | undefined, column: GridColDef<R>, apiRef: RefObject<GridApi<R> | null>) => any;
  /** Paste-only parser; falls back to `valueParser`, then a per-type default. */
  pastedValueParser?: (value: string, row: R, column: GridColDef<R>, apiRef: RefObject<GridApi<R> | null>) => any;
  sortComparator?: (a: any, b: any) => number;
  /** Return `null` to keep this column out of the quick filter. */
  getApplyQuickFilterFn?: (value: string, column: GridColDef<R>) => null | ((value: any, row: R) => boolean);
  renderCell?: (params: GridRenderCellParams<R, V>) => ReactNode;
  renderEditCell?: (params: GridRenderEditCellParams<R, V>) => ReactNode;
  renderHeader?: (params: GridColumnHeaderParams<R>) => ReactNode;
}

export interface GridColumnNode {
  field: string;
}

export interface GridColumnGroup {
  groupId: string;
  headerName?: string;
  description?: string;
  headerClassName?: string;
  headerAlign?: GridAlignment;
  renderHeaderGroup?: (params: GridColumnGroupHeaderParams) => ReactNode;
  children: Array<GridColumnGroup | GridColumnNode>;
  freeReordering?: boolean;
}

export type GridColumnGroupingModel = GridColumnGroup[];

export type GridColumnVisibilityModel = Record<string, boolean>;

export interface GridPinnedColumnFields {
  left?: string[];
  right?: string[];
}

export interface GridPinnedRowsProp<R extends GridValidRowModel = any> {
  top?: R[];
  bottom?: R[];
}

export type GridSortDirection = "asc" | "desc" | null | undefined;
export interface GridSortItem {
  field: string;
  sort: GridSortDirection;
}
export type GridSortModel = GridSortItem[];

export interface GridFilterItem {
  id?: number | string;
  field: string;
  operator: string;
  value?: any;
}

export interface GridFilterModel {
  items: GridFilterItem[];
  logicOperator?: "and" | "or";
  quickFilterValues?: any[];
  quickFilterLogicOperator?: "and" | "or";
  quickFilterExcludeHiddenColumns?: boolean;
}

export type GridAggregationModel = Record<string, string>;
export type GridRowGroupingModel = string[];

export interface GridRowSelectionModel {
  type: "include" | "exclude";
  ids: Set<GridRowId>;
}

export type GridDensity = "compact" | "standard" | "comfortable";

export interface GridCellCoordinates {
  id: GridRowId;
  field: string;
}

export type GridCellSelectionModel = Record<GridRowId, Record<string, boolean>>;

export interface GridColumnDimensions {
  width?: number;
  flex?: number;
  minWidth?: number;
  maxWidth?: number;
}

/** Layout snapshot: what `exportState` returns and `initialState` accepts. */
export interface GridInitialState {
  columns?: {
    columnVisibilityModel?: GridColumnVisibilityModel;
    orderedFields?: string[];
    dimensions?: Record<string, GridColumnDimensions>;
  };
  pinnedColumns?: GridPinnedColumnFields;
  sorting?: { sortModel?: GridSortModel };
  filter?: { filterModel?: GridFilterModel };
  aggregation?: { model?: GridAggregationModel };
  rowGrouping?: { model?: GridRowGroupingModel };
  density?: GridDensity;
  [key: string]: unknown;
}

export interface GridGroupingColDefOverride<R extends GridValidRowModel = any>
  extends Partial<Omit<GridColDef<R>, "field">> {
  /** Show this field's value on leaf rows of the grouping column. */
  leafField?: string;
  hideDescendantCount?: boolean;
}

export type KGridEventName =
  | "cellSelectionChange"
  | "filteredRowsSet"
  | "sortedRowsSet"
  | "columnOrderChange"
  | "columnWidthChange"
  | "columnVisibilityModelChange"
  | "pinnedColumnsChange"
  | "densityChange"
  | "aggregationModelChange"
  | "rowSelectionChange"
  | "cellFocusChange";

export interface GridVisibleRows<R extends GridValidRowModel = any> {
  rows: Array<{ id: GridRowId; model: R }>;
  rowIdToIndexMap: Map<GridRowId, number>;
}

export interface GridApi<R extends GridValidRowModel = any> {
  // rows
  getRow: (id: GridRowId) => R | null;
  getRowNode: (id: GridRowId) => GridRowNode | null;
  /** Re-read the given rows (sort, filter, totals and paint) without new props. */
  updateRows: (updates: Array<Partial<R> & { id: GridRowId }>) => void;
  getSortedRowIds: () => GridRowId[];
  /** Rows in display order, group headers and footers included. */
  getVisibleRows: () => GridVisibleRows<R>;
  getRowIndexRelativeToVisibleRows: (id: GridRowId) => number;
  setRowChildrenExpansion: (id: GridRowId, expanded: boolean) => void;
  // cells
  getCellValue: (id: GridRowId, field: string) => any;
  getCellElement: (id: GridRowId, field: string) => HTMLElement | null;
  setCellFocus: (id: GridRowId, field: string) => void;
  scrollToIndexes: (target: { rowIndex?: number; colIndex?: number }) => void;
  // editing
  startCellEditMode: (params: {
    id: GridRowId;
    field: string;
    deleteValue?: boolean;
    initialValue?: any;
  }) => void;
  stopCellEditMode: (params: {
    id: GridRowId;
    field: string;
    ignoreModifications?: boolean;
    cellToFocusAfter?: "none" | "below" | "right" | "left";
  }) => void;
  setEditCellValue: (params: { id: GridRowId; field: string; value: any }) => void;
  getCellMode: (id: GridRowId, field: string) => "view" | "edit";
  // cell selection
  selectCellRange: (start: GridCellCoordinates, end: GridCellCoordinates, keepOtherSelected?: boolean) => void;
  setCellSelectionModel: (model: GridCellSelectionModel) => void;
  getSelectedCellsAsArray: () => GridCellCoordinates[];
  isCellSelected: (id: GridRowId, field: string) => boolean;
  /** Copy the selected range (or focused cell) to the clipboard as TSV. */
  copySelection: () => Promise<void>;
  /** Paste clipboard text at the selection / focused cell. */
  pasteFromClipboard: (text?: string) => Promise<void>;
  // row selection
  getSelectedRowIds: () => GridRowId[];
  setRowSelection: (ids: GridRowId[]) => void;
  // columns
  getColumn: (field: string) => GridColDef<R> | undefined;
  getVisibleColumns: () => GridColDef<R>[];
  getAllColumns: () => GridColDef<R>[];
  getColumnVisibilityModel: () => GridColumnVisibilityModel;
  setColumnVisibilityModel: (model: GridColumnVisibilityModel) => void;
  setColumnVisibility: (field: string, visible: boolean) => void;
  // filter
  showFilterPanel: (field?: string) => void;
  hideFilterPanel: () => void;
  setFilterModel: (model: GridFilterModel) => void;
  // aggregation
  setAggregationModel: (model: GridAggregationModel) => void;
  // state
  exportState: () => GridInitialState;
  subscribeEvent: (event: KGridEventName, handler: () => void) => () => void;
  // history
  undo: () => void;
  redo: () => void;
  // export
  exportDataAsCsv: (options?: { fileName?: string }) => void;
  getDataAsMatrix: () => { headers: string[]; rows: any[][]; columns: GridColDef<R>[] };
  rootElementRef: RefObject<HTMLDivElement | null>;
}

export type GridApiRef<R extends GridValidRowModel = any> = RefObject<GridApi<R> | null>;

/** Grid keyboard/mouse events carry this flag to veto KGrid's own handling. */
export type KGridEvent<E> = E & { defaultGridPrevented?: boolean };

export interface KGridColumnMenuItem {
  key: string;
  label: ReactNode;
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

export interface KGridProps<R extends GridValidRowModel = any> {
  rows: readonly R[];
  columns: readonly GridColDef<R>[];
  apiRef?: GridApiRef<R>;
  loading?: boolean;
  className?: string;

  // sizing
  density?: GridDensity;
  rowHeight?: number;
  getRowHeight?: (params: GridRowHeightParams<R>) => number | null | undefined | "auto";
  columnHeaderHeight?: number;
  columnGroupHeaderHeight?: number;
  /** Pixels rendered beyond the viewport, above and below. */
  rowBufferPx?: number;

  // columns
  columnGroupingModel?: GridColumnGroupingModel;
  columnVisibilityModel?: GridColumnVisibilityModel;
  onColumnVisibilityModelChange?: (model: GridColumnVisibilityModel) => void;
  pinnedColumns?: GridPinnedColumnFields;
  disableColumnMenu?: boolean;
  disableColumnReorder?: boolean;
  disableColumnResize?: boolean;
  disableColumnSorting?: boolean;
  /** Extra items appended to a column's header menu. */
  columnMenuItems?: (field: string, close: () => void) => KGridColumnMenuItem[];

  // rows
  pinnedRows?: GridPinnedRowsProp<R>;
  getRowClassName?: (params: GridRowClassNameParams<R>) => string;
  getCellClassName?: (params: GridCellParams<R>) => string;
  rowGroupingModel?: GridRowGroupingModel;
  defaultGroupingExpansionDepth?: number;
  groupingColDef?: GridGroupingColDefOverride<R>;
  aggregationModel?: GridAggregationModel;
  /**
   * Called when the user picks an aggregation from a column's header menu.
   * Without `aggregationModel` the grid keeps the model itself (seeded from
   * `initialState.aggregation.model`); with it, this is how the owner hears.
   */
  onAggregationModelChange?: (model: GridAggregationModel) => void;
  treeData?: boolean;
  getTreeDataPath?: (row: R) => readonly string[];

  // filter
  filterModel?: GridFilterModel;
  onFilterModelChange?: (model: GridFilterModel) => void;

  // selection
  cellSelection?: boolean;
  checkboxSelection?: boolean;
  disableRowSelectionOnClick?: boolean;
  onRowSelectionModelChange?: (model: GridRowSelectionModel) => void;

  // editing
  isCellEditable?: (params: GridCellParams<R>) => boolean;
  processRowUpdate?: (newRow: R, oldRow: R) => R | Promise<R>;
  onProcessRowUpdateError?: (error: unknown) => void;
  /** Override how pasted clipboard text is split into a row × column matrix. */
  splitClipboardPastedText?: (text: string) => string[][] | null;
  onClipboardPasteStart?: () => void;
  onClipboardPasteEnd?: () => void;

  // events
  onCellClick?: (params: GridCellParams<R>, event: KGridEvent<MouseEvent>) => void;
  onCellDoubleClick?: (params: GridCellParams<R>, event: KGridEvent<MouseEvent>) => void;
  onCellKeyDown?: (params: GridCellParams<R>, event: KGridEvent<KeyboardEvent>) => void;
  onRowClick?: (params: GridRowParams<R>, event: KGridEvent<MouseEvent>) => void;

  // chrome
  initialState?: GridInitialState;
  showToolbar?: boolean;
  hideFooter?: boolean;
  hideFooterSelectedRowCount?: boolean;
  /** Shown in place of rows when there are none and the grid is not loading. */
  noRowsLabel?: ReactNode;
  /** File name (without extension) for toolbar exports. */
  exportFileName?: string;
  /** Excel export hook; when absent the toolbar offers CSV only. */
  onExportExcel?: (data: { headers: string[]; rows: any[][]; columns: GridColDef<R>[] }) => void;
}
