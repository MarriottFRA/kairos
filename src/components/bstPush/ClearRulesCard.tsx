/**
 * Which accounts a `replace` or `clear` month zeroes — visible, and editable.
 *
 * This used to be three hardcoded prefixes and one sentence of copy. That was
 * an ASSUMPTION about which accounts this tool generates, presented to the user
 * as a fact: we believe it is the 5xxxxx wage accounts plus some of the stats
 * lines, but nobody has seen every hotel's chart. So the rules are now a list
 * the user can read, extend and correct, and the card answers the two questions
 * that assumption was hiding:
 *
 *   - What EXACTLY will be wiped? Every matched account, with its row count.
 *   - What will these rules never clean up? Any account Kairos writes that no
 *     rule covers — overwriting it works fine, but a value left there by an
 *     earlier push, in a row Kairos no longer produces, would survive forever.
 *     One button adopts them all.
 *
 * The second row of the card is the EXCEPTIONS: accounts (or families) a rule
 * reaches but must leave alone. "Clear every 5xxxxx except 510001" is one
 * rule and one exception, not nine rules. An exception always wins over a
 * rule, and the account table has a Keep / Clear button per row, so the
 * natural way to build the list is to open the table and click the accounts
 * that should survive.
 *
 * One thing an exception does NOT do, and the card must keep saying so: it
 * does not stop the value pass. A Replace or Add month writes whatever Kairos
 * holds for a kept account on top of it — and when Kairos holds only zeroes,
 * that is a wipe by another name unless "skip unused combos" is on. So the
 * card scans the kept accounts, splits "has values" from "only zeroes", and
 * offers the switch right there rather than leaving it to a warning below.
 *
 * The counts are computed against the chosen workbook, not in the abstract, so
 * a typo'd prefix is obvious: it says "0 rows".
 */

import { useMemo, useState } from "react";
import { ChevronDown, RotateCcw, Shield, Trash2 } from "lucide-react";
import {
  Alert,
  Button,
  Chip,
  Collapse,
  Divider,
  Paper,
  TextField,
  Tooltip,
  cn,
} from "@/components/ui";

import {
  BstPushOptions,
  ClearScope,
  ClearScopeAccount,
  DEFAULT_CLEAR_PREFIXES,
  normalizeClearPrefix,
  writesValues,
} from "../../shared/bstPush/ipc";

/** A partial save — the card edits one list at a time. */
export interface ClearRulesPatch {
  clearPrefixes?: string[];
  clearExcludes?: string[];
}

export interface ClearRulesCardProps {
  /**
   * The saved rules, straight from config — NOT `clearScope.prefixes`. The
   * scope is recomputed by a round-trip to main, so binding the chips to it
   * would leave a deleted rule on screen until the re-preview lands. The chips
   * answer instantly; only the counts beside them lag.
   */
  prefixes: string[];
  /** The saved exceptions — same reasoning, same source. */
  excludes: string[];
  clearScope: ClearScope;
  /**
   * The live push options — which months write values, and whether unused
   * combos are skipped. Both decide whether a kept account is really left
   * alone, so the advice under the Keep row reads them directly.
   */
  options: Pick<BstPushOptions, "months" | "skipUnusedCombos">;
  onSave: (patch: ClearRulesPatch) => void;
  /** The one-click fix for the zero case: switch "skip unused combos" on. */
  onSkipUnusedCombos?: () => void;
  saving?: boolean;
  disabled?: boolean;
}

const MONO = "'IBM Plex Mono', monospace";

/** The bare account behind a scope row's "A512400". */
const bareOf = (account: ClearScopeAccount) =>
  normalizeClearPrefix(account.account) ?? account.account;

