import { NextRequest, NextResponse } from "next/server";
import { checkAiStatus, getCachedSummary } from "@/lib/ai";
import {
  checkGitHubConnection,
  extractGitHubErrorInfo,
  fetchGitHubPullRequests,
} from "@/lib/github";
import type { PrsApiResponse } from "@/lib/types";
import { createDefaultConnectionStatus, parsePrsApiResponse } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestedRepo = request.nextUrl.searchParams.get("repo");
  const expressBackendUrl = process.env.EXPRESS_BACKEND_URL?.trim();

  // Optional delegation if an external Express backend URL is explicitly configured
  if (expressBackendUrl) {
    try {
      const targetUrl = new URL("/prs", expressBackendUrl);
      if (requestedRepo) {
        targetUrl.searchParams.set("repo", requestedRepo);
      }
      const upstream = await fetch(targetUrl.toString(), {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      const raw: unknown = await upstream.json();
      const parsed = parsePrsApiResponse(raw);
      return NextResponse.json(parsed, { status: upstream.ok ? 200 : upstream.status });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not connect to Express backend.";
      const fallback: PrsApiResponse = {
        ok: false,
        prs: [],
        stats: null,
        connection: createDefaultConnectionStatus(),
        error: {
          code: "BACKEND_CONNECTION_ERROR",
          message: "Could not connect to configured Express backend.",
          details: message,
        },
        fetchedAt: new Date().toISOString(),
      };
      return NextResponse.json(fallback, { status: 502 });
    }
  }

  try {
    const [github, ai] = await Promise.all([
      checkGitHubConnection(requestedRepo),
      checkAiStatus(),
    ]);

    if (github.mode === "error") {
      const status =
        github.errorCode === "GITHUB_AUTH_ERROR" || github.errorCode === "GITHUB_TOKEN_INVALID"
          ? 401
          : github.errorCode === "GITHUB_FORBIDDEN" || github.errorCode === "GITHUB_RATE_LIMIT"
            ? 403
            : github.errorCode === "GITHUB_REPO_NOT_FOUND"
              ? 404
              : 502;
      const payload: PrsApiResponse = {
        ok: false,
        prs: [],
        stats: null,
        connection: { github, ai },
        error: {
          code: github.errorCode || "GITHUB_AUTH_ERROR",
          message: github.error || "Failed to authenticate with GitHub API.",
          details: github.errorDetails,
        },
        fetchedAt: new Date().toISOString(),
      };
      return NextResponse.json(payload, { status });
    }

    if (!github.connected) {
      const payload: PrsApiResponse = {
        ok: true,
        prs: [],
        stats: null,
        connection: { github, ai },
        error: null,
        fetchedAt: new Date().toISOString(),
      };
      return NextResponse.json(payload, { status: 200 });
    }

    const { prs, stats } = await fetchGitHubPullRequests(github);

    const enrichedPrs = prs.map((pr) => {
      const cached = getCachedSummary(pr.repository, pr.number, pr.updatedAt);
      if (cached) {
        return {
          ...pr,
          summary: cached,
          summaryStatus: "generated" as const,
        };
      }
      return {
        ...pr,
        summary: null,
        summaryStatus: ai.available ? ("not_generated" as const) : ("unavailable" as const),
      };
    });

    const payload: PrsApiResponse = {
      ok: true,
      prs: enrichedPrs,
      stats,
      connection: { github, ai },
      error: null,
      fetchedAt: new Date().toISOString(),
    };

    return NextResponse.json(payload, { status: 200 });
  } catch (error) {
    const info = extractGitHubErrorInfo(error);
    console.error("Failed to load pull requests:", info.code, info.message);
    const [github, ai] = await Promise.all([
      checkGitHubConnection(requestedRepo).catch(() => createDefaultConnectionStatus().github),
      checkAiStatus().catch(() => createDefaultConnectionStatus().ai),
    ]);

    const payload: PrsApiResponse = {
      ok: false,
      prs: [],
      stats: null,
      connection: { github, ai },
      error: {
        code: info.code,
        message: info.message,
        details: info.details,
      },
      fetchedAt: new Date().toISOString(),
    };

    return NextResponse.json(payload, { status: info.status });
  }
}
