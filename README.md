# RepoRadar

> Understand any codebase. Map every dependency. Detect structural risks.

RepoRadar is a browser-based GitHub repository intelligence and static codebase mapping platform built with React, TypeScript, Vite, React Flow, and D3.js. It inspects public GitHub repositories via the public GitHub REST API and `raw.githubusercontent.com`, building an interactive technical overview of repository structure, parsed import graphs, code hotspots, static-analysis technical debt signals, commit activity, architecture layers, and transparent health scores.

---

## Features

- **Repository X-Ray & Codebase Explorer**: Indexes the repository tree recursively, retrieves GitHub byte-level language metrics, identifies README/LICENSE presence, package managers, configuration files, and manifest-backed frameworks, with a searchable collapsible file tree and source viewer.
- **Interactive Dependency Graph (React Flow)**: Statically parses JavaScript, TypeScript, Python, and CSS/SCSS imports and exports. Renders role-styled nodes (Entry Points, Frontend, Backend, Utilities, Config, Styles, Tests) with zoom, pan, drag, search, role filters, Layered/Radial layouts, circular dependency detection, and incoming/outgoing edge highlighting.
- **Code Hotspot Detector**: Flags largest source files, high incoming import hubs (fan-in), high outgoing coupling (fan-out), deeply nested paths, and frequently modified files (when commit churn data is available), paired with a D3 size-vs-coupling scatter plot and explicit flag explanations.
- **Technical Debt Scanner**: Runs transparent static-analysis rules for `TODO`/`FIXME` comments, active debugger statements, console logging, empty source files, missing documentation/configuration, oversized files, and cross-file 6-line duplicate code blocks. Findings are categorized by severity (`Critical`, `High`, `Medium`, `Low`, `Informational`) and framed transparently as maintainability heuristics.
- **Commit Intelligence**: Displays commit frequency over time (D3 chart), contributor distribution, sampled file churn, and a searchable commit timeline, with clear empty states when history is unavailable.
- **Evidence-Based Architecture Map**: Classifies Frontend, Backend, API Layer, Database Integrations, Authentication Modules, Utilities, Tests, and Configuration strictly with verified file-path, manifest, and import evidence.
- **Transparent Health Score (0–100)**: Breaks down Project Organization, Documentation, Dependency Complexity, Static-Analysis Signals, Test Presence, and Configuration Quality with explicit formulas, positives, deductions, and a clear heuristic disclaimer.
- **Snapshot & Branch Comparison**: Compares two repository branches or cached snapshots across added/removed/modified files (via Git blob SHAs), dependency graph edge deltas, technical debt changes, and health score differences.
- **JSON & Markdown Report Exports**: Generates and downloads structured JSON and Markdown technical intelligence reports containing all analyzed metrics and findings.
- **Isolated Demo Mode**: Provides a clearly labeled sample repository (`acme-infra/pulse-gateway`) processed through RepoRadar's real static-analysis pipeline, kept strictly separate from live GitHub scans and browser history cache.

---

## Architecture

```text
src/
├── types/
│   └── analysis.ts              # Shared TypeScript interfaces for the full pipeline
├── engine/
│   ├── urlValidator.ts          # GitHub URL & owner/repo validation
│   ├── githubClient.ts          # GitHub REST API client, pagination, rate-limit tracking, raw fetcher
│   ├── languageDetector.ts      # Language byte distribution & extension mapping
│   ├── repoScanner.ts           # Prioritized file selector, file tree builder, Repository X-Ray
│   ├── importParser.ts          # JS/TS, Python, and CSS/SCSS static import/export parser
│   ├── dependencyGraph.ts       # Graph builder, role classification, cycle detection, layout coordinates
│   ├── hotspotAnalyzer.ts       # Size, fan-in, fan-out, nesting, and churn hotspot detector
│   ├── debtScanner.ts           # Static-analysis rule runner & sliding-window duplicate detector
│   ├── commitAnalyzer.ts        # Commit cadence, contributor stats, and churn aggregator
│   ├── architectureMapper.ts    # Evidence-backed 8-layer architecture classifier
│   ├── healthScorer.ts          # Transparent 6-category 0-100 health score calculator
│   ├── comparator.ts            # Two-snapshot/branch diff engine
│   ├── reportExporter.ts        # JSON and Markdown report builders
│   ├── storage.ts               # Browser localStorage history & TTL snapshot cache
│   └── analyzer.ts              # End-to-end cancellable orchestrator
├── data/
│   └── demoAnalysis.ts          # Isolated Demo Mode sample repository
├── components/
│   ├── charts/D3Charts.tsx      # D3 health gauge, language bar, commit timeline, hotspot scatter
│   ├── views/                   # 10 workspace views (Overview, Explorer, Graph, Hotspots, Debt, etc.)
│   ├── LandingIntake.tsx        # URL intake, validation, quick targets, cached history
│   └── AnalysisProgressView.tsx # Multi-stage cancellable scan progress view
└── App.tsx                      # Responsive sidebar workspace shell
```

---

## Installation & Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run lint
```

---

## Limitations & Scope Notes

- **Public Repositories Only**: RepoRadar queries GitHub's unauthenticated public REST API directly from the browser (60 requests/hour per IP). Source file contents are fetched via `raw.githubusercontent.com` to conserve REST API quota, so each repository scan typically consumes only 4–12 REST API requests.
- **Bounded Deep-Scan Cap**: To keep browser memory usage and scan latency responsive on very large repositories, RepoRadar fetches up to a configurable number of prioritized source files (default: 65, configurable up to 150 in Settings) and skips vendor/minified/build artifacts.
- **Static Regex/Line Import Parsing**: Import parsing covers standard ES modules, CommonJS `require`, dynamic `import()`, Python `import`/`from ... import`, and CSS `@import`/`@use`/`@forward`. Highly dynamic runtime imports, complex bundler path aliases beyond `@/`/`~/`, or languages outside JS/TS/Python/CSS are not resolved into graph edges.
- **Heuristic Signals**: Technical debt findings and the 0–100 Health Score are transparent static heuristics intended to accelerate engineering orientation, not formal proofs of runtime bugs or objective measures of software quality.
- **GitHub Tree Truncation**: Extremely large monorepos may exceed GitHub's recursive Git Tree API limit (`truncated: true`). RepoRadar surfaces a warning banner whenever GitHub truncates the returned tree.
