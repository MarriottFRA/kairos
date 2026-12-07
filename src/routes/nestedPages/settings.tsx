import React, { useState, useEffect } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";
import {
  Card,
  CardContent,
  FormControl,
  FormLabel,
  RadioGroup,
  FormControlLabel,
  Radio,
  Divider,
  Combobox,
  createFilterOptions,
  Alert,
  CircularProgress,
  Button,
  Slider,
  Switch,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
} from "@/components/ui";
import AccountPortalActions from "../../components/account/AccountPortalActions";
import { useSettingsStore } from "../../store/settings";
import authService, { Hotel } from "../../services/auth";
import {
  getMappingTablesStatus,
  rebuildMappingTables,
} from "../../services/mappingTablesService";
import type {
  MappingSyncResult,
  MappingTablesStatus,
} from "../../shared/mappingTables/types";
import LegacyImportCard from "../../components/settings/LegacyImportCard";
import OracleImportCard from "../../components/settings/OracleImportCard";
import StorageCleanupCard from "../../components/settings/StorageCleanupCard";
import ClusterRecoveryCard from "../../components/settings/ClusterRecoveryCard";
import SupportToolsCard from "../../components/settings/SupportToolsCard";
import TermsCard from "../../components/settings/TermsCard";

// Admins carry far more hotels than they can scroll. Match on everything shown
// in the row (name, OU, city, country) so any of them is a usable search term.
const hotelFilter = createFilterOptions<Hotel>({
  stringify: (h) =>
    [h.hotel_name, h.ou, h.city, h.country].filter(Boolean).join(" "),
});

