import React, { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { AnalysisSettings, RateLimitInfo } from '../../types/analysis';
import { DEFAULT_SETTINGS } from '../../engine/storage';

interface SettingsViewProps {
  settings: AnalysisSettings;
  onUpdateSettings: (next: AnalysisSettings) => void;
  onClearCache: () => void;
  cachedCount: number;
  rateLimit: RateLimitInfo | null;
}

export function SettingsView({
  settings,
  onUpdateSettings,
  onClearCache,
  cachedCount,
  rateLimit,
}: SettingsViewProps) {
  const [savedNotice, setSavedNotice] = useState(false);

  const patch = <K extends keyof AnalysisSettings>(
    key: K,
    value: AnalysisSettings[K]
  ) => {
    onUpdateSettings({ ...settings, [key]: value });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1400);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Scanner Preferences */}
      <section className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.07]">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Analysis Engine Preferences
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Stored locally in your browser. Changes apply to new live repository scans.
            </p>
          </div>
          {savedNotice && (
            <span className="text-xs font-mono text-cyan-300">Saved</span>
          )}
        </div>

        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <label
                htmlFor="maxFiles"
                className="text-xs font-medium text-zinc-200 block"
              >
                Max source files to deep-scan
              </label>
              <p className="text-[11px] text-zinc-500">
                Prioritizes src/app/lib/server files via raw.githubusercontent.com (does not consume GitHub REST API quota).
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <input
                id="maxFiles"
                type="range"
                min={20}
                max={150}
                step={5}
                value={settings.maxFilesToScan}
                onChange={(e) => patch('maxFilesToScan', Number(e.target.value))}
                className="w-32 accent-violet-500"
              />
              <span className="font-mono text-xs text-zinc-200 w-10 text-right tabular-nums">
                {settings.maxFilesToScan}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <label
                htmlFor="maxCommits"
                className="text-xs font-medium text-zinc-200 block"
              >
                Recent commits to fetch
              </label>
              <p className="text-[11px] text-zinc-500">
                Uses GitHub REST API pagination up to this cap.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <input
                id="maxCommits"
                type="range"
                min={20}
                max={100}
                step={10}
                value={settings.maxCommitsToFetch}
                onChange={(e) => patch('maxCommitsToFetch', Number(e.target.value))}
                className="w-32 accent-violet-500"
              />
              <span className="font-mono text-xs text-zinc-200 w-10 text-right tabular-nums">
                {settings.maxCommitsToFetch}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <label
                htmlFor="largeFileThreshold"
                className="text-xs font-medium text-zinc-200 block"
              >
                Large file warning threshold (lines)
              </label>
              <p className="text-[11px] text-zinc-500">
                Used by Code Hotspots and Technical Debt Scanner.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <input
                id="largeFileThreshold"
                type="range"
                min={200}
                max={1000}
                step={50}
                value={settings.largeFileLineThreshold}
                onChange={(e) =>
                  patch('largeFileLineThreshold', Number(e.target.value))
                }
                className="w-32 accent-violet-500"
              />
              <span className="font-mono text-xs text-zinc-200 w-10 text-right tabular-nums">
                {settings.largeFileLineThreshold}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <label
                htmlFor="cacheTtl"
                className="text-xs font-medium text-zinc-200 block"
              >
                Browser cache TTL (minutes)
              </label>
              <p className="text-[11px] text-zinc-500">
                Reuses cached analysis results to preserve public GitHub API quota.
              </p>
            </div>
            <select
              id="cacheTtl"
              value={settings.cacheTtlMinutes}
              onChange={(e) => patch('cacheTtlMinutes', Number(e.target.value))}
              className="h-8 px-2.5 bg-[#09090d] border border-white/[0.1] rounded text-xs font-mono text-zinc-200"
            >
              <option value={0}>Disabled (always re-fetch)</option>
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>60 minutes</option>
              <option value={240}>4 hours</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.06]">
            <div>
              <div className="text-xs font-medium text-zinc-200">
                Sample recent commit file churn
              </div>
              <p className="text-[11px] text-zinc-500">
                Fetches file-level stats for up to 6 recent commits when API rate limit allows.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.enableCommitFileChurn}
              onClick={() =>
                patch('enableCommitFileChurn', !settings.enableCommitFileChurn)
              }
              className={`w-10 h-5 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                settings.enableCommitFileChurn ? 'bg-violet-600' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`block w-3.5 h-3.5 rounded-full bg-white transition-transform absolute top-[3px] ${
                  settings.enableCommitFileChurn ? 'translate-x-[22px]' : 'translate-x-[3px]'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-white/[0.07]">
          <button
            type="button"
            onClick={() => onUpdateSettings({ ...DEFAULT_SETTINGS })}
            className="text-xs text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to recommended defaults</span>
          </button>
        </div>
      </section>

      {/* GitHub API Rate Limit & Local Storage */}
      <section className="bg-[#111117] border border-white/[0.08] rounded p-6 space-y-4">
        <h3 className="text-sm font-semibold text-zinc-100">
          GitHub Public API Quota & Browser Cache
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 bg-[#0b0b10] border border-white/[0.06] rounded space-y-1">
            <div className="text-zinc-400">Public REST API Remaining</div>
            <div className="font-mono text-lg text-zinc-100 tabular-nums">
              {rateLimit
                ? `${rateLimit.remaining} / ${rateLimit.limit}`
                : 'Not yet queried'}
            </div>
            <div className="text-[11px] text-zinc-500 font-mono">
              {rateLimit
                ? `Resets at ${new Date(rateLimit.resetAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : 'Unauthenticated limit is 60 req/hr per IP'}
            </div>
          </div>

          <div className="p-4 bg-[#0b0b10] border border-white/[0.06] rounded space-y-1 flex flex-col justify-between">
            <div>
              <div className="text-zinc-400">Cached Snapshots in Browser</div>
              <div className="font-mono text-lg text-zinc-100 tabular-nums">
                {cachedCount}
              </div>
            </div>
            <button
              type="button"
              onClick={onClearCache}
              disabled={cachedCount === 0}
              className="mt-2 self-start text-xs text-rose-300 hover:text-rose-200 disabled:text-zinc-600 inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear browser cache</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
