import {
  AnalysisProgress,
  AnalysisResult,
  AnalysisSettings,
  CommitRecord,
  RawTreeItem,
  RepoMetadata,
  ScannedSourceFile,
} from '../types/analysis';
import { inferArchitectureLayers } from './architectureMapper';
import { buildCommitIntelligence } from './commitAnalyzer';
import { scanTechnicalDebt } from './debtScanner';
import { buildDependencyGraph } from './dependencyGraph';
import {
  fetchCommitModifiedFiles,
  fetchCommitsPaginated,
  fetchRawFileContent,
  fetchRepoLanguages,
  fetchRepoMetadata,
  fetchRepoTree,
  GitHubApiError,
} from './githubClient';
import { calculateHealthScore } from './healthScorer';
import { analyzeCodeHotspots } from './hotspotAnalyzer';
import { detectLanguageFromPath, getExtension } from './languageDetector';
import {
  buildFileTree,
  buildRepositoryXRay,
  selectFilesToScan,
} from './repoScanner';
import { loadAnalysisSnapshot, saveAnalysisSnapshot } from './storage';
import { validateGitHubUrl } from './urlValidator';

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      if (signal?.aborted) {
        throw new GitHubApiError('Repository analysis was cancelled.', 0, 'ABORTED');
      }
      const current = nextIndex++;
      results[current] = await worker(items[current], current);
    }
  });

  await Promise.all(runners);
  return results;
}

export interface AnalyzeOptions {
  urlOrSlug: string;
  branchOverride?: string;
  settings: AnalysisSettings;
  bypassCache?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: AnalysisProgress) => void;
}

/**
 * Full end-to-end live GitHub repository analysis pipeline.
 * Never falls back to mock or demo data on failure.
 */
