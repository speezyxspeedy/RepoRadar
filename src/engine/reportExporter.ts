import { AnalysisResult } from '../types/analysis';

export function buildJsonReport(analysis: AnalysisResult): string {
  const payload = {
    generator: 'RepoRadar',
    mode: analysis.mode,
    analyzedAt: analysis.analyzedAt,
    repository: {
      fullName: analysis.metadata.fullName,
      url: analysis.metadata.htmlUrl,
      description: analysis.metadata.description,
      defaultBranch: analysis.metadata.defaultBranch,
      analyzedBranch: analysis.metadata.analyzedBranch,
      stars: analysis.metadata.stars,
      forks: analysis.metadata.forks,
      license: analysis.metadata.license,
      topics: analysis.metadata.topics,
    },
    fileStatistics: {
      totalFiles: analysis.xray.totalFiles,
      totalDirectories: analysis.xray.totalDirectories,
      scannedSourceFiles: analysis.xray.scannedSourceFiles,
      maxDepth: analysis.xray.maxDepth,
      treeTruncated: analysis.xray.treeTruncated,
      hasReadme: analysis.xray.hasReadme,
      readmePath: analysis.xray.readmePath,
      packageManagers: analysis.xray.packageManagers,
      frameworks: analysis.xray.frameworks,
      configFiles: analysis.xray.configFiles,
    },
    languages: {
      source: analysis.xray.languagesSource,
      breakdown: analysis.xray.languages,
    },
    dependencies: {
      nodeCount: analysis.dependencies.nodes.length,
      internalEdgeCount: analysis.dependencies.edges.length,
      totalImportsParsed: analysis.dependencies.totalImportsParsed,
      externalImportsCount: analysis.dependencies.externalImportsCount,
      circularDependencies: analysis.dependencies.circularDependencies,
      topExternalPackages: analysis.dependencies.externalPackageCounts.slice(0, 20),
      edges: analysis.dependencies.edges.map((e) => ({
        source: e.source,
        target: e.target,
        specifier: e.rawSpecifier,
        line: e.line,
        kind: e.kind,
      })),
    },
    hotspots: analysis.hotspots,
    technicalDebt: {
      totalFindings: analysis.debt.totalFindings,
      bySeverity: analysis.debt.bySeverity,
      byCategory: analysis.debt.byCategory,
      findings: analysis.debt.findings,
    },
    architecture: analysis.architecture.map((layer) => ({
      layer: layer.name,
      detected: layer.detected,
      confidence: layer.confidence,
      matchedFileCount: layer.matchedFiles.length,
      evidence: layer.evidence,
    })),
    healthScore: analysis.health,
    commitInsights: {
      available: analysis.commits.available,
      unavailableReason: analysis.commits.unavailableReason,
      totalFetched: analysis.commits.totalFetched,
      contributors: analysis.commits.contributors.slice(0, 15),
      mostModifiedFiles: analysis.commits.mostModifiedFiles,
      recentCommits: analysis.commits.commits.slice(0, 20),
    },
    warnings: analysis.warnings,
  };

  return JSON.stringify(payload, null, 2);
}

