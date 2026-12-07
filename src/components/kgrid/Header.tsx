/** Column headers: group bands on top, then one row of column titles. */

import { memo, useSyncExternalStore } from "react";
import type { MouseEvent, ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, Minus, MoreVertical } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import type { GridColumnGroup } from "./types";
import {
  GRID_CHECKBOX_FIELD,
  groupHeaderRows,
  isInternalField,
} from "./model";
import type { ColLayout, GroupHeaderCell, KCol } from "./model";
import type { GridCtx } from "./internal";

export interface HeaderActions {
  onHeaderMouseDown: (field: string, event: MouseEvent<HTMLElement>) => void;
  onHeaderClick: (field: string, event: MouseEvent<HTMLElement>) => void;
  onSeparatorMouseDown: (field: string, event: MouseEvent<HTMLElement>) => void;
  onMenuClick: (field: string, anchor: HTMLElement) => void;
  onToggleAll: () => void;
  /** Header checkbox state. */
  selectionState: () => "all" | "some" | "none";
}

export interface HeaderProps {
  ctx: GridCtx;
  layout: ColLayout;
  c0: number;
  c1: number;
  paths: Map<string, GridColumnGroup[]>;
  maxDepth: number;
  headerHeight: number;
  groupHeaderHeight: number;
  /** field → "asc" | "desc" */
  sorting: Record<string, "asc" | "desc">;
  menuField: string | null;
  actions: HeaderActions;
  epoch: number;
}

function HeaderCheckbox({ ctx, actions }: { ctx: GridCtx; actions: HeaderActions }) {
  useSyncExternalStore(ctx.subscribeRows, () => ctx.store.rowSelectionRev);
  const state = actions.selectionState();
  return (
    <span
      className="kgrid-checkbox"
      role="checkbox"
      aria-checked={state === "all" ? true : state === "some" ? "mixed" : false}
      data-checked={state === "all" ? "true" : state === "some" ? "mixed" : "false"}
      onClick={actions.onToggleAll}
    >
      {state === "all" && <Check size={14} strokeWidth={3} />}
      {state === "some" && <Minus size={14} strokeWidth={3} />}
    </span>
  );
}

