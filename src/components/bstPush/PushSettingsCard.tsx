/**
 * The push's behavior settings, in one visible place.
 *
 * Two kinds of setting live here: the GUARDS (what to do about the BST's own
 * allocation rows and its protection-locked cells — leave alone, overwrite, or
 * clear to 0) and the plain switches (backup, skip unused combos) that used to
 * sit loose on the page.
 *
 * The card collapses to save the grid its space, but its header caption always
 * spells out the current state — settings that silently change what a push
 * writes must never hide behind a cog. Expanding is for changing them, not for
 * finding out what they are.
 */

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  Button,
  Collapse,
  Divider,
  FormControlLabel,
  Paper,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  cn,
} from "@/components/ui";

import {
  BstPushOptions,
  GUARD_MODES,
  GuardMode,
} from "../../shared/bstPush/ipc";

/** Label + explanation per guard mode — shared with the page's report text. */
export const GUARD_MODE_META: Record<
  GuardMode,
  { label: string; hint: string }
> = {
  skip: {
    label: "Leave alone",
    hint: "Never touched — no values written, no clearing, whatever the clear rules say.",
  },
  overwrite: {
    label: "Overwrite",
    hint: "No guard: treated like any other row. Kairos values and the clear rules apply.",
  },
  clear: {
    label: "Clear to 0",
    hint: "Zeroed in every replaced or cleared month, rules or not. No values are written on top.",
  },
};

function GuardControl({
  title,
  description,
  value,
  consequence,
  disabled,
  onChange,
}: {
  title: string;
  description: string;
  value: GuardMode;
  /** Mode-specific caption; warning-toned for the destructive modes. */
  consequence: string | null;
  disabled: boolean;
  onChange: (mode: GuardMode) => void;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-0 flex-[1_1_280px]">
          <p className="text-body2 font-semibold">
            {title}
          </p>
          <span className="text-caption text-muted">
            {description}
          </span>
        </div>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={value}
          disabled={disabled}
          onChange={(_event, next: GuardMode | null) => {
            if (next) onChange(next);
          }}
        >
          {/* Native `title` rather than a Tooltip wrapper: the group joins
              its direct children into one control, and a wrapper in between
              would break that. */}
          {GUARD_MODES.map((mode) => (
            <ToggleButton
              key={mode}
              value={mode}
              title={GUARD_MODE_META[mode].hint}
              className="px-2.5 py-[3px] text-[0.75rem] leading-[1.75] normal-case"
            >
              {GUARD_MODE_META[mode].label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </div>
      {consequence && (
        <span
          className={cn(
            "mt-0.5 block text-caption",
            value === "skip" ? "text-muted" : "text-warning"
          )}
        >
          {consequence}
        </span>
      )}
    </div>
  );
}

export interface PushSettingsCardProps {
  options: BstPushOptions;
  onChange: (next: BstPushOptions) => void;
  /** Plan rows sitting on a BST allocation row — makes the captions concrete. */
  allocationRowCount: number;
  /** Plan rows with at least one protection-locked month cell. */
  protectedRowCount: number;
  /** For the skip-unused-combos heads-up, same as before the move here. */
  clearPrefixes: string[];
  /** The exceptions, so the heads-up does not overstate what the rules reach. */
  clearExcludes?: string[];
  /** Locks everything but backup — a refresh must not lock the plan options. */
  disabled?: boolean;
  /** Backup keeps its stricter gate: any in-flight work disables it. */
  backupDisabled?: boolean;
}

export default function PushSettingsCard({
  options,
  onChange,
  allocationRowCount,
  protectedRowCount,
  clearPrefixes,
  clearExcludes = [],
  disabled = false,
  backupDisabled = false,
}: PushSettingsCardProps) {
  const [open, setOpen] = useState(false);

  const summary = [
    `Allocation rows: ${GUARD_MODE_META[options.allocationRows].label}`,
    `Locked cells: ${GUARD_MODE_META[options.protectedCells].label}`,
    `Backup ${options.backup ? "on" : "off"}`,
    options.skipUnusedCombos ? "Unused combos skipped" : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");

  const allocationConsequence =
    options.allocationRows === "skip"
      ? null
      : options.allocationRows === "overwrite"
        ? "Allocation rows are treated like any other row — Kairos values and the clear rules can replace their formulas."
        : "Allocation rows are zeroed in every replaced or cleared month, replacing their formulas with 0.";

  const protectedConsequence =
    options.protectedCells === "skip"
      ? null
      : options.protectedCells === "overwrite"
        ? "Sheet protection binds Excel's UI, not this tool — locked cells are written straight through."
        : "Locked month cells are zeroed in every replaced or cleared month, replacing locked formulas with 0.";

  return (
    <Paper variant="outlined" className="rounded-lg p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h6 className="text-subtitle2 font-bold">
            Push settings
          </h6>
          <span className="text-caption text-muted">
            {summary}
          </span>
        </div>
        <Button
          size="small"
          startIcon={
            <ChevronDown className={open ? "rotate-180" : undefined} />
          }
          onClick={() => setOpen((current) => !current)}
          className="normal-case"
        >
          {open ? "Hide settings" : "Change settings"}
        </Button>
      </div>

      <Collapse in={open} unmountOnExit>
        <div className="mt-2.5 flex flex-col gap-2.5">
          <GuardControl
            title="Allocation rows"
            description={
              `BST rows whose description marks them as allocations ` +
              `("Allocated from…") — ${allocationRowCount.toLocaleString()} in this plan.`
            }
            value={options.allocationRows}
            consequence={allocationConsequence}
            disabled={disabled}
            onChange={(allocationRows) => onChange({ ...options, allocationRows })}
          />
          <GuardControl
            title="Protected (locked) cells"
            description={
              `Month cells the BST locks under sheet protection — Excel refuses ` +
              `these edits, this tool does not have to. ${protectedRowCount.toLocaleString()} ` +
              `row(s) in this plan carry locked cells.`
            }
            value={options.protectedCells}
            consequence={protectedConsequence}
            disabled={disabled}
            onChange={(protectedCells) => onChange({ ...options, protectedCells })}
          />

          <Divider />

          <div>
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={options.backup}
                  disabled={backupDisabled}
                  onChange={(event) =>
                    onChange({ ...options, backup: event.target.checked })
                  }
                />
              }
              label={
                <span className="text-body2">
                  Back up the file before writing
                </span>
              }
            />
            <FormControlLabel
              className="mt-1 flex"
              control={
                <Switch
                  size="small"
                  checked={options.skipUnusedCombos}
                  disabled={disabled}
                  onChange={(event) =>
                    onChange({
                      ...options,
                      skipUnusedCombos: event.target.checked,
                    })
                  }
                />
              }
              label={
                <span className="text-body2">
                  Skip unused combos — write no values to rows Kairos holds no
                  data for, instead of overwriting them with zeroes
                </span>
              }
            />
            {options.skipUnusedCombos && clearPrefixes.length > 0 && (
              <span className="block pl-[38px] text-caption text-warning">
                Heads up: the clear rules ({clearPrefixes.join(", ")}
                {clearExcludes.length > 0 ? `, except ${clearExcludes.join(", ")}` : ""}) still run
                — a skipped row whose account they match is still zeroed in
                replaced or cleared months, unless the guards above leave it
                alone.
              </span>
            )}
          </div>
        </div>
      </Collapse>
    </Paper>
  );
}
