"use client";

import {
  Cpu,
  GitPullRequest,
  LayoutDashboard,
  Settings,
  Sparkles,
  User,
  X,
} from "lucide-react";
import type { ConnectionStatus, DashboardSection } from "@/lib/types";

interface SidebarProps {
  activeSection: DashboardSection;
  onSelectSection: (section: DashboardSection) => void;
  connection: ConnectionStatus;
  prCount: number;
  summaryCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  connection,
  prCount,
  summaryCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{
    id: DashboardSection;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    {
      id: "pull-requests",
      label: "Pull Requests",
      icon: GitPullRequest,
      badge: connection.github.connected ? prCount : undefined,
    },
    {
      id: "ai-summaries",
      label: "AI Summaries",
      icon: Sparkles,
      badge: connection.github.connected ? summaryCount : undefined,
    },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const handleNav = (id: DashboardSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const githubConnected = connection.github.connected;
  const githubError = connection.github.mode === "error";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0c0c0f] border-r border-white/[0.08]">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between px-5 border-b border-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-zinc-100 to-zinc-400 text-zinc-950 shadow-sm">
            <span className="text-base font-bold leading-none">+</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-zinc-100">
                Plus
              </span>
              <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-400">
                v1.0
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">PR Intelligence</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-md p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-3 py-4">
        <p className="px-3 pb-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          Workspace
        </p>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-white/[0.08] text-zinc-50 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]"
                  : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`h-4 w-4 transition-colors ${
                    isActive ? "text-zinc-100" : "text-zinc-500 group-hover:text-zinc-300"
                  }`}
                  aria-hidden="true"
                />
                {item.label}
              </span>
              {typeof item.badge === "number" && (
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] ${
                    isActive
                      ? "bg-white/[0.1] text-zinc-200"
                      : "bg-white/[0.04] text-zinc-500"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Connection Status & Profile */}
      <div className="space-y-3 border-t border-white/[0.06] p-3">
        {/* Integration Status Card */}
        <div className="rounded-lg border border-white/[0.07] bg-[#111115] p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-400">GitHub Status</span>
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                githubConnected
                  ? "text-emerald-400"
                  : githubError
                    ? "text-rose-400"
                    : "text-amber-400"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  githubConnected
                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
                    : githubError
                      ? "bg-rose-400"
                      : "bg-amber-400"
                }`}
              />
              {githubConnected ? "Connected" : githubError ? "Error" : "Disconnected"}
            </span>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-white/[0.05]">
            <span className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <Cpu className="h-3 w-3 text-zinc-500" aria-hidden="true" />
              AI Engine
            </span>
            <span
              className={`truncate max-w-[120px] font-mono text-[11px] ${
                connection.ai.available ? "text-zinc-200" : "text-zinc-500"
              }`}
              title={
                connection.ai.available
                  ? `${connection.ai.provider} (${connection.ai.model})`
                  : connection.ai.error || "Unavailable"
              }
            >
              {connection.ai.available
                ? `${connection.ai.provider}:${connection.ai.model}`
                : "Unavailable"}
            </span>
          </div>
        </div>

        {/* User / Profile Section */}
        {githubConnected && connection.github.user ? (
          <a
            href={connection.github.user.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 transition-colors hover:border-white/[0.12] hover:bg-white/[0.05]"
          >
            {connection.github.user.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={connection.github.user.avatarUrl}
                alt={connection.github.user.login}
                className="h-8 w-8 rounded-full border border-white/10 object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800 text-zinc-300">
                <User className="h-4 w-4" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-zinc-100">
                {connection.github.user.name || connection.github.user.login}
              </p>
              <p className="truncate font-mono text-[11px] text-zinc-500">
                @{connection.github.user.login}
              </p>
            </div>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => handleNav("settings")}
            className="flex w-full items-center gap-3 rounded-lg border border-dashed border-white/10 bg-white/[0.02] p-2.5 text-left transition-colors hover:border-white/20 hover:bg-white/[0.04]"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800/80 text-zinc-400">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-zinc-300">
                No GitHub Profile
              </p>
              <p className="truncate text-[11px] text-zinc-500">
                Configure credentials
              </p>
            </div>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
          />
          <div className="fixed inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
