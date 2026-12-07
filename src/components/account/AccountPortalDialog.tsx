import React from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@/components/ui';
import AccountPortalActions from './AccountPortalActions';

interface Props {
  open: boolean;
  onClose: () => void;
  title?: string;
  /** Replaces the default explanation when a specific situation prompted this. */
  message?: string;
  /** Primary button label passed through to the actions. */
  actionLabel?: string;
}

const DEFAULT_MESSAGE =
  'Your account details, access requests and permissions are managed on the ' +
  'Atlas portal. This opens in your default web browser — sign in there with ' +
  'the same company account you use here.';

/**
 * Explains why the browser is about to open, then offers the portal actions.
 * Used where a click should not yank the user out of the app unannounced —
 * the account menu, and the "you don't have access to this" case.
 */
const AccountPortalDialog: React.FC<Props> = ({
  open,
  onClose,
  title = 'Account & access',
  message = DEFAULT_MESSAGE,
  actionLabel,
}) => (
  <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
    <DialogTitle className="font-bold">{title}</DialogTitle>
    <DialogContent>
      <div className="flex flex-col gap-4">
        <p className="text-body2 text-muted">{message}</p>
        <AccountPortalActions label={actionLabel} />
      </div>
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose}>Close</Button>
    </DialogActions>
  </Dialog>
);

export default AccountPortalDialog;
