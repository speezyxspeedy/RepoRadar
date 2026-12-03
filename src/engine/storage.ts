import {
  AnalysisResult,
  AnalysisSettings,
  StoredAnalysisSummary,
} from '../types/analysis';

const HISTORY_INDEX_KEY = 'reporadar_history_index_v1';
const SNAPSHOT_PREFIX = 'reporadar_snapshot_v1_';
const SETTINGS_KEY = 'reporadar_settings_v1';
const MAX_CACHED_SNAPSHOTS = 8;

export const DEFAULT_SETTINGS: AnalysisSettings = {
  maxFilesToScan: 65,
  maxCommitsToFetch: 60,
  fetchConcurrency: 6,
  largeFileLineThreshold: 400,
  cacheTtlMinutes: 30,
  enableCommitFileChurn: true,
};

export function loadSettings(): AnalysisSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AnalysisSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AnalysisSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHistoryIndex(): StoredAnalysisSummary[] {
  try {
    const raw = localStorage.getItem(HISTORY_INDEX_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as StoredAnalysisSummary[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveAnalysisSnapshot(result: AnalysisResult): void {
  if (result.mode === 'demo') return; // Never mix demo data into live browser history cache

  try {
    const index = loadHistoryIndex().filter((item) => item.id !== result.id);
    const summary: StoredAnalysisSummary = {
      id: result.id,
      fullName: result.metadata.fullName,
      branch: result.metadata.analyzedBranch,
      analyzedAt: result.analyzedAt,
      healthScore: result.health.overall,
      totalFiles: result.xray.totalFiles,
      primaryLanguage: result.xray.languages[0]?.language || 'Unknown',
      mode: 'live',
    };

    const nextIndex = [summary, ...index];
    while (nextIndex.length > MAX_CACHED_SNAPSHOTS) {
      const removed = nextIndex.pop();
      if (removed) {
        localStorage.removeItem(`${SNAPSHOT_PREFIX}${removed.id}`);
      }
    }

    // Strip very large raw source file bodies if storage is tight while keeping truncated preview
    const compactSourceFiles: AnalysisResult['sourceFiles'] = {};
    for (const [path, file] of Object.entries(result.sourceFiles)) {
      compactSourceFiles[path] = {
        ...file,
        content: file.content.length > 24_000 ? file.content.slice(0, 24_000) : file.content,
      };
    }

    const toStore: AnalysisResult = {
      ...result,
      sourceFiles: compactSourceFiles,
    };

    localStorage.setItem(`${SNAPSHOT_PREFIX}${result.id}`, JSON.stringify(toStore));
    localStorage.setItem(HISTORY_INDEX_KEY, JSON.stringify(nextIndex));
  } catch {
    // If quota exceeded, evict oldest snapshot and retry once
    try {
      const index = loadHistoryIndex();
      if (index.length > 0) {
        const oldest = index[index.length - 1];
        localStorage.removeItem(`${SNAPSHOT_PREFIX}${oldest.id}`);
        localStorage.setItem(HISTORY_INDEX_KEY, JSON.stringify(index.slice(0, -1)));
      }
    } catch {
      // Ignore
    }
  }
}

export function loadAnalysisSnapshot(
  id: string,
  ttlMinutes?: number
): AnalysisResult | null {
  try {
    const raw = localStorage.getItem(`${SNAPSHOT_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AnalysisResult;
    if (ttlMinutes && ttlMinutes > 0) {
      const ageMs = Date.now() - new Date(parsed.analyzedAt).getTime();
      if (ageMs > ttlMinutes * 60_000) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

export function deleteAnalysisSnapshot(id: string): void {
  try {
    localStorage.removeItem(`${SNAPSHOT_PREFIX}${id}`);
    const index = loadHistoryIndex().filter((item) => item.id !== id);
    localStorage.setItem(HISTORY_INDEX_KEY, JSON.stringify(index));
  } catch {
    // Ignore
  }
}

export function clearAllAnalysisCache(): void {
  try {
    const index = loadHistoryIndex();
    for (const item of index) {
      localStorage.removeItem(`${SNAPSHOT_PREFIX}${item.id}`);
    }
    localStorage.removeItem(HISTORY_INDEX_KEY);
  } catch {
    // Ignore
  }
}
