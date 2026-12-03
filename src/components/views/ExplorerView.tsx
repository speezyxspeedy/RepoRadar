import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  GitFork,
  Search,
} from 'lucide-react';
import {
  AnalysisResult,
  FileTreeNode,
  NavigationTab,
} from '../../types/analysis';
import { formatBytes } from '../../utils/format';

interface ExplorerViewProps {
  analysis: AnalysisResult;
  selectedFilePath: string | null;
  onSelectFilePath: (path: string) => void;
  onInspectInGraph: (path: string) => void;
  onNavigate: (tab: NavigationTab) => void;
}

function collectDefaultExpanded(nodes: FileTreeNode[], maxDepth = 1): Set<string> {
  const expanded = new Set<string>();
  const walk = (list: FileTreeNode[]) => {
    for (const n of list) {
      if (n.type === 'directory' && n.depth <= maxDepth) {
        expanded.add(n.path);
        if (n.children) walk(n.children);
      }
    }
  };
  walk(nodes);
  return expanded;
}

function filterTree(nodes: FileTreeNode[], query: string): FileTreeNode[] {
  if (!query) return nodes;
  const q = query.toLowerCase();
  const res: FileTreeNode[] = [];
  for (const node of nodes) {
    if (node.type === 'file') {
      if (node.path.toLowerCase().includes(q) || node.language.toLowerCase().includes(q)) {
        res.push(node);
      }
    } else if (node.children) {
      const filteredChildren = filterTree(node.children, query);
      if (filteredChildren.length > 0 || node.name.toLowerCase().includes(q)) {
        res.push({ ...node, children: filteredChildren });
      }
    }
  }
  return res;
}