function HeaderImpl(props: HeaderProps) {
  const { ctx, layout, c0, c1, paths, maxDepth, headerHeight, groupHeaderHeight, sorting, menuField, actions } = props;
  const gridProps = ctx.props;

  const leafCell = (col: KCol, absolute: boolean): ReactNode => {
    const def = col.def;
    const field = col.field;
    const style = absolute ? col.absStyle : col.relStyle;

    if (field === GRID_CHECKBOX_FIELD) {
      return (
        <div key={field} className="kgrid-header-cell kgrid-check" style={style} data-field={field}>
          <HeaderCheckbox ctx={ctx} actions={actions} />
        </div>
      );
    }

    const internal = isInternalField(field);
    const sortable = !internal && def.sortable !== false && !gridProps.disableColumnSorting;
    const sort = sorting[field];
    const showMenu = !internal && !gridProps.disableColumnMenu && !def.disableColumnMenu;
    const resizable = !gridProps.disableColumnResize && def.resizable !== false;
    const aggregation = ctx.aggregationModel[field];

    let className = "kgrid-header-cell";
    if (sortable) className += " kgrid-header-cell--sortable";
    if (col.headerAlign === "right") className += " kgrid-header-cell--right";
    else if (col.headerAlign === "center") className += " kgrid-header-cell--center";
    if (def.headerClassName) {
      const extra =
        typeof def.headerClassName === "function"
          ? def.headerClassName({ field, colDef: def })
          : def.headerClassName;
      if (extra) className += " " + extra;
    }

    const title = def.renderHeader ? (
      def.renderHeader({ field, colDef: def })
    ) : (
      <span className="kgrid-header-title">{def.headerName ?? field}</span>
    );

    const described =
      def.description && !def.renderHeader ? (
        <Tooltip title={def.description}>{title as any}</Tooltip>
      ) : (
        title
      );

    return (
      <div
        key={field}
        className={className}
        style={style}
        data-field={field}
        role="columnheader"
        aria-sort={sort === "asc" ? "ascending" : sort === "desc" ? "descending" : undefined}
        onMouseDown={(event) => actions.onHeaderMouseDown(field, event)}
        onClick={sortable ? (event) => actions.onHeaderClick(field, event) : undefined}
      >
        {aggregation ? (
          <span className="kgrid-header-titlewrap">
            {described}
            <span className="kgrid-header-agg">{aggregation}</span>
          </span>
        ) : (
          described
        )}
        {sortable && (
          <span
            className={"kgrid-header-icon" + (sort ? " kgrid-header-icon--on" : "")}
            aria-hidden="true"
          >
            {sort === "desc" ? <ArrowDown size={16} /> : <ArrowUp size={16} />}
          </span>
        )}
        {showMenu && col.headerAlign !== "center" && <span className="kgrid-header-spacer" />}
        {showMenu && (
          <button
            type="button"
            className="kgrid-header-icon"
            data-open={menuField === field}
            aria-label="Column menu"
            tabIndex={-1}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              actions.onMenuClick(field, event.currentTarget);
            }}
          >
            <MoreVertical size={16} />
          </button>
        )}
        <span
          className={"kgrid-sep" + (resizable ? " kgrid-sep--resizable" : "")}
          onMouseDown={
            resizable
              ? (event) => {
                  event.stopPropagation();
                  actions.onSeparatorMouseDown(field, event);
                }
              : undefined
          }
          onClick={(event) => event.stopPropagation()}
        />
      </div>
    );
  };

  const groupCell = (cell: GroupHeaderCell, absolute: boolean, lastField: string | undefined): ReactNode => {
    const style = absolute ? { left: cell.start, width: cell.width } : { width: cell.width };
    const group = cell.group;
    if (!group) {
      return <div key={cell.key} className="kgrid-group-header-cell kgrid-group-header-cell--empty" style={style} />;
    }
    let className = "kgrid-group-header-cell";
    if (group.headerAlign === "center") className += " kgrid-header-cell--center";
    else if (group.headerAlign === "right") className += " kgrid-header-cell--right";
    if (group.headerClassName) className += " " + group.headerClassName;
    const content = group.renderHeaderGroup ? (
      group.renderHeaderGroup({
        groupId: group.groupId,
        headerName: group.headerName,
        description: group.description,
        depth: cell.depth,
        maxDepth,
        fields: cell.fields,
        colDef: group,
        isLastColumn: cell.fields[cell.fields.length - 1] === lastField,
      })
    ) : (
      <span className="kgrid-header-title">{group.headerName ?? group.groupId}</span>
    );
    return (
      <div key={cell.key} className={className} style={style} data-groupid={group.groupId}>
        {group.description && !group.renderHeaderGroup ? (
          <Tooltip title={group.description}>{content as any}</Tooltip>
        ) : (
          content
        )}
      </div>
    );
  };

  const rows: ReactNode[] = [];
  if (maxDepth > 0) {
    const left = groupHeaderRows(layout.left, paths, maxDepth);
    const center = groupHeaderRows(layout.center, paths, maxDepth);
    const right = groupHeaderRows(layout.right, paths, maxDepth);
    const lastField = layout.cols[layout.cols.length - 1]?.field;
    for (let depth = 0; depth < maxDepth; depth += 1) {
      rows.push(
        <div key={"g" + depth} className="kgrid-header-row" style={{ height: groupHeaderHeight }}>
          {layout.left.length > 0 && (
            <div className="kgrid-pin kgrid-pin--left">
              {left[depth].map((cell) => groupCell(cell, false, lastField))}
            </div>
          )}
          <div className="kgrid-center" style={{ width: layout.centerW }}>
            {center[depth].map((cell) => groupCell(cell, true, lastField))}
          </div>
          <div className="kgrid-filler" />
          {layout.right.length > 0 && (
            <div className="kgrid-pin kgrid-pin--right">
              {right[depth].map((cell) => groupCell(cell, false, lastField))}
            </div>
          )}
        </div>
      );
    }
  }

  const center: ReactNode[] = [];
  const last = Math.min(c1, layout.center.length - 1);
  for (let i = Math.max(0, c0); i <= last; i += 1) center.push(leafCell(layout.center[i], true));

  rows.push(
    <div key="h" className="kgrid-header-row" style={{ height: headerHeight }} role="row">
      {layout.left.length > 0 && (
        <div className="kgrid-pin kgrid-pin--left">{layout.left.map((col) => leafCell(col, false))}</div>
      )}
      <div className="kgrid-center" style={{ width: layout.centerW }}>
        {center}
      </div>
      <div className="kgrid-filler" />
      {layout.right.length > 0 && (
        <div className="kgrid-pin kgrid-pin--right">{layout.right.map((col) => leafCell(col, false))}</div>
      )}
    </div>
  );

  return <div className="kgrid-header">{rows}</div>;
}

export const Header = memo(HeaderImpl);
