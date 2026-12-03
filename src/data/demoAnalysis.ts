import {
  AnalysisResult,
  CommitRecord,
  RawTreeItem,
  RepoMetadata,
  ScannedSourceFile,
} from '../types/analysis';
import { assembleAnalysisResult } from '../engine/analyzer';
import { detectLanguageFromPath, getExtension } from '../engine/languageDetector';

/**
 * Isolated Demo Mode dataset ("acme-infra/pulse-gateway").
 * Every file below is real synthetic TypeScript/CSS/JSON code passed directly through
 * RepoRadar's real import parser, dependency graph builder, technical debt scanner,
 * hotspot detector, architecture mapper, and health scoring engine.
 */
const DEMO_FILES: Record<string, string> = {
  'README.md': `# Pulse Gateway\n\nHigh-throughput TypeScript API gateway and telemetry console.\n\n## Architecture\n- Express API server with JWT auth & PostgreSQL persistence\n- React + Vite operations console\n`,
  'LICENSE': `MIT License\n\nCopyright (c) 2026 Acme Infrastructure\n`,
  '.gitignore': `node_modules/\ndist/\n.env\n`,
  'package.json': JSON.stringify(
    {
      name: '@acme-infra/pulse-gateway',
      version: '2.4.0',
      dependencies: {
        react: '^19.0.0',
        'react-dom': '^19.0.0',
        express: '^4.21.0',
        pg: '^8.13.0',
        jsonwebtoken: '^9.0.2',
        zod: '^3.24.0',
      },
      devDependencies: {
        typescript: '^5.7.0',
        vite: '^6.0.0',
        vitest: '^2.1.0',
        eslint: '^9.15.0',
      },
    },
    null,
    2
  ),
  'package-lock.json': `{"name":"@acme-infra/pulse-gateway","lockfileVersion":3}\n`,
  'tsconfig.json': `{"compilerOptions":{"target":"ES2022","strict":true}}\n`,
  'eslint.config.mjs': `export default [{ rules: { "no-console": "warn" } }];\n`,
  'vite.config.ts': `import { defineConfig } from 'vite';\nexport default defineConfig({});\n`,
  'Dockerfile': `FROM node:22-alpine\nWORKDIR /app\nCOPY . .\nCMD ["node", "dist/server.js"]\n`,
  '.github/workflows/ci.yml': `name: CI\non: [push, pull_request]\njobs:\n  test:\n    runs-on: ubuntu-latest\n`,

  // Shared utilities & types
  'src/shared/types.ts': `export interface RoutePolicy {
  id: string;
  path: string;
  upstreamUrl: string;
  rateLimitPerMinute: number;
  requireAuth: boolean;
}

export interface GatewayMetric {
  timestamp: string;
  routeId: string;
  latencyMs: number;
  statusCode: number;
}

export interface AuthClaims {
  sub: string;
  role: 'admin' | 'operator' | 'viewer';
  exp: number;
}
`,
  'src/shared/logger.ts': `export type LogLevel = 'info' | 'warn' | 'error';

export function formatLog(level: LogLevel, scope: string, message: string): string {
  return \`[\${new Date().toISOString()}] [\${level.toUpperCase()}] [\${scope}] \${message}\`;
}

export function emitDiagnostic(scope: string, detail: string): void {
  // TODO: route structured logs to OpenTelemetry sink instead of stdout
  console.log(formatLog('info', scope, detail));
}
`,
  'src/shared/validation.ts': `import { z } from 'zod';
import { RoutePolicy } from './types';

export const RoutePolicySchema = z.object({
  id: z.string().min(2),
  path: z.string().startsWith('/'),
  upstreamUrl: z.string().url(),
  rateLimitPerMinute: z.number().int().positive(),
  requireAuth: z.boolean(),
});

export function validateRoutePolicy(input: unknown): RoutePolicy {
  return RoutePolicySchema.parse(input);
}

export function normalizeHeaderMap(headers: Record<string, string>): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const cleanKey = key.trim().toLowerCase();
    if (!cleanKey) continue;
    normalized[cleanKey] = value.trim();
  }
  return normalized;
}
`,

  // Database layer
  'src/db/pool.ts': `import { Pool } from 'pg';
import { emitDiagnostic } from '../shared/logger';

export const dbPool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
});

export async function queryRows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  emitDiagnostic('db', \`Executing query (\${params.length} params)\`);
  const result = await dbPool.query(sql, params);
  return result.rows as T[];
}
`,
  'src/db/routeRepository.ts': `import { queryRows } from './pool';
import { RoutePolicy } from '../shared/types';
import { validateRoutePolicy } from '../shared/validation';

export async function listRoutePolicies(): Promise<RoutePolicy[]> {
  const rows = await queryRows<RoutePolicy>('SELECT * FROM route_policies ORDER BY path ASC');
  return rows.map((row) => validateRoutePolicy(row));
}

export async function upsertRoutePolicy(policy: RoutePolicy): Promise<void> {
  const safe = validateRoutePolicy(policy);
  await queryRows(
    'INSERT INTO route_policies (id, path, upstream_url, rate_limit, require_auth) VALUES ($1,$2,$3,$4,$5)',
    [safe.id, safe.path, safe.upstreamUrl, safe.rateLimitPerMinute, safe.requireAuth]
  );
}
`,
  'src/db/migrations/001_init.sql': `CREATE TABLE route_policies (id TEXT PRIMARY KEY, path TEXT NOT NULL, upstream_url TEXT NOT NULL);\n`,

  // Auth layer
  'src/auth/jwtVerifier.ts': `import jwt from 'jsonwebtoken';
import { AuthClaims } from '../shared/types';
import { emitDiagnostic } from '../shared/logger';

export function verifyAccessToken(token: string): AuthClaims {
  const secret = process.env.JWT_PUBLIC_KEY || '';
  if (!secret) {
    // FIXME: enforce non-empty key verification during server boot instead of per-request
    throw new Error('JWT_PUBLIC_KEY is not configured');
  }
  emitDiagnostic('auth', 'Verifying bearer JWT');
  return jwt.verify(token, secret) as AuthClaims;
}

export function normalizeHeaderMap(headers: Record<string, string>): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const cleanKey = key.trim().toLowerCase();
    if (!cleanKey) continue;
    normalized[cleanKey] = value.trim();
  }
  return normalized;
}
`,
  'src/auth/authMiddleware.ts': `import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from './jwtVerifier';
import { emitDiagnostic } from '../shared/logger';

export function requireOperatorAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.replace(/^Bearer\\s+/i, '');
  if (!token) {
    res.status(401).json({ error: 'Missing bearer token' });
    return;
  }
  try {
    verifyAccessToken(token);
    emitDiagnostic('auth-mw', \`Authorized request to \${req.path}\`);
    next();
  } catch {
    res.status(403).json({ error: 'Invalid or expired token' });
  }
}
`,

  // Backend services & API layer (with an intentional realistic circular ref between proxyService & rateLimiter for cycle detection demo)
  'src/server/services/rateLimiter.ts': `import { RoutePolicy } from '../../shared/types';
import { emitDiagnostic } from '../../shared/logger';
import { recordThrottledEvent } from './telemetryService';

const counters = new Map<string, number>();

export function allowRequest(policy: RoutePolicy, clientIp: string): boolean {
  const key = \`\${policy.id}:\${clientIp}\`;
  const next = (counters.get(key) || 0) + 1;
  counters.set(key, next);
  if (next > policy.rateLimitPerMinute) {
    emitDiagnostic('rate-limit', \`Throttled \${clientIp} on \${policy.path}\`);
    recordThrottledEvent(policy.id);
    return false;
  }
  return true;
}
`,
  'src/server/services/telemetryService.ts': `import { GatewayMetric } from '../../shared/types';
import { emitDiagnostic } from '../../shared/logger';
import { listRoutePolicies } from '../../db/routeRepository';

const ringBuffer: GatewayMetric[] = [];

export function recordMetric(metric: GatewayMetric): void {
  ringBuffer.push(metric);
  if (ringBuffer.length > 500) ringBuffer.shift();
}

export function recordThrottledEvent(routeId: string): void {
  emitDiagnostic('telemetry', \`Rate limit exceeded for route \${routeId}\`);
  recordMetric({
    timestamp: new Date().toISOString(),
    routeId,
    latencyMs: 0,
    statusCode: 429,
  });
}

export async function summarizeHealthMetrics() {
  const policies = await listRoutePolicies();
  return {
    activePolicies: policies.length,
    bufferedMetrics: ringBuffer.length,
  };
}
`,
  'src/server/api/routesController.ts': `import { Router } from 'express';
import { listRoutePolicies, upsertRoutePolicy } from '../../db/routeRepository';
import { requireOperatorAuth } from '../../auth/authMiddleware';
import { allowRequest } from '../services/rateLimiter';
import { summarizeHealthMetrics } from '../services/telemetryService';
import { validateRoutePolicy } from '../../shared/validation';
import { emitDiagnostic } from '../../shared/logger';

export const routesController = Router();

routesController.get('/routes', requireOperatorAuth, async (req, res) => {
  const policies = await listRoutePolicies();
  if (policies[0] && !allowRequest(policies[0], req.ip || 'unknown')) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  res.json({ policies });
});

routesController.post('/routes', requireOperatorAuth, async (req, res) => {
  // TODO: add audit trail entry for policy updates
  const policy = validateRoutePolicy(req.body);
  await upsertRoutePolicy(policy);
  emitDiagnostic('api', \`Updated route \${policy.id}\`);
  res.status(201).json(policy);
});

routesController.get('/metrics/summary', async (_req, res) => {
  const summary = await summarizeHealthMetrics();
  res.json(summary);
});
`,
  'src/server/server.ts': `import express from 'express';
import { routesController } from './api/routesController';
import { emitDiagnostic } from '../shared/logger';
import { summarizeHealthMetrics } from './services/telemetryService';

export function createGatewayApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1', routesController);
  app.get('/healthz', async (_req, res) => {
    const summary = await summarizeHealthMetrics();
    res.json({ ok: true, ...summary });
  });
  emitDiagnostic('server', 'Pulse Gateway HTTP router initialized');
  return app;
}
`,

  // Deeply nested legacy module + empty file to showcase hotspots & debt scanner
  'src/server/internal/legacy/v1/adapters/compatProxy.ts': `import { emitDiagnostic } from '../../../../../shared/logger';
import { RoutePolicy } from '../../../../../shared/types';

// FIXME: remove legacy v1 proxy adapter after Q3 deprecation window
export function adaptLegacyRoute(policy: RoutePolicy): string {
  console.log('Adapting legacy route', policy.id);
  emitDiagnostic('legacy-v1', policy.path);
  return policy.upstreamUrl;
}
`,
  'src/server/internal/legacy/v1/adapters/deprecatedStub.ts': `   \n`,

  // Frontend styles & components
  'src/client/styles/tokens.css': `:root {\n  --surface: #0b0c10;\n  --accent: #8b5cf6;\n}\n`,
  'src/client/styles/console.css': `@import './tokens.css';\nbody { background: var(--surface); }\n`,
  'src/client/api/gatewayClient.ts': `import { GatewayMetric, RoutePolicy } from '../../shared/types';
import { validateRoutePolicy } from '../../shared/validation';

export async function fetchGatewayRoutes(): Promise<RoutePolicy[]> {
  const res = await fetch('/api/v1/routes');
  const data = (await res.json()) as { policies: unknown[] };
  return data.policies.map((p) => validateRoutePolicy(p));
}

export async function fetchGatewayMetrics(): Promise<GatewayMetric[]> {
  const res = await fetch('/api/v1/metrics/summary');
  return (await res.json()) as GatewayMetric[];
}
`,
  'src/client/components/RouteTable.tsx': `import React from 'react';
import { RoutePolicy } from '../../shared/types';

export function RouteTable({ routes }: { routes: RoutePolicy[] }) {
  return (
    <table>
      <tbody>
        {routes.map((r) => (
          <tr key={r.id}>
            <td>{r.path}</td>
            <td>{r.upstreamUrl}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
`,
  'src/client/components/LatencyPanel.tsx': `import React from 'react';
import { GatewayMetric } from '../../shared/types';

export function LatencyPanel({ metrics }: { metrics: GatewayMetric[] }) {
  return <section>Total samples: {metrics.length}</section>;
}
`,
  'src/client/App.tsx': `import React, { useEffect, useState } from 'react';
import './styles/console.css';
import { fetchGatewayRoutes, fetchGatewayMetrics } from './api/gatewayClient';
import { RouteTable } from './components/RouteTable';
import { LatencyPanel } from './components/LatencyPanel';
import { GatewayMetric, RoutePolicy } from '../shared/types';

export function App() {
  const [routes, setRoutes] = useState<RoutePolicy[]>([]);
  const [metrics, setMetrics] = useState<GatewayMetric[]>([]);

  useEffect(() => {
    fetchGatewayRoutes().then(setRoutes);
    fetchGatewayMetrics().then(setMetrics);
  }, []);

  return (
    <main>
      <RouteTable routes={routes} />
      <LatencyPanel metrics={metrics} />
    </main>
  );
}
`,
  'src/client/main.tsx': `import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
`,

  // Tests
  'tests/validation.test.ts': `import { validateRoutePolicy } from '../src/shared/validation';
export function runValidationTest() {
  return validateRoutePolicy({ id: 'r1', path: '/health', upstreamUrl: 'https://api.internal', rateLimitPerMinute: 120, requireAuth: true });
}
`,
  'tests/rateLimiter.test.ts': `import { allowRequest } from '../src/server/services/rateLimiter';
export function runLimiterTest() {
  return allowRequest({ id: 'r1', path: '/health', upstreamUrl: 'https://api.internal', rateLimitPerMinute: 2, requireAuth: false }, '127.0.0.1');
}
`,
  'tests/jwtVerifier.test.ts': `import { verifyAccessToken } from '../src/auth/jwtVerifier';
export function runAuthSmoke() {
  return typeof verifyAccessToken === 'function';
}
`,
};

