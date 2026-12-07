/**
 * Who is working on this plan with you — as a list of people, not a message box.
 * ---------------------------------------------------------------------------
 * This replaces `PlanDelegationStrip`, which answered the same question with a
 * shape-shifting `Alert`: blue with a title and two buttons when somebody handed
 * work back, a bare grey caption when they had not, and nothing at all when
 * `/department-ownership` had never run — which, for an owner who had never
 * opened the Delegation page, was most of the time.
 *
 * The trouble with the Alert was not that it was wrong. It was that a delegation
 * is a standing fact about the plan and an Alert is an interruption, so the same
 * information arrived with a different weight, a different colour and a different
 * set of buttons depending on the day. People cannot learn a surface that moves.
 *
 * So: one region, always in the same place, one row per person, and the facts as
 * objects rather than prose — a status dot, an address, department chips, one
 * sentence. The only filled control in the section is the download that collects
 * finished work, which is the one thing an owner comes to this card to do.
 *
 * ## The row is the link
 *
 * Every row navigates to the Delegation page, anchored on that delegation. That
 * is where withdrawing, view-only and reopening live, and they stay there: the
 * withdraw flow alone has a 409 `unsynced-work` branch that must not exist in
 * two places. This card is a status surface; that page is the management one.
 *
 * ## "Download their work" is whole-plan, and says so downstream
 *
 * There is no per-delegate feed — `/changes` takes a watermark and a cursor and
 * nothing else. The button runs the ordinary pull and the review dialog leads
 * with their departments (`highlightDepartments`) while still showing, and
 * saying, that the rest of the plan is arriving too.
 */

import { Fragment, KeyboardEvent, MouseEvent, ReactNode } from "react";
import {
  Button,
  ButtonBase,
  Chip,
  Divider,
  Skeleton,
  Tooltip,
  cn,
} from "@/components/ui";
import { ChevronRight, Download } from "lucide-react";

import { ActivityEntry, Delegation } from "../../shared/kairosSync/protocol";
import { delegationCardState } from "../../shared/kairosSync/delegationCardState";
import { PlanDelegationSummary } from "../../shared/kairosSync/delegationSummary";
import { Relation, canDelegate } from "../../shared/kairosSync/relations";
import { TONE_COLOUR } from "./tone";

/** Beyond this the section stops being a glance and becomes a page. */
const ROW_LIMIT = 4;

export interface PlanPeopleSectionProps {
  /**
   * The full grants, when they have been fetched.
   *
   * `null` means not loaded yet — which is NOT the same as "nobody holds
   * anything", and is the distinction the old strip kept getting wrong. The
   * cheap `summary` decides whether anything is expected at all.
   */
  delegations: Delegation[] | null;
  /** Presence, joined on `delegateUserId`. Never on email — see `delegationSummary`. */
  presenceByUserId: Record<string, ActivityEntry>;
  /** From `/department-ownership`. `stale` means it has never run. */
  summary: PlanDelegationSummary | null;
  relation: Relation | null;
  /** Departments this user may see, for a view-only delegate's own row. */
  departments: string[] | null;
  /**
   * Does the server hold anything this computer has not downloaded?
   *
   * What decides whether a handback is still collectable. Without it the
   * download button outlived the download — see `delegationCardState`.
   */
  serverAhead: boolean;
  busy: boolean;
  onDownloadFor: (delegation: Delegation) => void;
  onOpenDelegation: (delegationId?: string) => void;
}

