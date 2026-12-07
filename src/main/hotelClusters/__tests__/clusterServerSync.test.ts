/**
 * Cluster definitions ⇄ server document (merge rules) and recovery from the
 * ratios stamped on synced positions. In-memory databases throughout.
 */

import { beforeEach, describe, expect, it } from "vitest";
import Database from "better-sqlite3-multiple-ciphers";
import { applyHotelClustersV13 } from "../schema";
import { listClusters, saveCluster, deleteCluster } from "../repo";
import {
  applyServerClusters,
  buildClusterPush,
  clusterSyncInfo,
  completeClusterPush,
} from "../serverSync";
import { applyRecoveredClusters, scanRecoverableClusters } from "../recover";
import {
  applyValueStoreV11,
  POSITIONS_VALUE_TABLES_SQL,
} from "../../positions/schema";
import type { Cluster } from "../../../shared/kairosSync/protocol";

type Db = InstanceType<typeof Database>;

const A = "OU11111";
const B = "OU22222";
const C = "OU33333";
const T0 = "2026-07-01T00:00:00.000Z";
const T1 = "2026-07-02T00:00:00.000Z";
const T2 = "2026-07-03T00:00:00.000Z";

function wire(id: string, name: string, members: Array<[string, number]>): Cluster {
  return {
    id,
    name,
    sortOrder: 0,
    members: members.map(([ou, weight], i) => ({ ou, weight, sortOrder: i })),
  };
}

let db: Db;

beforeEach(() => {
  db = new Database(":memory:");
  applyHotelClustersV13(db);
});

describe("pull", () => {
  it("adds server clusters under their server ids, marked in step", () => {
    const result = applyServerClusters(
      db,
      { version: 3, clusters: [wire("srv-1", "North", [[A, 0.5], [B, 0.5]])] },
      T0
    );
    expect(result).toMatchObject({ added: 1, updated: 0, removed: 0, version: 3 });
    const [cluster] = listClusters(db);
    expect(cluster.id).toBe("srv-1");
    expect(cluster.members).toEqual([
      { ou: A, weight: 0.5 },
      { ou: B, weight: 0.5 },
    ]);
    expect(cluster.sync).toBe("SYNCED");
    expect(cluster.origin).toBe("server");
    expect(clusterSyncInfo(db).serverVersion).toBe(3);
  });

  it("server wins over an unchanged copy", () => {
    applyServerClusters(db, { version: 1, clusters: [wire("c", "N", [[A, 1]])] }, T0);
    const result = applyServerClusters(
      db,
      { version: 2, clusters: [wire("c", "N", [[A, 0.4], [B, 0.6]])] },
      T1
    );
    expect(result.updated).toBe(1);
    expect(listClusters(db)[0].members).toHaveLength(2);
  });

  it("keeps a local edit over a server change, and reports it", () => {
    applyServerClusters(db, { version: 1, clusters: [wire("c", "N", [[A, 1]])] }, T0);
    saveCluster(db, { id: "c", name: "N", members: [{ ou: A, weight: 0.7 }] }, { now: T1 });
    expect(listClusters(db)[0].sync).toBe("MODIFIED");

    const result = applyServerClusters(
      db,
      { version: 2, clusters: [wire("c", "N", [[A, 0.2]])] },
      T2
    );
    expect(result.keptLocal).toEqual(["N"]);
    expect(listClusters(db)[0].members[0].weight).toBe(0.7);
  });

  it("soft-deletes a server-known cluster the server removed, but never a local-only one", () => {
    applyServerClusters(db, { version: 1, clusters: [wire("c", "N", [[A, 1]])] }, T0);
    saveCluster(db, { name: "Mine", members: [{ ou: B, weight: 1 }] }, { now: T0 });

    const result = applyServerClusters(db, { version: 2, clusters: [] }, T1);
    expect(result.removed).toBe(1);
    expect(listClusters(db).map((c) => c.name)).toEqual(["Mine"]);
  });

  it("skips invalid server entries instead of failing the pull", () => {
    const result = applyServerClusters(
      db,
      {
        version: 1,
        clusters: [wire("bad", "Bad", [[A, 2]]), wire("ok", "Ok", [[B, 1]])],
      },
      T0
    );
    expect(result.skipped).toHaveLength(1);
    expect(listClusters(db).map((c) => c.id)).toEqual(["ok"]);
  });
});

describe("publish", () => {
  it("lays local changes over the server document and keeps everyone else's", () => {
    applyServerClusters(
      db,
      { version: 1, clusters: [wire("theirs", "Theirs", [[C, 1]])] },
      T0
    );
    saveCluster(db, { name: "Mine", members: [{ ou: A, weight: 1 }] }, { now: T1 });

    // The server has gained another administrator's cluster meanwhile.
    const server = [wire("theirs", "Theirs", [[C, 1]]), wire("new", "New", [[B, 1]])];
    const plan = buildClusterPush(db, server);
    expect(plan.clusters.map((c) => c.name).sort()).toEqual(["Mine", "New", "Theirs"]);
    expect(plan.sentIds).toHaveLength(1);
    expect(plan.removedIds).toEqual([]);
  });

  it("sends a local delete of a server cluster, and nothing for an untouched one", () => {
    applyServerClusters(
      db,
      { version: 1, clusters: [wire("a", "A", [[A, 1]]), wire("b", "B", [[B, 1]])] },
      T0
    );
    deleteCluster(db, "a", { now: T1 });
    const plan = buildClusterPush(db, [wire("a", "A", [[A, 1]]), wire("b", "B", [[B, 1]])]);
    expect(plan.removedIds).toEqual(["a"]);
    expect(plan.clusters.map((c) => c.id)).toEqual(["b"]);
    expect(clusterSyncInfo(db).deletedPending).toBe(1);
  });

  it("does not resurrect a cluster another administrator deleted", () => {
    applyServerClusters(db, { version: 1, clusters: [wire("a", "A", [[A, 1]])] }, T0);
    const plan = buildClusterPush(db, []);
    expect(plan.clusters).toEqual([]);
  });

  it("after a successful push everything sent reads as in step", () => {
    saveCluster(db, { name: "Mine", members: [{ ou: A, weight: 1 }] }, { now: T0 });
    const plan = buildClusterPush(db, []);
    completeClusterPush(db, plan, 5, T1);
    const [cluster] = listClusters(db);
    expect(cluster.sync).toBe("SYNCED");
    expect(clusterSyncInfo(db)).toMatchObject({ serverVersion: 5, localOnly: 0, modified: 0 });
  });
});