function makeDeterministicSha(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0').repeat(5);
}

let cachedDemoAnalysis: AnalysisResult | null = null;
let cachedDemoBranchAnalysis: AnalysisResult | null = null;

function buildDemoAnalysisForBranch(branch: 'main' | 'release/v2.3'): AnalysisResult {
  const filesMap: Record<string, string> = { ...DEMO_FILES };

  if (branch === 'release/v2.3') {
    // Realistic historical branch diff for Compare Demo
    delete filesMap['src/client/components/LatencyPanel.tsx'];
    delete filesMap['tests/jwtVerifier.test.ts'];
    filesMap['src/shared/logger.ts'] =
      filesMap['src/shared/logger.ts'] + '\n// Legacy console sink v2.3\nconsole.debug("v2.3 active");\n';
    filesMap['src/server/api/routesController.ts'] = filesMap[
      'src/server/api/routesController.ts'
    ].replace("import { summarizeHealthMetrics } from '../services/telemetryService';\n", '');
    filesMap['src/server/legacyWebhook.ts'] =
      `import { emitDiagnostic } from '../shared/logger';\nexport function handleWebhook() { emitDiagnostic('webhook', 'ok'); }\n`;
  }

  const rawTree: RawTreeItem[] = [];
  const dirSet = new Set<string>();
  const manifestContents: Record<string, string> = {};
  const scannedSourceFiles: Record<string, ScannedSourceFile> = {};

  for (const [path, content] of Object.entries(filesMap)) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) {
      dirSet.add(parts.slice(0, i).join('/'));
    }
    const sha = makeDeterministicSha(`${path}:${content}`);
    const size = content.length;
    rawTree.push({ path, mode: '100644', type: 'blob', sha, size });

    const base = parts[parts.length - 1].toLowerCase();
    if (
      base === 'package.json' ||
      base === 'tsconfig.json' ||
      base === 'readme.md' ||
      base === 'dockerfile'
    ) {
      manifestContents[path] = content;
    }

    const ext = getExtension(path);
    if (['ts', 'tsx', 'js', 'jsx', 'py', 'css', 'scss'].includes(ext)) {
      scannedSourceFiles[path] = {
        path,
        sha,
        size,
        language: detectLanguageFromPath(path),
        extension: ext,
        depth: parts.length - 1,
        content,
        lineCount: content.length === 0 ? 0 : content.split('\n').length,
      };
    }
  }

  for (const dir of Array.from(dirSet).sort()) {
    rawTree.push({
      path: dir,
      mode: '040000',
      type: 'tree',
      sha: makeDeterministicSha(`dir:${dir}`),
    });
  }

  const metadata: RepoMetadata = {
    owner: 'acme-infra',
    name: 'pulse-gateway',
    fullName: 'acme-infra/pulse-gateway',
    description:
      '[DEMO REPOSITORY] High-throughput TypeScript API gateway with Express, PostgreSQL, JWT authentication, and React telemetry console.',
    htmlUrl: 'https://github.com/acme-infra/pulse-gateway',
    defaultBranch: 'main',
    analyzedBranch: branch,
    stars: 1420,
    forks: 184,
    openIssues: 19,
    watchers: 63,
    sizeKb: 482,
    license: 'MIT',
    topics: ['api-gateway', 'typescript', 'express', 'postgresql', 'react'],
    createdAt: '2024-03-14T10:00:00Z',
    updatedAt: '2026-11-29T18:40:00Z',
    pushedAt: '2026-12-01T15:22:00Z',
    isArchived: false,
    isFork: false,
    homepage: null,
    branches: ['main', 'release/v2.3'],
  };

  const commits: CommitRecord[] = [
    {
      sha: '9a4f12c8e7b31029a8f12c8e7b31029a8f12c8e7',
      shortSha: '9a4f12c',
      message: 'feat(telemetry): add LatencyPanel component and summary endpoint',
      authorName: 'Maya Lin',
      authorLogin: 'mayalin',
      authorAvatar: null,
      date: '2026-12-01T15:22:00Z',
      htmlUrl: 'https://github.com/acme-infra/pulse-gateway',
    },
    {
      sha: '7c21d4b9f0e112347c21d4b9f0e112347c21d4b9',
      shortSha: '7c21d4b',
      message: 'fix(rate-limit): record throttled 429 events in telemetry ring buffer',
      authorName: 'Devon Brooks',
      authorLogin: 'dbrooks',
      authorAvatar: null,
      date: '2026-11-29T11:10:00Z',
      htmlUrl: 'https://github.com/acme-infra/pulse-gateway',
    },
    {
      sha: '5e88a1f3c2d456785e88a1f3c2d456785e88a1f3',
      shortSha: '5e88a1f',
      message: 'test(auth): add jwtVerifier export verification test',
      authorName: 'Priya Nair',
      authorLogin: 'pnair',
      authorAvatar: null,
      date: '2026-11-27T17:45:00Z',
      htmlUrl: 'https://github.com/acme-infra/pulse-gateway',
    },
    {
      sha: '4b19e7a2d1c987654b19e7a2d1c987654b19e7a2',
      shortSha: '4b19e7a',
      message: 'refactor(api): extract RoutePolicy zod schema into shared validation',
      authorName: 'Maya Lin',
      authorLogin: 'mayalin',
      authorAvatar: null,
      date: '2026-11-25T09:30:00Z',
      htmlUrl: 'https://github.com/acme-infra/pulse-gateway',
    },
    {
      sha: '3a02c8f1b5e432103a02c8f1b5e432103a02c8f1',
      shortSha: '3a02c8f',
      message: 'chore(db): add route_policies initial SQL migration',
      authorName: 'Tomasz Kowalski',
      authorLogin: 'tkowalski',
      authorAvatar: null,
      date: '2026-11-22T14:05:00Z',
      htmlUrl: 'https://github.com/acme-infra/pulse-gateway',
    },
    {
      sha: '2f77b4d9a6c112232f77b4d9a6c112232f77b4d9',
      shortSha: '2f77b4d',
      message: 'feat(auth): enforce bearer JWT operator middleware on route mutations',
      authorName: 'Priya Nair',
      authorLogin: 'pnair',
      authorAvatar: null,
      date: '2026-11-19T16:18:00Z',
      htmlUrl: 'https://github.com/acme-infra/pulse-gateway',
    },
    {
      sha: '1d54a9e2c3f876541d54a9e2c3f876541d54a9e2',
      shortSha: '1d54a9e',
      message: 'docs: document Express API and PostgreSQL architecture in README',
      authorName: 'Devon Brooks',
      authorLogin: 'dbrooks',
      authorAvatar: null,
      date: '2026-11-16T08:50:00Z',
      htmlUrl: 'https://github.com/acme-infra/pulse-gateway',
    },
  ];

  const modifiedFilesRaw = [
    { filename: 'src/server/api/routesController.ts', additions: 42, deletions: 11 },
    { filename: 'src/server/api/routesController.ts', additions: 18, deletions: 6 },
    { filename: 'src/server/api/routesController.ts', additions: 9, deletions: 3 },
    { filename: 'src/shared/validation.ts', additions: 28, deletions: 4 },
    { filename: 'src/shared/validation.ts', additions: 14, deletions: 2 },
    { filename: 'src/server/services/rateLimiter.ts', additions: 24, deletions: 5 },
    { filename: 'src/server/services/rateLimiter.ts', additions: 11, deletions: 3 },
    { filename: 'src/client/App.tsx', additions: 19, deletions: 7 },
    { filename: 'src/auth/jwtVerifier.ts', additions: 15, deletions: 4 },
  ];

  return assembleAnalysisResult({
    id: `demo/acme-infra/pulse-gateway@${branch}`,
    mode: 'demo',
    metadata,
    rawTree,
    treeTruncated: false,
    githubLanguages: {
      TypeScript: 14820,
      CSS: 420,
      SQL: 185,
      Dockerfile: 96,
    },
    manifestContents,
    scannedSourceFiles,
    commitRecords: branch === 'main' ? commits : commits.slice(2),
    modifiedFilesRaw,
    sampledCommitDetailsCount: 6,
    warnings: [],
    largeFileLineThreshold: 400,
  });
}

export function getDemoAnalysis(): AnalysisResult {
  if (!cachedDemoAnalysis) {
    cachedDemoAnalysis = buildDemoAnalysisForBranch('main');
  }
  return cachedDemoAnalysis;
}

export function getDemoComparisonBranchAnalysis(): AnalysisResult {
  if (!cachedDemoBranchAnalysis) {
    cachedDemoBranchAnalysis = buildDemoAnalysisForBranch('release/v2.3');
  }
  return cachedDemoBranchAnalysis;
}
