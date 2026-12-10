import type {
  AiConnectionStatus,
  ApiErrorInfo,
  ConnectionStatus,
  DashboardStats,
  GitHubConnectionStatus,
  PullRequest,
  PullRequestStatus,
  PullRequestSummary,
  PrsApiResponse,
  SummaryStatus,
  SummarizeApiResponse,
} from "./types";

const REPO_SLUG_REGEX = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isValidRepoSlug(value: string): boolean {
  return REPO_SLUG_REGEX.test(value.trim());
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function coerceSummaryItems(value: unknown): string[] {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }
  if (Array.isArray(value)) {
    const items: string[] = [];
    for (const entry of value) {
      if (typeof entry === "string" && entry.trim()) {
        items.push(entry.trim());
      } else if (isRecord(entry)) {
        const parts = Object.values(entry)
          .filter((v): v is string | number => typeof v === "string" || typeof v === "number")
          .map((v) => String(v).trim())
          .filter(Boolean);
        if (parts.length > 0) {
          items.push(parts.join(" — "));
        }
      }
    }
    return items;
  }
  if (isRecord(value)) {
    return Object.entries(value)
      .filter(([, v]) => typeof v === "string" || typeof v === "number")
      .map(([k, v]) => `${k}: ${String(v).trim()}`)
      .filter((item) => !item.endsWith(":"));
  }
  return [];
}

function normalizeStatus(value: unknown): PullRequestStatus {
  if (value === "open" || value === "merged" || value === "closed") {
    return value;
  }
  return "open";
}

function normalizeSummaryStatus(value: unknown, hasSummary: boolean): SummaryStatus {
  if (
    value === "generated" ||
    value === "not_generated" ||
    value === "unavailable" ||
    value === "error"
  ) {
    return value;
  }
  return hasSummary ? "generated" : "not_generated";
}

export function validateSummary(raw: unknown): PullRequestSummary | null {
  if (typeof raw === "string" && raw.trim().length > 0) {
    return {
      overview: raw.trim(),
      keyChanges: [],
      technicalDetails: [],
      potentialRisks: [],
      testingInfo: [],
      rawText: raw.trim(),
    };
  }

  if (!isRecord(raw)) return null;

  const overview = asString(raw.overview).trim();
  const keyChanges = coerceSummaryItems(raw.keyChanges);
  const technicalDetails = coerceSummaryItems(raw.technicalDetails);
  const potentialRisks = coerceSummaryItems(raw.potentialRisks);
  const testingInfo = coerceSummaryItems(raw.testingInfo);
  const rawText = asOptionalString(raw.rawText);

  if (
    !overview &&
    keyChanges.length === 0 &&
    technicalDetails.length === 0 &&
    potentialRisks.length === 0 &&
    testingInfo.length === 0 &&
    !rawText
  ) {
    return null;
  }

  const provider =
    raw.provider === "ollama" || raw.provider === "openai" || raw.provider === "gemini"
      ? raw.provider
      : undefined;

  return {
    overview: overview || rawText || "",
    keyChanges,
    technicalDetails,
    potentialRisks,
    testingInfo,
    model: asOptionalString(raw.model),
    provider,
    generatedAt: asOptionalString(raw.generatedAt),
    rawText,
  };
}

export function validatePullRequest(raw: unknown, index = 0): PullRequest | null {
  if (!isRecord(raw)) return null;

  const title = asString(raw.title).trim();
  if (!title) return null;

  const summary = validateSummary(raw.summary);
  const number = asNumber(raw.number, index + 1);
  const repository = asString(raw.repository, "Unknown repository");
  const id = asString(raw.id, `${repository}#${number}`);
  const url = asString(raw.url);

  const branch = isRecord(raw.branch)
    ? {
        head: asString(raw.branch.head),
        base: asString(raw.branch.base),
      }
    : undefined;

  const stats = isRecord(raw.stats)
    ? {
        additions: typeof raw.stats.additions === "number" ? raw.stats.additions : undefined,
        deletions: typeof raw.stats.deletions === "number" ? raw.stats.deletions : undefined,
        changedFiles: typeof raw.stats.changedFiles === "number" ? raw.stats.changedFiles : undefined,
      }
    : undefined;

  return {
    id,
    number,
    title,
    repository,
    author: asString(raw.author, "Unknown"),
    authorAvatarUrl: asOptionalString(raw.authorAvatarUrl),
    status: normalizeStatus(raw.status),
    draft: typeof raw.draft === "boolean" ? raw.draft : undefined,
    updatedAt: asString(raw.updatedAt),
    createdAt: asOptionalString(raw.createdAt),
    url,
    branch: branch && (branch.head || branch.base) ? branch : undefined,
    stats,
    body: asOptionalString(raw.body),
    summary,
    summaryStatus: normalizeSummaryStatus(raw.summaryStatus, summary !== null),
    summaryError: asOptionalString(raw.summaryError),
  };
}

export function createDefaultConnectionStatus(): ConnectionStatus {
  const github: GitHubConnectionStatus = {
    connected: false,
    mode: "disconnected",
    repositories: [],
    activeRepository: null,
    missingEnvVars: ["GITHUB_TOKEN"],
  };
  const ai: AiConnectionStatus = {
    available: false,
    provider: "none",
    model: null,
    missingConfig: [],
  };
  return { github, ai };
}

