/**
 * Selection and focus are drawn as a handful of rectangles laid over the body,
 * not as classes on cells. Dragging a range across four hundred cells therefore
 * repaints these few elements and never touches a row.
 */

import { memo, useSyncExternalStore } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { GridRowId } from "./types";
import type { ColLayout, KCol, Section } from "./model";
import type { GridCtx } from "./internal";
import type { CellRange } from "./store";

export interface Geometry {
  indexOf: (id: GridRowId) => number;
  rowTop: (index: number) => number;
  rowHeight: (index: number) => number;
}

export interface RangeBounds {
  r0: number;
  r1: number;
  c0: number;
  c1: number;
}

export function rangeBounds(range: CellRange, layout: ColLayout, geo: Geometry): RangeBounds | null {
  const ra = geo.indexOf(range.anchor.id);
  const rb = geo.indexOf(range.end.id);
  const ca = layout.byField.get(range.anchor.field)?.index;
  const cb = layout.byField.get(range.end.field)?.index;
  if (ra < 0 || rb < 0 || ca === undefined || cb === undefined) return null;
  return {
    r0: Math.min(ra, rb),
    r1: Math.max(ra, rb),
    c0: Math.min(ca, cb),
    c1: Math.max(ca, cb),
  };
}

function sectionCols(layout: ColLayout, section: Section): KCol[] {
  return section === "left" ? layout.left : section === "center" ? layout.center : layout.right;
}

function SelectionOverlayImpl({
  ctx,
  layout,
  geo,
}: {
  ctx: GridCtx;
  layout: ColLayout;
  geo: Geometry;
}) {
  useSyncExternalStore(ctx.subscribeSelection, () => ctx.store.selectionRev);
  const { store } = ctx;

  const parts: Record<Section, ReactNode[]> = { left: [], center: [], right: [] };

  const place = (
    key: string,
    className: string,
    bounds: RangeBounds,
    outline: boolean
  ) => {
    const top = geo.rowTop(bounds.r0);
    const height = geo.rowTop(bounds.r1) + geo.rowHeight(bounds.r1) - top - 1;
    for (const section of ["left", "center", "right"] as Section[]) {
      const cols = sectionCols(layout, section);
      if (cols.length === 0) continue;
      const first = cols[0].index;
      const lastIndex = cols[cols.length - 1].index;
      const from = Math.max(bounds.c0, first);
      const to = Math.min(bounds.c1, lastIndex);
      if (from > to) continue;
      const a = cols[from - first];
      const b = cols[to - first];
      const style: CSSProperties = {
        top,
        height,
        left: a.start,
        width: b.start + b.width - a.start,
      };
      if (outline) {
        style.borderTopWidth = 1;
        style.borderBottomWidth = 1;
        style.borderLeftWidth = from === bounds.c0 ? 1 : 0;
        style.borderRightWidth = to === bounds.c1 ? 1 : 0;
      }
      parts[section].push(<div key={key + section} className={className} style={style} />);
    }
  };

  store.ranges.forEach((range, i) => {
    const bounds = rangeBounds(range, layout, geo);
    if (!bounds) return;
    // A lone cell is just "the focused cell" — no fill, as before.
    const single = bounds.r0 === bounds.r1 && bounds.c0 === bounds.c1 && store.ranges.length === 1;
    if (!single) place("r" + i, "kgrid-range", bounds, true);
  });

  const focus = store.focus;
  if (focus) {
    const r = geo.indexOf(focus.id);
    const c = layout.byField.get(focus.field)?.index;
    if (r >= 0 && c !== undefined) place("f", "kgrid-focus", { r0: r, r1: r, c0: c, c1: c }, false);
  }

  return (
    <div className="kgrid-overlay">
      {layout.left.length > 0 && (
        <div className="kgrid-overlay-part kgrid-overlay-part--pin" style={{ left: 0, width: layout.leftW }}>
          {parts.left}
        </div>
      )}
      <div className="kgrid-overlay-part" style={{ width: layout.centerW }}>
        {parts.center}
      </div>
      <div className="kgrid-filler" />
      {layout.right.length > 0 && (
        <div className="kgrid-overlay-part kgrid-overlay-part--pin" style={{ right: 0, width: layout.rightW }}>
          {parts.right}
        </div>
      )}
    </div>
  );
}

export const SelectionOverlay = memo(SelectionOverlayImpl);
