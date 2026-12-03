import React, { useState } from 'react';
import {
  ArrowRight,
  Clock,
  FolderGit2,
  Radar,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { StoredAnalysisSummary } from '../types/analysis';
import { validateGitHubUrl } from '../engine/urlValidator';
import { formatRelativeDate } from '../utils/format';

interface LandingIntakeProps {
  onAnalyze: (url: string, bypassCache?: boolean) => void;
  onLoadDemo: () => void;
  onOpenHistory: (id: string) => void;
  onDeleteHistory: (id: string) => void;
  history: StoredAnalysisSummary[];
  errorMessage: string | null;
  onClearError: () => void;
}

const SAMPLE_PUBLIC_REPOS = [
  { slug: 'pmndrs/zustand', note: 'TypeScript state library' },
  { slug: 'colinhacks/zod', note: 'TypeScript schema validator' },
  { slug: 'expressjs/express', note: 'Node.js web framework' },
  { slug: 'pallets/flask', note: 'Python web framework' },
];

export function LandingIntake({
  onAnalyze,
  onLoadDemo,
  onOpenHistory,
  onDeleteHistory,
  history,
  errorMessage,
  onClearError,
}: LandingIntakeProps) {
  const [inputUrl, setInputUrl] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    const res = validateGitHubUrl(inputUrl);
    if (!res.valid) {
      setValidationError(res.error || 'Enter a valid GitHub repository URL.');
      return;
    }
    setValidationError(null);
    onAnalyze(inputUrl.trim());
  };

  const handleSampleClick = (slug: string) => {
    onClearError();
    setValidationError(null);
    setInputUrl(`https://github.com/${slug}`);
    onAnalyze(`https://github.com/${slug}`);
  };

  const activeError = validationError || errorMessage;

  return (
    <div className="min-h-screen bg-[#09090d] text-zinc-100 flex flex-col">
      {/* Subtle radial atmosphere */}
      <div
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          background:
            'radial-gradient(60% 45% at 50% 0%, rgba(139, 92, 246, 0.14) 0%, rgba(6, 182, 212, 0.05) 45%, rgba(9, 9, 13, 0) 100%)',
        }}
      />

      {/* Clean 3-zone Top Bar */}
      <header className="relative z-10 border-b border-white/[0.08] bg-[#09090d]/90 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <Radar className="w-5 h-5 text-violet-400" />
            <span className="font-semibold tracking-tight text-base text-zinc-100" style={{ fontFamily: 'var(--font-display)' }}>
              RepoRadar
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm text-zinc-400">
            <a href="#intake" className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0">
              Analyze
            </a>
            <a href="#capabilities" className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            {history.length > 0 && (
              <a href="#recent" className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0">
                Recent Scans
              </a>
            )}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onLoadDemo}
              className="px-4 py-2 text-xs font-medium text-zinc-100 bg-[#16161f] border border-white/[0.12] hover:border-cyan-400/50 hover:text-cyan-200 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Launch Demo Mode
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-6 py-16 md:py-24 space-y-20">
        {/* Dominant Focal Anchor: Intake Console */}
        <section id="intake" className="max-w-3xl space-y-7">
          <div className="space-y-4">
            <p className="text-xs font-mono text-cyan-400 tracking-wide">
              GitHub Repository Intelligence · Static Analysis Engine
            </p>
            <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-zinc-50 leading-[1.12]">
              Understand any codebase. Map every dependency. Detect structural risks.
            </h1>
            <p className="text-base text-zinc-400 max-w-2xl leading-relaxed">
              Inspect public GitHub repositories directly in your browser. RepoRadar scans the repository tree, parses real JS, TypeScript, Python, and CSS imports, flags structural hotspots and technical debt heuristics, and exports verifiable JSON and Markdown reports.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3" noValidate>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1 relative">
                <FolderGit2 className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={inputUrl}
                  onChange={(e) => {
                    setInputUrl(e.target.value);
                    if (validationError) setValidationError(null);
                    if (errorMessage) onClearError();
                  }}
                  placeholder="https://github.com/owner/repository or owner/repo"
                  aria-label="GitHub repository URL"
                  className="w-full h-12 pl-10 pr-4 bg-[#111117] border border-white/[0.12] focus:border-violet-400 focus:outline-none rounded text-sm font-mono text-zinc-100 placeholder:text-zinc-500 transition-colors"
                />
              </div>
              <button
                type="submit"
                className="h-12 px-6 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Analyze Repository</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {activeError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 bg-rose-950/35 border border-rose-500/30 rounded text-xs text-rose-200 leading-relaxed"
              >
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{activeError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs text-zinc-400">
              <span className="text-zinc-500">Quick public targets:</span>
              {SAMPLE_PUBLIC_REPOS.map((repo) => (
                <button
                  key={repo.slug}
                  type="button"
                  onClick={() => handleSampleClick(repo.slug)}
                  className="font-mono text-zinc-300 hover:text-cyan-300 underline decoration-white/15 hover:decoration-cyan-400/60 underline-offset-4 transition-colors cursor-pointer"
                  title={repo.note}
                >
                  {repo.slug}
                </button>
              ))}
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onLoadDemo}
                className="text-violet-300 hover:text-violet-200 underline decoration-violet-400/30 underline-offset-4 transition-colors cursor-pointer"
              >
                Inspect isolated demo codebase
              </button>
            </div>
          </form>
        </section>

        {/* Recent Analysis History (Browser Storage) */}
        {history.length > 0 && (
          <section id="recent" className="space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h2 className="text-base font-semibold text-zinc-100">
                Recent Cached Analyses
              </h2>
              <span className="text-xs font-mono text-zinc-500 tabular-nums">
                {history.length} saved in browser storage
              </span>
            </div>

            <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#111117] rounded">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-white/[0.025] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenHistory(item.id)}
                    className="flex-1 min-w-0 text-left flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 cursor-pointer"
                  >
                    <span className="font-mono text-sm text-zinc-100 truncate">
                      {item.fullName}
                    </span>
                    <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
                      <span>{item.branch}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.primaryLanguage}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.totalFiles.toLocaleString()} files</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-cyan-300">Health {item.healthScore}/100</span>
                    </div>
                  </button>

                  <div className="flex items-center gap-4 shrink-0">
                    <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-zinc-500 font-mono tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      {formatRelativeDate(item.analyzedAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteHistory(item.id)}
                      aria-label={`Remove ${item.fullName} from cache`}
                      className="p-1.5 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Transparent Engineering Capabilities Matrix */}
        <section id="capabilities" className="space-y-6">
          <div className="border-b border-white/[0.08] pb-3">
            <h2 className="text-base font-semibold text-zinc-100">
              Deterministic Analysis Modules
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-white/[0.08] border border-white/[0.08]">
            {[
              {
                title: 'Repository X-Ray & Tree Explorer',
                desc: 'Full recursive tree indexing, GitHub byte-level language metrics, package manager detection, and manifest-backed framework indicators.',
              },
              {
                title: 'Interactive Dependency Graph',
                desc: 'Parses real JavaScript, TypeScript, Python, and CSS imports into an interactive React Flow graph with cycle detection and incoming/outgoing tracing.',
              },
              {
                title: 'Code Hotspots & Technical Debt',
                desc: 'Flags oversized files, high fan-in/fan-out coupling, deep nesting, TODO/FIXME markers, debug statements, and cross-file duplicate blocks.',
              },
              {
                title: 'Commit Intelligence',
                desc: 'Retrieves commit cadence, contributor breakdown, and sampled file churn directly from GitHub REST API with graceful rate-limit handling.',
              },
              {
                title: 'Evidence-Based Architecture Map',
                desc: 'Classifies Frontend, Backend, API, Database, Auth, Utilities, Tests, and Configuration layers strictly with file and import evidence.',
              },
              {
                title: 'Branch Comparison & Exports',
                desc: 'Diffs two repository branches or snapshots across files, graph edges, debt findings, and health scores. Exports full JSON and Markdown reports.',
              },
            ].map((cap) => (
              <div key={cap.title} className="bg-[#0d0d13] p-6 space-y-2">
                <h3 className="text-sm font-semibold text-zinc-100">{cap.title}</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">{cap.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/[0.08] py-5 px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-zinc-500">
          <span>RepoRadar · Static repository intelligence via public GitHub REST API</span>
          <span>Live analysis results are strictly separated from Demo Mode.</span>
        </div>
      </footer>
    </div>
  );
}
