/**
 * The "What's new" note itself.
 * -----------------------------------------------------------
 * Content comes from shared/updates/releases.ts; this file is only how it
 * reads. Every colour is a theme token (`text-muted`, `border-line`,
 * `bg-hover`, `text-primary`) rather than a literal, so the note follows
 * the app's light/dark setting like every other surface — a hardcoded panel
 * would be the one white rectangle in a dark app.
 *
 * No build number anywhere on purpose: notes are numbered, not versioned (see
 * releases.ts), and the app's own version rolls on a different cadence. The
 * date is what a reader wants — "is this the thing I was told about last week".
 *
 * The newest note is shown open and every older one is kept below it, collapsed
 * behind its date. Notes are the only place a feature is ever announced, so a
 * note that scrolled off the end would take its features with it — and "already
 * there, nobody knew" is the problem this whole feature exists to fix.
 */

import { ChevronDown, Sparkles, X } from "lucide-react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  cn,
  iconSize,
} from "@/components/ui";
import {
  LATEST_UPDATE,
  UPDATE_NOTES,
  UpdateItem,
  UpdateNote,
} from "../../shared/updates/releases";

export interface WhatsNewDialogProps {
  open: boolean;
  onClose: () => void;
}

/** "2026-09-02" -> "2 September 2026". Falls back to the raw string. */
function formatNoteDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** Section heading — quiet, uppercase, with a rule running to the edge. */
function SectionHeading({ children, first }: { children: string; first?: boolean }) {
  return (
    <div className={cn("mb-3 flex items-center gap-3", first ? "mt-1" : "mt-6")}>
      <span className="text-overline uppercase leading-none tracking-[.08em] text-muted">
        {children}
      </span>
      <Divider className="grow" />
    </div>
  );
}

/** A headline change: name, the "New" tag, where it lives, what it does. */
function NewItemCard({ item }: { item: UpdateItem }) {
  return (
    <div className="rounded-md border border-solid border-line bg-hover p-3.5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h6 className="m-0 text-subtitle2 font-semibold">{item.title}</h6>
        <Chip
          label="New"
          size="small"
          color="primary"
          className="h-[18px] text-[0.625rem] font-bold tracking-[.04em] [&>span]:px-1.5"
        />
        {!!item.where && (
          <span className="text-caption text-disabled">{item.where}</span>
        )}
      </div>
      <p className="m-0 mt-1.5 text-body2 text-muted">{item.body}</p>
    </div>
  );
}

/**
 * One note's three sections. Every one of them is optional and any of them can
 * lead: a note may be a single improvement with no headline feature behind it,
 * and an empty section would otherwise draw its heading over nothing. `first`
 * only trims the top margin, so it belongs to whichever section actually shows
 * up first rather than permanently to New.
 */
function NoteSections({ note }: { note: UpdateNote }) {
  const noNew = note.new.length === 0;
  return (
    <>
      {!noNew && (
        <>
          <SectionHeading first>New</SectionHeading>
          <div className="flex flex-col gap-2.5">
            {note.new.map((item) => (
              <NewItemCard key={item.title} item={item} />
            ))}
          </div>
        </>
      )}

      {note.improved.length > 0 && (
        <>
          <SectionHeading first={noNew}>Improved</SectionHeading>
          <div className="flex flex-col gap-3">
            {note.improved.map((item) => (
              <div key={item.title}>
                <h6 className="m-0 text-subtitle2 font-semibold">{item.title}</h6>
                <p className="m-0 text-body2 text-muted">{item.body}</p>
              </div>
            ))}
          </div>
        </>
      )}

      {note.fixes.length > 0 && (
        <>
          <SectionHeading first={noNew && note.improved.length === 0}>
            Fixes &amp; optimisations
          </SectionHeading>
          <ul className="m-0 list-disc pl-5">
            {note.fixes.map((fix) => (
              <li key={fix} className="mb-1 text-body2 text-muted">
                {fix}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export default function WhatsNewDialog({ open, onClose }: WhatsNewDialogProps) {
  const note = LATEST_UPDATE;
  // Everything ever announced, still reachable. A note is only "latest" for as
  // long as the next one takes to arrive, and a one-line improvement pushing ten
  // features out of the app for good is not what the bell is for. Open, not
  // folded behind a date: people do not click a folded heading, and a release
  // nobody has read yet should not be buried by the next small one. Each can
  // still be collapsed by hand.
  const earlier = UPDATE_NOTES.slice(1);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      paperClassName="rounded-lg"
      aria-labelledby="whats-new-title"
    >
      <DialogTitle
        id="whats-new-title"
        className="flex items-start gap-3 pb-3"
      >
        <Sparkles size={iconSize.small} className="mt-1 shrink-0 text-primary" />
        <div className="min-w-0 grow">
          <div className="text-h6 font-semibold leading-[1.3]">
            What&rsquo;s new
          </div>
          <span className="text-caption font-normal text-disabled">
            {formatNoteDate(note.date)}
          </span>
        </div>
        <IconButton
          onClick={onClose}
          size="small"
          aria-label="Close"
          className="-mr-1 -mt-1 text-muted"
        >
          <X size={iconSize.small} />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <NoteSections note={note} />

        {earlier.length > 0 && (
          <>
            <SectionHeading>Earlier updates</SectionHeading>
            {earlier.map((old) => (
              <Accordion
                key={old.id}
                defaultExpanded
                disableGutters
                elevation={0}
                square
                className="border-0 border-t border-solid border-line bg-transparent before:hidden"
              >
                <AccordionSummary
                  expandIcon={<ChevronDown size={iconSize.small} />}
                  className="min-h-0 px-0"
                  contentClassName="my-2"
                >
                  <p className="m-0 text-body2 text-muted">
                    {formatNoteDate(old.date)}
                  </p>
                </AccordionSummary>
                <AccordionDetails className="px-0 pb-4 pt-0">
                  <NoteSections note={old} />
                </AccordionDetails>
              </Accordion>
            ))}
          </>
        )}
      </DialogContent>

      <DialogActions className="px-6 py-3">
        <Button onClick={onClose} variant="contained" disableElevation size="small">
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
