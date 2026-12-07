/**
 * ScenarioPicker — planning-scenario selection for the current budget year,
 * with a manage dialog (list / create / rename / delete).
 *
 * Renders as a ContextChip so it is the same control as the hotel and year
 * selectors sitting beside it in the app bar; "Manage scenarios…" is a footer
 * item in that menu rather than a separate icon button, which is what keeps the
 * bar to one shape per selection.
 *
 * The budget year itself is chosen by its own chip (backed by the persisted
 * `budgetYear` setting); this component lists the scenarios of that year,
 * guarantees the default "Planning" scenario exists (the backend creates it on
 * first list), and reports the selection upward so it can persist in
 * `planningScenarioId`.
 *
 * Creating a scenario takes an optional "Start from" source: a new scenario and
 * a duplicated one are the same act with a different starting point, so they are
 * one control rather than two competing affordances. Picking a source runs the
 * ordinary roll-forward (saveScenario then cloneScenario) into the scenario that
 * was just minted — empty by construction, which is what the clone requires.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Layers, Pencil, Plus, Settings, Trash2 } from "lucide-react";
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  MenuDivider,
  MenuItem,
  TextField,
  iconSize,
} from "@/components/ui";
import { ScenarioDto } from "../../shared/positions/ipc";
import {
  cloneScenario,
  deleteScenario,
  listScenarios,
  saveScenario,
} from "../../services/scenarioService";
import ContextChip from "../ContextChip";
import {
  renderScenarioSourceValue,
  scenarioSourceItems,
  scenarioSourceLabel,
} from "./scenarioSourceOptions";

export interface ScenarioPickerProps {
  ou: string | null;
  /** Budget year the scenarios belong to (persisted setting). */
  year: number;
  /** Persisted planning-scenario id ("" = none chosen yet). */
  selectedId: string;
  /** Report a selection so the caller persists it. */
  onSelect: (scenarioId: string) => void;
  onError: (message: string) => void;
}

