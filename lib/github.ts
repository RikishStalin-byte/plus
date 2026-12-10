import type {
  DashboardStats,
  GitHubConnectionStatus,
  PullRequest,
  PullRequestStatus,
} from "./types";
import { isValidRepoSlug } from "./validators";

const GITHUB_API_BASE = "https://api.github.com";
const REQUEST_TIMEOUT_MS = 10000;

export class GitHubApiError extends Error {
  status?: number;
  code: string;
  details?: string;

  constructor(message: string, options?: { status?: number; code?: string; details?: string }) {
    super(message);
    this.name = "GitHubApiError";
    this.status = options?.status;
    this.code = options?.code ?? "GITHUB_API_ERROR";
    this.details = options?.details;
  }
}

export function normalizeGitHubToken(rawToken: string | undefined): {
  token: string | null;
  isPlaceholder: boolean;
} {
  if (!rawToken) {
    return { token: null, isPlaceholder: false };
  }

  let cleaned = rawToken.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  cleaned = cleaned.replace(/^(bearer|token)\s+/i, "").trim();

  if (!cleaned) {
    return { token: null, isPlaceholder: false };
  }

  const isPlaceholder =
    /^(ghp_your_|github_pat_your_|your_|replace_|placeholder|example|<.*>)/i.test(cleaned);

  return { token: cleaned, isPlaceholder };
}

function classifyGitHubHttpError(
  status: number,
  apiMessage: string | undefined,
  rateLimitRemaining: string | null
): GitHubApiError {
  const suffix = apiMessage ? `: ${apiMessage}` : "";

  if (status === 401) {
    return new GitHubApiError(
      `GitHub authentication failed (401${suffix}). Your GITHUB_TOKEN is invalid, revoked, or expired.`,
      {
        status,
        code: "GITHUB_AUTH_ERROR",
        details:
          "Create a new GitHub Personal Access Token, update GITHUB_TOKEN in .env.local (or in your OS environment variables if already set there), and restart the server.",
      }
    );
  }

  if (status === 403) {
    const isRateLimited = rateLimitRemaining === "0";
    return new GitHubApiError(
      isRateLimited
        ? `GitHub API rate limit exceeded (403${suffix}).`
        : `GitHub API access denied (403${suffix}). Check GITHUB_TOKEN repository permissions.`,
      {
        status,
        code: isRateLimited ? "GITHUB_RATE_LIMIT" : "GITHUB_FORBIDDEN",
        details: isRateLimited
          ? "Wait until the GitHub API rate limit window resets or use a different token."
          : "Ensure your token grants Pull requests (Read) and Metadata (Read) permissions for the target repositories.",
      }
    );
  }

  if (status === 404) {
    return new GitHubApiError(
      `GitHub resource not found (404${suffix}).`,
      {
        status,
        code: "GITHUB_REPO_NOT_FOUND",
        details:
          "Verify that GITHUB_REPOS uses valid owner/repo slugs and that your GITHUB_TOKEN has access to them.",
      }
    );
  }

  return new GitHubApiError(`GitHub API error (${status}${suffix})`, {
    status,
    code: "GITHUB_API_ERROR",
  });
}

export function extractGitHubErrorInfo(error: unknown): {
  status: number;
  code: string;
  message: string;
  details?: string;
} {
  if (error instanceof GitHubApiError) {
    return {
      status: error.status ?? 502,
      code: error.code,
      message: error.message,
      details: error.details,
    };
  }

  const baseMessage =
    error instanceof Error ? error.message : "Failed to communicate with GitHub API.";
  const causeMessage =
    error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
  const message =
    causeMessage && !baseMessage.includes(causeMessage)
      ? `${baseMessage} (${causeMessage})`
      : baseMessage;

  return {
    status: 502,
    code: "GITHUB_NETWORK_ERROR",
    message,
  };
}

interface GitHubUserResponse {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
}

interface GitHubRepoResponse {
  full_name: string;
}

interface GitHubPullResponse {
  id: number;
  number: number;
  title: string;
  state: "open" | "closed";
  draft?: boolean;
  html_url: string;
  body: string | null;
  created_at: string;
  updated_at: string;
  merged_at: string | null;
  user: {
    login: string;
    avatar_url?: string;
  } | null;
  head?: {
    ref?: string;
  };
  base?: {
    ref?: string;
  };
}

interface GitHubPullFileResponse {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}

