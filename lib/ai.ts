import fs from "node:fs";
import path from "node:path";
import type { AiConnectionStatus, PullRequestSummary } from "./types";
import type { PullRequestDiffContext } from "./github";
import { validateSummary } from "./validators";

const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";
const DEFAULT_OLLAMA_MODEL = "llama3";
const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";
const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const DEPRECATED_GEMINI_MODELS = new Set(["gemini-2.5-flash"]);
const GEMINI_MAX_ATTEMPTS = 3;
const GEMINI_TOTAL_BUDGET_MS = 45000;
const GEMINI_MIN_ATTEMPT_TIMEOUT_MS = 5000;
const GEMINI_BASE_BACKOFF_MS = 800;
const GEMINI_MAX_BACKOFF_MS = 6000;
const OLLAMA_TIMEOUT_MS = 240000;
const DISK_CACHE_PATH = path.join(process.cwd(), ".plus-cache", "summaries.json");

const LOCKFILE_NAMES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lock",
  "bun.lockb",
]);

interface OllamaTagsResponse {
  models?: Array<{
    name?: string;
    model?: string;
  }>;
}

declare global {
  var __plusSummaryCache: Map<string, PullRequestSummary> | undefined;
  var __plusSummaryCacheLoaded: boolean | undefined;
  var __plusInFlightSummaries: Map<string, Promise<PullRequestSummary>> | undefined;
}

function getSummaryCache(): Map<string, PullRequestSummary> {
  if (!globalThis.__plusSummaryCache) {
    globalThis.__plusSummaryCache = new Map<string, PullRequestSummary>();
  }

  if (!globalThis.__plusSummaryCacheLoaded) {
    globalThis.__plusSummaryCacheLoaded = true;
    try {
      if (fs.existsSync(DISK_CACHE_PATH)) {
        const raw = fs.readFileSync(DISK_CACHE_PATH, "utf8");
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        for (const [key, val] of Object.entries(parsed)) {
          const valid = validateSummary(val);
          if (valid) {
            globalThis.__plusSummaryCache.set(key, valid);
          }
        }
      }
    } catch {
      // Ignore corrupt or inaccessible disk cache
    }
  }

  return globalThis.__plusSummaryCache;
}

function persistSummaryCache(cache: Map<string, PullRequestSummary>): void {
  try {
    fs.mkdirSync(path.dirname(DISK_CACHE_PATH), { recursive: true });
    const obj: Record<string, PullRequestSummary> = {};
    for (const [key, val] of cache.entries()) {
      obj[key] = val;
    }
    fs.writeFileSync(DISK_CACHE_PATH, JSON.stringify(obj, null, 2), "utf8");
  } catch {
    // Non-fatal on read-only/ephemeral filesystems (e.g. serverless)
  }
}

export function getInFlightSummaryMap(): Map<string, Promise<PullRequestSummary>> {
  if (!globalThis.__plusInFlightSummaries) {
    globalThis.__plusInFlightSummaries = new Map<string, Promise<PullRequestSummary>>();
  }
  return globalThis.__plusInFlightSummaries;
}

export function getCachedSummary(
  repository: string,
  number: number,
  updatedAt?: string
): PullRequestSummary | null {
  const cache = getSummaryCache();
  if (updatedAt) {
    const exact = cache.get(`${repository}#${number}@${updatedAt}`);
    if (exact) return exact;
  }
  return cache.get(`${repository}#${number}`) ?? null;
}

export function setCachedSummary(
  repository: string,
  number: number,
  summary: PullRequestSummary,
  updatedAt?: string
): void {
  const cache = getSummaryCache();
  cache.set(`${repository}#${number}`, summary);
  if (updatedAt) {
    cache.set(`${repository}#${number}@${updatedAt}`, summary);
  }
  persistSummaryCache(cache);
}

