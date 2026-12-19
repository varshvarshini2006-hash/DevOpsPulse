export interface RepositoryRecord {
  id: number;
  owner: string;
  name: string;
  url: string;
  defaultBranch: string;
  description: string | null;
  isPrivate: boolean;
  connectionStatus: string;
  lastError: string | null;
  lastSyncedAt: string | null;
  rateLimitLimit: number | null;
  rateLimitRemaining: number | null;
  rateLimitResetAt: string | null;
}

export interface WorkflowRunRecord {
  id: number;
  githubRunId: string;
  name: string;
  workflowId: string | null;
  runNumber: number | null;
  branch: string;
  commitSha: string;
  commitMessage: string | null;
  actor: string | null;
  event: string | null;
  status: string;
  conclusion: string | null;
  htmlUrl: string;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
}

export interface WorkflowJobStep {
  name: string;
  status: string;
  conclusion: string | null;
  number: number;
  started_at: string | null;
  completed_at: string | null;
}

export interface WorkflowJob {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  started_at: string | null;
  completed_at: string | null;
  html_url: string;
  steps?: WorkflowJobStep[];
}

export interface WorkflowRunDetailsResponse {
  run: {
    githubRunId: string;
    name: string;
    runNumber: number | null;
    branch: string;
    commitSha: string;
    commitMessage: string | null;
    actor: string | null;
    event: string | null;
    status: string;
    conclusion: string | null;
    htmlUrl: string;
    startedAt: string;
    completedAt: string | null;
    durationMs: number | null;
  };
  jobs: WorkflowJob[];
  rateLimit?: RateLimitInfo;
}

export interface DeploymentRecord {
  id: number;
  githubDeploymentId: string;
  environment: string;
  version: string | null;
  commitSha: string;
  workflowName: string | null;
  url: string | null;
  status: string;
  description: string | null;
  deployedAt: string;
}

export interface MonitoringTargetRecord {
  id: number;
  name: string;
  url: string;
  type: 'backend' | 'frontend' | 'external' | string;
  enabled: boolean;
}

export interface MonitoringCheckRecord {
  id: number;
  targetName: string;
  targetUrl: string;
  targetType: string;
  httpStatus: number | null;
  responseTimeMs: number;
  success: boolean;
  errorDetails: string | null;
  checkedAt: string;
}

export interface MonitoringTargetSummary {
  target: MonitoringTargetRecord;
  totalChecks: number;
  successfulChecks: number;
  failedChecks: number;
  uptimePercent: number | null;
  avgResponseTimeMs: number | null;
  latestCheck: MonitoringCheckRecord | null;
  lastSuccessfulCheck: MonitoringCheckRecord | null;
  lastFailedCheck: MonitoringCheckRecord | null;
}

export interface MonitoringStatusResponse {
  targets: MonitoringTargetSummary[];
  recentErrors: MonitoringCheckRecord[];
  intervalMs: number;
  hostMetricsAvailable: boolean;
  hostMetricsNote: string;
}

export interface SecurityFinding {
  packageName: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  advisory: string;
  installedVersion: string;
  recommendedFix: string;
  url?: string;
}

export interface SecurityScanRecord {
  id: number;
  scanner: string;
  target: string;
  scanTime: string;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  infoCount: number;
  status: 'pass' | 'fail' | 'not_executed' | 'error' | string;
  summary: string;
  findings?: SecurityFinding[];
  hasDownloadableReport?: boolean;
}

export interface RateLimitInfo {
  limit: number | null;
  remaining: number | null;
  resetAt: string | null;
}

export interface WorkflowChartPoint {
  date: string;
  success: number;
  failure: number;
  cancelled: number;
  inProgress: number;
}

export interface DashboardResponse {
  connected: boolean;
  repository: RepositoryRecord | null;
  warning?: string;
  kpis: {
    totalWorkflowRuns: number | null;
    successfulWorkflowRuns: number | null;
    failedWorkflowRuns: number | null;
    successRate: number | null;
    latestDeployment: DeploymentRecord | null;
    productionStatus: 'healthy' | 'degraded' | 'down' | 'unknown';
    avgWorkflowDurationMs: number | null;
    latestSecurityFindings: number | null;
    securityScansExecuted: number;
    securityStatus?: PipelineStageStatus;
    lastSecurityScanAt?: string | null;
    monitoringStatus?: PipelineStageStatus;
    overallUptimePercent?: number | null;
    avgMonitoringLatencyMs?: number | null;
    lastMonitoringCheckAt?: string | null;
  };
  workflowChart: WorkflowChartPoint[];
  recentActivity: WorkflowRunRecord[];
  deployments: DeploymentRecord[];
  securitySummary: SecurityScanRecord[];
  monitoringSummary: MonitoringStatusResponse;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  timestamp: string;
  uptimeSeconds: number;
  database: 'connected' | 'error';
}

export interface GitHubCommit {
  sha: string;
  shortSha: string;
  message: string;
  fullMessage: string;
  authorName: string;
  avatarUrl: string | null;
  date: string;
  htmlUrl: string;
}

export interface GitHubBranch {
  name: string;
  protected: boolean;
  commit: { sha: string; url: string };
}

export interface GitHubRelease {
  id: number;
  tag_name: string;
  name: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string;
  html_url: string;
}

export type PipelineStageStatus =
  | 'success'
  | 'failed'
  | 'running'
  | 'pending'
  | 'skipped'
  | 'not_configured';

export interface SecurityStageDetails {
  status: PipelineStageStatus;
  lastExecutedAt: string | null;
  executedCount: number;
  totalFindings: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  scanners: Array<{
    id: number;
    scanner: string;
    target: string;
    status: string;
    summary: string;
    scanTime: string;
    criticalCount: number;
    highCount: number;
    mediumCount: number;
    lowCount: number;
    infoCount: number;
  }>;
}

export interface MonitoringStageDetails {
  status: PipelineStageStatus;
  lastCheckedAt: string | null;
  totalTargets: number;
  healthyTargets: number;
  failedTargets: number;
  avgLatencyMs: number | null;
  overallUptimePercent: number | null;
  intervalMs: number;
  targets: Array<{
    id: number;
    name: string;
    url: string;
    type: string;
    uptimePercent: number | null;
    avgResponseTimeMs: number | null;
    totalChecks: number;
    latestCheck: {
      httpStatus: number | null;
      responseTimeMs: number;
      success: boolean;
      errorDetails: string | null;
      checkedAt: string;
    } | null;
  }>;
}

export interface PipelineStageRecord {
  key: string;
  label: string;
  status: PipelineStageStatus;
  source: 'github-actions' | 'security-scanner' | 'http-monitoring';
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  errorMessage: string | null;
  matchedJobs: WorkflowJob[];
  securityDetails?: SecurityStageDetails;
  monitoringDetails?: MonitoringStageDetails;
}

export interface PipelineStatusResponse {
  connected: boolean;
  repository: RepositoryRecord | null;
  warning?: string;
  runs: WorkflowRunRecord[];
  selectedRun: WorkflowRunDetailsResponse['run'] | null;
  stages: PipelineStageRecord[];
  securitySummary: SecurityStageDetails;
  monitoringSummary: MonitoringStageDetails;
  generatedAt: string;
}
