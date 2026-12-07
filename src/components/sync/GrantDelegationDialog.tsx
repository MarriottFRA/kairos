/**
 * Grant a delegation: pick departments, pick a person, set what they may do.
 * -----------------------------------------------------------
 * Two rules from the API guide are load-bearing here and neither is optional.
 *
 * **A department with no rows cannot be delegated.** "Delegatable" means it has
 * at least one live department-scoped row — a position, a buyout row or a manual
 * input line. The fix is to add a placeholder position first, so the reason is
 * shown rather than the department being quietly missing.
 *
 * **The partial-overlap warning must be surfaced.** Effective scope is
 * `requested ∩ what the delegate actually holds`, and both directions narrow. If
 * the server says two of the four departments will not take effect, the owner
 * sees exactly which two and confirms before the grant is retried with
 * `acknowledgeNonOverlap`. Suppressing that produces an owner who waits
 * indefinitely for work that can never be published.
 *
 * Candidates who are ineligible arrive WITH a reason and are shown greyed rather
 * than filtered out — "why isn't Anna in the list?" has to have an answer.
 *
 * ## Who is not in the list, and why it is two rules
 *
 * The server scopes candidates to people with live OU access to this property,
 * which is right, and still returns two groups a hotel does not want to see.
 *
 * **Estate administrators** (`access_type = admin`) are hidden outright. The
 * role synthesises `all_ous` and `all_departments`, so every administrator in
 * the estate appears in every hotel's list at every property. They are the wrong
 * answer twice over: nobody at a hotel means to hand a department to the support
 * team, and the support team does not need it — an administrator's route to
 * write access is a support lease, which is deliberate and audited, not a
 * delegation somebody had to be talked into granting. They come back when the
 * support-tools switch in Settings is on, so an administrator delegating between
 * administrators still can. That switch is server-probed, so this is not a
 * hiding place for a permission — the server authorises the grant either way.
 *
 * **Above-property colleagues** are hidden from browsing but found by searching.
 * They are a different case and must not get the same rule: they hold real grant
 * rows at this hotel rather than synthesised ones, there are a great many of
 * them across the estate, and most have never opened Kairos — so as a default
 * list they bury the handful of people the hotel actually works with. But some
 * of them genuinely do the budgets, and hiding them absolutely would be a dead
 * end: the support switch is server-probed and a hotel owner can never turn it
 * on, while an administrator cannot grant a delegation on somebody else's plan
 * without first taking a lease. So they are absent from the list and present the
 * moment somebody types who they are looking for, with a line under the box
 * saying so — because "why isn't X in the list?" always has to have an answer.
 *
 * ## What they will actually receive
 *
 * The overlap is computed and shown BEFORE submitting, from the candidate's own
 * `deptScope` which the candidate list already carries. The server still has the
 * last word — the effective set is intersected per request, not frozen at grant
 * time — but an owner should not learn that two of their four departments will
 * do nothing by being refused. `acknowledgeNonOverlap` then confirms something
 * already on the screen rather than answering a surprise.
 *
 * The row counts come along too. "3 departments" is an abstraction; "3
 * departments, 96 positions, and you will not be able to edit them until you
 * withdraw" is the sentence that stops somebody over-delegating.
 *
 * ## Edit, or view only
 *
 * `canEdit` was always on the wire and this dialog always sent `true`, with the
 * "Edit rows" checkbox rendered ticked and disabled. That was defensible while
 * access to the hotel conferred `plan:read`, because a colleague who only wanted
 * to LOOK could already download the plan without asking anyone.
 *
 * It no longer does. A delegation is now the only way anybody but the owner sees
 * a plan at all, so `canEdit: false` is not a corner of the permission model —
 * it is half the reason to delegate. Hence a two-way choice at the top rather
 * than a fourth checkbox in a list.
 *
 * The distinction people get wrong, and the one the summary has to state
 * plainly: **a read-only share costs the owner nothing.** Delegating a
 * department for editing takes it out of the owner's own write scope until they
 * withdraw; sharing it read-only does not. An owner who believes otherwise
 * cancels out of this dialog, which is the failure mode worth designing against.
 */

