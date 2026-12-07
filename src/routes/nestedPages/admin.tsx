/**
 * Estate administration — triage across every hotel.
 * -----------------------------------------------------------
 * Reached from the Support tools card in Settings, never from the navigation.
 * It is not in the nav for the same reason Delegation is not: it is meaningless
 * to most of the people who would see it, and every request on it 403s for them
 * anyway.
 *
 * The four tabs are the four support questions, and each maps to exactly one
 * endpoint rather than being assembled client-side:
 *
 * - **Hotels** — where is Kairos actually being used, and when did each property
 *   last publish anything.
 * - **Plans** — the estate list with the flags support triages on. `ownerIneligible`
 *   is the one that matters: it means somebody owns a plan they can no longer
 *   fully edit, which surfaces to them as columns disappearing rather than as an
 *   error, so it is worth finding before they report it.
 * - **Exports** — every administrator bundle, with the reason given. Deliberately
 *   readable by any administrator and not only its author: a control nobody but
 *   its subject can inspect is not a control.
 * - **Audit** — the append-only trail.
 *
 * Everything here is read-only. The actions that change something — leases,
 * transfer, archive, delete — live on the Sync page beside the plan they act on,
 * because acting on a plan you are not looking at is how the wrong hotel gets
 * locked.
 */

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldUser } from "lucide-react";
import {
  Alert,
  AlertTitle,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  FormControlLabel,
  LinearProgress,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  iconSize,
} from "@/components/ui";
import {
  adminAudit,
  adminDownloads,
  adminHotels,
  adminPlans,
  releaseLease,
} from "../../services/kairosSyncService";
import { syncFailed } from "../../shared/kairosSync/ipc";
import {
  AdminHotel,
  AdminPlanRow,
  AuditRow,
  SupportDownload,
} from "../../shared/kairosSync/protocol";
import { useAdminTools } from "../../hooks/useAdminTools";
import ScopeTraceDialog from "../../components/sync/ScopeTraceDialog";
import { ReleaseLeaseDialog } from "../../components/sync/LeaseDialog";

type TabKey = "hotels" | "plans" | "downloads" | "audit";

