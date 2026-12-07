/**
 * What is different between this computer's hotel setup and the hotel's.
 * ---------------------------------------------------------------------------
 * The card can only ever say "Columns: 2". This says WHICH two, and what about
 * them — the question anybody looking at a divergence is actually asking, and
 * the one no screen in the app could answer before.
 *
 * ## Why one screen for both directions
 *
 * The setup diverges in two directions at once and they are not independent
 * problems: a colleague renamed a column while you added one, and what you want
 * is neither "download" nor "publish" on its own. Splitting them across a card
 * and a confirmation dialog made that state unreadable — the counts sat side by
 * side with no way to see what either was about, and the only button in front of
 * the download was a generic review dialog that showed the same counts again.
 *
 * ## Why the columns never swap
 *
 * "This computer" is always the left column and "the hotel" always the right,
 * whichever direction the row belongs to. `mergeStructureDoc` is run both ways
 * round, so its `base`/`incoming` mean the opposite thing in the two lists —
 * that is unpicked here, once, rather than left for the reader. A diff whose
 * columns change places halfway down the list is worse than no diff.
 */

import { Fragment, useMemo, useState } from "react";
import {
  Alert,
  AlertTitle,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  ToggleButton,
  ToggleButtonGroup,
} from "@/components/ui";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { StructureChange } from "../../shared/kairosSync/structureDoc";
import { STRUCTURE_LABELS, fieldLabel } from "./HotelSetupCard";

/** Above this a section becomes a wall; the rest is one click away. */
const ROWS_PER_SECTION = 25;

/**
 * Which side of the divergence a row came from.
 *
 * `download` is the hotel's copy differing from this one; `local` is this one
 * differing from the hotel's. The same row can appear on both.
 */
type Side = "download" | "local";

type Filter = "both" | "download" | "local";

interface CompareRow {
  change: StructureChange;
  side: Side;
}

export interface HotelSetupCompareDialogProps {
  open: boolean;
  /** What downloading would change here. */
  incoming: StructureChange[];
  /** What publishing would change for everybody else. */
  outgoing: StructureChange[];
  busy: boolean;
  /** Owns a plan at this hotel, so `PUT /ou/{ou}/structure` will not 403. */
  canPublish: boolean;
  onDownload: () => void;
  onPublish: () => void;
  /** Download, then publish the result. Offered only when both sides differ. */
  onSyncBoth: () => void;
  onClose: () => void;
}

/**
 * What a change means, in the direction it was found.
 *
 * `added` and `removed` say opposite things on the two sides and the card used
 * to word them identically — "Adds Columns — Overtime" is true of a colleague's
 * new column and of your own unpublished one, and they need entirely different
 * responses.
 */
function kindLabel(change: StructureChange, side: Side): string {
  if (side === "download") {
    return change.kind === "added"
      ? "New at this hotel"
      : change.kind === "removed"
        ? "Deleted at this hotel"
        : "Changed at this hotel";
  }
  return change.kind === "added"
    ? "Only on this computer"
    : change.kind === "removed"
      ? "You deleted this"
      : "Changed on this computer";
}

/** The one-line explanation for a row that has no field-by-field comparison. */
function wholeRowNote(change: StructureChange, side: Side): string | null {
  if (change.kind === "updated") return null;
  if (side === "download") {
    return change.kind === "added"
      ? "Not on this computer yet. Downloading adds it."
      : "Removed at this hotel. Downloading removes it here too.";
  }
  return change.kind === "added"
    ? "Not on the server yet. Publishing adds it for everybody."
    : "Deleted here but still on the server. Publishing removes it for everybody.";
}

