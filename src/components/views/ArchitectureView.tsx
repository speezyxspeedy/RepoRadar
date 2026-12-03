import React, { useState } from 'react';
import { CheckCircle2, Layers, MinusCircle } from 'lucide-react';
import { AnalysisResult, ArchitectureLayer } from '../../types/analysis';

interface ArchitectureViewProps {
  analysis: AnalysisResult;
  onOpenInExplorer: (path: string) => void;
}

export function ArchitectureView({
  analysis,
  onOpenInExplorer,
}: ArchitectureViewProps) {
  const { architecture } = analysis;
  const [selectedLayerId, setSelectedLayerId] = useState<string>(
    architecture.find((l) => l.detected)?.id || architecture[0]?.id || ''
  );

  const detectedCount = architecture.filter((l) => l.detected).length;
  const selectedLayer: ArchitectureLayer | undefined = architecture.find(
    (l) => l.id === selectedLayerId
  );

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <section className="bg-[#111117] border border-white/[0.08] rounded p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Layers className="w-4 h-4 text-violet-400" />
            <span>Evidence-Based Architecture Inference</span>
          </div>
          <p className="text-xs text-zinc-400 max-w-2xl leading-relaxed">
            Layers below are classified strictly from verified file paths, manifest dependencies, configuration files, and parsed source imports. Layers with zero supporting evidence are explicitly marked as not detected.
          </p>
        </div>
        <div className="font-mono text-xs text-cyan-300 tabular-nums">
          {detectedCount} / {architecture.length} layers detected
        </div>
      </section>

      {/* Visual Layered Diagram + Evidence Inspector */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Stacked Architectural Layers */}
        <div className="lg:col-span-7 space-y-2.5">
          {architecture.map((layer) => {
            const isSelected = layer.id === selectedLayerId;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => setSelectedLayerId(layer.id)}
                className={`w-full text-left p-4 border rounded transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#171724] border-violet-400/60'
                    : layer.detected
                      ? 'bg-[#111117] border-white/[0.08] hover:border-white/[0.18]'
                      : 'bg-[#0d0d13] border-white/[0.05] opacity-75 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {layer.detected ? (
                      <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                    ) : (
                      <MinusCircle className="w-4 h-4 text-zinc-600 shrink-0" />
                    )}
                    <span
                      className={`text-sm font-medium truncate ${
                        layer.detected ? 'text-zinc-100' : 'text-zinc-400'
                      }`}
                    >
                      {layer.name}
                    </span>
                  </div>

                  <div className="font-mono text-[11px] tabular-nums shrink-0">
                    {layer.detected ? (
                      <span className="text-cyan-300">
                        {layer.confidence} confidence · {layer.evidence.length} evidence
                      </span>
                    ) : (
                      <span className="text-zinc-500">Not detected</span>
                    )}
                  </div>
                </div>

                <p className="text-xs text-zinc-400 mt-1.5 pl-6 leading-relaxed">
                  {layer.summary}
                </p>
              </button>
            );
          })}
        </div>

        {/* Supporting Evidence Inspector */}
        <div className="lg:col-span-5 bg-[#111117] border border-white/[0.08] rounded p-5 space-y-5 lg:sticky lg:top-20">
          {selectedLayer ? (
            <>
              <div className="pb-3 border-b border-white/[0.08] space-y-1">
                <div className="text-[11px] font-mono text-zinc-400">
                  {selectedLayer.detected
                    ? `Detected · ${selectedLayer.confidence} Confidence`
                    : 'Not Detected · Zero Supporting Evidence'}
                </div>
                <h3 className="text-base font-semibold text-zinc-100">
                  {selectedLayer.name}
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {selectedLayer.summary}
                </p>
              </div>

              {selectedLayer.evidence.length > 0 ? (
                <div className="space-y-2.5">
                  <div className="text-xs font-medium text-zinc-200">
                    Supporting Evidence ({selectedLayer.evidence.length})
                  </div>
                  <div className="space-y-2">
                    {selectedLayer.evidence.map((ev, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 bg-[#0b0b10] border border-white/[0.06] rounded text-xs space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                          <span className="text-violet-300 truncate">{ev.source}</span>
                          <span className="text-zinc-500 shrink-0">{ev.kind}</span>
                        </div>
                        <div className="text-zinc-400 text-[11px]">{ev.detail}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-[#0b0b10] border border-dashed border-white/[0.08] rounded text-xs text-zinc-500 leading-relaxed">
                  No file paths, manifest packages, or parsed imports matched this architectural layer. RepoRadar does not infer services or databases without explicit evidence.
                </div>
              )}

              {selectedLayer.matchedFiles.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                  <div className="text-xs font-medium text-zinc-200">
                    Matched Files ({selectedLayer.matchedFiles.length})
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1 font-mono text-[11px]">
                    {selectedLayer.matchedFiles.map((filePath) => (
                      <button
                        key={filePath}
                        type="button"
                        onClick={() => onOpenInExplorer(filePath)}
                        className="block w-full text-left text-zinc-300 hover:text-cyan-300 truncate py-0.5 cursor-pointer"
                      >
                        {filePath}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
}
