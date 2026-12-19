import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ExternalLink,
  GitBranch,
  Play,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/StateFeedback';
import { StatusBadge } from '../components/StatusBadge';
import { useToast } from '../context/ToastContext';
import type { PipelineStageRecord, PipelineStatusResponse } from '../types/api';
import { formatDateTime, formatDuration } from '../utils/format';

export function PipelinePage({ refreshSignal }: { refreshSignal: number }) {
  const { addToast } = useToast();
  const [pipeline, setPipeline] = useState<PipelineStatusResponse | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | undefined>(undefined);
  const [selectedStageKey, setSelectedStageKey] = useState<string>('source');
  const [loading, setLoading] = useState<boolean>(true);
  const [scanningSecurity, setScanningSecurity] = useState<boolean>(false);
  const [probingMonitoring, setProbingMonitoring] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadPipeline = useCallback(async (runId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getPipelineStatus(runId);
      setPipeline(res);
      if (!runId && res.selectedRun) {
        setSelectedRunId(res.selectedRun.githubRunId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pipeline status');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPipeline(selectedRunId);
  }, [loadPipeline, selectedRunId, refreshSignal]);

  const handleRunSecurityScan = async () => {
    setScanningSecurity(true);
    setError(null);
    try {
      await apiClient.triggerSecurityScan('all');
      addToast('success', 'Security scans completed. Pipeline status updated.');
      setSelectedStageKey('security');
      await loadPipeline(selectedRunId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Security scan execution failed';
      setError(msg);
      addToast('error', msg);
    } finally {
      setScanningSecurity(false);
    }
  };

  const handleRunHealthCheck = async () => {
    setProbingMonitoring(true);
    setError(null);
    try {
      await apiClient.triggerMonitoringCheck();
      addToast('success', 'HTTP health checks completed. Monitoring stage updated.');
      setSelectedStageKey('monitor');
      await loadPipeline(selectedRunId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Health check failed';
      setError(msg);
      addToast('error', msg);
    } finally {
      setProbingMonitoring(false);
    }
  };

  if (loading && !pipeline) {
    return <LoadingSkeleton cards={4} />;
  }

  const stages: PipelineStageRecord[] = (pipeline?.stages ?? []).map((s) => {
    if (s.key === 'security' && scanningSecurity) {
      return { ...s, status: 'running' };
    }
    if (s.key === 'monitor' && probingMonitoring) {
      return { ...s, status: 'running' };
    }
    return s;
  });

  const activeStage = stages.find((s) => s.key === selectedStageKey) ?? stages[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Live Pipeline Visualization
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Unified 8-stage pipeline combining GitHub Actions runs with real Security Scan and HTTP Monitoring execution records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pipeline && pipeline.runs.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="run-selector" className="text-xs font-medium text-slate-500">
                Workflow Run:
              </label>
              <select
                id="run-selector"
                value={selectedRunId || ''}
                onChange={(e) => setSelectedRunId(e.target.value)}
                className="max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                {pipeline.runs.map((r) => (
                  <option key={r.githubRunId} value={r.githubRunId}>
                    #{r.runNumber ?? r.githubRunId} • {r.name} ({r.conclusion || r.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={handleRunSecurityScan}
            disabled={scanningSecurity}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-sky-500" />
            {scanningSecurity ? 'Scanning...' : 'Run Security Scan'}
          </button>

          <button
            type="button"
            onClick={handleRunHealthCheck}
            disabled={probingMonitoring}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Activity className="h-3.5 w-3.5 text-emerald-500" />
            {probingMonitoring ? 'Probing...' : 'Run Health Check'}
          </button>

          <button
            type="button"
            onClick={() => loadPipeline(selectedRunId)}
            disabled={loading}
            aria-label="Refresh pipeline"
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => loadPipeline(selectedRunId)} />}
      {pipeline?.warning && <ErrorBanner message={`GitHub sync notice: ${pipeline.warning}`} />}

      {!pipeline?.connected && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <span>
            No GitHub repository is connected yet — GitHub CI stages show <strong>Not Configured</strong> while Security Scan and Monitor still execute against this project&apos;s real backend.
          </span>
          <Link
            to="/settings"
            className="rounded-lg bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-500"
          >
            Connect GitHub Repo
          </Link>
        </div>
      )}

      {/* Selected Run Header */}
      {pipeline?.selectedRun && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white/90 p-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-base font-semibold text-slate-900 dark:text-white">
                {pipeline.selectedRun.name} #{pipeline.selectedRun.runNumber}
              </span>
              <StatusBadge
                status={pipeline.selectedRun.status}
                conclusion={pipeline.selectedRun.conclusion}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 font-mono">
                <GitBranch className="h-3.5 w-3.5" />
                {pipeline.selectedRun.branch}
              </span>
              <span className="font-mono">{pipeline.selectedRun.commitSha.slice(0, 7)}</span>
              <span>Actor: {pipeline.selectedRun.actor || '—'}</span>
              <span>Duration: {formatDuration(pipeline.selectedRun.durationMs)}</span>
            </div>
          </div>
          <a
            href={pipeline.selectedRun.htmlUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Open GitHub Run Logs
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      {/* 8-Stage Interactive Pipeline Track */}
      {stages.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
          {stages.map((stage, idx) => (
            <button
              key={stage.key}
              type="button"
              onClick={() => setSelectedStageKey(stage.key)}
              className={`relative flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                selectedStageKey === stage.key
                  ? 'border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/40'
                  : 'border-slate-200 bg-white/90 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[11px] text-slate-500">0{idx + 1}</span>
                {idx < stages.length - 1 && (
                  <ArrowRight className="hidden h-3 w-3 text-slate-400 xl:block" />
                )}
              </div>
              <div className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                {stage.label}
              </div>
              <div className="mt-2.5">
                <StatusBadge status={stage.status} />
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Stage Inspection Panel */}
      {activeStage && (
        <section className="rounded-xl border border-slate-200 bg-white/90 p-5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Stage: {activeStage.label}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Started: {formatDateTime(activeStage.startedAt)} • Completed:{' '}
                  {formatDateTime(activeStage.completedAt)} •{' '}
                  {activeStage.key === 'monitor'
                    ? `Avg Latency: ${formatDuration(activeStage.durationMs)}`
                    : `Duration: ${formatDuration(activeStage.durationMs)}`}
                </p>
              </div>
              <StatusBadge status={activeStage.status} />
            </div>

            {activeStage.errorMessage && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300"
              >
                <strong>Failure Details:</strong> {activeStage.errorMessage}
              </div>
            )}

            {/* Security Scan Stage Details */}
            {activeStage.key === 'security' && activeStage.securityDetails && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Real scanner execution records persisted in SQLite ({activeStage.securityDetails.executedCount} executed scanner(s), {activeStage.securityDetails.totalFindings} total findings).
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRunSecurityScan}
                      disabled={scanningSecurity}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {scanningSecurity ? 'Running Scans...' : 'Run Security Scan'}
                    </button>
                    <Link
                      to="/security"
                      className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Open Security Center →
                    </Link>
                  </div>
                </div>

                {activeStage.securityDetails.scanners.length === 0 ? (
                  <EmptyState
                    title="Security scan has not been executed yet"
                    description="Click 'Run Security Scan' above to execute npm audit and check Trivy/Gitleaks availability."
                  />
                ) : (
                  <div className="grid gap-3 md:grid-cols-3">
                    {activeStage.securityDetails.scanners.map((sc) => (
                      <div
                        key={sc.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/70"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold uppercase text-slate-900 dark:text-white">
                            {sc.scanner}
                          </span>
                          <StatusBadge status={sc.status} />
                        </div>
                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                          {sc.summary}
                        </p>
                        <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-500">
                          <span>{formatDateTime(sc.scanTime)}</span>
                          {(sc.status === 'pass' || sc.status === 'fail') && (
                            <span>
                              C:{sc.criticalCount} H:{sc.highCount} M:{sc.mediumCount} L:{sc.lowCount}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Monitoring Stage Details */}
            {activeStage.key === 'monitor' && activeStage.monitoringDetails && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Real HTTP health probes ({activeStage.monitoringDetails.healthyTargets}/{activeStage.monitoringDetails.totalTargets} healthy • Uptime:{' '}
                    {activeStage.monitoringDetails.overallUptimePercent !== null
                      ? `${activeStage.monitoringDetails.overallUptimePercent}%`
                      : '—'}
                    ).
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRunHealthCheck}
                      disabled={probingMonitoring}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {probingMonitoring ? 'Probing Targets...' : 'Run Health Check'}
                    </button>
                    <Link
                      to="/monitoring"
                      className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Open Monitoring →
                    </Link>
                  </div>
                </div>

                {activeStage.monitoringDetails.targets.length === 0 ? (
                  <EmptyState
                    title="No monitoring targets configured"
                    description="Configure an HTTP endpoint in the Monitoring page to track uptime and latency."
                  />
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {activeStage.monitoringDetails.targets.map((target) => (
                      <div
                        key={target.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/70"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-white">
                            {target.name}
                          </span>
                          <StatusBadge
                            status={
                              target.latestCheck
                                ? target.latestCheck.success
                                  ? 'healthy'
                                  : 'failed'
                                : 'pending'
                            }
                          />
                        </div>
                        <div className="mt-1 truncate font-mono text-[11px] text-slate-500">
                          {target.url}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          <span>HTTP: {target.latestCheck?.httpStatus ?? '—'}</span>
                          <span>
                            Latency:{' '}
                            {target.latestCheck ? `${target.latestCheck.responseTimeMs} ms` : '—'}
                          </span>
                          <span>
                            Uptime: {target.uptimePercent !== null ? `${target.uptimePercent}%` : '—'}
                          </span>
                        </div>
                        {target.latestCheck && (
                          <div className="mt-1.5 text-[11px] text-slate-500">
                            Last checked: {formatDateTime(target.latestCheck.checkedAt)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* GitHub Actions Matched Jobs (for CI stages & optional CI security/monitor jobs) */}
            {activeStage.matchedJobs.length > 0 ? (
              <div className="space-y-3">
                {activeStage.matchedJobs.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/70"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Terminal className="h-4 w-4 text-sky-500" />
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {job.name}
                        </span>
                        <StatusBadge status={job.status} conclusion={job.conclusion} />
                      </div>
                      <a
                        href={job.html_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                      >
                        View Job Logs <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {job.steps && job.steps.length > 0 && (
                      <ul className="mt-3 space-y-1.5 border-t border-slate-200 pt-3 font-mono text-xs dark:border-slate-800">
                        {job.steps.map((step) => (
                          <li
                            key={step.number}
                            className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300"
                          >
                            <span className="truncate">
                              {step.number}. {step.name}
                            </span>
                            <StatusBadge status={step.status} conclusion={step.conclusion} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              activeStage.key !== 'security' &&
              activeStage.key !== 'monitor' && (
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {activeStage.key === 'source' && pipeline?.selectedRun
                    ? `Triggered by commit ${pipeline.selectedRun.commitSha.slice(0, 7)} on branch ${pipeline.selectedRun.branch}: "${pipeline.selectedRun.commitMessage ?? 'No commit message'}".`
                    : !pipeline?.connected
                      ? 'Connect a GitHub repository in GitHub & Settings to map live workflow jobs to this stage.'
                      : 'No separate GitHub Actions job matched this stage keyword in the selected run.'}
                </p>
              )
            )}
          </div>
        </section>
      )}
    </div>
  );
}
