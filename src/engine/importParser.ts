import { ParsedImport, ScannedSourceFile } from '../types/analysis';

const RESOLVE_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.mts',
  '.cts',
  '.py',
  '.css',
  '.scss',
  '.json',
];

function dirname(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx === -1 ? '' : filePath.slice(0, idx);
}

function normalizePosixPath(baseDir: string, relativePath: string): string {
  const combined = baseDir ? `${baseDir}/${relativePath}` : relativePath;
  const parts = combined.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

/**
 * Resolves a JS/TS/CSS import specifier strictly against the real repository file set.
 * Never invents targets that do not exist in `repoPaths`.
 */
function resolveJsOrCssTarget(
  sourcePath: string,
  specifier: string,
  repoPaths: Set<string>
): { resolvedTarget: string | null; isExternal: boolean } {
  const cleaned = specifier.split('?')[0].split('#')[0].trim();
  if (!cleaned) return { resolvedTarget: null, isExternal: false };

  let candidateBase: string | null = null;

  if (cleaned.startsWith('./') || cleaned.startsWith('../')) {
    candidateBase = normalizePosixPath(dirname(sourcePath), cleaned);
  } else if (cleaned.startsWith('@/') || cleaned.startsWith('~/')) {
    const stripped = cleaned.slice(2);
    // Try src/<path> first, then root <path>
    const srcCandidate = tryResolveCandidates(`src/${stripped}`, repoPaths);
    if (srcCandidate) return { resolvedTarget: srcCandidate, isExternal: false };
    const rootCandidate = tryResolveCandidates(stripped, repoPaths);
    if (rootCandidate) return { resolvedTarget: rootCandidate, isExternal: false };
    return { resolvedTarget: null, isExternal: false };
  } else if (cleaned.startsWith('/')) {
    candidateBase = cleaned.replace(/^\/+/, '');
  } else {
    // External package (e.g., react, express, @xyflow/react)
    return { resolvedTarget: null, isExternal: true };
  }

  const found = tryResolveCandidates(candidateBase, repoPaths);
  return { resolvedTarget: found, isExternal: false };
}

function tryResolveCandidates(basePath: string, repoPaths: Set<string>): string | null {
  if (repoPaths.has(basePath)) return basePath;

  // Handle TypeScript ESM `.js` -> `.ts` / `.tsx` mapping
  if (/\.(m|c)?js$/i.test(basePath)) {
    const stem = basePath.replace(/\.(m|c)?js$/i, '');
    for (const ext of ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx']) {
      if (repoPaths.has(`${stem}${ext}`)) return `${stem}${ext}`;
    }
  }

  for (const ext of RESOLVE_EXTENSIONS) {
    if (repoPaths.has(`${basePath}${ext}`)) return `${basePath}${ext}`;
  }

  for (const idxFile of [
    'index.ts',
    'index.tsx',
    'index.js',
    'index.jsx',
    'index.mjs',
    'index.css',
  ]) {
    const idxCandidate = basePath ? `${basePath}/${idxFile}` : idxFile;
    if (repoPaths.has(idxCandidate)) return idxCandidate;
  }

  return null;
}

function resolvePythonTarget(
  sourcePath: string,
  moduleSpec: string,
  repoPaths: Set<string>
): { resolvedTarget: string | null; isExternal: boolean } {
  const trimmed = moduleSpec.trim();
  if (!trimmed) return { resolvedTarget: null, isExternal: false };

  // Relative python import: `.foo`, `..bar.baz`, `.`
  if (trimmed.startsWith('.')) {
    let dots = 0;
    while (dots < trimmed.length && trimmed[dots] === '.') dots++;
    const rest = trimmed.slice(dots).replace(/\./g, '/');

    let baseDir = dirname(sourcePath);
    for (let i = 1; i < dots; i++) {
      baseDir = dirname(baseDir);
    }

    const candidate = rest ? (baseDir ? `${baseDir}/${rest}` : rest) : baseDir;
    if (repoPaths.has(`${candidate}.py`)) return { resolvedTarget: `${candidate}.py`, isExternal: false };
    if (repoPaths.has(`${candidate}/__init__.py`)) {
      return { resolvedTarget: `${candidate}/__init__.py`, isExternal: false };
    }
    return { resolvedTarget: null, isExternal: false };
  }

  // Absolute import: check if matching local module exists in repo root or src/
  const asPath = trimmed.replace(/\./g, '/');
  for (const prefix of ['', 'src/', 'app/']) {
    const p1 = `${prefix}${asPath}.py`;
    const p2 = `${prefix}${asPath}/__init__.py`;
    if (repoPaths.has(p1)) return { resolvedTarget: p1, isExternal: false };
    if (repoPaths.has(p2)) return { resolvedTarget: p2, isExternal: false };
  }

  // Try matching top-level package prefix if moduleSpec has submodule (e.g. `myapp.utils.helpers`)
  const parts = trimmed.split('.');
  if (parts.length > 1) {
    const parentPath = parts.slice(0, -1).join('/');
    for (const prefix of ['', 'src/', 'app/']) {
      if (repoPaths.has(`${prefix}${parentPath}.py`)) {
        return { resolvedTarget: `${prefix}${parentPath}.py`, isExternal: false };
      }
      if (repoPaths.has(`${prefix}${parentPath}/__init__.py`)) {
        return { resolvedTarget: `${prefix}${parentPath}/__init__.py`, isExternal: false };
      }
    }
  }

  return { resolvedTarget: null, isExternal: true };
}

/**
 * Replaces JS/TS/CSS block comments with spaces while preserving newlines
 * so line numbers stay 100% accurate and commented-out imports are ignored.
 */
function stripBlockCommentsPreserveLines(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));
}

