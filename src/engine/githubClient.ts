import {
  CommitRecord,
  RateLimitInfo,
  RawTreeItem,
  RepoMetadata,
} from '../types/analysis';

const GITHUB_API_BASE = 'https://api.github.com';

export class GitHubApiError extends Error {
  status: number;
  code:
    | 'NOT_FOUND'
    | 'RATE_LIMITED'
    | 'EMPTY_REPO'
    | 'FORBIDDEN'
    | 'NETWORK'
    | 'ABORTED'
    | 'UNKNOWN';
  rateLimit?: RateLimitInfo;

  constructor(
    message: string,
    status: number,
    code: GitHubApiError['code'],
    rateLimit?: RateLimitInfo
  ) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
    this.code = code;
    this.rateLimit = rateLimit;
  }
}

let latestRateLimit: RateLimitInfo | null = null;

export function getLastRateLimit(): RateLimitInfo | null {
  return latestRateLimit;
}

function updateRateLimitFromHeaders(headers: Headers): RateLimitInfo | undefined {
  const limitRaw = headers.get('x-ratelimit-limit');
  const remainingRaw = headers.get('x-ratelimit-remaining');
  const resetRaw = headers.get('x-ratelimit-reset');
  if (limitRaw && remainingRaw && resetRaw) {
    const info: RateLimitInfo = {
      limit: Number(limitRaw),
      remaining: Number(remainingRaw),
      resetAt: Number(resetRaw) * 1000,
      lastUpdated: Date.now(),
    };
    latestRateLimit = info;
    return info;
  }
  return undefined;
}

function formatResetTime(resetAt: number): string {
  const diffMs = Math.max(0, resetAt - Date.now());
  const mins = Math.ceil(diffMs / 60000);
  const timeStr = new Date(resetAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  return mins <= 1 ? `in ~1 minute (${timeStr})` : `in ~${mins} minutes (${timeStr})`;
}

async function githubFetchJson<T>(
  url: string,
  signal?: AbortSignal
): Promise<{ data: T; headers: Headers }> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
      },
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new GitHubApiError('Repository analysis was cancelled.', 0, 'ABORTED');
    }
    throw new GitHubApiError(
      'Unable to reach GitHub API. Check your internet connection or browser network policies.',
      0,
      'NETWORK'
    );
  }

  const rateLimit = updateRateLimitFromHeaders(response.headers);

  if (!response.ok) {
    if (response.status === 404) {
      throw new GitHubApiError(
        'Repository or branch not found. Make sure the repository exists and is public.',
        404,
        'NOT_FOUND',
        rateLimit
      );
    }
    if (response.status === 409) {
      throw new GitHubApiError(
        'This GitHub repository is empty (contains no commits or files yet).',
        409,
        'EMPTY_REPO',
        rateLimit
      );
    }
    if (
      response.status === 429 ||
      (response.status === 403 && rateLimit && rateLimit.remaining === 0)
    ) {
      const resetMsg = rateLimit ? ` Quota resets ${formatResetTime(rateLimit.resetAt)}.` : '';
      throw new GitHubApiError(
        `GitHub public API rate limit reached (60 requests/hour per IP).${resetMsg}`,
        response.status,
        'RATE_LIMITED',
        rateLimit
      );
    }
    if (response.status === 403) {
      throw new GitHubApiError(
        'Access forbidden by GitHub API. The repository may be private or rate-limited.',
        403,
        'FORBIDDEN',
        rateLimit
      );
    }
    throw new GitHubApiError(
      `GitHub API returned status ${response.status}.`,
      response.status,
      'UNKNOWN',
      rateLimit
    );
  }

  const data = (await response.json()) as T;
  return { data, headers: response.headers };
}

function parseNextLink(linkHeader: string | null): string | null {
  if (!linkHeader) return null;
  const parts = linkHeader.split(',');
  for (const part of parts) {
    const match = part.match(/<([^>]+)>;\s*rel="next"/);
    if (match) return match[1];
  }
  return null;
}

interface RawRepoResponse {
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  default_branch: string;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  watchers_count: number;
  size: number;
  license: { spdx_id?: string; name?: string } | null;
  topics?: string[];
  created_at: string;
  updated_at: string;
  pushed_at: string;
  archived: boolean;
  fork: boolean;
  homepage: string | null;
  owner: { login: string };
}

