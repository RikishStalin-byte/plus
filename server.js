import express from "express";
import cors from "cors";

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT || 3001);
const GITHUB_API_BASE = "https://api.github.com";
const OLLAMA_BASE_URL = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3";
const REPO_SLUG_REGEX = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;

function getConfiguredRepos() {
  const raw = process.env.GITHUB_REPOS?.trim();
  if (raw) {
    return Array.from(
      new Set(
        raw
          .split(",")
          .map((item) => item.trim())
          .filter((item) => REPO_SLUG_REGEX.test(item))
      )
    );
  }
  const owner = process.env.GITHUB_OWNER?.trim();
  const repo = process.env.GITHUB_REPO?.trim();
  if (owner && repo && REPO_SLUG_REGEX.test(`${owner}/${repo}`)) {
    return [`${owner}/${repo}`];
  }
  return [];
}

function normalizeGitHubToken(rawToken) {
  if (!rawToken) return { token: null, isPlaceholder: false };
  let cleaned = String(rawToken).trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  cleaned = cleaned.replace(/^(bearer|token)\s+/i, "").trim();
  if (!cleaned) return { token: null, isPlaceholder: false };
  const isPlaceholder = /^(ghp_your_|github_pat_your_|your_|replace_|placeholder|example|<.*>)/i.test(
    cleaned
  );
  return { token: cleaned, isPlaceholder };
}

async function githubRequest(path, token) {
  const response = await fetch(`${GITHUB_API_BASE}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "plus-pr-dashboard-express",
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const suffix = body?.message ? `: ${body.message}` : "";
    const err = new Error(
      response.status === 401
        ? `GitHub authentication failed (401${suffix}). Your GITHUB_TOKEN is invalid, revoked, or expired.`
        : response.status === 403
          ? `GitHub API access denied (403${suffix}).`
          : response.status === 404
            ? `GitHub resource not found (404${suffix}).`
            : `GitHub API error (${response.status}${suffix})`
    );
    err.status = response.status;
    err.code =
      response.status === 401
        ? "GITHUB_AUTH_ERROR"
        : response.status === 403
          ? "GITHUB_FORBIDDEN"
          : response.status === 404
            ? "GITHUB_REPO_NOT_FOUND"
            : "GITHUB_ERROR";
    throw err;
  }
  return response.json();
}

async function checkOllama() {
  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/tags`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) {
      return { available: false, provider: "none", model: null, missingConfig: ["OLLAMA_BASE_URL"] };
    }
    const data = await response.json();
    const models = (data.models || []).map((m) => m.name || m.model).filter(Boolean);
    if (models.length === 0) {
      return {
        available: false,
        provider: "none",
        model: null,
        missingConfig: ["OLLAMA_MODEL"],
        error: "Ollama is running but no models are installed.",
      };
    }
    const model =
      models.find((m) => m === OLLAMA_MODEL || m.startsWith(`${OLLAMA_MODEL}:`)) || models[0];
    return { available: true, provider: "ollama", model, missingConfig: [] };
  } catch {
    return {
      available: false,
      provider: "none",
      model: null,
      missingConfig: ["OLLAMA_BASE_URL"],
      error: "Local Ollama service is not running.",
    };
  }
}

app.get("/health", async (_req, res) => {
  const ai = await checkOllama();
  const { token, isPlaceholder } = normalizeGitHubToken(process.env.GITHUB_TOKEN);
  res.json({
    ok: true,
    githubConfigured: Boolean(token && !isPlaceholder),
    ai,
    timestamp: new Date().toISOString(),
  });
});

