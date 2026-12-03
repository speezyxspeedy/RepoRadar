import {
  DependencyEdge,
  DependencyGraphData,
  DependencyNode,
  DependencyNodeRole,
  ParsedImport,
  RawTreeItem,
  ScannedSourceFile,
} from '../types/analysis';
import {
  extractExternalPackageName,
  parseSourceFileImports,
} from './importParser';
import { detectLanguageFromPath } from './languageDetector';
import { isConfigFile } from './repoScanner';

function classifyNodeRole(
  filePath: string,
  externalImports: string[]
): DependencyNodeRole {
  const lower = filePath.toLowerCase();
  const base = lower.split('/').pop() || '';
  const ext = base.includes('.') ? base.split('.').pop() || '' : '';

  if (
    /\.(test|spec)\.(ts|tsx|js|jsx|py)$/i.test(lower) ||
    /(^|\/)(__tests__|tests?|spec|e2e)\//i.test(lower)
  ) {
    return 'test';
  }

  if (ext === 'css' || ext === 'scss' || ext === 'sass' || ext === 'less') {
    return 'style';
  }

  if (
    isConfigFile(filePath) ||
    /(^|\/)(config|configs|settings)\//i.test(lower) ||
    /\.config\.(ts|js|mjs|cjs)$/i.test(lower)
  ) {
    return 'config';
  }

  if (
    /^(src\/)?(main|index|app|server|cli|entry|wsgi|asgi)\.(ts|tsx|js|jsx|py)$/i.test(lower) ||
    base === 'main.tsx' ||
    base === 'main.ts' ||
    base === 'server.ts' ||
    base === 'server.js' ||
    base === 'app.py' ||
    base === 'manage.py'
  ) {
    return 'entry';
  }

  if (
    /(^|\/)(utils?|helpers?|lib|shared|common|types?|constants?|hooks?)\//i.test(lower) ||
    /(util|helper|format|validate|types|constants)\.(ts|js|py)$/i.test(base)
  ) {
    return 'utility';
  }

  const extSet = new Set(externalImports.map((s) => extractExternalPackageName(s)));

  if (
    /(^|\/)(server|backend|api|routes?|controllers?|services?|middleware|models?|db|database|repositories|auth)\//i.test(
      lower
    ) ||
    extSet.has('express') ||
    extSet.has('fastify') ||
    extSet.has('hono') ||
    extSet.has('fastapi') ||
    extSet.has('flask') ||
    extSet.has('django') ||
    extSet.has('pg') ||
    extSet.has('prisma') ||
    extSet.has('@prisma/client') ||
    extSet.has('drizzle-orm') ||
    extSet.has('mongoose') ||
    extSet.has('sqlalchemy')
  ) {
    return 'backend';
  }

  if (
    ext === 'tsx' ||
    ext === 'jsx' ||
    ext === 'vue' ||
    ext === 'svelte' ||
    /(^|\/)(components?|pages?|views?|screens?|layouts?|ui|frontend|client|store|context)\//i.test(
      lower
    ) ||
    extSet.has('react') ||
    extSet.has('react-dom') ||
    extSet.has('vue') ||
    extSet.has('svelte') ||
    extSet.has('next')
  ) {
    return 'frontend';
  }

  return 'other';
}

function detectCycles(
  nodeIds: string[],
  edges: DependencyEdge[]
): string[][] {
  const adj = new Map<string, string[]>();
  for (const id of nodeIds) adj.set(id, []);
  for (const edge of edges) {
    adj.get(edge.source)?.push(edge.target);
  }

  const visited = new Set<string>();
  const inStack = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const seenSignatures = new Set<string>();

  const dfs = (u: string) => {
    visited.add(u);
    inStack.add(u);
    stack.push(u);

    const neighbors = adj.get(u) || [];
    for (const v of neighbors) {
      if (cycles.length >= 12) return;
      if (!visited.has(v)) {
        dfs(v);
      } else if (inStack.has(v)) {
        const startIdx = stack.indexOf(v);
        if (startIdx !== -1) {
          const cycle = [...stack.slice(startIdx), v];
          const minNode = [...cycle.slice(0, -1)].sort()[0];
          const sig = `${minNode}:${cycle.length}:${[...cycle.slice(0, -1)].sort().join('|')}`;
          if (!seenSignatures.has(sig)) {
            seenSignatures.add(sig);
            cycles.push(cycle);
          }
        }
      }
    }

    stack.pop();
    inStack.delete(u);
  };

  for (const id of nodeIds) {
    if (!visited.has(id)) {
      dfs(id);
    }
  }

  return cycles;
}

const ROLE_COLUMN_ORDER: Record<DependencyNodeRole, number> = {
  entry: 0,
  frontend: 1,
  backend: 2,
  utility: 3,
  style: 4,
  config: 4,
  other: 3,
  test: 5,
};

