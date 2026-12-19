import { env } from '../config/env.js';
import { prisma } from '../database/client.js';
import { logger } from '../utils/logger.js';

let schedulerHandle: NodeJS.Timeout | null = null;
let monitoringCheckInProgress = false;
let seedInFlight: Promise<void> | null = null;

export function isMonitoringCheckRunning(): boolean {
  return monitoringCheckInProgress;
}

const DEFAULT_MONITORING_TARGETS = [
  {
    name: 'Backend API Health',
    url: env.MONITOR_BACKEND_URL,
    type: 'backend',
    enabled: true,
  },
  {
    name: 'Frontend Application',
    url: env.MONITOR_FRONTEND_URL,
    type: 'frontend',
    enabled: true,
  },
];

export async function ensureDefaultTargets() {
  if (!seedInFlight) {
    seedInFlight = (async () => {
      const count = await prisma.monitoringTarget.count();
      if (count === 0) {
        for (const target of DEFAULT_MONITORING_TARGETS) {
          await prisma.monitoringTarget.upsert({
            where: { name: target.name },
            update: {},
            create: target,
          });
        }
      }
    })().finally(() => {
      seedInFlight = null;
    });
  }
  return seedInFlight;
}

export async function checkSingleTarget(target: {
  name: string;
  url: string;
  type: string;
}) {
  const started = performance.now();
  let httpStatus: number | null = null;
  let success = false;
  let errorDetails: string | null = null;

  try {
    const response = await fetch(target.url, {
      method: 'GET',
      signal: AbortSignal.timeout(env.MONITOR_TIMEOUT_MS),
      headers: {
        'User-Agent': 'DevOpsPulse-Monitor/2.0',
      },
    });
    httpStatus = response.status;
    success = response.ok;
    if (!response.ok) {
      errorDetails = `HTTP ${response.status} ${response.statusText}`;
    }
  } catch (err) {
    success = false;
    errorDetails = err instanceof Error ? err.message : 'Request failed';
  }

  const responseTimeMs = Math.max(1, Math.round(performance.now() - started));

  const record = await prisma.monitoringCheck.create({
    data: {
      targetName: target.name,
      targetUrl: target.url,
      targetType: target.type,
      httpStatus,
      responseTimeMs,
      success,
      errorDetails,
    },
  });

  return record;
}

export async function runAllMonitoringChecks() {
  await ensureDefaultTargets();
  const targets = await prisma.monitoringTarget.findMany({
    where: { enabled: true },
    orderBy: { id: 'asc' },
  });

  monitoringCheckInProgress = true;
  try {
    const checks = await Promise.all(targets.map((t) => checkSingleTarget(t)));
    return checks;
  } finally {
    monitoringCheckInProgress = false;
  }
}

export async function getPipelineMonitoringStageStatus(
  preloadedStatus?: Awaited<ReturnType<typeof getMonitoringStatus>>
) {
  const statusData = preloadedStatus ?? (await getMonitoringStatus());
  const enabledTargets = statusData.targets.filter((t) => t.target.enabled);

  let status: 'running' | 'pending' | 'success' | 'failed' | 'not_configured' = 'pending';

  if (monitoringCheckInProgress) {
    status = 'running';
  } else if (enabledTargets.length === 0) {
    status = 'not_configured';
  } else {
    const withChecks = enabledTargets.filter((t) => t.latestCheck !== null);
    if (withChecks.length === 0) {
      status = 'pending';
    } else if (withChecks.some((t) => !t.latestCheck!.success)) {
      status = 'failed';
    } else if (withChecks.length < enabledTargets.length) {
      status = 'pending';
    } else {
      status = 'success';
    }
  }

  const checkTimes = enabledTargets
    .map((t) => t.latestCheck?.checkedAt)
    .filter((d): d is Date => Boolean(d))
    .map((d) => d.toISOString())
    .sort()
    .reverse();

  const healthyTargets = enabledTargets.filter((t) => t.latestCheck?.success).length;
  const failedTargets = enabledTargets.filter((t) => t.latestCheck && !t.latestCheck.success).length;
  const latencies = enabledTargets
    .map((t) => t.latestCheck?.responseTimeMs)
    .filter((ms): ms is number => typeof ms === 'number');
  const avgLatencyMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((sum, ms) => sum + ms, 0) / latencies.length)
      : null;

  const uptimes = enabledTargets
    .map((t) => t.uptimePercent)
    .filter((u): u is number => typeof u === 'number');
  const overallUptimePercent =
    uptimes.length > 0
      ? Number((uptimes.reduce((sum, u) => sum + u, 0) / uptimes.length).toFixed(2))
      : null;

  return {
    status,
    lastCheckedAt: checkTimes[0] ?? null,
    totalTargets: enabledTargets.length,
    healthyTargets,
    failedTargets,
    avgLatencyMs,
    overallUptimePercent,
    intervalMs: statusData.intervalMs,
    targets: enabledTargets.map((t) => ({
      id: t.target.id,
      name: t.target.name,
      url: t.target.url,
      type: t.target.type,
      uptimePercent: t.uptimePercent,
      avgResponseTimeMs: t.avgResponseTimeMs,
      totalChecks: t.totalChecks,
      latestCheck: t.latestCheck
        ? {
            httpStatus: t.latestCheck.httpStatus,
            responseTimeMs: t.latestCheck.responseTimeMs,
            success: t.latestCheck.success,
            errorDetails: t.latestCheck.errorDetails,
            checkedAt: t.latestCheck.checkedAt.toISOString(),
          }
        : null,
    })),
  };
}

