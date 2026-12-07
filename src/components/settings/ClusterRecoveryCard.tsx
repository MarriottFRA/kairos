/**
 * ClusterRecoveryCard — rebuild hotel-cluster definitions from synced positions.
 * -----------------------------------------------------------
 * The repair for a computer whose positions point at clusters it has no
 * definition for (a new laptop, a reinstall, a plan downloaded from a colleague
 * before cluster definitions synced). Those positions carry the ratio and name
 * stamped by the machine that published them; this groups them back into
 * definitions under the ORIGINAL ids, so every assignment reattaches.
 *
 * A dry run first, always: the user sees each cluster's name, hotels and
 * weights — and what could not be known — before anything is written.
 * Self-contained: this card plus main/hotelClusters/recover.ts.
 */

import { useEffect, useState } from "react";
import { Network, RefreshCw } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  cn,
} from "@/components/ui";

import type { ClusterRecoveryScan } from "../../shared/hotelClusters/ipc";
import {
  recoverClusters,
  scanRecoverableClusters,
} from "../../services/hotelClustersService";

const CARD_CLASS = "rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]";

export default function ClusterRecoveryCard() {
  const [scan, setScan] = useState<ClusterRecoveryScan | null>(null);
  const [scanning, setScanning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{
    severity: "info" | "success" | "warning" | "error";
    text: string;
  } | null>(null);

  const loadScan = async () => {
    setScanning(true);
    try {
      const result = await scanRecoverableClusters();
      setScan(result);
      setSelected(new Set(result.candidates.map((candidate) => candidate.id)));
    } catch (error) {
      setMessage({
        severity: "error",
        text: error instanceof Error ? error.message : "Could not check positions.",
      });
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    void loadScan();
  }, []);

  const handleRecover = async () => {
    setApplying(true);
    setMessage(null);
    try {
      const result = await recoverClusters([...selected]);
      setMessage({
        severity: "success",
        text:
          `Recovered ${result.restored} cluster${result.restored === 1 ? "" : "s"}. ` +
          "They are on the Clusters page marked “Recovered” — check each one's hotels and weights.",
      });
      await loadScan();
    } catch (error) {
      setMessage({
        severity: "error",
        text: error instanceof Error ? error.message : "Recovery failed.",
      });
    } finally {
      setApplying(false);
    }
  };

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const candidates = scan?.candidates ?? [];
  const busy = scanning || applying;

  return (
    <Card variant="outlined" className={CARD_CLASS}>
      <CardContent>
        <div className="mb-4 flex items-center justify-between">
          <h6 className="text-h6 font-semibold">Recover Hotel Clusters</h6>
          <Button
            size="small"
            startIcon={scanning ? <CircularProgress size={16} /> : <RefreshCw />}
            onClick={() => void loadScan()}
            disabled={busy}
            className="rounded px-4 normal-case"
          >
            {scanning ? "Checking…" : "Re-check"}
          </Button>
        </div>
        <Divider className="mb-4" />

        <p className="mb-4 text-body2 text-muted">
          Positions synced from another computer carry the cluster ratio and name
          they were published with. If this computer is missing the cluster
          definitions themselves, they can be rebuilt from those positions under
          their original ids, so every assignment reconnects. Try downloading the
          plan on the Sync page first: cluster definitions come down with it when
          an administrator has published them, and the server copy has every
          member hotel. Recovery works entirely offline.
        </p>

        {message && (
          <Alert severity={message.severity} className="mb-4">
            {message.text}
          </Alert>
        )}

        {scan && !scan.secureAvailable && (
          <Alert severity="warning" className="mb-4">
            The encrypted store is locked, so positions cannot be read. Sign in and
            try again.
          </Alert>
        )}

        {scan?.secureAvailable && candidates.length === 0 && (
          <p className="mb-4 text-body2 text-muted">
            Nothing to recover — every cluster your positions point at is defined
            on this computer
            {scan.unrecoverable.length > 0 ? ", or carries no ratio to rebuild from" : ""}.
          </p>
        )}

        {candidates.length > 0 && (
          <div className="mb-4 flex flex-col gap-3">
            {candidates.map((candidate) => (
              <div key={candidate.id} className="rounded border border-line p-3">
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={selected.has(candidate.id)}
                      onChange={() => toggle(candidate.id)}
                      disabled={busy}
                    />
                  }
                  labelClassName="text-subtitle2"
                  label={
                    <>
                      {candidate.name}{" "}
                      <span className="text-caption font-normal text-muted">
                        · {candidate.assignedPositions} assigned position
                        {candidate.assignedPositions === 1 ? "" : "s"}
                      </span>
                    </>
                  }
                />
                <div
                  className={cn(
                    "ml-8 flex flex-wrap gap-2",
                    candidate.warnings.length ? "mb-2" : "mb-0"
                  )}
                >
                  {candidate.members.map((member) => (
                    <Chip
                      key={member.ou}
                      size="small"
                      variant="outlined"
                      color={member.conflictingWeights.length ? "warning" : "default"}
                      label={
                        <span>
                          {member.ou}{" "}
                          <span className="font-mono">×{member.weight.toFixed(2)}</span>
                        </span>
                      }
                    />
                  ))}
                </div>
                {candidate.warnings.map((warning) => (
                  <span key={warning} className="ml-8 block text-caption text-warning">
                    {warning}
                  </span>
                ))}
              </div>
            ))}
            <span className="text-caption text-muted">
              Only hotels that have a position in the cluster on this computer can
              be recovered. Positions are not changed: each hotel keeps the ratio it
              already shows.
            </span>
          </div>
        )}

        {scan && scan.unrecoverable.length > 0 && (
          <Alert severity="info" className="mb-4">
            {scan.unrecoverable.length} cluster
            {scan.unrecoverable.length === 1 ? " is" : "s are"} referenced by{" "}
            {scan.unrecoverable.reduce((sum, item) => sum + item.assignedPositions, 0)}{" "}
            position(s) that carry no ratio, so there is nothing to rebuild from. Ask
            whoever owns the plan to publish it again from a computer that has the
            cluster, then download it here.
          </Alert>
        )}

        <div className="flex gap-2">
          <Button
            variant="contained"
            size="small"
            startIcon={
              applying ? <CircularProgress size={16} color="inherit" /> : <Network />
            }
            onClick={() => void handleRecover()}
            disabled={busy || selected.size === 0}
            className="normal-case"
          >
            {applying
              ? "Recovering…"
              : `Recover ${selected.size || ""} cluster${selected.size === 1 ? "" : "s"}`}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
