/**
 * "Why does this account see what it sees?"
 * -----------------------------------------------------------
 * Renders `GET /admin/users/{id}/scope`, which is the resolver explaining
 * itself: the same function that enforces the decision, run with a trace
 * attached. Nothing here re-derives or interprets the rules — a debugger that
 * reimplemented them would eventually explain, confidently, a decision the
 * system did not make.
 *
 * This is the screen that answers questions like "I created this plan, so why
 * am I read-only on it?" in one step instead of by inference from symptoms. The
 * inputs section is the valuable half: access type, OU grants, departments, the
 * personal-data switch, any live lease, and every delegation INCLUDING the dead
 * ones with the reason they are dead. "Anna has no access" is not something
 * anybody can act on; "Anna's OU grant expired on 3 June" is.
 *
 * Values are printed as they arrive rather than being mapped to friendlier
 * words. The audience is an administrator diagnosing an authorization problem,
 * and for them the server's own vocabulary is the useful one.
 */

import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  LinearProgress,
} from "@/components/ui";
import { adminUserScope } from "../../services/kairosSyncService";
import { syncFailed } from "../../shared/kairosSync/ipc";
import { ScopeTrace } from "../../shared/kairosSync/protocol";

export interface ScopeTraceDialogProps {
  open: boolean;
  userId: number | null;
  planId: string | null;
  capability?: string | null;
  onClose: () => void;
}

export default function ScopeTraceDialog({
  open,
  userId,
  planId,
  capability,
  onClose,
}: ScopeTraceDialogProps) {
  const [trace, setTrace] = useState<ScopeTrace | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || userId === null) return;
    let cancelled = false;
    setLoading(true);
    setTrace(null);
    setError(null);

    void adminUserScope(userId, planId, capability ?? null).then((result) => {
      if (cancelled) return;
      if (syncFailed(result)) setError(result.error.message);
      else setTrace(result.data);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [open, userId, planId, capability]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Why this access?</DialogTitle>
      <DialogContent dividers>
        {loading && <LinearProgress className="mb-4" />}
        {error && (
          <Alert severity="error" className="mb-4">
            {error}
          </Alert>
        )}

        {trace && (
          <div className="flex flex-col gap-6">
            <div>
              <h6 className="text-subtitle2 font-bold">
                {trace.email ?? `User ${trace.userId}`}
              </h6>
              <span className="text-caption text-muted">
                {trace.planId ? `Plan ${trace.planId}` : "No plan — access overall"}
                {trace.capability ? ` · ${trace.capability}` : ""}
              </span>
            </div>

            <Section title="What the server knows about them">
              <KeyValues values={trace.inputs} />
            </Section>

            <Section title="How it decided">
              {!Array.isArray(trace.steps) || trace.steps.length === 0 ? (
                <p className="text-body2 text-muted">
                  No steps returned.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {trace.steps.map((step, index) => (
                    <div
                      key={`${step.step}-${index}`}
                      className="flex gap-3 items-start"
                    >
                      <Chip size="small" label={index + 1} className="min-w-[32px]" />
                      <div className="min-w-0">
                        <p className="text-body2 font-semibold">
                          {step.step}
                        </p>
                        <p className="text-body2 text-muted">
                          {step.outcome}
                          {step.detail ? ` — ${step.detail}` : ""}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <Section title="Outcome">
              <KeyValues values={trace.outcome} />
            </Section>
          </div>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="text-overline uppercase text-muted font-bold">
        {title}
      </span>
      <Divider className="mb-3 mt-1" />
      {children}
    </div>
  );
}

/**
 * Print whatever came back, one row per key.
 *
 * Deliberately not a typed renderer: the point of this screen is to show the
 * resolver's own inputs, and a client that only knew how to display the fields
 * it was written against would silently hide the new one that explains the
 * problem.
 */
function KeyValues({ values }: { values: Record<string, unknown> }) {
  const entries = Object.entries(values ?? {});
  if (entries.length === 0) {
    return (
      <p className="text-body2 text-muted">
        Nothing returned.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      {entries.map(([key, value]) => (
        <div key={key} className="flex gap-4 items-start">
          <p className="text-body2 font-semibold min-w-[200px] shrink-0">
            {key}
          </p>
          <pre
            className="m-0 min-w-0 whitespace-pre-wrap break-words font-mono text-[0.78rem] text-muted"
          >
            {format(value)}
          </pre>
        </div>
      ))}
    </div>
  );
}

function format(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value, null, 2);
}