async function checkOllamaAvailability(): Promise<{
  reachable: boolean;
  model: string | null;
  error?: string;
}> {
  const baseUrl = (process.env.OLLAMA_BASE_URL?.trim() || DEFAULT_OLLAMA_URL).replace(/\/$/, "");
  const preferredModel = process.env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL;

  try {
    const response = await fetch(`${baseUrl}/api/tags`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });

    if (!response.ok) {
      return {
        reachable: false,
        model: null,
        error: `Ollama responded with status ${response.status}`,
      };
    }

    const data = (await response.json()) as OllamaTagsResponse;
    const installed = (data.models ?? [])
      .map((m) => m.name || m.model || "")
      .filter((name) => name.length > 0);

    if (installed.length === 0) {
      return {
        reachable: false,
        model: null,
        error: "Ollama is running but no models are installed.",
      };
    }

    const matched =
      installed.find((m) => m === preferredModel || m.startsWith(`${preferredModel}:`)) ??
      installed[0];

    return {
      reachable: true,
      model: matched,
    };
  } catch {
    return {
      reachable: false,
      model: null,
      error: "Local Ollama service is not running.",
    };
  }
}

/**
 * Resolves the Gemini model name from `GEMINI_MODEL`, stripping any `models/` prefix
 * and rejecting deprecated `gemini-2.5-flash` overrides in favor of `DEFAULT_GEMINI_MODEL`.
 */
export function resolveGeminiModel(rawModel: string | undefined): string {
  const trimmed = rawModel?.trim();
  if (!trimmed) {
    return DEFAULT_GEMINI_MODEL;
  }

  const normalized = trimmed.replace(/^models\//i, "").trim();
  if (!normalized || DEPRECATED_GEMINI_MODELS.has(normalized.toLowerCase())) {
    console.warn(
      `Ignoring deprecated GEMINI_MODEL "${trimmed}"; falling back to "${DEFAULT_GEMINI_MODEL}".`
    );
    return DEFAULT_GEMINI_MODEL;
  }

  return normalized;
}

export async function checkAiStatus(): Promise<AiConnectionStatus> {
  const forcedProvider = process.env.AI_PROVIDER?.trim().toLowerCase();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  if (forcedProvider === "openai" || (!forcedProvider && openaiKey)) {
    if (!openaiKey) {
      return {
        available: false,
        provider: "openai",
        model: null,
        missingConfig: ["OPENAI_API_KEY"],
        error: "AI_PROVIDER is set to openai, but OPENAI_API_KEY is missing.",
      };
    }
    return {
      available: true,
      provider: "openai",
      model: process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL,
      missingConfig: [],
    };
  }

  if (forcedProvider === "gemini" || (!forcedProvider && geminiKey)) {
    if (!geminiKey) {
      return {
        available: false,
        provider: "gemini",
        model: null,
        missingConfig: ["GEMINI_API_KEY"],
        error: "AI_PROVIDER is set to gemini, but GEMINI_API_KEY is missing.",
      };
    }
    return {
      available: true,
      provider: "gemini",
      model: resolveGeminiModel(process.env.GEMINI_MODEL),
      missingConfig: [],
    };
  }

  const ollama = await checkOllamaAvailability();
  if (ollama.reachable && ollama.model) {
    return {
      available: true,
      provider: "ollama",
      model: ollama.model,
      missingConfig: [],
    };
  }

  return {
    available: false,
    provider: "none",
    model: null,
    missingConfig: ["OPENAI_API_KEY", "GEMINI_API_KEY", "OLLAMA_BASE_URL"],
    error: ollama.error ?? "No AI provider configured or running.",
  };
}

function isIgnoreRulesFile(filename: string): boolean {
  const base = path.posix.basename(filename);
  return base === ".gitignore" || base === ".dockerignore" || base === ".eslintignore";
}

function isLockfile(filename: string): boolean {
  return LOCKFILE_NAMES.has(path.posix.basename(filename));
}

function isLowSignalPatchFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  const base = path.posix.basename(lower);
  return (
    isIgnoreRulesFile(base) ||
    isLockfile(base) ||
    base === "favicon.ico" ||
    lower.endsWith(".svg") ||
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".ico")
  );
}