export default function PlanPeopleSection({
  delegations,
  presenceByUserId,
  summary,
  relation,
  departments,
  serverAhead,
  busy,
  onDownloadFor,
  onOpenDelegation,
}: PlanPeopleSectionProps) {
  const isOwner = canDelegate(relation);

  if (!isOwner) {
    return (
      <DelegateRow
        summary={summary}
        relation={relation}
        departments={departments}
        busy={busy}
        onOpenDelegation={onOpenDelegation}
      />
    );
  }

  // `stale` is UNKNOWN, not empty. Rendering the "nobody holds anything" empty
  // state from it would be the reassuring reading and the wrong one.
  //
  // Counted by DELEGATION, not by department. This section draws one row per
  // person, so a department count is the wrong unit for both the emptiness test
  // and the skeletons — and an ownership handover is the case that makes the
  // difference obvious, leaving one delegate holding every department at once.
  //
  // `readOnly` is included: they hold no department away from the owner, but
  // they are somebody with access, and this section's whole question is who
  // else is on the plan.
  const stale = summary?.stale ?? true;
  const expected =
    summary !== null && !stale
      ? new Set(
          [...summary.delegatedOut, ...summary.readOnly, ...summary.handedBack].map(
            (entry) => entry.delegationId
          )
        ).size
      : 0;

  if (stale) return <Frame><Skeleton height={28} /></Frame>;

  if (expected === 0) {
    // A real gap in the old strip, which rendered nothing here: an owner who has
    // never delegated had no way to discover that they could.
    return (
      <Frame>
        <div className="flex gap-2 items-center flex-wrap">
          <p className="text-body2 text-muted grow">
            Nobody else is working on this plan.
          </p>
          <Button size="small" onClick={() => onOpenDelegation()} disabled={busy}>
            Share a department
          </Button>
        </div>
      </Frame>
    );
  }

  // Ownership says somebody holds something, but the grants themselves have not
  // arrived. One skeleton per expected person, so the section does not resize
  // under the reader's eye when they land.
  if (delegations === null) {
    return (
      <Frame count={expected}>
        {Array.from({ length: Math.min(expected, ROW_LIMIT) }, (_, index) => (
          <Skeleton key={index} height={40} />
        ))}
      </Frame>
    );
  }

  // Something to collect first — that is the row the owner came for.
  const ordered = [...delegations].sort((a, b) => {
    const collectable = (delegation: Delegation): number =>
      Number(
        delegationCardState(
          delegation,
          presenceByUserId[delegation.delegateUserId] ?? null,
          { serverAhead }
        ).collectable
      );
    const lead = collectable(b) - collectable(a);
    return lead !== 0 ? lead : a.delegateEmail.localeCompare(b.delegateEmail);
  });
  const shown = ordered.slice(0, ROW_LIMIT);
  const rest = ordered.length - shown.length;

  return (
    <Frame count={ordered.length} onManage={() => onOpenDelegation()} busy={busy}>
      <div className="flex flex-col">
        {shown.map((delegation, index) => (
          <Fragment key={delegation.id}>
            {index > 0 && <Divider flexItem />}
            <PersonRow
              delegation={delegation}
              presence={presenceByUserId[delegation.delegateUserId] ?? null}
              serverAhead={serverAhead}
              busy={busy}
              onDownload={() => onDownloadFor(delegation)}
              onOpen={() => onOpenDelegation(delegation.id)}
            />
          </Fragment>
        ))}
      </div>
      {rest > 0 && (
        <Button size="small" className="mt-1" onClick={() => onOpenDelegation()}>
          {`and ${rest} more`}
        </Button>
      )}
    </Frame>
  );
}

/**
 * The section's chrome: a hairline rule, a label, and the way out to the page.
 *
 * Deliberately not a `Card` inside a `Card` and not an `Alert`. It is a band of
 * the plan card, and it has to read as one whatever is inside it.
 */
function Frame({
  count,
  onManage,
  busy,
  children,
}: {
  count?: number;
  onManage?: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="mt-4">
      <div className="flex gap-2 items-center mb-1">
        <span className="text-overline uppercase text-muted font-semibold leading-[1.6]">
          {count === undefined
            ? "Shared with"
            : count === 1
              ? "Shared with 1 person"
              : `Shared with ${count} people`}
        </span>
        <Divider className="grow" />
        {onManage && (
          <Button
            size="small"
            endIcon={<ChevronRight />}
            onClick={onManage}
            disabled={busy}
            className="text-muted"
          >
            Manage
          </Button>
        )}
      </div>
      {children}
    </div>
  );
}

/**
 * One delegate, one line and a half.
 *
 * The whole row is the link to their card on the Delegation page. The download
 * sits on top of it and stops the click from propagating, which is the ordinary
 * list-row-with-an-action idiom — and it is the only contained control in the
 * section, so a handback carries more weight here than the amber Alert it
 * replaced, with none of the box.
 */
