import { Clock, GitMerge, GitPullRequest, Layers } from "lucide-react";
import type { DashboardStats } from "@/lib/types";

interface OverviewStatsProps {
  stats: DashboardStats | null;
  connected: boolean;
}

export function OverviewStats({ stats, connected }: OverviewStatsProps) {
  const cards = [
    {
      label: "Total Pull Requests",
      value: stats ? stats.total : null,
      icon: Layers,
      accent: "text-zinc-300",
      hint: connected ? "Fetched from active repo scope" : "Connect GitHub to measure",
    },
    {
      label: "Open Pull Requests",
      value: stats ? stats.open : null,
      icon: GitPullRequest,
      accent: "text-emerald-400",
      hint: connected ? "Awaiting review or merge" : "Connect GitHub to measure",
    },
    {
      label: "Merged Pull Requests",
      value: stats ? stats.merged : null,
      icon: GitMerge,
      accent: "text-violet-400",
      hint: connected ? "Landed in target branches" : "Connect GitHub to measure",
    },
    {
      label: "Recently Updated",
      value: stats ? stats.recentlyUpdated : null,
      icon: Clock,
      accent: "text-sky-400",
      hint: connected ? "Active in the last 7 days" : "Connect GitHub to measure",
    },
  ];

  return (
    <section aria-label="Pull request statistics">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-white/[0.08] bg-[#111115] p-4 transition-colors hover:border-white/[0.14]"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-400">{card.label}</span>
                <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.06] bg-white/[0.03]">
                  <Icon className={`h-3.5 w-3.5 ${card.accent}`} aria-hidden="true" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-100">
                  {card.value !== null ? card.value : "—"}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">{card.hint}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
