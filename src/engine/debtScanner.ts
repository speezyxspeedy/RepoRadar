import {
  DebtCategory,
  DebtFinding,
  DebtSeverity,
  RawTreeItem,
  RepositoryXRay,
  ScannedSourceFile,
  TechnicalDebtSummary,
} from '../types/analysis';

const SEVERITY_ORDER: Record<DebtSeverity, number> = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
  Informational: 4,
};

function normalizeLineForDup(line: string): string {
  return line.replace(/\/\/.*$/, '').replace(/\s+/g, ' ').trim();
}

export function scanTechnicalDebt(
  allTreeItems: RawTreeItem[],
  xray: RepositoryXRay,
  sourceFiles: Record<string, ScannedSourceFile>,
  largeFileLineThreshold: number
): TechnicalDebtSummary {
  const findings: DebtFinding[] = [];
  let idCounter = 1;
  const nextId = () => `TD-${String(idCounter++).padStart(4, '0')}`;

  // 1. Repository-level documentation & configuration checks
  if (!xray.hasReadme) {
    findings.push({
      id: nextId(),
      ruleId: 'DOC-001',
      category: 'Missing Documentation',
      severity: 'High',
      path: null,
      line: null,
      message: 'No root README file detected.',
      rationale:
        'A root README helps engineers understand setup steps, architecture, and contribution workflows.',
    });
  }

  if (!xray.hasLicense) {
    findings.push({
      id: nextId(),
      ruleId: 'DOC-002',
      category: 'Missing Documentation',
      severity: 'Informational',
      path: null,
      line: null,
      message: 'No root LICENSE file detected in repository tree.',
      rationale: 'Explicit licensing clarifies permitted usage and redistribution terms.',
    });
  }

  const allPathsLower = new Set(
    allTreeItems.filter((i) => i.type === 'blob').map((i) => i.path.toLowerCase())
  );
  const baseNames = new Set(
    allTreeItems
      .filter((i) => i.type === 'blob')
      .map((i) => (i.path.split('/').pop() || '').toLowerCase())
  );

  if (!baseNames.has('.gitignore')) {
    findings.push({
      id: nextId(),
      ruleId: 'CFG-001',
      category: 'Missing Configuration',
      severity: 'Low',
      path: null,
      line: null,
      message: 'No .gitignore file found at repository root.',
      rationale: 'Without .gitignore, build artifacts or local environment files can be accidentally committed.',
    });
  }

  const hasJsTs = xray.languages.some(
    (l) => l.language === 'TypeScript' || l.language === 'JavaScript'
  );
  if (hasJsTs && baseNames.has('package.json')) {
    const hasLinter = Array.from(baseNames).some(
      (name) =>
        name.startsWith('.eslintrc') ||
        name.startsWith('eslint.config') ||
        name === 'biome.json' ||
        name === 'biome.jsonc'
    );
    if (!hasLinter) {
      findings.push({
        id: nextId(),
        ruleId: 'CFG-002',
        category: 'Missing Configuration',
        severity: 'Informational',
        path: 'package.json',
        line: null,
        message: 'No ESLint or Biome configuration file detected.',
        rationale: 'Automated linting helps enforce consistent code style and catch common static mistakes.',
      });
    }

    const hasLockfile =
      baseNames.has('package-lock.json') ||
      baseNames.has('yarn.lock') ||
      baseNames.has('pnpm-lock.yaml') ||
      baseNames.has('bun.lockb') ||
      baseNames.has('bun.lock');
    if (!hasLockfile) {
      findings.push({
        id: nextId(),
        ruleId: 'CFG-003',
        category: 'Missing Configuration',
        severity: 'Low',
        path: 'package.json',
        line: null,
        message: 'No package lockfile detected (package-lock.json, yarn.lock, pnpm-lock.yaml, or bun.lock).',
        rationale: 'Lockfiles improve deterministic dependency installs across local and CI environments.',
      });
    }
  }

  const hasTests = Array.from(allPathsLower).some(
    (p) =>
      /\.(test|spec)\.(ts|tsx|js|jsx|py|go|rs)$/i.test(p) ||
      /(^|\/)(__tests__|tests?|spec|e2e)\//i.test(p) ||
      /(^|\/)test_[^/]+\.py$/i.test(p)
  );
  if (!hasTests && xray.totalFiles > 5) {
    findings.push({
      id: nextId(),
      ruleId: 'CFG-004',
      category: 'Missing Configuration',
      severity: 'Medium',
      path: null,
      line: null,
      message: 'No automated test files or test directories detected by standard naming conventions.',
      rationale: 'Automated tests reduce regression risk during refactoring and dependency updates.',
    });
  }

  // 2. Per-file static analysis on scanned source files
  const scannedList = Object.values(sourceFiles).filter((f) => !f.fetchFailed);
  // Track 6-line normalized blocks for duplicate code detection
  const blockOccurrences = new Map<
    string,
    { path: string; startLine: number; preview: string }[]
  >();

  for (const file of scannedList) {
    const trimmedContent = file.content.trim();
    if (trimmedContent.length === 0) {
      findings.push({
        id: nextId(),
        ruleId: 'EMPTY-001',
        category: 'Empty Source File',
        severity: 'Medium',
        path: file.path,
        line: 1,
        message: 'Source file is empty or contains only whitespace.',
        rationale: 'Unused placeholder files add noise to the codebase and module graph.',
      });
      continue;
    }

    const lines = file.content.split('\n');
    const isTestFile =
      /\.(test|spec)\.(ts|tsx|js|jsx|py)$/i.test(file.path) ||
      /(^|\/)(__tests__|tests?|spec)\//i.test(file.path);

    // Large file check
    if (lines.length >= largeFileLineThreshold) {
      const severity: DebtSeverity =
        lines.length >= largeFileLineThreshold * 2 ? 'High' : 'Medium';
      findings.push({
        id: nextId(),
        ruleId: 'SIZE-001',
        category: 'Large File',
        severity,
        path: file.path,
        line: 1,
        message: `File has ${lines.length.toLocaleString()} lines (threshold: ${largeFileLineThreshold}).`,
        rationale:
          'Very large source files often accumulate multiple responsibilities and are harder to review or isolate in tests.',
      });
    }

    let consoleCountInFile = 0;
    let firstConsoleLine = 0;
    let firstConsoleSnippet = '';

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const lineNum = i + 1;
      const snippet = rawLine.trim().slice(0, 120);

      // FIXME / XXX / HACK markers in comments
      if (/(?:\/\/|#|\/\*|\*)\s*(FIXME|XXX|HACK)\b[:\s-]*(.*)/i.test(rawLine)) {
        findings.push({
          id: nextId(),
          ruleId: 'CMT-002',
          category: 'FIXME',
          severity: 'Medium',
          path: file.path,
          line: lineNum,
          message: 'Explicit FIXME/HACK marker left in source comment.',
          snippet,
          rationale: 'Indicates known workaround or unfinished repair documented by authors.',
        });
      } else if (/(?:\/\/|#|\/\*|\*)\s*TODO\b[:\s-]*(.*)/i.test(rawLine)) {
        findings.push({
          id: nextId(),
          ruleId: 'CMT-001',
          category: 'TODO',
          severity: 'Low',
          path: file.path,
          line: lineNum,
          message: 'Deferred work marker (TODO) in source comment.',
          snippet,
          rationale: 'Tracks deferred implementation details or pending cleanup tasks.',
        });
      }

      // Active debug statements
      if (
        /\bdebugger\s*;?/.test(rawLine) ||
        /\bpdb\.set_trace\s*\(/.test(rawLine) ||
        /\bbreakpoint\s*\(\s*\)/.test(rawLine)
      ) {
        // Ignore if inside a comment line
        const trimmed = rawLine.trim();
        if (!trimmed.startsWith('//') && !trimmed.startsWith('#') && !trimmed.startsWith('*')) {
          findings.push({
            id: nextId(),
            ruleId: 'DBG-001',
            category: 'Debug Statement',
            severity: 'High',
            path: file.path,
            line: lineNum,
            message: 'Interactive debugger statement detected in source code.',
            snippet,
            rationale: 'Debugger breakpoints can halt runtime execution if left in production code.',
          });
        }
      }

      // Console logging in non-test JS/TS files
      if (!isTestFile && (file.language === 'TypeScript' || file.language === 'JavaScript')) {
        const trimmed = rawLine.trim();
        if (
          !trimmed.startsWith('//') &&
          !trimmed.startsWith('*') &&
          /\bconsole\.(log|debug|trace)\s*\(/.test(rawLine)
        ) {
          consoleCountInFile += 1;
          if (consoleCountInFile === 1) {
            firstConsoleLine = lineNum;
            firstConsoleSnippet = snippet;
          }
        }
      }
    }

    if (consoleCountInFile > 0) {
      findings.push({
        id: nextId(),
        ruleId: 'LOG-001',
        category: 'Console Logging',
        severity: consoleCountInFile >= 5 ? 'Medium' : 'Low',
        path: file.path,
        line: firstConsoleLine,
        message:
          consoleCountInFile === 1
            ? 'Direct console.log/debug call found in source file.'
            : `${consoleCountInFile} direct console.log/debug calls found in this file.`,
        snippet: firstConsoleSnippet,
        rationale:
          'Heuristic signal: ad-hoc console calls can be intentional in CLI tools, or leftover diagnostics in library/app code.',
      });
    }

    // Sliding-window duplicate block detection (6 consecutive non-empty normalized lines)
    if (!isTestFile && lines.length >= 10 && file.language !== 'CSS' && file.language !== 'SCSS') {
      const nonEmpty: { text: string; lineNum: number }[] = [];
      for (let i = 0; i < lines.length; i++) {
        const norm = normalizeLineForDup(lines[i]);
        if (norm.length > 0) {
          nonEmpty.push({ text: norm, lineNum: i + 1 });
        }
      }

      const WINDOW = 6;
      const seenInThisFile = new Set<string>();

      for (let i = 0; i <= nonEmpty.length - WINDOW; i++) {
        const slice = nonEmpty.slice(i, i + WINDOW);
        const texts = slice.map((s) => s.text);

        // Skip blocks dominated by import statements
        if (texts.some((l) => l.startsWith('import ') || l.startsWith('from '))) continue;

        const substantialLines = texts.filter(
          (l) => l.length >= 14 && !/^[\s{}()[\],;]+$/.test(l)
        );
        const totalChars = texts.reduce((sum, l) => sum + l.length, 0);

        if (substantialLines.length < 4 || totalChars < 130) continue;

        const key = texts.join('\n');
        if (seenInThisFile.has(key)) continue;
        seenInThisFile.add(key);

        if (!blockOccurrences.has(key)) {
          blockOccurrences.set(key, []);
        }
        blockOccurrences.get(key)!.push({
          path: file.path,
          startLine: slice[0].lineNum,
          preview: texts[0].slice(0, 100),
        });
      }
    }
  }

  // Emit deduplicated cross-file duplication findings (cap at 15)
  const reportedDupPairs = new Set<string>();
  let dupCount = 0;
  for (const occurrences of blockOccurrences.values()) {
    if (dupCount >= 15) break;
    const uniqueFiles = Array.from(new Map(occurrences.map((o) => [o.path, o])).values());
    if (uniqueFiles.length >= 2) {
      const pairKey = uniqueFiles
        .map((u) => u.path)
        .sort()
        .join('|');
      if (reportedDupPairs.has(pairKey)) continue;
      reportedDupPairs.add(pairKey);
      dupCount += 1;

      const primary = uniqueFiles[0];
      const others = uniqueFiles
        .slice(1, 3)
        .map((o) => `${o.path}:${o.startLine}`)
        .join(', ');

      findings.push({
        id: nextId(),
        ruleId: 'DUP-001',
        category: 'Potential Duplication',
        severity: 'Medium',
        path: primary.path,
        line: primary.startLine,
        message: `6+ line code block appears similarly in ${others}.`,
        snippet: primary.preview,
        rationale:
          'Repeated logic blocks across files may benefit from a shared helper if they represent the same domain concern.',
      });
    }
  }

  // Sort by severity then file path
  findings.sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      (a.path || '').localeCompare(b.path || '') ||
      (a.line || 0) - (b.line || 0)
  );

  const bySeverity: Record<DebtSeverity, number> = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
    Informational: 0,
  };

  const byCategory: Record<DebtCategory, number> = {
    TODO: 0,
    FIXME: 0,
    'Debug Statement': 0,
    'Console Logging': 0,
    'Empty Source File': 0,
    'Missing Documentation': 0,
    'Large File': 0,
    'Potential Duplication': 0,
    'Missing Configuration': 0,
  };

  for (const f of findings) {
    bySeverity[f.severity] += 1;
    byCategory[f.category] += 1;
  }

  return {
    totalFindings: findings.length,
    bySeverity,
    byCategory,
    findings,
    scannedFileCount: scannedList.length,
  };
}
