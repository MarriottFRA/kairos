/**
 * Rebuild missing cluster definitions from the ratios stamped on positions.
 * -----------------------------------------------------------
 * Every position published by a machine that HELD its cluster carries the
 * resolved ratio with it (`cluster_weight_snapshot` / `cluster_name_snapshot`,
 * see main/kairosSync/clusterSnapshot.ts). Grouped by cluster id, those rows
 * are most of a definition: the id, the name, and one member hotel + weight per
 * OU that has a position in the cluster.
 *
 * The rebuilt definition keeps the ORIGINAL id. That is the whole point —
 * every assignment on every synced position points at that id, so the moment
 * it exists again they resolve to CLUSTER instead of SNAPSHOT/DANGLING, and the
 * Clusters page, the picker and editing all work again.
 *
 * ## What it cannot know, and how that is handled
 *
 *  - A member hotel with no position in the cluster on THIS computer leaves no
 *    trace. The rebuilt cluster is then missing that hotel. Nothing here moves
 *    a number (each hotel's rows already carry their own ratio), but the user
 *    is told the list may be incomplete.
 *  - A single-hotel cluster with a manual override stamps the OVERRIDE, not the
 *    member weight. When every ratio for that hotel equals the rows' override
 *    the member weight is unknowable; it is recorded as 1 and the override
 *    stays on the rows, so the effective ratio is unchanged.
 *  - Rows that disagree (the owner moved a weight between publishes): the most
 *    recently updated row wins, the others are listed as conflicts.
 *
 * Only ids with NO live local definition are candidates — a definition this
 * computer holds always wins (the same rule the resolver applies). A cluster
 * that was deleted here is a candidate again: the positions still point at it.
 *
 * Recovered clusters are marked `origin = 'recovered'` and are NOT server-known,
 * so they never overwrite the server's copy unless an administrator publishes
 * them on purpose, and a later pull that brings the real definition replaces
 * them (identical content is simply marked in step).
 */

import type Database from "better-sqlite3-multiple-ciphers";
import { listClusterRecords, writeClusterRow } from "./repo";
import { normalizeOu } from "../positions/ouScope";
import { prepared } from "../positions/stmtCache";
import {
  isValidClusterWeight,
  type ClusterRecoveryScan,
  type RecoverableCluster,
} from "../../shared/hotelClusters/ipc";

type Db = InstanceType<typeof Database>;

interface SnapshotRow {
  cluster: string;
  ou: string;
  scenario_id: string;
  weight: number | null;
  name: string | null;
  override: number | null;
  updated_at: string;
}

const WEIGHT_EPSILON = 1e-9;

