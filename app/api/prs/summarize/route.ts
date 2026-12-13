import { NextRequest, NextResponse } from "next/server";
import {
  AiProviderError,
  checkAiStatus,
  generatePullRequestSummary,
  getCachedSummary,
  getInFlightSummaryMap,
  sanitizeAiErrorMessage,
  setCachedSummary,
} from "@/lib/ai";
import { fetchPullRequestDiffContext } from "@/lib/github";
import type { SummarizeApiResponse } from "@/lib/types";
import { isRecord, isValidRepoSlug } from "@/lib/validators";

export const dynamic = "force-dynamic";
export const maxDuration = 240;

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json<SummarizeApiResponse>(
      {
        ok: false,
        repository: "",
        number: 0,
        summary: null,
        summaryStatus: "error",
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 }
    );
  }

  if (!isRecord(body)) {
    return NextResponse.json<SummarizeApiResponse>(
      {
        ok: false,
        repository: "",
        number: 0,
        summary: null,
        summaryStatus: "error",
        error: {
          code: "INVALID_PAYLOAD",
          message: "Request body must be a JSON object.",
        },
      },
      { status: 400 }
    );
  }

  const repository = typeof body.repository === "string" ? body.repository.trim() : "";
  const number = typeof body.number === "number" ? body.number : Number(body.number);
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const author = typeof body.author === "string" ? body.author.trim() : undefined;
  const updatedAt = typeof body.updatedAt === "string" ? body.updatedAt : undefined;
  const prBody = typeof body.body === "string" ? body.body : undefined;
  const force = Boolean(body.force);

  const branch =
    isRecord(body.branch) &&
    (typeof body.branch.head === "string" || typeof body.branch.base === "string")
      ? {
          head: typeof body.branch.head === "string" ? body.branch.head : "",
          base: typeof body.branch.base === "string" ? body.branch.base : "",
        }
      : undefined;

  if (!isValidRepoSlug(repository) || !Number.isInteger(number) || number <= 0 || !title) {
    return NextResponse.json<SummarizeApiResponse>(
      {
        ok: false,
        repository,
        number: Number.isFinite(number) ? number : 0,
        summary: null,
        summaryStatus: "error",
        error: {
          code: "VALIDATION_ERROR",
          message: "Valid 'repository' (owner/repo), 'number', and 'title' are required.",
        },
      },
      { status: 400 }
    );
  }

  if (!force) {
    const cached = getCachedSummary(repository, number, updatedAt);
    if (cached) {
      return NextResponse.json<SummarizeApiResponse>(
        {
          ok: true,
          repository,
          number,
          summary: cached,
          summaryStatus: "generated",
          error: null,
        },
        { status: 200 }
      );
    }
  }

  const aiStatus = await checkAiStatus();
  if (!aiStatus.available) {
    return NextResponse.json<SummarizeApiResponse>(
      {
        ok: false,
        repository,
        number,
        summary: null,
        summaryStatus: "unavailable",
        error: {
          code: "AI_UNAVAILABLE",
          message:
            aiStatus.error ||
            "No AI provider is available. Start Ollama locally or configure OPENAI_API_KEY / GEMINI_API_KEY.",
        },
      },
      { status: 503 }
    );
  }

  try {
    const inFlightMap = getInFlightSummaryMap();
    const flightKey = `${repository}#${number}@${updatedAt ?? "latest"}`;

    let pending = !force ? inFlightMap.get(flightKey) : undefined;
    if (!pending) {
      pending = (async () => {
        const diffContext = await fetchPullRequestDiffContext(repository, number).catch(() => null);
        const { summary } = await generatePullRequestSummary({
          repository,
          number,
          title,
          author,
          branch,
          body: prBody,
          diffContext,
        });
        setCachedSummary(repository, number, summary, updatedAt);
        return summary;
      })();
      inFlightMap.set(flightKey, pending);
      pending.finally(() => {
        if (inFlightMap.get(flightKey) === pending) {
          inFlightMap.delete(flightKey);
        }
      });
    }

    const summary = await pending;

    return NextResponse.json<SummarizeApiResponse>(
      {
        ok: true,
        repository,
        number,
        summary,
        summaryStatus: "generated",
        error: null,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof AiProviderError) {
      return NextResponse.json<SummarizeApiResponse>(
        {
          ok: false,
          repository,
          number,
          summary: null,
          summaryStatus: "error",
          error: {
            code: error.code,
            message: error.message,
          },
        },
        { status: error.status }
      );
    }

    const rawMessage =
      error instanceof Error ? error.message : "Failed to generate AI summary for pull request.";
    const message =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
        ? "AI summary request timed out. Please try again."
        : sanitizeAiErrorMessage(rawMessage);
    return NextResponse.json<SummarizeApiResponse>(
      {
        ok: false,
        repository,
        number,
        summary: null,
        summaryStatus: "error",
        error: {
          code: "SUMMARIZATION_FAILED",
          message,
        },
      },
      { status: 502 }
    );
  }
}
