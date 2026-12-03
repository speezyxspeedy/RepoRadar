import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ExternalLink,
  GitBranch,
} from 'lucide-react';
import { AnalysisResult, NavigationTab } from '../../types/analysis';
import {
  D3CommitTimeline,
  D3HealthGauge,
  D3LanguageDistribution,
} from '../charts/D3Charts';
import { formatBytes, formatShortDate } from '../../utils/format';

interface OverviewViewProps {
  analysis: AnalysisResult;
  onNavigate: (tab: NavigationTab) => void;
  onSelectFile?: (path: string) => void;
}

export function OverviewView({
  analysis,
  onNavigate,
  onSelectFile,
}: OverviewViewProps) {
  const { metadata, xray, dependencies, debt, commits, hotspots, architecture, health } =
    analysis;

  const detectedLayers = architecture.filter((l) => l.detected);

  return (
    <div className="space-y-8">
      {/* Repository Identity Header */}
      <section className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="space-y-2.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
              <span>{metadata.owner}</span>
              <span aria-hidden="true">/</span>
              <span className="text-cyan-300">{metadata.analyzedBranch}</span>
              {metadata.license && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{metadata.license}</span>
                </>
              )}
              {metadata.isArchived && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-400">Archived</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-semibold text-zinc-50 tracking-tight">
                {metadata.fullName}
              </h1>
              <a
                href={metadata.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-cyan-300 transition-colors"
              >
                <span>GitHub</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <p className="text-sm text-zinc-400 max-w-3xl leading-relaxed">
              {metadata.description || 'No repository description provided on GitHub.'}
            </p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-zinc-400 font-mono tabular-nums">
              <span>{metadata.stars.toLocaleString()} stars</span>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span>{metadata.forks.toLocaleString()} forks</span>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span>{metadata.openIssues.toLocaleString()} open issues</span>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span>Updated {formatShortDate(metadata.pushedAt)}</span>
              {xray.packageManagers.length > 0 && (
                <>
                  <span className="text-zinc-600" aria-hidden="true">·</span>
                  <span className="text-zinc-300">{xray.packageManagers.join(', ')}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-5 pt-4 lg:pt-0 border-t lg:border-t-0 lg:border-l border-white/[0.07] lg:pl-6 shrink-0">
            <D3HealthGauge score={health.overall} grade={health.grade} />
            <div className="space-y-1 max-w-[200px]">
              <div className="text-xs font-medium text-zinc-200">
                Structural Health Score
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Transparent heuristic across 6 codebase categories.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs text-violet-300 hover:text-violet-200 inline-flex items-center gap-1 pt-1 cursor-pointer"
              >
                <span>Inspect formulas</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Warnings if tree truncated or partial fetch */}
        {analysis.warnings.length > 0 && (
          <div className="pt-3 border-t border-white/[0.07] space-y-1.5">
            {analysis.warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-2 text-xs text-amber-300/90">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4-Column Structural KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-white/[0.08] border border-white/[0.08] rounded overflow-hidden">
        <div className="bg-[#111117] p-5 space-y-1">
          <div className="text-xs text-zinc-400">Files & Directories</div>
          <div className="text-2xl font-mono font-semibold text-zinc-100 tabular-nums">
            {xray.totalFiles.toLocaleString()}
          </div>
          <div className="text-xs font-mono text-zinc-500 tabular-nums">
            {xray.totalDirectories.toLocaleString()} dirs · {xray.scannedSourceFiles} deep-scanned
          </div>
        </div>

        <div className="bg-[#111117] p-5 space-y-1">
          <div className="text-xs text-zinc-400">Internal Dependency Edges</div>
          <div className="text-2xl font-mono font-semibold text-zinc-100 tabular-nums">
            {dependencies.edges.length.toLocaleString()}
          </div>
          <div className="text-xs font-mono text-zinc-500 tabular-nums">
            {dependencies.nodes.length} nodes · {dependencies.circularDependencies.length} cycle{dependencies.circularDependencies.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="bg-[#111117] p-5 space-y-1">
          <div className="text-xs text-zinc-400">Technical Debt Signals</div>
          <div className="text-2xl font-mono font-semibold text-zinc-100 tabular-nums">
            {debt.totalFindings.toLocaleString()}
          </div>
          <div className="text-xs font-mono text-zinc-500 tabular-nums">
            {debt.bySeverity.Critical + debt.bySeverity.High} critical/high · {debt.bySeverity.Medium} medium
          </div>
        </div>

        <div className="bg-[#111117] p-5 space-y-1">
          <div className="text-xs text-zinc-400">Commit Activity</div>
          <div className="text-2xl font-mono font-semibold text-zinc-100 tabular-nums">
            {commits.available ? commits.totalFetched.toLocaleString() : '—'}
          </div>
          <div className="text-xs font-mono text-zinc-500 tabular-nums">
            {commits.available
              ? `${commits.contributors.length} contributor${commits.contributors.length === 1 ? '' : 's'}`
              : 'Unavailable'}
          </div>
        </div>
      </section>

      {/* Row 2: Language Distribution + Health Category Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Language Distribution</h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                {xray.languagesSource === 'github-api'
                  ? 'Measured from GitHub repository byte counts'
                  : xray.languagesSource === 'demo'
                    ? 'Demo dataset byte breakdown'
                    : 'Estimated from repository file extensions'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('explorer')}
              className="text-xs text-zinc-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Explorer</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <D3LanguageDistribution languages={xray.languages} />

          {xray.frameworks.length > 0 && (
            <div className="pt-4 border-t border-white/[0.07] space-y-1.5">
              <div className="text-xs text-zinc-400">Detected Frameworks & Tooling</div>
              <div className="text-xs text-zinc-200 leading-relaxed">
                {xray.frameworks.map((f, idx) => (
                  <span key={f.name}>
                    {idx > 0 && <span className="text-zinc-600 mx-1.5">·</span>}
                    <span title={f.evidence}>{f.name}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Health Score Breakdown</h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Weighted heuristic indicators (not an objective quality verdict)
              </p>
            </div>
            <span className="text-xs font-mono text-cyan-300 tabular-nums">
              {health.overall}/100
            </span>
          </div>

          <div className="space-y-3.5">
            {health.categories.map((cat) => (
              <div key={cat.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-200">
                    {cat.name}{' '}
                    <span className="text-zinc-500 font-mono">
                      ({Math.round(cat.weight * 100)}%)
                    </span>
                  </span>
                  <span className="font-mono text-zinc-200 tabular-nums">
                    {cat.score} / 100
                  </span>
                </div>
                <div className="h-1.5 bg-white/[0.06] rounded-[2px] overflow-hidden">
                  <div
                    className="h-full transition-all duration-200"
                    style={{
                      width: `${cat.score}%`,
                      backgroundColor:
                        cat.score >= 80
                          ? '#22d3ee'
                          : cat.score >= 60
                            ? '#8b5cf6'
                            : '#f59e0b',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-zinc-500 leading-relaxed pt-2 border-t border-white/[0.06]">
            {health.disclaimer}
          </p>
        </div>
      </section>

      {/* Row 3: Commit Activity + Architecture Overview */}
      <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 bg-[#111117] border border-white/[0.08] rounded p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Recent Commit Activity</h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                {commits.available
                  ? `${commits.totalFetched} commits analyzed on ${metadata.analyzedBranch}`
                  : commits.unavailableReason || 'Commit history unavailable'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('commits')}
              className="text-xs text-zinc-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Commit Intelligence</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <D3CommitTimeline points={commits.frequencyByDate} />
        </div>

        <div className="lg:col-span-2 bg-[#111117] border border-white/[0.08] rounded p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Architecture Overview</h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                {detectedLayers.length} of {architecture.length} layers evidenced
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('architecture')}
              className="text-xs text-zinc-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Architecture Map</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {architecture.map((layer) => (
              <div
                key={layer.id}
                className="flex items-center justify-between py-2 text-xs gap-3"
              >
                <span className={layer.detected ? 'text-zinc-200' : 'text-zinc-500'}>
                  {layer.name}
                </span>
                <span className="font-mono text-[11px] tabular-nums shrink-0">
                  {layer.detected ? (
                    <span className="text-cyan-300">
                      {layer.matchedFiles.length > 0
                        ? `${layer.matchedFiles.length} files · ${layer.confidence}`
                        : `Evidenced · ${layer.confidence}`}
                    </span>
                  ) : (
                    <span className="text-zinc-600">Not detected</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Row 4: Top Code Hotspots + Technical Debt Summary */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Top Code Hotspots</h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Files flagged for size, coupling, nesting, or commit churn
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('hotspots')}
              className="text-xs text-zinc-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View all ({hotspots.length})</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {hotspots.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4">
              No files crossed size, coupling, or nesting hotspot thresholds.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {hotspots.slice(0, 6).map((h) => (
                <div
                  key={h.path}
                  className="py-2.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectFile?.(h.path);
                        onNavigate('explorer');
                      }}
                      className="font-mono text-xs text-zinc-200 hover:text-cyan-300 truncate block max-w-full text-left cursor-pointer"
                    >
                      {h.path}
                    </button>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {h.reasons.map((r) => r.label).join(' · ')}
                    </p>
                  </div>
                  <div className="text-right font-mono text-[11px] tabular-nums shrink-0">
                    <div className="text-violet-300">Score {h.score}</div>
                    <div className="text-zinc-500">{formatBytes(h.size)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Technical Debt Summary</h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Static-analysis findings across {debt.scannedFileCount} scanned files
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('debt')}
              className="text-xs text-zinc-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Inspect all</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-5 gap-2 py-2 border-y border-white/[0.06] text-center font-mono tabular-nums">
            {(
              [
                ['Critical', 'text-rose-400'],
                ['High', 'text-orange-400'],
                ['Medium', 'text-amber-300'],
                ['Low', 'text-cyan-300'],
                ['Informational', 'text-zinc-400'],
              ] as const
            ).map(([sev, cls]) => (
              <div key={sev}>
                <div className={`text-lg font-semibold ${cls}`}>
                  {debt.bySeverity[sev]}
                </div>
                <div className="text-[10px] text-zinc-500 truncate">{sev}</div>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            {debt.findings.slice(0, 5).map((f) => (
              <div key={f.id} className="text-xs space-y-0.5 py-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-200 truncate">{f.message}</span>
                  <span className="font-mono text-[11px] text-zinc-400 shrink-0">
                    {f.severity}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-zinc-500 truncate">
                  {f.category}
                  {f.path ? ` · ${f.path}${f.line ? `:${f.line}` : ''}` : ' · Repository'}
                </div>
              </div>
            ))}
            {debt.findings.length === 0 && (
              <p className="text-xs text-zinc-500 py-3">
                No static-analysis debt signals detected in scanned files.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Repository X-Ray Summary Footer Strip */}
      <section className="bg-[#111117] border border-white/[0.08] rounded p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-zinc-400">
          <span className="inline-flex items-center gap-1.5 text-zinc-200 font-medium">
            <GitBranch className="w-3.5 h-3.5 text-violet-400" />
            X-Ray Signals
          </span>
          <span>README: {xray.hasReadme ? xray.readmePath : 'Missing'}</span>
          <span aria-hidden="true">·</span>
          <span>Config files: {xray.configFiles.length}</span>
          <span aria-hidden="true">·</span>
          <span>Max nesting depth: {xray.maxDepth}</span>
          <span aria-hidden="true">·</span>
          <span>External packages imported: {dependencies.externalPackageCounts.length}</span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('dependencies')}
          className="text-xs text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
        >
          <span>Open Dependency Graph</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </section>
    </div>
  );
}
