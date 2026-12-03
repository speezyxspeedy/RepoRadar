import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  FileText,
  Flame,
  FolderTree,
  GitBranch,
  GitCommitHorizontal,
  GitCompareArrows,
  GitFork,
  Layers,
  LayoutDashboard,
  Menu,
  Plus,
  Radar,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import {
  AnalysisProgress,
  AnalysisResult,
  AnalysisSettings,
  NavigationTab,
  RateLimitInfo,
  StoredAnalysisSummary,
} from './types/analysis';
import { analyzeGitHubRepository } from './engine/analyzer';
import { getLastRateLimit, GitHubApiError } from './engine/githubClient';
import {
  clearAllAnalysisCache,
  deleteAnalysisSnapshot,
  loadAnalysisSnapshot,
  loadHistoryIndex,
  loadSettings,
  saveSettings,
} from './engine/storage';
import { getDemoAnalysis } from './data/demoAnalysis';
import { LandingIntake } from './components/LandingIntake';
import { AnalysisProgressView } from './components/AnalysisProgressView';
import { OverviewView } from './components/views/OverviewView';
import { ExplorerView } from './components/views/ExplorerView';
import { DependencyGraphView } from './components/views/DependencyGraphView';
import { HotspotsView } from './components/views/HotspotsView';
import { TechnicalDebtView } from './components/views/TechnicalDebtView';
import { CommitsView } from './components/views/CommitsView';
import { ArchitectureView } from './components/views/ArchitectureView';
import { CompareView } from './components/views/CompareView';
import { ReportsView } from './components/views/ReportsView';
import { SettingsView } from './components/views/SettingsView';

