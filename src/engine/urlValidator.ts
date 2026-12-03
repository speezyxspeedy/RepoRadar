import { ParsedGitHubUrl } from '../types/analysis';

const GITHUB_SEGMENT_RE = /^[A-Za-z0-9_.-]+$/;

export interface ValidationResult {
  valid: boolean;
  parsed?: ParsedGitHubUrl;
  error?: string;
}

/**
 * Validates and parses a public GitHub repository URL or `owner/repo` shorthand.
 * Supports:
 * - https://github.com/owner/repo
 * - https://github.com/owner/repo.git
 * - https://github.com/owner/repo/tree/branch-name
 * - github.com/owner/repo
 * - owner/repo
 */
export function validateGitHubUrl(rawInput: string): ValidationResult {
  const input = rawInput.trim();
  if (!input) {
    return {
      valid: false,
      error: 'Enter a GitHub repository URL (for example, https://github.com/pmndrs/zustand).',
    };
  }

  // Handle shorthand `owner/repo`
  if (!input.includes('://') && !input.startsWith('github.com') && !input.startsWith('www.github.com')) {
    const clean = input.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '');
    const parts = clean.split('/');
    if (parts.length === 2 && isValidSegment(parts[0]) && isValidSegment(parts[1])) {
      return {
        valid: true,
        parsed: {
          owner: parts[0],
          repo: parts[1],
          canonicalUrl: `https://github.com/${parts[0]}/${parts[1]}`,
        },
      };
    }
    return {
      valid: false,
      error: 'Invalid format. Use a full GitHub URL (https://github.com/owner/repo) or owner/repo shorthand.',
    };
  }

  let normalized = input;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    return {
      valid: false,
      error: 'Malformed URL. Enter a valid GitHub repository URL such as https://github.com/expressjs/express.',
    };
  }

  const host = url.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') {
    return {
      valid: false,
      error: `Unsupported host "${url.hostname}". RepoRadar analyzes public repositories hosted on github.com.`,
    };
  }

  const segments = url.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length < 2) {
    return {
      valid: false,
      error: 'Repository URL must include both owner and repository name (https://github.com/owner/repo).',
    };
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, '');

  const reservedOwners = new Set([
    'settings',
    'explore',
    'topics',
    'trending',
    'marketplace',
    'notifications',
    'issues',
    'pulls',
    'new',
    'login',
    'signup',
    'orgs',
    'sponsors',
  ]);

  if (reservedOwners.has(owner.toLowerCase())) {
    return {
      valid: false,
      error: `"${owner}" is a GitHub system path, not a repository owner.`,
    };
  }

  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    return {
      valid: false,
      error: 'Repository owner or name contains unsupported characters.',
    };
  }

  let branch: string | undefined;
  if (segments.length >= 4 && (segments[2] === 'tree' || segments[2] === 'blob')) {
    branch = decodeURIComponent(segments[3]);
  }

  return {
    valid: true,
    parsed: {
      owner,
      repo,
      branch,
      canonicalUrl: `https://github.com/${owner}/${repo}`,
    },
  };
}

function isValidSegment(segment: string): boolean {
  if (!segment || segment === '.' || segment === '..') return false;
  return GITHUB_SEGMENT_RE.test(segment);
}