export async function fetchRepoMetadata(
  owner: string,
  repo: string,
  requestedBranch?: string,
  signal?: AbortSignal
): Promise<RepoMetadata> {
  const { data } = await githubFetchJson<RawRepoResponse>(
    `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    signal
  );

  // Fetch branches (non-fatal if rate limit tight)
  let branches: string[] = [data.default_branch];
  try {
    const { data: branchList } = await githubFetchJson<{ name: string }[]>(
      `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=30`,
      signal
    );
    if (Array.isArray(branchList) && branchList.length > 0) {
      branches = branchList.map((b) => b.name);
      if (!branches.includes(data.default_branch)) {
        branches.unshift(data.default_branch);
      }
    }
  } catch (err) {
    if (err instanceof GitHubApiError && err.code === 'ABORTED') throw err;
    // Ignore non-fatal branch enumeration failures
  }

  return {
    owner: data.owner.login,
    name: data.name,
    fullName: data.full_name,
    description: data.description,
    htmlUrl: data.html_url,
    defaultBranch: data.default_branch,
    analyzedBranch: requestedBranch || data.default_branch,
    stars: data.stargazers_count,
    forks: data.forks_count,
    openIssues: data.open_issues_count,
    watchers: data.watchers_count,
    sizeKb: data.size,
    license: data.license?.spdx_id && data.license.spdx_id !== 'NOASSERTION'
      ? data.license.spdx_id
      : data.license?.name ?? null,
    topics: data.topics ?? [],
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    pushedAt: data.pushed_at,
    isArchived: data.archived,
    isFork: data.fork,
    homepage: data.homepage,
    branches,
  };
}

export async function fetchRepoLanguages(
  owner: string,
  repo: string,
  signal?: AbortSignal
): Promise<Record<string, number>> {
  const { data } = await githubFetchJson<Record<string, number>>(
    `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`,
    signal
  );
  return data || {};
}

interface GitTreeResponse {
  sha: string;
  truncated: boolean;
  tree: RawTreeItem[];
}

export async function fetchRepoTree(
  owner: string,
  repo: string,
  branch: string,
  signal?: AbortSignal
): Promise<{ items: RawTreeItem[]; truncated: boolean }> {
  const { data } = await githubFetchJson<GitTreeResponse>(
    `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    signal
  );

  return {
    items: Array.isArray(data.tree) ? data.tree : [],
    truncated: Boolean(data.truncated),
  };
}

interface RawCommitResponse {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: {
      name: string;
      date: string;
    };
  };
  author: {
    login: string;
    avatar_url: string;
  } | null;
}

export async function fetchCommitsPaginated(
  owner: string,
  repo: string,
  branch: string,
  maxCommits: number,
  signal?: AbortSignal
): Promise<CommitRecord[]> {
  const perPage = Math.min(100, Math.max(20, maxCommits));
  let nextUrl: string | null =
    `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=${perPage}`;
  const results: CommitRecord[] = [];
  let pages = 0;

  while (nextUrl && results.length < maxCommits && pages < 3) {
    pages += 1;
    const { data, headers } = await githubFetchJson<RawCommitResponse[]>(nextUrl, signal);
    if (!Array.isArray(data) || data.length === 0) break;

    for (const item of data) {
      results.push({
        sha: item.sha,
        shortSha: item.sha.slice(0, 7),
        message: item.commit.message.split('\n')[0].trim(),
        authorName: item.commit.author?.name || item.author?.login || 'Unknown',
        authorLogin: item.author?.login ?? null,
        authorAvatar: item.author?.avatar_url ?? null,
        date: item.commit.author?.date || '',
        htmlUrl: item.html_url,
      });
      if (results.length >= maxCommits) break;
    }

    // Stop paginating if rate limit is running low
    if (latestRateLimit && latestRateLimit.remaining < 10) break;
    nextUrl = parseNextLink(headers.get('link'));
  }

  return results;
}

interface RawCommitDetail {
  sha: string;
  files?: {
    filename: string;
    additions: number;
    deletions: number;
    changes: number;
  }[];
}

export async function fetchCommitModifiedFiles(
  owner: string,
  repo: string,
  shas: string[],
  signal?: AbortSignal
): Promise<{
  files: { filename: string; additions: number; deletions: number }[];
  sampledCount: number;
}> {
  const files: { filename: string; additions: number; deletions: number }[] = [];
  let sampledCount = 0;

  for (const sha of shas) {
    if (signal?.aborted) {
      throw new GitHubApiError('Repository analysis was cancelled.', 0, 'ABORTED');
    }
    // Preserve rate limit headroom
    if (latestRateLimit && latestRateLimit.remaining < 12) break;

    try {
      const { data } = await githubFetchJson<RawCommitDetail>(
        `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${sha}`,
        signal
      );
      sampledCount += 1;
      if (Array.isArray(data.files)) {
        for (const f of data.files) {
          files.push({
            filename: f.filename,
            additions: f.additions || 0,
            deletions: f.deletions || 0,
          });
        }
      }
    } catch (err) {
      if (err instanceof GitHubApiError && err.code === 'ABORTED') throw err;
      break;
    }
  }

  return { files, sampledCount };
}

/**
 * Fetches raw file text via raw.githubusercontent.com.
 * This does NOT consume the 60/hour unauthenticated GitHub REST API quota and supports CORS.
 */
export async function fetchRawFileContent(
  owner: string,
  repo: string,
  branch: string,
  filePath: string,
  signal?: AbortSignal
): Promise<string> {
  const encodedPath = filePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const url = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${encodedPath}`;

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${filePath}`);
  }
  return await response.text();
}
