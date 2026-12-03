export type NavigationTab =
  | 'overview'
  | 'explorer'
  | 'dependencies'
  | 'hotspots'
  | 'debt'
  | 'commits'
  | 'architecture'
  | 'compare'
  | 'reports'
  | 'settings';

export interface ParsedGitHubUrl {
  owner: string;
  repo: string;
  branch?: string;
  canonicalUrl: string;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  resetAt: number; // epoch ms
  lastUpdated: number;
}

export interface RepoMetadata {
  owner: string;
  name: string;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  defaultBranch: string;
  analyzedBranch: string;
  stars: number;
  forks: number;
  openIssues: number;
  watchers: number;
  sizeKb: number;
  license: string | null;
  topics: string[];
  createdAt: string;
  updatedAt: string;
  pushedAt: string;
  isArchived: boolean;
  isFork: boolean;
  homepage: string | null;
  branches: string[];
}

export interface RawTreeItem {
  path: string;
  mode: string;
  type: 'blob' | 'tree';
  sha: string;
  size?: number;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  size: number;
  sha: string;
  depth: number;
  extension: string;
  language: string;
  children?: FileTreeNode[];
  scanned?: boolean;
  lineCount?: number;
}

export interface ScannedSourceFile {
  path: string;
  sha: string;
  size: number;
  language: string;
  extension: string;
  depth: number;
  content: string;
  lineCount: number;
  fetchFailed?: boolean;
}

export interface LanguageStat {
  language: string;
  bytes: number;
  fileCount: number;
  percentage: number;
  color: string;
}

export interface RepositoryXRay {
  totalFiles: number;
  totalDirectories: number;
  scannedSourceFiles: number;
  maxDepth: number;
  treeTruncated: boolean;
  hasReadme: boolean;
  readmePath: string | null;
  hasLicense: boolean;
  configFiles: string[];
  packageManagers: string[];
  frameworks: { name: string; evidence: string }[];
  languages: LanguageStat[];
  languagesSource: 'github-api' | 'file-extension-fallback' | 'demo';
  manifestDependencies: string[];
  manifestDevDependencies: string[];
}

export type DependencyNodeRole =
  | 'entry'
  | 'frontend'
  | 'backend'
  | 'utility'
  | 'config'
  | 'test'
  | 'style'
  | 'other';

export interface ParsedImport {
  sourcePath: string;
  rawSpecifier: string;
  resolvedTarget: string | null;
  isExternal: boolean;
  line: number;
  kind: 'es-import' | 'es-export' | 'commonjs' | 'dynamic' | 'python' | 'css';
}

export interface DependencyNode {
  id: string; // file path
  label: string;
  path: string;
  role: DependencyNodeRole;
  language: string;
  size: number;
  lineCount: number;
  inDegree: number;
  outDegree: number;
  externalImports: string[];
  exports: string[];
  x: number;
  y: number;
}

export interface DependencyEdge {
  id: string;
  source: string;
  target: string;
  rawSpecifier: string;
  line: number;
  kind: ParsedImport['kind'];
}

export interface DependencyGraphData {
  nodes: DependencyNode[];
  edges: DependencyEdge[];
  externalPackageCounts: { name: string; count: number }[];
  circularDependencies: string[][];
  unparsedFiles: string[];
  totalImportsParsed: number;
  internalImportsCount: number;
  externalImportsCount: number;
}

export type HotspotReasonType =
  | 'large-file'
  | 'high-fan-in'
  | 'high-fan-out'
  | 'deep-nesting'
  | 'frequent-commits';

export interface HotspotReason {
  type: HotspotReasonType;
  label: string;
  detail: string;
}

export interface CodeHotspot {
  path: string;
  language: string;
  size: number;
  lineCount: number;
  depth: number;
  inDegree: number;
  outDegree: number;
  commitTouchCount: number;
  score: number; // 0-100 relative hotspot severity
  reasons: HotspotReason[];
}

export type DebtSeverity = 'Critical' | 'High' | 'Medium' | 'Low' | 'Informational';

export type DebtCategory =
  | 'TODO'
  | 'FIXME'
  | 'Debug Statement'
  | 'Console Logging'
  | 'Empty Source File'
  | 'Missing Documentation'
  | 'Large File'
  | 'Potential Duplication'
  | 'Missing Configuration';

