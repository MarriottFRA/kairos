/**
 * KGrid's interaction store.
 *
 * Focus, the selected cell ranges, the active edit and row checkboxes live
 * here — outside React state — so the things that change many times a second
 * (a range drag, arrow-key travel) repaint only their own subscribers: the
 * selection overlay, the one row being edited, the rows whose checkbox moved.
 * The grid body never re-renders for any of them.
 */

import type { GridRowId } from "./types";

export interface CellPos {
  id: GridRowId;
  field: string;
}

/** A rectangle by its two corners; `anchor` stays put, `end` moves. */
export interface CellRange {
  anchor: CellPos;
  end: CellPos;
}

export interface EditState {
  id: GridRowId;
  field: string;
  value: any;
  /** Replaced on every value change so the editing row re-renders. */
  rev: number;
  /** The key that opened the editor, for editors that seed from it. */
  initialValue?: any;
  /** That key again, kept even where it was not used as the value. */
  openedWith?: any;
}

export type Slice = "selection" | "edit" | "rows" | "focus";

type Listener = () => void;

export class GridStore {
  focus: CellPos | null = null;
  ranges: CellRange[] = [];
  edit: EditState | null = null;

  /** Row checkbox selection: explicit ids, or "all except" after select-all. */
  rowSelectionType: "include" | "exclude" = "include";
  rowSelectionIds = new Set<GridRowId>();
  /** Bumps on every row-selection change; rows snapshot against it. */
  rowSelectionRev = 0;

  /** Bumps on every selection/focus change; the overlay snapshots against it. */
  selectionRev = 0;

  private listeners: Record<Slice, Set<Listener>> = {
    selection: new Set(),
    edit: new Set(),
    rows: new Set(),
    focus: new Set(),
  };

  subscribe = (slice: Slice, listener: Listener): (() => void) => {
    this.listeners[slice].add(listener);
    return () => {
      this.listeners[slice].delete(listener);
    };
  };

  private emit(slice: Slice) {
    for (const listener of this.listeners[slice]) listener();
  }

  // ── focus & cell ranges ──

  setFocus(pos: CellPos | null) {
    const same =
      (pos === null && this.focus === null) ||
      (pos !== null && this.focus !== null && pos.id === this.focus.id && pos.field === this.focus.field);
    if (same) return;
    this.focus = pos;
    this.selectionRev += 1;
    this.emit("selection");
    this.emit("focus");
  }

  setRanges(ranges: CellRange[]) {
    if (ranges.length === 0 && this.ranges.length === 0) return;
    this.ranges = ranges;
    this.selectionRev += 1;
    this.emit("selection");
  }

  /** Move the free corner of the last range. Skips the emit when nothing moved. */
  extendTo(end: CellPos) {
    const last = this.ranges[this.ranges.length - 1];
    if (!last) return;
    if (last.end.id === end.id && last.end.field === end.field) return;
    this.ranges = [...this.ranges.slice(0, -1), { anchor: last.anchor, end }];
    this.selectionRev += 1;
    this.emit("selection");
  }

  // ── editing ──

  startEdit(edit: Omit<EditState, "rev">) {
    this.edit = { ...edit, rev: 0 };
    this.emit("edit");
  }

  setEditValue(value: any) {
    if (!this.edit) return;
    this.edit = { ...this.edit, value, rev: this.edit.rev + 1 };
    this.emit("edit");
  }

  clearEdit() {
    if (!this.edit) return;
    this.edit = null;
    this.emit("edit");
  }

  // ── row checkboxes ──

  isRowSelected(id: GridRowId): boolean {
    const listed = this.rowSelectionIds.has(id);
    return this.rowSelectionType === "include" ? listed : !listed;
  }

  setRowSelection(type: "include" | "exclude", ids: Set<GridRowId>) {
    this.rowSelectionType = type;
    this.rowSelectionIds = ids;
    this.rowSelectionRev += 1;
    this.emit("rows");
  }

  toggleRow(id: GridRowId) {
    const ids = new Set(this.rowSelectionIds);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    this.setRowSelection(this.rowSelectionType, ids);
  }
}
