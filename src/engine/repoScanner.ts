import {
  FileTreeNode,
  RawTreeItem,
  RepositoryXRay,
  ScannedSourceFile,
} from '../types/analysis';
import {
  buildLanguageStats,
  detectLanguageFromPath,
  getExtension,
} from './languageDetector';

const IGNORED_PATH_PATTERNS = [
  /(^|\/)node_modules\//i,
  /(^|\/)\.git\//i,
  /(^|\/)(dist|build|out|\.next|\.nuxt|\.svelte-kit|coverage|__pycache__|\.venv|venv|target|vendor)\//i,
  /\.min\.(js|css)$/i,
  /\.map$/i,
  /\.d\.ts$/i,
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb|poetry\.lock|Cargo\.lock)$/i,
];

const SOURCE_EXTENSIONS = new Set([
  'ts',
  'tsx',
  'mts',
  'cts',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'py',
  'css',
  'scss',
]);

const CONFIG_FILENAMES = new Set([
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'vite.config.js',
  'vite.config.mjs',
  'next.config.js',
  'next.config.mjs',
  'next.config.ts',
  'nuxt.config.ts',
  'svelte.config.js',
  'angular.json',
  'webpack.config.js',
  'rollup.config.js',
  'eslint.config.js',
  'eslint.config.mjs',
  '.eslintrc',
  '.eslintrc.json',
  '.eslintrc.js',
  '.prettierrc',
  '.prettierrc.json',
  'prettier.config.js',
  'tailwind.config.js',
  'tailwind.config.ts',
  'postcss.config.js',
  'jest.config.js',
  'jest.config.ts',
  'vitest.config.ts',
  'vitest.config.js',
  'playwright.config.ts',
  'pyproject.toml',
  'requirements.txt',
  'setup.py',
  'pipfile',
  'cargo.toml',
  'go.mod',
  'pom.xml',
  'build.gradle',
  'composer.json',
  'gemfile',
  'dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  '.env.example',
  '.gitignore',
  '.editorconfig',
  'makefile',
  'turbo.json',
  'nx.json',
]);

export function shouldIgnoreSourcePath(path: string): boolean {
  return IGNORED_PATH_PATTERNS.some((re) => re.test(path));
}

export function isParsableSourceFile(path: string): boolean {
  if (shouldIgnoreSourcePath(path)) return false;
  const ext = getExtension(path);
  return SOURCE_EXTENSIONS.has(ext);
}

export function isConfigFile(path: string): boolean {
  const base = (path.split('/').pop() || '').toLowerCase();
  if (CONFIG_FILENAMES.has(base)) return true;
  if (base.startsWith('.github/workflows/') || path.includes('.github/workflows/')) return true;
  if (base.startsWith('tsconfig.') && base.endsWith('.json')) return true;
  return false;
}

/**
 * Selects high-signal files to fetch content for, keeping requests fast and bounded.
 * Prioritizes manifests, README, entry points, and source files in src/lib/app/api/server.
 */