/** Live scenario ids, or null when this store has no scenarios table (tests). */
function liveScenarioIds(structureDb: Db): Set<string> | null {
  const table = structureDb
    .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'scenarios'`)
    .get();
  if (!table) return null;
  const rows = prepared(
    structureDb,
    `SELECT id FROM scenarios WHERE deleted_at IS NULL`
  ).all() as Array<{ id: string }>;
  return new Set(rows.map((row) => row.id));
}

/**
 * Dry run. Reads the encrypted positions (all hotels, live rows only) and the
 * plaintext definitions; writes nothing.
 */
export function scanRecoverableClusters(
  structureDb: Db,
  valuesDb: Db
): ClusterRecoveryScan {
  const live = new Set(
    listClusterRecords(structureDb)
      .filter((record) => !record.deletedAt)
      .map((record) => record.id)
  );

  const rows = prepared(
    valuesDb,
    `SELECT cluster, ou, scenario_id, cluster_weight_snapshot AS weight,
            cluster_name_snapshot AS name,
            cluster_multiplier_override AS override, updated_at
       FROM positions
      WHERE deleted_at IS NULL AND cluster <> ''
      ORDER BY updated_at DESC, id`
  ).all() as SnapshotRow[];

  // Positions of a deleted plan are still live rows in the encrypted store
  // (scenarios live in the other file, so no JOIN). Their ratios may be years
  // old, and their hotels may have left the cluster since — skip them, as the
  // Clusters page's assignment view does.
  const liveScenarios = liveScenarioIds(structureDb);

  interface Acc {
    name: string;
    assigned: number;
    withoutSnapshot: number;
    hotelsAssigned: Set<string>;
    members: Map<
      string,
      { weight: number; positions: number; conflicts: Set<number>; overrides: number[] }
    >;
  }
  const byId = new Map<string, Acc>();

  for (const row of rows) {
    if (live.has(row.cluster)) continue;
    if (liveScenarios && !liveScenarios.has(row.scenario_id)) continue;
    const ou = normalizeOu(row.ou) ?? row.ou;
    let acc = byId.get(row.cluster);
    if (!acc) {
      acc = {
        name: "",
        assigned: 0,
        withoutSnapshot: 0,
        hotelsAssigned: new Set(),
        members: new Map(),
      };
      byId.set(row.cluster, acc);
    }
    acc.assigned += 1;
    acc.hotelsAssigned.add(ou);

    if (!isValidClusterWeight(row.weight)) {
      acc.withoutSnapshot += 1;
      continue;
    }
    const name = (row.name ?? "").trim();
    if (name && !acc.name) acc.name = name; // rows are newest-first

    const member = acc.members.get(ou);
    if (!member) {
      acc.members.set(ou, {
        weight: row.weight,
        positions: 1,
        conflicts: new Set(),
        overrides: [row.override ?? Number.NaN],
      });
    } else {
      member.positions += 1;
      member.overrides.push(row.override ?? Number.NaN);
      if (Math.abs(member.weight - row.weight) > WEIGHT_EPSILON) {
        member.conflicts.add(row.weight);
      }
    }
  }

  const candidates: RecoverableCluster[] = [];
  const unrecoverable: ClusterRecoveryScan["unrecoverable"] = [];

  for (const [id, acc] of byId) {
    if (acc.members.size === 0) {
      unrecoverable.push({ id, assignedPositions: acc.assigned });
      continue;
    }
    const warnings: string[] = [];

    const members = [...acc.members.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ou, m]) => {
        let weight = m.weight;
        // Single-hotel cluster whose every row's override IS the stamped
        // ratio: the stamp is the override, the member weight is unknown.
        if (
          acc.members.size === 1 &&
          m.overrides.every((o) => Math.abs(o - m.weight) <= WEIGHT_EPSILON)
        ) {
          if (weight !== 1) {
            warnings.push(
              `${ou}: the positions carry a manual override (×${m.weight.toFixed(2)}), ` +
                "so the hotel's own weight is unknown and has been set to ×1. " +
                "The override still applies."
            );
          }
          weight = 1;
        }
        if (m.conflicts.size > 0) {
          warnings.push(
            `${ou}: positions disagree on the ratio ` +
              `(${[m.weight, ...m.conflicts].map((w) => `×${w.toFixed(2)}`).join(", ")}); ` +
              `using ×${m.weight.toFixed(2)} from the most recently changed position.`
          );
        }
        return {
          ou,
          weight,
          positions: m.positions,
          conflictingWeights: [...m.conflicts],
        };
      });

    const hotelsWithoutSnapshot = [...acc.hotelsAssigned]
      .filter((ou) => !acc.members.has(ou))
      .sort();
    if (hotelsWithoutSnapshot.length > 0) {
      warnings.push(
        `Positions at ${hotelsWithoutSnapshot.join(", ")} are assigned but carry no ` +
          "ratio, so those hotels are not in the rebuilt cluster."
      );
    }

    candidates.push({
      id,
      name: acc.name || `Recovered cluster ${id.slice(0, 8)}`,
      members,
      assignedPositions: acc.assigned,
      positionsWithoutSnapshot: acc.withoutSnapshot,
      hotelsWithoutSnapshot,
      warnings,
    });
  }

  candidates.sort((a, b) => a.name.localeCompare(b.name));
  return { secureAvailable: true, candidates, unrecoverable };
}

/**
 * Write the chosen candidates. Re-scans rather than trusting anything sent
 * from the renderer, so what lands is exactly what the scan derives now.
 * Names that collide with a live cluster get a " (recovered)" suffix — the
 * Clusters dialog refuses duplicate names, and a recovered cluster must not
 * become uneditable because of it.
 */
export function applyRecoveredClusters(
  structureDb: Db,
  valuesDb: Db,
  ids: readonly string[],
  now: string
): number {
  const wanted = new Set(ids);
  const scan = scanRecoverableClusters(structureDb, valuesDb);
  const takenNames = new Set(
    listClusterRecords(structureDb)
      .filter((record) => !record.deletedAt)
      .map((record) => record.name.trim().toLowerCase())
  );
  const top = prepared(
    structureDb,
    `SELECT COALESCE(MAX(sort_order), 0) AS top FROM hotel_clusters`
  ).get() as { top: number };
  let sortOrder = top.top;

  let restored = 0;
  structureDb.transaction(() => {
    for (const candidate of scan.candidates) {
      if (!wanted.has(candidate.id)) continue;
      let name = candidate.name;
      for (let n = 1; takenNames.has(name.trim().toLowerCase()); n += 1) {
        name = `${candidate.name} (recovered${n > 1 ? ` ${n}` : ""})`;
      }
      takenNames.add(name.trim().toLowerCase());
      sortOrder += 10;
      writeClusterRow(structureDb, {
        id: candidate.id,
        name,
        sortOrder,
        members: candidate.members.map(({ ou, weight }) => ({ ou, weight })),
        now,
        origin: "recovered",
        serverKnown: false,
        serverSyncedAt: null,
      });
      restored += 1;
    }
  })();
  return restored;
}
