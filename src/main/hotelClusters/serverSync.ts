/**
 * Hotel-cluster definitions ⇄ the server's cluster document.
 * -----------------------------------------------------------
 * Clusters span hotels, so they cannot ride inside a plan bundle: the server
 * keeps them as ONE global document (`GET/PUT /kairos/clusters`) with its own
 * version counter, surfaced on every `/sync/heads` as `clustersVersion`.
 *
 *   GET  readable by anyone signed in — every machine pulls.
 *   PUT  administrators only, and a WHOLE-DOCUMENT replace: anything missing
 *        from the body is tombstoned server-side.
 *
 * The second point is why a publish here is never "send my list". It is:
 * fetch the server's document, lay this computer's own changes over it, send
 * the result. An administrator who has not pulled a colleague's new cluster
 * must not delete it by publishing.
 *
 * ## What counts as "my change"
 *
 * Each row carries `server_synced_at` — its `updated_at` as of the moment it
 * last matched the server. A row whose `updated_at` has moved on since (or
 * that the server has never seen) is a local change. That one rule decides
 * both directions:
 *
 *   pull     server wins, EXCEPT over a local change (kept, and reported, so a
 *            pending publish is not silently reverted)
 *   publish  only local changes are sent; everything else goes back exactly
 *            as the server had it
 *
 * ## What a pull deliberately does NOT do
 *
 * It does not run cluster-position membership sync (`syncClusterMembership`).
 * That materialises sibling ROWS in member hotels — budget data — and a
 * background download of reference data must never write positions. The next
 * edit in the grid, or a save on the Clusters page, reconciles as it always has.
 *
 * And a cluster the server removed is soft-deleted here WITHOUT clearing its
 * assignments (the Clusters page's delete does clear them, after asking).
 * Assigned rows fall back to their stamped ratio, so no number moves until a
 * person decides what to do about it.
 *
 * Pure over the plaintext store — no Electron, no network — so it is tested
 * against in-memory databases. The network half is main/kairosSync/clusters.ts.
 */

import type Database from "better-sqlite3-multiple-ciphers";
import {
  ClusterRecord,
  canonicalMembers,
  listClusterRecords,
  markClusterSynced,
  softDeleteClusterRow,
  writeClusterRow,
} from "./repo";
import { prepared } from "../positions/stmtCache";
import type {
  ClusterPullResult,
  ClusterSyncInfo,
  HotelClusterMember,
} from "../../shared/hotelClusters/ipc";
import type { Cluster } from "../../shared/kairosSync/protocol";

type Db = InstanceType<typeof Database>;

const META_VERSION = "server_version";
const META_PULLED_AT = "pulled_at";
const META_PUSHED_AT = "pushed_at";

// ---------------------------------------------------------------- meta

