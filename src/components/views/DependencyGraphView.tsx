import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  NodeProps,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
} from '@xyflow/react';
import { AlertCircle, Search, X } from 'lucide-react';
import {
  AnalysisResult,
  DependencyNode,
  DependencyNodeRole,
} from '../../types/analysis';
import { formatBytes } from '../../utils/format';

interface DependencyGraphViewProps {
  analysis: AnalysisResult;
  initialSelectedNodeId?: string | null;
  onOpenInExplorer: (path: string) => void;
}

interface CustomNodeData extends Record<string, unknown> {
  depNode: DependencyNode;
  isSelected: boolean;
  isIncoming: boolean;
  isOutgoing: boolean;
  dimmed: boolean;
}

const ROLE_STYLES: Record<
  DependencyNodeRole,
  { label: string; border: string; accent: string; bg: string }
> = {
  entry: {
    label: 'Entry Point',
    border: '#a78bfa',
    accent: '#c4b5fd',
    bg: '#191426',
  },
  frontend: {
    label: 'Frontend',
    border: '#22d3ee',
    accent: '#67e8f9',
    bg: '#101d24',
  },
  backend: {
    label: 'Backend',
    border: '#34d399',
    accent: '#6ee7b7',
    bg: '#10211c',
  },
  utility: {
    label: 'Utility',
    border: '#fbbf24',
    accent: '#fcd34d',
    bg: '#211c12',
  },
  config: {
    label: 'Config',
    border: '#94a3b8',
    accent: '#cbd5e1',
    bg: '#161821',
  },
  style: {
    label: 'Style',
    border: '#f472b6',
    accent: '#f9a8d4',
    bg: '#22141d',
  },
  test: {
    label: 'Test',
    border: '#818cf8',
    accent: '#a5b4fc',
    bg: '#151728',
  },
  other: {
    label: 'Module',
    border: '#52526b',
    accent: '#a1a1b5',
    bg: '#14141c',
  },
};

function ModuleNode({ data }: NodeProps<Node<CustomNodeData>>) {
  const { depNode, isSelected, isIncoming, isOutgoing, dimmed } = data;
  const style = ROLE_STYLES[depNode.role] || ROLE_STYLES.other;

  const borderColor = isSelected
    ? '#ffffff'
    : isIncoming
      ? '#22d3ee'
      : isOutgoing
        ? '#a78bfa'
        : style.border;

  return (
    <div
      style={{
        backgroundColor: style.bg,
        borderColor,
        opacity: dimmed ? 0.25 : 1,
      }}
      className="w-[232px] px-3 py-2 border rounded-[4px] transition-opacity duration-150"
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2 !h-2 !bg-zinc-400 !border-none"
      />
      <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
        <span style={{ color: style.accent }}>{style.label}</span>
        <span className="text-zinc-400 tabular-nums">
          {depNode.inDegree}↓ · {depNode.outDegree}↑
        </span>
      </div>
      <div
        className="font-mono text-xs text-zinc-100 font-medium truncate mt-0.5"
        title={depNode.path}
      >
        {depNode.label}
      </div>
      <div className="font-mono text-[10px] text-zinc-500 truncate">
        {depNode.path}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!w-2 !h-2 !bg-zinc-400 !border-none"
      />
    </div>
  );
}

const nodeTypes = { moduleNode: ModuleNode };

