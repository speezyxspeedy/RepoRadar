import React, { useMemo, useState } from 'react';
import { ExternalLink, GitCommitHorizontal, Search } from 'lucide-react';
import { AnalysisResult } from '../../types/analysis';
import { D3CommitTimeline } from '../charts/D3Charts';
import { formatRelativeDate, formatShortDate } from '../../utils/format';

interface CommitsViewProps {
  analysis: AnalysisResult;
  onOpenInExplorer: (path: string) => void;
}

export function CommitsView({ analysis, onOpenInExplorer }: CommitsViewProps) {
  const { commits, metadata } = analysis;
  const [search, setSearch] = useState('');

  const filteredCommits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return commits.commits;
    return commits.commits.filter(
      (c) =>
        c.message.toLowerCase().includes(q) ||
        c.authorName.toLowerCase().includes(q) ||
        (c.authorLogin || '').toLowerCase().includes(q) ||
        c.shortSha.toLowerCase().includes(q)
    );
  }, [commits.commits, search]);

  if (!commits.available) {
    return (
      <div className="bg-[#111117] border border-white/[0.08] rounded p-10 text-center space-y-2.5">
        <GitCommitHorizontal className="w-7 h-7 text-zinc-500 mx-auto" />
        <h2 className="text-base font-semibold text-zinc-100">
          Commit History Unavailable
        </h2>
        <p className="text-xs text-zinc-400 max-w-lg mx-auto leading-relaxed">
          {commits.unavailableReason ||
            'No commit history could be retrieved for this branch. GitHub public API rate limits or an empty branch can prevent commit retrieval.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Commit Frequency Chart */}
      <section className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Changes Over Time ({metadata.analyzedBranch})
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Commit frequency grouped by calendar day across the {commits.totalFetched} most recent commits
            </p>
          </div>
          <div className="text-xs font-mono text-zinc-400 tabular-nums">
            {commits.contributors.length} contributor{commits.contributors.length === 1 ? '' : 's'}
          </div>
        </div>
        <D3CommitTimeline points={commits.frequencyByDate} height={190} />
      </section>

      {/* Contributors & Most Modified Files */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Contributor Activity
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Share of commits within the fetched commit window
            </p>
          </div>

          <div className="space-y-3">
            {commits.contributors.slice(0, 10).map((c) => (
              <div key={`${c.name}-${c.login}`} className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <div className="truncate">
                    <span className="text-zinc-200 font-medium">{c.name}</span>
                    {c.login && (
                      <span className="text-zinc-500 font-mono ml-1.5">@{c.login}</span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
                    {c.commits} ({c.percentage}%) · last {formatShortDate(c.lastCommitDate)}
                  </div>
                </div>
                <div className="h-1 bg-white/[0.06] rounded-[2px] overflow-hidden">
                  <div
                    className="h-full bg-violet-500"
                    style={{ width: `${Math.max(2, c.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Most Frequently Modified Files
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              {commits.sampledCommitDetailsCount > 0
                ? `Aggregated from ${commits.sampledCommitDetailsCount} sampled recent commit diffs`
                : 'File-level commit diff sampling was disabled or skipped to conserve API rate limit'}
            </p>
          </div>

          {commits.mostModifiedFiles.length > 0 ? (
            <div className="divide-y divide-white/[0.06] max-h-[300px] overflow-y-auto">
              {commits.mostModifiedFiles.map((mf) => (
                <div
                  key={mf.path}
                  className="py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onOpenInExplorer(mf.path)}
                    className="font-mono text-zinc-200 hover:text-cyan-300 truncate text-left cursor-pointer"
                    title={mf.path}
                  >
                    {mf.path}
                  </button>
                  <div className="font-mono text-[11px] tabular-nums shrink-0 flex items-center gap-2">
                    <span className="text-zinc-300">{mf.modifications}×</span>
                    <span className="text-emerald-400">+{mf.additions}</span>
                    <span className="text-rose-400">-{mf.deletions}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-zinc-500 border border-dashed border-white/[0.08] rounded">
              No per-file churn details available for this scan.
            </div>
          )}
        </div>
      </section>

      {/* Recent Commit Timeline */}
      <section className="bg-[#111117] border border-white/[0.08] rounded overflow-hidden">
        <div className="p-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-zinc-100">
            Recent Change Timeline ({filteredCommits.length})
          </h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter message, author, SHA..."
              aria-label="Filter recent commits"
              className="w-full h-8 pl-8 pr-3 bg-[#09090d] border border-white/[0.09] focus:border-violet-400 focus:outline-none rounded text-xs font-mono text-zinc-200 placeholder:text-zinc-500"
            />
          </div>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {filteredCommits.map((c) => (
            <div
              key={c.sha}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-white/[0.02]"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs text-zinc-100 truncate">{c.message}</div>
                <div className="text-[11px] text-zinc-500 font-mono">
                  {c.authorName}
                  {c.authorLogin ? ` (@${c.authorLogin})` : ''} · {formatRelativeDate(c.date)}
                </div>
              </div>
              <a
                href={c.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-xs text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 shrink-0"
              >
                <span>{c.shortSha}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
