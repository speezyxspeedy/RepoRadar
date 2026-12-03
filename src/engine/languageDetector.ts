import { LanguageStat, RawTreeItem } from '../types/analysis';

const EXTENSION_TO_LANGUAGE: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TypeScript',
  mts: 'TypeScript',
  cts: 'TypeScript',
  js: 'JavaScript',
  jsx: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  py: 'Python',
  pyi: 'Python',
  css: 'CSS',
  scss: 'SCSS',
  sass: 'SCSS',
  less: 'CSS',
  html: 'HTML',
  htm: 'HTML',
  json: 'JSON',
  yaml: 'YAML',
  yml: 'YAML',
  md: 'Markdown',
  mdx: 'Markdown',
  go: 'Go',
  rs: 'Rust',
  java: 'Java',
  kt: 'Kotlin',
  kts: 'Kotlin',
  rb: 'Ruby',
  php: 'PHP',
  cs: 'C#',
  cpp: 'C++',
  cc: 'C++',
  cxx: 'C++',
  c: 'C',
  h: 'C/C++ Header',
  hpp: 'C/C++ Header',
  swift: 'Swift',
  dart: 'Dart',
  vue: 'Vue',
  svelte: 'Svelte',
  sh: 'Shell',
  bash: 'Shell',
  zsh: 'Shell',
  sql: 'SQL',
  graphql: 'GraphQL',
  gql: 'GraphQL',
  toml: 'TOML',
  xml: 'XML',
  dockerfile: 'Dockerfile',
  tf: 'Terraform',
  proto: 'Protocol Buffers',
  r: 'R',
  lua: 'Lua',
  ex: 'Elixir',
  exs: 'Elixir',
};

const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: '#38bdf8',
  JavaScript: '#facc15',
  Python: '#4ade80',
  CSS: '#a78bfa',
  SCSS: '#c084fc',
  HTML: '#fb923c',
  Go: '#22d3ee',
  Rust: '#f97316',
  Java: '#f87171',
  Kotlin: '#818cf8',
  Ruby: '#fb7185',
  PHP: '#93c5fd',
  'C#': '#34d399',
  'C++': '#f472b6',
  C: '#94a3b8',
  Swift: '#fb7185',
  Vue: '#2dd4bf',
  Svelte: '#fb923c',
  Shell: '#a3e635',
  SQL: '#60a5fa',
  JSON: '#64748b',
  Markdown: '#9ca3af',
  YAML: '#cbd5e1',
  Dockerfile: '#06b6d4',
};

const FALLBACK_PALETTE = [
  '#8b5cf6',
  '#06b6d4',
  '#38bdf8',
  '#a78bfa',
  '#34d399',
  '#fbbf24',
  '#f472b6',
  '#94a3b8',
];

export function getExtension(filePath: string): string {
  const base = filePath.split('/').pop() || '';
  if (base.toLowerCase() === 'dockerfile' || base.toLowerCase().startsWith('dockerfile.')) {
    return 'dockerfile';
  }
  const lastDot = base.lastIndexOf('.');
  if (lastDot <= 0) return '';
  return base.slice(lastDot + 1).toLowerCase();
}

export function detectLanguageFromPath(filePath: string): string {
  const ext = getExtension(filePath);
  if (!ext) return 'Other';
  return EXTENSION_TO_LANGUAGE[ext] || ext.toUpperCase();
}

export function getLanguageColor(language: string, index = 0): string {
  return LANGUAGE_COLORS[language] || FALLBACK_PALETTE[index % FALLBACK_PALETTE.length];
}

export function buildLanguageStats(
  githubLanguages: Record<string, number>,
  blobs: RawTreeItem[],
  isDemo = false
): {
  stats: LanguageStat[];
  source: 'github-api' | 'file-extension-fallback' | 'demo';
} {
  const fileCountsByLang = new Map<string, number>();
  const fallbackBytesByLang = new Map<string, number>();

  for (const item of blobs) {
    if (item.type !== 'blob') continue;
    const lang = detectLanguageFromPath(item.path);
    fileCountsByLang.set(lang, (fileCountsByLang.get(lang) || 0) + 1);
    if (lang !== 'Other' && lang !== 'JSON' && lang !== 'Markdown' && lang !== 'YAML') {
      fallbackBytesByLang.set(lang, (fallbackBytesByLang.get(lang) || 0) + (item.size || 0));
    }
  }

  const apiEntries = Object.entries(githubLanguages).filter(([, bytes]) => bytes > 0);

  if (apiEntries.length > 0) {
    const totalBytes = apiEntries.reduce((sum, [, b]) => sum + b, 0);
    const sorted = apiEntries.sort((a, b) => b[1] - a[1]);
    return {
      source: isDemo ? 'demo' : 'github-api',
      stats: sorted.map(([language, bytes], idx) => ({
        language,
        bytes,
        fileCount: fileCountsByLang.get(language) || 0,
        percentage: totalBytes > 0 ? Number(((bytes / totalBytes) * 100).toFixed(1)) : 0,
        color: getLanguageColor(language, idx),
      })),
    };
  }

  const fallbackEntries = Array.from(fallbackBytesByLang.entries()).filter(([, b]) => b > 0);
  const totalBytes = fallbackEntries.reduce((sum, [, b]) => sum + b, 0);
  const sorted = fallbackEntries.sort((a, b) => b[1] - a[1]);

  return {
    source: isDemo ? 'demo' : 'file-extension-fallback',
    stats: sorted.map(([language, bytes], idx) => ({
      language,
      bytes,
      fileCount: fileCountsByLang.get(language) || 0,
      percentage: totalBytes > 0 ? Number(((bytes / totalBytes) * 100).toFixed(1)) : 0,
      color: getLanguageColor(language, idx),
    })),
  };
}