function stripLineComment(line: string, lang: 'js' | 'py' | 'css'): string {
  if (lang === 'py') {
    const idx = findUnquotedIndex(line, '#');
    return idx === -1 ? line : line.slice(0, idx);
  }
  if (lang === 'js') {
    const idx = findUnquotedDoubleSlash(line);
    return idx === -1 ? line : line.slice(0, idx);
  }
  return line;
}

function findUnquotedIndex(line: string, char: string): number {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === '\\') {
        i++;
        continue;
      }
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === '`') {
      quote = c;
    } else if (c === char) {
      return i;
    }
  }
  return -1;
}

function findUnquotedDoubleSlash(line: string): number {
  let quote: string | null = null;
  for (let i = 0; i < line.length - 1; i++) {
    const c = line[i];
    if (quote) {
      if (c === '\\') {
        i++;
        continue;
      }
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === '`') {
      quote = c;
    } else if (c === '/' && line[i + 1] === '/') {
      return i;
    }
  }
  return -1;
}

export interface FileParseOutput {
  imports: ParsedImport[];
  exports: string[];
}

export function parseSourceFileImports(
  file: ScannedSourceFile,
  repoPaths: Set<string>
): FileParseOutput {
  const ext = file.extension.toLowerCase();
  const imports: ParsedImport[] = [];
  const exportsList = new Set<string>();

  try {
    if (['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs'].includes(ext)) {
      const cleaned = stripBlockCommentsPreserveLines(file.content);
      const lines = cleaned.split('\n');

      // Handle multi-line ES imports & re-exports via full-file regex with accurate line calculation
      const multiLinePatterns: { re: RegExp; kind: ParsedImport['kind'] }[] = [
        {
          re: /\bimport\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"\n]+)['"]/g,
          kind: 'es-import',
        },
        {
          re: /\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|\{[\s\S]*?\})\s+from\s+['"]([^'"\n]+)['"]/g,
          kind: 'es-export',
        },
      ];

      // Strip single-line comments per line while keeping newlines intact
      const strippedCode = lines.map((l) => stripLineComment(l, 'js')).join('\n');
      const seenKeys = new Set<string>();

      const getLineNumber = (offset: number): number => {
        let count = 1;
        for (let i = 0; i < offset; i++) {
          if (strippedCode.charCodeAt(i) === 10) count++;
        }
        return count;
      };

      for (const { re, kind } of multiLinePatterns) {
        let match: RegExpExecArray | null;
        while ((match = re.exec(strippedCode)) !== null) {
          const spec = match[1].trim();
          const line = getLineNumber(match.index);
          const key = `${line}:${spec}:${kind}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);

          const { resolvedTarget, isExternal } = resolveJsOrCssTarget(
            file.path,
            spec,
            repoPaths
          );
          if (resolvedTarget === file.path) continue;

          imports.push({
            sourcePath: file.path,
            rawSpecifier: spec,
            resolvedTarget,
            isExternal,
            line,
            kind,
          });
        }
      }

      // Line-by-line require(), dynamic import(), and export names
      for (let i = 0; i < lines.length; i++) {
        const lineText = stripLineComment(lines[i], 'js');
        const lineNum = i + 1;

        const reqRe = /\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g;
        let m: RegExpExecArray | null;
        while ((m = reqRe.exec(lineText)) !== null) {
          const spec = m[1].trim();
          const { resolvedTarget, isExternal } = resolveJsOrCssTarget(file.path, spec, repoPaths);
          if (resolvedTarget === file.path) continue;
          imports.push({
            sourcePath: file.path,
            rawSpecifier: spec,
            resolvedTarget,
            isExternal,
            line: lineNum,
            kind: 'commonjs',
          });
        }

        const dynRe = /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g;
        while ((m = dynRe.exec(lineText)) !== null) {
          const spec = m[1].trim();
          const { resolvedTarget, isExternal } = resolveJsOrCssTarget(file.path, spec, repoPaths);
          if (resolvedTarget === file.path) continue;
          imports.push({
            sourcePath: file.path,
            rawSpecifier: spec,
            resolvedTarget,
            isExternal,
            line: lineNum,
            kind: 'dynamic',
          });
        }

        // Export declarations
        const exportDecl = lineText.match(
          /\bexport\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/
        );
        if (exportDecl) {
          exportsList.add(exportDecl[1]);
        } else if (/\bexport\s+default\b/.test(lineText)) {
          exportsList.add('default');
        }
      }
    } else if (ext === 'py') {
      const lines = file.content.split('\n');
      let inTripleQuote: string | null = null;

      for (let i = 0; i < lines.length; i++) {
        const rawLine = lines[i];
        const trimmed = rawLine.trim();

        // Simple docstring toggle tracking
        if (inTripleQuote) {
          if (trimmed.includes(inTripleQuote)) {
            inTripleQuote = null;
          }
          continue;
        }
        if (trimmed.startsWith('"""') || trimmed.startsWith("'''")) {
          const delim = trimmed.slice(0, 3);
          const rest = trimmed.slice(3);
          if (!rest.includes(delim)) {
            inTripleQuote = delim;
          }
          continue;
        }

        const line = stripLineComment(rawLine, 'py').trim();
        const lineNum = i + 1;

        const fromMatch = line.match(/^from\s+(\.+[A-Za-z0-9_.]*|[A-Za-z0-9_.]+)\s+import\s+(.+)$/);
        if (fromMatch) {
          const baseMod = fromMatch[1];
          const importedNames = fromMatch[2]
            .replace(/[()]/g, '')
            .split(',')
            .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
            .filter(Boolean);

          const directResolve = resolvePythonTarget(file.path, baseMod, repoPaths);
          if (directResolve.resolvedTarget && directResolve.resolvedTarget !== file.path) {
            imports.push({
              sourcePath: file.path,
              rawSpecifier: baseMod,
              resolvedTarget: directResolve.resolvedTarget,
              isExternal: false,
              line: lineNum,
              kind: 'python',
            });
          } else {
            // Try resolving `from . import submodule`
            let resolvedAny = false;
            for (const sym of importedNames) {
              if (sym === '*') continue;
              const combined = baseMod.endsWith('.') ? `${baseMod}${sym}` : `${baseMod}.${sym}`;
              const subResolve = resolvePythonTarget(file.path, combined, repoPaths);
              if (subResolve.resolvedTarget && subResolve.resolvedTarget !== file.path) {
                resolvedAny = true;
                imports.push({
                  sourcePath: file.path,
                  rawSpecifier: `${baseMod} (${sym})`,
                  resolvedTarget: subResolve.resolvedTarget,
                  isExternal: false,
                  line: lineNum,
                  kind: 'python',
                });
              }
            }
            if (!resolvedAny) {
              imports.push({
                sourcePath: file.path,
                rawSpecifier: baseMod,
                resolvedTarget: null,
                isExternal: directResolve.isExternal,
                line: lineNum,
                kind: 'python',
              });
            }
          }
          continue;
        }

        const importMatch = line.match(/^import\s+([A-Za-z0-9_.,\s]+)$/);
        if (importMatch) {
          const mods = importMatch[1]
            .split(',')
            .map((m) => m.trim().split(/\s+as\s+/)[0].trim())
            .filter(Boolean);
          for (const mod of mods) {
            const { resolvedTarget, isExternal } = resolvePythonTarget(file.path, mod, repoPaths);
            if (resolvedTarget === file.path) continue;
            imports.push({
              sourcePath: file.path,
              rawSpecifier: mod,
              resolvedTarget,
              isExternal,
              line: lineNum,
              kind: 'python',
            });
          }
        }

        const pyDef = line.match(/^(?:async\s+)?(?:def|class)\s+([A-Za-z_][\w]*)/);
        if (pyDef && !pyDef[1].startsWith('_')) {
          exportsList.add(pyDef[1]);
        }
      }
    } else if (ext === 'css' || ext === 'scss') {
      const cleaned = stripBlockCommentsPreserveLines(file.content);
      const lines = cleaned.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineNum = i + 1;
        const cssRe = /@(?:import|use|forward)\s+(?:url\(\s*)?['"]([^'"\n]+)['"]\s*\)?/g;
        let m: RegExpExecArray | null;
        while ((m = cssRe.exec(line)) !== null) {
          const spec = m[1].trim();
          if (/^https?:\/\//i.test(spec)) continue;
          const { resolvedTarget, isExternal } = resolveJsOrCssTarget(file.path, spec, repoPaths);
          if (resolvedTarget === file.path) continue;
          imports.push({
            sourcePath: file.path,
            rawSpecifier: spec,
            resolvedTarget,
            isExternal,
            line: lineNum,
            kind: 'css',
          });
        }
      }
    }
  } catch {
    // Never crash because a single file cannot be parsed
  }

  return {
    imports,
    exports: Array.from(exportsList),
  };
}

export function extractExternalPackageName(specifier: string): string {
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split('/')[0].split('.')[0];
}