import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  AlertTitle,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Combobox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  ListItemText,
  Radio,
  RadioGroup,
} from "@/components/ui";
import {
  DelegatableDepartment,
  DelegationCandidate,
  DelegationCreate,
  PartialOverlapContext,
} from "../../shared/kairosSync/protocol";

/** Why a department cannot be granted, in words the owner can act on. */
const UNGRANTABLE_REASON: Record<string, string> = {
  NO_LIVE_ROWS:
    "No positions or rows yet — add a placeholder position to this department first.",
  UNKNOWN_DEPARTMENT_CODE:
    "This code is not in the department mapping tables, so it cannot be delegated.",
};

/** Why a colleague cannot be delegated to. */
const INELIGIBLE_REASON: Record<string, string> = {
  IS_PLAN_OWNER: "Already owns this plan",
  NO_OU_ACCESS: "No access to this hotel",
  DEACTIVATED: "Account is not active",
  NO_APP_ACCESS: "No Kairos access",
  NO_DEPARTMENTS: "Has no department access",
};

/**
 * `access_type` values that hold every OU and every department by role.
 *
 * Kept as a set rather than a bare comparison so the day a second estate-wide
 * type appears, this is the one place it goes.
 */
const ESTATE_ACCESS_TYPES = new Set(["admin"]);

/**
 * `access_type` values that are legitimately at this hotel but do not belong in
 * a list somebody is browsing.
 *
 * Unlike `admin` these people hold real grant rows — they are here because they
 * genuinely have access, and the server is right to return them. There are
 * simply a great many of them across the estate and most have never opened
 * Kairos, so as a default list they are noise in front of the handful of
 * colleagues the hotel actually works with.
 */
const ABOVE_PROPERTY_ACCESS_TYPES = new Set(["above_property"]);

/** How many characters make an input a deliberate search rather than a browse. */
const SEARCH_REVEALS_AT = 3;

function accessTypeOf(candidate: DelegationCandidate): string {
  return String(candidate.accessType ?? "").trim().toLowerCase();
}

function isEstateAdmin(candidate: DelegationCandidate): boolean {
  return ESTATE_ACCESS_TYPES.has(accessTypeOf(candidate));
}

function isAboveProperty(candidate: DelegationCandidate): boolean {
  return ABOVE_PROPERTY_ACCESS_TYPES.has(accessTypeOf(candidate));
}

export interface GrantDelegationDialogProps {
  open: boolean;
  busy: boolean;
  departments: DelegatableDepartment[];
  candidates: DelegationCandidate[];
  candidatesLoading: boolean;
  /**
   * Show everybody the server returned, including estate administrators and
   * above-property colleagues. On only behind the Settings support switch,
   * which is server-probed — see the note at the top of this file.
   */
  showAdministrators?: boolean;
  /** Non-null once the server has warned about a partial overlap. */
  overlap: PartialOverlapContext | null;
  onSearch: (query: string) => void;
  onSubmit: (body: DelegationCreate) => void;
  onClose: () => void;
}