export default function HotelSetupCompareDialog({
  open,
  incoming,
  outgoing,
  busy,
  canPublish,
  onDownload,
  onPublish,
  onSyncBoth,
  onClose,
}: HotelSetupCompareDialogProps) {
  const [filter, setFilter] = useState<Filter>("both");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const rows = useMemo<CompareRow[]>(
    () => [
      ...incoming.map((change) => ({ change, side: "download" as const })),
      ...outgoing.map((change) => ({ change, side: "local" as const })),
    ],
    [incoming, outgoing]
  );

  const visible = useMemo(
    () =>
      filter === "both"
        ? rows
        : rows.filter((row) => (filter === "download" ? row.side === "download" : row.side === "local")),
    [rows, filter]
  );

  /** Grouped by section, in the document's own section order. */
  const sections = useMemo(() => {
    const grouped = new Map<string, CompareRow[]>();
    for (const row of visible) {
      const bucket = grouped.get(row.change.section);
      if (bucket) bucket.push(row);
      else grouped.set(row.change.section, [row]);
    }
    return [...grouped.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [visible]);

  const bothWays = incoming.length > 0 && outgoing.length > 0;

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>What&apos;s different</DialogTitle>
      <DialogContent dividers>
        <div className="flex gap-4 items-center flex-wrap mb-4">
          <ToggleButtonGroup
            size="small"
            exclusive
            value={filter}
            onChange={(_event, next: Filter | null) => next && setFilter(next)}
          >
            <ToggleButton value="both">Both</ToggleButton>
            <ToggleButton value="download">To download ({incoming.length})</ToggleButton>
            <ToggleButton value="local">Only here ({outgoing.length})</ToggleButton>
          </ToggleButtonGroup>
        </div>

        {bothWays && filter === "both" && (
          // The state the card could describe but never resolve: a colleague
          // changed the hotel's copy while this machine changed its own, and
          // neither button on its own gets to a setup that has both.
          <Alert severity="info" className="mb-4">
            <AlertTitle>Both copies have changed</AlertTitle>
            This hotel&apos;s setup and this computer&apos;s have each moved on
            since they last agreed.{" "}
            {canPublish
              ? "Bring both together downloads the hotel's changes and then publishes the result, so nothing on either side is lost."
              : "Downloading brings the hotel's changes here and keeps your own — nothing of yours is discarded."}
          </Alert>
        )}

        {visible.length === 0 ? (
          <p className="text-body1 text-muted">
            Your setup matches the hotel&apos;s copy.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {sections.map(([section, sectionRows], index) => {
              const showAll = expanded.has(section);
              const shown = showAll
                ? sectionRows
                : sectionRows.slice(0, ROWS_PER_SECTION);
              const hidden = sectionRows.length - shown.length;

              return (
                <Fragment key={section}>
                  {index > 0 && <Divider flexItem />}
                  <div>
                    <h6 className="text-subtitle2 mb-2">
                      {STRUCTURE_LABELS[section] ?? section}{" "}
                      <span className="text-caption text-muted">
                        ({sectionRows.length})
                      </span>
                    </h6>

                    <div className="flex flex-col gap-3">
                      {shown.map((row) => (
                        <ChangeRow
                          key={`${row.side}:${row.change.section}:${row.change.key}`}
                          row={row}
                        />
                      ))}
                    </div>

                    {hidden > 0 && (
                      <Button
                        size="small"
                        className="mt-2"
                        onClick={() =>
                          setExpanded((current) => new Set(current).add(section))
                        }
                      >
                        Show {hidden} more
                      </Button>
                    )}
                  </div>
                </Fragment>
              );
            })}
          </div>
        )}

        {visible.length > 0 && (
          <span className="text-caption text-muted block mt-4">
            Everything not listed here is the same on both.
          </span>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Close
        </Button>
        {incoming.length > 0 && (
          <Button
            variant={bothWays && canPublish ? "outlined" : "contained"}
            onClick={onDownload}
            disabled={busy}
            startIcon={busy ? <CircularProgress size={16} /> : undefined}
          >
            Download
          </Button>
        )}
        {canPublish && (
          <Button
            variant={bothWays ? "outlined" : "contained"}
            color="warning"
            onClick={onPublish}
            disabled={busy}
          >
            Publish mine
          </Button>
        )}
        {/* Offered only when it does something neither neighbour does. With
            one-sided drift it IS Download, or it IS Publish, and a third button
            that duplicates one of them is worse than no button. */}
        {canPublish && bothWays && (
          <Button variant="contained" color="warning" onClick={onSyncBoth} disabled={busy}>
            Bring both together
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

/** One divergent row: what it is, which way it goes, and field by field why. */
function ChangeRow({ row }: { row: CompareRow }) {
  const { change, side } = row;
  const note = wholeRowNote(change, side);

  return (
    <div>
      <div className="flex gap-2 items-center flex-wrap">
        <p className="text-body2 font-semibold">
          {change.label}
        </p>
        <Chip
          size="small"
          variant="outlined"
          color={side === "download" ? "info" : "warning"}
          icon={side === "download" ? <ArrowLeft /> : <ArrowRight />}
          label={kindLabel(change, side)}
        />
      </div>

      {note ? (
        <span className="text-caption text-muted">
          {note}
        </span>
      ) : (
        <div
          // The label column is fixed so the two value columns line up down
          // the whole list, which is what makes it scannable.
          className="mt-1 grid grid-cols-[minmax(120px,0.8fr)_1fr_1fr] items-baseline gap-x-3 gap-y-0.5"
        >
          <span className="text-caption text-muted" />
          <span className="text-caption text-muted">
            This computer
          </span>
          <span className="text-caption text-muted">
            The hotel
          </span>

          {(change.fields ?? []).map((diff) => {
            // `base` is whichever document the merge started from, so it is the
            // local copy in the download list and the hotel's in the other. The
            // columns stay put; only the source swaps.
            const mine = side === "download" ? diff.base : diff.incoming;
            const theirs = side === "download" ? diff.incoming : diff.base;
            return (
              <div key={diff.field} className="contents">
                <span className="text-caption text-muted">
                  {fieldLabel(diff.field)}
                </span>
                <p className="text-body2 break-words">
                  {mine}
                </p>
                <p className="text-body2 break-words font-medium">
                  {theirs}
                </p>
              </div>
            );
          })}

          {change.moreFields ? (
            <span className="col-span-full text-caption text-muted">
              …and {change.moreFields} more{" "}
              {change.moreFields === 1 ? "field" : "fields"}.
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