const NAV_ITEMS: {
  id: NavigationTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'explorer', label: 'Codebase Explorer', icon: FolderTree },
  { id: 'dependencies', label: 'Dependency Graph', icon: GitFork },
  { id: 'hotspots', label: 'Code Hotspots', icon: Flame },
  { id: 'debt', label: 'Technical Debt', icon: Activity },
  { id: 'commits', label: 'Commit Intelligence', icon: GitCommitHorizontal },
  { id: 'architecture', label: 'Architecture Map', icon: Layers },
  { id: 'compare', label: 'Compare', icon: GitCompareArrows },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [settings, setSettings] = useState<AnalysisSettings>(() => loadSettings());
  const [history, setHistory] = useState<StoredAnalysisSummary[]>(() =>
    loadHistoryIndex()
  );
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [activeTab, setActiveTab] = useState<NavigationTab>('overview');
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [selectedGraphNodeId, setSelectedGraphNodeId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [scanningTarget, setScanningTarget] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rateLimit, setRateLimit] = useState<RateLimitInfo | null>(() =>
    getLastRateLimit()
  );

  const abortRef = useRef<AbortController | null>(null);

  const refreshHistory = useCallback(() => {
    setHistory(loadHistoryIndex());
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const runLiveAnalysis = useCallback(
    async (
      urlOrSlug: string,
      options?: { branchOverride?: string; bypassCache?: boolean }
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setErrorMessage(null);
      setScanningTarget(urlOrSlug);
      setProgress({
        stage: 'validating',
        label: 'Validating repository URL',
        detail: urlOrSlug,
        percent: 5,
      });

      try {
        const result = await analyzeGitHubRepository({
          urlOrSlug,
          branchOverride: options?.branchOverride,
          bypassCache: options?.bypassCache,
          settings,
          signal: controller.signal,
          onProgress: (p) => setProgress(p),
        });
        setAnalysis(result);
        setActiveTab('overview');
        setSelectedFilePath(null);
        setSelectedGraphNodeId(null);
        setRateLimit(getLastRateLimit());
        refreshHistory();
      } catch (err) {
        setRateLimit(getLastRateLimit());
        if (err instanceof GitHubApiError && err.code === 'ABORTED') {
          setErrorMessage('Analysis cancelled.');
        } else if (err instanceof Error) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage('Unexpected error while analyzing repository.');
        }
      } finally {
        setProgress(null);
        abortRef.current = null;
      }
    },
    [settings, refreshHistory]
  );

  const handleCancelScan = () => {
    abortRef.current?.abort();
    setProgress(null);
  };

  const handleLoadDemo = () => {
    setErrorMessage(null);
    const demo = getDemoAnalysis();
    setAnalysis(demo);
    setActiveTab('overview');
    setSelectedFilePath(null);
    setSelectedGraphNodeId(null);
  };

  const handleOpenHistory = (id: string) => {
    setErrorMessage(null);
    const cached = loadAnalysisSnapshot(id);
    if (cached) {
      setAnalysis(cached);
      setActiveTab('overview');
      setSelectedFilePath(null);
      setSelectedGraphNodeId(null);
    } else {
      const entry = history.find((h) => h.id === id);
      if (entry) {
        runLiveAnalysis(entry.fullName, { branchOverride: entry.branch });
      }
    }
  };

  const handleDeleteHistory = (id: string) => {
    deleteAnalysisSnapshot(id);
    refreshHistory();
  };

  const handleUpdateSettings = (next: AnalysisSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleClearCache = () => {
    clearAllAnalysisCache();
    refreshHistory();
  };

  const handleOpenFileInExplorer = (path: string) => {
    setSelectedFilePath(path);
    setActiveTab('explorer');
  };

  const handleInspectNodeInGraph = (path: string) => {
    setSelectedGraphNodeId(path);
    setActiveTab('dependencies');
  };

  // Active Progress State
  if (progress) {
    return (
      <AnalysisProgressView
        progress={progress}
        targetLabel={scanningTarget}
        onCancel={handleCancelScan}
      />
    );
  }

  // Initial Home / Intake State
  if (!analysis) {
    return (
      <LandingIntake
        onAnalyze={(url, bypassCache) => runLiveAnalysis(url, { bypassCache })}
        onLoadDemo={handleLoadDemo}
        onOpenHistory={handleOpenHistory}
        onDeleteHistory={handleDeleteHistory}
        history={history}
        errorMessage={errorMessage}
        onClearError={() => setErrorMessage(null)}
      />
    );
  }

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#09090d] text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-[248px] shrink-0 bg-[#0d0d13] border-r border-white/[0.08] sticky top-0 h-screen">
        <div className="h-14 px-5 border-b border-white/[0.08] flex items-center justify-between">
          <button
            type="button"
            onClick={() => setAnalysis(null)}
            className="flex items-center gap-2 text-zinc-100 hover:text-white cursor-pointer"
          >
            <Radar className="w-4 h-4 text-violet-400" />
            <span
              className="font-semibold tracking-tight text-sm"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              RepoRadar
            </span>
          </button>
          <span className="font-mono text-[10px] text-zinc-500">
            {analysis.mode === 'demo' ? 'DEMO' : 'LIVE'}
          </span>
        </div>

        {/* Active Repo Context */}
        <div className="px-4 py-3.5 border-b border-white/[0.07] space-y-2">
          <div className="font-mono text-xs text-zinc-200 truncate" title={analysis.metadata.fullName}>
            {analysis.metadata.fullName}
          </div>
          {analysis.mode === 'live' && analysis.metadata.branches.length > 1 ? (
            <div className="flex items-center gap-1.5">
              <GitBranch className="w-3 h-3 text-zinc-500 shrink-0" />
              <select
                value={analysis.metadata.analyzedBranch}
                onChange={(e) =>
                  runLiveAnalysis(analysis.metadata.fullName, {
                    branchOverride: e.target.value,
                  })
                }
                aria-label="Switch analyzed branch"
                className="flex-1 bg-[#111117] border border-white/[0.09] rounded px-2 py-1 text-[11px] font-mono text-zinc-300 focus:border-violet-400 focus:outline-none truncate"
              >
                {analysis.metadata.branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-500">
              <GitBranch className="w-3 h-3" />
              <span className="truncate">{analysis.metadata.analyzedBranch}</span>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-violet-600/20 text-violet-100'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.03]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-violet-400' : 'text-zinc-500'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Sidebar Actions */}
        <div className="p-3 border-t border-white/[0.08] space-y-1.5">
          {analysis.mode === 'live' && (
            <button
              type="button"
              onClick={() =>
                runLiveAnalysis(analysis.metadata.fullName, {
                  branchOverride: analysis.metadata.analyzedBranch,
                  bypassCache: true,
                })
              }
              className="w-full px-3 py-2 text-xs text-zinc-300 hover:text-cyan-200 hover:bg-white/[0.03] rounded inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Re-scan Live Repo</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAnalysis(null)}
            className="w-full px-3 py-2 text-xs text-zinc-300 hover:text-white bg-[#16161f] border border-white/[0.09] hover:border-violet-400/50 rounded inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Analyze Another Repo</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] bg-[#0d0d13] border-r border-white/[0.1] flex flex-col h-full">
            <div className="h-14 px-4 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radar className="w-4 h-4 text-violet-400" />
                <span className="font-semibold text-sm">RepoRadar</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded ${
                      isActive
                        ? 'bg-violet-600/20 text-violet-100'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAnalysis(null);
                }}
                className="w-full px-3 py-2 text-xs text-zinc-200 bg-[#16161f] border border-white/[0.1] rounded"
              >
                Analyze Another Repo
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Breadcrumb Bar */}
        <header className="h-14 px-4 sm:px-6 border-b border-white/[0.08] bg-[#09090d]/95 backdrop-blur-sm sticky top-0 z-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-zinc-400 hover:text-white cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs font-mono truncate">
              <span className="text-zinc-500 hidden sm:inline truncate">
                {analysis.metadata.fullName}
              </span>
              <span className="text-zinc-600 hidden sm:inline" aria-hidden="true">/</span>
              <span className="text-zinc-100 font-sans font-medium text-sm truncate">
                {activeNavMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className="px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:text-cyan-200 bg-[#111117] border border-white/[0.1] hover:border-cyan-400/50 rounded transition-colors whitespace-nowrap cursor-pointer"
            >
              Export Report
            </button>
            <button
              type="button"
              onClick={() => setAnalysis(null)}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-500 rounded transition-colors whitespace-nowrap cursor-pointer"
            >
              New Scan
            </button>
          </div>
        </header>

        {/* Explicit Demo Mode Banner */}
        {analysis.mode === 'demo' && (
          <div className="bg-violet-950/40 border-b border-violet-500/30 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-violet-200">
              <AlertTriangle className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span>
                <strong>Demo Mode Active</strong> — Displaying isolated sample repository{' '}
                <span className="font-mono text-cyan-300">acme-infra/pulse-gateway</span>{' '}
                processed by RepoRadar&apos;s live static-analysis engine. Never mixed with GitHub API scans.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAnalysis(null)}
              className="text-xs font-medium text-cyan-300 hover:text-cyan-200 underline underline-offset-4 whitespace-nowrap cursor-pointer"
            >
              Switch to Live GitHub Scan
            </button>
          </div>
        )}

        {/* Inline Error Notice if re-scan / branch switch fails */}
        {errorMessage && (
          <div className="mx-4 sm:mx-6 mt-4 p-3.5 bg-rose-950/35 border border-rose-500/30 rounded flex items-center justify-between gap-3 text-xs text-rose-200">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-rose-300 hover:text-white cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Active View Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              analysis={analysis}
              onNavigate={setActiveTab}
              onSelectFile={(p) => setSelectedFilePath(p)}
            />
          )}
          {activeTab === 'explorer' && (
            <ExplorerView
              analysis={analysis}
              selectedFilePath={selectedFilePath}
              onSelectFilePath={setSelectedFilePath}
              onInspectInGraph={handleInspectNodeInGraph}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'dependencies' && (
            <DependencyGraphView
              analysis={analysis}
              initialSelectedNodeId={selectedGraphNodeId}
              onOpenInExplorer={handleOpenFileInExplorer}
            />
          )}
          {activeTab === 'hotspots' && (
            <HotspotsView
              analysis={analysis}
              onOpenInExplorer={handleOpenFileInExplorer}
              onOpenInGraph={handleInspectNodeInGraph}
            />
          )}
          {activeTab === 'debt' && (
            <TechnicalDebtView
              analysis={analysis}
              onOpenInExplorer={handleOpenFileInExplorer}
            />
          )}
          {activeTab === 'commits' && (
            <CommitsView
              analysis={analysis}
              onOpenInExplorer={handleOpenFileInExplorer}
            />
          )}
          {activeTab === 'architecture' && (
            <ArchitectureView
              analysis={analysis}
              onOpenInExplorer={handleOpenFileInExplorer}
            />
          )}
          {activeTab === 'compare' && (
            <CompareView
              analysis={analysis}
              history={history}
              settings={settings}
              onRefreshHistory={refreshHistory}
            />
          )}
          {activeTab === 'reports' && <ReportsView analysis={analysis} />}
          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onClearCache={handleClearCache}
              cachedCount={history.length}
              rateLimit={rateLimit}
            />
          )}
        </main>
      </div>
    </div>
  );
}