app.get("/prs", async (req, res) => {
  const { token, isPlaceholder } = normalizeGitHubToken(process.env.GITHUB_TOKEN);
  const requestedRepo = typeof req.query.repo === "string" ? req.query.repo.trim() : null;
  const configuredRepos = getConfiguredRepos();
  const ai = await checkOllama();

  if (!token) {
    return res.json({
      ok: true,
      prs: [],
      stats: null,
      connection: {
        github: {
          connected: false,
          mode: "disconnected",
          repositories: configuredRepos,
          activeRepository: configuredRepos[0] || null,
          missingEnvVars: ["GITHUB_TOKEN", ...(configuredRepos.length ? [] : ["GITHUB_REPOS"])],
        },
        ai,
      },
      error: null,
      fetchedAt: new Date().toISOString(),
    });
  }

  if (isPlaceholder) {
    return res.status(401).json({
      ok: false,
      prs: [],
      stats: null,
      connection: {
        github: {
          connected: false,
          mode: "error",
          repositories: configuredRepos,
          activeRepository: configuredRepos[0] || null,
          missingEnvVars: ["GITHUB_TOKEN"],
          errorCode: "GITHUB_TOKEN_INVALID",
          error: "GITHUB_TOKEN appears to contain a placeholder value instead of a real token.",
        },
        ai,
      },
      error: {
        code: "GITHUB_TOKEN_INVALID",
        message: "GITHUB_TOKEN appears to contain a placeholder value instead of a real token.",
      },
      fetchedAt: new Date().toISOString(),
    });
  }

  try {
    const user = await githubRequest("/user", token);
    let repositories = configuredRepos;
    if (repositories.length === 0) {
      const userRepos = await githubRequest("/user/repos?sort=updated&per_page=15", token);
      repositories = userRepos.map((r) => r.full_name).filter((n) => REPO_SLUG_REGEX.test(n));
    }

    const activeRepository =
      requestedRepo && REPO_SLUG_REGEX.test(requestedRepo)
        ? requestedRepo
        : repositories[0] || null;

    if (!activeRepository) {
      return res.json({
        ok: true,
        prs: [],
        stats: { total: 0, open: 0, merged: 0, closed: 0, recentlyUpdated: 0 },
        connection: {
          github: {
            connected: true,
            mode: "authenticated",
            user: {
              login: user.login,
              name: user.name,
              avatarUrl: user.avatar_url,
              htmlUrl: user.html_url,
            },
            repositories,
            activeRepository: null,
            missingEnvVars: [],
          },
          ai,
        },
        error: null,
        fetchedAt: new Date().toISOString(),
      });
    }

    const pulls = await githubRequest(
      `/repos/${activeRepository}/pulls?state=all&sort=updated&direction=desc&per_page=30`,
      token
    );

    const prs = pulls.map((pr) => ({
      id: `${activeRepository}#${pr.number}`,
      number: pr.number,
      title: pr.title,
      repository: activeRepository,
      author: pr.user?.login || "unknown",
      authorAvatarUrl: pr.user?.avatar_url,
      status: pr.merged_at ? "merged" : pr.state === "closed" ? "closed" : "open",
      draft: Boolean(pr.draft),
      updatedAt: pr.updated_at,
      createdAt: pr.created_at,
      url: pr.html_url,
      branch: {
        head: pr.head?.ref || "",
        base: pr.base?.ref || "",
      },
      body: pr.body || undefined,
      summary: null,
      summaryStatus: ai.available ? "not_generated" : "unavailable",
    }));

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const stats = {
      total: prs.length,
      open: prs.filter((p) => p.status === "open").length,
      merged: prs.filter((p) => p.status === "merged").length,
      closed: prs.filter((p) => p.status === "closed").length,
      recentlyUpdated: prs.filter((p) => Date.parse(p.updatedAt) >= sevenDaysAgo).length,
    };

    return res.json({
      ok: true,
      prs,
      stats,
      connection: {
        github: {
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
        },
        ai,
      },
      error: null,
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    const baseMsg = error instanceof Error ? error.message : "GitHub API request failed.";
    const causeMsg = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    const message = causeMsg && !baseMsg.includes(causeMsg) ? `${baseMsg} (${causeMsg})` : baseMsg;
    const status = error && typeof error === "object" && "status" in error && typeof error.status === "number" ? error.status : 502;
    const code = error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : "GITHUB_ERROR";
    return res.status(status).json({
      ok: false,
      prs: [],
      stats: null,
      connection: {
        github: {
          connected: false,
          mode: "error",
          repositories: configuredRepos,
          activeRepository: configuredRepos[0] || null,
          missingEnvVars: code === "GITHUB_AUTH_ERROR" ? ["GITHUB_TOKEN"] : [],
          error: message,
          errorCode: code,
        },
        ai,
      },
      error: {
        code,
        message,
      },
      fetchedAt: new Date().toISOString(),
    });
  }
});

app.post("/summarize", async (req, res) => {
  const { title, body, repository, number } = req.body || {};
  if (!title || typeof title !== "string") {
    return res.status(400).json({ ok: false, error: { code: "BAD_REQUEST", message: "title is required" } });
  }

  const ai = await checkOllama();
  if (!ai.available || !ai.model) {
    return res.status(503).json({
      ok: false,
      summary: null,
      summaryStatus: "unavailable",
      error: { code: "AI_UNAVAILABLE", message: ai.error || "Ollama is not available." },
    });
  }

  try {
    const prompt = [
      "Summarize this GitHub Pull Request as JSON with keys: overview (string), keyChanges (string[]), technicalDetails (string[]), potentialRisks (string[]), testingInfo (string[]).",
      repository ? `Repository: ${repository}` : "",
      number ? `PR #${number}` : "",
      `Title: ${title}`,
      body ? `Description: ${String(body).slice(0, 2000)}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: ai.model,
        prompt,
        format: "json",
        stream: false,
      }),
      signal: AbortSignal.timeout(120000),
    });

    if (!response.ok) {
      throw new Error(`Ollama returned ${response.status}`);
    }

    const data = await response.json();
    return res.json({
      ok: true,
      summary: data.response,
      summaryStatus: "generated",
      error: null,
    });
  } catch (error) {
    return res.status(502).json({
      ok: false,
      summary: null,
      summaryStatus: "error",
      error: {
        code: "SUMMARIZATION_FAILED",
        message: error instanceof Error ? error.message : "Failed to summarize PR.",
      },
    });
  }
});

app.listen(PORT, () => {
  console.log(`Plus Express backend listening at http://localhost:${PORT}`);
});
