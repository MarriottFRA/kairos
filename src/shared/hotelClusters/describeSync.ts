/**
 * One sentence about the cluster half of a plan download or publish, for the
 * Sync page's messages. Empty when there is nothing worth saying — a cluster
 * document that did not move is the normal case and stays silent.
 */

import type { ClusterSyncOutcome } from "./ipc";

function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function describeClusterSync(
  outcome: ClusterSyncOutcome | null | undefined
): { text: string; severity: "info" | "warning" } | null {
  if (!outcome) return null;
  const parts: string[] = [];
  let severity: "info" | "warning" = "info";

  if (outcome.pushed && outcome.pushed.sent + outcome.pushed.removed > 0) {
    const { sent, removed } = outcome.pushed;
    parts.push(
      `Published ${count(sent, "cluster definition")}` +
        (removed ? ` and removed ${removed}` : "") +
        "."
    );
  }

  const pulled = outcome.pulled;
  if (pulled?.fetched) {
    const changes = [
      pulled.added && `${pulled.added} added`,
      pulled.updated && `${pulled.updated} updated`,
      pulled.removed && `${pulled.removed} removed`,
    ].filter(Boolean);
    if (changes.length) parts.push(`Hotel clusters from the server: ${changes.join(", ")}.`);
    if (pulled.keptLocal.length) {
      parts.push(
        `Kept this computer's unpublished changes to ${pulled.keptLocal.join(", ")}.`
      );
    }
    if (pulled.skipped.length) {
      severity = "warning";
      parts.push(`${count(pulled.skipped.length, "server cluster")} could not be used.`);
    }
  }

  if (outcome.publishNotPermitted) {
    parts.push(
      "Your cluster changes stay on this computer — only administrators can publish " +
        "cluster definitions. Positions still carry each hotel's ratio."
    );
  }
  if (outcome.error) {
    severity = "warning";
    parts.push(`Hotel clusters did not sync (${outcome.error}); the plan itself did.`);
  }

  return parts.length ? { text: parts.join(" "), severity } : null;
}
