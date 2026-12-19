import { prisma } from '../database/client.js';
import {
  fetchWorkflowRunDetails,
  fetchWorkflowRuns,
  getActiveRepository,
  type WorkflowJobPayload,
} from './githubService.js';
import { getPipelineMonitoringStageStatus } from './monitoringService.js';
import { getSecurityPipelineStageStatus } from './securityService.js';

export type PipelineStageStatus =
  | 'success'
  | 'failed'
  | 'running'
  | 'pending'
  | 'skipped'
  | 'not_configured';

interface StageDef {
  key: string;
  label: string;
  match: string[];
}

const STAGE_DEFS: StageDef[] = [
  { key: 'source', label: 'Source', match: ['checkout', 'source', 'git'] },
  { key: 'code', label: 'Code', match: ['lint', 'format', 'typecheck', 'code'] },
  { key: 'build', label: 'Build', match: ['build', 'compile', 'package'] },
  { key: 'test', label: 'Test', match: ['test', 'vitest', 'playwright', 'qa', 'unit'] },
  { key: 'security', label: 'Security Scan', match: ['security', 'audit', 'trivy', 'gitleaks', 'scan'] },
  { key: 'release', label: 'Release', match: ['release', 'artifact', 'pages', 'tag'] },
  { key: 'deploy', label: 'Deploy', match: ['deploy', 'publish'] },
  { key: 'monitor', label: 'Monitor', match: ['monitor', 'health', 'verify'] },
];

function matchJobsForStage(stage: StageDef, jobs: WorkflowJobPayload[]): WorkflowJobPayload[] {
  return jobs.filter((job) => {
    const jobText = `${job.name} ${(job.steps ?? []).map((s) => s.name).join(' ')}`.toLowerCase();
    return stage.match.some((kw) => jobText.includes(kw));
  });
}

function resolveCiJobsStatus(
  matchedJobs: WorkflowJobPayload[],
  runStatus: string | null
): {
  status: PipelineStageStatus;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
} {
  if (matchedJobs.length === 0) {
    return {
      status: runStatus === 'completed' ? 'skipped' : 'pending',
      startedAt: null,
      completedAt: null,
      durationMs: null,
    };
  }

  const hasFailure = matchedJobs.some(
    (j) => j.conclusion === 'failure' || j.conclusion === 'timed_out'
  );
  const hasRunning = matchedJobs.some((j) => j.status === 'in_progress' || j.status === 'queued');
  const hasCancelled = matchedJobs.some((j) => j.conclusion === 'cancelled');
  const allSuccess = matchedJobs.every((j) => j.conclusion === 'success');

  let status: PipelineStageStatus = 'pending';
  if (hasFailure) status = 'failed';
  else if (hasRunning) status = 'running';
  else if (hasCancelled) status = 'skipped';
  else if (allSuccess) status = 'success';

  const starts = matchedJobs.map((j) => j.started_at).filter(Boolean) as string[];
  const ends = matchedJobs.map((j) => j.completed_at).filter(Boolean) as string[];
  const startedAt = starts.sort()[0] ?? null;
  const completedAt = ends.sort().reverse()[0] ?? null;
  const durationMs =
    startedAt && completedAt
      ? Math.max(0, new Date(completedAt).getTime() - new Date(startedAt).getTime())
      : null;

  return { status, startedAt, completedAt, durationMs };
}