export default function GrantDelegationDialog(props: GrantDelegationDialogProps) {
  const {
    open,
    busy,
    departments,
    candidates,
    candidatesLoading,
    showAdministrators = false,
    overlap,
    onSearch,
    onSubmit,
    onClose,
  } = props;

  /** What is typed in the person box. Drives the reveal, not the query itself. */
  const [query, setQuery] = useState("");

  /**
   * Two different kinds of hiding, because they are two different problems.
   *
   * Estate administrators are hidden outright — they are not really "at" this
   * hotel and delegating to them is never the answer. Above-property colleagues
   * ARE at this hotel and occasionally are the answer, so hiding them absolutely
   * would leave an owner with no route at all: the support switch that reveals
   * administrators is server-probed, so a hotel owner can never turn it on, and
   * an administrator cannot grant a delegation on somebody else's plan without
   * taking a lease first. They are therefore kept out of the browsing list and
   * brought back by a deliberate search — findable when you know who you want,
   * absent when you are looking down the list.
   */
  const people = useMemo(() => {
    if (showAdministrators) return candidates;
    const searching = query.trim().length >= SEARCH_REVEALS_AT;
    return candidates.filter(
      (candidate) =>
        !isEstateAdmin(candidate) && (searching || !isAboveProperty(candidate))
    );
  }, [candidates, showAdministrators, query]);

  /** True when somebody is only in the list because they were searched for. */
  const revealedBySearch = useMemo(
    () => !showAdministrators && people.some(isAboveProperty),
    [people, showAdministrators]
  );

  const [selected, setSelected] = useState<string[]>([]);
  const [person, setPerson] = useState<DelegationCandidate | null>(null);
  const [canEdit, setCanEdit] = useState(true);
  const [canAddRows, setCanAddRows] = useState(true);
  const [canDeleteRows, setCanDeleteRows] = useState(false);
  const [canReadPii, setCanReadPii] = useState(true);

  // A fresh dialog every time it opens: leaving the previous grant's
  // departments ticked is how somebody delegates Housekeeping by accident.
  useEffect(() => {
    if (open) {
      setSelected([]);
      setPerson(null);
      setCanEdit(true);
      setCanAddRows(true);
      setCanDeleteRows(false);
      setCanReadPii(true);
    }
  }, [open]);

  const grantable = useMemo(
    () => departments.filter((department) => department.grantable),
    [departments]
  );
  const blocked = useMemo(
    () => departments.filter((department) => !department.grantable),
    [departments]
  );

  /**
   * The intersection, computed from data already on the client.
   *
   * `deptScope.mode === "ALL"` is the common case for a hotel admin and means
   * everything requested lands. A LIST narrows it. This mirrors the server's
   * rule rather than replacing it — the grant still goes through the same
   * validation, and a 422 still wins.
   */
  const effective = useMemo(() => {
    const rows = grantable
      .filter((department) => selected.includes(department.code))
      .reduce((total, department) => total + department.activeCount, 0);

    if (!person || person.deptScope.mode === "ALL") {
      return { effective: selected, ineffective: [] as string[], rows };
    }
    const theirs = new Set(person.deptScope.departments);
    return {
      effective: selected.filter((code) => theirs.has(code)),
      ineffective: selected.filter((code) => !theirs.has(code)),
      rows,
    };
  }, [selected, person, grantable]);

  const submit = (acknowledge: boolean) => {
    if (!person) return;
    onSubmit({
      delegateUserId: person.userId,
      departments: selected,
      canEdit,
      // Sent as false rather than as whatever the boxes happened to hold: the
      // server strips every write capability when `canEdit` is false, so a
      // stored `canAddRows: true` on a view-only grant is a flag that describes
      // nothing and would read as a permission if the delegation is later
      // switched to editable.
      canAddRows: canEdit && canAddRows,
      canDeleteRows: canEdit && canDeleteRows,
      canReadPii,
      expiresAt: null,
      acknowledgeNonOverlap: acknowledge,
    });
  };

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Delegate departments</DialogTitle>
      <DialogContent dividers>
        <div className="flex flex-col gap-6">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h6 className="text-subtitle2">Departments</h6>
              {/* Most grants are one or two departments, but "hand over the
                  whole hotel" is common enough that ticking twenty boxes one by
                  one is a chore. Only grantable departments are included —
                  blocked ones cannot be selected by any route. */}
              <Button
                size="small"
                disabled={grantable.length === 0}
                onClick={() =>
                  setSelected(
                    selected.length === grantable.length
                      ? []
                      : grantable.map((department) => department.code)
                  )
                }
              >
                {grantable.length > 0 && selected.length === grantable.length
                  ? "Unselect all"
                  : `Select all (${grantable.length})`}
              </Button>
            </div>
            <Combobox
              multiple
              disableCloseOnSelect
              options={grantable}
              value={grantable.filter((d) => selected.includes(d.code))}
              getOptionLabel={(option) => option.code}
              getOptionKey={(option) => option.code}
              onChange={(value) => setSelected(value.map((d) => d.code))}
              placeholder="Choose one or more"
              renderOption={(option, { selected: isSelected }) => (
                <>
                  {/* Display only: the row itself is what gets clicked. */}
                  <Checkbox
                    checked={isSelected}
                    readOnly
                    tabIndex={-1}
                    className="pointer-events-none mr-2"
                  />
                  <ListItemText
                    primary={option.code}
                    secondary={`${option.activeCount} rows${
                      option.delegatedTo.length
                        ? ` · already with ${option.delegatedTo
                            .map((holder) => holder.email)
                            .join(", ")}`
                        : ""
                    }`}
                  />
                </>
              )}
            />

            {blocked.length > 0 && (
              <Alert severity="info" className="mt-4">
                <AlertTitle>
                  {blocked.length} {blocked.length === 1 ? "department" : "departments"}{" "}
                  cannot be delegated yet
                </AlertTitle>
                <div className="flex flex-col gap-1 mt-2">
                  {blocked.map((department) => (
                    <p key={department.code} className="text-body2">
                      <strong>{department.code}</strong> —{" "}
                      {UNGRANTABLE_REASON[department.reason ?? ""] ?? department.reason}
                    </p>
                  ))}
                </div>
              </Alert>
            )}
          </div>

          <div>
            <h6 className="text-subtitle2 mb-2">
              Delegate to
            </h6>
            <Combobox
              options={people}
              value={person}
              // The Combobox's own `loading` prop renders the progress state, so
              // there is no spinner to add to the input.
              loading={candidatesLoading}
              getOptionLabel={(option) => option.email}
              getOptionKey={(option) => option.userId}
              getOptionDisabled={(option) => !option.eligible}
              onChange={(value) => setPerson(value)}
              onInputChange={(value) => {
                setQuery(value);
                onSearch(value);
              }}
              placeholder="Search colleagues at this hotel"
              renderOption={(option) => (
                <>
                  <ListItemText
                    primary={option.email}
                    secondary={
                      option.eligible
                        ? option.deptScope.mode === "ALL"
                          ? "All departments"
                          : `${option.deptScope.departments.length} departments`
                        : // Shown, not hidden: the owner needs to know WHY
                          // somebody they expected to see cannot be chosen.
                          option.reasons
                            .map((reason) => INELIGIBLE_REASON[reason] ?? reason)
                            .join(" · ")
                    }
                  />
                  {option.existingDelegationId && (
                    <Chip size="small" label="Already delegated" />
                  )}
                </>
              )}
            />
            <span className="text-caption text-muted block">
              People based at this hotel are listed. Delegating gives them
              nothing outside this plan.
            </span>
            {/* The one question this list must always be able to answer is "why
                isn't X in it?" — the same reason ineligible people are greyed
                rather than removed. */}
            <span className="text-caption text-muted block">
              {revealedBySearch
                ? "Above-property colleagues are shown because you searched for them."
                : "Above-property colleagues are not listed by default — type their name or email to find one."}
            </span>
          </div>

          {selected.length > 0 && (
            <div>
              <h6 className="text-subtitle2 mb-2">
                What they will get
              </h6>
              <Alert severity={effective.ineffective.length > 0 ? "warning" : "info"}>
                <div className="flex gap-2 flex-wrap mb-2">
                  {effective.effective.map((code) => (
                    <Chip key={code} size="small" color="success" label={code} />
                  ))}
                  {effective.ineffective.map((code) => (
                    <Chip
                      key={code}
                      size="small"
                      variant="outlined"
                      label={code}
                      className="line-through opacity-70"
                    />
                  ))}
                </div>

                {!person ? (
                  <p className="text-body2">
                    Choose a colleague below to see which of these will take
                    effect for them.
                  </p>
                ) : effective.ineffective.length > 0 ? (
                  <p className="text-body2">
                    <strong>
                      {effective.ineffective.length} of these will do nothing:
                    </strong>{" "}
                    {person.email} does not have access to{" "}
                    {effective.ineffective.join(", ")}. The grant is still
                    recorded, so if their access is widened later it starts
                    working with no second action.
                  </p>
                ) : (
                  <p className="text-body2">
                    All {effective.effective.length} will take effect.
                  </p>
                )}

                <p className="text-body2 mt-2">
                  {effective.rows} {effective.rows === 1 ? "position" : "positions"} in
                  total.{" "}
                  {canEdit
                    ? "You will not be able to edit these departments yourself until you withdraw the delegation."
                    : // The sentence that decides whether this feature gets
                      // used. An owner who thinks sharing costs them the pen
                      // will not share.
                      "You keep full control of them — a read-only share takes nothing away from you."}
                </p>
              </Alert>
            </div>
          )}

          <div>
            <h6 className="text-subtitle2 mb-2">
              They may
            </h6>

            {/* The one decision on this screen that changes what happens to the
                OWNER, so it goes first and it is a choice rather than a box to
                clear. The two lines underneath are there because "view only" is
                widely assumed to mean "and I lose the pen", which it does not. */}
            <RadioGroup
              value={canEdit ? "edit" : "view"}
              onChange={(event) => setCanEdit(event.target.value === "edit")}
            >
              <FormControlLabel
                value="edit"
                control={<Radio className="pt-1" />}
                label={
                  <div>
                    <p className="text-body2">Edit these departments</p>
                    <span className="text-caption text-muted">
                      They publish changes back to you, and you cannot edit these
                      departments until you withdraw.
                    </span>
                  </div>
                }
                className="mb-2 items-start"
              />
              <FormControlLabel
                value="view"
                control={<Radio className="pt-1" />}
                label={
                  <div>
                    <p className="text-body2">View only</p>
                    <span className="text-caption text-muted">
                      They can read the plan; you keep the pen and carry on
                      working. The only way to let a colleague see it without
                      handing anything over.
                    </span>
                  </div>
                }
                className="items-start"
              />
            </RadioGroup>

            <div className="flex flex-col mt-2">
              {/* Both of these are write capabilities the server strips outright
                  when `canEdit` is false, so leaving them live would offer
                  settings that provably do nothing. `canReadPii` stays: seeing
                  a name is a read, and it is a real choice on a view-only
                  share. */}
              <FormControlLabel
                control={
                  <Checkbox
                    checked={canEdit && canAddRows}
                    disabled={!canEdit}
                    onChange={(event) => setCanAddRows(event.target.checked)}
                  />
                }
                label="Add new rows"
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={canEdit && canDeleteRows}
                    disabled={!canEdit}
                    onChange={(event) => setCanDeleteRows(event.target.checked)}
                  />
                }
                label="Delete rows"
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={canReadPii}
                    onChange={(event) => setCanReadPii(event.target.checked)}
                  />
                }
                label="See employee names and personal details"
              />
            </div>
          </div>

          {overlap && (
            // The server's own version of the warning above. It still runs: the
            // client-side preview is built from the candidate list, which can be
            // a few seconds stale, and the effective set is resolved per request.
            // When both agree this simply restates it; when they disagree, the
            // server is right.
            <Alert severity="warning">
              <AlertTitle>Some departments will not take effect</AlertTitle>
              <p className="text-body2 mb-2">
                This person does not have access to{" "}
                <strong>{overlap.nonOverlapping.join(", ")}</strong>, so those will
                be recorded but will do nothing until their access is widened.
              </p>
              <p className="text-body2">
                They will be able to {canEdit ? "edit" : "see"}:{" "}
                <strong>{overlap.effective.join(", ") || "nothing"}</strong>.
              </p>
              {overlap.remedy && (
                <span className="text-caption text-muted block mt-2">
                  {overlap.remedy}
                </span>
              )}
            </Alert>
          )}
        </div>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={busy || !person || selected.length === 0}
          // Acknowledged up front when the preview already showed the shortfall:
          // the owner has seen exactly which departments will do nothing, so a
          // second round trip to tell them again is a speed bump with no
          // information in it. A shortfall only the server knows about still
          // comes back as `overlap` and still stops here first.
          onClick={() => submit(overlap !== null || effective.ineffective.length > 0)}
          color={overlap || effective.ineffective.length > 0 ? "warning" : "primary"}
          startIcon={busy ? <CircularProgress size={16} /> : undefined}
        >
          {overlap || effective.ineffective.length > 0
            ? `${canEdit ? "Delegate" : "Share"} ${effective.effective.length} of ${selected.length}`
            : canEdit
              ? "Delegate"
              : "Share read-only"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
