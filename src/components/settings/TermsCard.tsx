/**
 * TermsCard — the Settings entry point for the terms of use.
 *
 * Shows the acceptance on record for this install (version, who, when) and
 * reopens the same text read-only. The acceptance itself is made once in the
 * shell's gate; this card never re-asks, it only lets someone check what they
 * agreed to.
 */

import { useEffect, useState } from "react";
import { Gavel } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  iconSize,
} from "@/components/ui";

import { TERMS_TITLE, TERMS_VERSION } from "../../shared/legal/terms";
import { SETTINGS_KEYS, settingsService } from "../../services/settingsService";
import TermsContent from "../legal/TermsContent";

/** "2 August 2026, 14:31" — a record line, not a data field, so keep it plain. */
function formatAccepted(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return iso;
  return when.toLocaleString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TermsCard() {
  const [open, setOpen] = useState(false);
  const [record, setRecord] = useState<{
    version: string;
    by: string;
    at: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    settingsService
      .getSettings(
        SETTINGS_KEYS.TERMS_ACCEPTED_VERSION,
        SETTINGS_KEYS.TERMS_ACCEPTED_BY,
        SETTINGS_KEYS.TERMS_ACCEPTED_AT
      )
      .then((s) => {
        if (cancelled) return;
        setRecord({
          version: s[SETTINGS_KEYS.TERMS_ACCEPTED_VERSION],
          by: s[SETTINGS_KEYS.TERMS_ACCEPTED_BY],
          at: s[SETTINGS_KEYS.TERMS_ACCEPTED_AT],
        });
      })
      .catch((err) => console.error("Failed to read terms acceptance:", err));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Card
      variant="outlined"
      className="rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
    >
      <CardContent>
        <div className="mb-2 flex items-center gap-2">
          <Gavel size={iconSize.small} className="text-muted" />
          <h6 className="text-h6">Terms of use</h6>
        </div>

        <p className="mb-4 text-body2 text-muted">
          Kairos is provided as is. You control the inputs and remain
          responsible for reviewing every figure it produces before it is used
          or relied upon.
        </p>

        <span className="mb-4 block text-caption text-muted">
          {record?.version
            ? `Accepted by ${record.by || "unknown user"} on ${formatAccepted(record.at)} (version ${record.version}${
                record.version === TERMS_VERSION ? "" : `, current version is ${TERMS_VERSION}`
              }).`
            : "No acceptance recorded on this device yet."}
        </span>

        <Button
          variant="outlined"
          onClick={() => setOpen(true)}
          className="normal-case"
        >
          Review terms
        </Button>
      </CardContent>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle className="font-bold">{TERMS_TITLE}</DialogTitle>
        <DialogContent dividers>
          <TermsContent />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} className="normal-case">
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}