export function buildMarkdownReport(analysis: AnalysisResult): string {
  const { metadata, xray, dependencies, hotspots, debt, architecture, health, commits } =
    analysis;

  const lines: string[] = [];
  lines.push(`# RepoRadar Technical Intelligence Report: ${metadata.fullName}`);
  lines.push('');
  if (analysis.mode === 'demo') {
    lines.push('> **DEMO MODE SNAPSHOT** — Generated from RepoRadar sample codebase data.');
    lines.push('');
  }
  lines.push(`- **Repository URL:** ${metadata.htmlUrl}`);
  lines.push(`- **Analyzed Branch:** \`${metadata.analyzedBranch}\` (default: \`${metadata.defaultBranch}\`)`);
  lines.push(`- **Analysis Timestamp:** ${analysis.analyzedAt}`);
  lines.push(`- **Description:** ${metadata.description || 'No description provided'}`);
  lines.push(`- **License:** ${metadata.license || 'Not detected'}`);
  lines.push(`- **Stars / Forks:** ${metadata.stars.toLocaleString()} / ${metadata.forks.toLocaleString()}`);
  lines.push('');

  lines.push('## 1. Repository Health Score');
  lines.push('');
  lines.push(`**Overall Heuristic Score:** **${health.overall} / 100** (Grade ${health.grade})`);
  lines.push('');
  lines.push(`_${health.disclaimer}_`);
  lines.push('');
  lines.push('| Category | Score | Weight | Formula |');
  lines.push('| --- | ---: | ---: | --- |');
  for (const cat of health.categories) {
    lines.push(
      `| ${cat.name} | ${cat.score}/100 | ${Math.round(cat.weight * 100)}% | ${cat.formula} |`
    );
  }
  lines.push('');

  lines.push('## 2. File Statistics & Language Breakdown');
  lines.push('');
  lines.push(`- **Total Files:** ${xray.totalFiles.toLocaleString()}`);
  lines.push(`- **Total Directories:** ${xray.totalDirectories.toLocaleString()}`);
  lines.push(`- **Deep-Scanned Source Files:** ${xray.scannedSourceFiles.toLocaleString()}`);
  lines.push(`- **Maximum Nesting Depth:** ${xray.maxDepth}`);
  lines.push(`- **README Available:** ${xray.hasReadme ? `Yes (\`${xray.readmePath}\`)` : 'No'}`);
  lines.push(
    `- **Package Managers:** ${xray.packageManagers.length > 0 ? xray.packageManagers.join(', ') : 'None detected'}`
  );
  lines.push(
    `- **Framework Indicators:** ${
      xray.frameworks.length > 0
        ? xray.frameworks.map((f) => `${f.name} (${f.evidence})`).join('; ')
        : 'None detected'
    }`
  );
  lines.push('');

  if (xray.languages.length > 0) {
    lines.push('| Language | Share | Files | Bytes |');
    lines.push('| --- | ---: | ---: | ---: |');
    for (const lang of xray.languages.slice(0, 12)) {
      lines.push(
        `| ${lang.language} | ${lang.percentage}% | ${lang.fileCount} | ${lang.bytes.toLocaleString()} |`
      );
    }
    lines.push('');
  }

  lines.push('## 3. Dependency Intelligence');
  lines.push('');
  lines.push(`- **Mapped File Nodes:** ${dependencies.nodes.length}`);
  lines.push(`- **Internal Import Edges:** ${dependencies.edges.length}`);
  lines.push(`- **External Import Statements:** ${dependencies.externalImportsCount}`);
  lines.push(`- **Circular Dependency Cycles:** ${dependencies.circularDependencies.length}`);
  lines.push('');

  if (dependencies.circularDependencies.length > 0) {
    lines.push('### Detected Circular Cycles');
    for (const cycle of dependencies.circularDependencies) {
      lines.push(`- \`${cycle.join(' → ')}\``);
    }
    lines.push('');
  }

  if (dependencies.externalPackageCounts.length > 0) {
    lines.push('### Top External Packages Referenced');
    for (const pkg of dependencies.externalPackageCounts.slice(0, 10)) {
      lines.push(`- \`${pkg.name}\`: ${pkg.count} import${pkg.count === 1 ? '' : 's'}`);
    }
    lines.push('');
  }

  lines.push('## 4. Top Code Hotspots');
  lines.push('');
  if (hotspots.length === 0) {
    lines.push('No files crossed hotspot thresholds.');
  } else {
    lines.push('| File | Hotspot Score | Size / Lines | In / Out Imports | Flagged Reasons |');
    lines.push('| --- | ---: | --- | --- | --- |');
    for (const h of hotspots.slice(0, 15)) {
      const sizeStr = h.lineCount > 0 ? `${h.lineCount} lines` : `${(h.size / 1024).toFixed(1)} KB`;
      const reasonStr = h.reasons.map((r) => `${r.label}: ${r.detail}`).join('; ');
      lines.push(
        `| \`${h.path}\` | ${h.score} | ${sizeStr} | ${h.inDegree} in / ${h.outDegree} out | ${reasonStr} |`
      );
    }
  }
  lines.push('');

  lines.push('## 5. Technical Debt Static-Analysis Summary');
  lines.push('');
  lines.push(
    `Total heuristic findings: **${debt.totalFindings}** (Critical: ${debt.bySeverity.Critical}, High: ${debt.bySeverity.High}, Medium: ${debt.bySeverity.Medium}, Low: ${debt.bySeverity.Low}, Informational: ${debt.bySeverity.Informational})`
  );
  lines.push('');
  if (debt.findings.length > 0) {
    lines.push('| Severity | Rule | Category | Location | Message |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const f of debt.findings.slice(0, 30)) {
      const loc = f.path ? `\`${f.path}${f.line ? `:${f.line}` : ''}\`` : 'Repository';
      lines.push(`| ${f.severity} | ${f.ruleId} | ${f.category} | ${loc} | ${f.message} |`);
    }
    lines.push('');
  }

  lines.push('## 6. Architecture Layer Evidence');
  lines.push('');
  for (const layer of architecture) {
    lines.push(`### ${layer.name} — ${layer.detected ? `Detected (${layer.confidence} confidence)` : 'Not Detected'}`);
    lines.push(layer.summary);
    if (layer.evidence.length > 0) {
      for (const ev of layer.evidence.slice(0, 5)) {
        lines.push(`- [${ev.kind}] \`${ev.source}\`: ${ev.detail}`);
      }
    }
    lines.push('');
  }

  lines.push('## 7. Commit Intelligence');
  lines.push('');
  if (!commits.available) {
    lines.push(`Commit history unavailable: ${commits.unavailableReason || 'No commits fetched.'}`);
  } else {
    lines.push(`- **Recent Commits Analyzed:** ${commits.totalFetched}`);
    lines.push(`- **Unique Contributors:** ${commits.contributors.length}`);
    lines.push('');
    if (commits.contributors.length > 0) {
      lines.push('### Top Contributors');
      for (const c of commits.contributors.slice(0, 8)) {
        lines.push(`- ${c.name}${c.login ? ` (@${c.login})` : ''}: ${c.commits} commits (${c.percentage}%)`);
      }
      lines.push('');
    }
    if (commits.mostModifiedFiles.length > 0) {
      lines.push(`### Most Frequently Modified Files (across ${commits.sampledCommitDetailsCount} sampled commits)`);
      for (const mf of commits.mostModifiedFiles.slice(0, 10)) {
        lines.push(`- \`${mf.path}\`: ${mf.modifications} changes (+${mf.additions} / -${mf.deletions})`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
