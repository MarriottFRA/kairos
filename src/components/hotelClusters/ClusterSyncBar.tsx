/**
 * ClusterSyncBar — the Clusters page's status line about the server copy.
 * -----------------------------------------------------------
 * Status only, no network. Cluster definitions travel with the plan sync cycle
 * on the Sync page (download a plan → definitions come down first; publish a
 * plan → this computer's cluster changes go up, administrators only), the same
 * as everything else this app syncs. Working offline is the normal state.
 */

import Alert from "@mui/material/Alert";
import Typography from "@mui/material/Typography";
import Stack from "@mui/material/Stack";
import type { ClusterSyncInfo } from "../../shared/hotelClusters/ipc";

interface Props {
  info: ClusterSyncInfo | null;
  /** Administrators can publish; everyone else is told who can. */
  isAdmin: boolean;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export default function ClusterSyncBar({ info, isAdmin }: Props) {
  if (!info) return null;
  const pending = info.localOnly + info.modified + info.deletedPending;

  const parts: string[] = [];
  if (info.localOnly) parts.push(`${plural(info.localOnly, "cluster")} only on this computer`);
  if (info.modified) parts.push(`${plural(info.modified, "cluster")} changed here`);
  if (info.deletedPending) parts.push(`${plural(info.deletedPending, "cluster")} deleted here`);

  const status =
    info.serverVersion === 0 && !info.lastPulledAt
      ? "Cluster definitions have not been downloaded from the server yet — they come down with your next plan download on the Sync page."
      : `Server copy v${info.serverVersion}` +
        (info.lastPulledAt
          ? `, downloaded ${new Date(info.lastPulledAt).toLocaleString()}`
          : "") +
        ". Clusters sync when you download or publish a plan on the Sync page.";

  return (
    <Stack spacing={1}>
      <Typography variant="body2" color="text.secondary">
        {status}
        {parts.length > 0 && ` ${parts.join(" · ")}.`}
      </Typography>
      {pending > 0 && (
        <Alert severity="info" variant="outlined">
          {isAdmin
            ? "These changes are sent to the server the next time you publish a plan on the Sync page."
            : "Other computers will not have these until an administrator publishes them — the server only accepts cluster definitions from administrators. Your positions still carry each hotel's ratio when you publish a plan."}
        </Alert>
      )}
    </Stack>
  );
}
