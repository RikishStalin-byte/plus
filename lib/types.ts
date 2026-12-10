export type PullRequestStatus = "open" | "merged" | "closed";

export type SummaryStatus = "generated" | "not_generated" | "unavailable" | "error";

export interface PullRequestSummary {
  overview: string;
  keyChanges: string[];
  technicalDetails: string[];
  potentialRisks: string[];
  testingInfo: string[];
  model?: string;
  provider?: "ollama" | "openai" | "gemini";
  generatedAt?: string;
  rawText?: string;
}

export interface PullRequestBranch {
  head: string;
  base: string;
}

export interface PullRequestStats {
  additions?: number;
  deletions?: number;
  changedFiles?: number;
}

export interface PullRequest {
  id: string;
  number: number;
  title: string;
  repository: string;
  author: string;
  authorAvatarUrl?: string;
  status: PullRequestStatus;
  draft?: boolean;
  updatedAt: string;
  createdAt?: string;
  url: string;
  branch?: PullRequestBranch;
  stats?: PullRequestStats;
  body?: string;
  summary: PullRequestSummary | null;
  summaryStatus: SummaryStatus;
  summaryError?: string;
}

export interface GitHubUser {
  login: string;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
}

export interface GitHubConnectionStatus {
  connected: boolean;
  mode: "authenticated" | "disconnected" | "error";
  user?: GitHubUser;
  repositories: string[];
  activeRepository: string | null;
  missingEnvVars: string[];
  error?: string;
  errorCode?: string;
  errorDetails?: string;
}

export interface AiConnectionStatus {
  available: boolean;
  provider: "ollama" | "openai" | "gemini" | "none";
  model: string | null;
  missingConfig: string[];
  error?: string;
}

export interface ConnectionStatus {
  github: GitHubConnectionStatus;
  ai: AiConnectionStatus;
}

export interface DashboardStats {
  total: number;
  open: number;
  merged: number;
  closed: number;
  recentlyUpdated: number;
}

export interface ApiErrorInfo {
  code: string;
  message: string;
  details?: string;
}

export interface PrsApiResponse {
  ok: boolean;
  prs: PullRequest[];
  stats: DashboardStats | null;
  connection: ConnectionStatus;
  error: ApiErrorInfo | null;
  fetchedAt: string;
}

export interface SummarizeApiResponse {
  ok: boolean;
  repository: string;
  number: number;
  summary: PullRequestSummary | null;
  summaryStatus: SummaryStatus;
  error: ApiErrorInfo | null;
}

export type DashboardSection = "overview" | "pull-requests" | "ai-summaries" | "settings";
