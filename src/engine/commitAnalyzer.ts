import {
  CommitFrequencyPoint,
  CommitIntelligence,
  CommitRecord,
  ContributorStat,
  ModifiedFileStat,
} from '../types/analysis';

export function buildCommitIntelligence(
  commits: CommitRecord[],
  modifiedFilesRaw: { filename: string; additions: number; deletions: number }[],
  sampledCommitDetailsCount: number,
  unavailableReason?: string
): CommitIntelligence {
  if (unavailableReason && commits.length === 0) {
    return {
      available: false,
      unavailableReason,
      totalFetched: 0,
      commits: [],
      contributors: [],
      frequencyByDate: [],
      mostModifiedFiles: [],
      sampledCommitDetailsCount: 0,
    };
  }

  if (commits.length === 0) {
    return {
      available: false,
      unavailableReason: 'No commit records were returned for this branch.',
      totalFetched: 0,
      commits: [],
      contributors: [],
      frequencyByDate: [],
      mostModifiedFiles: [],
      sampledCommitDetailsCount: 0,
    };
  }

  // Contributor aggregation
  const contributorMap = new Map<
    string,
    { name: string; login: string | null; commits: number; lastCommitDate: string }
  >();

  // Date frequency aggregation (YYYY-MM-DD)
  const dateMap = new Map<string, number>();

  for (const commit of commits) {
    const key = (commit.authorLogin || commit.authorName).toLowerCase();
    const existing = contributorMap.get(key);
    if (existing) {
      existing.commits += 1;
      if (commit.date > existing.lastCommitDate) {
        existing.lastCommitDate = commit.date;
      }
    } else {
      contributorMap.set(key, {
        name: commit.authorName,
        login: commit.authorLogin,
        commits: 1,
        lastCommitDate: commit.date,
      });
    }

    if (commit.date) {
      const dayKey = commit.date.slice(0, 10);
      dateMap.set(dayKey, (dateMap.get(dayKey) || 0) + 1);
    }
  }

  const contributors: ContributorStat[] = Array.from(contributorMap.values())
    .sort((a, b) => b.commits - a.commits || a.name.localeCompare(b.name))
    .map((c) => ({
      ...c,
      percentage: Number(((c.commits / commits.length) * 100).toFixed(1)),
    }));

  const frequencyByDate: CommitFrequencyPoint[] = Array.from(dateMap.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Modified files aggregation
  const modMap = new Map<string, ModifiedFileStat>();
  for (const item of modifiedFilesRaw) {
    const prev = modMap.get(item.filename);
    if (prev) {
      prev.modifications += 1;
      prev.additions += item.additions;
      prev.deletions += item.deletions;
    } else {
      modMap.set(item.filename, {
        path: item.filename,
        modifications: 1,
        additions: item.additions,
        deletions: item.deletions,
      });
    }
  }

  const mostModifiedFiles = Array.from(modMap.values())
    .sort((a, b) => b.modifications - a.modifications || b.additions + b.deletions - (a.additions + a.deletions))
    .slice(0, 20);

  return {
    available: true,
    totalFetched: commits.length,
    commits,
    contributors,
    frequencyByDate,
    mostModifiedFiles,
    sampledCommitDetailsCount,
  };
}
