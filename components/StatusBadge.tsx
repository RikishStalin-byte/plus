import {
  AlertCircle,
  CheckCircle2,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  Sparkles,
} from "lucide-react";
import type { PullRequestStatus, SummaryStatus } from "@/lib/types";

export function PrStatusBadge({
  status,
  draft,
}: {
  status: PullRequestStatus;
  draft?: boolean;
}) {
  if (status === "merged") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/25 bg-violet-500/10 px-2.5 py-0.5 text-xs font-medium text-violet-300">
        <GitMerge className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
        Merged
      </span>
    );
  }

  if (status === "closed") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-300">
        <GitPullRequestClosed className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
        Closed
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
      <GitPullRequest className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
      {draft ? "Draft" : "Open"}
    </span>
  );
}

export function SummaryStatusBadge({ status }: { status: SummaryStatus }) {
  if (status === "generated") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
        <CheckCircle2 className="h-3 w-3 text-indigo-400" aria-hidden="true" />
        AI Summary
      </span>
    );
  }

  if (status === "error") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300">
        <AlertCircle className="h-3 w-3 text-rose-400" aria-hidden="true" />
        Summary Error
      </span>
    );
  }

  if (status === "unavailable") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-zinc-400">
        <Sparkles className="h-3 w-3 text-zinc-500" aria-hidden="true" />
        AI Unconfigured
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-zinc-400">
      <Sparkles className="h-3 w-3 text-zinc-500" aria-hidden="true" />
      Not Summarized
    </span>
  );
}