export async function getMonitoringStatus() {
  await ensureDefaultTargets();
  const targets = await prisma.monitoringTarget.findMany({
    orderBy: { id: 'asc' },
  });

  const targetSummaries = await Promise.all(
    targets.map(async (target) => {
      const checks = await prisma.monitoringCheck.findMany({
        where: { targetName: target.name },
        orderBy: { checkedAt: 'desc' },
        take: 100,
      });

      const totalChecks = checks.length;
      const successfulChecks = checks.filter((c) => c.success).length;
      const failedChecks = totalChecks - successfulChecks;
      const uptimePercent =
        totalChecks > 0 ? Number(((successfulChecks / totalChecks) * 100).toFixed(2)) : null;
      const avgResponseTimeMs =
        totalChecks > 0
          ? Math.round(checks.reduce((sum, c) => sum + c.responseTimeMs, 0) / totalChecks)
          : null;

      const latest = checks[0] ?? null;
      const lastSuccess = checks.find((c) => c.success) ?? null;
      const lastFailure = checks.find((c) => !c.success) ?? null;

      return {
        target,
        totalChecks,
        successfulChecks,
        failedChecks,
        uptimePercent,
        avgResponseTimeMs,
        latestCheck: latest,
        lastSuccessfulCheck: lastSuccess,
        lastFailedCheck: lastFailure,
      };
    })
  );

  const recentErrors = await prisma.monitoringCheck.findMany({
    where: { success: false },
    orderBy: { checkedAt: 'desc' },
    take: 20,
  });

  return {
    targets: targetSummaries,
    recentErrors,
    intervalMs: env.MONITOR_INTERVAL_MS,
    hostMetricsAvailable: false,
    hostMetricsNote:
      'Host resource metrics unavailable: static/external targets such as GitHub Pages do not expose CPU or RAM telemetry.',
  };
}

export async function getMonitoringHistory(limit = 60, targetName?: string) {
  const where = targetName ? { targetName } : {};
  const records = await prisma.monitoringCheck.findMany({
    where,
    orderBy: { checkedAt: 'desc' },
    take: limit,
  });
  return records.reverse();
}

export async function upsertMonitoringTarget(input: {
  name: string;
  url: string;
  type: 'backend' | 'frontend' | 'external';
  enabled?: boolean;
}) {
  return prisma.monitoringTarget.upsert({
    where: { name: input.name },
    update: {
      url: input.url,
      type: input.type,
      enabled: input.enabled ?? true,
    },
    create: {
      name: input.name,
      url: input.url,
      type: input.type,
      enabled: input.enabled ?? true,
    },
  });
}

export function startMonitoringScheduler() {
  if (schedulerHandle || env.NODE_ENV === 'test') {
    return;
  }

  logger.info('Starting real HTTP monitoring scheduler', {
    intervalMs: env.MONITOR_INTERVAL_MS,
  });

  // Perform an initial check shortly after startup once frontend/backend are listening
  setTimeout(() => {
    runAllMonitoringChecks().catch((err) => {
      logger.warn('Initial monitoring check failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, 4000);

  schedulerHandle = setInterval(() => {
    runAllMonitoringChecks().catch((err) => {
      logger.warn('Scheduled monitoring check failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, env.MONITOR_INTERVAL_MS);
}

export function stopMonitoringScheduler() {
  if (schedulerHandle) {
    clearInterval(schedulerHandle);
    schedulerHandle = null;
  }
}
