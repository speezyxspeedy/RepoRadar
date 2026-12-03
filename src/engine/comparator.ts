import {
  AnalysisResult,
  ComparisonReport,
  DebtSeverity,
} from '../types/analysis';

/**
 * Compares two analyzed repository snapshots (e.g., two branches or two repositories).
 * Uses real Git blob SHAs, dependency edges, debt tallies, and health breakdowns.
 */
export function compareSnapshots(
  left: AnalysisResult,
  right: AnalysisResult
): ComparisonReport {
  const leftBlobs = new Map<string, string>();
  const rightBlobs = new Map<string, string>();

  for (const item of left.flatFiles) {
    if (item.type === 'blob') leftBlobs.set(item.path, item.sha);
  }
  for (const item of right.flatFiles) {
    if (item.type === 'blob') rightBlobs.set(item.path, item.sha);
  }

  const addedFiles: string[] = [];
  const removedFiles: string[] = [];
  const modifiedFiles: string[] = [];
  let unchangedCount = 0;

  for (const [path, sha] of rightBlobs.entries()) {
    if (!leftBlobs.has(path)) {
      addedFiles.push(path);
    } else if (leftBlobs.get(path) !== sha) {
      modifiedFiles.push(path);
    } else {
      unchangedCount += 1;
    }
  }

  for (const path of leftBlobs.keys()) {
    if (!rightBlobs.has(path)) {
      removedFiles.push(path);
    }
  }

  addedFiles.sort();
  removedFiles.sort();
  modifiedFiles.sort();

  const leftEdgeSet = new Set(left.dependencies.edges.map((e) => `${e.source} -> ${e.target}`));
  const rightEdgeSet = new Set(right.dependencies.edges.map((e) => `${e.source} -> ${e.target}`));

  const addedEdges: { source: string; target: string }[] = [];
  const removedEdges: { source: string; target: string }[] = [];

  for (const e of right.dependencies.edges) {
    if (!leftEdgeSet.has(`${e.source} -> ${e.target}`)) {
      addedEdges.push({ source: e.source, target: e.target });
    }
  }

  for (const e of left.dependencies.edges) {
    if (!rightEdgeSet.has(`${e.source} -> ${e.target}`)) {
      removedEdges.push({ source: e.source, target: e.target });
    }
  }

  const severities: DebtSeverity[] = [
    'Critical',
    'High',
    'Medium',
    'Low',
    'Informational',
  ];
  const bySeverityDiff = {} as Record<DebtSeverity, number>;
  for (const sev of severities) {
    bySeverityDiff[sev] = right.debt.bySeverity[sev] - left.debt.bySeverity[sev];
  }

  const categoryDiffs = left.health.categories.map((leftCat) => {
    const rightCat = right.health.categories.find((c) => c.id === leftCat.id);
    const rightVal = rightCat ? rightCat.score : leftCat.score;
    return {
      name: leftCat.name,
      left: leftCat.score,
      right: rightVal,
      diff: rightVal - leftCat.score,
    };
  });

  return {
    leftLabel: `${left.metadata.fullName} (${left.metadata.analyzedBranch})`,
    rightLabel: `${right.metadata.fullName} (${right.metadata.analyzedBranch})`,
    leftId: left.id,
    rightId: right.id,
    addedFiles,
    removedFiles,
    modifiedFiles,
    unchangedCount,
    dependencyDelta: {
      addedEdges,
      removedEdges,
      nodeCountDiff: right.dependencies.nodes.length - left.dependencies.nodes.length,
      edgeCountDiff: right.dependencies.edges.length - left.dependencies.edges.length,
      circularDiff:
        right.dependencies.circularDependencies.length -
        left.dependencies.circularDependencies.length,
    },
    debtDelta: {
      totalDiff: right.debt.totalFindings - left.debt.totalFindings,
      bySeverityDiff,
    },
    healthDelta: {
      overallDiff: right.health.overall - left.health.overall,
      categoryDiffs,
    },
  };
}