export function ExplorerView({
  analysis,
  selectedFilePath,
  onSelectFilePath,
  onInspectInGraph,
}: ExplorerViewProps) {
  const [search, setSearch] = useState('');
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(() =>
    collectDefaultExpanded(analysis.fileTree, 1)
  );

  // Reset expanded dirs when repo changes
  useEffect(() => {
    setExpandedDirs(collectDefaultExpanded(analysis.fileTree, 1));
  }, [analysis.id, analysis.fileTree]);

  // Auto-expand ancestor directories when a file is selected externally
  useEffect(() => {
    if (!selectedFilePath) return;
    const parts = selectedFilePath.split('/');
    if (parts.length > 1) {
      setExpandedDirs((prev) => {
        const next = new Set(prev);
        for (let i = 1; i < parts.length; i++) {
          next.add(parts.slice(0, i).join('/'));
        }
        return next;
      });
    }
  }, [selectedFilePath]);

  const activeFilePath = useMemo(() => {
    if (selectedFilePath) return selectedFilePath;
    const scannedKeys = Object.keys(analysis.sourceFiles);
    if (scannedKeys.length > 0) return scannedKeys[0];
    const firstBlob = analysis.flatFiles.find((f) => f.type === 'blob');
    return firstBlob?.path ?? null;
  }, [selectedFilePath, analysis.sourceFiles, analysis.flatFiles]);

  const filteredTree = useMemo(
    () => filterTree(analysis.fileTree, search.trim()),
    [analysis.fileTree, search]
  );

  const toggleDir = (dirPath: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  };

  const expandAll = () => {
    const all = new Set<string>();
    const walk = (list: FileTreeNode[]) => {
      for (const n of list) {
        if (n.type === 'directory') {
          all.add(n.path);
          if (n.children) walk(n.children);
        }
      }
    };
    walk(analysis.fileTree);
    setExpandedDirs(all);
  };

  const collapseAll = () => setExpandedDirs(new Set());

  const activeSource = activeFilePath ? analysis.sourceFiles[activeFilePath] : undefined;
  const activeTreeItem = activeFilePath
    ? analysis.flatFiles.find((f) => f.path === activeFilePath)
    : undefined;
  const activeGraphNode = activeFilePath
    ? analysis.dependencies.nodes.find((n) => n.path === activeFilePath)
    : undefined;
  const incomingEdges = activeFilePath
    ? analysis.dependencies.edges.filter((e) => e.target === activeFilePath)
    : [];
  const outgoingEdges = activeFilePath
    ? analysis.dependencies.edges.filter((e) => e.source === activeFilePath)
    : [];
  const fileDebt = activeFilePath
    ? analysis.debt.findings.filter((f) => f.path === activeFilePath)
    : [];

  const renderNodes = (nodes: FileTreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      const isDir = node.type === 'directory';
      const isOpen = search.trim().length > 0 || expandedDirs.has(node.path);
      const isSelected = !isDir && node.path === activeFilePath;

      return (
        <div key={node.path}>
          <button
            type="button"
            onClick={() => (isDir ? toggleDir(node.path) : onSelectFilePath(node.path))}
            style={{ paddingLeft: `${depth * 14 + 10}px` }}
            className={`w-full flex items-center justify-between gap-2 pr-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
              isSelected
                ? 'bg-violet-500/15 text-violet-100'
                : 'text-zinc-300 hover:bg-white/[0.03] hover:text-zinc-100'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {isDir ? (
                <>
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  )}
                  {isOpen ? (
                    <FolderOpen className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  ) : (
                    <Folder className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  )}
                </>
              ) : (
                <>
                  <span className="w-3.5 shrink-0" />
                  <FileCode2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      node.scanned ? 'text-cyan-400' : 'text-zinc-500'
                    }`}
                  />
                </>
              )}
              <span className="font-mono truncate">{node.name}</span>
            </div>

            {!isDir && (
              <span className="font-mono text-[10px] text-zinc-500 tabular-nums shrink-0">
                {formatBytes(node.size)}
              </span>
            )}
          </button>
          {isDir && isOpen && node.children && renderNodes(node.children, depth + 1)}
        </div>
      );
    });
  };

  return (
    <div className="space-y-6">
      {/* Repository X-Ray Strip */}
      <section className="bg-[#111117] border border-white/[0.08] rounded p-5 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="space-y-1.5">
          <div className="text-xs text-zinc-400">Structure Summary</div>
          <div className="text-sm font-mono text-zinc-100 tabular-nums">
            {analysis.xray.totalFiles.toLocaleString()} files · {analysis.xray.totalDirectories.toLocaleString()} directories
          </div>
          <div className="text-xs text-zinc-500 font-mono tabular-nums">
            Max nesting depth: {analysis.xray.maxDepth} · README: {analysis.xray.hasReadme ? analysis.xray.readmePath : 'Absent'}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs text-zinc-400">Package Managers & Frameworks</div>
          <div className="text-xs text-zinc-200 leading-relaxed">
            {analysis.xray.packageManagers.length > 0
              ? analysis.xray.packageManagers.join(', ')
              : 'No standard package manager detected'}
          </div>
          <div className="text-xs text-zinc-400 truncate">
            {analysis.xray.frameworks.length > 0
              ? analysis.xray.frameworks.map((f) => f.name).join(' · ')
              : 'No framework manifests detected'}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs text-zinc-400">
            Configuration Files ({analysis.xray.configFiles.length})
          </div>
          <div className="text-xs font-mono text-zinc-300 leading-relaxed line-clamp-2">
            {analysis.xray.configFiles.length > 0
              ? analysis.xray.configFiles.slice(0, 6).join(', ') +
                (analysis.xray.configFiles.length > 6
                  ? ` +${analysis.xray.configFiles.length - 6} more`
                  : '')
              : 'None detected'}
          </div>
        </div>
      </section>

      {/* Split Explorer: File Tree + File Inspector */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tree Panel */}
        <div className="lg:col-span-4 bg-[#111117] border border-white/[0.08] rounded overflow-hidden flex flex-col max-h-[680px]">
          <div className="p-3 border-b border-white/[0.08] space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter files by path or language..."
                aria-label="Filter repository file tree"
                className="w-full h-8 pl-8 pr-3 bg-[#09090d] border border-white/[0.09] focus:border-violet-400 focus:outline-none rounded text-xs font-mono text-zinc-200 placeholder:text-zinc-500"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-zinc-500">
              <span>Cyan icons indicate deep-scanned files</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={expandAll}
                  className="hover:text-zinc-200 cursor-pointer"
                >
                  Expand
                </button>
                <span aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={collapseAll}
                  className="hover:text-zinc-200 cursor-pointer"
                >
                  Collapse
                </button>
              </div>
            </div>
          </div>

          <div className="overflow-y-auto flex-1 py-1.5">
            {filteredTree.length > 0 ? (
              renderNodes(filteredTree)
            ) : (
              <div className="p-6 text-center text-xs text-zinc-500">
                No files match &ldquo;{search}&rdquo;.
              </div>
            )}
          </div>
        </div>

        {/* File Inspector */}
        <div className="lg:col-span-8 bg-[#111117] border border-white/[0.08] rounded overflow-hidden flex flex-col min-h-[540px] max-h-[680px]">
          {activeFilePath ? (
            <>
              <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-sm text-zinc-100 truncate">
                    {activeFilePath}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400 mt-1 tabular-nums">
                    <span>{activeSource?.language || activeGraphNode?.language || 'File'}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {formatBytes(activeSource?.size ?? activeTreeItem?.size ?? 0)}
                    </span>
                    {activeSource && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{activeSource.lineCount.toLocaleString()} lines</span>
                      </>
                    )}
                    {activeGraphNode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-cyan-300">
                          {incomingEdges.length} incoming / {outgoingEdges.length} outgoing
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {activeGraphNode && (
                  <button
                    type="button"
                    onClick={() => onInspectInGraph(activeFilePath)}
                    className="px-3 py-1.5 text-xs font-medium bg-[#16161f] border border-white/[0.12] hover:border-violet-400/60 text-zinc-200 hover:text-violet-200 rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <GitFork className="w-3.5 h-3.5" />
                    <span>Inspect in Graph</span>
                  </button>
                )}
              </div>

              {/* Dependencies & Debt Quick Strip */}
              {(incomingEdges.length > 0 ||
                outgoingEdges.length > 0 ||
                fileDebt.length > 0) && (
                <div className="px-5 py-3 border-b border-white/[0.08] bg-[#0d0d13] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="text-zinc-400 font-medium">
                      Internal Imports ({outgoingEdges.length}) · Imported By ({incomingEdges.length})
                    </div>
                    <div className="font-mono text-[11px] text-zinc-300 space-y-0.5 max-h-20 overflow-y-auto">
                      {outgoingEdges.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => onSelectFilePath(e.target)}
                          className="block hover:text-violet-300 truncate text-left cursor-pointer"
                        >
                          → {e.target} <span className="text-zinc-500">L{e.line}</span>
                        </button>
                      ))}
                      {incomingEdges.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => onSelectFilePath(e.source)}
                          className="block hover:text-cyan-300 truncate text-left cursor-pointer"
                        >
                          ← {e.source} <span className="text-zinc-500">L{e.line}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="text-zinc-400 font-medium">
                      Static-Analysis Signals ({fileDebt.length})
                    </div>
                    {fileDebt.length > 0 ? (
                      <div className="text-[11px] text-zinc-300 space-y-0.5 max-h-20 overflow-y-auto">
                        {fileDebt.map((d) => (
                          <div key={d.id} className="truncate">
                            <span className="font-mono text-amber-300">{d.severity}</span>
                            <span className="text-zinc-500 mx-1">·</span>
                            <span>{d.message}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-zinc-500">
                        No static-analysis flags in this file.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Source Code Content */}
              <div className="flex-1 overflow-auto bg-[#0b0b10] p-4">
                {activeSource && !activeSource.fetchFailed ? (
                  activeSource.content.length > 0 ? (
                    <pre className="text-xs font-mono leading-relaxed text-zinc-300">
                      {activeSource.content.split('\n').slice(0, 350).map((line, i) => (
                        <div key={i} className="flex hover:bg-white/[0.03]">
                          <span className="w-10 shrink-0 select-none text-right pr-4 text-zinc-600 tabular-nums">
                            {i + 1}
                          </span>
                          <span className="whitespace-pre">{line}</span>
                        </div>
                      ))}
                      {activeSource.lineCount > 350 && (
                        <div className="pt-3 text-zinc-500 italic">
                          Preview truncated at 350 lines (total: {activeSource.lineCount.toLocaleString()} lines).
                        </div>
                      )}
                    </pre>
                  ) : (
                    <div className="text-xs text-zinc-500 font-mono">
                      (Empty file — 0 bytes)
                    </div>
                  )
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-2">
                    <div className="text-sm text-zinc-300 font-medium">
                      Source preview not downloaded for this file
                    </div>
                    <p className="text-xs text-zinc-500 max-w-md leading-relaxed">
                      To keep browser analysis fast and respectful of bandwidth, RepoRadar fetches up to the configured scan cap of prioritized JS, TS, Python, and CSS files. Adjust the scan limit in Settings if you want broader coverage.
                    </p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-zinc-500 p-8">
              Select any file from the tree to inspect its metadata, imports, and source code.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
