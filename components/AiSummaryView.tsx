import {
  AlertTriangle,
  Cpu,
  FlaskConical,
  ListChecks,
  Sparkles,
} from "lucide-react";
import type { PullRequestSummary } from "@/lib/types";

interface AiSummaryViewProps {
  summary: PullRequestSummary;
}

export function AiSummaryView({ summary }: AiSummaryViewProps) {
  const sections = [
    {
      title: "Key Changes",
      icon: ListChecks,
      items: summary.keyChanges,
      accent: "text-emerald-400",
    },
    {
      title: "Important Technical Details",
      icon: Cpu,
      items: summary.technicalDetails,
      accent: "text-sky-400",
    },
    {
      title: "Potential Risks",
      icon: AlertTriangle,
      items: summary.potentialRisks,
      accent: "text-amber-400",
    },
    {
      title: "Testing Information",
      icon: FlaskConical,
      items: summary.testingInfo,
      accent: "text-violet-400",
    },
  ].filter((section) => section.items.length > 0);

  return (
    <div className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0c0c0f] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-400" aria-hidden="true" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            AI Summary
          </h4>
        </div>

        {(summary.provider || summary.model) && (
          <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] text-zinc-400">
            {[summary.provider, summary.model].filter(Boolean).join(" · ")}
          </span>
        )}
      </div>

      {summary.overview && (
        <div>
          <h5 className="text-xs font-medium text-zinc-400">Overview</h5>
          <p className="mt-1 text-sm leading-relaxed text-zinc-200 whitespace-pre-line">
            {summary.overview}
          </p>
        </div>
      )}

      {sections.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <div
                key={section.title}
                className="rounded-lg border border-white/[0.06] bg-[#111115] p-3"
              >
                <div className="flex items-center gap-2">
                  <Icon className={`h-3.5 w-3.5 ${section.accent}`} aria-hidden="true" />
                  <h5 className="text-xs font-semibold text-zinc-200">{section.title}</h5>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {section.items.map((item, idx) => (
                    <li
                      key={`${section.title}-${idx}`}
                      className="flex items-start gap-2 text-xs leading-relaxed text-zinc-300"
                    >
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-zinc-500" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
