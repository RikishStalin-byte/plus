# Plus — AI Pull Request Dashboard

A developer-focused GitHub Pull Request dashboard with structured AI-assisted review summaries.

## Features

- **Live GitHub Pull Request Tracking** — Connects to the GitHub REST API on the server to display open, merged, and closed pull requests across your repositories.
- **Structured AI Review Summaries** — Generates readable summaries grounded in PR descriptions and changed-file diffs, organized into Overview, Key Changes, Technical Details, Potential Risks, and Testing Information.
- **Repository & Search Filtering** — Switch between repositories, filter by PR status (`open`, `merged`, `closed`), sort by recent activity or PR number, and search by title, author, repository, or `#number`.
- **Resilient State Handling** — Validated API contracts, loading skeletons, honest disconnected/empty states, and actionable error recovery.

## Environment Variables

Copy `.env.example` to `.env.local` in the project root (the directory containing `package.json`) and configure your credentials:

```bash
# Required for live GitHub Pull Requests
GITHUB_TOKEN=ghp_your_personal_access_token
GITHUB_REPOS=owner/repository,owner/second-repo

# AI Summary Provider (optional; auto-detects OPENAI_API_KEY -> GEMINI_API_KEY -> local Ollama)
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=llama3
# OPENAI_API_KEY=sk-...
# GEMINI_API_KEY=...
```

> If `GITHUB_TOKEN` is omitted, the dashboard starts cleanly in an honest **Disconnected** state rather than displaying fake pull requests.

### Windows Environment-Variable Precedence

In Next.js, environment variables already set in your Windows **User** or **System** environment (`process.env`) take precedence over `.env.local`. If you previously set an older or expired `GITHUB_TOKEN` in Windows Environment Variables, Next.js will continue using that OS variable instead of `.env.local` until it is updated or removed.

To check or remove a stale `User`-scope `GITHUB_TOKEN` in PowerShell:

```powershell
# Check whether a User-scope GITHUB_TOKEN is set (prints True/False without exposing the secret)
$null -ne [Environment]::GetEnvironmentVariable("GITHUB_TOKEN", "User")

# Remove the stale User-scope variable so .env.local is used
[Environment]::SetEnvironmentVariable("GITHUB_TOKEN", $null, "User")
Remove-Item Env:GITHUB_TOKEN -ErrorAction SilentlyContinue
```

Open a new terminal and restart `npm run dev` (or `npm start`) after updating `.env.local` or Windows environment variables.

## Running Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Production Build

```bash
npm run build
npm start
```

### Optional Standalone Express Server

The repository also includes `server.js` (listening on port `3001` by default). Unlike Next.js, `server.js` does not load `.env.local` automatically. Pass `.env.local` explicitly with Node's `--env-file` flag (Node 20.6+):

```bash
node --env-file=.env.local server.js
```

Or export `GITHUB_TOKEN` / `GITHUB_REPOS` in your shell before running `npm run server`.

To route Next.js `/api/prs` through `server.js`, set `EXPRESS_BACKEND_URL=http://127.0.0.1:3001` in `.env.local`.

## AI Providers, Caching & Deployment Limitations

### Local Ollama vs. Cloud AI Providers

- **Local Ollama** (`http://127.0.0.1:11434`, default model `llama3`): Runs locally on your machine with no API key required. On CPU-only systems, summarizing an uncached PR typically takes ~35–140 seconds depending on PR size and whether the model is already loaded in memory.
- **Cloud hosting limitation**: Local Ollama (`127.0.0.1:11434`) is unreachable on cloud or serverless platforms (such as Vercel or Netlify). For cloud deployments, configure `OPENAI_API_KEY` or `GEMINI_API_KEY`, and be aware of your hosting provider's serverless function execution timeouts.

### Summary Caching Limitation

- Generated summaries are cached locally in `.plus-cache/summaries.json` (excluded from Git via `.gitignore`) so cached summaries persist across local server restarts and `next build` rebuilds.
- **Serverless limitation**: File-based caching in `.plus-cache/summaries.json` does **not** provide persistent shared storage on serverless or ephemeral-filesystem platforms (such as Vercel). Production cloud deployments requiring persistent or multi-instance summary caching need an external store (e.g., Redis/KV or a database).

## Quality Checks

```bash
npm run typecheck
npm run lint
npm run build
```
