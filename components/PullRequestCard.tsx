"use client";

import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GitBranch,
  Loader2,
  Sparkles,
  User,
} from "lucide-react";
import { useState } from "react";
import type { AiConnectionStatus, PullRequest } from "@/lib/types";
import { AiSummaryView } from "./AiSummaryView";
import { PrStatusBadge, SummaryStatusBadge } from "./StatusBadge";

interface PullRequestCardProps {
  pr: PullRequest;
  aiStatus: AiConnectionStatus;
  isSummarizing: boolean;
  onGenerateSummary: (pr: PullRequest, force?: boolean) => void;
  defaultExpanded?: boolean;
}

function formatDate(dateString: string): string {
  if (!dateString) return "Unknown date";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function PullRequestCard({
  pr,
  aiStatus,
  isSummarizing,
  onGenerateSummary,
  defaultExpanded = false,
}: PullRequestCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded || pr.summary !== null);

  return (
    <article className="rounded-xl border border-white/[0.08] bg-[#111115] transition-colors hover:border-white/[0.14]">
      <div className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            {/* Top metadata line */}
            <div className="flex flex-wrap items-center gap-2">
              <PrStatusBadge status={pr.status} draft={pr.draft} />
              <span className="font-mono text-xs text-zinc-400">
                {pr.repository}
                <span className="text-zinc-500"> #{pr.number}</span>
              </span>
              <SummaryStatusBadge status={pr.summaryStatus} />
            </div>

            {/* Title */}
            <h3 className="text-sm font-semibold leading-snug text-zinc-100 sm:text-base">
              {pr.title}
            </h3>

            {/* Secondary metadata */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                {pr.authorAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={pr.authorAvatarUrl}
                    alt={pr.author}
                    className="h-4 w-4 rounded-full border border-white/10"
                  />
                ) : (
                  <User className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                )}
                <span>{pr.author}</span>
              </span>

              {pr.branch && (pr.branch.head || pr.branch.base) && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500">
                  <GitBranch className="h-3 w-3" aria-hidden="true" />
                  <span className="max-w-[140px] truncate">{pr.branch.head}</span>
                  <span>→</span>
                  <span className="max-w-[100px] truncate">{pr.branch.base}</span>
                </span>
              )}

              {pr.updatedAt && (
                <time dateTime={pr.updatedAt} className="text-zinc-500">
                  Updated {formatDate(pr.updatedAt)}
                </time>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setExpanded(true);
                onGenerateSummary(pr, Boolean(pr.summary));
              }}
              disabled={isSummarizing}
              title={
                aiStatus.available
                  ? pr.summary
                    ? "Regenerate AI summary"
                    : "Generate AI summary"
                  : "AI provider unavailable"
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-indigo-500/25 bg-indigo-500/10 px-3 text-xs font-medium text-indigo-200 transition-colors hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSummarizing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
              )}
              {isSummarizing
                ? "Summarizing..."
                : pr.summary
                  ? "Regenerate"
                  : "AI Summary"}
            </button>

            {pr.url && (
              <a
                href={pr.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/[0.16] hover:bg-white/[0.07]"
              >
                GitHub
                <ExternalLink className="h-3 w-3 text-zinc-400" aria-hidden="true" />
              </a>
            )}

            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.02] text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
              aria-expanded={expanded}
              aria-label={expanded ? "Collapse pull request details" : "Expand pull request details"}
            >
              {expanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Expandable Summary & Error Section */}
        {expanded && (
          <div className="mt-4 space-y-3 border-t border-white/[0.06] pt-4">
            {pr.summary ? (
              <AiSummaryView summary={pr.summary} />
            ) : pr.summaryError ? (
              <div className="rounded-lg border border-rose-500/25 bg-rose-500/[0.08] p-3 text-xs text-rose-200">
                <p className="font-medium">Unable to generate AI summary</p>
                <p className="mt-1 text-rose-300/90">{pr.summaryError}</p>
              </div>
            ) : (
              <div className="flex flex-col gap-2 rounded-lg border border-dashed border-white/[0.08] bg-[#0c0c0f] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-medium text-zinc-300">
                    {aiStatus.available
                      ? "No AI summary has been generated for this pull request yet."
                      : "AI summary engine is not connected or running."}
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    {aiStatus.available
                      ? `Click "AI Summary" to analyze this PR using ${aiStatus.provider} (${aiStatus.model}).`
                      : aiStatus.error ||
                        "Start local Ollama or configure OPENAI_API_KEY / GEMINI_API_KEY in .env.local."}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