export default function Settings() {
  const themeMode = useSettingsStore((s) => s.themeMode);
  const setThemeMode = useSettingsStore((s) => s.setThemeMode);
  const uiScaleMode = useSettingsStore((s) => s.uiScaleMode);
  const uiScale = useSettingsStore((s) => s.uiScale);
  const setUiScale = useSettingsStore((s) => s.setUiScale);
  const resetUiScaleToAuto = useSettingsStore((s) => s.resetUiScaleToAuto);
  const selectedHotelOu = useSettingsStore((s) => s.selectedHotelOu);
  const setSelectedHotelOu = useSettingsStore((s) => s.setSelectedHotelOu);
  const planningScenarioId = useSettingsStore((s) => s.planningScenarioId);

  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [loadingHotels, setLoadingHotels] = useState(false);
  const [hotelsError, setHotelsError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Mapping reference tables (cached account/department maps + combos).
  const [mappingStatus, setMappingStatus] = useState<MappingTablesStatus | null>(
    null
  );
  const [isRebuilding, setIsRebuilding] = useState(false);
  const [mappingMessage, setMappingMessage] = useState<{
    severity: "success" | "info" | "warning" | "error";
    text: string;
  } | null>(null);

  // DEV ONLY: the revealed secure-DB key, fed to the db:browse export so
  // kairos_secure.db can be opened in DB Browser. Gated on import.meta.env.DEV so
  // this whole block — state, handler, and the card below — is dead-code-
  // eliminated from production.
  const [devKeyHex, setDevKeyHex] = useState<string | null>(null);
  const [devKeyError, setDevKeyError] = useState<string | null>(null);

  const handleRevealDevKey = async () => {
    setDevKeyError(null);
    try {
      const envelope: any = await window.ipcApi.sendIpcRequest(
        "app:dev-secure-db-key"
      );
      const { keyHex } = (envelope?.data ?? envelope) as { keyHex: string };
      setDevKeyHex(keyHex);
    } catch (err: any) {
      // Thrown when locked ("sign in first") or in a packaged build.
      setDevKeyError(err?.message || "Could not reveal the secure DB key");
    }
  };

  const loadHotels = async () => {
    try {
      setLoadingHotels(true);
      setHotelsError(null);
      const hotelList = await authService.getHotels();
      setHotels(hotelList);
    } catch (err: any) {
      console.error("Failed to load hotels:", err);
      setHotelsError(err.message || "Failed to load hotels");
    } finally {
      setLoadingHotels(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadHotels();
  }, []);

  const loadMappingStatus = async () => {
    try {
      setMappingStatus(await getMappingTablesStatus());
    } catch (err) {
      console.error("Failed to load mapping tables status:", err);
    }
  };

  useEffect(() => {
    loadMappingStatus();
  }, []);

  const handleRefreshHotels = async () => {
    setIsRefreshing(true);
    await loadHotels();
  };

  const describeOutcome = (result: MappingSyncResult): {
    severity: "success" | "info" | "warning" | "error";
    text: string;
  } => {
    switch (result.outcome) {
      case "synced":
        return { severity: "success", text: "Mapping tables rebuilt from the server." };
      case "up-to-date":
        return { severity: "info", text: "Mapping tables were already up to date." };
      case "unavailable":
        return {
          severity: "warning",
          text: "No mapping tables are published on the server yet.",
        };
      default:
        return {
          severity: "error",
          text: result.message || "Failed to rebuild mapping tables.",
        };
    }
  };

  const handleRebuildMappingTables = async () => {
    setIsRebuilding(true);
    setMappingMessage(null);
    try {
      const result = await rebuildMappingTables();
      setMappingStatus(result.status);
      setMappingMessage(describeOutcome(result));
    } catch (err: any) {
      console.error("Failed to rebuild mapping tables:", err);
      setMappingMessage({
        severity: "error",
        text: err?.message || "Failed to rebuild mapping tables.",
      });
    } finally {
      setIsRebuilding(false);
    }
  };

  // Rebuild database (danger zone): drop & recreate every feature table in both
  // stores from the current schema baseline. Wipes all planning data; keeps the
  // session and app settings. Gated behind an explicit confirmation dialog.
  const [rebuildDbOpen, setRebuildDbOpen] = useState(false);
  const [isRebuildingDb, setIsRebuildingDb] = useState(false);
  const [rebuildDbError, setRebuildDbError] = useState<string | null>(null);

  const handleRebuildDatabase = async () => {
    setIsRebuildingDb(true);
    setRebuildDbError(null);
    try {
      await window.ipcApi.sendIpcRequest("app:rebuild-database");
      // The in-memory renderer state (scenarios, positions, …) is now stale —
      // reload to re-read the freshly rebuilt, empty stores.
      window.location.reload();
    } catch (err: any) {
      console.error("Failed to rebuild database:", err);
      setRebuildDbError(err?.message || "Failed to rebuild the database.");
      setIsRebuildingDb(false);
    }
  };

  const handleThemeChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const mode = event.target.value as "light" | "dark";
    await setThemeMode(mode);
  };

  const handleHotelChange = async (ou: string) => {
    await setSelectedHotelOu(ou);
  };

  return (
    <div className="mx-auto max-w-[800px]">
      <h4 className="mb-6 text-h4 font-semibold">Settings</h4>

      {/* One gap rule for the whole page. Cards must NOT carry their own
          mt/mb — this column owns the rhythm, so a new card can never land
          flush against its neighbour. (Dialogs the cards render are
          portalled, so they add no phantom gap here.) */}
      <div className="flex flex-col gap-4">
        {/* Everything in this card is owned by the Atlas portal: a desktop
            session that has not verified a device cannot reach the access API
            at all, so none of it can be built in-app. */}
        <Card variant="outlined" className="rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <CardContent>
            <h6 className="mb-4 text-h6 font-semibold">Account &amp; access</h6>
            <Divider className="mb-4" />
            <p className="mb-4 text-body2 text-muted">
              Your account details, access requests, device approvals and
              permissions are managed on the Atlas portal.
            </p>
            <AccountPortalActions label="Open Atlas portal" />
          </CardContent>
        </Card>

        <Card variant="outlined" className="rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <CardContent>
            <h6 className="mb-4 text-h6 font-semibold">Appearance</h6>
            <Divider className="mb-6" />

            <FormControl component="fieldset">
              <FormLabel component="legend" className="mb-4">
                Theme
              </FormLabel>
              <RadioGroup value={themeMode} onChange={handleThemeChange}>
                <FormControlLabel
                  value="light"
                  control={<Radio />}
                  label={
                    <span className="block">
                      <span className="block text-body1">Light</span>
                      <span className="block text-body2 text-muted">
                        Clean and bright interface
                      </span>
                    </span>
                  }
                  className="mb-2"
                />
                <FormControlLabel
                  value="dark"
                  control={<Radio />}
                  label={
                    <span className="block">
                      <span className="block text-body1">Dark</span>
                      <span className="block text-body2 text-muted">
                        Easy on the eyes in low light
                      </span>
                    </span>
                  }
                />
              </RadioGroup>
            </FormControl>

            <Divider className="my-6" />

            <FormControl component="fieldset" className="w-full">
              <FormLabel component="legend" className="mb-2">
                Display Scale
              </FormLabel>
              <div className="mb-2 flex items-center justify-between">
                <FormControlLabel
                  control={
                    <Switch
                      checked={uiScaleMode === "auto"}
                      onChange={(e) =>
                        e.target.checked ? resetUiScaleToAuto() : setUiScale(uiScale || 1)
                      }
                    />
                  }
                  label="Auto (fit to window size)"
                />
                <Button
                  size="small"
                  onClick={() => resetUiScaleToAuto()}
                  disabled={uiScaleMode === "auto"}
                  className="normal-case"
                >
                  Reset to Auto
                </Button>
              </div>
              <div className="px-2">
                <Slider
                  value={Math.round((uiScale || 1) * 100)}
                  min={50}
                  max={100}
                  step={5}
                  marks={[
                    { value: 50, label: "50%" },
                    { value: 75, label: "75%" },
                    { value: 100, label: "100%" },
                  ]}
                  valueLabelDisplay="auto"
                  valueLabelFormat={(v) => `${v}%`}
                  disabled={uiScaleMode === "auto"}
                  onChange={(_, v) => setUiScale((v as number) / 100)}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption text-muted">
                    {uiScaleMode === "auto"
                      ? "Automatically sized to the app window — larger windows show the UI at full size, smaller windows scale it down."
                      : `Manual scale: ${Math.round((uiScale || 1) * 100)}%`}
                  </span>
                  <Button
                    size="small"
                    startIcon={<RefreshCw />}
                    onClick={() => window.location.reload()}
                    className="shrink-0 normal-case"
                  >
                    Reload to apply
                  </Button>
                </div>
              </div>
            </FormControl>
          </CardContent>
        </Card>
        <Card variant="outlined" className="rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <CardContent>
            <div className="mb-4 flex items-center justify-between">
              <h6 className="text-h6 font-semibold">Hotel Settings</h6>
              <Button
                variant="outlined"
                size="small"
                startIcon={<RefreshCw />}
                onClick={handleRefreshHotels}
                disabled={isRefreshing}
                className="min-w-0 rounded px-4 normal-case"
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </Button>
            </div>
            <Divider className="mb-6" />

            {hotelsError && (
              <Alert severity="error" className="mb-4">
                {hotelsError}
              </Alert>
            )}

            <FormControl fullWidth>
              <Combobox
                id="hotel-select"
                options={hotels}
                value={hotels.find((h) => h.ou === selectedHotelOu) ?? null}
                onChange={(hotel) => handleHotelChange(hotel?.ou ?? "")}
                disabled={loadingHotels}
                loading={loadingHotels}
                autoHighlight
                filterOptions={hotelFilter}
                getOptionLabel={(h) => `${h.hotel_name} (${h.ou})`}
                isOptionEqualToValue={(a, b) => a.ou === b.ou}
                noOptionsText="No matching hotel"
                label="Select Hotel OU"
                placeholder="Type to search name, OU, city or country"
                renderOption={(hotel) => (
                  <div>
                    <p className="text-body1">
                      {hotel.hotel_name} ({hotel.ou})
                    </p>
                    <span className="text-caption text-muted">
                      {hotel.room_count} rooms
                      {hotel.city && hotel.country && ` • ${hotel.city}, ${hotel.country}`}
                      {hotel.currency && ` • ${hotel.currency}`}
                    </span>
                  </div>
                )}
              />
              {loadingHotels && (
                <div className="mt-4 flex justify-center">
                  <CircularProgress size={20} />
                </div>
              )}
            </FormControl>

            {selectedHotelOu && hotels.find((h) => h.ou === selectedHotelOu) && (
              <>
                <Divider className="my-6" />
                <h6 className="mb-4 text-subtitle1 font-semibold">Hotel Details</h6>
                <div className="grid grid-cols-1 gap-4 min-[600px]:grid-cols-2">
                  <div>
                    <TextField
                      fullWidth
                      label="Currency"
                      value={hotels.find((h) => h.ou === selectedHotelOu)?.currency || ""}
                      readOnly
                      variant="outlined"
                    />
                  </div>
                  <div>
                    <TextField
                      fullWidth
                      label="Country"
                      value={hotels.find((h) => h.ou === selectedHotelOu)?.country || ""}
                      readOnly
                      variant="outlined"
                    />
                  </div>
                  <div>
                    <TextField
                      fullWidth
                      label="City"
                      value={hotels.find((h) => h.ou === selectedHotelOu)?.city || ""}
                      readOnly
                      variant="outlined"
                    />
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
        <Card variant="outlined" className="rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <CardContent>
            <div className="mb-4 flex items-center justify-between">
              <h6 className="text-h6 font-semibold">Mapping Tables</h6>
              <Button
                variant="outlined"
                size="small"
                color="warning"
                startIcon={
                  isRebuilding ? <CircularProgress size={16} /> : <RefreshCw />
                }
                onClick={handleRebuildMappingTables}
                disabled={isRebuilding}
                className="min-w-0 rounded px-4 normal-case"
              >
                {isRebuilding ? "Rebuilding..." : "Clear & Rebuild"}
              </Button>
            </div>
            <Divider className="mb-4" />

            <p className="mb-4 text-body2 text-muted">
              Cached account and department maps plus their valid combinations.
              These sync automatically when the server publishes a new version;
              use Clear &amp; Rebuild to force a fresh download.
            </p>

            {mappingMessage && (
              <Alert severity={mappingMessage.severity} className="mb-4">
                {mappingMessage.text}
              </Alert>
            )}

            <div className="grid grid-cols-2 gap-4 min-[600px]:grid-cols-4">
              <div>
                <TextField
                  fullWidth
                  label="Account maps"
                  value={mappingStatus?.counts.accountMaps ?? 0}
                  readOnly
                  variant="outlined"
                  size="small"
                />
              </div>
              <div>
                <TextField
                  fullWidth
                  label="Department maps"
                  value={mappingStatus?.counts.departmentMaps ?? 0}
                  readOnly
                  variant="outlined"
                  size="small"
                />
              </div>
              <div>
                <TextField
                  fullWidth
                  label="Combos"
                  value={mappingStatus?.counts.combos ?? 0}
                  readOnly
                  variant="outlined"
                  size="small"
                />
              </div>
              <div>
                <TextField
                  fullWidth
                  label="Version"
                  value={mappingStatus?.version ?? "—"}
                  readOnly
                  variant="outlined"
                  size="small"
                />
              </div>
            </div>

            {mappingStatus?.lastSyncedAt && (
              <span className="mt-4 block text-caption text-muted">
                Last synced {new Date(mappingStatus.lastSyncedAt).toLocaleString()}
              </span>
            )}
          </CardContent>
        </Card>

        {/* One-shot migration off the Excel tool. Self-contained: everything it
            needs lives under components/settings + main/legacyImport. */}
        <LegacyImportCard
          ou={selectedHotelOu ?? ""}
          scenarioId={planningScenarioId}
        />

        {/* Append the associates an Oracle HR export lists to the selected plan
            (the port of the Excel tool's Add_New_Rows_Oracle macro). Unlike the
            legacy import this one runs into a plan that already has positions.
            Self-contained: components/settings + main/oracleImport. */}
        <OracleImportCard
          ou={selectedHotelOu ?? ""}
          scenarioId={planningScenarioId}
        />

        {/* Purge soft-deleted rows from both stores (all hotels). Self-contained:
            everything it needs lives in components/settings + main/maintenance. */}
        <StorageCleanupCard />

        {/* Rebuild missing hotel-cluster definitions from the ratios stamped on
            synced positions. Self-contained: components/settings +
            main/hotelClusters/recover. */}
        <ClusterRecoveryCard />

        {/* What was accepted on this device, and the text itself. The acceptance
            is taken once by the shell's gate — this card only replays it. */}
        <TermsCard />

        <Card
          variant="outlined"
          className="rounded-lg border-error shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
        >
          <CardContent>
            <div className="mb-4 flex items-center gap-2">
              <TriangleAlert className="text-error" />
              <h6 className="text-h6 font-semibold text-error">Danger Zone</h6>
            </div>
            <Divider className="mb-4" />

            <h6 className="mb-2 text-subtitle1 font-semibold">Rebuild database</h6>
            <p className="mb-4 text-body2 text-muted">
              Drops and recreates the local databases from the current schema. Use
              this only if the app reports a database error that a restart does not
              fix. This <strong>permanently deletes all planning data</strong> —
              every scenario, position, cost component, calendar, budget import,
              KPI driver, block, hotel cluster and any manual input. Your sign-in,
              device, and app settings are kept. This cannot be undone.
            </p>

            <Button
              variant="outlined"
              color="error"
              startIcon={<TriangleAlert />}
              onClick={() => {
                setRebuildDbError(null);
                setRebuildDbOpen(true);
              }}
              className="normal-case"
            >
              Rebuild database…
            </Button>

            {rebuildDbError && (
              <Alert severity="error" className="mt-4">
                {rebuildDbError}
              </Alert>
            )}
          </CardContent>
        </Card>

        <Dialog
          open={rebuildDbOpen}
          onClose={() => {
            if (!isRebuildingDb) setRebuildDbOpen(false);
          }}
          maxWidth="xs"
        >
          <DialogTitle className="flex items-center gap-2">
            <TriangleAlert className="text-error" />
            Rebuild database?
          </DialogTitle>
          <DialogContent>
            <DialogContentText>
              This permanently deletes <strong>all planning data</strong> in this
              install — scenarios, positions, cost components, calendars, budget
              imports, KPI drivers, blocks, hotel clusters and manual input. Your
              sign-in and app settings are kept. This cannot be undone.
            </DialogContentText>
            <DialogContentText className="mt-4">
              The app will reload once the rebuild finishes.
            </DialogContentText>
            {rebuildDbError && (
              <Alert severity="error" className="mt-4">
                {rebuildDbError}
              </Alert>
            )}
          </DialogContent>
          <DialogActions className="px-6 pb-4">
            <Button
              onClick={() => setRebuildDbOpen(false)}
              disabled={isRebuildingDb}
              className="normal-case"
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              color="error"
              onClick={handleRebuildDatabase}
              disabled={isRebuildingDb}
              startIcon={
                isRebuildingDb ? <CircularProgress size={16} color="inherit" /> : undefined
              }
              className="normal-case"
            >
              {isRebuildingDb ? "Rebuilding…" : "Delete everything & rebuild"}
            </Button>
          </DialogActions>
        </Dialog>

        <SupportToolsCard />

        {import.meta.env.DEV && (
          <Card
            variant="outlined"
            className="rounded-lg border-dashed opacity-90"
          >
            <CardContent>
              <span className="block text-overline font-bold uppercase text-muted">
                Developer · dev build only
              </span>
              <h6 className="mb-2 text-h6 font-semibold">Secure database key</h6>
              <Divider className="mb-4" />

              <p className="mb-4 text-body2 text-muted">
                Reveals the derived key for <code>kairos_secure.db</code>, assembled
                from this session's local + server halves. Feed it to{" "}
                <code>db:browse</code>, which writes a throwaway SQLCipher copy you
                can open in DB Browser for SQLite (the live store's ChaCha20 scheme
                cannot be opened there directly). One-way and deleted on exit — no
                plaintext ever hits disk. You must be signed in; this control does
                not exist in packaged builds.
              </p>

              <Button
                variant="outlined"
                color="warning"
                onClick={handleRevealDevKey}
                className="normal-case"
              >
                {devKeyHex ? "Re-reveal key" : "Reveal secure DB key"}
              </Button>

              {devKeyError && (
                <Alert severity="error" className="mt-4">
                  {devKeyError}
                </Alert>
              )}

              {devKeyHex && (
                <div className="mt-4">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-caption text-muted">
                      Run this from the repo root:
                    </span>
                    <Button
                      size="small"
                      onClick={() =>
                        void navigator.clipboard.writeText(
                          `npm run db:browse -- --key ${devKeyHex}`
                        )
                      }
                      className="normal-case"
                    >
                      Copy command
                    </Button>
                  </div>
                  <pre className="m-0 select-all whitespace-pre-wrap break-all rounded bg-hover p-3 font-mono text-[0.8125rem]">
                    {`npm run db:browse -- --key ${devKeyHex}`}
                  </pre>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <div className="mt-8 pb-4 text-center">
        <span className="text-caption text-muted">
          Kairos Version {__APP_VERSION__}
        </span>
      </div>
    </div>
  );
}