function getMeta(db: Db, key: string): string | null {
  const row = prepared(
    db,
    `SELECT value FROM hotel_cluster_sync_meta WHERE key = ?`
  ).get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

function setMeta(db: Db, key: string, value: string): void {
  prepared(
    db,
    `INSERT INTO hotel_cluster_sync_meta (key, value, updated_at)
     VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value, updated_at = CURRENT_TIMESTAMP`
  ).run(key, value);
}

/** The server document version last applied on this computer (0 = never). */
export function appliedClusterVersion(db: Db): number {
  return Number(getMeta(db, META_VERSION) ?? 0) || 0;
}

// ---------------------------------------------------------------- helpers

/** Changed on this computer since it last matched the server (or never has). */
function isLocalChange(record: ClusterRecord): boolean {
  return !record.serverKnown || record.serverSyncedAt !== record.updatedAt;
}

function sameMembers(
  a: readonly HotelClusterMember[],
  b: readonly HotelClusterMember[]
): boolean {
  return (
    a.length === b.length &&
    a.every((member, i) => member.ou === b[i].ou && member.weight === b[i].weight)
  );
}

/** Server members in their own order — the wire carries sortOrder per member. */
function orderedWireMembers(cluster: Cluster) {
  return [...(cluster.members ?? [])].sort(
    (x, y) => (x.sortOrder ?? 0) - (y.sortOrder ?? 0)
  );
}

function toWire(record: ClusterRecord): Cluster {
  return {
    id: record.id,
    name: record.name,
    sortOrder: record.sortOrder,
    clientUpdatedAt: record.updatedAt,
    members: record.members.map((member, index) => ({
      ou: member.ou,
      weight: member.weight,
      sortOrder: index,
    })),
  };
}

// ---------------------------------------------------------------- pull

/**
 * Apply the server's cluster document to the local store. See the header for
 * the merge rule. One transaction: a failure leaves the store as it was.
 */
export function applyServerClusters(
  db: Db,
  document: { version: number; clusters: Cluster[] },
  now: string
): ClusterPullResult {
  const result: ClusterPullResult = {
    fetched: true,
    version: document.version,
    added: 0,
    updated: 0,
    removed: 0,
    keptLocal: [],
    skipped: [],
  };

  db.transaction(() => {
    const records = new Map(listClusterRecords(db).map((r) => [r.id, r]));
    const onServer = new Set<string>();

    for (const cluster of document.clusters ?? []) {
      const id = typeof cluster?.id === "string" ? cluster.id : "";
      if (!id) continue;
      onServer.add(id);

      const name = String(cluster.name ?? "").trim();
      const canonical = canonicalMembers(orderedWireMembers(cluster));
      if (!name || "error" in canonical) {
        result.skipped.push(
          `${name || id}: ${"error" in canonical ? canonical.error : "no name"}`
        );
        continue;
      }
      const members = canonical.members;
      const sortOrder = Number.isFinite(cluster.sortOrder) ? cluster.sortOrder : 0;
      const local = records.get(id);

      if (!local) {
        writeClusterRow(db, {
          id, name, sortOrder, members, now,
          origin: "server", serverKnown: true, serverSyncedAt: now,
        });
        result.added += 1;
        continue;
      }

      // A server-known row changed here since the last sync — including one
      // deleted here — is a pending publish. Leave it alone.
      if (local.serverKnown && isLocalChange(local)) {
        result.keptLocal.push(local.name);
        continue;
      }

      const identical =
        !local.deletedAt &&
        local.name === name &&
        local.sortOrder === sortOrder &&
        sameMembers(local.members, members);
      if (identical) {
        // Content already right (e.g. a recovered cluster that matches the
        // owner's real definition): just record that it is in step. No new
        // updated_at, so Results do not go stale for nothing.
        if (isLocalChange(local)) markClusterSynced(db, id, true);
        continue;
      }

      writeClusterRow(db, {
        id, name, sortOrder, members, now,
        origin: local.origin, serverKnown: true, serverSyncedAt: now,
      });
      result.updated += 1;
    }

    // Server-known here, gone from the document → removed server-side.
    for (const local of records.values()) {
      if (!local.serverKnown || onServer.has(local.id)) continue;
      if (local.deletedAt) {
        markClusterSynced(db, local.id, false);
        continue;
      }
      if (isLocalChange(local)) {
        // Edited here after it was removed there. Keep the edit, as a
        // local-only cluster: dropping someone's work on a pull is worse than
        // an administrator having to delete it twice.
        prepared(
          db,
          `UPDATE hotel_clusters SET server_known = 0 WHERE id = ?`
        ).run(local.id);
        result.keptLocal.push(local.name);
        continue;
      }
      softDeleteClusterRow(db, local.id, now);
      result.removed += 1;
    }

    setMeta(db, META_VERSION, String(document.version));
    setMeta(db, META_PULLED_AT, now);
  })();

  return result;
}

// ---------------------------------------------------------------- publish

export interface ClusterPushPlan {
  /** The whole document to PUT. */
  clusters: Cluster[];
  sentIds: string[];
  removedIds: string[];
}

/**
 * Lay this computer's changes over the server's current document. Server rows
 * nobody here touched go back byte-for-byte, so a publish can only ever change
 * what this computer changed.
 */
export function buildClusterPush(db: Db, server: Cluster[]): ClusterPushPlan {
  const out = new Map<string, Cluster>(
    (server ?? []).filter((c) => c?.id).map((c) => [c.id, c])
  );
  const sentIds: string[] = [];
  const removedIds: string[] = [];

  for (const record of listClusterRecords(db)) {
    const changed = isLocalChange(record);
    if (record.deletedAt) {
      // Only a deletion of something the server had, made here since.
      if (record.serverKnown && changed && out.has(record.id)) {
        out.delete(record.id);
        removedIds.push(record.id);
      }
      continue;
    }
    // Unchanged here: the server's copy is at least as new. And an unchanged
    // server-known row the server no longer lists was deleted by someone else —
    // resurrecting it would undo their delete.
    if (!changed) continue;
    out.set(record.id, toWire(record));
    sentIds.push(record.id);
  }

  return { clusters: [...out.values()], sentIds, removedIds };
}

/** After a successful PUT: everything sent now matches the server. */
export function completeClusterPush(
  db: Db,
  plan: ClusterPushPlan,
  version: number,
  now: string
): ClusterPullResult {
  db.transaction(() => {
    for (const id of plan.sentIds) markClusterSynced(db, id, true);
    for (const id of plan.removedIds) markClusterSynced(db, id, false);
  })();
  setMeta(db, META_PUSHED_AT, now);
  // Lands whatever else was in the document (other administrators' clusters)
  // and records the version. The rows just marked compare identical: no-op.
  return applyServerClusters(db, { version, clusters: plan.clusters }, now);
}

// ---------------------------------------------------------------- status

export function clusterSyncInfo(db: Db): ClusterSyncInfo {
  let localOnly = 0;
  let modified = 0;
  let deletedPending = 0;
  for (const record of listClusterRecords(db)) {
    if (record.deletedAt) {
      if (record.serverKnown && isLocalChange(record)) deletedPending += 1;
      continue;
    }
    if (!record.serverKnown) localOnly += 1;
    else if (isLocalChange(record)) modified += 1;
  }
  return {
    serverVersion: appliedClusterVersion(db),
    lastPulledAt: getMeta(db, META_PULLED_AT),
    lastPushedAt: getMeta(db, META_PUSHED_AT),
    localOnly,
    modified,
    deletedPending,
  };
}