export async function getPipelineStatus(requestedRunId?: string) {
  const activeRepo = await getActiveRepository();
  const connected = Boolean(activeRepo && activeRepo.connectionStatus === 'connected');

  let runs: Array<{
    id: number;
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
    startedAt: Date | null;
    completedAt: Date | null;
    durationMs: number | null;
  }> = [];
  let githubWarning: string | undefined;

  if (connected) {
    const runsRes = await fetchWorkflowRuns({ perPage: 20 });
    runs = runsRes.runs;
    githubWarning = runsRes.warning;
  }

  const targetRunId = requestedRunId || runs[0]?.githubRunId || null;
  let selectedRun: {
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
  } | null = null;
  let jobs: WorkflowJobPayload[] = [];

  if (connected && targetRunId) {
    try {
      const details = await fetchWorkflowRunDetails(targetRunId);
      selectedRun = details.run;
      jobs = details.jobs;
    } catch (err) {
      const cached = await prisma.workflowRun.findUnique({
        where: { githubRunId: targetRunId },
      });
      if (cached) {
        selectedRun = {
          githubRunId: cached.githubRunId,
          name: cached.name,
          runNumber: cached.runNumber,
          branch: cached.branch,
          commitSha: cached.commitSha,
          commitMessage: cached.commitMessage,
          actor: cached.actor,
          event: cached.event,
          status: cached.status,
          conclusion: cached.conclusion,
          htmlUrl: cached.htmlUrl,
          startedAt: (cached.startedAt ?? cached.createdAt).toISOString(),
          completedAt: cached.completedAt?.toISOString() ?? null,
          durationMs: cached.durationMs,
        };
        jobs = cached.jobsJson ? (JSON.parse(cached.jobsJson) as WorkflowJobPayload[]) : [];
      }
      githubWarning =
        githubWarning || (err instanceof Error ? err.message : 'Unable to load workflow run details');
    }
  }

  const [securityStage, monitoringStage] = await Promise.all([
    getSecurityPipelineStageStatus(),
    getPipelineMonitoringStageStatus(),
  ]);

  const stages = STAGE_DEFS.map((def) => {
    const matchedJobs = selectedRun ? matchJobsForStage(def, jobs) : [];

    if (def.key === 'security') {
      const ciStatus = selectedRun ? resolveCiJobsStatus(matchedJobs, selectedRun.status) : null;
      let status: PipelineStageStatus = securityStage.status;

      if (securityStage.status === 'running' || ciStatus?.status === 'running') {
        status = 'running';
      } else if (securityStage.status === 'failed' || ciStatus?.status === 'failed') {
        status = 'failed';
      } else if (securityStage.status === 'success' || ciStatus?.status === 'success') {
        status = 'success';
      } else if (securityStage.status === 'not_configured') {
        status = 'not_configured';
      } else {
        status = 'pending';
      }

      const errorParts: string[] = [];
      for (const s of securityStage.scanners) {
        if (s.status === 'fail' || s.status === 'error') {
          errorParts.push(`${s.scanner}: ${s.summary}`);
        }
      }

      return {
        key: def.key,
        label: def.label,
        status,
        source: 'security-scanner' as const,
        startedAt: securityStage.lastExecutedAt ?? ciStatus?.startedAt ?? null,
        completedAt: securityStage.lastExecutedAt ?? ciStatus?.completedAt ?? null,
        durationMs: ciStatus?.durationMs ?? null,
        errorMessage: errorParts.length > 0 ? errorParts.join(' | ') : null,
        matchedJobs,
        securityDetails: securityStage,
      };
    }

    if (def.key === 'monitor') {
      const ciStatus = selectedRun ? resolveCiJobsStatus(matchedJobs, selectedRun.status) : null;
      let status: PipelineStageStatus = monitoringStage.status;
      if (ciStatus?.status === 'failed' && status === 'pending') {
        status = 'failed';
      }

      const failedMsgs = monitoringStage.targets
        .filter((t) => t.latestCheck && !t.latestCheck.success)
        .map((t) => `${t.name}: ${t.latestCheck?.errorDetails || `HTTP ${t.latestCheck?.httpStatus}`}`);

      return {
        key: def.key,
        label: def.label,
        status,
        source: 'http-monitoring' as const,
        startedAt: monitoringStage.lastCheckedAt,
        completedAt: monitoringStage.lastCheckedAt,
        durationMs: monitoringStage.avgLatencyMs,
        errorMessage: failedMsgs.length > 0 ? failedMsgs.join(' | ') : null,
        matchedJobs,
        monitoringDetails: monitoringStage,
      };
    }

    if (!connected || !selectedRun) {
      return {
        key: def.key,
        label: def.label,
        status: 'not_configured' as PipelineStageStatus,
        source: 'github-actions' as const,
        startedAt: null,
        completedAt: null,
        durationMs: null,
        errorMessage: null,
        matchedJobs: [] as WorkflowJobPayload[],
      };
    }

    if (def.key === 'source') {
      return {
        key: def.key,
        label: def.label,
        status: 'success' as PipelineStageStatus,
        source: 'github-actions' as const,
        startedAt: selectedRun.startedAt,
        completedAt: selectedRun.startedAt,
        durationMs: null,
        errorMessage: null,
        matchedJobs: [] as WorkflowJobPayload[],
      };
    }

    const ci = resolveCiJobsStatus(matchedJobs, selectedRun.status);
    const failedJob = matchedJobs.find(
      (j) => j.conclusion === 'failure' || j.conclusion === 'timed_out'
    );

    return {
      key: def.key,
      label: def.label,
      status: ci.status,
      source: 'github-actions' as const,
      startedAt: ci.startedAt,
      completedAt: ci.completedAt,
      durationMs: ci.durationMs,
      errorMessage: failedJob
        ? `Job "${failedJob.name}" finished with ${failedJob.conclusion}`
        : null,
      matchedJobs,
    };
  });

  return {
    connected,
    repository: activeRepo,
    warning: githubWarning,
    runs,
    selectedRun,
    stages,
    securitySummary: securityStage,
    monitoringSummary: monitoringStage,
    generatedAt: new Date().toISOString(),
  };
}