export async function analyzeGitHubRepository(
  options: AnalyzeOptions
): Promise<AnalysisResult> {
  const { urlOrSlug, branchOverride, settings, bypassCache, signal, onProgress } = options;
  const emit = (progress: AnalysisProgress) => onProgress?.(progress);

  emit({
    stage: 'validating',
    label: 'Validating repository URL',
    detail: urlOrSlug,
    percent: 5,
  });

  const validation = validateGitHubUrl(urlOrSlug);
  if (!validation.valid || !validation.parsed) {
    throw new Error(validation.error || 'Invalid GitHub repository URL.');
  }

  const { owner, repo, branch: urlBranch } = validation.parsed;
  const targetBranchHint = branchOverride || urlBranch;

  // Check browser cache if branch is known upfront
  if (!bypassCache && targetBranchHint) {
    const cacheId = `${owner.toLowerCase()}/${repo.toLowerCase()}@${targetBranchHint}`;
    const cached = loadAnalysisSnapshot(cacheId, settings.cacheTtlMinutes);
    if (cached) {
      emit({
        stage: 'complete',
        label: 'Loaded cached snapshot',
        detail: `${cached.metadata.fullName} (${cached.metadata.analyzedBranch})`,
        percent: 100,
      });
      return cached;
    }
  }

  // 1. Metadata & Languages
  emit({
    stage: 'metadata',
    label: 'Fetching repository metadata',
    detail: `${owner}/${repo}`,
    percent: 14,
  });

  const metadata = await fetchRepoMetadata(owner, repo, targetBranchHint, signal);
  const resolvedBranch = metadata.analyzedBranch;
  const cacheId = `${metadata.owner.toLowerCase()}/${metadata.name.toLowerCase()}@${resolvedBranch}`;

  if (!bypassCache) {
    const cached = loadAnalysisSnapshot(cacheId, settings.cacheTtlMinutes);
    if (cached) {
      emit({
        stage: 'complete',
        label: 'Loaded cached snapshot',
        detail: `${cached.metadata.fullName} (${resolvedBranch})`,
        percent: 100,
      });
      return cached;
    }
  }

  const warnings: string[] = [];

  let githubLanguages: Record<string, number> = {};
  try {
    githubLanguages = await fetchRepoLanguages(metadata.owner, metadata.name, signal);
  } catch (err) {
    if (err instanceof GitHubApiError && err.code === 'ABORTED') throw err;
    warnings.push('Could not retrieve GitHub language byte breakdown; using file-extension estimates.');
  }

  // 2. Recursive Git File Tree
  emit({
    stage: 'tree',
    label: 'Scanning repository file tree',
    detail: `Branch: ${resolvedBranch}`,
    percent: 28,
  });

  const { items: rawTree, truncated: treeTruncated } = await fetchRepoTree(
    metadata.owner,
    metadata.name,
    resolvedBranch,
    signal
  );

  if (rawTree.length === 0) {
    throw new GitHubApiError(
      'Repository tree is empty. No files exist on this branch.',
      409,
      'EMPTY_REPO'
    );
  }

  if (treeTruncated) {
    warnings.push(
      'GitHub marked this repository tree as truncated because it exceeds GitHub API recursive tree limits. Counts reflect the returned subset.'
    );
  }

  // 3. Select & fetch prioritized manifests and source files via raw.githubusercontent.com
  const { manifestFiles, sourceFiles: filesToScan } = selectFilesToScan(
    rawTree,
    settings.maxFilesToScan
  );

  const uniquePathsToFetch = new Map<string, RawTreeItem>();
  for (const m of manifestFiles) uniquePathsToFetch.set(m.path, m);
  for (const s of filesToScan) uniquePathsToFetch.set(s.path, s);
  const fetchList = Array.from(uniquePathsToFetch.values());

  emit({
    stage: 'fetching-files',
    label: 'Fetching manifests and source files',
    detail: `0 / ${fetchList.length} files`,
    percent: 38,
  });

  const manifestContents: Record<string, string> = {};
  const scannedSourceFiles: Record<string, ScannedSourceFile> = {};
  const manifestSet = new Set(manifestFiles.map((m) => m.path));
  const sourceSet = new Set(filesToScan.map((s) => s.path));

  let completedFetches = 0;
  let failedFetches = 0;

  await runWithConcurrency(
    fetchList,
    settings.fetchConcurrency,
    async (item) => {
      try {
        const content = await fetchRawFileContent(
          metadata.owner,
          metadata.name,
          resolvedBranch,
          item.path,
          signal
        );
        if (manifestSet.has(item.path)) {
          manifestContents[item.path] = content;
        }
        if (sourceSet.has(item.path)) {
          scannedSourceFiles[item.path] = {
            path: item.path,
            sha: item.sha,
            size: item.size ?? content.length,
            language: detectLanguageFromPath(item.path),
            extension: getExtension(item.path),
            depth: item.path.split('/').length - 1,
            content,
            lineCount: content.length === 0 ? 0 : content.split('\n').length,
          };
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw new GitHubApiError('Repository analysis was cancelled.', 0, 'ABORTED');
        }
        failedFetches += 1;
        if (sourceSet.has(item.path)) {
          scannedSourceFiles[item.path] = {
            path: item.path,
            sha: item.sha,
            size: item.size ?? 0,
            language: detectLanguageFromPath(item.path),
            extension: getExtension(item.path),
            depth: item.path.split('/').length - 1,
            content: '',
            lineCount: 0,
            fetchFailed: true,
          };
        }
      } finally {
        completedFetches += 1;
        if (completedFetches % 4 === 0 || completedFetches === fetchList.length) {
          const frac = fetchList.length > 0 ? completedFetches / fetchList.length : 1;
          emit({
            stage: 'fetching-files',
            label: 'Fetching manifests and source files',
            detail: `${completedFetches} / ${fetchList.length} files`,
            percent: Math.round(38 + frac * 28),
          });
        }
      }
    },
    signal
  );

  if (failedFetches > 0) {
    warnings.push(
      `${failedFetches} file${failedFetches === 1 ? '' : 's'} could not be fetched from raw.githubusercontent.com and were skipped safely.`
    );
  }

  // 4. Commit history
  emit({
    stage: 'commits',
    label: 'Collecting commit intelligence',
    detail: `Up to ${settings.maxCommitsToFetch} recent commits`,
    percent: 72,
  });

  let commitRecords: CommitRecord[] = [];
  let modifiedFilesRaw: { filename: string; additions: number; deletions: number }[] = [];
  let sampledCommitDetailsCount = 0;
  let commitUnavailableReason: string | undefined;

  try {
    commitRecords = await fetchCommitsPaginated(
      metadata.owner,
      metadata.name,
      resolvedBranch,
      settings.maxCommitsToFetch,
      signal
    );

    if (settings.enableCommitFileChurn && commitRecords.length > 0) {
      const shasToSample = commitRecords.slice(0, 6).map((c) => c.sha);
      const churn = await fetchCommitModifiedFiles(
        metadata.owner,
        metadata.name,
        shasToSample,
        signal
      );
      modifiedFilesRaw = churn.files;
      sampledCommitDetailsCount = churn.sampledCount;
    }
  } catch (err) {
    if (err instanceof GitHubApiError && err.code === 'ABORTED') throw err;
    commitUnavailableReason =
      err instanceof Error
        ? err.message
        : 'Commit history could not be loaded from GitHub API.';
    warnings.push(`Commit history unavailable: ${commitUnavailableReason}`);
  }

  // 5. Run deterministic analysis pipeline
  emit({
    stage: 'parsing',
    label: 'Parsing imports and mapping dependencies',
    detail: `${Object.keys(scannedSourceFiles).length} source files`,
    percent: 84,
  });

  const result = assembleAnalysisResult({
    id: cacheId,
    mode: 'live',
    metadata,
    rawTree,
    treeTruncated,
    githubLanguages,
    manifestContents,
    scannedSourceFiles,
    commitRecords,
    modifiedFilesRaw,
    sampledCommitDetailsCount,
    commitUnavailableReason,
    warnings,
    largeFileLineThreshold: settings.largeFileLineThreshold,
  });

  emit({
    stage: 'scoring',
    label: 'Computing architecture map and health score',
    detail: `Overall score: ${result.health.overall}/100`,
    percent: 95,
  });

  saveAnalysisSnapshot(result);

  emit({
    stage: 'complete',
    label: 'Analysis complete',
    detail: `${metadata.fullName} (${resolvedBranch})`,
    percent: 100,
  });

  return result;
}