export default function ScenarioPicker({
  ou,
  year,
  selectedId,
  onSelect,
  onError,
}: ScenarioPickerProps) {
  const [scenarios, setScenarios] = useState<ScenarioDto[]>([]);
  const [manageOpen, setManageOpen] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  /** "" = start empty. Otherwise the scenario id to copy in, any year. */
  const [newSource, setNewSource] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!ou) {
      setScenarios([]);
      return;
    }
    try {
      // Passing the year makes the backend ensure the default "Planning"
      // scenario exists for it.
      setScenarios(await listScenarios(ou, year));
    } catch (error) {
      console.error("Failed to load scenarios:", error);
      onError(error instanceof Error ? error.message : "Failed to load scenarios");
    }
  }, [ou, year, onError]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const scenariosForYear = useMemo(
    () => scenarios.filter((s) => s.year === year),
    [scenarios, year]
  );

  // Heal the persisted selection: if it doesn't belong to this year's list,
  // fall back to "Planning" (or the first scenario) and persist that instead.
  useEffect(() => {
    if (scenariosForYear.length === 0) return;
    if (scenariosForYear.some((s) => s.id === selectedId)) return;
    const fallback =
      scenariosForYear.find((s) => s.label === "Planning") ?? scenariosForYear[0];
    onSelect(fallback.id);
  }, [scenariosForYear, selectedId, onSelect]);

  const selectedLabel =
    scenariosForYear.find((s) => s.id === selectedId)?.label ?? "Scenario";

  const handleCreate = async () => {
    if (!ou || !newLabel.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const created = await saveScenario(ou, { year, label: newLabel.trim() });

      if (newSource) {
        try {
          const result = await cloneScenario(ou, newSource, created.id);
          setNotice(
            `Copied ${result.positions} position${
              result.positions === 1 ? "" : "s"
            } into ${created.label}.`
          );
        } catch (cloneError) {
          // The scenario row exists but is empty and not what was asked for.
          // Undo it rather than leaving an orphan in the chip menu.
          try {
            await deleteScenario(ou, created.id);
          } catch {
            // The copy failure is the one worth reporting.
          }
          throw cloneError;
        }
      }

      setNewLabel("");
      setNewSource("");
      await reload();
      onSelect(created.id);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Failed to create scenario");
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (scenario: ScenarioDto) => {
    if (!ou || !renameValue.trim()) return;
    setBusy(true);
    try {
      await saveScenario(ou, {
        id: scenario.id,
        year: scenario.year,
        label: renameValue.trim(),
      });
      setRenamingId(null);
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Failed to rename scenario");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (scenario: ScenarioDto) => {
    if (!ou) return;
    setBusy(true);
    try {
      await deleteScenario(ou, scenario.id);
      await reload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Failed to delete scenario");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ContextChip
        icon={<Layers size={19} />}
        label={selectedLabel}
        tooltip="Planning scenario — the what-if version positions are entered against"
        disabled={!ou}
      >
        {(close) => [
          ...scenariosForYear.map((scenario) => (
            <MenuItem
              key={scenario.id}
              selected={scenario.id === selectedId}
              onClick={() => {
                onSelect(scenario.id);
                close();
              }}
            >
              <ListItemIcon className="min-w-8">
                {scenario.id === selectedId && <Check size={iconSize.small} />}
              </ListItemIcon>
              <ListItemText primary={scenario.label} />
            </MenuItem>
          )),
          <MenuDivider key="divider" />,
          <MenuItem
            key="manage"
            onClick={() => {
              setNotice(null);
              setManageOpen(true);
              close();
            }}
          >
            <ListItemIcon className="min-w-8">
              <Settings size={iconSize.small} />
            </ListItemIcon>
            <ListItemText primary="Manage scenarios…" />
          </MenuItem>,
        ]}
      </ContextChip>

      <Dialog
        open={manageOpen}
        onClose={busy ? undefined : () => setManageOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Scenarios — {year}</DialogTitle>
        <DialogContent>
          <List dense>
            {scenariosForYear.map((scenario) => (
              <ListItem
                key={scenario.id}
                secondaryAction={
                  <div className="flex gap-1">
                    <IconButton
                      size="small"
                      onClick={() => {
                        setRenamingId(scenario.id);
                        setRenameValue(scenario.label);
                      }}
                      disabled={busy}
                    >
                      <Pencil size={iconSize.small} />
                    </IconButton>
                    <IconButton
                      size="small"
                      onClick={() => void handleDelete(scenario)}
                      disabled={busy || scenariosForYear.length === 1}
                    >
                      <Trash2 size={iconSize.small} />
                    </IconButton>
                  </div>
                }
              >
                {renamingId === scenario.id ? (
                  <TextField
                    size="small"
                    value={renameValue}
                    onChange={(event) => setRenameValue(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void handleRename(scenario);
                      if (event.key === "Escape") setRenamingId(null);
                    }}
                    onBlur={() => void handleRename(scenario)}
                    autoFocus
                    className="mr-12"
                  />
                ) : (
                  <ListItemText
                    primary={scenario.label}
                    secondary={scenario.id === selectedId ? "Selected" : undefined}
                  />
                )}
              </ListItem>
            ))}
            {scenariosForYear.length === 0 && (
              <p className="py-2 text-body2 text-muted">
                No scenarios for {year} yet — create one below.
              </p>
            )}
          </List>

          <Divider className="mb-4 mt-2" />

          <span className="block text-overline text-muted">
            New scenario
          </span>

          <div className="mt-2 flex flex-col gap-4">
            <TextField
              size="small"
              label="Name"
              placeholder="e.g. Aggressive hiring"
              value={newLabel}
              onChange={(event) => setNewLabel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleCreate();
              }}
              disabled={busy}
              fullWidth
            />

            {/* Sources span every year, so this is also the discoverable home of
                the roll-forward: "new 2027 scenario, start from 2026 —
                Planning". Empty stays the default — a copy is the slow,
                surprising outcome and must never happen by accident. */}
            <TextField
              select
              size="small"
              label="Start from"
              value={newSource}
              onChange={(event) => setNewSource(event.target.value)}
              disabled={busy}
              fullWidth
              // displayEmpty means the field always shows text (and so the
              // label stays shrunk).
              SelectProps={{
                displayEmpty: true,
                renderValue: renderScenarioSourceValue(scenarios, "Empty"),
              }}
              helperText={
                newSource
                  ? `Copies every position, pay detail and block value from ${scenarioSourceLabel(
                      scenarios,
                      newSource
                    )}, including ones marked inactive. The copy is independent — editing it will not change the source.`
                  : "Enter positions manually."
              }
            >
              {[
                <MenuItem key="empty" value="">
                  Empty
                </MenuItem>,
                ...scenarioSourceItems(scenarios, { currentYear: year }),
              ]}
            </TextField>

            <div className="flex justify-end">
              <Button
                variant="contained"
                disableElevation
                startIcon={
                  busy ? (
                    <CircularProgress size={16} color="inherit" />
                  ) : (
                    <Plus />
                  )
                }
                onClick={() => void handleCreate()}
                disabled={busy || !newLabel.trim()}
              >
                {newSource ? "Create & copy" : "Add"}
              </Button>
            </div>
          </div>

          {notice && (
            <Alert
              severity="success"
              onClose={() => setNotice(null)}
              className="mt-4"
            >
              {notice}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setManageOpen(false)} disabled={busy}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