function validateConnectionStatus(raw: unknown): ConnectionStatus {
  const defaults = createDefaultConnectionStatus();
  if (!isRecord(raw)) return defaults;

  const rawGh = isRecord(raw.github) ? raw.github : null;
  const rawAi = isRecord(raw.ai) ? raw.ai : null;

  const github: GitHubConnectionStatus = rawGh
    ? {
        connected: Boolean(rawGh.connected),
        mode:
          rawGh.mode === "authenticated" || rawGh.mode === "disconnected" || rawGh.mode === "error"
            ? rawGh.mode
            : Boolean(rawGh.connected)
              ? "authenticated"
              : "disconnected",
        user: isRecord(rawGh.user)
          ? {
              login: asString(rawGh.user.login),
              name: typeof rawGh.user.name === "string" ? rawGh.user.name : null,
              avatarUrl: asString(rawGh.user.avatarUrl),
              htmlUrl: asString(rawGh.user.htmlUrl),
            }
          : undefined,
        repositories: asStringArray(rawGh.repositories),
        activeRepository:
          typeof rawGh.activeRepository === "string" ? rawGh.activeRepository : null,
        missingEnvVars: asStringArray(rawGh.missingEnvVars),
        error: asOptionalString(rawGh.error),
        errorCode: asOptionalString(rawGh.errorCode),
        errorDetails: asOptionalString(rawGh.errorDetails),
      }
    : defaults.github;

  const ai: AiConnectionStatus = rawAi
    ? {
        available: Boolean(rawAi.available),
        provider:
          rawAi.provider === "ollama" ||
          rawAi.provider === "openai" ||
          rawAi.provider === "gemini" ||
          rawAi.provider === "none"
            ? rawAi.provider
            : "none",
        model: typeof rawAi.model === "string" ? rawAi.model : null,
        missingConfig: asStringArray(rawAi.missingConfig),
        error: asOptionalString(rawAi.error),
      }
    : defaults.ai;

  return { github, ai };
}

function validateStats(raw: unknown): DashboardStats | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.total !== "number" ||
    typeof raw.open !== "number" ||
    typeof raw.merged !== "number" ||
    typeof raw.closed !== "number" ||
    typeof raw.recentlyUpdated !== "number"
  ) {
    return null;
  }
  return {
    total: raw.total,
    open: raw.open,
    merged: raw.merged,
    closed: raw.closed,
    recentlyUpdated: raw.recentlyUpdated,
  };
}

function validateApiError(raw: unknown): ApiErrorInfo | null {
  if (typeof raw === "string" && raw.trim().length > 0) {
    return { code: "API_ERROR", message: raw };
  }
  if (!isRecord(raw)) return null;
  const message = asString(raw.message).trim();
  if (!message) return null;
  return {
    code: asString(raw.code, "API_ERROR"),
    message,
    details: asOptionalString(raw.details),
  };
}

export function parsePrsApiResponse(raw: unknown): PrsApiResponse {
  const now = new Date().toISOString();

  // Backward compatibility if a legacy backend ever returns a plain array
  if (Array.isArray(raw)) {
    const prs = raw
      .map((item, idx) => validatePullRequest(item, idx))
      .filter((item): item is PullRequest => item !== null);
    return {
      ok: true,
      prs,
      stats: null,
      connection: createDefaultConnectionStatus(),
      error: null,
      fetchedAt: now,
    };
  }

  if (!isRecord(raw)) {
    return {
      ok: false,
      prs: [],
      stats: null,
      connection: createDefaultConnectionStatus(),
      error: {
        code: "INVALID_RESPONSE",
        message: "Received an unexpected non-object response from /api/prs.",
      },
      fetchedAt: now,
    };
  }

  // Handle unexpected error-only JSON payloads such as { error: "..." }
  if (!("prs" in raw)) {
    const errorInfo = validateApiError(raw.error) ?? {
      code: "INVALID_RESPONSE",
      message: "API response did not include a pull requests array.",
    };
    return {
      ok: false,
      prs: [],
      stats: null,
      connection: validateConnectionStatus(raw.connection),
      error: errorInfo,
      fetchedAt: asString(raw.fetchedAt, now),
    };
  }

  if (!Array.isArray(raw.prs)) {
    return {
      ok: false,
      prs: [],
      stats: null,
      connection: validateConnectionStatus(raw.connection),
      error: {
        code: "INVALID_PRS_ARRAY",
        message: "Expected 'prs' in API response to be an array.",
      },
      fetchedAt: asString(raw.fetchedAt, now),
    };
  }

  const prs = raw.prs
    .map((item, idx) => validatePullRequest(item, idx))
    .filter((item): item is PullRequest => item !== null);

  return {
    ok: typeof raw.ok === "boolean" ? raw.ok : true,
    prs,
    stats: validateStats(raw.stats),
    connection: validateConnectionStatus(raw.connection),
    error: validateApiError(raw.error),
    fetchedAt: asString(raw.fetchedAt, now),
  };
}

export function parseSummarizeApiResponse(
  raw: unknown,
  fallbackRepo: string,
  fallbackNumber: number
): SummarizeApiResponse {
  if (!isRecord(raw)) {
    return {
      ok: false,
      repository: fallbackRepo,
      number: fallbackNumber,
      summary: null,
      summaryStatus: "error",
      error: {
        code: "INVALID_RESPONSE",
        message: "Received an unexpected response from /api/prs/summarize.",
      },
    };
  }

  const summary = validateSummary(raw.summary);
  const error = validateApiError(raw.error);
  const ok = typeof raw.ok === "boolean" ? raw.ok : summary !== null && error === null;

  return {
    ok,
    repository: asString(raw.repository, fallbackRepo),
    number: asNumber(raw.number, fallbackNumber),
    summary,
    summaryStatus: normalizeSummaryStatus(raw.summaryStatus, summary !== null),
    error,
  };
}
