/**
 * The gate in front of "include unpushed plan data".
 *
 * The BST is the record: every figure a report shows should be one the BST
 * holds, because that is what the area team, the owner and the auditors
 * read. Reading the plan straight from Kairos is allowed — a hotel mid-way
 * through a budget wants to see where it is landing — but it is a choice
 * made every time, said out loud, and stamped on anything exported.
 */

import { TriangleAlert } from "lucide-react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, iconSize } from "@/components/ui";

export interface UnpushedPlanDialogProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function UnpushedPlanDialog({ open, onCancel, onConfirm }: UnpushedPlanDialogProps) {
  return (
    <Dialog open={open} onClose={onCancel} maxWidth="sm" fullWidth>
      <DialogTitle>
        <div className="flex items-center gap-2">
          <TriangleAlert size={iconSize.medium} className="shrink-0 text-warning" />
          <span>Report on unpushed plan data?</span>
        </div>
      </DialogTitle>
      <DialogContent>
        <div className="text-body1 text-muted">
          <p className="mb-3 text-body2">
            The BST is the budget of record. Reports read it by default so that every number you share is
            one the BST already holds.
          </p>
          <p className="mb-3 text-body2">
            This mode lays your Kairos results over the BST figures instead — replacing the payroll,
            hours and headcount lines with what the plan would push. It never adds the two together.
          </p>
          <p className="text-body2 font-semibold">
            Every screen and export in this mode is marked UNPUSHED PLAN DATA. Push to the BST and pull
            it back to report on the record.
          </p>
        </div>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>Keep reading the BST</Button>
        <Button onClick={onConfirm} variant="contained" color="warning" disableElevation>
          Include unpushed plan data
        </Button>
      </DialogActions>
    </Dialog>
  );
}