function buildPrompt(input: {
  repository: string;
  number: number;
  title: string;
  author?: string;
  branch?: { head: string; base: string };
  body?: string;
  diffContext?: PullRequestDiffContext | null;
}): { prompt: string; diffIncompleteNote: string | null } {
  const parts: string[] = [
    "Summarize this GitHub PR factually in concise JSON.",
    "Rules: Use ONLY facts in the data below. Never invent files/tests/details. .gitignore lists ignore patterns (like node_modules/ or .env), NOT added files—never claim node_modules or .env were added unless listed in Changed Files. If diff info is partial/unavailable, note that in technicalDetails.",
    "",
    `Repo: ${input.repository}`,
    `PR #${input.number}: ${input.title}`,
  ];

  if (input.author) parts.push(`Author: ${input.author}`);
  if (input.branch?.head || input.branch?.base) {
    parts.push(`Branch: ${input.branch.head} -> ${input.branch.base}`);
  }

  const body = input.diffContext?.body || input.body;
  if (body?.trim()) {
    parts.push("", "Description:", body.trim().slice(0, 800));
  }

  let diffIncompleteNote: string | null = null;

  if (!input.diffContext) {
    diffIncompleteNote =
      "Diff information is unavailable; summary is based on PR title and description metadata only.";
    parts.push("", `Diff Status: ${diffIncompleteNote}`);
  } else {
    const files = input.diffContext.files;
    const totalFiles = input.diffContext.changedFiles ?? files.length;

    parts.push(
      "",
      `Changed Files (${files.length} of ${totalFiles}, +${input.diffContext.additions ?? 0}/-${input.diffContext.deletions ?? 0}):`
    );

    for (const file of files) {
      const note = isIgnoreRulesFile(file.filename) ? " [git ignore rules]" : "";
      parts.push(`- ${file.filename} (${file.status}, +${file.additions}/-${file.deletions})${note}`);
    }

    const patchCandidates = files.filter(
      (file) => Boolean(file.patch) && !isLowSignalPatchFile(file.filename)
    );
    const maxPatches = 4;
    const selectedPatches = patchCandidates.slice(0, maxPatches);

    if (selectedPatches.length > 0) {
      parts.push("", "Selected Patches:");
      for (const file of selectedPatches) {
        parts.push(`File: ${file.filename}`);
        parts.push((file.patch ?? "").slice(0, 220));
      }
    }

    const omittedByCap = patchCandidates.length - selectedPatches.length;
    const isPartial =
      input.diffContext.filesTruncated ||
      input.diffContext.patchesMissingCount > 0 ||
      omittedByCap > 0 ||
      files.some((f) => isLowSignalPatchFile(f.filename));

    if (isPartial) {
      diffIncompleteNote = input.diffContext.filesTruncated
        ? `Diff information is partial: ${files.length} of ${totalFiles} changed files were retrieved (${selectedPatches.length} with code patches).`
        : `Diff information is partial: all ${files.length} changed filenames were inspected, with code patches included for ${selectedPatches.length} files (remaining/lockfile/binary/ignore-rule patches omitted).`;
      parts.push("", `Diff Status: ${diffIncompleteNote}`);
    }
  }

  parts.push(
    "",
    'Output ONLY valid JSON with short plain-string items: {"overview":"...","keyChanges":["..."],"technicalDetails":["..."],"potentialRisks":["..."],"testingInfo":["..."]}'
  );

  return { prompt: parts.join("\n"), diffIncompleteNote };
}

function parseModelResponseText(
  text: string,
  provider: "ollama" | "openai" | "gemini",
  model: string
): PullRequestSummary {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as unknown;
    const validated = validateSummary(parsed);
    if (validated) {
      return {
        ...validated,
        provider,
        model,
        generatedAt: new Date().toISOString(),
      };
    }
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        const sliced = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
        const validated = validateSummary(sliced);
        if (validated) {
          return {
            ...validated,
            provider,
            model,
            generatedAt: new Date().toISOString(),
          };
        }
      } catch {
        // Ignore and fall back cleanly below
      }
    }
  }

  const overviewMatch = cleaned.match(/"overview"\s*:\s*"([^"]+)"/);
  const fallbackText = overviewMatch?.[1]?.trim() || cleaned;

  return {
    overview: fallbackText,
    keyChanges: [],
    technicalDetails: [],
    potentialRisks: [],
    testingInfo: [],
    provider,
    model,
    generatedAt: new Date().toISOString(),
    rawText: fallbackText,
  };
}

