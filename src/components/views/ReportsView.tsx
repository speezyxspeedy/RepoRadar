import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode, FileText } from 'lucide-react';
import { AnalysisResult } from '../../types/analysis';
import {
  buildJsonReport,
  buildMarkdownReport,
  triggerFileDownload,
} from '../../engine/reportExporter';

interface ReportsViewProps {
  analysis: AnalysisResult;
}

export function ReportsView({ analysis }: ReportsViewProps) {
  const [previewFormat, setPreviewFormat] = useState<'markdown' | 'json'>('markdown');
  const [copied, setCopied] = useState(false);

  const markdownReport = useMemo(() => buildMarkdownReport(analysis), [analysis]);
  const jsonReport = useMemo(() => buildJsonReport(analysis), [analysis]);

  const safeSlug = `${analysis.metadata.owner}-${analysis.metadata.name}-${analysis.metadata.analyzedBranch}`
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .toLowerCase();

  const handleDownloadJson = () => {
    triggerFileDownload(
      jsonReport,
      `reporadar-${safeSlug}.json`,
      'application/json;charset=utf-8'
    );
  };

  const handleDownloadMarkdown = () => {
    triggerFileDownload(
      markdownReport,
      `reporadar-${safeSlug}.md`,
      'text/markdown;charset=utf-8'
    );
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        previewFormat === 'markdown' ? markdownReport : jsonReport
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-6">
      {/* Export Actions */}
      <section className="bg-[#111117] border border-white/[0.08] rounded p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-zinc-100">
            Export Technical Intelligence Report
          </h2>
          <p className="text-xs text-zinc-400 max-w-2xl leading-relaxed">
            Includes repository metadata, analysis timestamp, language breakdown, file statistics, parsed dependency graph, technical debt findings, hotspot details, transparent health score breakdown, and commit insights.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium rounded inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Markdown (.md)</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="px-4 py-2 bg-[#16161f] border border-white/[0.12] hover:border-cyan-400/60 text-zinc-100 hover:text-cyan-200 text-xs font-medium rounded inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download JSON (.json)</span>
          </button>
        </div>
      </section>

      {/* Transparent Health Score Methodology */}
      <section className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Health Score Calculation Transparency
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              {analysis.health.disclaimer}
            </p>
          </div>
          <span className="font-mono text-sm font-semibold text-cyan-300 tabular-nums">
            Composite: {analysis.health.overall} / 100 ({analysis.health.grade})
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {analysis.health.categories.map((cat) => (
            <div
              key={cat.id}
              className="p-4 bg-[#0b0b10] border border-white/[0.06] rounded space-y-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-100">
                  {cat.name}{' '}
                  <span className="text-zinc-500 font-mono">
                    ({Math.round(cat.weight * 100)}%)
                  </span>
                </span>
                <span className="font-mono text-cyan-300 tabular-nums">
                  {cat.score} / 100
                </span>
              </div>
              <p className="text-[11px] font-mono text-zinc-500 leading-relaxed">
                Formula: {cat.formula}
              </p>
              {cat.positives.length > 0 && (
                <div className="space-y-0.5 text-[11px] text-emerald-300/90">
                  {cat.positives.map((p, i) => (
                    <div key={i}>+ {p}</div>
                  ))}
                </div>
              )}
              {cat.deductions.length > 0 && (
                <div className="space-y-0.5 text-[11px] text-amber-300/90">
                  {cat.deductions.map((d, i) => (
                    <div key={i}>− {d}</div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Live Preview Panel */}
      <section className="bg-[#111117] border border-white/[0.08] rounded overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#09090d] border border-white/[0.08] rounded">
            <button
              type="button"
              onClick={() => setPreviewFormat('markdown')}
              className={`px-3 py-1 text-xs rounded-[3px] inline-flex items-center gap-1.5 cursor-pointer ${
                previewFormat === 'markdown'
                  ? 'bg-violet-600/25 text-violet-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Markdown Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewFormat('json')}
              className={`px-3 py-1 text-xs rounded-[3px] inline-flex items-center gap-1.5 cursor-pointer ${
                previewFormat === 'json'
                  ? 'bg-violet-600/25 text-violet-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>JSON Preview</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 text-xs text-zinc-300 hover:text-zinc-100 bg-[#16161f] border border-white/[0.1] rounded inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Output</span>
              </>
            )}
          </button>
        </div>

        <pre className="p-5 bg-[#0b0b10] text-xs font-mono text-zinc-300 overflow-auto max-h-[520px] leading-relaxed">
          {previewFormat === 'markdown' ? markdownReport : jsonReport}
        </pre>
      </section>
    </div>
  );
}
