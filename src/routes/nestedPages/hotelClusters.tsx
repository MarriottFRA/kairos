/**
 * Clusters page.
 * -----------------------------------------------------------
 * Create and manage hotel clusters: named CROSS-hotel groups where each
 * member hotel carries a weight (two hotels sharing a person equally → 0.5
 * each). Positions pick a cluster in the Positions grid; each hotel's copy of
 * a shared person is then flexed by that hotel's weight — hours, costs and
 * statistics scale down, headcount never does.
 *
 * Unlike every other tab this page is NOT scoped to the selected hotel — a
 * cluster spans hotels by definition, so the list renders regardless of the
 * top-bar selection. Cluster definitions live in the plaintext store; the
 * assigned-positions view reads the session-locked secure store and degrades
 * to guidance (not an error) while locked.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Network, Plus } from "lucide-react";
import { Alert, Button, CircularProgress, Paper, toast } from "@/components/ui";
import {
  ClusterPositionRefDto,
  HotelClusterDto,
  HotelClusterInput,
} from "../../shared/hotelClusters/ipc";
import { SECURE_DB_LOCKED } from "../../shared/positions/ipc";
import { useSettingsStore } from "../../store/settings";
import {
  adoptClusterPosition,
  clusterMembersView,
  clusterSyncInfo,
  deleteCluster,
  listClusters,
  saveCluster,
} from "../../services/hotelClustersService";
import { useAdminTools } from "../../hooks/useAdminTools";
import authService, { type Hotel } from "../../services/auth";
import ClusterCard from "../../components/hotelClusters/ClusterCard";
import ClusterDialog from "../../components/hotelClusters/ClusterDialog";
import ClusterSyncBar from "../../components/hotelClusters/ClusterSyncBar";
import DeleteClusterDialog from "../../components/hotelClusters/DeleteClusterDialog";
import type { AssignmentsState } from "../../components/hotelClusters/ClusterAssignmentsList";
import type { ClusterSyncInfo } from "../../shared/hotelClusters/ipc";

/** How long this page's toasts stay up. */
const TOAST_OPTIONS = { duration: 5000 };

type DialogState = {
  open: boolean;
  cluster: HotelClusterDto | null;
  duplicate: boolean;
};

