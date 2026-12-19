import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitCommit,
  Rocket,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/StateFeedback';
import { StatusBadge } from '../components/StatusBadge';
import type { DashboardResponse } from '../types/api';
import { formatDateTime, formatDuration, formatRelativeTime } from '../utils/format';

export function DashboardPage({ refreshSignal }: { refreshSignal: number }) {
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getDashboard(days);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, refreshSignal]);

  if (loading && !data) {
    return <LoadingSkeleton cards={8} />;
  }

  if (error && !data) {
    return <ErrorBanner message={error} onRetry={loadDashboard} />;
  }

  const kpis = data?.kpis;
  const latestDep = kpis?.latestDeployment;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            CI/CD Intelligence Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Live metrics aggregated from GitHub Actions, SQLite telemetry, and local security scanners.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="date-range-select" className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Range:
          </label>
          <select
            id="date-range-select"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
            <option value={0}>All fetched runs</option>
          </select>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadDashboard} />}
      {data?.warning && <ErrorBanner message={`GitHub sync notice: ${data.warning}`} />}

      {/* 8 Overview KPI Cards */}
      <section aria-label="Overview KPIs" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Workflow Runs"
          value={kpis?.totalWorkflowRuns !== null && kpis?.totalWorkflowRuns !== undefined ? String(kpis.totalWorkflowRuns) : '—'}
          sub={data?.connected ? 'Fetched from GitHub Actions' : 'Connect repo to load'}
          icon={<Activity className="h-4 w-4 text-sky-500" />}
        />
        <KpiCard
          label="Successful Runs"
          value={kpis?.successfulWorkflowRuns !== null && kpis?.successfulWorkflowRuns !== undefined ? String(kpis.successfulWorkflowRuns) : '—'}
          sub="Conclusion: success"
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-500" />}
        />
        <KpiCard
          label="Failed Runs"
          value={kpis?.failedWorkflowRuns !== null && kpis?.failedWorkflowRuns !== undefined ? String(kpis.failedWorkflowRuns) : '—'}
          sub="Failure or timeout"
          icon={<XCircle className="h-4 w-4 text-rose-500" />}
        />
        <KpiCard
          label="Success Rate"
          value={kpis?.successRate !== null && kpis?.successRate !== undefined ? `${kpis.successRate}%` : '—'}
          sub="Across completed runs"
          icon={<TrendingUp className="h-4 w-4 text-indigo-500" />}
        />
        <KpiCard
          label="Latest Deployment"
          value={latestDep ? latestDep.environment : 'None'}
          sub={latestDep ? `${latestDep.version || latestDep.commitSha.slice(0, 7)} • ${formatRelativeTime(latestDep.deployedAt)}` : 'No GitHub deployments recorded'}
          icon={<Rocket className="h-4 w-4 text-sky-500" />}
        />
        <div className="rounded-xl border border-slate-200 bg-white/90 p-4 shadow-sm dark:border-slate-800/90 dark:bg-slate-900/70">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Production Status
            </span>
            <Activity className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <StatusBadge status={kpis?.productionStatus ?? 'unknown'} />
            {kpis?.overallUptimePercent !== null && kpis?.overallUptimePercent !== undefined && (
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                {kpis.overallUptimePercent}% uptime
              </span>
            )}
          </div>
          <p className="mt-2 truncate text-xs text-slate-500 dark:text-slate-400">
            {kpis?.lastMonitoringCheckAt
              ? `Checked ${formatRelativeTime(kpis.lastMonitoringCheckAt)} (${kpis.avgMonitoringLatencyMs ?? '—'} ms)`
              : 'Measured via real HTTP health checks'}
          </p>
        </div>
        <KpiCard
          label="Avg Workflow Duration"
          value={formatDuration(kpis?.avgWorkflowDurationMs)}
          sub="Actual run execution time"
          icon={<Clock className="h-4 w-4 text-amber-500" />}
        />
        <KpiCard
          label="Security Scan Findings"
          value={
            kpis?.securityScansExecuted
              ? String(kpis.latestSecurityFindings ?? 0)
              : kpis?.securityStatus === 'not_configured'
                ? 'Not configured'
                : 'Not run'
          }
          sub={
            kpis?.securityScansExecuted
              ? `Status: ${kpis.securityStatus ?? 'checked'} • ${formatRelativeTime(kpis.lastSecurityScanAt)}`
              : 'Run scan in Security Center or Pipeline'
          }
          icon={<ShieldAlert className="h-4 w-4 text-amber-500" />}
        />
      </section>

      {!data?.connected ? (
        <EmptyState
          title="No workflow runs found. Connect a GitHub repository to begin."
          description="Configure a public or private GitHub repository in GitHub & Settings to stream live workflow runs, commits, jobs, and deployment statuses."
          action={
            <Link
              to="/settings"
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
            >
              Connect Repository
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          }
        />
      ) : (
        <>
          {/* Workflow Activity Chart */}
          <section className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-sm dark:border-slate-800/90 dark:bg-slate-900/70">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Workflow Activity History
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Daily breakdown of real GitHub Actions run conclusions
                </p>
              </div>
              <Link
                to="/pipeline"
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                Inspect pipeline stages <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {data.workflowChart.length === 0 ? (
              <EmptyState
                title="No workflow runs in selected range"
                description="Trigger a GitHub Actions workflow or expand the date range filter above."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.workflowChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#1e293b',
                        borderRadius: '0.5rem',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="success" name="Success" stackId="a" fill="#10b981" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="failure" name="Failure" stackId="a" fill="#f43f5e" />
                    <Bar dataKey="cancelled" name="Cancelled" stackId="a" fill="#f59e0b" />
                    <Bar dataKey="inProgress" name="In Progress" stackId="a" fill="#0ea5e9" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Recent Activity Table */}
            <section className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-sm dark:border-slate-800/90 dark:bg-slate-900/70 lg:col-span-2">
              <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-white">
                Recent Workflow & Commit Activity
              </h2>
              {data.recentActivity.length === 0 ? (
                <EmptyState
                  title="No recent workflow runs"
                  description="No GitHub Actions runs have been recorded for this repository yet."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="pb-2.5 font-medium">Commit</th>
                        <th className="pb-2.5 font-medium">Workflow / Branch</th>
                        <th className="pb-2.5 font-medium">Author</th>
                        <th className="pb-2.5 font-medium">Status</th>
                        <th className="pb-2.5 font-medium">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                      {data.recentActivity.map((run) => (
                        <tr key={run.githubRunId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-1.5 font-mono text-sky-600 dark:text-sky-400">
                              <GitCommit className="h-3.5 w-3.5 shrink-0" />
                              <span>{run.commitSha.slice(0, 7)}</span>
                            </div>
                            <div className="mt-0.5 max-w-xs truncate text-slate-700 dark:text-slate-300">
                              {run.commitMessage || 'No commit message'}
                            </div>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              <a
                                href={run.htmlUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 hover:text-sky-400"
                              >
                                {run.name}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">{run.branch}</div>
                          </td>
                          <td className="py-3 pr-3 text-slate-600 dark:text-slate-300">
                            {run.actor || '—'}
                          </td>
                          <td className="py-3 pr-3">
                            <StatusBadge status={run.status} conclusion={run.conclusion} />
                          </td>
                          <td className="py-3 text-slate-500 dark:text-slate-400">
                            {formatRelativeTime(run.startedAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Deployment Overview */}
            <section className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-sm dark:border-slate-800/90 dark:bg-slate-900/70">
              <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-white">
                Deployment Overview
              </h2>
              {data.deployments.length === 0 ? (
                <EmptyState
                  title="No GitHub deployments"
                  description="Deployments appear here once GitHub Actions creates an environment deployment (e.g., github-pages)."
                />
              ) : (
                <div className="space-y-3">
                  {data.deployments.slice(0, 5).map((dep) => (
                    <div
                      key={dep.githubDeploymentId}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {dep.environment}
                        </span>
                        <StatusBadge status={dep.status} />
                      </div>
                      <div className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                        <div>
                          Version/Ref: <span className="font-mono">{dep.version || '—'}</span> • Commit{' '}
                          <span className="font-mono">{dep.commitSha.slice(0, 7)}</span>
                        </div>
                        <div>Workflow: {dep.workflowName || 'GitHub Deployment'}</div>
                        <div>Deployed: {formatDateTime(dep.deployedAt)}</div>
                        {dep.url && (
                          <a
                            href={dep.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                          >
                            Live URL <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white/90 p-4 shadow-sm dark:border-slate-800/90 dark:bg-slate-900/70">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
        {icon}
      </div>
      <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
        {value}
      </div>
      <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{sub}</p>
    </div>
  );
}