export default function ClearRulesCard({
  prefixes,
  excludes,
  clearScope,
  options,
  onSave,
  onSkipUnusedCombos,
  saving = false,
  disabled = false,
}: ClearRulesCardProps) {
  const [draftRule, setDraftRule] = useState("");
  const [draftKeep, setDraftKeep] = useState("");
  const [showAccounts, setShowAccounts] = useState(false);

  const busy = saving || disabled;

  // ── The "Clear" input ──
  const parsedRule = normalizeClearPrefix(draftRule);
  const ruleInvalid = draftRule.trim().length > 0 && parsedRule === null;
  const ruleDuplicate = parsedRule !== null && prefixes.includes(parsedRule);
  // A rule that sits entirely inside an exception can never clear anything —
  // refusing it beats a chip that says "0 rows" for a reason the user has to
  // work out.
  const ruleShadowedBy =
    parsedRule !== null
      ? (excludes.find((exclude) => parsedRule.startsWith(exclude)) ?? null)
      : null;
  const ruleHelper = ruleInvalid
    ? "Digits only"
    : ruleDuplicate
      ? "Already a rule"
      : ruleShadowedBy
        ? `Kept by the ${ruleShadowedBy} exception — it would never clear`
        : undefined;
  const canAddRule =
    !busy && parsedRule !== null && !ruleDuplicate && ruleShadowedBy === null;

  // ── The "Keep" input ──
  const parsedKeep = normalizeClearPrefix(draftKeep);
  const keepInvalid = draftKeep.trim().length > 0 && parsedKeep === null;
  const keepDuplicate = parsedKeep !== null && excludes.includes(parsedKeep);
  // An exception at least as broad as a rule switches that rule off wholesale.
  // That is never what "except" means, so it is refused rather than allowed
  // to silently disarm the rule.
  const keepKills =
    parsedKeep !== null
      ? (prefixes.find((prefix) => prefix.startsWith(parsedKeep)) ?? null)
      : null;
  const keepUnreached =
    parsedKeep !== null &&
    keepKills === null &&
    !prefixes.some((prefix) => parsedKeep.startsWith(prefix));
  const keepHelper = keepInvalid
    ? "Digits only"
    : keepDuplicate
      ? "Already an exception"
      : keepKills
        ? `Would switch off the ${keepKills} rule entirely`
        : keepUnreached
          ? "No clear rule reaches this — it keeps nothing yet"
          : undefined;
  const canAddKeep =
    !busy && parsedKeep !== null && !keepDuplicate && keepKills === null;

  const isDefaultSet = useMemo(
    () =>
      excludes.length === 0 &&
      prefixes.length === DEFAULT_CLEAR_PREFIXES.length &&
      DEFAULT_CLEAR_PREFIXES.every((prefix) => prefixes.includes(prefix)),
    [prefixes, excludes]
  );

  const addRule = () => {
    if (!canAddRule || parsedRule === null) return;
    onSave({ clearPrefixes: [...prefixes, parsedRule] });
    setDraftRule("");
  };
  const addKeep = () => {
    if (!canAddKeep || parsedKeep === null) return;
    onSave({ clearExcludes: [...excludes, parsedKeep] });
    setDraftKeep("");
  };
  const removeRule = (prefix: string) =>
    onSave({ clearPrefixes: prefixes.filter((p) => p !== prefix) });
  const removeKeep = (exclude: string) =>
    onSave({ clearExcludes: excludes.filter((e) => e !== exclude) });
  /** Keep one account, exactly — the per-row shortcut in the table. */
  const keepAccount = (bare: string) =>
    onSave({ clearExcludes: [...excludes, bare] });
  /** Clear one account, exactly — the per-row counterpart to "Add all". */
  const clearAccount = (bare: string) =>
    onSave({ clearPrefixes: [...prefixes, bare] });

  const totalClearedRows = clearScope.cellsPerClearedMonth;

  // ── What Keep does NOT do ──
  // Kept accounts Kairos still writes to, in the two cases that matter.
  const anyWriteMonths = options.months.some(writesValues);
  const keptStillWritten = useMemo(
    () => clearScope.accounts.filter((a) => a.matchedBy && a.keptBy && a.written),
    [clearScope.accounts]
  );
  const keptWithValues = keptStillWritten.filter((a) => a.hasData);
  const keptOnlyZeroes = keptStillWritten.filter((a) => !a.hasData);
  const zeroesAreAProblem =
    anyWriteMonths && keptOnlyZeroes.length > 0 && !options.skipUnusedCombos;

  return (
    <Paper variant="outlined" className="rounded-lg p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h6 className="text-subtitle2 font-bold">
            Clear rules
          </h6>
          <span className="text-caption text-muted">
            Accounts a <strong>Replace</strong> or <strong>Clear</strong> month zeroes first.
            Matching {totalClearedRows.toLocaleString()} row(s) in this file
            {clearScope.rowsKept > 0
              ? `, ${clearScope.rowsKept.toLocaleString()} more kept by the exceptions`
              : ""}
            . Allocation rows and locked cells follow the push settings below.
          </span>
        </div>
        <div className="flex gap-1.5">
          <Button
            size="small"
            startIcon={<ChevronDown className={showAccounts ? "rotate-180" : undefined} />}
            onClick={() => setShowAccounts((open) => !open)}
            className="normal-case"
          >
            {showAccounts ? "Hide accounts" : `Show ${clearScope.accounts.length} accounts`}
          </Button>
          <Tooltip title={`Back to ${DEFAULT_CLEAR_PREFIXES.join(", ")}, with no exceptions`}>
            <Button
              size="small"
              disabled={busy || isDefaultSet}
              startIcon={<RotateCcw />}
              onClick={() =>
                onSave({ clearPrefixes: [...DEFAULT_CLEAR_PREFIXES], clearExcludes: [] })
              }
              className="normal-case"
            >
              Reset
            </Button>
          </Tooltip>
        </div>
      </div>

      {/* ── Clear ── */}
      <RuleRow label="Clear" hint="Zero every account starting with…">
        {prefixes.length === 0 && (
          <p className="text-body2 font-semibold text-warning">
            No rules — nothing will be cleared, whatever the months say.
          </p>
        )}
        {prefixes.map((prefix) => {
          // Undefined means "saved, not yet re-counted against the file".
          const rows = clearScope.ruleMatches[prefix];
          const empty = rows === 0;
          return (
            <Tooltip
              key={prefix}
              title={
                rows === undefined
                  ? "Recounting against the BST…"
                  : empty
                    ? `No account in this BST starts with ${prefix} and escapes the exceptions — check for a typo.`
                    : `Zeroes ${rows.toLocaleString()} row(s) in every cleared month.`
              }
            >
              <Chip
                size="small"
                // Red outline mirrors Keep's green one: this is the side that
                // deletes. Outlined, never filled — a card of solid red chips
                // would read as an error. The zero-row state goes DASHED orange
                // so it still stands apart from the healthy red.
                variant="outlined"
                color={empty ? "warning" : "error"}
                icon={<Trash2 size={14} />}
                label={`${prefix} • ${rows === undefined ? "counting…" : `${rows.toLocaleString()} rows`}`}
                onDelete={busy ? undefined : () => removeRule(prefix)}
                className={cn("font-mono text-[0.6875rem]", empty && "border-dashed")}
              />
            </Tooltip>
          );
        })}

        <TextField
          size="small"
          value={draftRule}
          placeholder="e.g. 5 or A512400"
          error={ruleInvalid || ruleDuplicate || ruleShadowedBy !== null}
          helperText={ruleHelper}
          disabled={busy}
          onChange={(event) => setDraftRule(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") addRule();
          }}
          className="w-[168px]"
          inputClassName="text-[0.8125rem]"
        />
        <Button
          size="small"
          startIcon={<Trash2 />}
          disabled={!canAddRule}
          onClick={addRule}
          className="normal-case"
        >
          Add rule
        </Button>
      </RuleRow>

      {/* ── Keep ── */}
      <RuleRow label="Keep" hint="…except accounts starting with">
        {excludes.length === 0 && (
          <span className="text-caption text-muted">
            No exceptions — every account the rules reach is cleared.
          </span>
        )}
        {excludes.map((exclude) => {
          const rows = clearScope.excludeMatches[exclude];
          const idle = rows === 0;
          return (
            <Tooltip
              key={exclude}
              title={
                rows === undefined
                  ? "Recounting against the BST…"
                  : idle
                    ? `No clear rule reaches an account starting with ${exclude}, so this keeps nothing — a typo, or a rule you have since removed.`
                    : `Keeps ${rows.toLocaleString()} row(s) a clear rule would otherwise zero.`
              }
            >
              <Chip
                size="small"
                variant="outlined"
                color={idle ? "warning" : "success"}
                icon={<Shield size={14} />}
                label={`${exclude} • ${rows === undefined ? "counting…" : `${rows.toLocaleString()} rows kept`}`}
                onDelete={busy ? undefined : () => removeKeep(exclude)}
                className={cn("font-mono text-[0.6875rem]", idle && "border-dashed")}
              />
            </Tooltip>
          );
        })}

        <TextField
          size="small"
          value={draftKeep}
          placeholder="e.g. 510001"
          error={keepInvalid || keepDuplicate || keepKills !== null}
          helperText={keepHelper}
          disabled={busy}
          onChange={(event) => setDraftKeep(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") addKeep();
          }}
          className="w-[168px]"
          inputClassName="text-[0.8125rem]"
        />
        <Button
          size="small"
          startIcon={<Shield />}
          disabled={!canAddKeep}
          onClick={addKeep}
          className="normal-case"
        >
          Add exception
        </Button>
      </RuleRow>

      {excludes.length > 0 && (
        <span className="mt-1 block pl-[52px] text-caption text-muted">
          Keep only stops the clearing. A <strong>Replace</strong> or <strong>Add</strong>{" "}
          month still writes Kairos values over a kept account — zeroes included, unless{" "}
          <strong>Skip unused combos</strong> is on in the push settings.
          {keptStillWritten.length > 0 && " Accounts marked * below are written this way."}
        </span>
      )}

      {zeroesAreAProblem && (
        <Alert
          severity="warning"
          className="mt-2"
          action={
            onSkipUnusedCombos ? (
              <Button
                size="small"
                color="inherit"
                disabled={busy}
                onClick={onSkipUnusedCombos}
                className="whitespace-nowrap normal-case"
              >
                Skip unused combos
              </Button>
            ) : undefined
          }
        >
          Kairos holds only zeroes for{" "}
          <span className="font-mono">
            {keptOnlyZeroes.slice(0, 6).map((a) => a.account).join(", ")}
            {keptOnlyZeroes.length > 6 ? ", …" : ""}
          </span>
          , so a replaced or added month writes those zeroes over{" "}
          {keptOnlyZeroes.length === 1 ? "it" : "them"} anyway — keeping{" "}
          {keptOnlyZeroes.length === 1 ? "it" : "them"} changes nothing until unused combos
          are skipped.
        </Alert>
      )}

      {anyWriteMonths && keptWithValues.length > 0 && (
        <Alert severity="info" className="mt-2">
          Kairos has values for{" "}
          <span className="font-mono">
            {keptWithValues.slice(0, 6).map((a) => a.account).join(", ")}
            {keptWithValues.length > 6 ? ", …" : ""}
          </span>
          ; they still land in every replaced or added month. The exception protects only
          the rows Kairos writes nothing to.
        </Alert>
      )}

      {clearScope.uncoveredWritten.length > 0 && (
        <Alert
          severity="warning"
          className="mt-2.5"
          action={
            <Button
              size="small"
              color="inherit"
              disabled={busy}
              onClick={() =>
                onSave({
                  clearPrefixes: [
                    ...prefixes,
                    ...clearScope.uncoveredWritten
                      .map((code) => normalizeClearPrefix(code))
                      .filter((code): code is string => code !== null),
                  ],
                })
              }
              className="whitespace-nowrap normal-case"
            >
              Add all {clearScope.uncoveredWritten.length}
            </Button>
          }
        >
          Kairos writes {clearScope.uncoveredWritten.length} account(s) no rule covers:{" "}
          <span className="font-mono">
            {clearScope.uncoveredWritten.slice(0, 8).join(", ")}
            {clearScope.uncoveredWritten.length > 8 ? ", …" : ""}
          </span>
          . They will still be overwritten — but a value an earlier push left in a row
          Kairos no longer produces can never be cleaned up.
        </Alert>
      )}

      {clearScope.clearedNotWritten.length > 0 && (
        <Alert severity="info" className="mt-2">
          {clearScope.clearedNotWritten.length} account(s) match these rules but Kairos
          writes nothing back to them, so a cleared month leaves them at zero.
          {" "}Use <strong>Keep</strong> on any that should survive.
        </Alert>
      )}

      <Collapse in={showAccounts} unmountOnExit>
        <Divider className="my-2.5" />
        <div className="max-h-[260px] overflow-y-auto">
          <table className="w-full border-collapse [&_td]:border-b [&_td]:border-line [&_td]:px-2 [&_td]:py-[3.2px] [&_td]:text-[0.75rem] [&_th]:sticky [&_th]:top-0 [&_th]:z-1 [&_th]:border-b [&_th]:border-line [&_th]:bg-paper [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:text-[0.6875rem] [&_th]:font-bold [&_th]:text-muted">
            <thead>
              <tr>
                <th>Account</th>
                <th>Description</th>
                <th style={{ textAlign: "right" }}>BST rows</th>
                <th>Cleared</th>
                <th>Written by Kairos</th>
                <th style={{ textAlign: "right" }} />
              </tr>
            </thead>
            <tbody>
              {clearScope.accounts.map((account) => (
                <tr key={account.account}>
                  <td style={{ fontFamily: MONO }}>{account.account}</td>
                  <td>{account.name || "—"}</td>
                  <td style={{ textAlign: "right", fontFamily: MONO }}>
                    {account.bstRows.toLocaleString()}
                  </td>
                  <td>
                    <ClearedCell account={account} />
                  </td>
                  <td>
                    <WrittenCell account={account} anyWriteMonths={anyWriteMonths} />
                  </td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <RowAction
                      account={account}
                      busy={busy}
                      onKeep={keepAccount}
                      onClear={clearAccount}
                      onRemoveKeep={removeKeep}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Collapse>
    </Paper>
  );
}

/** One labelled line of chips + an input, shared by the Clear and Keep rows. */
function RuleRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      <Tooltip title={hint} placement="left">
        <span className="w-11 shrink-0 text-caption font-bold uppercase tracking-[0.04em] text-muted">
          {label}
        </span>
      </Tooltip>
      {children}
    </div>
  );
}

/** What the rules decide for one account, as the table shows it. */
function ClearedCell({ account }: { account: ClearScopeAccount }) {
  const tiny = "h-[18px] text-[0.625rem]";
  if (account.matchedBy && !account.keptBy) {
    return (
      <Chip
        size="small"
        color="error"
        variant="outlined"
        icon={<Trash2 size={12} />}
        label={`rule ${account.matchedBy}`}
        className={tiny}
      />
    );
  }
  if (account.keptBy) {
    return (
      <Tooltip
        title={
          account.matchedBy
            ? `The ${account.matchedBy} rule reaches it; the ${account.keptBy} exception keeps it.`
            : `The ${account.keptBy} exception covers it, but no clear rule reaches it anyway.`
        }
      >
        <Chip
          size="small"
          color={account.matchedBy ? "success" : "default"}
          variant="outlined"
          icon={<Shield size={12} />}
          label={`kept · ${account.keptBy}`}
          className={tiny}
        />
      </Tooltip>
    );
  }
  return (
    <span className="text-caption text-disabled">
      no
    </span>
  );
}

/**
 * Whether Kairos writes the account — and, for a kept one, the asterisk that
 * says the keep does not stop that. "zeroes" rather than "yes" when every
 * Kairos row for it is zero, because that is the case where a Replace month
 * wipes the account despite the exception.
 */
function WrittenCell({
  account,
  anyWriteMonths,
}: {
  account: ClearScopeAccount;
  anyWriteMonths: boolean;
}) {
  if (!account.written) {
    return (
      <span className="text-caption text-disabled">
        no
      </span>
    );
  }
  const kept = Boolean(account.matchedBy && account.keptBy);
  const label = account.hasData ? "yes" : "zeroes";
  const chip = (
    <Chip
      size="small"
      color={kept && anyWriteMonths ? "warning" : "success"}
      variant="outlined"
      label={kept && anyWriteMonths ? `${label} *` : label}
      className="h-[18px] text-[0.625rem]"
    />
  );
  if (!kept || !anyWriteMonths) return chip;
  return (
    <Tooltip
      title={
        account.hasData
          ? "Kept from clearing, but Kairos has values for it and writes them in every replaced or added month."
          : "Kept from clearing, but Kairos holds only zeroes for it and writes them in every replaced or added month unless unused combos are skipped."
      }
    >
      {chip}
    </Tooltip>
  );
}

/**
 * The per-row shortcut: Keep a cleared account, or Clear a kept / uncovered
 * one. Exactly one account each time — the row's own code — so a click never
 * has a wider effect than the row it sits on.
 */
function RowAction({
  account,
  busy,
  onKeep,
  onClear,
  onRemoveKeep,
}: {
  account: ClearScopeAccount;
  busy: boolean;
  onKeep: (bare: string) => void;
  onClear: (bare: string) => void;
  onRemoveKeep: (exclude: string) => void;
}) {
  const bare = bareOf(account);
  const tiny = "min-w-0 px-1.5 py-0 text-[0.6875rem] leading-[1.75] normal-case";

  if (account.matchedBy && !account.keptBy) {
    return (
      <Tooltip title={`Add a ${bare} exception so this account is never cleared.`}>
        <Button size="small" disabled={busy} startIcon={<Shield />} onClick={() => onKeep(bare)} className={tiny}>
          Keep
        </Button>
      </Tooltip>
    );
  }
  if (account.keptBy) {
    const exact = account.keptBy === bare;
    return (
      <Tooltip
        title={
          exact
            ? `Remove the ${bare} exception so the rules apply again.`
            : `Kept by the broader ${account.keptBy} exception — remove that exception to clear this account.`
        }
      >
        <Button size="small" disabled={busy || !exact} startIcon={<Trash2 />} onClick={() => onRemoveKeep(bare)} className={tiny}>
          Clear
        </Button>
      </Tooltip>
    );
  }
  return (
    <Tooltip title={`Add a ${bare} rule so this account is cleared too.`}>
      <Button size="small" disabled={busy} startIcon={<Trash2 />} onClick={() => onClear(bare)} className={tiny}>
        Clear
      </Button>
    </Tooltip>
  );
}
