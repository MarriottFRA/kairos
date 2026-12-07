/**
 * Mouse-driven Copy / Paste for the cellSelection grids.
 * -----------------------------------------------------
 * KGrid owns the clipboard pipeline and exposes both halves on its API, so the
 * mouse route calls the very functions the keyboard does — there is no second
 * implementation to drift:
 *
 *  - Copy is `copySelection()`: the same range serializer Ctrl+C runs, writing
 *    the formatted cells (so masked PII copies as dots) as Excel-shaped TSV.
 *
 *  - Paste is `pasteFromClipboard()`: it reads the clipboard — allowed, because
 *    Electron grants clipboard-read and a menu click is a user gesture — and
 *    hands the text to the same paste the native Ctrl+V event feeds. A range
 *    selection fills the range, a block of rows spreads down and right, and
 *    every write still passes isCellEditable + processRowUpdate, which is what
 *    keeps masked PII and locked departments read-only.
 */

import type { GridApiRef, GridRowId } from "@/components/kgrid";

/** Copy the current selection — the cell range, or the focused cell — exactly
 *  as Ctrl+C would. */
export function copyGridSelectionToClipboard(apiRef: GridApiRef): void {
  void apiRef.current?.copySelection();
}

/**
 * Paste the clipboard at `cell`, exactly as Ctrl+V would with that cell
 * focused: a range selection that contains the cell fills the range, a block of
 * rows spreads down and right, and every write still passes isCellEditable +
 * processRowUpdate.
 */
export async function pasteClipboardIntoGrid(
  apiRef: GridApiRef,
  cell: { id: GridRowId; field: string }
): Promise<void> {
  const api = apiRef.current;
  if (!api) return;
  // The paste lands on the selection, so make sure the selection is where the
  // caller pointed. A cell already inside the selected range leaves it alone.
  if (!api.isCellSelected(cell.id, cell.field)) {
    api.selectCellRange(cell, cell);
    api.setCellFocus(cell.id, cell.field);
  }
  // Reads the clipboard itself; an unreadable clipboard (no permission,
  // non-text content) ends as the keyboard's would: doing nothing.
  await api.pasteFromClipboard();
}
