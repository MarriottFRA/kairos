/**
 * SsSchemeDialog — configure the permanent National Insurance / Social Security
 * block: its progressive rate bands, optional monthly/yearly caps, the GL
 * account, and whether Base Salary is in the contributory base. Opened from the
 * NI block's cog on the positions grid. The parent orchestrates the two saves
 * (scheme + block); this dialog only gathers and validates the input.
 *
 * A 0%-rate first band is the tax-free allowance; leave the top band's "Up to"
 * blank for "and above".
 *
 * The Add-block dialog's "Ready-made" tab can hand a country preset in. That
 * only seeds the form — nothing is written until the user reads the rates and
 * saves — which is the whole reason statutory presets do not insert on click
 * the way the block presets do.
 */

import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  iconSize,
} from "@/components/ui";
import { BlockAccountSource, BlockDto } from "../../shared/blocks/ipc";
import BlockAccountSection from "../blocks/BlockAccountSection";
import { AccountOption } from "../../shared/mappingTables/types";
import {
  SsSchemeInput,
  validateSsSchemeInput,
} from "../../shared/socialSecurity/ipc";
import {
  SS_PRESET_DISCLAIMER,
  SsCountryPreset,
} from "../../shared/socialSecurity/presets";
import {
  SocialSecurityScheme,
  SsAccumulationMode,
  SS_MAX_BRACKETS,
} from "../../shared/engine/types";

const MONTH_NAMES = Array.from({ length: 12 }, (_, m) =>
  new Date(2000, m, 1).toLocaleString("en", { month: "long" })
);

/** What the dialog hands back — the parent resolves the scheme id + saves. The
 *  contributory base now lives on the scheme itself; only the GL account (and
 *  how it is chosen: typed, per row, or following another block / a position
 *  column) is a block-level property. */
export interface SsSchemeDialogSave {
  scheme: SsSchemeInput;
  accountCode: string;
  /** false = each row picks its own account (the grid grows a column). */
  accountLocked: boolean;
  accountSource?: BlockAccountSource;
}

export interface SsSchemeDialogProps {
  open: boolean;
  /** The SS block being edited (carries the attached scheme id + account), or
   *  null when adding a new scheme. */
  niBlock: BlockDto | null;
  /** All schemes for the OU (from blocks:list) — to seed the attached one. */
  schemes: SocialSecurityScheme[];
  /** All blocks for the OU — the non-SS ones are the base-membership candidates. */
  blocks: BlockDto[];
  accounts: AccountOption[];
  /** Create mode only — a country preset to seed the bands, caps and account
   *  from. Ignored when editing an existing scheme. */
  preset?: SsCountryPreset;
  saving?: boolean;
  onClose: () => void;
  onSave: (save: SsSchemeDialogSave) => void;
  /** Save the config, then run the opening-balance pre-sim. */
  onRecompute: (save: SsSchemeDialogSave) => void;
  /** Edit mode only — remove the block (its column). Page shows undo. */
  onDelete?: (block: BlockDto) => void;
}

interface BandRow {
  upTo: string; // blank = no upper limit (only valid on the last band)
  rate: string; // percent, e.g. "12" for 12%
}

function toNullableNumber(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : NaN;
}