export interface AssembleParams {
  id: string;
  mode: 'live' | 'demo';
  metadata: RepoMetadata;
  rawTree: RawTreeItem[];
  treeTruncated: boolean;
  githubLanguages: Record<string, number>;
  manifestContents: Record<string, string>;
  scannedSourceFiles: Record<string, ScannedSourceFile>;
  commitRecords: CommitRecord[];
  modifiedFilesRaw: { filename: string; additions: number; deletions: number }[];
  sampledCommitDetailsCount: number;
  commitUnavailableReason?: string;
  warnings: string[];
  largeFileLineThreshold: number;
}

/**
 * Pure deterministic assembly pipeline shared by both Live GitHub scans and Demo Mode.
 */
export function assembleAnalysisResult(params: AssembleParams): AnalysisResult {
  const xray = buildRepositoryXRay(
    params.rawTree,
    params.treeTruncated,
    params.githubLanguages,
    params.manifestContents,
    params.scannedSourceFiles,
    params.mode === 'demo'
  );

  const fileTree = buildFileTree(params.rawTree, params.scannedSourceFiles);
  const { graph: dependencies } = buildDependencyGraph(
    params.rawTree,
    params.scannedSourceFiles
  );
  const commits = buildCommitIntelligence(
    params.commitRecords,
    params.modifiedFilesRaw,
    params.sampledCommitDetailsCount,
    params.commitUnavailableReason
  );
  const hotspots = analyzeCodeHotspots(
    params.rawTree,
    params.scannedSourceFiles,
    dependencies,
    commits,
    params.largeFileLineThreshold
  );
  const debt = scanTechnicalDebt(
    params.rawTree,
    xray,
    params.scannedSourceFiles,
    params.largeFileLineThreshold
  );
  const architecture = inferArchitectureLayers(params.rawTree, xray, dependencies);
  const health = calculateHealthScore(
    params.rawTree,
    xray,
    dependencies,
    debt,
    architecture
  );

  return {
    id: params.id,
    mode: params.mode,
    analyzedAt: new Date().toISOString(),
    warnings: params.warnings,
    metadata: params.metadata,
    xray,
    fileTree,
    flatFiles: params.rawTree,
    sourceFiles: params.scannedSourceFiles,
    dependencies,
    hotspots,
    debt,
    commits,
    architecture,
    health,
  };
}
