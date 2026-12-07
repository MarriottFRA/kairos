/**
 * One grid row. Memoised on the row OBJECT (rows are copy-on-write across the
 * app), so a committed edit re-renders exactly one of these.
 *
 * Cells are plain <div>s built by a function, not components: no per-cell
 * hooks, fibres or style objects. The only subscriptions are two cheap store
 * selectors per row — "am I the row being edited" and "is my checkbox on".
 */

import { memo, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { Check, ChevronDown, ChevronRight, Minus } from "lucide-react";
import type { GridValidRowModel } from "./types";
import {
  formatCellValue,
  getCellValue,
  GRID_CHECKBOX_FIELD,
  GRID_GROUPING_FIELD,
  GRID_TREE_DATA_GROUPING_FIELD,
  resolveValueOptions,
} from "./model";
import type { ColLayout, KCol } from "./model";
import { CellParams } from "./internal";
import type { GridCtx, KNode } from "./internal";
import type { EditState } from "./store";

export interface RowProps<R extends GridValidRowModel = any> {
  node: KNode<R>;
  index: number;
  /** Offset inside the body; undefined for pinned/footer rows (in flow). */
  top?: number;
  height: number;
  layout: ColLayout<R>;
  /** First and last rendered centre column (inclusive). */
  c0: number;
  c1: number;
  ctx: GridCtx<R>;
  /** Bumps when a render-affecting prop (class callbacks, editability) changes. */
  epoch: number;
  /** Bumps when this row must repaint without a new row object. */
  version: number;
}

function sameRow(a: RowProps, b: RowProps): boolean {
  return (
    a.node.row === b.node.row &&
    a.node.id === b.node.id &&
    a.node.type === b.node.type &&
    a.node.expanded === b.node.expanded &&
    a.node.depth === b.node.depth &&
    a.node.leafCount === b.node.leafCount &&
    a.index === b.index &&
    a.top === b.top &&
    a.height === b.height &&
    a.layout === b.layout &&
    a.c0 === b.c0 &&
    a.c1 === b.c1 &&
    a.ctx === b.ctx &&
    a.epoch === b.epoch &&
    a.version === b.version
  );
}

function RowImpl<R extends GridValidRowModel>(props: RowProps<R>) {
  const { node, index, top, height, layout, c0, c1, ctx } = props;
  const { store } = ctx;

  const edit = useSyncExternalStore(ctx.subscribeEdit, () =>
    store.edit !== null && store.edit.id === node.id ? store.edit : null
  );
  const selected = useSyncExternalStore(ctx.subscribeRows, () =>
    node.type === "leaf" && ctx.props.checkboxSelection ? store.isRowSelected(node.id) : false
  );

  const gridProps = ctx.props;
  let className = "kgrid-row kgrid-row--" + node.type;
  if (selected) className += " kgrid-row--selected";
  if (gridProps.getRowClassName) {
    const extra = gridProps.getRowClassName({
      id: node.id,
      row: node.row,
      isFirstVisible: index === 0,
      isLastVisible: false,
      indexRelativeToCurrentPage: index,
    });
    if (extra) className += " " + extra;
  }

  const center: ReactNode[] = [];
  const last = Math.min(c1, layout.center.length - 1);
  for (let i = Math.max(0, c0); i <= last; i += 1) {
    center.push(renderCell(ctx, node, layout.center[i], true, edit, selected));
  }

  const style =
    top === undefined
      ? { height, ["--kgrid-rh" as any]: height + "px" }
      : { top, height, ["--kgrid-rh" as any]: height + "px" };

  return (
    <div className={className} style={style} data-id={node.key} data-rowindex={index} role="row">
      {layout.left.length > 0 && (
        <div className="kgrid-pin kgrid-pin--left">
          {layout.left.map((col) => renderCell(ctx, node, col, false, edit, selected))}
        </div>
      )}
      <div className="kgrid-center" style={{ width: layout.centerW }}>
        {center}
      </div>
      <div className="kgrid-filler" />
      {layout.right.length > 0 && (
        <div className="kgrid-pin kgrid-pin--right">
          {layout.right.map((col) => renderCell(ctx, node, col, false, edit, selected))}
        </div>
      )}
    </div>
  );
}

export const Row = memo(RowImpl, sameRow) as typeof RowImpl;

// ── cells ────────────────────────────────────────────────────────────────

function renderCell<R extends GridValidRowModel>(
  ctx: GridCtx<R>,
  node: KNode<R>,
  col: KCol<R>,
  absolute: boolean,
  edit: EditState | null,
  selected: boolean
): ReactNode {
  const style = absolute ? col.absStyle : col.relStyle;
  const field = col.field;

  if (field === GRID_CHECKBOX_FIELD) {
    return (
      <div key={field} className="kgrid-cell kgrid-check" style={style} data-field={field}>
        {node.type === "leaf" && (
          <span className="kgrid-checkbox" data-checked={selected} role="checkbox" aria-checked={selected}>
            {selected && <Check size={14} strokeWidth={3} />}
          </span>
        )}
      </div>
    );
  }

  if (field === GRID_GROUPING_FIELD || field === GRID_TREE_DATA_GROUPING_FIELD) {
    return (
      <div key={field} className={col.baseClass + " kgrid-group-cell"} style={style} data-field={field}>
        {renderGroupingCell(ctx, node, col)}
      </div>
    );
  }

  const def = col.def;
  const aggregated = ctx.aggregationModel[field] !== undefined;

  // Auto-generated rows (group headers, the totals footer) show totals only.
  if (node.synthetic) {
    if (!aggregated) {
      return <div key={field} className={col.baseClass} style={style} data-field={field} />;
    }
    const total = ctx.aggregate(node, col);
    // Subtotals and totals take the column's value-based classes too (variance
    // colours and the like), computed from the aggregated value.
    let aggClass = col.baseClass + " kgrid-cell--agg";
    const aggCellClass = def.cellClassName;
    if (aggCellClass || ctx.props.getCellClassName) {
      const aggParams = new CellParams(ctx, node, col, total);
      const own = typeof aggCellClass === "function" ? aggCellClass(aggParams) : aggCellClass;
      if (own) aggClass += " " + own;
      const extra = ctx.props.getCellClassName?.(aggParams);
      if (extra) aggClass += " " + extra;
    }
    return (
      <div key={field} className={aggClass} style={style} data-field={field}>
        {total == null ? "" : formatCellValue(def, total, node.row, ctx.apiRef)}
      </div>
    );
  }

  const value = getCellValue(def, node.row, ctx.apiRef);

  if (edit !== null && edit.field === field) {
    const params = new CellParams(ctx, node, col, edit.value, "edit");
    // Editors are usually mounted as <Editor {...params} />, and a spread only
    // copies own fields — so the two getters an editor reads become own fields
    // here. One cell at a time is ever in this branch, so it costs nothing.
    Object.defineProperty(params, "hasFocus", { value: true, enumerable: true });
    Object.defineProperty(params, "api", { value: ctx.apiRef.current, enumerable: true });
    Object.defineProperty(params, "initialValue", { value: edit.openedWith, enumerable: true });
    return (
      <div key={field} className={col.baseClass + " kgrid-cell--editing"} style={style} data-field={field}>
        {def.renderEditCell ? (
          def.renderEditCell(params)
        ) : (
          <DefaultEditor ctx={ctx} node={node} col={col} edit={edit} />
        )}
      </div>
    );
  }

  let params: CellParams<R> | undefined;
  let className = col.baseClass;
  // `.kgrid-cell--editable`: lets a screen draw its inputs as inputs. Same
  // conditions as ctx.isEditable, sharing this cell's params and value.
  if (def.editable && node.type !== "footer" && node.type !== "pinnedRow") {
    const check = ctx.props.isCellEditable;
    if (!check || check((params ??= new CellParams(ctx, node, col, value)))) {
      className += " kgrid-cell--editable";
    }
  }
  const cellClass = def.cellClassName;
  if (cellClass) {
    const extra =
      typeof cellClass === "function"
        ? cellClass((params ??= new CellParams(ctx, node, col, value)))
        : cellClass;
    if (extra) className += " " + extra;
  }
  if (ctx.props.getCellClassName) {
    const extra = ctx.props.getCellClassName((params ??= new CellParams(ctx, node, col, value)));
    if (extra) className += " " + extra;
  }

  let content: ReactNode;
  if (def.renderCell) {
    content = def.renderCell((params ??= new CellParams(ctx, node, col, value)));
  } else if (def.type === "boolean" && !def.valueFormatter) {
    content = value ? <Check size={18} /> : <Minus size={18} opacity={0.38} />;
    className += " kgrid-cell--flex";
  } else {
    content = formatCellValue(def, value, node.row, ctx.apiRef) as ReactNode;
  }

  return (
    <div key={field} className={className} style={style} data-field={field} role="gridcell">
      {content}
    </div>
  );
}

function renderGroupingCell<R extends GridValidRowModel>(
  ctx: GridCtx<R>,
  node: KNode<R>,
  col: KCol<R>
): ReactNode {
  const override = ctx.props.groupingColDef;
  if (node.type === "footer") return "Total";

  if (override?.renderCell) {
    return override.renderCell(new CellParams(ctx, node, col, node.rowNode.groupingKey));
  }

  const indent = node.depth * 16;

  if (node.expandable) {
    const key = node.rowNode.groupingKey;
    let label: any = key;
    if (override?.valueFormatter) {
      label = override.valueFormatter(key, node.row, col.def, ctx.apiRef);
    } else if (node.rowNode.groupingField) {
      const grouped = ctx.apiRef.current?.getColumn(node.rowNode.groupingField);
      if (grouped?.valueFormatter) label = grouped.valueFormatter(key, node.row, grouped, ctx.apiRef);
    }
    return (
      <>
        <button
          type="button"
          className="kgrid-expander"
          style={indent ? { marginLeft: indent } : undefined}
          data-kgrid-toggle={node.key}
          tabIndex={-1}
          aria-label={node.expanded ? "Collapse" : "Expand"}
        >
          {node.expanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
        </button>
        <span className="kgrid-group-label">
          {label == null || label === "" ? "" : String(label)}
          {!override?.hideDescendantCount && node.leafCount ? ` (${node.leafCount})` : ""}
        </span>
      </>
    );
  }

  // Leaf line: tree leaves show their own key; grouped leaves show `leafField`.
  if (ctx.treeMode) {
    return (
      <span className="kgrid-group-label" style={{ marginLeft: indent + 28, fontWeight: "inherit" }}>
        {String(node.rowNode.groupingKey ?? "")}
      </span>
    );
  }
  if (override?.leafField) {
    const leaf = ctx.apiRef.current?.getColumn(override.leafField);
    if (leaf) {
      const value = getCellValue(leaf, node.row, ctx.apiRef);
      return (
        <span style={{ marginLeft: indent + 28 }}>
          {formatCellValue(leaf, value, node.row, ctx.apiRef) as ReactNode}
        </span>
      );
    }
  }
  return null;
}

// ── the built-in editor ──────────────────────────────────────────────────

function toDateInput(value: any): string {
  if (!(value instanceof Date) || Number.isNaN(+value)) return typeof value === "string" ? value : "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

/**
 * Text / number / date / boolean / select editor for columns without their
 * own renderEditCell. Keeps the typed text locally and pushes the PARSED value
 * to the store, so a valueParser never fights the caret.
 */
function DefaultEditor<R extends GridValidRowModel>({
  ctx,
  node,
  col,
  edit,
}: {
  ctx: GridCtx<R>;
  node: KNode<R>;
  col: KCol<R>;
  edit: EditState;
}) {
  const def = col.def;
  const api = ctx.apiRef.current;
  const inputRef = useRef<any>(null);
  const [text, setText] = useState<string>(() => {
    if (edit.initialValue !== undefined) return String(edit.initialValue);
    if (def.type === "date" || def.type === "dateTime") return toDateInput(edit.value);
    return edit.value == null ? "" : String(edit.value);
  });

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    // Opened by typing: caret after the typed character. Otherwise select all.
    if (typeof input.select === "function" && edit.initialValue === undefined) input.select();
    // Mount only: the editor instance lives exactly as long as the edit does.
  }, []);

  const push = (value: any) => api?.setEditCellValue({ id: node.id, field: col.field, value });

  if (def.type === "boolean") {
    return (
      <input
        ref={inputRef}
        type="checkbox"
        style={{ margin: "0 auto" }}
        checked={Boolean(edit.value)}
        onChange={(event) => push(event.target.checked)}
      />
    );
  }

  if (def.type === "singleSelect") {
    const options = resolveValueOptions(def, node.row);
    return (
      <select
        ref={inputRef}
        className="kgrid-edit-input"
        value={edit.value == null ? "" : String(edit.value)}
        onChange={(event) => {
          const picked = options.find((option) => {
            const value = typeof option === "object" && option !== null ? option.value : option;
            return String(def.getOptionValue ? def.getOptionValue(option) : value) === event.target.value;
          });
          const value =
            picked === undefined
              ? event.target.value
              : def.getOptionValue
                ? def.getOptionValue(picked)
                : typeof picked === "object" && picked !== null
                  ? picked.value
                  : picked;
          push(value);
          api?.stopCellEditMode({ id: node.id, field: col.field });
        }}
      >
        {options.map((option) => {
          const value = def.getOptionValue
            ? def.getOptionValue(option)
            : typeof option === "object" && option !== null
              ? option.value
              : option;
          const label = def.getOptionLabel
            ? def.getOptionLabel(option)
            : typeof option === "object" && option !== null
              ? option.label
              : String(option);
          return (
            <option key={String(value)} value={String(value)}>
              {label}
            </option>
          );
        })}
      </select>
    );
  }

  const isDate = def.type === "date" || def.type === "dateTime";
  return (
    <input
      ref={inputRef}
      className="kgrid-edit-input"
      type={isDate ? "date" : def.type === "number" ? "number" : "text"}
      value={text}
      onChange={(event) => {
        const raw = event.target.value;
        setText(raw);
        let value: any = raw;
        if (def.type === "number") value = raw === "" ? null : Number(raw);
        else if (isDate) value = raw === "" ? null : new Date(raw + "T00:00:00");
        if (def.valueParser) value = def.valueParser(value, node.row, def, ctx.apiRef);
        push(value);
      }}
    />
  );
}
