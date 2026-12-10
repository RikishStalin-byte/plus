"use client";

import {
  ChevronRight,
  FolderGit2,
  Menu,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import type { ConnectionStatus, DashboardSection } from "@/lib/types";

interface TopNavProps {
  activeSection: DashboardSection;
  connection: ConnectionStatus;
  selectedRepo: string;
  onSelectRepo: (repo: string) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  onOpenMobileMenu: () => void;
  onOpenSettings: () => void;
}

const SECTION_TITLES: Record<DashboardSection, string> = {
  overview: "Overview",
  "pull-requests": "Pull Requests",
  "ai-summaries": "AI Summaries",
  settings: "Settings",
};

export function TopNav({
  activeSection,
  connection,
  selectedRepo,
  onSelectRepo,
  searchQuery,
  onSearchChange,
  onRefresh,
  isRefreshing,
  onOpenMobileMenu,
  onOpenSettings,
}: TopNavProps) {
  const { github } = connection;
  const repositories = github.repositories;

  return (
    <header className="sticky top-0 z-20 border-b border-white/[0.08] bg-[#09090b]/85 backdrop-blur-md">
      <div className="flex flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        {/* Left: mobile menu + breadcrumb */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenMobileMenu}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#111115] text-zinc-300 hover:bg-white/[0.06] hover:text-zinc-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div>
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-zinc-500">
                <span>Plus</span>
                <ChevronRight className="h-3.5 w-3.5 text-zinc-600" aria-hidden="true" />
                <span className="font-medium text-zinc-300">
                  {SECTION_TITLES[activeSection]}
                </span>
              </nav>
              <h1 className="text-base font-semibold tracking-tight text-zinc-100 sm:text-lg">
                {SECTION_TITLES[activeSection]}
              </h1>
            </div>
          </div>

          {/* Mobile compact status + refresh */}
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={onOpenSettings}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                github.connected
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                  : github.mode === "error"
                    ? "border-rose-500/25 bg-rose-500/10 text-rose-300"
                    : "border-amber-500/25 bg-amber-500/10 text-amber-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  github.connected
                    ? "bg-emerald-400"
                    : github.mode === "error"
                      ? "bg-rose-400"
                      : "bg-amber-400"
                }`}
              />
              {github.connected ? "Connected" : github.mode === "error" ? "Error" : "Disconnected"}
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#111115] text-zinc-300 transition-colors hover:bg-white/[0.06] disabled:opacity-50"
              aria-label="Refresh pull requests"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Right: repository selector, search, refresh, connection */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
          {/* Repository selector */}
          <div className="relative flex items-center">
            <FolderGit2
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-zinc-500"
              aria-hidden="true"
            />
            <select
              aria-label="Select repository"
              value={selectedRepo}
              onChange={(e) => onSelectRepo(e.target.value)}
              disabled={!github.connected || repositories.length === 0}
              className="h-9 w-full appearance-none rounded-lg border border-white/[0.08] bg-[#111115] pl-8 pr-8 font-mono text-xs text-zinc-200 transition-colors hover:border-white/[0.14] focus:border-zinc-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-52"
            >
              {!github.connected ? (
                <option value="">GitHub disconnected</option>
              ) : repositories.length === 0 ? (
                <option value="">No repositories</option>
              ) : (
                <>
                  {repositories.length > 1 && (
                    <option value="all">All repositories ({repositories.length})</option>
                  )}
                  {repositories.map((repo) => (
                    <option key={repo} value={repo}>
                      {repo}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>

          {/* Search */}
          <div className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              disabled={!github.connected}
              placeholder="Search PRs, #number, author..."
              aria-label="Search pull requests"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#111115] pl-8 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 transition-colors hover:border-white/[0.14] focus:border-zinc-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-200"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Desktop refresh & connection indicator */}
          <div className="hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111115] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/[0.14] hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-zinc-400 ${isRefreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              {isRefreshing ? "Refreshing" : "Refresh"}
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors ${
                github.connected
                  ? "border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-300 hover:bg-emerald-500/[0.14]"
                  : github.mode === "error"
                    ? "border-rose-500/20 bg-rose-500/[0.08] text-rose-300 hover:bg-rose-500/[0.14]"
                    : "border-amber-500/20 bg-amber-500/[0.08] text-amber-300 hover:bg-amber-500/[0.14]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  github.connected
                    ? "bg-emerald-400"
                    : github.mode === "error"
                      ? "bg-rose-400"
                      : "bg-amber-400"
                }`}
              />
              {github.connected
                ? `GitHub: @${github.user?.login ?? "connected"}`
                : github.mode === "error"
                  ? "GitHub: Error"
                  : "GitHub: Disconnected"}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