function assignLayeredPositions(nodes: DependencyNode[]): void {
  const columns = new Map<number, DependencyNode[]>();
  for (const node of nodes) {
    const col = ROLE_COLUMN_ORDER[node.role] ?? 3;
    if (!columns.has(col)) columns.set(col, []);
    columns.get(col)!.push(node);
  }

  const sortedColKeys = Array.from(columns.keys()).sort((a, b) => a - b);
  const colSpacing = 310;
  const rowSpacing = 98;

  sortedColKeys.forEach((colKey, visualColIdx) => {
    const colNodes = columns.get(colKey)!;
    // Sort by connectivity (inDegree + outDegree desc), then alphabetically
    colNodes.sort(
      (a, b) =>
        b.inDegree + b.outDegree - (a.inDegree + a.outDegree) ||
        a.path.localeCompare(b.path)
    );
    const totalHeight = colNodes.length * rowSpacing;
    const startY = -totalHeight / 2;
    colNodes.forEach((node, rowIdx) => {
      node.x = visualColIdx * colSpacing;
      node.y = Math.round(startY + rowIdx * rowSpacing);
    });
  });
}

export function buildDependencyGraph(
  allTreeItems: RawTreeItem[],
  sourceFiles: Record<string, ScannedSourceFile>
): {
  graph: DependencyGraphData;
  allImports: ParsedImport[];
} {
  const repoPaths = new Set(
    allTreeItems.filter((i) => i.type === 'blob').map((i) => i.path)
  );
  const sizeByPath = new Map<string, number>();
  for (const item of allTreeItems) {
    if (item.type === 'blob') sizeByPath.set(item.path, item.size ?? 0);
  }

  const allImports: ParsedImport[] = [];
  const nodeMap = new Map<string, DependencyNode>();
  const edgeMap = new Map<string, DependencyEdge>();
  const externalPkgMap = new Map<string, number>();
  const unparsedFiles: string[] = [];

  // Create nodes for all scanned source files
  for (const file of Object.values(sourceFiles)) {
    if (file.fetchFailed) {
      unparsedFiles.push(file.path);
      continue;
    }

    const parsed = parseSourceFileImports(file, repoPaths);
    const externalImports: string[] = [];

    for (const imp of parsed.imports) {
      allImports.push(imp);

      if (imp.isExternal) {
        const pkg = extractExternalPackageName(imp.rawSpecifier);
        if (pkg) {
          externalImports.push(imp.rawSpecifier);
          externalPkgMap.set(pkg, (externalPkgMap.get(pkg) || 0) + 1);
        }
      } else if (imp.resolvedTarget) {
        const edgeId = `${file.path}->${imp.resolvedTarget}`;
        if (!edgeMap.has(edgeId)) {
          edgeMap.set(edgeId, {
            id: edgeId,
            source: file.path,
            target: imp.resolvedTarget,
            rawSpecifier: imp.rawSpecifier,
            line: imp.line,
            kind: imp.kind,
          });
        }
      }
    }

    const role = classifyNodeRole(file.path, externalImports);
    const label = file.path.split('/').pop() || file.path;

    nodeMap.set(file.path, {
      id: file.path,
      label,
      path: file.path,
      role,
      language: file.language,
      size: file.size,
      lineCount: file.lineCount,
      inDegree: 0,
      outDegree: 0,
      externalImports: Array.from(new Set(externalImports)),
      exports: parsed.exports,
      x: 0,
      y: 0,
    });
  }

  // Ensure any resolved target file that exists in the repo (even if not in the top N scanned files) gets a node
  for (const edge of edgeMap.values()) {
    if (!nodeMap.has(edge.target)) {
      const label = edge.target.split('/').pop() || edge.target;
      nodeMap.set(edge.target, {
        id: edge.target,
        label,
        path: edge.target,
        role: classifyNodeRole(edge.target, []),
        language: detectLanguageFromPath(edge.target),
        size: sizeByPath.get(edge.target) ?? 0,
        lineCount: 0,
        inDegree: 0,
        outDegree: 0,
        externalImports: [],
        exports: [],
        x: 0,
        y: 0,
      });
    }
  }

  // Compute accurate inDegree & outDegree from real edges
  const edges = Array.from(edgeMap.values());
  for (const edge of edges) {
    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (src) src.outDegree += 1;
    if (tgt) tgt.inDegree += 1;
  }

  const nodes = Array.from(nodeMap.values());
  assignLayeredPositions(nodes);

  const circularDependencies = detectCycles(
    nodes.map((n) => n.id),
    edges
  );

  const externalPackageCounts = Array.from(externalPkgMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    graph: {
      nodes,
      edges,
      externalPackageCounts,
      circularDependencies,
      unparsedFiles,
      totalImportsParsed: allImports.length,
      internalImportsCount: edges.length,
      externalImportsCount: allImports.filter((i) => i.isExternal).length,
    },
    allImports,
  };
}