export function selectFilesToScan(items: RawTreeItem[], maxSourceFiles: number): {
  manifestFiles: RawTreeItem[];
  sourceFiles: RawTreeItem[];
} {
  const blobs = items.filter((i) => i.type === 'blob');

  const manifestFiles: RawTreeItem[] = [];
  const sourceCandidates: { item: RawTreeItem; priority: number }[] = [];

  for (const item of blobs) {
    const lowerPath = item.path.toLowerCase();
    const base = lowerPath.split('/').pop() || '';
    const size = item.size ?? 0;

    // Key manifest & config files (cap size at 150KB)
    if (
      size <= 150_000 &&
      (base === 'package.json' ||
        base === 'pyproject.toml' ||
        base === 'requirements.txt' ||
        base === 'tsconfig.json' ||
        base === 'cargo.toml' ||
        base === 'go.mod' ||
        base === 'readme.md' ||
        base === 'readme.rst' ||
        base === 'dockerfile' ||
        base === 'docker-compose.yml' ||
        base === 'docker-compose.yaml')
    ) {
      // Prioritize root manifests first, up to 10 manifests
      if (item.path.split('/').length <= 2) {
        manifestFiles.push(item);
      }
    }

    if (isParsableSourceFile(item.path) && size <= 180_000) {
      let priority = 50;
      const depth = item.path.split('/').length;

      // Boost core application directories
      if (/^(src|app|lib|server|api|core|packages\/[^/]+\/src)\//i.test(item.path)) {
        priority += 40;
      }
      // Boost entry points
      if (/(^|\/)(index|main|app|server|cli|routes|router|__init__)\.(ts|tsx|js|jsx|py)$/i.test(item.path)) {
        priority += 25;
      }
      // Slightly deprioritize test/fixture/example/docs files so main architecture gets scanned first
      if (/(^|\/)(__tests__|tests?|spec|examples?|docs?|stories|fixtures|benchmarks?)\//i.test(item.path)) {
        priority -= 25;
      }
      if (/\.(test|spec|stories)\.(ts|tsx|js|jsx)$/i.test(item.path)) {
        priority -= 20;
      }
      // Prefer shallower source files slightly
      priority -= Math.min(15, depth * 2);

      sourceCandidates.push({ item, priority });
    }
  }

  sourceCandidates.sort((a, b) => b.priority - a.priority || a.item.path.localeCompare(b.item.path));

  return {
    manifestFiles: manifestFiles.slice(0, 12),
    sourceFiles: sourceCandidates.slice(0, maxSourceFiles).map((c) => c.item),
  };
}

export function buildFileTree(
  items: RawTreeItem[],
  scannedFiles: Record<string, ScannedSourceFile>
): FileTreeNode[] {
  const root: FileTreeNode[] = [];
  const dirMap = new Map<string, FileTreeNode>();

  const ensureDirectory = (dirPath: string): FileTreeNode => {
    const existing = dirMap.get(dirPath);
    if (existing) return existing;

    const parts = dirPath.split('/');
    const name = parts[parts.length - 1];
    const node: FileTreeNode = {
      name,
      path: dirPath,
      type: 'directory',
      size: 0,
      sha: '',
      depth: parts.length - 1,
      extension: '',
      language: 'Directory',
      children: [],
    };
    dirMap.set(dirPath, node);

    if (parts.length === 1) {
      root.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      const parent = ensureDirectory(parentPath);
      parent.children!.push(node);
    }
    return node;
  };

  for (const item of items) {
    if (item.type === 'tree') {
      const dir = ensureDirectory(item.path);
      dir.sha = item.sha;
      continue;
    }

    const parts = item.path.split('/');
    const name = parts[parts.length - 1];
    const scanned = scannedFiles[item.path];
    const fileNode: FileTreeNode = {
      name,
      path: item.path,
      type: 'file',
      size: item.size ?? scanned?.size ?? 0,
      sha: item.sha,
      depth: parts.length - 1,
      extension: getExtension(item.path),
      language: detectLanguageFromPath(item.path),
      scanned: Boolean(scanned),
      lineCount: scanned?.lineCount,
    };

    if (parts.length === 1) {
      root.push(fileNode);
    } else {
      const parent = ensureDirectory(parts.slice(0, -1).join('/'));
      parent.children!.push(fileNode);
    }
  }

  const sortAndComputeSizes = (nodes: FileTreeNode[]): number => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    let total = 0;
    for (const node of nodes) {
      if (node.type === 'directory' && node.children) {
        node.size = sortAndComputeSizes(node.children);
      }
      total += node.size;
    }
    return total;
  };

  sortAndComputeSizes(root);
  return root;
}

