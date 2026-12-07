/**
 * Both sides changed. Which copy wins?
 * -----------------------------------------------------------
 * Shown when a plan has unpublished work here AND changes on the server that
 * this machine has not downloaded. That happens routinely between colleagues,
 * and it happens by construction the moment a plan changes hands: the incoming
 * owner has their own local file and inherits a server copy somebody else has
 * been publishing to.
 *
 * There is no correct automatic answer, and the protocol deliberately does not
 * pretend otherwise — it has no client-asserted force flag precisely so that
 * overwriting is a decision somebody made. So this asks, once, in the only terms
 * that matter: how much of whose work goes.
 *
 * ## The two branches
 *
 * **Take the server's copy** is an ordinary pull, and a pull is a per-row delta:
 * only the rows the server actually sends are replaced, and local rows it does
 * not mention are untouched. That distinction is not pedantic — it is the whole
 * shape of the common case. Somebody who holds some of this plan's departments
 * can only ever have changed rows in those, so their work and the reader's
 * usually cannot touch at all, and the review step counts exactly how many rows
 * (often none) would actually be replaced.
 *
 * **Keep mine** re-reads the server's manifest into the shadow so this client's
 * commit carries the server's own current hashes, and publishes on top. That is
 * the documented two-step overwrite, not a privilege — and two rules survive it
 * either way, because they were never the client's to decide: a server tombstone
 * still beats a live local row (resurrecting a leaver is the one merge that is
 * never harmless), and a delegate's writes still stay inside their departments.
 *
 * ## Why no "merge"
 *
 * There is nothing sensible to offer. These are opaque per-row documents with no
 * field-level provenance; a three-way merge would have to guess, and guessing
 * wrong on a salary is worse than either honest answer.
 */

import {
  Alert,
  AlertTitle,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from "@/components/ui";
import { CloudDownload, CloudUpload } from "lucide-react";

export interface ClaimPlanDialogProps {
  open: boolean;
  busy: boolean;
  planLabel: string;
  /** Unpublished rows on this machine. */
  localChanges: number;
  /** Plan versions this machine has not downloaded. */
  serverChanges: number;
  onTakeServer: () => void;
  onKeepMine: () => void;
  onClose: () => void;
}

export default function ClaimPlanDialog({
  open,
  busy,
  planLabel,
  localChanges,
  serverChanges,
  onTakeServer,
  onKeepMine,
  onClose,
}: ClaimPlanDialogProps) {
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Two versions of this plan</DialogTitle>
      <DialogContent dividers>
        <DialogContentText className="mb-4">
          <strong>{planLabel}</strong> has changed in both places since they were
          last the same. Choose which one to keep — the other is replaced.
        </DialogContentText>

        <div className="flex flex-col gap-4">
          <Choice
            icon={<CloudDownload className="text-primary" />}
            title="Take the server's copy"
            cost={
              localChanges === 1
                ? "Your 1 unpublished change is replaced only if the server has changed that same row."
                : `Any of your ${localChanges} unpublished changes that the server has also changed are replaced. The rest stay, and can still be published.`
            }
            detail={
              "The next screen counts exactly how many that is — often none. A " +
              "colleague who holds some of this plan's departments can only ever " +
              "have changed rows in those, so their work and yours usually cannot touch."
            }
            // Not "Download": this opens the review, and labelling a preview
            // with the name of the destructive act is what makes people hesitate
            // over the safe one.
            action="See what would change"
            busy={busy}
            onClick={onTakeServer}
          />

          <Choice
            icon={<CloudUpload className="text-warning" />}
            title="Keep mine and publish over it"
            cost={
              serverChanges === 1
                ? "The 1 change on the server is replaced."
                : `The ${serverChanges} changes on the server are replaced.`
            }
            detail="Whoever made those changes will get your version the next time they download. If they have not published yet, their work is still on their own machine."
            action="Publish over"
            colour="warning"
            busy={busy}
            onClick={onKeepMine}
          />
        </div>

        <Alert severity="info" className="mt-4">
          <AlertTitle>Two things neither choice changes</AlertTitle>
          A position somebody has deleted stays deleted — publishing over will not
          bring a leaver back. And if departments are delegated to you, your
          changes still only apply to those.
        </Alert>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Decide later
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function Choice({
  icon,
  title,
  cost,
  detail,
  action,
  colour,
  busy,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  cost: string;
  detail: string;
  action: string;
  colour?: "warning";
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <div className="p-4 border border-line rounded-lg">
      <div className="flex gap-3 items-start">
        <div className="pt-0.5">{icon}</div>
        <div className="min-w-0 grow">
          <h6 className="text-subtitle2 font-bold">
            {title}
          </h6>
          <p className="text-body2 mt-1">
            {cost}
          </p>
          <p className="text-body2 text-muted mt-1">
            {detail}
          </p>
          <Button
            size="small"
            variant="outlined"
            color={colour ?? "primary"}
            className="mt-3"
            disabled={busy}
            onClick={onClick}
          >
            {action}
          </Button>
        </div>
      </div>
    </div>
  );
}
