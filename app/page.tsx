"use client";

import { ArrowUpDown, Cpu, Filter, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OverviewStats } from "@/components/OverviewStats";
import { PullRequestCard } from "@/components/PullRequestCard";
import { SettingsView } from "@/components/SettingsView";
import { Sidebar } from "@/components/Sidebar";
import {
  ApiErrorState,
  DashboardSkeleton,
  EmptyPullRequestsState,
  GitHubDisconnectedState,
} from "@/components/StateViews";
import { ToastBanner, type ToastMessage } from "@/components/Toast";
import { TopNav } from "@/components/TopNav";
import type {
  ApiErrorInfo,
  ConnectionStatus,
  DashboardSection,
  DashboardStats,
  PullRequest,
  PullRequestStatus,
} from "@/lib/types";
import {
  createDefaultConnectionStatus,
  parsePrsApiResponse,
  parseSummarizeApiResponse,
} from "@/lib/validators";

type StatusFilter = "all" | PullRequestStatus;
type SortOrder = "updated" | "number";

async function requestPullRequests(repo?: string, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (repo) {
    params.set("repo", repo);
  }
  const query = params.toString();
  const url = query ? `/api/prs?${query}` : "/api/prs";

  const response = await fetch(url, {
    cache: "no-store",
    signal,
  });

  let rawPayload: unknown;
  try {
    rawPayload = await response.json();
  } catch {
    throw new Error(`Backend returned non-JSON response (HTTP ${response.status}).`);
  }

  const parsed = parsePrsApiResponse(rawPayload);
  const error: ApiErrorInfo | null =
    !response.ok || !parsed.ok || parsed.error
      ? parsed.error ?? {
          code: `HTTP_${response.status}`,
          message: `Failed to fetch pull requests (HTTP ${response.status}).`,
        }
      : null;

  return { parsed, error };
}

