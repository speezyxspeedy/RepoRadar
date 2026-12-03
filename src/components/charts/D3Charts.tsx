import React, { useMemo, useState } from 'react';
import * as d3 from 'd3';
import {
  CodeHotspot,
  CommitFrequencyPoint,
  LanguageStat,
} from '../../types/analysis';
import { formatBytes } from '../../utils/format';

/**
 * D3 Arc Gauge for the transparent 0-100 Repository Health Score.
 */
export function D3HealthGauge({
  score,
  grade,
  size = 132,
}: {
  score: number;
  grade: string;
  size?: number;
}) {
  const { bgPath, valuePath, strokeColor } = useMemo(() => {
    const outerRadius = size / 2 - 6;
    const innerRadius = outerRadius - 9;
    const startAngle = -Math.PI * 0.78;
    const endAngle = Math.PI * 0.78;
    const clamped = Math.max(0, Math.min(100, score));
    const valueAngle = startAngle + ((endAngle - startAngle) * clamped) / 100;

    const arcGen = d3
      .arc<unknown>()
      .innerRadius(innerRadius)
      .outerRadius(outerRadius)
      .cornerRadius(2);

    const bg =
      arcGen({ startAngle, endAngle } as never) || '';
    const val =
      arcGen({ startAngle, endAngle: valueAngle } as never) || '';

    const color =
      clamped >= 80 ? '#22d3ee' : clamped >= 60 ? '#a78bfa' : '#f59e0b';

    return { bgPath: bg, valuePath: val, strokeColor: color };
  }, [score, size]);

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`Health score ${score} out of 100`}>
        <g transform={`translate(${size / 2}, ${size / 2})`}>
          <path d={bgPath} fill="rgba(255,255,255,0.07)" />
          <path d={valuePath} fill={strokeColor} />
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="font-mono text-2xl font-semibold text-zinc-100 tabular-nums leading-none">
          {score}
        </span>
        <span className="text-[11px] font-mono text-zinc-400 mt-1 tabular-nums">
          / 100 · {grade}
        </span>
      </div>
    </div>
  );
}

/**
 * D3 Proportional Stacked Language Bar + Structured Legend
 */
