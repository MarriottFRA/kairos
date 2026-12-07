/** Types and context shared between KGrid's own files. Not part of the public API. */

import { createContext, useContext, useRef, useSyncExternalStore } from "react";
import type { RefObject } from "react";
import type {
  GridApi,
  GridApiRef,
  GridCellParams,
  GridColDef,
  GridColumnVisibilityModel,
  GridRowId,
  GridRowNode,
  GridValidRowModel,
  KGridProps,
} from "./types";
import type { ColLayout, KCol } from "./model";
import { formatCellValue } from "./model";
import type { GridStore } from "./store";

/** One line of the grid in display order. */
export interface KNode<R extends GridValidRowModel = any> {
  id: GridRowId;
  /** String form of `id`: the DOM `data-id` and the virtualizer key. */
  key: string;
  type: GridRowNode["type"];
  /** The row object. A stand-in `{ id }` for auto-generated group/footer rows. */
  row: R;
  /** True when `row` is a stand-in rather than user data. */
  synthetic: boolean;
  depth: number;
  rowNode: GridRowNode;
  expandable: boolean;
  expanded: boolean;
  /** Leaf rows under a group / footer, for totals. */
  leafRows?: () => R[];
  /** Number of leaf descendants (group rows). */
  leafCount?: number;
  /** TanStack row id, to toggle expansion. */
  tsId?: string;
}

/** Everything a row needs that does not change its identity between renders. */
export interface GridCtx<R extends GridValidRowModel = any> {
  apiRef: RefObject<GridApi<R> | null>;
  store: GridStore;
  /** Latest props; read at render/event time. */
  props: KGridProps<R>;
  treeMode: boolean;
  groupingActive: boolean;
  aggregationModel: Record<string, string>;
  isEditable: (node: KNode<R>, col: KCol<R>) => boolean;
  aggregate: (node: KNode<R>, col: KCol<R>) => any;
  subscribeEdit: (listener: () => void) => () => void;
  subscribeRows: (listener: () => void) => () => void;
  subscribeSelection: (listener: () => void) => () => void;
}

/**
 * Cell params handed to renderCell / cellClassName / isCellEditable.
 * The costly members are getters, so a renderer that only reads `row` and
 * `value` never pays for formatting or the editability check.
 */
export class CellParams<R extends GridValidRowModel = any> implements GridCellParams<R> {
  id: GridRowId;
  field: string;
  row: R;
  value: any;
  colDef: GridColDef<R>;
  rowNode: GridRowNode;
  cellMode: "view" | "edit";
  private ctx: GridCtx<R>;
  private node: KNode<R>;
  private col: KCol<R>;

  constructor(ctx: GridCtx<R>, node: KNode<R>, col: KCol<R>, value: any, cellMode: "view" | "edit" = "view") {
    this.ctx = ctx;
    this.node = node;
    this.col = col;
    this.id = node.id;
    this.field = col.field;
    this.row = node.row;
    this.value = value;
    this.colDef = col.def;
    this.rowNode = node.rowNode;
    this.cellMode = cellMode;
  }

  get formattedValue(): any {
    return formatCellValue(this.col.def, this.value, this.row, this.ctx.apiRef);
  }
  get isEditable(): boolean {
    return this.ctx.isEditable(this.node, this.col);
  }
  get hasFocus(): boolean {
    const focus = this.ctx.store.focus;
    return focus !== null && focus.id === this.id && focus.field === this.field;
  }
  get api(): GridApi<R> {
    return this.ctx.apiRef.current as GridApi<R>;
  }
}

export const GridApiContext = createContext<GridApiRef | null>(null);

/** The enclosing grid's apiRef — for custom cells, editors and headers. */
export function useGridApiContext<R extends GridValidRowModel = any>(): GridApiRef<R> {
  const apiRef = useContext(GridApiContext);
  if (!apiRef) throw new Error("useGridApiContext must be used inside a KGrid");
  return apiRef as GridApiRef<R>;
}

/** A stable handle to pass to `<KGrid apiRef>`. */
export function useGridApiRef<R extends GridValidRowModel = any>(): GridApiRef<R> {
  return useRef<GridApi<R> | null>(null);
}

const EMPTY_VISIBILITY: GridColumnVisibilityModel = {};
const noopSubscribe = () => () => {};

/** Re-renders the caller when the grid's column visibility changes. */
export function useColumnVisibilityModel(apiRef: GridApiRef): GridColumnVisibilityModel {
  const api = apiRef.current;
  return useSyncExternalStore(
    api ? (listener) => api.subscribeEvent("columnVisibilityModelChange", listener) : noopSubscribe,
    () => apiRef.current?.getColumnVisibilityModel() ?? EMPTY_VISIBILITY
  );
}

export type { ColLayout, KCol };