function containsFalseAddedArtifactClaim(
  text: string,
  hasNodeModules: boolean,
  hasDotEnv: boolean
): boolean {
  const lower = text.toLowerCase();
  const mentionsFalseNodeModules = !hasNodeModules && /\bnode_modules\b/.test(lower);
  const mentionsFalseDotEnv =
    !hasDotEnv && /(^|[\s,`'"(])\.env($|[\s,.'")\]])/.test(lower) && !/\.env\.example/.test(lower);

  // Only flag when text claims these were added/included rather than merely mentioning gitignore rules
  const claimsAdded = /\b(added|add|including|includes|created|committed)\b/.test(lower);
  const clarifiesIgnoreRule = /\b(ignore|gitignore)\b/.test(lower);

  if ((mentionsFalseNodeModules || mentionsFalseDotEnv) && claimsAdded && !clarifiesIgnoreRule) {
    return true;
  }
  return false;
}

function sanitizeTextClaim(
  text: string,
  hasNodeModules: boolean,
  hasDotEnv: boolean
): string {
  if (!containsFalseAddedArtifactClaim(text, hasNodeModules, hasDotEnv)) {
    return text;
  }

  let updated = text;
  if (!hasNodeModules) {
    updated = updated.replace(/,?\s*\bnode_modules\b\/?/gi, "");
  }
  if (!hasDotEnv) {
    updated = updated.replace(/,?\s*(?<![\w.])\.env(?![\w.])/gi, "");
  }
  updated = updated.replace(/\s{2,}/g, " ").replace(/,\s*,/g, ",").replace(/including\s*,/gi, "including").trim();
  return updated;
}

function verifyAndFinalizeSummary(
  summary: PullRequestSummary,
  diffContext: PullRequestDiffContext | null | undefined,
  diffIncompleteNote: string | null
): PullRequestSummary {
  const filenames = (diffContext?.files ?? []).map((file) => file.filename);
  const hasNodeModules = filenames.some(
    (name) => name === "node_modules" || name.startsWith("node_modules/")
  );
  const hasDotEnv = filenames.some((name) => name === ".env" || name.endsWith("/.env"));

  const filterAndClean = (items: string[]): string[] =>
    items
      .map((item) => sanitizeTextClaim(item, hasNodeModules, hasDotEnv))
      .filter((item) => item.length > 0 && !containsFalseAddedArtifactClaim(item, hasNodeModules, hasDotEnv));

  const overview = sanitizeTextClaim(summary.overview, hasNodeModules, hasDotEnv);
  const keyChanges = filterAndClean(summary.keyChanges);
  const technicalDetails = filterAndClean(summary.technicalDetails);
  const potentialRisks = filterAndClean(summary.potentialRisks);
  const testingInfo = filterAndClean(summary.testingInfo);

  // Ensure incomplete/partial diff disclosure is always explicitly surfaced
  if (diffIncompleteNote) {
    const alreadyDisclosed = [overview, ...technicalDetails].some((entry) =>
      /\b(partial|incomplete|unavailable|omitted|truncated)\b/i.test(entry)
    );
    if (!alreadyDisclosed) {
      technicalDetails.push(diffIncompleteNote);
    }
  }

  return {
    ...summary,
    overview,
    keyChanges,
    technicalDetails,
    potentialRisks,
    testingInfo,
  };
}

export class AiProviderError extends Error {
  status: number;
  code: string;

  constructor(message: string, options: { status: number; code: string }) {
    super(message);
    this.name = "AiProviderError";
    this.status = options.status;
    this.code = options.code;
  }
}

export function sanitizeAiErrorMessage(message: string): string {
  return message
    .replace(/([?&]key=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, "[REDACTED]")
    .replace(/sk-[A-Za-z0-9_-]{10,}/g, "[REDACTED]")
    .replace(/github_pat_[A-Za-z0-9_]{10,}/g, "[REDACTED]")
    .replace(/ghp_[A-Za-z0-9]{10,}/g, "[REDACTED]");
}

export interface GeminiPart {
  text?: unknown;
  thought?: unknown;
}

export interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
  }>;
}

/**
 * Extracts the first non-thought text part from a Gemini generateContent response.
 */
export function extractGeminiResponseText(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const candidates = (data as GeminiGenerateContentResponse).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  const parts = candidates[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;

  for (const part of parts) {
    if (!part || typeof part !== "object") continue;
    if (part.thought === true) continue;
    if (typeof part.text === "string" && part.text.trim().length > 0) {
      return part.text.trim();
    }
  }

  return null;
}

function isRetryableGeminiStatus(status: number): boolean {
  return status === 429 || status === 503;
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const dateMs = Date.parse(headerValue);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return null;
}

function computeJitteredBackoffMs(attemptIndex: number, randomFn: () => number): number {
  const expCap = Math.min(GEMINI_MAX_BACKOFF_MS, GEMINI_BASE_BACKOFF_MS * 2 ** attemptIndex);
  return Math.round(expCap * (0.5 + 0.5 * randomFn()));
}

function createGeminiHttpError(status: number): AiProviderError {
  if (status === 503) {
    return new AiProviderError(
      "Gemini is temporarily experiencing high demand. Please try again in a moment.",
      { status: 503, code: "AI_TEMPORARILY_UNAVAILABLE" }
    );
  }
  if (status === 429) {
    return new AiProviderError(
      "Gemini API rate limit reached. Please wait a moment and try again.",
      { status: 429, code: "AI_RATE_LIMITED" }
    );
  }
  if (status === 401 || status === 403) {
    return new AiProviderError(
      "Gemini API authentication failed. Verify GEMINI_API_KEY in server configuration.",
      { status: 502, code: "AI_AUTH_ERROR" }
    );
  }
  if (status === 404) {
    return new AiProviderError(
      "Configured Gemini model is unavailable. Verify GEMINI_MODEL in server configuration.",
      { status: 502, code: "AI_MODEL_NOT_FOUND" }
    );
  }
  if (status === 400) {
    return new AiProviderError(
      "Gemini rejected the summary request. Please check the request parameters and model configuration.",
      { status: 502, code: "AI_BAD_REQUEST" }
    );
  }
  return new AiProviderError(
    `Gemini summary request failed (upstream status ${status}). Please try again.`,
    { status: 502, code: "SUMMARIZATION_FAILED" }
  );
}

export interface GeminiRequestOptions {
  model: string;
  apiKey: string;
  prompt: string;
  maxAttempts?: number;
  totalBudgetMs?: number;
  minAttemptTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  nowImpl?: () => number;
  randomImpl?: () => number;
}

/**
 * Calls Gemini `generateContent` with bounded exponential-backoff + jitter retries
 * for transient 429 and 503 errors within the configured execution budget.
 */
export async function requestGeminiSummary(options: GeminiRequestOptions): Promise<unknown> {
  const maxAttempts = options.maxAttempts ?? GEMINI_MAX_ATTEMPTS;
  const totalBudgetMs = options.totalBudgetMs ?? GEMINI_TOTAL_BUDGET_MS;
  const minAttemptTimeoutMs = options.minAttemptTimeoutMs ?? GEMINI_MIN_ATTEMPT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl =
    options.sleepImpl ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const nowImpl = options.nowImpl ?? (() => Date.now());
  const randomImpl = options.randomImpl ?? (() => Math.random());

  const deadlineMs = nowImpl() + totalBudgetMs;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(options.model)}:generateContent?key=${encodeURIComponent(options.apiKey)}`;
  const payload = JSON.stringify({
    contents: [{ parts: [{ text: options.prompt }] }],
    generationConfig: {
      responseMimeType: "application/json",
    },
  });

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const remainingMs = deadlineMs - nowImpl();
    if (attempt > 0 && remainingMs < minAttemptTimeoutMs) {
      break;
    }

    const attemptTimeoutMs = Math.max(minAttemptTimeoutMs, remainingMs);
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      signal: AbortSignal.timeout(attemptTimeoutMs),
    });

    if (response.ok) {
      return response.json();
    }

    // Drain body without forwarding raw upstream payloads or secrets to clients
    await response.text().catch(() => "");

    if (!isRetryableGeminiStatus(response.status)) {
      console.error("Gemini request failed with non-retryable status", {
        status: response.status,
        model: options.model,
      });
      throw createGeminiHttpError(response.status);
    }

    if (attempt + 1 >= maxAttempts) {
      console.error("Gemini request exhausted retries", {
        status: response.status,
        attempts: attempt + 1,
        model: options.model,
      });
      throw createGeminiHttpError(response.status);
    }

    const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));
    const delayMs =
      retryAfterMs !== null ? retryAfterMs : computeJitteredBackoffMs(attempt, randomImpl);
    const remainingAfterFailure = deadlineMs - nowImpl();

    if (remainingAfterFailure - delayMs < minAttemptTimeoutMs) {
      console.error("Gemini retry skipped due to execution budget", {
        status: response.status,
        attempts: attempt + 1,
        model: options.model,
      });
      throw createGeminiHttpError(response.status);
    }

    console.warn("Retrying Gemini request after transient error", {
      status: response.status,
      attempt: attempt + 1,
      delayMs,
      model: options.model,
    });
    await sleepImpl(delayMs);
  }

  throw createGeminiHttpError(503);
}

