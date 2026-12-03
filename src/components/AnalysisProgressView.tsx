import React from 'react';
import { Loader2, Radar, X } from 'lucide-react';
import { AnalysisProgress } from '../types/analysis';

interface AnalysisProgressViewProps {
  progress: AnalysisProgress;
  targetLabel: string;
  onCancel: () => void;
}

const STAGES: { key: AnalysisProgress['stage']; label: string }[] = [
  { key: 'validating', label: 'Validate URL' },
  { key: 'metadata', label: 'Metadata & Languages' },
  { key: 'tree', label: 'Recursive Tree' },
  { key: 'fetching-files', label: 'Fetch Source Files' },
  { key: 'commits', label: 'Commit History' },
  { key: 'parsing', label: 'Parse Imports & Static Rules' },
  { key: 'scoring', label: 'Architecture & Health Score' },
];

export function AnalysisProgressView({
  progress,
  targetLabel,
  onCancel,
}: AnalysisProgressViewProps) {
  const activeStageIdx = STAGES.findIndex((s) => s.key === progress.stage);

  return (
    <div className="min-h-screen bg-[#09090d] text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-xl bg-[#111117] border border-white/[0.1] rounded p-7 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono text-cyan-400">
              <Radar className="w-4 h-4" />
              <span>Repository Scan In Progress</span>
            </div>
            <h2 className="text-lg font-semibold text-zinc-100 font-mono truncate">
              {targetLabel}
            </h2>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-rose-300 bg-[#16161f] border border-white/[0.1] hover:border-rose-500/40 rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>
        </div>

        {/* Progress Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-200 font-medium inline-flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" />
              {progress.label}
            </span>
            <span className="font-mono text-zinc-400 tabular-nums">
              {progress.percent}%
            </span>
          </div>
          <div className="w-full h-1.5 bg-white/[0.06] rounded-[2px] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all duration-200"
              style={{ width: `${Math.max(4, progress.percent)}%` }}
            />
          </div>
          <p className="text-xs font-mono text-zinc-500 truncate">{progress.detail}</p>
        </div>

        {/* Stage Checklist */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 pt-2 border-t border-white/[0.07]">
          {STAGES.map((stage, idx) => {
            const isDone = activeStageIdx > idx || progress.stage === 'complete';
            const isCurrent = activeStageIdx === idx;
            return (
              <div
                key={stage.key}
                className="flex items-center justify-between text-xs py-1"
              >
                <span
                  className={
                    isCurrent
                      ? 'text-zinc-100 font-medium'
                      : isDone
                        ? 'text-zinc-400'
                        : 'text-zinc-600'
                  }
                >
                  {stage.label}
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  {isDone ? (
                    <span className="text-cyan-400">Done</span>
                  ) : isCurrent ? (
                    <span className="text-violet-400">Running</span>
                  ) : (
                    <span className="text-zinc-600">Queued</span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