export interface DebtFinding {
  id: string;
  ruleId: string;
  category: DebtCategory;
  severity: DebtSeverity;
  path: string | null;
  line: number | null;
  message: string;
  snippet?: string;
  rationale: string;
}

export interface TechnicalDebtSummary {
  totalFindings: number;
  bySeverity: Record<DebtSeverity, number>;
  byCategory: Record<DebtCategory, number>;
  findings: DebtFinding[];
  scannedFileCount: number;
}

export interface CommitRecord {
  sha: string;
  shortSha: string;
  message: string;
  authorName: string;
  authorLogin: string | null;
  authorAvatar: string | null;
  date: string;
  htmlUrl: string;
}

export interface ContributorStat {
  name: string;
  login: string | null;
  commits: number;
  percentage: number;
  lastCommitDate: string;
}

export interface CommitFrequencyPoint {
  date: string; // YYYY-MM-DD
  count: number;
}

export interface ModifiedFileStat {
  path: string;
  modifications: number;
  additions: number;
  deletions: number;
}

export interface CommitIntelligence {
  available: boolean;
  unavailableReason?: string;
  totalFetched: number;
  commits: CommitRecord[];
  contributors: ContributorStat[];
  frequencyByDate: CommitFrequencyPoint[];
  mostModifiedFiles: ModifiedFileStat[];
  sampledCommitDetailsCount: number;
}

export type ArchitectureLayerId =
  | 'frontend'
  | 'backend'
  | 'api'
  | 'database'
  | 'authentication'
  | 'utilities'
  | 'tests'
  | 'configuration';

export interface ArchitectureEvidence {
  kind: 'path' | 'config' | 'import' | 'dependency';
  source: string;
  detail: string;
}

export interface ArchitectureLayer {
  id: ArchitectureLayerId;
  name: string;
  detected: boolean;
  confidence: 'High' | 'Medium' | 'Low' | 'None';
  summary: string;
  matchedFiles: string[];
  evidence: ArchitectureEvidence[];
}

export interface HealthCategoryScore {
  id: string;
  name: string;
  score: number; // 0-100
  weight: number; // e.g., 0.15
  formula: string;
  positives: string[];
  deductions: string[];
}

export interface HealthScoreReport {
  overall: number; // 0-100
  grade: string;
  disclaimer: string;
  categories: HealthCategoryScore[];
}

export interface AnalysisSettings {
  maxFilesToScan: number;
  maxCommitsToFetch: number;
  fetchConcurrency: number;
  largeFileLineThreshold: number;
  cacheTtlMinutes: number;
  enableCommitFileChurn: boolean;
}

export interface AnalysisProgress {
  stage:
    | 'validating'
    | 'metadata'
    | 'tree'
    | 'fetching-files'
    | 'parsing'
    | 'commits'
    | 'scoring'
    | 'complete';
  label: string;
  detail: string;
  percent: number;
}

export interface AnalysisResult {
  id: string; // owner/repo@branch
  mode: 'live' | 'demo';
  analyzedAt: string;
  warnings: string[];
  metadata: RepoMetadata;
  xray: RepositoryXRay;
  fileTree: FileTreeNode[];
  flatFiles: RawTreeItem[];
  sourceFiles: Record<string, ScannedSourceFile>;
  dependencies: DependencyGraphData;
  hotspots: CodeHotspot[];
  debt: TechnicalDebtSummary;
  commits: CommitIntelligence;
  architecture: ArchitectureLayer[];
  health: HealthScoreReport;
}

export interface StoredAnalysisSummary {
  id: string;
  fullName: string;
  branch: string;
  analyzedAt: string;
  healthScore: number;
  totalFiles: number;
  primaryLanguage: string;
  mode: 'live' | 'demo';
}

export interface ComparisonReport {
  leftLabel: string;
  rightLabel: string;
  leftId: string;
  rightId: string;
  addedFiles: string[];
  removedFiles: string[];
  modifiedFiles: string[];
  unchangedCount: number;
  dependencyDelta: {
    addedEdges: { source: string; target: string }[];
    removedEdges: { source: string; target: string }[];
    nodeCountDiff: number;
    edgeCountDiff: number;
    circularDiff: number;
  };
  debtDelta: {
    totalDiff: number;
    bySeverityDiff: Record<DebtSeverity, number>;
  };
  healthDelta: {
    overallDiff: number;
    categoryDiffs: { name: string; left: number; right: number; diff: number }[];
  };
}