export function buildRepositoryXRay(
  items: RawTreeItem[],
  treeTruncated: boolean,
  githubLanguages: Record<string, number>,
  manifestContents: Record<string, string>,
  scannedFiles: Record<string, ScannedSourceFile>,
  isDemo = false
): RepositoryXRay {
  const blobs = items.filter((i) => i.type === 'blob');
  const dirs = items.filter((i) => i.type === 'tree');

  let maxDepth = 0;
  let readmePath: string | null = null;
  let hasLicense = false;
  const configFiles: string[] = [];

  for (const blob of blobs) {
    const depth = blob.path.split('/').length;
    if (depth > maxDepth) maxDepth = depth;

    const lower = blob.path.toLowerCase();
    const base = lower.split('/').pop() || '';
    if (!readmePath && /^readme(\.(md|mdx|rst|txt))?$/.test(base) && depth <= 2) {
      readmePath = blob.path;
    }
    if (/^license(\.(md|txt))?$/.test(base) && depth <= 2) {
      hasLicense = true;
    }
    if (isConfigFile(blob.path)) {
      configFiles.push(blob.path);
    }
  }

  // Package managers
  const packageManagers = new Set<string>();
  const allPathsLower = new Set(blobs.map((b) => b.path.toLowerCase()));
  const baseNames = new Set(blobs.map((b) => (b.path.split('/').pop() || '').toLowerCase()));

  if (baseNames.has('pnpm-lock.yaml') || baseNames.has('pnpm-workspace.yaml')) {
    packageManagers.add('pnpm');
  }
  if (baseNames.has('yarn.lock')) packageManagers.add('Yarn');
  if (baseNames.has('bun.lockb') || baseNames.has('bun.lock')) packageManagers.add('Bun');
  if (baseNames.has('package-lock.json')) packageManagers.add('npm');
  if (packageManagers.size === 0 && baseNames.has('package.json')) {
    packageManagers.add('npm / Node.js');
  }
  if (baseNames.has('poetry.lock')) packageManagers.add('Poetry');
  if (baseNames.has('uv.lock')) packageManagers.add('uv');
  if (baseNames.has('pipfile') || baseNames.has('pipfile.lock')) packageManagers.add('Pipenv');
  if (baseNames.has('requirements.txt') || baseNames.has('pyproject.toml') || baseNames.has('setup.py')) {
    if (!packageManagers.has('Poetry') && !packageManagers.has('uv')) {
      packageManagers.add('pip / Python');
    }
  }
  if (baseNames.has('cargo.toml')) packageManagers.add('Cargo');
  if (baseNames.has('go.mod')) packageManagers.add('Go Modules');
  if (baseNames.has('pom.xml')) packageManagers.add('Maven');
  if (baseNames.has('build.gradle') || baseNames.has('build.gradle.kts')) packageManagers.add('Gradle');
  if (baseNames.has('composer.json')) packageManagers.add('Composer');
  if (baseNames.has('gemfile')) packageManagers.add('Bundler');

  // Parse package.json dependencies & pyproject.toml
  const manifestDependencies: string[] = [];
  const manifestDevDependencies: string[] = [];
  const frameworks: { name: string; evidence: string }[] = [];
  const seenFrameworks = new Set<string>();

  const addFramework = (name: string, evidence: string) => {
    if (!seenFrameworks.has(name)) {
      seenFrameworks.add(name);
      frameworks.push({ name, evidence });
    }
  };

  for (const [path, content] of Object.entries(manifestContents)) {
    const base = (path.split('/').pop() || '').toLowerCase();
    if (base === 'package.json') {
      try {
        const pkg = JSON.parse(content) as {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
          peerDependencies?: Record<string, string>;
        };
        const deps = Object.keys(pkg.dependencies || {});
        const devDeps = Object.keys(pkg.devDependencies || {});
        const peerDeps = Object.keys(pkg.peerDependencies || {});
        manifestDependencies.push(...deps);
        manifestDevDependencies.push(...devDeps);

        const allDeps = new Set([...deps, ...devDeps, ...peerDeps]);
        const fwChecks: [string, string][] = [
          ['next', 'Next.js'],
          ['react', 'React'],
          ['vue', 'Vue'],
          ['nuxt', 'Nuxt'],
          ['svelte', 'Svelte'],
          ['@angular/core', 'Angular'],
          ['solid-js', 'SolidJS'],
          ['astro', 'Astro'],
          ['vite', 'Vite'],
          ['express', 'Express'],
          ['fastify', 'Fastify'],
          ['hono', 'Hono'],
          ['@nestjs/core', 'NestJS'],
          ['koa', 'Koa'],
          ['tailwindcss', 'Tailwind CSS'],
          ['prisma', 'Prisma'],
          ['@prisma/client', 'Prisma'],
          ['drizzle-orm', 'Drizzle ORM'],
          ['mongoose', 'Mongoose'],
          ['typeorm', 'TypeORM'],
          ['vitest', 'Vitest'],
          ['jest', 'Jest'],
          ['@playwright/test', 'Playwright'],
          ['cypress', 'Cypress'],
          ['typescript', 'TypeScript'],
          ['graphql', 'GraphQL'],
          ['trpc', 'tRPC'],
          ['@trpc/server', 'tRPC'],
        ];

        for (const [dep, label] of fwChecks) {
          if (allDeps.has(dep)) {
            addFramework(label, `${dep} in ${path}`);
          }
        }
      } catch {
        // Malformed JSON ignored safely
      }
    }

    if (base === 'pyproject.toml' || base === 'requirements.txt') {
      const lowerText = content.toLowerCase();
      const pyChecks: [RegExp, string][] = [
        [/\bfastapi\b/, 'FastAPI'],
        [/\bdjango\b/, 'Django'],
        [/\bflask\b/, 'Flask'],
        [/\bsqlalchemy\b/, 'SQLAlchemy'],
        [/\bpydantic\b/, 'Pydantic'],
        [/\bpytest\b/, 'pytest'],
        [/\bcelery\b/, 'Celery'],
        [/\btorch\b|\bpytorch\b/, 'PyTorch'],
        [/\bstreamlit\b/, 'Streamlit'],
      ];
      for (const [re, label] of pyChecks) {
        if (re.test(lowerText)) {
          addFramework(label, `referenced in ${path}`);
        }
      }
    }

    if (base === 'cargo.toml') {
      const lowerText = content.toLowerCase();
      if (/\bactix-web\b/.test(lowerText)) addFramework('Actix Web', path);
      if (/\baxum\b/.test(lowerText)) addFramework('Axum', path);
      if (/\btokio\b/.test(lowerText)) addFramework('Tokio', path);
      if (/\bserde\b/.test(lowerText)) addFramework('Serde', path);
    }

    if (base === 'go.mod') {
      if (content.includes('gin-gonic/gin')) addFramework('Gin', path);
      if (content.includes('labstack/echo')) addFramework('Echo', path);
      if (content.includes('gofiber/fiber')) addFramework('Fiber', path);
    }
  }

  // Config-file based framework indicators (strictly backed by actual files)
  if (allPathsLower.has('next.config.js') || allPathsLower.has('next.config.mjs') || allPathsLower.has('next.config.ts')) {
    addFramework('Next.js', 'next.config.* file present');
  }
  if (allPathsLower.has('vite.config.ts') || allPathsLower.has('vite.config.js')) {
    addFramework('Vite', 'vite.config.* file present');
  }
  if (allPathsLower.has('dockerfile') || allPathsLower.has('docker-compose.yml') || allPathsLower.has('docker-compose.yaml')) {
    addFramework('Docker', 'Dockerfile / docker-compose present');
  }

  const { stats: languages, source: languagesSource } = buildLanguageStats(
    githubLanguages,
    blobs,
    isDemo
  );

  return {
    totalFiles: blobs.length,
    totalDirectories: dirs.length,
    scannedSourceFiles: Object.keys(scannedFiles).length,
    maxDepth,
    treeTruncated,
    hasReadme: Boolean(readmePath),
    readmePath,
    hasLicense,
    configFiles: configFiles.sort(),
    packageManagers: Array.from(packageManagers),
    frameworks,
    languages,
    languagesSource,
    manifestDependencies: Array.from(new Set(manifestDependencies)).sort(),
    manifestDevDependencies: Array.from(new Set(manifestDevDependencies)).sort(),
  };
}