export function DependencyGraphView({
  analysis,
  initialSelectedNodeId,
  onOpenInExplorer,
}: DependencyGraphViewProps) {
  const { dependencies } = analysis;
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<DependencyNodeRole | 'all'>('all');
  const [layoutMode, setLayoutMode] = useState<'layered' | 'radial'>('layered');
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedNodeId || null
  );

  useEffect(() => {
    if (initialSelectedNodeId) {
      setSelectedId(initialSelectedNodeId);
    }
  }, [initialSelectedNodeId]);

  const visibleDepNodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dependencies.nodes.filter((n) => {
      if (roleFilter !== 'all' && n.role !== roleFilter) return false;
      if (q && !n.path.toLowerCase().includes(q) && !n.label.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [dependencies.nodes, roleFilter, search]);

  const visibleIds = useMemo(
    () => new Set(visibleDepNodes.map((n) => n.id)),
    [visibleDepNodes]
  );

  const visibleDepEdges = useMemo(
    () =>
      dependencies.edges.filter(
        (e) => visibleIds.has(e.source) && visibleIds.has(e.target)
      ),
    [dependencies.edges, visibleIds]
  );

  const incomingSet = useMemo(() => {
    const set = new Set<string>();
    if (!selectedId) return set;
    for (const e of visibleDepEdges) {
      if (e.target === selectedId) set.add(e.source);
    }
    return set;
  }, [selectedId, visibleDepEdges]);

  const outgoingSet = useMemo(() => {
    const set = new Set<string>();
    if (!selectedId) return set;
    for (const e of visibleDepEdges) {
      if (e.source === selectedId) set.add(e.target);
    }
    return set;
  }, [selectedId, visibleDepEdges]);

  const computedNodes: Node<CustomNodeData>[] = useMemo(() => {
    const total = visibleDepNodes.length;
    const radius = Math.max(260, total * 24);

    return visibleDepNodes.map((depNode, idx) => {
      let x = depNode.x;
      let y = depNode.y;
      if (layoutMode === 'radial') {
        const angle = (idx / Math.max(1, total)) * Math.PI * 2;
        x = Math.round(Math.cos(angle) * radius);
        y = Math.round(Math.sin(angle) * radius * 0.72);
      }

      const isSelected = depNode.id === selectedId;
      const isIncoming = incomingSet.has(depNode.id);
      const isOutgoing = outgoingSet.has(depNode.id);
      const dimmed = Boolean(
        selectedId && !isSelected && !isIncoming && !isOutgoing
      );

      return {
        id: depNode.id,
        type: 'moduleNode',
        position: { x, y },
        data: {
          depNode,
          isSelected,
          isIncoming,
          isOutgoing,
          dimmed,
        },
      };
    });
  }, [visibleDepNodes, layoutMode, selectedId, incomingSet, outgoingSet]);

  const computedEdges: Edge[] = useMemo(() => {
    return visibleDepEdges.map((edge) => {
      const isOutgoing = selectedId === edge.source;
      const isIncoming = selectedId === edge.target;
      const isHighlighted = isOutgoing || isIncoming;
      const stroke = isOutgoing
        ? '#a78bfa'
        : isIncoming
          ? '#22d3ee'
          : 'rgba(148, 163, 184, 0.34)';

      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        animated: isHighlighted,
        style: {
          stroke,
          strokeWidth: isHighlighted ? 2 : 1,
          opacity: selectedId && !isHighlighted ? 0.14 : 1,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: stroke,
          width: 14,
          height: 14,
        },
      };
    });
  }, [visibleDepEdges, selectedId]);

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState(computedNodes);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState(computedEdges);

  useEffect(() => {
    setRfNodes(computedNodes);
  }, [computedNodes, setRfNodes]);

  useEffect(() => {
    setRfEdges(computedEdges);
  }, [computedEdges, setRfEdges]);

  const handleNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    setSelectedId((prev) => (prev === node.id ? null : node.id));
  }, []);

  const selectedNode = useMemo(
    () => dependencies.nodes.find((n) => n.id === selectedId) || null,
    [dependencies.nodes, selectedId]
  );

  const selectedIncomingEdges = useMemo(
    () =>
      selectedId
        ? dependencies.edges.filter((e) => e.target === selectedId)
        : [],
    [dependencies.edges, selectedId]
  );

  const selectedOutgoingEdges = useMemo(
    () =>
      selectedId
        ? dependencies.edges.filter((e) => e.source === selectedId)
        : [],
    [dependencies.edges, selectedId]
  );

  const presentRoles = useMemo(() => {
    const counts = new Map<DependencyNodeRole, number>();
    for (const n of dependencies.nodes) {
      counts.set(n.role, (counts.get(n.role) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [dependencies.nodes]);

  if (dependencies.nodes.length === 0) {
    return (
      <div className="bg-[#111117] border border-white/[0.08] rounded p-10 text-center space-y-2">
        <h2 className="text-base font-semibold text-zinc-100">
          No Parsable Source Modules Found
        </h2>
        <p className="text-xs text-zinc-400 max-w-lg mx-auto leading-relaxed">
          RepoRadar currently parses JavaScript, TypeScript, Python, and CSS/SCSS imports. No matching source files were present among the scanned files for this repository.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <section className="bg-[#111117] border border-white/[0.08] rounded p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search module node..."
              aria-label="Search dependency graph nodes"
              className="w-full h-8 pl-8 pr-3 bg-[#09090d] border border-white/[0.1] focus:border-violet-400 focus:outline-none rounded text-xs font-mono text-zinc-200 placeholder:text-zinc-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#09090d] border border-white/[0.08] rounded">
            <button
              type="button"
              onClick={() => setRoleFilter('all')}
              className={`px-2.5 py-1 text-xs rounded-[3px] transition-colors whitespace-nowrap cursor-pointer ${
                roleFilter === 'all'
                  ? 'bg-[#1c1c28] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              All ({dependencies.nodes.length})
            </button>
            {presentRoles.map(([role, count]) => (
              <button
                key={role}
                type="button"
                onClick={() => setRoleFilter(role)}
                className={`px-2.5 py-1 text-xs rounded-[3px] transition-colors whitespace-nowrap cursor-pointer ${
                  roleFilter === role
                    ? 'bg-[#1c1c28] text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {ROLE_STYLES[role].label} ({count})
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-[#09090d] border border-white/[0.08] rounded">
            <button
              type="button"
              onClick={() => setLayoutMode('layered')}
              className={`px-2.5 py-1 text-xs rounded-[3px] transition-colors cursor-pointer ${
                layoutMode === 'layered'
                  ? 'bg-violet-600/25 text-violet-200'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Layered
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('radial')}
              className={`px-2.5 py-1 text-xs rounded-[3px] transition-colors cursor-pointer ${
                layoutMode === 'radial'
                  ? 'bg-violet-600/25 text-violet-200'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Radial
            </button>
          </div>

          <span className="text-xs font-mono text-zinc-400 tabular-nums hidden sm:inline">
            {visibleDepNodes.length} nodes · {visibleDepEdges.length} edges
          </span>
        </div>
      </section>

      {/* Circular dependency warning strip */}
      {dependencies.circularDependencies.length > 0 && (
        <div className="bg-amber-950/25 border border-amber-500/30 rounded px-4 py-3 flex items-start gap-2.5 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-medium">
              {dependencies.circularDependencies.length} circular internal import cycle
              {dependencies.circularDependencies.length === 1 ? '' : 's'} detected:
            </div>
            <div className="font-mono text-[11px] text-amber-200/80 space-y-0.5">
              {dependencies.circularDependencies.slice(0, 4).map((cycle, idx) => (
                <div key={idx}>{cycle.join(' → ')}</div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Graph Canvas + Side Inspector */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div
          className={`${
            selectedNode ? 'lg:col-span-8' : 'lg:col-span-12'
          } h-[580px] bg-[#0c0c12] border border-white/[0.08] rounded overflow-hidden relative`}
        >
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={handleNodeClick}
            onPaneClick={() => setSelectedId(null)}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.22 }}
            minZoom={0.2}
            maxZoom={2}
            proOptions={{ hideAttribution: true }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={22}
              size={1}
              color="rgba(255,255,255,0.09)"
            />
            <Controls showInteractive={false} />
            <MiniMap
              nodeColor={(n) => {
                const role = (n.data as CustomNodeData)?.depNode?.role || 'other';
                return ROLE_STYLES[role].border;
              }}
              maskColor="rgba(9, 9, 13, 0.72)"
            />
          </ReactFlow>

          {/* Subtle legend overlay */}
          <div className="absolute bottom-3 left-14 bg-[#111117]/90 border border-white/[0.08] rounded px-3 py-1.5 text-[11px] text-zinc-400 flex flex-wrap items-center gap-3 pointer-events-none">
            <span>Click any node to trace edges</span>
            <span aria-hidden="true">·</span>
            <span className="text-cyan-300">Cyan = Incoming</span>
            <span aria-hidden="true">·</span>
            <span className="text-violet-300">Violet = Outgoing</span>
          </div>
        </div>

        {/* Dependency Details Side Panel */}
        {selectedNode && (
          <aside className="lg:col-span-4 bg-[#111117] border border-white/[0.08] rounded p-5 space-y-5 max-h-[580px] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div className="min-w-0 space-y-1">
                <div className="text-[11px] font-mono text-cyan-300">
                  {ROLE_STYLES[selectedNode.role].label} · {selectedNode.language}
                </div>
                <h3 className="font-mono text-sm font-semibold text-zinc-100 break-all">
                  {selectedNode.path}
                </h3>
                <div className="text-xs font-mono text-zinc-500 tabular-nums">
                  {formatBytes(selectedNode.size)}
                  {selectedNode.lineCount > 0 ? ` · ${selectedNode.lineCount} lines` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close dependency details"
                className="p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => onOpenInExplorer(selectedNode.path)}
                className="text-xs text-violet-300 hover:text-violet-200 underline underline-offset-4 cursor-pointer"
              >
                Open source in Codebase Explorer
              </button>
            </div>

            {/* Incoming */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-cyan-300">
                Incoming Dependencies ({selectedIncomingEdges.length})
              </div>
              {selectedIncomingEdges.length > 0 ? (
                <div className="space-y-1.5">
                  {selectedIncomingEdges.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setSelectedId(e.source)}
                      className="w-full text-left p-2 bg-[#0b0b10] border border-white/[0.06] hover:border-cyan-400/40 rounded text-[11px] font-mono transition-colors cursor-pointer"
                    >
                      <div className="text-zinc-200 truncate">{e.source}</div>
                      <div className="text-zinc-500 truncate mt-0.5">
                        Line {e.line} · {e.kind} · &ldquo;{e.rawSpecifier}&rdquo;
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-500">
                  No scanned internal files import this module.
                </p>
              )}
            </div>

            {/* Outgoing */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-violet-300">
                Outgoing Internal Imports ({selectedOutgoingEdges.length})
              </div>
              {selectedOutgoingEdges.length > 0 ? (
                <div className="space-y-1.5">
                  {selectedOutgoingEdges.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setSelectedId(e.target)}
                      className="w-full text-left p-2 bg-[#0b0b10] border border-white/[0.06] hover:border-violet-400/40 rounded text-[11px] font-mono transition-colors cursor-pointer"
                    >
                      <div className="text-zinc-200 truncate">{e.target}</div>
                      <div className="text-zinc-500 truncate mt-0.5">
                        Line {e.line} · {e.kind} · &ldquo;{e.rawSpecifier}&rdquo;
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-500">
                  No resolved internal imports from this module.
                </p>
              )}
            </div>

            {/* External packages & exports */}
            {selectedNode.externalImports.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-zinc-300">
                  External Imports ({selectedNode.externalImports.length})
                </div>
                <div className="text-[11px] font-mono text-zinc-400 leading-relaxed">
                  {selectedNode.externalImports.join(' · ')}
                </div>
              </div>
            )}

            {selectedNode.exports.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-zinc-300">
                  Detected Exports ({selectedNode.exports.length})
                </div>
                <div className="text-[11px] font-mono text-zinc-400 leading-relaxed">
                  {selectedNode.exports.slice(0, 14).join(', ')}
                </div>
              </div>
            )}
          </aside>
        )}
      </section>

      {/* Top External Packages Summary */}
      {dependencies.externalPackageCounts.length > 0 && (
        <section className="bg-[#111117] border border-white/[0.08] rounded p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-100">
              Most Imported External Packages
            </h3>
            <span className="text-xs font-mono text-zinc-500 tabular-nums">
              {dependencies.externalImportsCount} total external import statements
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {dependencies.externalPackageCounts.slice(0, 10).map((pkg) => (
              <div
                key={pkg.name}
                className="flex items-center justify-between text-xs font-mono py-1.5 px-2.5 bg-[#0b0b10] border border-white/[0.06] rounded"
              >
                <span className="text-zinc-200 truncate">{pkg.name}</span>
                <span className="text-cyan-300 tabular-nums ml-2">{pkg.count}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
