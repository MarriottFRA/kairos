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
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import HubIcon from "@mui/icons-material/Hub";
import RefreshIcon from "@mui/icons-material/Refresh";

import type { ClusterRecoveryScan } from "../../shared/hotelClusters/ipc";
import {
  recoverClusters,
  scanRecoverableClusters,
} from "../../services/hotelClustersService";

const CARD_SX = { borderRadius: 2, boxShadow: "0 1px 3px rgba(0,0,0,0.08)" };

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
    <Card variant="outlined" sx={CARD_SX}>
      <CardContent>
        <Stack
          direction="row"
          sx={{ justifyContent: "space-between", alignItems: "center", mb: 2 }}
        >
          <Typography variant="h6" sx={{ fontWeight: 600 }}>
            Recover Hotel Clusters
          </Typography>
          <Button
            size="small"
            startIcon={scanning ? <CircularProgress size={16} /> : <RefreshIcon />}
            onClick={() => void loadScan()}
            disabled={busy}
            sx={{ borderRadius: 1, textTransform: "none", px: 2 }}
          >
            {scanning ? "Checking…" : "Re-check"}
          </Button>
        </Stack>
        <Divider sx={{ mb: 2 }} />

        <Typography variant="body2" sx={{ color: "text.secondary", mb: 2 }}>
          Positions synced from another computer carry the cluster ratio and name
          they were published with. If this computer is missing the cluster
          definitions themselves, they can be rebuilt from those positions under
          their original ids, so every assignment reconnects. Try downloading the
          plan on the Sync page first: cluster definitions come down with it when
          an administrator has published them, and the server copy has every
          member hotel. Recovery works entirely offline.
        </Typography>

        {message && (
          <Alert severity={message.severity} sx={{ mb: 2 }}>
            {message.text}
          </Alert>
        )}

        {scan && !scan.secureAvailable && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            The encrypted store is locked, so positions cannot be read. Sign in and
            try again.
          </Alert>
        )}

        {scan?.secureAvailable && candidates.length === 0 && (
          <Typography variant="body2" sx={{ color: "text.secondary", mb: 2 }}>
            Nothing to recover — every cluster your positions point at is defined
            on this computer
            {scan.unrecoverable.length > 0 ? ", or carries no ratio to rebuild from" : ""}.
          </Typography>
        )}

        {candidates.length > 0 && (
          <Stack spacing={1.5} sx={{ mb: 2 }}>
            {candidates.map((candidate) => (
              <Box
                key={candidate.id}
                sx={{
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 1,
                  p: 1.5,
                }}
              >
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={selected.has(candidate.id)}
                      onChange={() => toggle(candidate.id)}
                      disabled={busy}
                    />
                  }
                  label={
                    <Typography variant="subtitle2">
                      {candidate.name}{" "}
                      <Typography
                        component="span"
                        variant="caption"
                        sx={{ color: "text.secondary" }}
                      >
                        · {candidate.assignedPositions} assigned position
                        {candidate.assignedPositions === 1 ? "" : "s"}
                      </Typography>
                    </Typography>
                  }
                />
                <Stack
                  direction="row"
                  spacing={1}
                  useFlexGap
                  sx={{ flexWrap: "wrap", ml: 4, mb: candidate.warnings.length ? 1 : 0 }}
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
                          <Box
                            component="span"
                            sx={{ fontFamily: "'IBM Plex Mono', monospace" }}
                          >
                            ×{member.weight.toFixed(2)}
                          </Box>
                        </span>
                      }
                    />
                  ))}
                </Stack>
                {candidate.warnings.map((warning) => (
                  <Typography
                    key={warning}
                    variant="caption"
                    sx={{ display: "block", ml: 4, color: "warning.main" }}
                  >
                    {warning}
                  </Typography>
                ))}
              </Box>
            ))}
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Only hotels that have a position in the cluster on this computer can
              be recovered. Positions are not changed: each hotel keeps the ratio it
              already shows.
            </Typography>
          </Stack>
        )}

        {scan && scan.unrecoverable.length > 0 && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {scan.unrecoverable.length} cluster
            {scan.unrecoverable.length === 1 ? " is" : "s are"} referenced by{" "}
            {scan.unrecoverable.reduce((sum, item) => sum + item.assignedPositions, 0)}{" "}
            position(s) that carry no ratio, so there is nothing to rebuild from. Ask
            whoever owns the plan to publish it again from a computer that has the
            cluster, then download it here.
          </Alert>
        )}

        <Stack direction="row" spacing={1}>
          <Button
            variant="contained"
            size="small"
            startIcon={
              applying ? <CircularProgress size={16} color="inherit" /> : <HubIcon />
            }
            onClick={() => void handleRecover()}
            disabled={busy || selected.size === 0}
            sx={{ textTransform: "none" }}
          >
            {applying
              ? "Recovering…"
              : `Recover ${selected.size || ""} cluster${selected.size === 1 ? "" : "s"}`}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}