export async function generatePullRequestSummary(input: {
  repository: string;
  number: number;
  title: string;
  author?: string;
  branch?: { head: string; base: string };
  body?: string;
  diffContext?: PullRequestDiffContext | null;
}): Promise<{
  summary: PullRequestSummary;
  aiStatus: AiConnectionStatus;
}> {
  const aiStatus = await checkAiStatus();

  if (!aiStatus.available || aiStatus.provider === "none" || !aiStatus.model) {
    throw new Error(
      aiStatus.error ||
        "No AI integration is available. Start Ollama locally or configure OPENAI_API_KEY / GEMINI_API_KEY."
    );
  }

  const { prompt, diffIncompleteNote } = buildPrompt(input);

  if (aiStatus.provider === "openai") {
    const apiKey = process.env.OPENAI_API_KEY!.trim();
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: aiStatus.model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: "You output valid JSON summarizing GitHub pull requests.",
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(45000),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI API error (${response.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error("OpenAI returned an empty summary response.");
    }

    const parsed = parseModelResponseText(content, "openai", aiStatus.model);
    return {
      summary: verifyAndFinalizeSummary(parsed, input.diffContext, diffIncompleteNote),
      aiStatus,
    };
  }

  if (aiStatus.provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY!.trim();
    const data = await requestGeminiSummary({
      model: aiStatus.model,
      apiKey,
      prompt,
    });

    const content = extractGeminiResponseText(data);
    if (!content) {
      throw new AiProviderError("Gemini returned an empty summary response.", {
        status: 502,
        code: "AI_EMPTY_RESPONSE",
      });
    }

    const parsed = parseModelResponseText(content, "gemini", aiStatus.model);
    return {
      summary: verifyAndFinalizeSummary(parsed, input.diffContext, diffIncompleteNote),
      aiStatus,
    };
  }

  // Ollama local HTTP API (bounded token budget + keep_alive for responsive CPU inference)
  const baseUrl = (process.env.OLLAMA_BASE_URL?.trim() || DEFAULT_OLLAMA_URL).replace(/\/$/, "");
  const response = await fetch(`${baseUrl}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: aiStatus.model,
      prompt,
      format: "json",
      stream: false,
      keep_alive: "15m",
      options: {
        temperature: 0.1,
        num_ctx: 2048,
        num_predict: 260,
      },
    }),
    signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Ollama API error (${response.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as { response?: string };
  const content = data.response?.trim();
  if (!content) {
    throw new Error("Ollama returned an empty summary response.");
  }

  const parsed = parseModelResponseText(content, "ollama", aiStatus.model);
  return {
    summary: verifyAndFinalizeSummary(parsed, input.diffContext, diffIncompleteNote),
    aiStatus,
  };
}