export default function HotelClusters() {
  const [clusters, setClusters] = useState<HotelClusterDto[]>([]);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [hotelsFailed, setHotelsFailed] = useState(false);
  const [assignments, setAssignments] = useState<Map<
    string,
    ClusterPositionRefDto[]
  > | null>(null);
  const [assignmentsState, setAssignmentsState] =
    useState<AssignmentsState>("loading");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>({
    open: false,
    cluster: null,
    duplicate: false,
  });
  const [deleteTarget, setDeleteTarget] = useState<HotelClusterDto | null>(null);
  /** The position id currently being linked into a group, if any. */
  const [adopting, setAdopting] = useState<string | null>(null);
  const navigate = useNavigate();
  const setSelectedHotelOu = useSettingsStore((state) => state.setSelectedHotelOu);
  const [syncInfo, setSyncInfo] = useState<ClusterSyncInfo | null>(null);
  const adminTools = useAdminTools();

  const refreshSyncInfo = useCallback(async () => {
    try {
      setSyncInfo(await clusterSyncInfo());
    } catch {
      // Status line only — the list itself is what matters.
    }
  }, []);

  // The assigned-positions view is a second, independently-failing load — a
  // locked secure store must never blank the cluster list itself.
  const loadAssignments = useCallback(async (list: HotelClusterDto[]) => {
    if (list.length === 0) {
      setAssignments(new Map());
      setAssignmentsState("ready");
      return;
    }
    setAssignmentsState("loading");
    try {
      const views = await Promise.all(
        list.map((cluster) =>
          clusterMembersView(cluster.id).then(
            (view) => [cluster.id, view.positions] as const
          )
        )
      );
      setAssignments(new Map(views));
      setAssignmentsState("ready");
    } catch (error) {
      setAssignments(null);
      setAssignmentsState(
        (error as Error).message === SECURE_DB_LOCKED ? "locked" : "error"
      );
    }
  }, []);

  // Extracted so the hotels-failed warning's Retry can re-run it. The hotels
  // list is best-effort but NOT silently so — without it the picker is empty
  // and names render as raw OUs, which deserves an explanation.
  const loadPage = useCallback(
    (isCancelled: () => boolean = () => false) => {
      setLoading(true);
      Promise.all([
        listClusters(),
        authService.getHotels().then(
          (h) => ({ hotels: h, failed: false }),
          () => ({ hotels: [] as Hotel[], failed: true })
        ),
      ])
        .then(([list, hotelResult]) => {
          if (isCancelled()) return;
          setClusters(list);
          setHotels(hotelResult.hotels);
          setHotelsFailed(hotelResult.failed);
          void loadAssignments(list);
          void refreshSyncInfo();
        })
        .catch((error) => {
          if (!isCancelled())
            toast.error((error as Error).message, TOAST_OPTIONS);
        })
        .finally(() => {
          if (!isCancelled()) setLoading(false);
        });
    },
    [loadAssignments, refreshSyncInfo]
  );

  useEffect(() => {
    let cancelled = false;
    loadPage(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadPage]);

  // Mirror, so handleAdopt can refresh the view without depending on the list
  // identity (which changes on every save).
  const clustersRef = useRef<HotelClusterDto[]>([]);
  clustersRef.current = clusters;

  const hotelByOu = new Map(hotels.map((hotel) => [hotel.ou, hotel]));
  const hotelName = (ou: string) => hotelByOu.get(ou)?.hotel_name ?? ou;

  /**
   * Join a hand-made duplicate to an existing cluster position.
   *
   * The row keeps its id and its hotel — it is adopted, not replaced — and
   * takes the group's shared values so the two stop disagreeing. Its block
   * inputs and user columns are left alone: those legitimately differ per
   * hotel.
   */
  const handleAdopt = useCallback(
    async (position: ClusterPositionRefDto, clusterLinkId: string) => {
      setAdopting(position.positionId);
      try {
        await adoptClusterPosition(clusterLinkId, position.positionId, position.ou);
        toast.success(
          "Linked — this position now moves with the cluster.",
          TOAST_OPTIONS
        );
        await loadAssignments(clustersRef.current);
      } catch (error) {
        toast.error((error as Error).message, TOAST_OPTIONS);
      } finally {
        setAdopting(null);
      }
    },
    [loadAssignments]
  );

  /**
   * Start a cluster position from the Clusters screen.
   *
   * A cluster hire belongs to no single hotel, so making the user pick one and
   * remember to set the Cluster column is the wrong shape. This switches to the
   * cluster's first member hotel and opens the grid with the assignment already
   * made — the row then mirrors into the rest as soon as it is saved. The
   * details are still typed in the grid, which is where a position's data
   * lives; only the "which hotel, which cluster" part is answered here.
   */
  const handleAddPosition = useCallback(
    async (cluster: HotelClusterDto) => {
      const seat = cluster.members[0];
      if (!seat) return;
      try {
        await setSelectedHotelOu(seat.ou);
        navigate("/signed-in-landing/positions", {
          state: { newPositionInCluster: cluster.id },
        });
      } catch (error) {
        toast.error((error as Error).message, TOAST_OPTIONS);
      }
    },
    [navigate, setSelectedHotelOu]
  );

  const openNew = () => setDialog({ open: true, cluster: null, duplicate: false });
  const openEdit = (cluster: HotelClusterDto) =>
    setDialog({ open: true, cluster, duplicate: false });
  const openDuplicate = (cluster: HotelClusterDto) =>
    setDialog({ open: true, cluster, duplicate: true });
  const closeDialog = () => setDialog((d) => ({ ...d, open: false }));

  const handleSave = useCallback(
    async (input: HotelClusterInput) => {
      setSaving(true);
      try {
        const list = await saveCluster(input);
        setClusters(list);
        setDialog({ open: false, cluster: null, duplicate: false });
        toast.success("Cluster saved.", TOAST_OPTIONS);
        void loadAssignments(list);
        void refreshSyncInfo();
      } catch (error) {
        toast.error((error as Error).message, TOAST_OPTIONS);
      } finally {
        setSaving(false);
      }
    },
    [loadAssignments, refreshSyncInfo]
  );

  const handleDelete = useCallback(
    async (cluster: HotelClusterDto) => {
      setBusy(true);
      try {
        const list = await deleteCluster(cluster.id);
        setClusters(list);
        setDeleteTarget(null);
        toast.success("Cluster deleted.", TOAST_OPTIONS);
        void loadAssignments(list);
        void refreshSyncInfo();
      } catch (error) {
        const message = (error as Error).message;
        toast.error(
          message === SECURE_DB_LOCKED
            ? "Position data is locked — sign out and back in before deleting a cluster (its assignments must be cleared)."
            : message,
          TOAST_OPTIONS
        );
      } finally {
        setBusy(false);
      }
    },
    [loadAssignments, refreshSyncInfo]
  );

  const empty = !loading && clusters.length === 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4">
        <Button variant="contained" startIcon={<Plus />} onClick={openNew}>
          New cluster
        </Button>
        {loading && <CircularProgress size={20} />}
      </div>

      <ClusterSyncBar info={syncInfo} isAdmin={adminTools.visible} />

      {hotelsFailed && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => loadPage()}>
              Retry
            </Button>
          }
        >
          Couldn&apos;t load your hotel list — hotel names may appear as codes
          and clusters can&apos;t be created or edited until it loads.
        </Alert>
      )}

      {assignmentsState === "locked" && clusters.length > 0 && (
        <Alert severity="info">
          Position data is locked — sign out and back in to see who is
          assigned to each cluster.
        </Alert>
      )}

      {empty ? (
        <Paper
          variant="outlined"
          className="mt-8 w-full max-w-[560px] self-center rounded-xl p-8 text-center"
        >
          <Network size={48} className="mx-auto mb-2 text-disabled" />
          <h6 className="mb-[0.35em] text-h6">Share people across hotels</h6>
          <p className="mb-6 text-body2 text-muted">
            A cluster is a group of hotels that share staff. Give each hotel a
            weight — a person split evenly across two hotels is 0.5 + 0.5 —
            then assign positions to the cluster in the Positions grid. Each
            hotel&apos;s position carries that hotel&apos;s weight: hours,
            costs and statistics flex down by it, while headcount stays whole.
            You can keep several clusters (one for HR, one for Finance, …),
            but most properties need just one.
          </p>
          <Button variant="contained" startIcon={<Plus />} onClick={openNew}>
            New cluster
          </Button>
        </Paper>
      ) : (
        <div className="flex flex-col gap-2">
          {clusters.map((cluster) => (
            <ClusterCard
              key={cluster.id}
              cluster={cluster}
              expanded={expandedId === cluster.id}
              onToggle={() =>
                setExpandedId((cur) => (cur === cluster.id ? null : cluster.id))
              }
              hotelName={hotelName}
              assignments={assignments?.get(cluster.id) ?? null}
              assignmentsState={assignmentsState}
              onAddPosition={handleAddPosition}
              onAdopt={handleAdopt}
              adopting={adopting}
              busy={busy}
              onEdit={openEdit}
              onDuplicate={openDuplicate}
              onDelete={setDeleteTarget}
            />
          ))}
        </div>
      )}

      <ClusterDialog
        open={dialog.open}
        cluster={dialog.cluster}
        duplicate={dialog.duplicate}
        hotels={hotels}
        existing={clusters}
        assignedCount={
          dialog.cluster
            ? (assignments?.get(dialog.cluster.id)?.length ?? null)
            : null
        }
        hotelsFailed={hotelsFailed}
        saving={saving}
        onClose={closeDialog}
        onSave={handleSave}
      />

      <DeleteClusterDialog
        cluster={deleteTarget}
        assignments={
          deleteTarget ? (assignments?.get(deleteTarget.id) ?? null) : null
        }
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
