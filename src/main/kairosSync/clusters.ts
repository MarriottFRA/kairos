/**
 * Cluster definitions over the wire — the network half of
 * main/hotelClusters/serverSync.ts (which owns the merge rules).
 * -----------------------------------------------------------
 * Called ONLY from the plan sync cycle on the Sync page, like everything else
 * this app syncs: a plan download pulls the definitions first, a plan publish
 * pushes this computer's cluster changes afterwards. Nothing polls, so a hotel
 * can work offline on what it holds.
 *
 *   pullClusters   everyone. `GET /clusters/version` first, and the document
 *                  only when it moved past what is applied here.
 *   pushClusters   administrators. Fetch → merge local changes over → PUT the
 *                  whole document → apply the result. Never a bare local list,
 *                  because the PUT tombstones whatever it omits.
 */

import type Database from "better-sqlite3-multiple-ciphers";
import { KairosClient } from "./client";
import * as plansApi from "./plans";
import {
  appliedClusterVersion,
  applyServerClusters,
  buildClusterPush,
  completeClusterPush,
} from "../hotelClusters/serverSync";
import type {
  ClusterPullResult,
  ClusterPushResult,
} from "../../shared/hotelClusters/ipc";

type Db = InstanceType<typeof Database>;

/** Pull the server's cluster document if it is newer than what is applied. */
export async function pullClusters(
  db: Db,
  client: KairosClient
): Promise<ClusterPullResult> {
  const applied = appliedClusterVersion(db);
  const serverVersion = (await plansApi.fetchClusterVersion(client)).version;
  if (serverVersion <= applied) {
    return {
      fetched: false,
      version: applied,
      added: 0,
      updated: 0,
      removed: 0,
      keptLocal: [],
      skipped: [],
    };
  }
  const document = await plansApi.fetchClusters(client, null);
  return applyServerClusters(
    db,
    { version: document.version, clusters: document.clusters ?? [] },
    new Date().toISOString()
  );
}

/**
 * Publish this computer's cluster changes. A non-administrator gets the
 * server's 403, which the caller turns into "ask an administrator".
 *
 * Read-modify-write without a precondition: `PUT /clusters` takes no If-Match.
 * The window between the GET and the PUT is one round trip, the endpoint is
 * administrators-only and rate-limited, and the result is applied straight back
 * — so a concurrent publish is overwritten at worst for the clusters both
 * touched, never for the ones only the other touched.
 */
export async function pushClusters(
  db: Db,
  client: KairosClient
): Promise<ClusterPushResult> {
  const document = await plansApi.fetchClusters(client, null);
  const plan = buildClusterPush(db, document.clusters ?? []);
  const result = await plansApi.putClusters(client, plan.clusters);
  const pull = completeClusterPush(db, plan, result.version, new Date().toISOString());
  return {
    version: result.version,
    total: plan.clusters.length,
    sent: plan.sentIds.length,
    removed: plan.removedIds.length,
    pull,
  };
}
