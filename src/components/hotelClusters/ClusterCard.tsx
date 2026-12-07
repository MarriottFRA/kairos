/**
 * ClusterCard — one hotel cluster as a collapsible accordion: the summary row
 * (name + member chips + weight-sum warning + assignment count + actions)
 * always visible, the assigned-positions view revealed when expanded.
 * Expansion is controlled by the parent so only one cluster is open at a time
 * (the KpiDriverCard idiom).
 */

import { ChevronDown, Copy, Pencil, Trash2, UserPlus } from "lucide-react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Button,
  Chip,
  Tooltip,
} from "@/components/ui";
import {
  ClusterPositionRefDto,
  HotelClusterDto,
} from "../../shared/hotelClusters/ipc";
import { WEIGHT_SUM_TOLERANCE, weightSum } from "./ClusterMembersEditor";
import ClusterAssignmentsList, {
  AssignmentsState,
} from "./ClusterAssignmentsList";

export interface ClusterCardProps {
  cluster: HotelClusterDto;
  expanded: boolean;
  onToggle: () => void;
  /** Resolve a hotel's display name (fall back to the raw OU). */
  hotelName: (ou: string) => string;
  /** Assigned positions (null while loading), plus the failure mode if any. */
  assignments: ClusterPositionRefDto[] | null;
  assignmentsState: AssignmentsState;
  /** Start a cluster position from here: opens the Positions grid at the
   *  cluster's first member hotel with a new row already assigned to it. */
  onAddPosition?: (cluster: HotelClusterDto) => void;
  /** Link a standalone row into an existing cluster-position group. */
  onAdopt?: (position: ClusterPositionRefDto, clusterLinkId: string) => void;
  /** The position id currently being linked, if any. */
  adopting?: string | null;
  busy?: boolean;
  onEdit: (cluster: HotelClusterDto) => void;
  onDuplicate: (cluster: HotelClusterDto) => void;
  onDelete: (cluster: HotelClusterDto) => void;
}

export default function ClusterCard({
  cluster,
  expanded,
  onToggle,
  hotelName,
  assignments,
  assignmentsState,
  onAddPosition,
  onAdopt,
  adopting,
  busy,
  onEdit,
  onDuplicate,
  onDelete,
}: ClusterCardProps) {
  const sum = weightSum(cluster.members);
  const sumOff = Math.abs(sum - 1) > WEIGHT_SUM_TOLERANCE;

  // Buttons live inside the summary row; stop the click from toggling the panel.
  const act = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };

  return (
    <Accordion
      variant="outlined"
      expanded={expanded}
      onChange={onToggle}
      disableGutters
      // Each card keeps its full outline and no hairline above: the cards sit
      // apart in a gapped column, not flush like a stacked accordion group.
      className="border-t! before:hidden"
    >
      {/* The summary is a div with role="button" (plus Enter/Space handling),
          not a <button>: the row holds action buttons, and a <button> can't
          nest inside one. */}
      <AccordionSummary expandIcon={<ChevronDown />}>
        <div className="flex w-full flex-wrap items-center gap-2 pr-2">
          <h6 className="mr-1 text-subtitle1 font-semibold">{cluster.name}</h6>
          {cluster.members.map((member) => (
            <Chip
              key={member.ou}
              size="small"
              variant="outlined"
              label={
                <span>
                  {hotelName(member.ou)}{" "}
                  <span className="font-mono">×{member.weight.toFixed(2)}</span>
                </span>
              }
            />
          ))}
          {sumOff && (
            <Tooltip
              title={`Weights don't sum to 1 — assigned people are counted at ${Math.round(
                sum * 100
              )}% of a person across the cluster.`}
            >
              <Chip
                size="small"
                color="warning"
                label={`Σ ${sum.toFixed(2)}`}
                className="font-mono"
              />
            </Tooltip>
          )}
          {assignments !== null && (
            <Chip
              size="small"
              variant="outlined"
              label={`${assignments.length} position${
                assignments.length === 1 ? "" : "s"
              }`}
            />
          )}
          {cluster.sync === "LOCAL_ONLY" && (
            <Tooltip
              title={
                cluster.origin === "recovered"
                  ? "Rebuilt from the ratios on synced positions. Check the member hotels — only hotels with a position in this cluster on this computer could be recovered."
                  : "Not on the server yet, so other computers don't have this definition. An administrator can publish it."
              }
            >
              <Chip
                size="small"
                color={cluster.origin === "recovered" ? "warning" : "default"}
                variant="outlined"
                label={cluster.origin === "recovered" ? "Recovered" : "This computer only"}
              />
            </Tooltip>
          )}
          {cluster.sync === "MODIFIED" && (
            <Tooltip title="Changed on this computer since it was last synced with the server.">
              <Chip size="small" variant="outlined" color="info" label="Changed here" />
            </Tooltip>
          )}

          <div className="grow" />

          {onAddPosition && (
            <Button
              size="small"
              startIcon={<UserPlus />}
              onClick={act(() => onAddPosition(cluster))}
              disabled={busy}
            >
              Add position
            </Button>
          )}
          <Button
            size="small"
            startIcon={<Copy />}
            onClick={act(() => onDuplicate(cluster))}
            disabled={busy}
          >
            Duplicate
          </Button>
          <Button
            size="small"
            startIcon={<Pencil />}
            onClick={act(() => onEdit(cluster))}
            disabled={busy}
          >
            Edit
          </Button>
          <Button
            size="small"
            color="error"
            startIcon={<Trash2 />}
            onClick={act(() => onDelete(cluster))}
            disabled={busy}
          >
            Delete
          </Button>
        </div>
      </AccordionSummary>
      <AccordionDetails>
        <ClusterAssignmentsList
          cluster={cluster}
          hotelName={hotelName}
          assignments={assignments}
          state={assignmentsState}
          onAdopt={onAdopt}
          adopting={adopting}
        />
      </AccordionDetails>
    </Accordion>
  );
}
