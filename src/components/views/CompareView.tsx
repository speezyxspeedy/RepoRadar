import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  GitCompareArrows,
  Loader2,
} from 'lucide-react';
import {
  AnalysisResult,
  AnalysisSettings,
  ComparisonReport,
  StoredAnalysisSummary,
} from '../../types/analysis';
import { analyzeGitHubRepository } from '../../engine/analyzer';
import { compareSnapshots } from '../../engine/comparator';
import { loadAnalysisSnapshot } from '../../engine/storage';
import { getDemoComparisonBranchAnalysis } from '../../data/demoAnalysis';

interface CompareViewProps {
  analysis: AnalysisResult;
  history: StoredAnalysisSummary[];
  settings: AnalysisSettings;
  onRefreshHistory: () => void;
}

export function CompareView({
  analysis,
  history,
  settings,
  onRefreshHistory,
}: CompareViewProps) {
  const otherBranches = useMemo(
    () =>
      analysis.metadata.branches.filter(
        (b) => b !== analysis.metadata.analyzedBranch
      ),
    [analysis.metadata.branches, analysis.metadata.analyzedBranch]
  );

  const otherCached = useMemo(
    () => history.filter((h) => h.id !== analysis.id),
    [history, analysis.id]
  );

  const [selectedBranch, setSelectedBranch] = useState<string>(
    otherBranches[0] || ''
  );
  const [selectedCachedId, setSelectedCachedId] = useState<string>(
    otherCached[0]?.id || ''
  );
  const [customRepoUrl, setCustomRepoUrl] = useState('');
  const [compareTarget, setCompareTarget] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const report: ComparisonReport | null = useMemo(() => {
    if (!compareTarget) return null;
    return compareSnapshots(analysis, compareTarget);
  }, [analysis, compareTarget]);

  const handleCompareBranch = async () => {
    if (!selectedBranch) return;
    setError(null);

    if (analysis.mode === 'demo') {
      setCompareTarget(getDemoComparisonBranchAnalysis());
      return;
    }

    setLoading(true);
    try {
      const target = await analyzeGitHubRepository({
        urlOrSlug: analysis.metadata.fullName,
        branchOverride: selectedBranch,
        settings,
      });
      setCompareTarget(target);
      onRefreshHistory();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch comparison branch from GitHub.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCompareCached = () => {
    if (!selectedCachedId) return;
    setError(null);
    const snap = loadAnalysisSnapshot(selectedCachedId);
    if (!snap) {
      setError('Cached snapshot is no longer available in browser storage.');
      return;
    }
    setCompareTarget(snap);
  };

  const handleCompareCustomRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customRepoUrl.trim()) return;
    setError(null);
    setLoading(true);
    try {
      const target = await analyzeGitHubRepository({
        urlOrSlug: customRepoUrl.trim(),
        settings,
      });
      setCompareTarget(target);
      onRefreshHistory();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to analyze target repository for comparison.'
      );
    } finally {
      setLoading(false);
    }
  };

  const formatSigned = (n: number) => (n > 0 ? `+${n}` : String(n));

  return (
    <div className="space-y-6">
      {/* Baseline & Comparison Selector */}
      <section className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/[0.07]">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Snapshot & Branch Comparison
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Baseline:{' '}
              <span className="font-mono text-cyan-300">
                {analysis.metadata.fullName} ({analysis.metadata.analyzedBranch})
              </span>
            </p>
          </div>
          {compareTarget && (
            <button
              type="button"
              onClick={() => setCompareTarget(null)}
              className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              Clear comparison
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Option 1: Another branch of this repo */}
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-zinc-200">
              Compare Against Another Branch
            </div>
            {otherBranches.length > 0 ? (
              <div className="flex gap-2">
                <select
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  aria-label="Select branch to compare"
                  className="flex-1 h-9 px-2.5 bg-[#09090d] border border-white/[0.1] rounded text-xs font-mono text-zinc-200"
                >
                  {otherBranches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleCompareBranch}
                  className="h-9 px-3.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-medium rounded whitespace-nowrap cursor-pointer"
                >
                  Compare
                </button>
              </div>
            ) : (
              <p className="text-xs text-zinc-500 leading-relaxed">
                Unavailable: Only one branch ({analysis.metadata.analyzedBranch}) was returned for this repository.
              </p>
            )}
          </div>

          {/* Option 2: Cached snapshot */}
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-zinc-200">
              Compare Against Cached Snapshot
            </div>
            {otherCached.length > 0 ? (
              <div className="flex gap-2">
                <select
                  value={selectedCachedId}
                  onChange={(e) => setSelectedCachedId(e.target.value)}
                  aria-label="Select cached snapshot to compare"
                  className="flex-1 h-9 px-2.5 bg-[#09090d] border border-white/[0.1] rounded text-xs font-mono text-zinc-200"
                >
                  {otherCached.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.branch})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleCompareCached}
                  className="h-9 px-3.5 bg-[#16161f] border border-white/[0.12] hover:border-cyan-400/50 text-zinc-200 text-xs font-medium rounded whitespace-nowrap cursor-pointer"
                >
                  Load
                </button>
              </div>
            ) : (
              <p className="text-xs text-zinc-500 leading-relaxed">
                Unavailable: Analyze another repository or branch first to enable cached snapshot diffs.
              </p>
            )}
          </div>

          {/* Option 3: Fetch another public repo live */}
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-zinc-200">
              Compare Against Another Public Repo
            </div>
            {analysis.mode === 'demo' ? (
              <p className="text-xs text-zinc-500 leading-relaxed">
                Demo Mode stays strictly isolated from live GitHub API calls. Use the branch selector to compare <span className="font-mono text-zinc-300">main</span> vs <span className="font-mono text-zinc-300">release/v2.3</span>.
              </p>
            ) : (
              <form onSubmit={handleCompareCustomRepo} className="flex gap-2">
                <input
                  type="text"
                  value={customRepoUrl}
                  onChange={(e) => setCustomRepoUrl(e.target.value)}
                  placeholder="owner/repo or URL"
                  aria-label="Target repository URL for comparison"
                  className="flex-1 h-9 px-2.5 bg-[#09090d] border border-white/[0.1] rounded text-xs font-mono text-zinc-200 placeholder:text-zinc-500"
                />
                <button
                  type="submit"
                  disabled={loading || !customRepoUrl.trim()}
                  className="h-9 px-3.5 bg-[#16161f] border border-white/[0.12] hover:border-violet-400/60 disabled:opacity-50 text-zinc-200 text-xs font-medium rounded whitespace-nowrap cursor-pointer"
                >
                  Fetch
                </button>
              </form>
            )}
          </div>
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-xs text-cyan-300 font-mono">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Analyzing target snapshot from GitHub API...</span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 p-3 bg-rose-950/30 border border-rose-500/30 rounded text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Comparison Results */}
      {report ? (
        <div className="space-y-6">
          <div className="bg-[#111117] border border-white/[0.08] rounded p-4 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
            <span className="text-zinc-300">Base: {report.leftLabel}</span>
            <GitCompareArrows className="w-4 h-4 text-violet-400" />
            <span className="text-cyan-300">Target: {report.rightLabel}</span>
          </div>

          {/* Delta KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-white/[0.08] border border-white/[0.08] rounded overflow-hidden">
            <div className="bg-[#111117] p-5 space-y-1">
              <div className="text-xs text-zinc-400">File Diff Summary</div>
              <div className="text-sm font-mono tabular-nums space-x-2">
                <span className="text-emerald-400">+{report.addedFiles.length} added</span>
                <span className="text-rose-400">-{report.removedFiles.length} removed</span>
              </div>
              <div className="text-xs font-mono text-zinc-400 tabular-nums">
                {report.modifiedFiles.length} modified · {report.unchangedCount} unchanged
              </div>
            </div>

            <div className="bg-[#111117] p-5 space-y-1">
              <div className="text-xs text-zinc-400">Dependency Edge Delta</div>
              <div className="text-xl font-mono font-semibold text-zinc-100 tabular-nums">
                {formatSigned(report.dependencyDelta.edgeCountDiff)} edges
              </div>
              <div className="text-xs font-mono text-zinc-500 tabular-nums">
                +{report.dependencyDelta.addedEdges.length} new / -{report.dependencyDelta.removedEdges.length} removed
              </div>
            </div>

            <div className="bg-[#111117] p-5 space-y-1">
              <div className="text-xs text-zinc-400">Technical Debt Delta</div>
              <div className="text-xl font-mono font-semibold text-zinc-100 tabular-nums">
                {formatSigned(report.debtDelta.totalDiff)} findings
              </div>
              <div className="text-xs font-mono text-zinc-500 tabular-nums">
                High: {formatSigned(report.debtDelta.bySeverityDiff.High)} · Med: {formatSigned(report.debtDelta.bySeverityDiff.Medium)}
              </div>
            </div>

            <div className="bg-[#111117] p-5 space-y-1">
              <div className="text-xs text-zinc-400">Health Score Difference</div>
              <div
                className={`text-xl font-mono font-semibold tabular-nums ${
                  report.healthDelta.overallDiff > 0
                    ? 'text-emerald-400'
                    : report.healthDelta.overallDiff < 0
                      ? 'text-rose-400'
                      : 'text-zinc-200'
                }`}
              >
                {formatSigned(report.healthDelta.overallDiff)} pts
              </div>
              <div className="text-xs font-mono text-zinc-500 tabular-nums">
                Circular cycles: {formatSigned(report.dependencyDelta.circularDiff)}
              </div>
            </div>
          </section>

          {/* File Diffs */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {[
              {
                title: `Added Files (${report.addedFiles.length})`,
                items: report.addedFiles,
                color: 'text-emerald-300',
              },
              {
                title: `Removed Files (${report.removedFiles.length})`,
                items: report.removedFiles,
                color: 'text-rose-300',
              },
              {
                title: `Modified Files (${report.modifiedFiles.length})`,
                items: report.modifiedFiles,
                color: 'text-amber-300',
              },
            ].map((col) => (
              <div
                key={col.title}
                className="bg-[#111117] border border-white/[0.08] rounded p-5 space-y-3"
              >
                <h3 className={`text-xs font-semibold ${col.color}`}>{col.title}</h3>
                {col.items.length > 0 ? (
                  <div className="max-h-60 overflow-y-auto space-y-1 font-mono text-[11px] text-zinc-300">
                    {col.items.slice(0, 80).map((f) => (
                      <div key={f} className="truncate" title={f}>
                        {f}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">None</p>
                )}
              </div>
            ))}
          </section>

          {/* Health Category Diffs & Graph Edge Diffs */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-[#111117] border border-white/[0.08] rounded p-5 space-y-3">
              <h3 className="text-sm font-semibold text-zinc-100">
                Health Category Comparison
              </h3>
              <div className="divide-y divide-white/[0.06] text-xs">
                {report.healthDelta.categoryDiffs.map((c) => (
                  <div
                    key={c.name}
                    className="py-2 flex items-center justify-between font-mono tabular-nums"
                  >
                    <span className="font-sans text-zinc-300">{c.name}</span>
                    <div className="flex items-center gap-3">
                      <span className="text-zinc-500">
                        {c.left} → {c.right}
                      </span>
                      <span
                        className={
                          c.diff > 0
                            ? 'text-emerald-400'
                            : c.diff < 0
                              ? 'text-rose-400'
                              : 'text-zinc-500'
                        }
                      >
                        {formatSigned(c.diff)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#111117] border border-white/[0.08] rounded p-5 space-y-3">
              <h3 className="text-sm font-semibold text-zinc-100">
                Dependency Graph Edge Changes
              </h3>
              <div className="space-y-3 max-h-64 overflow-y-auto text-[11px] font-mono">
                {report.dependencyDelta.addedEdges.length === 0 &&
                report.dependencyDelta.removedEdges.length === 0 ? (
                  <p className="text-xs font-sans text-zinc-500">
                    No internal dependency edge differences detected between scanned files.
                  </p>
                ) : (
                  <>
                    {report.dependencyDelta.addedEdges.slice(0, 20).map((e, i) => (
                      <div key={`add-${i}`} className="text-emerald-300 truncate">
                        + {e.source} → {e.target}
                      </div>
                    ))}
                    {report.dependencyDelta.removedEdges.slice(0, 20).map((e, i) => (
                      <div key={`rem-${i}`} className="text-rose-300 truncate">
                        - {e.source} → {e.target}
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="bg-[#111117] border border-dashed border-white/[0.08] rounded p-10 text-center space-y-2">
          <GitCompareArrows className="w-6 h-6 text-zinc-500 mx-auto" />
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            Select a comparison branch, cached snapshot, or target public repository above to compute real file, dependency graph, technical debt, and health score diffs.
          </p>
        </div>
      )}
    </div>
  );
}
