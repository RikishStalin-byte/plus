"use client";

import {
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  GitBranch,
  RefreshCw,
  Server,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import type { ConnectionStatus } from "@/lib/types";

interface SettingsViewProps {
  connection: ConnectionStatus;
  onRefresh: () => void;
  isRefreshing: boolean;
}

const ENV_TEMPLATE = `# Required for live GitHub Pull Requests
GITHUB_TOKEN=ghp_your_github_token
GITHUB_REPOS=owner/repo-one,owner/repo-two

# AI Summary Provider (choose one; local Ollama is auto-detected if running)
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=llama3
# OPENAI_API_KEY=sk-...
# GEMINI_API_KEY=...`;

export function SettingsView({
  connection,
  onRefresh,
  isRefreshing,
}: SettingsViewProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ENV_TEMPLATE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const { github, ai } = connection;

  return (
    <div className="space-y-6">
      {/* Header card */}
      <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#111115] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">
            Integration & Environment Diagnostics
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            All tokens and API keys are read strictly on the server and never exposed to
            the browser.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex h-9 items-center gap-2 self-start rounded-lg bg-zinc-100 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Re-check Connections
        </button>
      </div>

      {/* Integration Status Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* GitHub Status */}
        <section className="rounded-xl border border-white/[0.08] bg-[#111115] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03]">
                <GitBranch className="h-4 w-4 text-zinc-200" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">GitHub REST API</h3>
                <p className="text-xs text-zinc-400">
                  Pull request & repository synchronization
                </p>
              </div>
            </div>

            {github.connected ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Connected
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {github.mode === "error" ? "Error" : "Disconnected"}
              </span>
            )}
          </div>

          <dl className="space-y-2.5 border-t border-white/[0.06] pt-3 text-xs">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-zinc-400">Authenticated User</dt>
              <dd className="font-mono text-zinc-200">
                {github.user ? (
                  <a
                    href={github.user.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    @{github.user.login}
                    <ExternalLink className="h-3 w-3 text-zinc-500" />
                  </a>
                ) : (
                  <span className="text-zinc-500">Not authenticated</span>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-zinc-400">Repositories Discovered</dt>
              <dd className="font-mono text-zinc-200">{github.repositories.length}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-zinc-400">Active Scope</dt>
              <dd className="truncate max-w-[200px] font-mono text-zinc-200">
                {github.activeRepository ?? "None"}
              </dd>
            </div>
          </dl>

          {github.error && (
            <div className="rounded-lg border border-rose-500/20 bg-rose-500/[0.08] p-3 text-xs text-rose-200">
              {github.error}
            </div>
          )}

          {github.missingEnvVars.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-zinc-400">Missing variables:</p>
              <div className="flex flex-wrap gap-1.5">
                {github.missingEnvVars.map((envVar) => (
                  <span
                    key={envVar}
                    className="rounded border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-300"
                  >
                    {envVar}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* AI Engine Status */}
        <section className="rounded-xl border border-white/[0.08] bg-[#111115] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03]">
                <Cpu className="h-4 w-4 text-indigo-300" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">AI Summary Engine</h3>
                <p className="text-xs text-zinc-400">
                  Ollama (local), OpenAI, or Gemini integration
                </p>
              </div>
            </div>

            {ai.available ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Ready
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-0.5 text-xs font-medium text-zinc-300">
                <XCircle className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                Unavailable
              </span>
            )}
          </div>

          <dl className="space-y-2.5 border-t border-white/[0.06] pt-3 text-xs">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-zinc-400">Active Provider</dt>
              <dd className="font-mono text-zinc-200">{ai.provider}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-zinc-400">Model</dt>
              <dd className="font-mono text-zinc-200">{ai.model ?? "None detected"}</dd>
            </div>
          </dl>

          {ai.error && (
            <div className="rounded-lg border border-white/[0.08] bg-[#0c0c0f] p-3 text-xs text-zinc-400">
              {ai.error}
            </div>
          )}

          {!ai.available && (
            <p className="text-[11px] leading-relaxed text-zinc-500">
              To enable local AI summaries, run <code className="font-mono text-zinc-300">ollama serve</code>{" "}
              with <code className="font-mono text-zinc-300">llama3</code> pulled, or configure{" "}
              <code className="font-mono text-zinc-300">OPENAI_API_KEY</code> /{" "}
              <code className="font-mono text-zinc-300">GEMINI_API_KEY</code>.
            </p>
          )}
        </section>
      </div>

      {/* Environment Template */}
      <section className="rounded-xl border border-white/[0.08] bg-[#111115] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Server Environment Template (<code className="font-mono text-xs">.env.local</code>)
            </h3>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-8 items-center gap-1.5 self-start rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.07]"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {copied ? "Copied" : "Copy Template"}
          </button>
        </div>

        <pre className="mt-3 overflow-x-auto rounded-lg border border-white/[0.07] bg-[#09090b] p-4 font-mono text-xs leading-relaxed text-zinc-300">
          {ENV_TEMPLATE}
        </pre>

        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-white/[0.06] bg-[#0c0c0f] p-3 text-xs text-zinc-400">
          <Server className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
          <p>
            Restart the Next.js server after updating <code className="font-mono text-zinc-200">.env.local</code>{" "}
            and click <strong className="text-zinc-200">Re-check Connections</strong>.
          </p>
        </div>
      </section>
    </div>
  );
}
