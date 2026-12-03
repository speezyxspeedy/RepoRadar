import React, { useMemo, useState } from 'react';
import { GitFork, Search } from 'lucide-react';
import {
  AnalysisResult,
  CodeHotspot,
  HotspotReasonType,
} from '../../types/analysis';
import { D3HotspotScatter } from '../charts/D3Charts';
import { formatBytes } from '../../utils/format';

interface HotspotsViewProps {
  analysis: AnalysisResult;
  onOpenInExplorer: (path: string) => void;
  onOpenInGraph: (path: string) => void;
}

const REASON_FILTERS: { id: HotspotReasonType | 'all'; label: string }[] = [
  { id: 'all', label: 'All Hotspots' },
  { id: 'large-file', label: 'Large Files' },
  { id: 'high-fan-in', label: 'High Fan-In' },
  { id: 'high-fan-out', label: 'High Fan-Out' },
  { id: 'deep-nesting', label: 'Deep Nesting' },
  { id: 'frequent-commits', label: 'Frequent Commits' },
];

export function HotspotsView({
  analysis,
  onOpenInExplorer,
  onOpenInGraph,
}: HotspotsViewProps) {
  const [reasonFilter, setReasonFilter] = useState<HotspotReasonType | 'all'>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<CodeHotspot | null>(
    analysis.hotspots[0] || null
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analysis.hotspots.filter((h) => {
      if (reasonFilter !== 'all' && !h.reasons.some((r) => r.type === reasonFilter)) {
        return false;
      }
      if (q && !h.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [analysis.hotspots, reasonFilter, search]);

  return (
    <div className="space-y-6">
      {/* Scatter Visualization */}
      {analysis.hotspots.length > 0 && (
        <section className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Structural Risk Distribution
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                File size (KB) plotted against total internal import coupling (incoming + outgoing). Circle radius scales with hotspot score.
              </p>
            </div>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              {analysis.hotspots.length} flagged source files
            </span>
          </div>

          <D3HotspotScatter
            hotspots={analysis.hotspots}
            selectedPath={selected?.path ?? null}
            onSelect={(h) => setSelected(h)}
          />
        </section>
      )}

      {/* Filter Bar */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111117] border border-white/[0.08] rounded">
          {REASON_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setReasonFilter(f.id)}
              className={`px-3 py-1.5 text-xs rounded-[3px] transition-colors whitespace-nowrap cursor-pointer ${
                reasonFilter === f.id
                  ? 'bg-violet-600/25 text-violet-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter file path..."
            aria-label="Filter hotspot files"
            className="w-full h-9 pl-8 pr-3 bg-[#111117] border border-white/[0.08] focus:border-violet-400 focus:outline-none rounded text-xs font-mono text-zinc-200 placeholder:text-zinc-500"
          />
        </div>
      </section>

      {/* High-Density Hotspot Table */}
      <section className="bg-[#111117] border border-white/[0.08] rounded overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500">
            No code hotspots match the current filter criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#0d0d13] text-[11px] text-zinc-400 font-medium">
                  <th className="py-3 px-4">File Path</th>
                  <th className="py-3 px-3 text-right">Score</th>
                  <th className="py-3 px-3 text-right">Size / Lines</th>
                  <th className="py-3 px-3 text-right">In / Out</th>
                  <th className="py-3 px-3 text-right">Depth</th>
                  <th className="py-3 px-4">Why Flagged</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {filtered.map((h) => {
                  const isSel = selected?.path === h.path;
                  return (
                    <tr
                      key={h.path}
                      onClick={() => setSelected(h)}
                      className={`transition-colors cursor-pointer ${
                        isSel ? 'bg-violet-500/10' : 'hover:bg-white/[0.025]'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono text-zinc-100 max-w-[260px]">
                        <div className="truncate" title={h.path}>
                          {h.path}
                        </div>
                        <div className="text-[11px] text-zinc-500">{h.language}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            h.score >= 60
                              ? 'text-rose-400 font-semibold'
                              : h.score >= 35
                                ? 'text-violet-300 font-medium'
                                : 'text-cyan-300'
                          }
                        >
                          {h.score}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-zinc-300 tabular-nums whitespace-nowrap">
                        <div>{formatBytes(h.size)}</div>
                        {h.lineCount > 0 && (
                          <div className="text-[11px] text-zinc-500">
                            {h.lineCount.toLocaleString()} L
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-zinc-300 tabular-nums whitespace-nowrap">
                        <span className="text-cyan-300">{h.inDegree}</span>
                        <span className="text-zinc-600 mx-1">/</span>
                        <span className="text-violet-300">{h.outDegree}</span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-zinc-400 tabular-nums">
                        {h.depth}
                      </td>
                      <td className="py-3 px-4 space-y-1 max-w-[340px]">
                        {h.reasons.map((r, idx) => (
                          <div key={idx} className="text-[11px] leading-snug">
                            <span className="text-zinc-200 font-medium">{r.label}:</span>{' '}
                            <span className="text-zinc-400">{r.detail}</span>
                          </div>
                        ))}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenInExplorer(h.path);
                            }}
                            className="text-xs text-zinc-300 hover:text-cyan-300 cursor-pointer"
                          >
                            Code
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenInGraph(h.path);
                            }}
                            className="text-xs text-zinc-300 hover:text-violet-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <GitFork className="w-3 h-3" />
                            <span>Graph</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
