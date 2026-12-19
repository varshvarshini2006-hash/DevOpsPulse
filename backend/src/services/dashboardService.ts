import { prisma } from '../database/client.js';
import {
  fetchDeployments,
  fetchWorkflowRuns,
  getActiveRepository,
} from './githubService.js';
import { getMonitoringStatus, getPipelineMonitoringStageStatus } from './monitoringService.js';
import { getSecurityPipelineStageStatus } from './securityService.js';

export async function getDashboardData(days = 30) {
  const activeRepo = await getActiveRepository();
  const isConnected = Boolean(activeRepo && activeRepo.connectionStatus === 'connected');

  let runs: Array<{
    id: number;
    githubRunId: string;
    name: string;
    branch: string;
    commitSha: string;
    commitMessage: string | null;
    actor: string | null;
    status: string;
    conclusion: string | null;
    htmlUrl: string;
    startedAt: Date | null;
    completedAt: Date | null;
    durationMs: number | null;
  }> = [];

  let deployments: Array<{
    id: number;
    githubDeploymentId: string;
    environment: string;
    version: string | null;
    commitSha: string;
    workflowName: string | null;
    url: string | null;
    status: string;
    deployedAt: Date;
  }> = [];

  let githubWarning: string | undefined;

  if (isConnected) {
    const [runsRes, depsRes] = await Promise.all([
      fetchWorkflowRuns({ perPage: 50, days: days > 0 ? days : undefined }),
      fetchDeployments(),
    ]);
    runs = runsRes.runs;
    deployments = depsRes.deployments;
    githubWarning = runsRes.warning || depsRes.warning;
  }

  const totalRuns = runs.length;
  const successfulRuns = runs.filter((r) => r.conclusion === 'success').length;
  const failedRuns = runs.filter(
    (r) => r.conclusion === 'failure' || r.conclusion === 'timed_out'
  ).length;
  const completedRuns = runs.filter((r) => r.status === 'completed');
  const successRate =
    completedRuns.length > 0
      ? Number(((successfulRuns / completedRuns.length) * 100).toFixed(1))
      : null;

  const durations = runs
    .map((r) => r.durationMs)
    .filter((d): d is number => typeof d === 'number' && d >= 0);
  const avgDurationMs =
    durations.length > 0
      ? Math.round(durations.reduce((sum, d) => sum + d, 0) / durations.length)
      : null;

  // Build daily workflow chart series from actual workflow runs
  const dayBuckets = new Map<
    string,
    { date: string; success: number; failure: number; cancelled: number; inProgress: number }
  >();

  for (const run of runs) {
    if (!run.startedAt) continue;
    const dayKey = run.startedAt.toISOString().slice(0, 10);
    const bucket = dayBuckets.get(dayKey) ?? {
      date: dayKey,
      success: 0,
      failure: 0,
      cancelled: 0,
      inProgress: 0,
    };

    if (run.status === 'in_progress' || run.status === 'queued') {
      bucket.inProgress += 1;
    } else if (run.conclusion === 'success') {
      bucket.success += 1;
    } else if (run.conclusion === 'failure' || run.conclusion === 'timed_out') {
      bucket.failure += 1;
    } else if (run.conclusion === 'cancelled' || run.conclusion === 'skipped') {
      bucket.cancelled += 1;
    }
    dayBuckets.set(dayKey, bucket);
  }

  const chartSeries = Array.from(dayBuckets.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  // Latest security scans (one latest record per scanner)
  const latestScans = await prisma.securityScan.findMany({
    orderBy: { scanTime: 'desc' },
    take: 20,
  });

  const latestByScanner = new Map<string, (typeof latestScans)[number]>();
  for (const scan of latestScans) {
    if (!latestByScanner.has(scan.scanner)) {
      latestByScanner.set(scan.scanner, scan);
    }
  }
  const securityScansSummary = Array.from(latestByScanner.values());

  const executedScans = securityScansSummary.filter(
    (s) => s.status === 'pass' || s.status === 'fail'
  );
  const totalSecurityFindings =
    executedScans.length > 0
      ? executedScans.reduce(
          (sum, s) => sum + s.criticalCount + s.highCount + s.mediumCount + s.lowCount,
          0
        )
      : null;

  const [monitoring, securityStage] = await Promise.all([
    getMonitoringStatus(),
    getSecurityPipelineStageStatus(),
  ]);
  const monitoringStage = await getPipelineMonitoringStageStatus(monitoring);
  const latestDeployment = deployments[0] ?? null;

  // Determine real production status from latest frontend/production check or latest deployment
  const frontendTarget = monitoring.targets.find((t) => t.target.type === 'frontend');
  const backendTarget = monitoring.targets.find((t) => t.target.type === 'backend');
  let productionStatus: 'healthy' | 'degraded' | 'down' | 'unknown' = 'unknown';

  if (frontendTarget?.latestCheck || backendTarget?.latestCheck) {
    const checks = [frontendTarget?.latestCheck, backendTarget?.latestCheck].filter(Boolean);
    const allOk = checks.every((c) => c!.success);
    const anyOk = checks.some((c) => c!.success);
    if (allOk) productionStatus = 'healthy';
    else if (anyOk) productionStatus = 'degraded';
    else productionStatus = 'down';
  } else if (latestDeployment) {
    productionStatus =
      latestDeployment.status === 'success'
        ? 'healthy'
        : latestDeployment.status === 'failure' || latestDeployment.status === 'error'
          ? 'down'
          : 'unknown';
  }

  return {
    connected: isConnected,
    repository: activeRepo,
    warning: githubWarning,
    kpis: {
      totalWorkflowRuns: isConnected ? totalRuns : null,
      successfulWorkflowRuns: isConnected ? successfulRuns : null,
      failedWorkflowRuns: isConnected ? failedRuns : null,
      successRate,
      latestDeployment,
      productionStatus,
      avgWorkflowDurationMs: avgDurationMs,
      latestSecurityFindings: totalSecurityFindings,
      securityScansExecuted: executedScans.length,
      securityStatus: securityStage.status,
      lastSecurityScanAt: securityStage.lastExecutedAt,
      monitoringStatus: monitoringStage.status,
      overallUptimePercent: monitoringStage.overallUptimePercent,
      avgMonitoringLatencyMs: monitoringStage.avgLatencyMs,
      lastMonitoringCheckAt: monitoringStage.lastCheckedAt,
    },
    workflowChart: chartSeries,
    recentActivity: runs.slice(0, 12),
    deployments: deployments.slice(0, 10),
    securitySummary: securityScansSummary,
    monitoringSummary: monitoring,
  };
}
