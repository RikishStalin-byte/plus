import {
  AlertTriangle,
  GitPullRequest,
  KeyRound,
  RefreshCw,
  Settings,
  Terminal,
} from "lucide-react";
import type { ApiErrorInfo, ConnectionStatus } from "@/lib/types";

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading pull requests">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-28 animate-pulse rounded-xl border border-white/[0.06] bg-[#111115] p-4"
          >
            <div className="h-3 w-28 rounded bg-white/[0.06]" />
            <div className="mt-4 h-7 w-14 rounded bg-white/[0.08]" />
            <div className="mt-3 h-2.5 w-36 rounded bg-white/[0.04]" />
          </div>
        ))}
      </div>

      <div className="space-y-3">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="animate-pulse rounded-xl border border-white/[0.06] bg-[#111115] p-5"
          >
            <div className="flex items-center gap-2">
              <div className="h-5 w-16 rounded-full bg-white/[0.07]" />
              <div className="h-4 w-36 rounded bg-white/[0.05]" />
            </div>
            <div className="mt-3 h-5 w-2/3 rounded bg-white/[0.08]" />
            <div className="mt-3 flex gap-4">
              <div className="h-3 w-24 rounded bg-white/[0.05]" />
              <div className="h-3 w-32 rounded bg-white/[0.04]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function GitHubDisconnectedState({
  connection,
  onRetry,
  onOpenSettings,
}: {
  connection: ConnectionStatus;
  onRetry: () => void;
  onOpenSettings: () => void;
}) {
  const missingVars =
    connection.github.missingEnvVars.length > 0
      ? connection.github.missingEnvVars
      : ["GITHUB_TOKEN", "GITHUB_REPOS"];

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#111115] p-6 sm:p-8">
      <div className="mx-auto max-w-2xl">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-300">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
        </div>

        <h2 className="mt-4 text-lg font-semibold tracking-tight text-zinc-100">
          GitHub integration is disconnected
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          Plus fetches live pull requests directly from GitHub on the server. No fake or
          hardcoded pull requests are shown when credentials are missing.
        </p>

        <div className="mt-5 rounded-lg border border-white/[0.08] bg-[#09090b] p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
            <Terminal className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            <span>Required environment variables in </span>
            <code className="font-mono text-zinc-200">.env.local</code>
          </div>
          <pre className="mt-3 overflow-x-auto font-mono text-xs leading-relaxed text-zinc-300">
{`GITHUB_TOKEN=ghp_your_personal_access_token
GITHUB_REPOS=owner/repository,owner/second-repo`}
          </pre>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {missingVars.map((envVar) => (
              <span
                key={envVar}
                className="rounded border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-300"
              >
                Missing: {envVar}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-zinc-100 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry Connection
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/[0.1] bg-white/[0.03] px-4 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.07]"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            View Integration Settings
          </button>
        </div>
      </div>
    </div>
  );
}

export function ApiErrorState({
  error,
  onRetry,
}: {
  error: ApiErrorInfo;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-500/25 bg-rose-500/[0.06] p-6 sm:p-8"
    >
      <div className="mx-auto max-w-xl text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-300">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="mt-4 font-mono text-xs uppercase tracking-wider text-rose-300">
          {error.code}
        </p>
        <h2 className="mt-1 text-base font-semibold text-zinc-100">
          Failed to load pull requests
        </h2>
        <p className="mt-2 text-sm text-zinc-300">{error.message}</p>
        {error.details && (
          <p className="mt-2 font-mono text-xs text-rose-300/80">{error.details}</p>
        )}
        <div className="mt-5">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-4 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/15"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Try Again
          </button>
        </div>
      </div>
    </div>
  );
}

export function EmptyPullRequestsState({
  title,
  description,
  onResetFilters,
  onRefresh,
  hasActiveFilters,
}: {
  title: string;
  description: string;
  onResetFilters?: () => void;
  onRefresh: () => void;
  hasActiveFilters?: boolean;
}) {
  return (
    <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#111115] p-8 text-center">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-zinc-400">
        <GitPullRequest className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-zinc-100">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
        {description}
      </p>
      <div className="mt-5 flex items-center justify-center gap-2.5">
        {hasActiveFilters && onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex h-8 items-center rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
          >
            Clear filters
          </button>
        )}
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </button>
      </div>
    </div>
  );
}