function PersonRow({
  delegation,
  presence,
  serverAhead,
  busy,
  onDownload,
  onOpen,
}: {
  delegation: Delegation;
  presence: ActivityEntry | null;
  serverAhead: boolean;
  busy: boolean;
  onDownload: () => void;
  onOpen: () => void;
}) {
  const state = delegationCardState(delegation, presence, { serverAhead });
  const stateByCode = new Map(
    delegation.departments.map((department) => [department.code, department])
  );
  // Requested but not held is the "recorded, not in effect" case — kept visible
  // rather than silently dropped, same as the Delegation page's card.
  const codes = Array.from(
    new Set([
      ...delegation.departments.map((department) => department.code),
      ...delegation.requestedDepartments,
    ])
  );

  return (
    <ButtonBase
      // A div, not the default <button>: the row carries a Button of its own for
      // the download, and a button inside a button is invalid markup that React
      // warns about and screen readers cannot describe. ButtonBase still applies
      // role="button" and tabIndex; Enter and Space are handled here.
      component="div"
      onClick={onOpen}
      onKeyDown={(event: KeyboardEvent) => {
        // Only for the row itself, not for the download button inside it.
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className="-mx-2 block w-full rounded px-2 py-2 text-left hover:bg-hover"
    >
      <div className="flex gap-3 items-start">
        <div
          className={cn(
            "mt-[7.2px] h-[8px] w-[8px] shrink-0 rounded-full",
            TONE_COLOUR[state.tone]
          )}
        />

        <div className="min-w-0 grow">
          <div className="flex gap-2 items-center flex-wrap">
            <p className="text-body2 font-semibold">
              {delegation.delegateEmail}
            </p>
            {codes.map((code) => {
              const department = stateByCode.get(code);
              if (department?.state === "HANDED_BACK") {
                // Filled only while it is still an invitation. Once the work is
                // downloaded the department is simply the owner's again, and a
                // coloured chip that never settles reads as unfinished business.
                return (
                  <Chip
                    key={code}
                    size="small"
                    color={state.collectable ? "info" : "default"}
                    variant={state.collectable ? "filled" : "outlined"}
                    label={code}
                  />
                );
              }
              if (!delegation.effectiveDepartments.includes(code)) {
                return (
                  <Chip
                    key={code}
                    size="small"
                    variant="outlined"
                    label={code}
                    className="text-disabled border-dashed"
                  />
                );
              }
              return <Chip key={code} size="small" variant="outlined" label={code} />;
            })}
            {!delegation.canEdit && (
              <Chip size="small" variant="outlined" label="View only" />
            )}
          </div>
          <span className="text-caption text-muted">
            {state.headline}
          </span>
        </div>

        {state.collectable && (
          <Tooltip title="Brings the whole plan down, with their departments listed first.">
            <span
              className="shrink-0"
              onClick={(event: MouseEvent) => event.stopPropagation()}
            >
              <Button
                size="small"
                variant="contained"
                startIcon={<Download />}
                disabled={busy}
                onClick={onDownload}
              >
                Get their work
              </Button>
            </span>
          </Tooltip>
        )}
      </div>
    </ButtonBase>
  );
}

/**
 * The other side of the same fact: what YOU hold, and how to give it back.
 *
 * A view-only delegate has nothing in `summary.mine` — nothing is writable — so
 * they used to fall through the old strip entirely and lose the "Who has what"
 * route along with it. They get a row of their own, built from the plan's read
 * scope instead.
 */
function DelegateRow({
  summary,
  relation,
  departments,
  busy,
  onOpenDelegation,
}: {
  summary: PlanDelegationSummary | null;
  relation: Relation | null;
  departments: string[] | null;
  busy: boolean;
  onOpenDelegation: (delegationId?: string) => void;
}) {
  if (relation !== "DELEGATE") return null;
  if (!summary || summary.stale) return null;

  const held = summary.mine;
  const handedBack = summary.myHandedBack;
  const viewOnly = held.length === 0 && handedBack.length === 0;

  // Read scope is the only thing a view-only share has to describe itself with.
  const readable = departments ?? [];
  if (viewOnly && readable.length === 0) return null;

  return (
    <Frame>
      <div className="flex gap-2 items-center flex-wrap">
        <div className="flex gap-2 items-center flex-wrap grow min-w-0">
          <p className="text-body2 text-muted">
            {viewOnly ? "You can read" : held.length > 0 ? "You hold" : "You have handed back"}
          </p>
          {(viewOnly ? readable : held.length > 0 ? held : handedBack).map((code) => (
            <Chip key={code} size="small" variant="outlined" label={code} />
          ))}
          {held.length > 0 && handedBack.length > 0 && (
            <span className="text-caption text-muted">
              {`handed back: ${handedBack.join(", ")}`}
            </span>
          )}
        </div>
        <Button size="small" onClick={() => onOpenDelegation()} disabled={busy}>
          {viewOnly ? "Who has what" : held.length > 0 ? "Hand work back" : "Delegation"}
        </Button>
      </div>
    </Frame>
  );
}
