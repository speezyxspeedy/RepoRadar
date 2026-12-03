import {
  ArchitectureEvidence,
  ArchitectureLayer,
  ArchitectureLayerId,
  DependencyGraphData,
  RawTreeItem,
  RepositoryXRay,
} from '../types/analysis';

interface LayerSpec {
  id: ArchitectureLayerId;
  name: string;
  pathPatterns: RegExp[];
  depPackages: string[];
  summaryWhenFound: string;
  summaryWhenAbsent: string;
}

const LAYER_SPECS: LayerSpec[] = [
  {
    id: 'frontend',
    name: 'Frontend / UI Layer',
    pathPatterns: [
      /(^|\/)(components?|pages?|views?|screens?|layouts?|ui|frontend|client)\//i,
      /\.(tsx|jsx|vue|svelte)$/i,
      /(^|\/)index\.html$/i,
    ],
    depPackages: [
      'react',
      'react-dom',
      'vue',
      'svelte',
      'next',
      'nuxt',
      '@angular/core',
      'solid-js',
      'tailwindcss',
      'astro',
    ],
    summaryWhenFound: 'Client-side user interface modules, templates, or frontend framework bindings.',
    summaryWhenAbsent: 'No frontend UI files or client framework dependencies detected.',
  },
  {
    id: 'backend',
    name: 'Backend / Server Runtime',
    pathPatterns: [
      /(^|\/)(server|backend|workers?|jobs?|services?|controllers?|middleware)\//i,
      /(^|\/)(server|wsgi|asgi|manage)\.(ts|js|py|go)$/i,
    ],
    depPackages: [
      'express',
      'fastify',
      'hono',
      'koa',
      '@nestjs/core',
      'fastapi',
      'flask',
      'django',
      'uvicorn',
      'gunicorn',
      'celery',
    ],
    summaryWhenFound: 'Server-side runtime, request processing services, or background worker modules.',
    summaryWhenAbsent: 'No server runtime entry points or backend framework packages detected.',
  },
  {
    id: 'api',
    name: 'API & Routing Layer',
    pathPatterns: [
      /(^|\/)(api|routes?|routers?|endpoints?|graphql|trpc|rpc|webhooks?)\//i,
      /(^|\/)(routes?|router|api|openapi|swagger)\.(ts|js|py|yaml|yml|json)$/i,
    ],
    depPackages: [
      'graphql',
      '@apollo/server',
      '@trpc/server',
      'swagger-ui-express',
      'axios',
      '@tanstack/react-query',
    ],
    summaryWhenFound: 'HTTP route handlers, REST/GraphQL/RPC interfaces, or API schema contracts.',
    summaryWhenAbsent: 'No dedicated API routing layer or endpoint modules detected.',
  },
  {
    id: 'database',
    name: 'Database & Persistence Integrations',
    pathPatterns: [
      /(^|\/)(db|database|prisma|drizzle|migrations?|models?|schemas?|repositories|seeds?)\//i,
      /\.sql$/i,
      /schema\.prisma$/i,
    ],
    depPackages: [
      'pg',
      'postgres',
      'mysql2',
      'sqlite3',
      'better-sqlite3',
      'prisma',
      '@prisma/client',
      'drizzle-orm',
      'mongoose',
      'mongodb',
      'typeorm',
      'sequelize',
      'knex',
      'redis',
      'ioredis',
      '@supabase/supabase-js',
      'firebase',
      'firebase-admin',
      'sqlalchemy',
      'psycopg2',
      'pymongo',
      'alembic',
    ],
    summaryWhenFound: 'Explicit persistence adapters, ORM schemas, SQL migrations, or database drivers.',
    summaryWhenAbsent: 'No database drivers, ORM schemas, or persistence modules detected.',
  },
  {
    id: 'authentication',
    name: 'Authentication & Access Control',
    pathPatterns: [
      /(^|\/)(auth|authentication|oauth|jwt|session|rbac|permissions?|guards?)\//i,
      /(^|\/)(auth|oauth|jwt|passport|session|middleware\.auth)\.(ts|js|py)$/i,
    ],
    depPackages: [
      'passport',
      'jsonwebtoken',
      'jose',
      'bcrypt',
      'bcryptjs',
      'argon2',
      'next-auth',
      '@auth/core',
      '@clerk/nextjs',
      '@clerk/clerk-react',
      'auth0',
      'lucia',
      'pyjwt',
      'passlib',
    ],
    summaryWhenFound: 'Authentication flows, token verification, session management, or access guards.',
    summaryWhenAbsent: 'No authentication libraries or auth-specific modules detected.',
  },
  {
    id: 'utilities',
    name: 'Shared Utilities & Core Libraries',
    pathPatterns: [
      /(^|\/)(utils?|helpers?|lib|shared|common|core|hooks?|types?|constants?)\//i,
      /(util|helper|format|validate|types)\.(ts|js|py)$/i,
    ],
    depPackages: [],
    summaryWhenFound: 'Reusable helper functions, domain types, hooks, and shared library utilities.',
    summaryWhenAbsent: 'No dedicated utility or shared helper directories detected.',
  },
  {
    id: 'tests',
    name: 'Automated Testing & Verification',
    pathPatterns: [
      /(^|\/)(__tests__|tests?|spec|e2e|cypress|playwright)\//i,
      /\.(test|spec)\.(ts|tsx|js|jsx|py|go|rs)$/i,
      /(^|\/)test_[^/]+\.py$/i,
    ],
    depPackages: [
      'jest',
      'vitest',
      'mocha',
      'chai',
      '@testing-library/react',
      '@playwright/test',
      'cypress',
      'pytest',
      'supertest',
    ],
    summaryWhenFound: 'Unit, integration, or end-to-end test suites and test runner tooling.',
    summaryWhenAbsent: 'No test suites or testing framework dependencies detected.',
  },
  {
    id: 'configuration',
    name: 'Build, Tooling & Configuration',
    pathPatterns: [
      /(^|\/)\.github\/workflows\//i,
      /(^|\/)(config|configs)\//i,
      /(^|\/)(package\.json|tsconfig.*\.json|vite\.config\..*|next\.config\..*|pyproject\.toml|dockerfile|docker-compose\.ya?ml|cargo\.toml|go\.mod)$/i,
    ],
    depPackages: ['vite', 'webpack', 'esbuild', 'rollup', 'turbo', 'typescript', 'eslint'],
    summaryWhenFound: 'Build pipeline manifests, compiler configuration, container specs, and CI workflows.',
    summaryWhenAbsent: 'Minimal build or repository configuration files detected.',
  },
];