describe("recovery from synced positions", () => {
  let valuesDb: Db;

  const insert = (
    id: string,
    ou: string,
    cluster: string,
    weight: number | null,
    name: string | null,
    updatedAt: string,
    override: number | null = null
  ) =>
    valuesDb
      .prepare(
        `INSERT INTO positions (id, ou, scenario_id, cluster, cluster_multiplier_override,
                                cluster_weight_snapshot, cluster_name_snapshot, updated_at)
         VALUES (?, ?, 's1', ?, ?, ?, ?, ?)`
      )
      .run(id, ou, cluster, override, weight, name, updatedAt);

  beforeEach(() => {
    valuesDb = new Database(":memory:");
    valuesDb.exec(POSITIONS_VALUE_TABLES_SQL);
    applyValueStoreV11(valuesDb);
    // POSITIONS_VALUE_TABLES_SQL already carries the snapshot columns.
  });

  it("groups stamped ratios by the original cluster id", () => {
    insert("p1", A, "cl-1", 0.6, "HR shared", T0);
    insert("p2", B, "cl-1", 0.4, "HR shared", T0);
    insert("p3", A, "cl-1", 0.6, "HR shared", T1);

    const scan = scanRecoverableClusters(db, valuesDb);
    expect(scan.candidates).toHaveLength(1);
    const [candidate] = scan.candidates;
    expect(candidate.id).toBe("cl-1");
    expect(candidate.name).toBe("HR shared");
    expect(candidate.members.map((m) => [m.ou, m.weight])).toEqual([
      [A, 0.6],
      [B, 0.4],
    ]);
    expect(candidate.assignedPositions).toBe(3);
  });

  it("uses the newest row on a disagreement, and says so", () => {
    insert("p1", A, "cl-1", 0.5, "X", T0);
    insert("p2", A, "cl-1", 0.7, "X", T1);
    const [candidate] = scanRecoverableClusters(db, valuesDb).candidates;
    expect(candidate.members[0].weight).toBe(0.7);
    expect(candidate.members[0].conflictingWeights).toEqual([0.5]);
    expect(candidate.warnings.some((w) => w.includes("disagree"))).toBe(true);
  });

  it("does not turn a single-hotel override into the member weight", () => {
    insert("p1", A, "cl-1", 0.3, "Solo", T0, 0.3);
    const [candidate] = scanRecoverableClusters(db, valuesDb).candidates;
    expect(candidate.members).toEqual([
      { ou: A, weight: 1, positions: 1, conflictingWeights: [] },
    ]);
  });

  it("reports hotels and clusters it has nothing to rebuild from", () => {
    insert("p1", A, "cl-1", 0.5, "Half", T0);
    insert("p2", B, "cl-1", null, null, T0);
    insert("p3", C, "cl-2", null, null, T0);
    const scan = scanRecoverableClusters(db, valuesDb);
    expect(scan.candidates[0].hotelsWithoutSnapshot).toEqual([B]);
    expect(scan.unrecoverable).toEqual([{ id: "cl-2", assignedPositions: 1 }]);
  });

  it("skips clusters this computer already defines", () => {
    const id = saveCluster(db, { name: "Live", members: [{ ou: A, weight: 1 }] }, { now: T0 });
    insert("p1", A, id, 1, "Live", T0);
    expect(scanRecoverableClusters(db, valuesDb).candidates).toEqual([]);
  });

  it("restores under the original id as a local-only 'recovered' cluster", () => {
    insert("p1", A, "cl-1", 0.5, "Shared", T0);
    insert("p2", B, "cl-1", 0.5, "Shared", T0);
    saveCluster(db, { name: "Shared", members: [{ ou: C, weight: 1 }] }, { now: T0 });

    expect(applyRecoveredClusters(db, valuesDb, ["cl-1"], T1)).toBe(1);
    const recovered = listClusters(db).find((c) => c.id === "cl-1")!;
    expect(recovered.name).toBe("Shared (recovered)"); // name clash resolved
    expect(recovered.origin).toBe("recovered");
    expect(recovered.sync).toBe("LOCAL_ONLY");
    expect(recovered.members).toEqual([
      { ou: A, weight: 0.5 },
      { ou: B, weight: 0.5 },
    ]);
    // And it is no longer a candidate.
    expect(scanRecoverableClusters(db, valuesDb).candidates).toEqual([]);
  });

  it("a later pull of the real definition replaces a recovered one", () => {
    insert("p1", A, "cl-1", 0.5, "Shared", T0);
    applyRecoveredClusters(db, valuesDb, ["cl-1"], T0);
    applyServerClusters(
      db,
      { version: 1, clusters: [wire("cl-1", "Shared", [[A, 0.5], [B, 0.5]])] },
      T1
    );
    const [cluster] = listClusters(db);
    expect(cluster.members).toHaveLength(2);
    expect(cluster.sync).toBe("SYNCED");
  });
});