export default function Home() {
  const [prs, setPrs] = useState<PullRequest[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [connection, setConnection] = useState<ConnectionStatus>(() =>
    createDefaultConnectionStatus()
  );
  const [apiError, setApiError] = useState<ApiErrorInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [activeSection, setActiveSection] = useState<DashboardSection>("overview");
  const [selectedRepo, setSelectedRepo] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("updated");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [summarizingIds, setSummarizingIds] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (type: "success" | "error", title: string, description?: string) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setToast({
        id: `${Date.now()}`,
        type,
        title,
        description,
      });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
      }, 4500);
    },
    []
  );

  const fetchPullRequests = useCallback(
    async (options?: { repo?: string; silent?: boolean; notifyOnRefresh?: boolean }) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      if (options?.silent) {
        setIsRefreshing(true);
      } else {
        setLoading(true);
      }
      setApiError(null);

      try {
        const { parsed, error } = await requestPullRequests(
          options?.repo,
          controller.signal
        );
        if (controller.signal.aborted) return;

        setConnection(parsed.connection);
        setStats(parsed.stats);
        setPrs(Array.isArray(parsed.prs) ? parsed.prs : []);

        if (parsed.connection.github.activeRepository && !options?.repo) {
          setSelectedRepo(parsed.connection.github.activeRepository);
        } else if (options?.repo) {
          setSelectedRepo(options.repo);
        }

        if (error) {
          setApiError(error);
          if (options?.notifyOnRefresh) {
            showToast("error", "Refresh failed", error.message);
          }
        } else {
          setApiError(null);
          if (options?.notifyOnRefresh) {
            showToast(
              "success",
              "Pull requests refreshed",
              parsed.connection.github.connected
                ? `Loaded ${parsed.prs.length} pull request${parsed.prs.length === 1 ? "" : "s"}.`
                : "GitHub connection status updated."
            );
          }
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        const message =
          error instanceof Error
            ? error.message
            : "Network error while contacting /api/prs.";
        setPrs([]);
        setStats(null);
        setApiError({
          code: "NETWORK_ERROR",
          message,
        });
        if (options?.notifyOnRefresh) {
          showToast("error", "Connection failed", message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [showToast]
  );

  useEffect(() => {
    const controller = new AbortController();
    abortControllerRef.current = controller;

    requestPullRequests(undefined, controller.signal)
      .then(({ parsed, error }) => {
        if (controller.signal.aborted) return;

        setConnection(parsed.connection);
        setStats(parsed.stats);
        setPrs(Array.isArray(parsed.prs) ? parsed.prs : []);

        if (parsed.connection.github.activeRepository) {
          setSelectedRepo(parsed.connection.github.activeRepository);
        }

        setApiError(error);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        const message =
          error instanceof Error
            ? error.message
            : "Network error while contacting /api/prs.";
        setPrs([]);
        setStats(null);
        setApiError({
          code: "NETWORK_ERROR",
          message,
        });
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleSelectRepo = (repo: string) => {
    setSelectedRepo(repo);
    fetchPullRequests({ repo, silent: true });
  };

  const handleRefresh = () => {
    fetchPullRequests({
      repo: selectedRepo || undefined,
      silent: true,
      notifyOnRefresh: true,
    });
  };

  const handleGenerateSummary = async (pr: PullRequest, force = false) => {
    if (summarizingIds[pr.id]) {
      return;
    }
    if (!force && pr.summary) {
      return;
    }
    setSummarizingIds((prev) => ({ ...prev, [pr.id]: true }));

    try {
      const response = await fetch("/api/prs/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repository: pr.repository,
          number: pr.number,
          title: pr.title,
          author: pr.author,
          branch: pr.branch,
          body: pr.body,
          updatedAt: pr.updatedAt,
          force,
        }),
      });

      let rawPayload: unknown;
      try {
        rawPayload = await response.json();
      } catch {
        throw new Error(`Unexpected non-JSON response (HTTP ${response.status}).`);
      }

      const parsed = parseSummarizeApiResponse(rawPayload, pr.repository, pr.number);

      if (!response.ok || !parsed.ok || !parsed.summary) {
        const message =
          parsed.error?.message || `Unable to summarize PR #${pr.number}.`;
        setPrs((prev) =>
          prev.map((item) =>
            item.id === pr.id
              ? {
                  ...item,
                  summaryStatus: parsed.summaryStatus,
                  summaryError: message,
                }
              : item
          )
        );
        showToast("error", `PR #${pr.number} summary failed`, message);
        return;
      }

      setPrs((prev) =>
        prev.map((item) =>
          item.id === pr.id
            ? {
                ...item,
                summary: parsed.summary,
                summaryStatus: "generated",
                summaryError: undefined,
              }
            : item
        )
      );
      showToast("success", `Summary ready for #${pr.number}`, pr.title);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Network error while summarizing PR.";
      setPrs((prev) =>
        prev.map((item) =>
          item.id === pr.id
            ? {
                ...item,
                summaryStatus: "error",
                summaryError: message,
              }
            : item
        )
      );
      showToast("error", "Summary request failed", message);
    } finally {
      setSummarizingIds((prev) => ({ ...prev, [pr.id]: false }));
    }
  };

  const summaryCount = useMemo(
    () => prs.filter((pr) => pr.summary !== null).length,
    [prs]
  );

  const filteredPrs = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const list = prs.filter((pr) => {
      if (statusFilter !== "all" && pr.status !== statusFilter) {
        return false;
      }

      if (activeSection === "ai-summaries" && query.length === 0) {
        // Keep all PRs visible in AI Summaries, sorted with summarized ones first below
      }

      if (!query) return true;

      return (
        pr.title.toLowerCase().includes(query) ||
        pr.author.toLowerCase().includes(query) ||
        pr.repository.toLowerCase().includes(query) ||
        `#${pr.number}`.includes(query) ||
        String(pr.number).includes(query)
      );
    });

    return [...list].sort((a, b) => {
      if (activeSection === "ai-summaries") {
        const aHas = a.summary ? 1 : 0;
        const bHas = b.summary ? 1 : 0;
        if (aHas !== bHas) return bHas - aHas;
      }
      if (sortOrder === "number") {
        return b.number - a.number;
      }
      return Date.parse(b.updatedAt || "0") - Date.parse(a.updatedAt || "0");
    });
  }, [prs, searchQuery, statusFilter, sortOrder, activeSection]);

  const hasActiveFilters = searchQuery.trim().length > 0 || statusFilter !== "all";

  const renderFilterToolbar = () => (
    <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#111115] p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by status">
        <span className="mr-1 inline-flex items-center gap-1 text-xs text-zinc-500">
          <Filter className="h-3.5 w-3.5" aria-hidden="true" />
          Status:
        </span>
        {(["all", "open", "merged", "closed"] as StatusFilter[]).map((status) => {
          const active = statusFilter === status;
          return (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                active
                  ? "bg-white/[0.1] text-zinc-100"
                  : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
              }`}
            >
              {status}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-3 sm:justify-end">
        <span className="font-mono text-xs text-zinc-500">
          Showing {filteredPrs.length} of {prs.length}
        </span>

        <div className="flex items-center gap-1.5">
          <ArrowUpDown className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
          <select
            aria-label="Sort pull requests"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as SortOrder)}
            className="rounded-lg border border-white/[0.08] bg-[#09090b] px-2.5 py-1 text-xs text-zinc-200 focus:border-zinc-500 focus:outline-none"
          >
            <option value="updated">Recently updated</option>
            <option value="number">PR number</option>
          </select>
        </div>
      </div>
    </div>
  );

  const renderMainContent = () => {
    if (activeSection === "settings") {
      return (
        <SettingsView
          connection={connection}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
        />
      );
    }

    if (loading) {
      return <DashboardSkeleton />;
    }

    if (apiError) {
      return <ApiErrorState error={apiError} onRetry={() => fetchPullRequests()} />;
    }

    if (!connection.github.connected) {
      return (
        <div className="space-y-6">
          {activeSection === "overview" && (
            <OverviewStats stats={null} connected={false} />
          )}
          <GitHubDisconnectedState
            connection={connection}
            onRetry={() => fetchPullRequests({ notifyOnRefresh: true })}
            onOpenSettings={() => setActiveSection("settings")}
          />
        </div>
      );
    }

    return (
      <div className="space-y-6">
        {activeSection === "overview" && (
          <OverviewStats stats={stats} connected={connection.github.connected} />
        )}

        {activeSection === "ai-summaries" && (
          <section className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#111115] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-500/25 bg-indigo-500/10 text-indigo-300">
                {connection.ai.available ? (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Cpu className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                )}
              </div>
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">
                  {connection.ai.available
                    ? `AI Engine Active: ${connection.ai.provider} (${connection.ai.model})`
                    : "AI Summary Engine Unavailable"}
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {connection.ai.available
                    ? `${summaryCount} of ${prs.length} loaded pull requests summarized in this session.`
                    : connection.ai.error ||
                      "Start Ollama locally or set OPENAI_API_KEY / GEMINI_API_KEY to generate real PR summaries."}
                </p>
              </div>
            </div>

            {!connection.ai.available && (
              <button
                type="button"
                onClick={() => setActiveSection("settings")}
                className="inline-flex h-8 shrink-0 items-center rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
              >
                Configure AI
              </button>
            )}
          </section>
        )}

        {prs.length > 0 && renderFilterToolbar()}

        {filteredPrs.length === 0 ? (
          <EmptyPullRequestsState
            title={
              hasActiveFilters
                ? "No pull requests match your filters"
                : "No pull requests found"
            }
            description={
              hasActiveFilters
                ? "Try clearing your search query or switching the status filter."
                : `No pull requests were returned for ${connection.github.activeRepository ?? "the selected repository"}.`
            }
            hasActiveFilters={hasActiveFilters}
            onResetFilters={() => {
              setSearchQuery("");
              setStatusFilter("all");
            }}
            onRefresh={handleRefresh}
          />
        ) : (
          <section aria-label="Pull requests list" className="space-y-3">
            {filteredPrs.map((pr) => (
              <PullRequestCard
                key={pr.id}
                pr={pr}
                aiStatus={connection.ai}
                isSummarizing={Boolean(summarizingIds[pr.id])}
                onGenerateSummary={handleGenerateSummary}
                defaultExpanded={activeSection === "ai-summaries" && pr.summary !== null}
              />
            ))}
          </section>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        connection={connection}
        prCount={prs.length}
        summaryCount={summaryCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-h-screen flex-col lg:pl-64">
        <TopNav
          activeSection={activeSection}
          connection={connection}
          selectedRepo={selectedRepo}
          onSelectRepo={handleSelectRepo}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenSettings={() => setActiveSection("settings")}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {renderMainContent()}
        </main>
      </div>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
