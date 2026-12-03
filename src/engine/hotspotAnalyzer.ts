import {
  CodeHotspot,
  CommitIntelligence,
  DependencyGraphData,
  HotspotReason,
  RawTreeItem,
  ScannedSourceFile,
} from '../types/analysis';
import { detectLanguageFromPath } from './languageDetector';
import { isParsableSourceFile } from './repoScanner';

export function analyzeCodeHotspots(
  allTreeItems: RawTreeItem[],
  sourceFiles: Record<string, ScannedSourceFile>,
  graph: DependencyGraphData,
  commits: CommitIntelligence,
  largeFileLineThreshold: number
): CodeHotspot[] {
  const nodeByPath = new Map(graph.nodes.map((n) => [n.path, n]));
  const churnByPath = new Map<string, number>();
  for (const mod of commits.mostModifiedFiles) {
    churnByPath.set(mod.path, mod.modifications);
  }

  const candidatePaths = new Set<string>();
  for (const item of allTreeItems) {
    if (item.type === 'blob' && isParsableSourceFile(item.path)) {
      candidatePaths.add(item.path);
    }
  }
  for (const p of Object.keys(sourceFiles)) candidatePaths.add(p);
  for (const n of graph.nodes) candidatePaths.add(n.path);

  const sizeMap = new Map<string, number>();
  for (const item of allTreeItems) {
    if (item.type === 'blob') sizeMap.set(item.path, item.size ?? 0);
  }

  // Determine dynamic thresholds for large files so both small and huge repos get meaningful signals
  const allSizes = Array.from(candidatePaths)
    .map((p) => sourceFiles[p]?.size ?? sizeMap.get(p) ?? 0)
    .filter((s) => s > 0)
    .sort((a, b) => b - a);

  const p90Size = allSizes.length > 5 ? allSizes[Math.floor(allSizes.length * 0.1)] : 12_000;
  const largeByteThreshold = Math.max(10_000, Math.min(25_000, p90Size));

  const hotspots: CodeHotspot[] = [];

  for (const path of candidatePaths) {
    const scanned = sourceFiles[path];
    const node = nodeByPath.get(path);
    const size = scanned?.size ?? sizeMap.get(path) ?? 0;
    const lineCount = scanned?.lineCount ?? 0;
    const depth = path.split('/').length - 1;
    const inDegree = node?.inDegree ?? 0;
    const outDegree = node?.outDegree ?? 0;
    const commitTouchCount = churnByPath.get(path) ?? 0;
    const reasons: HotspotReason[] = [];
    let score = 0;

    if (lineCount >= largeFileLineThreshold || size >= largeByteThreshold) {
      const detail =
        lineCount > 0
          ? `${lineCount.toLocaleString()} lines (${formatBytes(size)})`
          : `${formatBytes(size)}`;
      reasons.push({
        type: 'large-file',
        label: 'Large source file',
        detail,
      });
      score += lineCount >= largeFileLineThreshold * 1.8 || size >= 35_000 ? 32 : 20;
    }

    if (inDegree >= 4) {
      reasons.push({
        type: 'high-fan-in',
        label: 'High incoming imports',
        detail: `Imported by ${inDegree} internal module${inDegree === 1 ? '' : 's'} (blast radius hub)`,
      });
      score += Math.min(30, inDegree * 5);
    }

    if (outDegree >= 6) {
      reasons.push({
        type: 'high-fan-out',
        label: 'High outgoing dependencies',
        detail: `Imports ${outDegree} internal modules (tight coupling risk)`,
      });
      score += Math.min(28, outDegree * 4);
    }

    if (depth >= 5) {
      reasons.push({
        type: 'deep-nesting',
        label: 'Deeply nested path',
        detail: `Located at directory depth ${depth}`,
      });
      score += Math.min(18, (depth - 4) * 6);
    }

    if (commitTouchCount >= 2) {
      reasons.push({
        type: 'frequent-commits',
        label: 'Frequently modified',
        detail: `Modified in ${commitTouchCount} sampled recent commits`,
      });
      score += Math.min(28, commitTouchCount * 7);
    }

    if (reasons.length > 0) {
      hotspots.push({
        path,
        language: scanned?.language ?? detectLanguageFromPath(path),
        size,
        lineCount,
        depth,
        inDegree,
        outDegree,
        commitTouchCount,
        score: Math.min(100, Math.round(score)),
        reasons,
      });
    }
  }

  hotspots.sort(
    (a, b) =>
      b.score - a.score ||
      b.inDegree + b.outDegree - (a.inDegree + a.outDegree) ||
      b.size - a.size
  );

  return hotspots.slice(0, 60);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}