export default function SsSchemeDialog({
  open,
  niBlock,
  schemes,
  blocks,
  accounts,
  preset,
  saving,
  onClose,
  onSave,
  onRecompute,
  onDelete,
}: SsSchemeDialogProps) {
  const attached = useMemo(
    () =>
      niBlock?.ssSchemeId
        ? schemes.find((scheme) => scheme.id === niBlock.ssSchemeId)
        : undefined,
    [niBlock, schemes]
  );

  // The non-SS blocks are the custom base-membership candidates (a scheme never
  // includes another SS block). Keyed by costDefId — the id stored in the base.
  const baseCandidates = useMemo(
    () => blocks.filter((block) => block.blockType !== "SOCIAL_SECURITY"),
    [blocks]
  );

  const [label, setLabel] = useState("National Insurance");
  const [bands, setBands] = useState<BandRow[]>([{ upTo: "", rate: "0" }]);
  const [monthlyCap, setMonthlyCap] = useState("");
  const [yearlyCap, setYearlyCap] = useState("");
  const [accountCode, setAccountCode] = useState("");
  const [accountLocked, setAccountLocked] = useState(true);
  const [accountSource, setAccountSource] = useState<BlockAccountSource | undefined>(undefined);
  const [includeBaseSalary, setIncludeBaseSalary] = useState(true);
  const [includeVacation, setIncludeVacation] = useState(true);
  const [baseComponentIds, setBaseComponentIds] = useState<string[]>([]);
  const [accumulationMode, setAccumulationMode] = useState<SsAccumulationMode>("CUMULATIVE");
  const [taxYearStartMonth, setTaxYearStartMonth] = useState(1);
  const [error, setError] = useState<string | null>(null);

  // A preset only applies on create — an attached scheme always wins, so
  // reopening the cog on a configured block never re-seeds from a catalogue.
  const seed = attached ? undefined : preset;

  useEffect(() => {
    if (!open) return;
    setError(null);
    setAccountCode(niBlock?.accountCode ?? seed?.defaultAccountCode ?? "");
    setAccountLocked(niBlock?.accountLocked ?? true);
    setAccountSource(niBlock?.accountSource);
    setIncludeBaseSalary(
      attached?.includeBaseSalary ?? seed?.scheme.includeBaseSalary ?? true
    );
    setIncludeVacation(
      attached?.includeVacation ?? seed?.scheme.includeVacation ?? true
    );
    setBaseComponentIds(attached?.baseComponentIds ? [...attached.baseComponentIds] : []);
    setAccumulationMode(
      attached?.accumulationMode ?? seed?.scheme.accumulationMode ?? "CUMULATIVE"
    );
    setTaxYearStartMonth(
      attached?.taxYearStartMonth ?? seed?.scheme.taxYearStartMonth ?? 1
    );
    if (attached) {
      setLabel(attached.label);
      setBands(
        attached.brackets.map((bracket) => ({
          upTo: bracket.upTo === null ? "" : String(bracket.upTo),
          rate: String(bracket.rate * 100),
        }))
      );
      setMonthlyCap(attached.monthlyCap === null ? "" : String(attached.monthlyCap));
      setYearlyCap(attached.yearlyCap === null ? "" : String(attached.yearlyCap));
    } else if (seed) {
      setLabel(seed.scheme.label);
      // The catalogue stores rates as fractions; this dialog is the only place
      // that speaks percent, in both directions.
      setBands(
        seed.scheme.brackets.map((bracket) => ({
          upTo: bracket.upTo === null ? "" : String(bracket.upTo),
          rate: String(bracket.rate * 100),
        }))
      );
      setMonthlyCap(seed.scheme.monthlyCap === null ? "" : String(seed.scheme.monthlyCap));
      setYearlyCap(seed.scheme.yearlyCap === null ? "" : String(seed.scheme.yearlyCap));
    } else {
      setLabel(niBlock?.label && niBlock.label !== "National Insurance" ? niBlock.label : "National Insurance");
      setBands([{ upTo: "", rate: "0" }]);
      setMonthlyCap("");
      setYearlyCap("");
    }
  }, [open, attached, niBlock, seed]);

  const toggleBaseComponent = (costDefId: string, checked: boolean) =>
    setBaseComponentIds((ids) =>
      checked ? [...new Set([...ids, costDefId])] : ids.filter((id) => id !== costDefId)
    );

  const setBand = (index: number, patch: Partial<BandRow>) =>
    setBands((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const addBand = () =>
    setBands((rows) => (rows.length >= SS_MAX_BRACKETS ? rows : [...rows, { upTo: "", rate: "0" }]));
  const removeBand = (index: number) =>
    setBands((rows) => (rows.length <= 1 ? rows : rows.filter((_, i) => i !== index)));

  const build = (): SsSchemeInput => ({
    id: attached?.id,
    label: label.trim(),
    monthlyCap: toNullableNumber(monthlyCap),
    yearlyCap: toNullableNumber(yearlyCap),
    brackets: bands.map((band) => {
      const upToNum = toNullableNumber(band.upTo);
      const rateNum = Number(band.rate.trim());
      return {
        upTo: upToNum,
        rate: Number.isFinite(rateNum) ? rateNum / 100 : NaN,
      };
    }),
    accumulationMode,
    taxYearStartMonth: accumulationMode === "CUMULATIVE" ? taxYearStartMonth : 1,
    includeBaseSalary,
    includeVacation,
    // Keep only ids of blocks that still exist (a block may have been deleted).
    baseComponentIds: baseComponentIds.filter((id) =>
      baseCandidates.some((block) => block.costDefId === id)
    ),
  });

  const submit = (action: (save: SsSchemeDialogSave) => void) => {
    const scheme = build();
    try {
      validateSsSchemeInput(scheme);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That configuration is not valid.");
      return;
    }
    action({
      scheme,
      accountCode,
      accountLocked: accountSource ? true : accountLocked,
      accountSource,
    });
  };

  const cumulativeNonJan =
    accumulationMode === "CUMULATIVE" && taxYearStartMonth > 1;

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {niBlock ? "Social Security / National Insurance" : "Add Social Security / NI scheme"}
      </DialogTitle>
      <DialogContent>
        <div className="mt-2 flex flex-col gap-5">
          {seed && (
            <Alert severity="warning">
              <strong>{seed.flag} {seed.country}</strong> — {SS_PRESET_DISCLAIMER}
              {" "}
              {seed.blurb}
            </Alert>
          )}
          <p className="text-body2 text-muted">
            Contributions are worked out as progressive rate bands over the
            contributory base. A 0% first band is a tax-free allowance; leave the
            top band&apos;s “Up to” blank for “and above”.
          </p>

          <TextField
            label="Scheme name"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            error={label.trim() === ""}
            size="small"
            fullWidth
          />

          <div className="flex flex-col gap-2">
            <h6 className="text-subtitle2">Rate bands</h6>
            {bands.map((band, index) => {
              const isLast = index === bands.length - 1;
              return (
                <div key={index} className="flex items-center gap-2">
                  <TextField
                    label="Up to"
                    value={band.upTo}
                    onChange={(event) => setBand(index, { upTo: event.target.value })}
                    placeholder={isLast ? "no limit" : ""}
                    size="small"
                    type="number"
                    className="flex-1"
                  />
                  <TextField
                    label="Rate"
                    value={band.rate}
                    onChange={(event) => setBand(index, { rate: event.target.value })}
                    size="small"
                    type="number"
                    className="w-[120px]"
                    endAdornment={<InputAdornment position="end">%</InputAdornment>}
                  />
                  <IconButton
                    aria-label="Remove band"
                    size="small"
                    onClick={() => removeBand(index)}
                    disabled={bands.length <= 1}
                  >
                    <Trash2 size={iconSize.small} />
                  </IconButton>
                </div>
              );
            })}
            <div>
              <Button
                size="small"
                startIcon={<Plus />}
                onClick={addBand}
                disabled={bands.length >= SS_MAX_BRACKETS}
              >
                Add band
              </Button>
            </div>
          </div>

          <Divider />

          <div className="flex gap-2">
            <TextField
              label="Monthly cap"
              value={monthlyCap}
              onChange={(event) => setMonthlyCap(event.target.value)}
              size="small"
              type="number"
              fullWidth
              helperText="Blank = no cap"
            />
            <TextField
              label="Yearly cap"
              value={yearlyCap}
              onChange={(event) => setYearlyCap(event.target.value)}
              size="small"
              type="number"
              fullWidth
              helperText="Blank = no cap"
            />
          </div>

          <Divider />

          <div className="flex flex-col gap-2">
            <h6 className="text-subtitle2">Accumulation</h6>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={accumulationMode}
              onChange={(_event, next: SsAccumulationMode | null) =>
                next && setAccumulationMode(next)
              }
            >
              <ToggleButton value="CUMULATIVE">Cumulative (annual)</ToggleButton>
              <ToggleButton value="PER_PERIOD">Per period (monthly)</ToggleButton>
            </ToggleButtonGroup>
            <span className="text-caption text-muted">
              {accumulationMode === "PER_PERIOD"
                ? "Each month is charged on its own (UK National Insurance). The yearly cap and opening balances do not apply."
                : "The base runs up across the tax year against the yearly cap (UK PAYE / annual schemes)."}
            </span>
            {accumulationMode === "CUMULATIVE" && (
              <TextField
                select
                label="Tax year starts"
                value={taxYearStartMonth}
                onChange={(event) => setTaxYearStartMonth(Number(event.target.value))}
                size="small"
                className="max-w-[220px]"
              >
                {MONTH_NAMES.map((name, index) => (
                  <MenuItem key={name} value={index + 1}>
                    {name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            {cumulativeNonJan && (
              <div>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => submit(onRecompute)}
                  disabled={saving}
                >
                  Recompute opening balances
                </Button>
                <span className="mt-1 block text-caption text-muted">
                  Saves, then estimates each position&apos;s prior-year contributions
                  carried into this tax year (this year&apos;s pay, no rise). Fills this
                  scheme&apos;s Opening base column — overridable per row.
                </span>
              </div>
            )}
          </div>

          <Divider />

          <BlockAccountSection
            accountCode={accountCode}
            accountLocked={accountLocked}
            accountSource={accountSource}
            blocks={blocks}
            selfId={niBlock?.id}
            accounts={accounts}
            typedHint={(code) =>
              code
                ? "The NI cost line posts to this account."
                : "No account: the NI line still calculates but is not included in the output."
            }
            onChange={(patch) => {
              if ("accountCode" in patch) setAccountCode(patch.accountCode ?? "");
              if ("accountLocked" in patch) setAccountLocked(patch.accountLocked ?? true);
              if ("accountSource" in patch) setAccountSource(patch.accountSource);
            }}
          />

          <Divider />

          <div className="flex flex-col gap-1">
            <h6 className="text-subtitle2">Contributory base</h6>
            <span className="text-caption text-muted">
              Which pay elements this scheme is charged on. Base Salary and Vacation
              are separate — contribute on either, both, or neither.
            </span>
            <FormControlLabel
              className="mx-0"
              control={
                <Checkbox
                  size="small"
                  checked={includeBaseSalary}
                  onChange={(event) => setIncludeBaseSalary(event.target.checked)}
                />
              }
              label={<span className="text-body2">Base Salary (excl. vacation)</span>}
            />
            <FormControlLabel
              className="mx-0"
              control={
                <Checkbox
                  size="small"
                  checked={includeVacation}
                  onChange={(event) => setIncludeVacation(event.target.checked)}
                />
              }
              label={<span className="text-body2">Vacation</span>}
            />
            {baseCandidates.map((block) => (
              <FormControlLabel
                className="mx-0"
                key={block.costDefId}
                control={
                  <Checkbox
                    size="small"
                    checked={baseComponentIds.includes(block.costDefId)}
                    onChange={(event) =>
                      toggleBaseComponent(block.costDefId, event.target.checked)
                    }
                  />
                }
                label={<span className="text-body2">{block.label}</span>}
              />
            ))}
          </div>

          {error && <Alert severity="error">{error}</Alert>}
        </div>
      </DialogContent>
      <DialogActions className="px-6 pb-4">
        {niBlock && onDelete && (
          <Button color="error" onClick={() => onDelete(niBlock)} disabled={saving}>
            Delete
          </Button>
        )}
        <div className="flex-1" />
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button variant="contained" onClick={() => submit(onSave)} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
