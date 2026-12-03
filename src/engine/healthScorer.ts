import {
  ArchitectureLayer,
  DependencyGraphData,
  HealthCategoryScore,
  HealthScoreReport,
  RawTreeItem,
  RepositoryXRay,
  TechnicalDebtSummary,
} from '../types/analysis';

function clamp(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function scoreToGrade(score: number): string {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B+';
  if (score >= 70) return 'B';
  if (score >= 60) return 'C+';
  if (score >= 50) return 'C';
  return 'D';
}

/**
 * Transparent, deterministic 0–100 structural health score across 6 categories.
 * Every category documents its exact scoring formula, positives, and deductions.
 */
export function calculateHealthScore(
  allTreeItems: RawTreeItem[],
  xray: RepositoryXRay,
  graph: DependencyGraphData,
  debt: TechnicalDebtSummary,
  architecture: ArchitectureLayer[]
): HealthScoreReport {
  const blobPaths = allTreeItems.filter((i) => i.type === 'blob').map((i) => i.path);
  const rootFiles = blobPaths.filter((p) => !p.includes('/')).length;
  const hasSrcLikeDir = blobPaths.some((p) =>
    /^(src|lib|app|packages|pkg|cmd|internal)\//i.test(p)
  );

  // 1. Project Organization (15%)
  let orgScore = 70;
  const orgPos: string[] = [];
  const orgDed: string[] = [];
  if (hasSrcLikeDir) {
    orgScore += 20;
    orgPos.push('Structured source directory detected (src/lib/app/packages).');
  } else {
    orgDed.push('No conventional top-level source directory (e.g., src/, lib/, app/).');
  }
  if (xray.maxDepth <= 6) {
    orgScore += 10;
    orgPos.push(`Balanced directory nesting (max depth ${xray.maxDepth}).`);
  } else if (xray.maxDepth >= 9) {
    const pen = Math.min(25, (xray.maxDepth - 7) * 6);
    orgScore -= pen;
    orgDed.push(`Deep directory nesting (max depth ${xray.maxDepth}, -${pen} pts).`);
  }
  if (rootFiles > 22) {
    orgScore -= 12;
    orgDed.push(`High root directory clutter (${rootFiles} files at root, -12 pts).`);
  }
  orgScore = clamp(orgScore);

  // 2. Documentation (15%)
  let docScore = 20;
  const docPos: string[] = [];
  const docDed: string[] = [];
  if (xray.hasReadme) {
    docScore += 50;
    docPos.push(`README present (${xray.readmePath}).`);
  } else {
    docDed.push('Missing root README file (-50 pts potential).');
  }
  if (xray.hasLicense) {
    docScore += 15;
    docPos.push('Root LICENSE file present.');
  } else {
    docDed.push('No root LICENSE file detected.');
  }
  const hasDocsOrChangelog = blobPaths.some((p) =>
    /(^|\/)(docs\/|contributing\.md|changelog\.md)/i.test(p)
  );
  if (hasDocsOrChangelog) {
    docScore += 15;
    docPos.push('Additional documentation (docs/, CONTRIBUTING, or CHANGELOG) detected.');
  } else {
    docDed.push('No supplementary docs/, CHANGELOG, or CONTRIBUTING files found.');
  }
  docScore = clamp(docScore);

  // 3. Dependency Complexity (20%)
  let depScore = 92;
  const depPos: string[] = [];
  const depDed: string[] = [];
  const cycles = graph.circularDependencies.length;
  if (cycles === 0) {
    depScore += 8;
    depPos.push('Zero circular internal import cycles detected among scanned files.');
  } else {
    const pen = Math.min(35, cycles * 12);
    depScore -= pen;
    depDed.push(`${cycles} circular dependency cycle${cycles === 1 ? '' : 's'} detected (-${pen} pts).`);
  }
  const avgOut =
    graph.nodes.length > 0 ? graph.edges.length / graph.nodes.length : 0;
  if (avgOut <= 3.5) {
    depPos.push(`Moderate average internal fan-out (${avgOut.toFixed(1)} imports/file).`);
  } else {
    const pen = Math.min(25, Math.round((avgOut - 3.5) * 6));
    depScore -= pen;
    depDed.push(`Elevated average internal coupling (${avgOut.toFixed(1)} imports/file, -${pen} pts).`);
  }
  const maxOut = graph.nodes.reduce((m, n) => Math.max(m, n.outDegree), 0);
  if (maxOut >= 10) {
    depScore -= 12;
    depDed.push(`At least one file imports ${maxOut} internal modules (-12 pts).`);
  }
  depScore = clamp(depScore);

  // 4. Static-Analysis Findings (20%)
  let staticScore = 100;
  const staticPos: string[] = [];
  const staticDed: string[] = [];
  const { Critical, High, Medium, Low } = debt.bySeverity;
  const penalty = Critical * 18 + High * 9 + Medium * 4 + Math.min(18, Low * 1.5);
  staticScore = clamp(100 - penalty);
  if (Critical === 0 && High === 0) {
    staticPos.push('No Critical or High static-analysis flags in scanned source files.');
  }
  if (High > 0) staticDed.push(`${High} High-severity finding${High === 1 ? '' : 's'} (-${High * 9} pts).`);
  if (Medium > 0) staticDed.push(`${Medium} Medium-severity finding${Medium === 1 ? '' : 's'} (-${Medium * 4} pts).`);
  if (Low > 0) staticDed.push(`${Low} Low-severity finding${Low === 1 ? '' : 's'} (-${Math.min(18, Math.round(Low * 1.5))} pts).`);

  // 5. Test Presence (15%)
  const testLayer = architecture.find((l) => l.id === 'tests');
  const testFileCount = testLayer?.matchedFiles.length ?? 0;
  let testScore = 25;
  const testPos: string[] = [];
  const testDed: string[] = [];
  if (testLayer?.detected) {
    if (testFileCount >= 5) {
      testScore = 95;
      testPos.push(`${testFileCount}+ test files detected across the repository.`);
    } else if (testFileCount >= 1) {
      testScore = 75;
      testPos.push(`${testFileCount} test file${testFileCount === 1 ? '' : 's'} detected.`);
    } else {
      testScore = 60;
      testPos.push('Test runner dependency configured in manifest.');
      testDed.push('Few or no test files matched standard naming conventions.');
    }
  } else {
    testDed.push('No test files or test runner dependencies detected.');
  }
  testScore = clamp(testScore);

  // 6. Configuration Quality (15%)
  let cfgScore = 40;
  const cfgPos: string[] = [];
  const cfgDed: string[] = [];
  const baseNames = new Set(blobPaths.map((p) => (p.split('/').pop() || '').toLowerCase()));
  const hasCI = blobPaths.some((p) => p.startsWith('.github/workflows/'));
  const hasGitignore = baseNames.has('.gitignore');
  const hasTypeConfig =
    baseNames.has('tsconfig.json') ||
    baseNames.has('pyproject.toml') ||
    baseNames.has('cargo.toml') ||
    baseNames.has('go.mod');
  const hasLintOrFormat = Array.from(baseNames).some(
    (n) =>
      n.includes('eslint') ||
      n.includes('prettier') ||
      n.includes('biome') ||
      n === '.editorconfig' ||
      n === 'ruff.toml'
  );

  if (hasGitignore) {
    cfgScore += 15;
    cfgPos.push('.gitignore present.');
  } else {
    cfgDed.push('Missing .gitignore.');
  }
  if (hasTypeConfig) {
    cfgScore += 15;
    cfgPos.push('Structured project/compiler manifest present.');
  }
  if (hasLintOrFormat) {
    cfgScore += 15;
    cfgPos.push('Linter or code formatter configuration detected.');
  } else {
    cfgDed.push('No linter or formatter configuration detected.');
  }
  if (hasCI) {
    cfgScore += 15;
    cfgPos.push('GitHub Actions CI workflow detected (.github/workflows/).');
  } else {
    cfgDed.push('No CI workflow detected under .github/workflows/.');
  }
  cfgScore = clamp(cfgScore);

  const categories: HealthCategoryScore[] = [
    {
      id: 'organization',
      name: 'Project Organization',
      score: orgScore,
      weight: 0.15,
      formula: 'Base 70 + 20 (structured src/lib dir) + 10 (depth ≤ 6) − penalties for depth ≥ 9 or > 22 root files',
      positives: orgPos,
      deductions: orgDed,
    },
    {
      id: 'documentation',
      name: 'Documentation',
      score: docScore,
      weight: 0.15,
      formula: 'Base 20 + 50 (README) + 15 (LICENSE) + 15 (docs/, CHANGELOG, or CONTRIBUTING)',
      positives: docPos,
      deductions: docDed,
    },
    {
      id: 'dependencies',
      name: 'Dependency Complexity',
      score: depScore,
      weight: 0.2,
      formula: 'Base 92 + 8 (0 cycles) − 12/cycle − coupling penalties when avg fan-out > 3.5 or max fan-out ≥ 10',
      positives: depPos,
      deductions: depDed,
    },
    {
      id: 'static-analysis',
      name: 'Static-Analysis Signals',
      score: staticScore,
      weight: 0.2,
      formula: '100 − (18×Critical + 9×High + 4×Medium + min(18, 1.5×Low)) across scanned source files',
      positives: staticPos,
      deductions: staticDed,
    },
    {
      id: 'tests',
      name: 'Test Presence',
      score: testScore,
      weight: 0.15,
      formula: '95 (≥5 test files), 75 (1–4 test files), 60 (test dependency only), 25 (none detected)',
      positives: testPos,
      deductions: testDed,
    },
    {
      id: 'configuration',
      name: 'Configuration Quality',
      score: cfgScore,
      weight: 0.15,
      formula: 'Base 40 + 15 (.gitignore) + 15 (project manifest) + 15 (lint/format config) + 15 (CI workflow)',
      positives: cfgPos,
      deductions: cfgDed,
    },
  ];

  const overall = clamp(
    categories.reduce((sum, c) => sum + c.score * c.weight, 0)
  );

  return {
    overall,
    grade: scoreToGrade(overall),
    disclaimer:
      'This 0–100 score is a transparent structural heuristic derived from static file inspection, manifest presence, and parsed import graphs. It highlights maintainability signals and is not an objective measure of software correctness or engineering quality.',
    categories,
  };
}