export default function AdminPage() {
  const admin = useAdminTools();
  const [tab, setTab] = useState<TabKey>("plans");

  const [hotels, setHotels] = useState<AdminHotel[]>([]);
  const [plans, setPlans] = useState<AdminPlanRow[]>([]);
  const [downloads, setDownloads] = useState<SupportDownload[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);

  const [ouFilter, setOuFilter] = useState("");
  const [ineligibleOnly, setIneligibleOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scopeFor, setScopeFor] = useState<{ userId: number; planId: string } | null>(
    null
  );
  /**
   * The one write on this page: handing a support lease back.
   *
   * Everything else that changes a plan stays on the Sync page beside the plan,
   * because acting on a plan you are not looking at is how the wrong hotel gets
   * locked. Releasing is the safe direction of that same act — it unlocks — and
   * it has to live somewhere that lists EVERY leased plan: the Sync page shows
   * only the selected hotel, and an administrator who took a lease and then
   * rebuilt their database used to have no card to release it from at all.
   */
  const [releaseFor, setReleaseFor] = useState<AdminPlanRow | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!admin.visible) return;
    setLoading(true);
    setError(null);

    const fail = (message: string): void => setError(message);

    /**
     * A table only ever receives an array. The main process unwraps whatever
     * envelope each admin endpoint answers with, so this is the second line
     * rather than the first — but a shape it could not unwrap has to land in
     * the alert above the table, not as a blank screen from the router's error
     * boundary, which loses the tab, the filters and the reason at once.
     */
    const rows = <T,>(value: unknown, set: (next: T[]) => void): void => {
      if (Array.isArray(value)) set(value as T[]);
      else fail("The server answered with a shape this table cannot read.");
    };

    if (tab === "hotels") {
      const result = await adminHotels();
      if (syncFailed(result)) fail(result.error.message);
      else rows(result.data, setHotels);
    } else if (tab === "plans") {
      const result = await adminPlans({
        ou: ouFilter.trim() || null,
        ownerIneligible: ineligibleOnly ? true : null,
        limit: 200,
      });
      if (syncFailed(result)) fail(result.error.message);
      else rows(result.data?.plans, setPlans);
    } else if (tab === "downloads") {
      const result = await adminDownloads({ limit: 200 });
      if (syncFailed(result)) fail(result.error.message);
      else rows(result.data, setDownloads);
    } else {
      const result = await adminAudit({ limit: 200 });
      if (syncFailed(result)) fail(result.error.message);
      else rows(result.data, setAudit);
    }

    setLoading(false);
  }, [admin.visible, tab, ouFilter, ineligibleOnly]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleReleaseLease = useCallback(
    async (summary: string) => {
      if (!releaseFor) return;
      setReleasing(true);
      setError(null);
      try {
        const result = await releaseLease(releaseFor.ou, releaseFor.id, summary);
        if (syncFailed(result)) {
          setError(result.error.message);
          return;
        }
        setReleaseFor(null);
        setNotice(
          result.data.entitiesChanged > 0
            ? `Released ${releaseFor.label} (${releaseFor.ou}). The plan moved ` +
                `${result.data.versionAtAcquire} → ${result.data.version}; everyone ` +
                "at the hotel will re-download it."
            : `Released ${releaseFor.label} (${releaseFor.ou}). Nothing changed while ` +
                "it was held, so nobody has to re-download."
        );
        await refresh();
      } finally {
        setReleasing(false);
      }
    },
    [releaseFor, refresh]
  );

  if (!admin.visible) {
    return (
      <div className="p-6">
        <Alert severity="info">
          <AlertTitle>Support tools are off</AlertTitle>
          Turn them on under Settings → Support tools. They are only available to
          accounts with administrator access across the estate.
        </Alert>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="mb-2 flex items-center gap-2">
        <ShieldUser size={iconSize.medium} className="shrink-0 text-warning" />
        <h4 className="grow text-h4 font-semibold">
          Estate administration
        </h4>
        <Button startIcon={<RefreshCw />} onClick={() => void refresh()} disabled={loading}>
          Refresh
        </Button>
      </div>

      <p className="mb-4 text-body2 text-muted">
        Read-only, with one exception: a support lease can be released from the
        Plans tab, whichever hotel it is at. Taking a lease, ownership transfer,
        archiving and deletion live on the Sync page beside the plan they act on.
      </p>

      <Tabs value={tab} onChange={(_event, next) => setTab(next as TabKey)} className="mb-4">
        <Tab value="plans" label="Plans" />
        <Tab value="hotels" label="Hotels" />
        <Tab value="downloads" label="Exports" />
        <Tab value="audit" label="Audit" />
      </Tabs>

      {loading && <LinearProgress className="mb-4" />}
      {error && (
        <Alert severity="error" className="mb-4">
          {error}
        </Alert>
      )}
      {notice && (
        <Alert severity="success" className="mb-4" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}

      <Card variant="outlined" className="rounded-lg border-dashed">
        <CardContent>
          {tab === "plans" && (
            <>
              <div className="mb-4 flex items-center gap-4">
                <TextField
                  size="small"
                  label="Hotel (OU)"
                  value={ouFilter}
                  onChange={(event) => setOuFilter(event.target.value)}
                  className="max-w-[200px]"
                />
                <Tooltip title="Plans whose owner no longer meets the bar to own one. They keep their departments but lose the columns-and-blocks editor, which looks like a bug from their side.">
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={ineligibleOnly}
                        onChange={(event) => setIneligibleOnly(event.target.checked)}
                      />
                    }
                    label="Owner no longer eligible"
                  />
                </Tooltip>
              </div>

              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Hotel</TableCell>
                    <TableCell>Plan</TableCell>
                    <TableCell>Owner</TableCell>
                    <TableCell align="right">Version</TableCell>
                    <TableCell align="right">Rows</TableCell>
                    <TableCell>State</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {plans.map((plan) => (
                    <TableRow key={plan.id}>
                      <TableCell>{plan.ou}</TableCell>
                      <TableCell>
                        {plan.label}
                        <span className="block text-caption text-muted">
                          {plan.year}
                        </span>
                      </TableCell>
                      <TableCell>
                        {plan.ownerEmail ?? `user ${plan.ownerUserId}`}
                        {plan.ownerIneligible && (
                          <Chip
                            size="small"
                            color="warning"
                            className="ml-2"
                            label="not eligible"
                          />
                        )}
                      </TableCell>
                      <TableCell align="right">{plan.version}</TableCell>
                      <TableCell align="right">{plan.entityCount}</TableCell>
                      <TableCell>
                        {plan.state}
                        {plan.leaseHeldBy && (
                          <Chip
                            size="small"
                            className="ml-2"
                            label={`lease · ${plan.leaseHeldBy}`}
                          />
                        )}
                      </TableCell>
                      <TableCell align="right">
                        {plan.leaseHeldBy && (
                          <Tooltip title="Hand the plan back to its owner. Works on a colleague's lease too, and is audited as such.">
                            <Button
                              size="small"
                              color="warning"
                              onClick={() => setReleaseFor(plan)}
                              disabled={releasing}
                            >
                              Release lease
                            </Button>
                          </Tooltip>
                        )}
                        <Button
                          size="small"
                          onClick={() =>
                            setScopeFor({ userId: plan.ownerUserId, planId: plan.id })
                          }
                        >
                          Why?
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Empty rows={plans.length} loading={loading} what="plans" />
            </>
          )}

          {tab === "hotels" && (
            <>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Hotel</TableCell>
                    <TableCell>Name</TableCell>
                    <TableCell align="right">Plans</TableCell>
                    <TableCell align="right">Rows</TableCell>
                    <TableCell>Last published</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {hotels.map((hotel) => (
                    <TableRow key={hotel.ou}>
                      <TableCell>{hotel.ou}</TableCell>
                      <TableCell>{hotel.name ?? "—"}</TableCell>
                      <TableCell align="right">{hotel.plans}</TableCell>
                      <TableCell align="right">{hotel.entities}</TableCell>
                      <TableCell>{formatWhen(hotel.lastPublishedAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Empty rows={hotels.length} loading={loading} what="hotels" />
            </>
          )}

          {tab === "downloads" && (
            <>
              <p className="mb-4 text-body2 text-muted">
                Every plan export any administrator has taken, with the reason
                they gave. Twenty per day, per administrator, across the estate.
              </p>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>When</TableCell>
                    <TableCell>Who</TableCell>
                    <TableCell>Plan</TableCell>
                    <TableCell>Personal data</TableCell>
                    <TableCell>Reason</TableCell>
                    <TableCell align="right">Rows</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {downloads.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>{formatWhen(row.at)}</TableCell>
                      <TableCell>{row.adminEmail}</TableCell>
                      <TableCell>{row.planId}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          color={row.piiMode === "raw" ? "warning" : "default"}
                          label={row.piiMode}
                        />
                      </TableCell>
                      <TableCell>
                        {row.reason}
                        {row.ticketRef ? ` · ${row.ticketRef}` : ""}
                      </TableCell>
                      <TableCell align="right">{row.rows}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Empty rows={downloads.length} loading={loading} what="exports" />
            </>
          )}

          {tab === "audit" && (
            <>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>When</TableCell>
                    <TableCell>Who</TableCell>
                    <TableCell>Action</TableCell>
                    <TableCell>Hotel</TableCell>
                    <TableCell>Plan</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {audit.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>{formatWhen(row.at)}</TableCell>
                      <TableCell>{row.actorEmail ?? "—"}</TableCell>
                      <TableCell>{row.action}</TableCell>
                      <TableCell>{row.ou ?? "—"}</TableCell>
                      <TableCell>{row.planId ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Empty rows={audit.length} loading={loading} what="audit entries" />
            </>
          )}
        </CardContent>
      </Card>

      <ScopeTraceDialog
        open={scopeFor !== null}
        userId={scopeFor?.userId ?? null}
        planId={scopeFor?.planId ?? null}
        onClose={() => setScopeFor(null)}
      />

      <ReleaseLeaseDialog
        open={releaseFor !== null}
        busy={releasing}
        planLabel={
          releaseFor ? `${releaseFor.label} · ${releaseFor.year} · ${releaseFor.ou}` : ""
        }
        onSubmit={(summary) => void handleReleaseLease(summary)}
        onClose={() => setReleaseFor(null)}
      />
    </div>
  );
}

function Empty({
  rows,
  loading,
  what,
}: {
  rows: number;
  loading: boolean;
  what: string;
}) {
  if (rows > 0 || loading) return null;
  return (
    <p className="mt-4 text-body2 text-muted">
      No {what} to show.
    </p>
  );
}

function formatWhen(iso: string | null): string {
  if (!iso) return "Never";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "—";
  return new Date(parsed).toLocaleString();
}
