/**
 * Allocations — spread shared costs across departments.
 * -----------------------------------------------------------
 * The user defines allocations (name + spread base + excluded departments); the
 * page shows departments (rows) × allocations (columns), each column normalized
 * to 100. Values are computed in main from the selected hotel + planning
 * scenario's active positions — nothing derived is stored. Reproduces the legacy
 * VBA `Full_Alloc_Recalc`.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Tooltip,
} from "@/components/ui";
import { listScenarios } from "../../services/scenarioService";
import {
  listAllocations,
  saveAllocation,
  deleteAllocation,
} from "../../services/allocationsService";
import {
  AllocationDto,
  AllocationInput,
  AllocationsViewResponse,
} from "../../shared/allocations/ipc";
import { ScenarioDto, SECURE_DB_LOCKED } from "../../shared/positions/ipc";
import { resolvePlanningScenario } from "../../shared/positions/scenarioResolve";
import {
  useBudgetYear,
  usePlanningScenarioId,
  useSelectedHotel,
} from "../../store/settings";
import AllocationsGrid from "../../components/allocations/AllocationsGrid";
import AllocationDialog from "../../components/allocations/AllocationDialog";
import { loadAccounts } from "../../services/mappingTablesService";
import { AccountOption } from "../../shared/mappingTables/types";
import { usePlanScope } from "../../hooks/usePlanScope";
import PartialScopeAlert from "../../components/sync/PartialScopeAlert";

const EMPTY: AllocationsViewResponse = { allocations: [], departments: [] };

export default function Allocations() {
  const selectedHotelOu = useSelectedHotel();
  const budgetYear = useBudgetYear();
  const planningScenarioId = usePlanningScenarioId();

  // A delegate holding some of the plan's departments gets confidently wrong
  // numbers here rather than incomplete ones: every column is renormalised to
  // 100%, so a missing department silently inflates everybody else's share.
  // Server-side `scope.kind` is what makes that detectable, and this is the gate.
  const planScope = usePlanScope(selectedHotelOu, planningScenarioId);
  const partialScope = planScope.scopeKind === "PARTIAL";

  /**
   * Why writing here would be refused, or null when it would not.
   *
   * Separate from `partialScope`, which is about the ANSWER being wrong. These
   * two are about not being allowed to write at all, and the page used to read
   * neither: an administrator with no lease, and somebody whose share of the
   * plan had been withdrawn, both got a fully working Add / Edit / Delete that
   * failed at save. Worded as the positions page words them, so a user does not
   * have to work out whether two sentences mean the same thing.
   *
   * Handback does not reach this page — allocations gate on the scope KIND, not
   * on which departments are writable — so it is deliberately not consulted.
   */
  const writeRefusal = useMemo((): string | null => {
    if (planScope.notShared) {
      return (
        "This plan is no longer shared with you. You can read what is here, " +
        "but allocations cannot be changed."
      );
    }
    if (planScope.planLocked) {
      return "An administrator is holding this plan, so nothing can be changed.";
    }
    if (!planScope.structureEditable) {
      return (
        "Allocations are part of the plan's setup, which needs full access to " +
        "the hotel. Your administrator can restore it."
      );
    }
    return null;
  }, [planScope.notShared, planScope.planLocked, planScope.structureEditable]);

  const [scenario, setScenario] = useState<ScenarioDto | null>(null);
  const [view, setView] = useState<AllocationsViewResponse>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AllocationDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<AllocationDto | null>(null);
  // For the dialog's "post to account" picker. Best-effort, like every other
  // page that offers it: no cache yet just means an empty option list.
  const [accounts, setAccounts] = useState<AccountOption[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadAccounts()
      .then((result) => {
        if (!cancelled) setAccounts(result);
      })
      .catch(() => {
        if (!cancelled) setAccounts([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const surfaceError = useCallback((err: unknown, fallback: string) => {
    const message = err instanceof Error ? err.message : fallback;
    setError(
      message === SECURE_DB_LOCKED
        ? "The secure store is locked — sign out and back in to load allocations."
        : message
    );
  }, []);

  // ── Resolve the planning scenario (same healing as the Results page) ──
  useEffect(() => {
    if (!selectedHotelOu) {
      setScenario(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const scenarios = await listScenarios(selectedHotelOu, budgetYear);
        if (cancelled) return;
        setScenario(
          resolvePlanningScenario(scenarios, budgetYear, planningScenarioId)
        );
      } catch (err) {
        console.error("Failed to resolve scenario for allocations:", err);
        if (!cancelled) setScenario(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedHotelOu, budgetYear, planningScenarioId]);

  // ── Load the view when the scope changes ──
  const reload = useCallback(async () => {
    if (!selectedHotelOu || !scenario) {
      setView(EMPTY);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setView(await listAllocations(selectedHotelOu, scenario.id));
    } catch (err) {
      console.error("Failed to load allocations:", err);
      surfaceError(err, "Failed to load allocations");
      setView(EMPTY);
    } finally {
      setLoading(false);
    }
  }, [selectedHotelOu, scenario, surfaceError]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const deptOptions = useMemo(
    () =>
      view.departments.map((dept) => ({
        code: dept.departmentCode,
        name: dept.departmentName,
      })),
    [view.departments]
  );

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };
  const openEdit = (allocation: AllocationDto) => {
    setEditing(allocation);
    setDialogOpen(true);
  };

  const handleSave = async (input: AllocationInput) => {
    if (!selectedHotelOu || !scenario) return;
    // The backstop for the dialog, which can be open when the answer changes
    // under it — the scope revalidates on window focus.
    if (writeRefusal) {
      setError(writeRefusal);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      setView(await saveAllocation(selectedHotelOu, scenario.id, input));
      setDialogOpen(false);
      setEditing(null);
    } catch (err) {
      console.error("Failed to save allocation:", err);
      surfaceError(err, "Failed to save allocation");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedHotelOu || !scenario || !pendingDelete) return;
    if (writeRefusal) {
      setError(writeRefusal);
      setPendingDelete(null);
      return;
    }
    try {
      setView(await deleteAllocation(selectedHotelOu, scenario.id, pendingDelete.id));
    } catch (err) {
      console.error("Failed to delete allocation:", err);
      surfaceError(err, "Failed to delete allocation");
    } finally {
      setPendingDelete(null);
    }
  };

  const hasDepartments = view.departments.length > 0;
  const hasAllocations = view.allocations.length > 0;

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h5 className="text-h5 font-bold">Allocations</h5>
          <p className="text-body2 text-muted">
            Spread shared costs across departments. Each column is normalized to
            100 by its chosen driver{scenario ? ` · ${scenario.label}` : ""}.
          </p>
        </div>
        <Tooltip title={writeRefusal ?? ""}>
          <Button
            variant="contained"
            startIcon={<Plus />}
            onClick={openCreate}
            disabled={
              !scenario || loading || partialScope || writeRefusal !== null
            }
          >
            Add allocation
          </Button>
        </Tooltip>
      </div>

      {error && <Alert severity="error">{error}</Alert>}

      {/* Said once, above the grid. The grid itself stays readable — the numbers
          are correct, they just are not yours to change. */}
      {writeRefusal && !partialScope && (
        <Alert severity="info">{writeRefusal}</Alert>
      )}

      {partialScope && (
        <PartialScopeAlert
          surface="allocations"
          departments={planScope.ownership?.departments.map((row) => row.code) ?? null}
        />
      )}

      {!scenario && !loading && !error && (
        <Alert severity="info">
          Select a hotel with a planning scenario to build allocations.
        </Alert>
      )}

      {scenario && !hasDepartments && !loading && (
        <Alert severity="info">
          This scenario has no active positions yet, so there are no departments
          to spread across. Add positions first.
        </Alert>
      )}

      {loading ? (
        <div className="flex justify-center p-8">
          <CircularProgress />
        </div>
      ) : (
        // The grid itself is withheld, not merely captioned: the whole failure
        // mode of a partial scope here is that the percentages LOOK right.
        hasDepartments &&
        !partialScope && (
          <div className="min-h-[320px] grow">
            {!hasAllocations && (
              <Alert severity="info" className="mb-4">
                No allocations yet — use “Add allocation” to create your first
                spread column (e.g. Laundry by Head Count).
              </Alert>
            )}
            <AllocationsGrid
              view={view}
              loading={loading}
              readOnly={writeRefusal !== null}
              onEdit={openEdit}
              onDelete={setPendingDelete}
            />
          </div>
        )
      )}

      <AllocationDialog
        open={dialogOpen}
        allocation={editing}
        existing={view.allocations}
        departments={deptOptions}
        accounts={accounts}
        saving={saving}
        onClose={() => {
          setDialogOpen(false);
          setEditing(null);
        }}
        onSave={handleSave}
      />

      <Dialog open={!!pendingDelete} onClose={() => setPendingDelete(null)}>
        <DialogTitle>Delete allocation</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Delete “{pendingDelete?.name}”? This removes the spread column; the
            department figures behind it are untouched.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendingDelete(null)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={handleDelete}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