export interface PullRequestDiffContext {
  body: string;
  additions?: number;
  deletions?: number;
  changedFiles?: number;
  filesTruncated: boolean;
  patchesMissingCount: number;
  files: Array<{
    filename: string;
    status: string;
    additions: number;
    deletions: number;
    patch?: string;
  }>;
}

export function getConfiguredRepositories(): string[] {
  const rawRepos = process.env.GITHUB_REPOS?.trim();
  if (rawRepos) {
    return Array.from(
      new Set(
        rawRepos
          .split(",")
          .map((item) => item.trim())
          .filter((item) => isValidRepoSlug(item))
      )
    );
  }

  const owner = process.env.GITHUB_OWNER?.trim();
  const repo = process.env.GITHUB_REPO?.trim();
  if (owner && repo) {
    const slug = `${owner}/${repo}`;
    return isValidRepoSlug(slug) ? [slug] : [];
  }

  return [];
}

function getGitHubHeaders(token: string): Record<string, string> {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "plus-pr-dashboard",
  };
}

async function githubFetchJson<T>(path: string, token: string): Promise<T> {
  const response = await fetch(`${GITHUB_API_BASE}${path}`, {
    headers: getGitHubHeaders(token),
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    let apiMessage: string | undefined;
    try {
      const errBody = (await response.json()) as { message?: string };
      if (errBody?.message) {
        apiMessage = errBody.message;
      }
    } catch {
      // Ignore JSON parse failures on error responses
    }
    throw classifyGitHubHttpError(
      response.status,
      apiMessage,
      response.headers.get("x-ratelimit-remaining")
    );
  }

  return (await response.json()) as T;
}

export async function checkGitHubConnection(
  requestedRepo?: string | null
): Promise<GitHubConnectionStatus> {
  const { token, isPlaceholder } = normalizeGitHubToken(process.env.GITHUB_TOKEN);
  const configuredRepos = getConfiguredRepositories();

  if (!token) {
    const missingEnvVars = ["GITHUB_TOKEN"];
    if (configuredRepos.length === 0) {
      missingEnvVars.push("GITHUB_REPOS");
    }
    return {
      connected: false,
      mode: "disconnected",
      repositories: configuredRepos,
      activeRepository: configuredRepos[0] ?? null,
      missingEnvVars,
    };
  }

  if (isPlaceholder) {
    return {
      connected: false,
      mode: "error",
      repositories: configuredRepos,
      activeRepository: configuredRepos[0] ?? null,
      missingEnvVars: ["GITHUB_TOKEN"],
      errorCode: "GITHUB_TOKEN_INVALID",
      error: "GITHUB_TOKEN appears to contain a placeholder value instead of a real token.",
      errorDetails:
        "Replace the placeholder in .env.local (or OS environment variables) with a real GitHub Personal Access Token and restart the server.",
    };
  }

  try {
    const user = await githubFetchJson<GitHubUserResponse>("/user", token);

    let repositories = configuredRepos;
    if (repositories.length === 0) {
      const userRepos = await githubFetchJson<GitHubRepoResponse[]>(
        "/user/repos?sort=updated&per_page=15&affiliation=owner,collaborator,organization_member",
        token
      );
      repositories = userRepos
        .map((r) => r.full_name)
        .filter((name) => isValidRepoSlug(name));
    }

    const validRequested =
      requestedRepo && requestedRepo !== "all" && isValidRepoSlug(requestedRepo)
        ? requestedRepo.trim()
        : null;

    if (validRequested && !repositories.includes(validRequested)) {
      repositories = [validRequested, ...repositories];
    }

    const activeRepository =
      requestedRepo === "all"
        ? "all"
        : validRequested ?? repositories[0] ?? null;

    return {
      connected: true,
      mode: "authenticated",
      user: {
        login: user.login,
        name: user.name,
        avatarUrl: user.avatar_url,
        htmlUrl: user.html_url,
      },
      repositories,
      activeRepository,
      missingEnvVars: [],
    };
  } catch (error) {
    const info = extractGitHubErrorInfo(error);
    return {
      connected: false,
      mode: "error",
      repositories: configuredRepos,
      activeRepository: configuredRepos[0] ?? null,
      missingEnvVars: info.code === "GITHUB_AUTH_ERROR" ? ["GITHUB_TOKEN"] : [],
      error: info.message,
      errorCode: info.code,
      errorDetails: info.details,
    };
  }
}

function mapGitHubStatus(pr: GitHubPullResponse): PullRequestStatus {
  if (pr.merged_at) return "merged";
  return pr.state === "closed" ? "closed" : "open";
}

function mapGitHubPull(pr: GitHubPullResponse, repository: string): PullRequest {
  return {
    id: `${repository}#${pr.number}`,
    number: pr.number,
    title: pr.title,
    repository,
    author: pr.user?.login ?? "unknown",
    authorAvatarUrl: pr.user?.avatar_url,
    status: mapGitHubStatus(pr),
    draft: Boolean(pr.draft),
    updatedAt: pr.updated_at,
    createdAt: pr.created_at,
    url: pr.html_url,
    branch:
      pr.head?.ref || pr.base?.ref
        ? {
            head: pr.head?.ref ?? "",
            base: pr.base?.ref ?? "",
          }
        : undefined,
    body: pr.body ?? undefined,
    summary: null,
    summaryStatus: "not_generated",
  };
}

export function computeDashboardStats(prs: PullRequest[]): DashboardStats {
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  let open = 0;
  let merged = 0;
  let closed = 0;
  let recentlyUpdated = 0;

  for (const pr of prs) {
    if (pr.status === "open") open += 1;
    else if (pr.status === "merged") merged += 1;
    else closed += 1;

    const updatedMs = Date.parse(pr.updatedAt);
    if (!Number.isNaN(updatedMs) && updatedMs >= sevenDaysAgo) {
      recentlyUpdated += 1;
    }
  }

  return {
    total: prs.length,
    open,
    merged,
    closed,
    recentlyUpdated,
  };
}

export async function fetchGitHubPullRequests(
  connection: GitHubConnectionStatus
): Promise<{ prs: PullRequest[]; stats: DashboardStats | null }> {
  const { token, isPlaceholder } = normalizeGitHubToken(process.env.GITHUB_TOKEN);
  if (!token || isPlaceholder || !connection.connected) {
    return { prs: [], stats: null };
  }

  const targetRepos =
    connection.activeRepository === "all"
      ? connection.repositories.slice(0, 5)
      : connection.activeRepository
        ? [connection.activeRepository]
        : [];

  if (targetRepos.length === 0) {
    return { prs: [], stats: computeDashboardStats([]) };
  }

  const perRepoResults = await Promise.all(
    targetRepos.map(async (repo) => {
      const pulls = await githubFetchJson<GitHubPullResponse[]>(
        `/repos/${repo}/pulls?state=all&sort=updated&direction=desc&per_page=30`,
        token
      );
      return pulls.map((pr) => mapGitHubPull(pr, repo));
    })
  );

  const prs = perRepoResults
    .flat()
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  return {
    prs,
    stats: computeDashboardStats(prs),
  };
}

export async function fetchPullRequestDiffContext(
  repository: string,
  number: number
): Promise<PullRequestDiffContext | null> {
  const { token, isPlaceholder } = normalizeGitHubToken(process.env.GITHUB_TOKEN);
  if (
    !token ||
    isPlaceholder ||
    !isValidRepoSlug(repository) ||
    !Number.isInteger(number) ||
    number <= 0
  ) {
    return null;
  }

  const [detail, firstPageFiles] = await Promise.all([
    githubFetchJson<{
      body?: string | null;
      additions?: number;
      deletions?: number;
      changed_files?: number;
    }>(`/repos/${repository}/pulls/${number}`, token),
    githubFetchJson<GitHubPullFileResponse[]>(
      `/repos/${repository}/pulls/${number}/files?per_page=100&page=1`,
      token
    ),
  ]);

  let allFiles = firstPageFiles;
  const totalChanged = detail.changed_files ?? firstPageFiles.length;
  if (firstPageFiles.length === 100 && totalChanged > 100) {
    const secondPageFiles = await githubFetchJson<GitHubPullFileResponse[]>(
      `/repos/${repository}/pulls/${number}/files?per_page=100&page=2`,
      token
    ).catch(() => [] as GitHubPullFileResponse[]);
    allFiles = [...firstPageFiles, ...secondPageFiles];
  }

  const patchesMissingCount = allFiles.filter((file) => !file.patch).length;

  return {
    body: detail.body ?? "",
    additions: detail.additions,
    deletions: detail.deletions,
    changedFiles: detail.changed_files,
    filesTruncated: totalChanged > allFiles.length,
    patchesMissingCount,
    files: allFiles.map((file) => ({
      filename: file.filename,
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
      patch: file.patch ? file.patch.slice(0, 1200) : undefined,
    })),
  };
}