export function D3LanguageDistribution({
  languages,
}: {
  languages: LanguageStat[];
}) {
  const [hovered, setHovered] = useState<string | null>(null);

  const segments = useMemo(() => {
    const top = languages.slice(0, 8);
    const total = d3.sum(top, (d) => d.percentage) || 1;
    let cursor = 0;
    return top.map((lang) => {
      const widthPct = (lang.percentage / total) * 100;
      const seg = { ...lang, xPct: cursor, widthPct };
      cursor += widthPct;
      return seg;
    });
  }, [languages]);

  if (languages.length === 0) {
    return (
      <p className="text-xs text-zinc-500 py-4">
        No programming language byte metrics were detected for this repository.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <svg
        width="100%"
        height="10"
        viewBox="0 0 1000 10"
        preserveAspectRatio="none"
        className="block rounded-[2px] overflow-hidden bg-white/[0.05]"
        role="img"
        aria-label="Language distribution bar"
      >
        {segments.map((seg) => (
          <rect
            key={seg.language}
            x={seg.xPct * 10}
            y={0}
            width={Math.max(2, seg.widthPct * 10 - 1.5)}
            height={10}
            fill={seg.color}
            opacity={hovered && hovered !== seg.language ? 0.35 : 0.95}
            onMouseEnter={() => setHovered(seg.language)}
            onMouseLeave={() => setHovered(null)}
            className="transition-opacity duration-150 cursor-pointer"
          />
        ))}
      </svg>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
        {languages.slice(0, 8).map((lang) => {
          const isActive = hovered === lang.language;
          return (
            <div
              key={lang.language}
              onMouseEnter={() => setHovered(lang.language)}
              onMouseLeave={() => setHovered(null)}
              className={`flex items-center justify-between text-xs py-1 border-b border-white/[0.05] transition-colors ${
                isActive ? 'text-white' : 'text-zinc-300'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                  style={{ backgroundColor: lang.color }}
                />
                <span className="truncate font-medium">{lang.language}</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400 tabular-nums shrink-0 ml-2">
                <span>{lang.percentage.toFixed(1)}%</span>
                <span className="text-zinc-600">·</span>
                <span>{lang.fileCount} files</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * D3 Commit Frequency Timeline Bar Chart
 */
export function D3CommitTimeline({
  points,
  height = 160,
}: {
  points: CommitFrequencyPoint[];
  height?: number;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const width = 640;
  const margin = { top: 14, right: 12, bottom: 26, left: 32 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;

  const { bars, yTicks, xLabels } = useMemo(() => {
    if (points.length === 0) return { bars: [], yTicks: [], xLabels: [] };

    const xScale = d3
      .scaleBand<string>()
      .domain(points.map((p) => p.date))
      .range([0, innerW])
      .padding(0.28);

    const maxCount = d3.max(points, (p) => p.count) || 1;
    const yScale = d3
      .scaleLinear()
      .domain([0, Math.max(2, maxCount)])
      .nice()
      .range([innerH, 0]);

    const barData = points.map((p) => ({
      date: p.date,
      count: p.count,
      x: xScale(p.date) ?? 0,
      y: yScale(p.count),
      w: Math.max(4, xScale.bandwidth()),
      h: Math.max(2, innerH - yScale(p.count)),
    }));

    const ticks = yScale.ticks(3).map((v) => ({
      val: v,
      y: yScale(v),
    }));

    const step = Math.max(1, Math.ceil(points.length / 6));
    const labels = points
      .filter((_, i) => i % step === 0 || i === points.length - 1)
      .map((p) => ({
        date: p.date.slice(5), // MM-DD
        x: (xScale(p.date) ?? 0) + xScale.bandwidth() / 2,
      }));

    return { bars: barData, yTicks: ticks, xLabels: labels };
  }, [points, innerW, innerH]);

  if (points.length === 0) {
    return (
      <div className="h-[140px] flex items-center justify-center text-xs text-zinc-500 border border-dashed border-white/[0.08] rounded">
        No commit timeline data available for this branch.
      </div>
    );
  }

  const activeBar = activeIdx !== null ? bars[activeIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 h-4 tabular-nums">
        <span>
          {activeBar
            ? `${activeBar.date} · ${activeBar.count} commit${activeBar.count === 1 ? '' : 's'}`
            : `${points.length} active day${points.length === 1 ? '' : 's'} shown`}
        </span>
        <span className="text-zinc-500">
          {points[0].date} to {points[points.length - 1].date}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block"
        role="img"
        aria-label="Commit frequency over time"
      >
        <g transform={`translate(${margin.left}, ${margin.top})`}>
          {yTicks.map((t) => (
            <g key={t.val} transform={`translate(0, ${t.y})`}>
              <line
                x1={0}
                x2={innerW}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="2,3"
              />
              <text
                x={-8}
                y={3}
                textAnchor="end"
                fill="#71778a"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {t.val}
              </text>
            </g>
          ))}

          {bars.map((b, idx) => (
            <rect
              key={b.date}
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              rx={1.5}
              fill={activeIdx === idx ? '#22d3ee' : '#8b5cf6'}
              opacity={activeIdx === null || activeIdx === idx ? 0.92 : 0.45}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
              className="transition-opacity duration-150 cursor-pointer"
            />
          ))}

          {xLabels.map((lbl) => (
            <text
              key={`${lbl.date}-${lbl.x}`}
              x={lbl.x}
              y={innerH + 17}
              textAnchor="middle"
              fill="#71778a"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {lbl.date}
            </text>
          ))}
        </g>
      </svg>
    </div>
  );
}

/**
 * D3 Hotspot Scatter Plot: File Size (KB) vs Total Dependency Coupling (inDegree + outDegree)
 */
export function D3HotspotScatter({
  hotspots,
  selectedPath,
  onSelect,
}: {
  hotspots: CodeHotspot[];
  selectedPath: string | null;
  onSelect: (hotspot: CodeHotspot) => void;
}) {
  const [hovered, setHovered] = useState<CodeHotspot | null>(null);
  const width = 680;
  const height = 240;
  const margin = { top: 18, right: 24, bottom: 36, left: 48 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;

  const { points, xTicks, yTicks } = useMemo(() => {
    if (hotspots.length === 0) return { points: [], xTicks: [], yTicks: [] };
    const maxKb = Math.max(4, d3.max(hotspots, (h) => h.size / 1024) || 10);
    const maxCoupling = Math.max(
      4,
      d3.max(hotspots, (h) => h.inDegree + h.outDegree) || 6
    );

    const xScale = d3.scaleLinear().domain([0, maxKb * 1.08]).nice().range([0, innerW]);
    const yScale = d3
      .scaleLinear()
      .domain([0, maxCoupling * 1.15])
      .nice()
      .range([innerH, 0]);
    const rScale = d3.scaleSqrt().domain([0, 100]).range([4, 11]);

    return {
      points: hotspots.slice(0, 40).map((h) => ({
        hotspot: h,
        cx: xScale(h.size / 1024),
        cy: yScale(h.inDegree + h.outDegree),
        r: rScale(h.score),
      })),
      xTicks: xScale.ticks(5).map((v) => ({ val: v, x: xScale(v) })),
      yTicks: yScale.ticks(4).map((v) => ({ val: v, y: yScale(v) })),
    };
  }, [hotspots, innerW, innerH]);

  if (hotspots.length === 0) {
    return null;
  }

  const display = hovered || hotspots.find((h) => h.path === selectedPath) || null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-zinc-400 min-h-[20px]">
        {display ? (
          <div className="flex items-center gap-2 font-mono text-[11px] truncate">
            <span className="text-cyan-300 truncate">{display.path}</span>
            <span className="text-zinc-600">·</span>
            <span className="tabular-nums">{formatBytes(display.size)}</span>
            <span className="text-zinc-600">·</span>
            <span className="tabular-nums">
              {display.inDegree} in / {display.outDegree} out
            </span>
            <span className="text-zinc-600">·</span>
            <span className="text-violet-300 tabular-nums">Score {display.score}</span>
          </div>
        ) : (
          <span className="text-xs text-zinc-500">
            Hover or click any point to inspect coupling vs. file size.
          </span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block"
        role="img"
        aria-label="Code hotspot scatter plot of file size against dependency coupling"
      >
        <g transform={`translate(${margin.left}, ${margin.top})`}>
          {yTicks.map((t) => (
            <g key={t.val} transform={`translate(0, ${t.y})`}>
              <line x1={0} x2={innerW} stroke="rgba(255,255,255,0.06)" />
              <text
                x={-10}
                y={3}
                textAnchor="end"
                fill="#71778a"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {t.val}
              </text>
            </g>
          ))}
          {xTicks.map((t) => (
            <g key={t.val} transform={`translate(${t.x}, ${innerH})`}>
              <line y1={0} y2={4} stroke="rgba(255,255,255,0.16)" />
              <text
                y={16}
                textAnchor="middle"
                fill="#71778a"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {t.val} KB
              </text>
            </g>
          ))}

          <text
            x={innerW / 2}
            y={innerH + 31}
            textAnchor="middle"
            fill="#8b91a3"
            fontSize="10"
          >
            File Size (KB)
          </text>
          <text
            transform={`translate(-34, ${innerH / 2}) rotate(-90)`}
            textAnchor="middle"
            fill="#8b91a3"
            fontSize="10"
          >
            Total Imports (In + Out)
          </text>

          {points.map((pt) => {
            const isSelected = pt.hotspot.path === selectedPath;
            const isHovered = hovered?.path === pt.hotspot.path;
            const fill =
              pt.hotspot.score >= 60
                ? '#f43f5e'
                : pt.hotspot.score >= 35
                  ? '#8b5cf6'
                  : '#06b6d4';
            return (
              <circle
                key={pt.hotspot.path}
                cx={pt.cx}
                cy={pt.cy}
                r={isSelected || isHovered ? pt.r + 2 : pt.r}
                fill={fill}
                fillOpacity={isSelected || isHovered ? 0.95 : 0.65}
                stroke={isSelected ? '#ffffff' : fill}
                strokeWidth={isSelected ? 1.5 : 1}
                className="cursor-pointer transition-all duration-150"
                onMouseEnter={() => setHovered(pt.hotspot)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelect(pt.hotspot)}
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
}
