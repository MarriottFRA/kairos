# Frontend Stack

The agreed UI stack for **all projects** from December 2026 onward. If a library isn't listed here, ask before adding it.

## The stack

| Need | Use | Licence | Notes |
|---|---|---|---|
| Components (buttons, dialogs, menus, selects, popovers…) | **Base UI** (`@base-ui/react`) | MIT | Unstyled building blocks. Don't import it in features directly; go through our components (below). |
| Our components | **shadcn**-generated, kept in our UI folder | MIT | Generated once with the shadcn CLI on the Base UI base, then **owned by us**. Not a dependency. |
| Styling | **Tailwind v4** | MIT | No CSS-in-JS (no Emotion or styled-components). |
| Data grids | **`KGrid`**, built on **TanStack Table v9** + **TanStack Virtual** | MIT | The only grid. Features never import TanStack directly. |
| Excel export | **exceljs** | MIT | Used by `KGrid` export and reports. |
| Icons | **lucide-react** | ISC | One icon set only. |

## Rules

1. **Grids go through `KGrid`.** A screen passes column definitions and rows; `KGrid` owns virtualisation, cell selection, clipboard, editing, pinning, grouping/totals and export. This keeps us free to swap anything underneath later.
2. **Grid cells are plain styled elements.** Don't put library components in every cell. Components are for the grid's surroundings (menus, filters, header popovers) and the single active-cell editor.
3. **Keep fast-changing UI state out of React rendering.** Selection, hover and drag state live in a store or ref, so dragging a selection repaints only the highlight, not thousands of cells.
4. **Our components are shared, not copied.** Components live in one UI folder (later one shared package across projects). Fix a component there, not in a feature. Pull upstream shadcn changes deliberately, not by re-running the CLI over our edits.
5. **One of each.** One component base, one icon set, one grid. No second table library "just for this screen".

## Not for new work

- **MUI**: `@mui/material`, `@mui/icons-material`, `@mui/x-*` (including DataGridPremium), and Emotion. Removed from Kairos; no new usage anywhere.
- **AG Grid Enterprise, Handsontable**: paid tiers on features we depend on.
- **Glide Data Grid**: effectively unmaintained (3 commits Dec 2025–Dec 2026).
- **mantine-react-table and other wrapper tables**: wrapper tables tend to stall when the library under them changes major version.

## Adding a library

Before adding a new library, it must pass all of these checks:

- **MIT, Apache-2.0 or ISC**, with **no paid tier** covering features we would rely on.
- **Actively maintained**: regular commits and releases in the last 12 months.
- **Growing usage**: npm downloads growing at least as fast as React's (see below).
- **Can't reasonably be built on what's already here.**

Record it in the table above in the same change.

## Yearly health check

Every library here is reviewed once a year with `scripts/stack-health.sh`. It prints the last month's downloads, year-on-year growth and **growth relative to React**.

- **Relative growth ≥ 1.0**: keeping pace or gaining. Fine.
- **Relative growth < 0.7 for two years running**, or **near-zero commits**: start planning a replacement.

Raw download growth is inflated by build servers and AI tooling (React itself grew 5.2× from Nov 2025 to Nov 2026), so only the relative number is meaningful.

### Baseline (November 2026)

| Library | Downloads / month | Growth vs React | Commits (12 mo) |
|---|---|---|---|
| Base UI | 132M | ~114 (renamed package) | 1,856 |
| shadcn | 77M | 7.6 | 1,562 |
| TanStack Table | 154M | 1.30 | 472 |
| TanStack Virtual | 187M | 1.45 | 191 |
| exceljs | 119M | 1.85 | n/a |
| lucide-react | 577M | 1.77 | n/a |
| *MUI Material (outgoing)* | *60M* | *0.46* | *1,547* |

## Kairos

Kairos was moved to this stack in one change in December 2026; MUI and Emotion are no longer installed.

- **Components:** `src/components/ui/` (import from `@/components/ui`). Prop names follow the MUI ones the screens already used (`variant`, `color`, `size`, `open`/`onClose`…); `className` replaces `sx`.
- **Grid:** `src/components/kgrid/` (import from `@/components/kgrid`). Column definitions and the grid API keep the DataGrid names (`GridColDef`, `valueGetter`, `processRowUpdate`, `apiRef.current.updateRows`…). Per-grid styling is a co-located CSS file targeting `.kgrid-*` classes.
- **Tokens:** `src/styles/globals.css` holds the palette, type scale and shadows as CSS variables mapped into Tailwind (`text-muted`, `bg-paper`, `border-line`, `text-body2`, `shadow-e2`…). Dark mode is a `.dark` class on `<html>`.
- **Enforced by ESLint:** `@mui/*` and `@emotion/*` are banned everywhere; `@base-ui/*` and `@tanstack/*` are banned outside `ui/` and `kgrid/`.
