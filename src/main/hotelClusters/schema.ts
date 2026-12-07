/**
 * Hotel clusters DDL, shared between local_db.ts (migration v13) and the
 * tests. Must stay free of Electron imports — tests exec this against
 * in-memory databases.
 *
 * A hotel cluster is a named CROSS-OU group of hotels with per-hotel weights
 * (see src/shared/hotelClusters/ipc.ts). Definitions are plaintext reference
 * data; the assignment lives on the encrypted positions table (the repurposed
 * `cluster` column stores the cluster id) with no cross-file FK — dangling
 * ids resolve to weight 1 at load.
 */

import type Database from "better-sqlite3-multiple-ciphers";

export const HOTEL_CLUSTERS_SQL = `
  CREATE TABLE IF NOT EXISTS hotel_clusters (
      id         TEXT PRIMARY KEY,
      -- Deliberately NO ou column: a cluster spans OUs. Membership carries
      -- the OU.
      name       TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
  );
  CREATE TABLE IF NOT EXISTS hotel_cluster_members (
      cluster_id TEXT NOT NULL REFERENCES hotel_clusters(id) ON DELETE CASCADE,
      ou         TEXT NOT NULL,
      -- This hotel's share of an assigned person; validated 0 < w <= 1 at the
      -- repo. Weights across a cluster usually sum to 1 but are not forced to.
      weight     REAL NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (cluster_id, ou)
  );
  CREATE INDEX IF NOT EXISTS idx_hotel_cluster_members_ou
    ON hotel_cluster_members (ou);
`;

/**
 * Server-sync bookkeeping for cluster definitions (local migration v6).
 *
 *   server_known      1 = this id exists in the server's cluster document as
 *                     of the last pull/push. A cluster that is server-known and
 *                     then vanishes from the document was removed server-side.
 *   server_synced_at  the row's `updated_at` at the moment it last matched the
 *                     server. `updated_at <> server_synced_at` (or NULL) means
 *                     "changed on this computer since" — the only edits an
 *                     administrator's publish sends, and the only ones a pull
 *                     will not overwrite.
 *   origin            how the definition first arrived here: 'local' (made on
 *                     this computer), 'server' (pulled) or 'recovered' (rebuilt
 *                     from the ratios stamped on synced positions — see
 *                     main/hotelClusters/recover.ts). Display only.
 *
 * `hotel_cluster_sync_meta` is a tiny key/value table for the document-level
 * state: the server version last applied and when.
 *
 * Column-guarded, so it is safe as both a baseline step and a migration.
 */
export function applyHotelClusterSyncColumns(
  handle: InstanceType<typeof Database>
): void {
  const columns = handle
    .prepare("PRAGMA table_info(hotel_clusters)")
    .all() as Array<{ name: string }>;
  if (columns.length === 0) return; // table not created yet — nothing to upgrade
  const present = new Set(columns.map((column) => column.name));

  if (!present.has("server_known")) {
    handle.exec(
      `ALTER TABLE hotel_clusters ADD COLUMN server_known INTEGER NOT NULL DEFAULT 0`
    );
  }
  if (!present.has("server_synced_at")) {
    handle.exec(`ALTER TABLE hotel_clusters ADD COLUMN server_synced_at TEXT`);
  }
  if (!present.has("origin")) {
    handle.exec(
      `ALTER TABLE hotel_clusters ADD COLUMN origin TEXT NOT NULL DEFAULT 'local'`
    );
  }
  handle.exec(`
    CREATE TABLE IF NOT EXISTS hotel_cluster_sync_meta (
        key        TEXT PRIMARY KEY,
        value      TEXT NOT NULL,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

/**
 * Local migration v13 — pure CREATE IF NOT EXISTS, idempotent. Also applies
 * the (column-guarded) sync columns so a fresh baseline and a rebuilt store
 * come out in the same shape as an upgraded one.
 */
export function applyHotelClustersV13(
  handle: InstanceType<typeof Database>
): void {
  handle.exec(HOTEL_CLUSTERS_SQL);
  applyHotelClusterSyncColumns(handle);
}