/**
 * Infers repository architecture layers strictly from verified evidence
 * (real paths, manifest dependencies, and parsed imports).
 * Never claims an integration without listing concrete evidence.
 */
export function inferArchitectureLayers(
  allTreeItems: RawTreeItem[],
  xray: RepositoryXRay,
  graph: DependencyGraphData
): ArchitectureLayer[] {
  const blobPaths = allTreeItems.filter((i) => i.type === 'blob').map((i) => i.path);
  const allManifestDeps = new Set([
    ...xray.manifestDependencies.map((d) => d.toLowerCase()),
    ...xray.manifestDevDependencies.map((d) => d.toLowerCase()),
  ]);
  const externalImportCounts = new Map(
    graph.externalPackageCounts.map((e) => [e.name.toLowerCase(), e.count])
  );

  return LAYER_SPECS.map((spec) => {
    const matchedFiles: string[] = [];
    const evidence: ArchitectureEvidence[] = [];

    for (const path of blobPaths) {
      if (spec.pathPatterns.some((re) => re.test(path))) {
        matchedFiles.push(path);
      }
    }

    if (matchedFiles.length > 0) {
      const sample = matchedFiles.slice(0, 4);
      for (const filePath of sample) {
        evidence.push({
          kind: spec.id === 'configuration' ? 'config' : 'path',
          source: filePath,
          detail: `File path matches ${spec.name.toLowerCase()} convention`,
        });
      }
    }

    const matchedDeps: string[] = [];
    for (const pkg of spec.depPackages) {
      if (allManifestDeps.has(pkg)) {
        matchedDeps.push(pkg);
        evidence.push({
          kind: 'dependency',
          source: pkg,
          detail: 'Declared in repository dependency manifest',
        });
      }
      const importCount = externalImportCounts.get(pkg);
      if (importCount && importCount > 0) {
        evidence.push({
          kind: 'import',
          source: pkg,
          detail: `Imported directly in ${importCount} scanned source file${importCount === 1 ? '' : 's'}`,
        });
      }
    }

    const detected = evidence.length > 0;
    let confidence: ArchitectureLayer['confidence'] = 'None';
    if (detected) {
      const distinctKinds = new Set(evidence.map((e) => e.kind)).size;
      if (distinctKinds >= 2 || matchedFiles.length >= 4 || matchedDeps.length >= 2) {
        confidence = 'High';
      } else if (matchedFiles.length >= 2 || matchedDeps.length >= 1) {
        confidence = 'Medium';
      } else {
        confidence = 'Low';
      }
    }

    return {
      id: spec.id,
      name: spec.name,
      detected,
      confidence,
      summary: detected ? spec.summaryWhenFound : spec.summaryWhenAbsent,
      matchedFiles: matchedFiles.slice(0, 25),
      evidence: evidence.slice(0, 12),
    };
  });
}
