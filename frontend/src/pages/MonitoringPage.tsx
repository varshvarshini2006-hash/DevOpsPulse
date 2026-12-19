import React, { useCallback, useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Info, Play, Plus, RefreshCw } from 'lucide-react';
import { apiClient } from '../api/client';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/StateFeedback';
import { StatusBadge } from '../components/StatusBadge';
import { useToast } from '../context/ToastContext';
import type { MonitoringCheckRecord, MonitoringStatusResponse } from '../types/api';
import { formatDateTime } from '../utils/format';

export function MonitoringPage({ refreshSignal }: { refreshSignal: number }) {
  const { addToast } = useToast();
  const [status, setStatus] = useState<MonitoringStatusResponse | null>(null);
  const [history, setHistory] = useState<MonitoringCheckRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [targetName, setTargetName] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [targetType, setTargetType] = useState<'frontend' | 'backend' | 'external'>('external');

  const loadMonitoring = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statusRes, historyRes] = await Promise.all([
        apiClient.getMonitoringStatus(),
        apiClient.getMonitoringHistory(60),
      ]);
      setStatus(statusRes);
      setHistory(historyRes.history);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load monitoring data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMonitoring();
  }, [loadMonitoring, refreshSignal]);

  const handleRunCheck = async () => {
    setChecking(true);
    try {
      const res = await apiClient.triggerMonitoringCheck();
      addToast('success', `Executed ${res.checks.length} live health check(s).`);
      await loadMonitoring();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Health check failed');
    } finally {
      setChecking(false);
    }
  };

  const handleAddTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetName.trim() || !targetUrl.trim()) return;
    try {
      await apiClient.upsertMonitoringTarget({
        name: targetName.trim(),
        url: targetUrl.trim(),
        type: targetType,
      });
      addToast('success', `Saved monitoring target "${targetName.trim()}".`);
      setTargetName('');
      setTargetUrl('');
      await loadMonitoring();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Invalid target configuration');
    }
  };

  if (loading && !status) {
    return <LoadingSkeleton cards={3} />;
  }

  const chartData = history.map((h) => ({
    time: new Date(h.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    responseTimeMs: h.responseTimeMs,
    target: h.targetName,
    httpStatus: h.httpStatus ?? 0,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Monitoring & Observability
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real HTTP health checks persisted in SQLite with measured response times and calculated uptime.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRunCheck}
            disabled={checking}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {checking ? 'Probing Targets...' : 'Run Health Check Now'}
          </button>
          <button
            type="button"
            onClick={loadMonitoring}
            disabled={loading}
            aria-label="Refresh monitoring status"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadMonitoring} />}

      {/* Honest limitation disclosure */}
      {status && (
        <div className="flex items-start gap-3 rounded-xl border border-sky-500/25 bg-sky-500/10 px-4 py-3 text-xs text-sky-900 dark:text-sky-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
          <div>
            <span className="font-semibold">Telemetry Transparency: </span>
            {status.hostMetricsNote} Check interval: {Math.round(status.intervalMs / 1000)}s.
          </div>
        </div>
      )}

      {/* Target Summary Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {(status?.targets ?? []).map((item) => (
          <div
            key={item.target.id}
            className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/70"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-sky-500" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {item.target.name}
                  </h2>
                </div>
                <div className="mt-1 break-all font-mono text-xs text-slate-500">
                  {item.target.url}
                </div>
              </div>
              <StatusBadge
                status={
                  item.latestCheck
                    ? item.latestCheck.success
                      ? 'healthy'
                      : 'down'
                    : 'unknown'
                }
              />
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                <div className="text-[11px] text-slate-500">Uptime</div>
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
                  {item.uptimePercent !== null ? `${item.uptimePercent}%` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Avg Latency</div>
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
                  {item.avgResponseTimeMs !== null ? `${item.avgResponseTimeMs} ms` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">HTTP Status</div>
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
                  {item.latestCheck?.httpStatus ?? '—'}
                </div>
              </div>
            </div>

            <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-400">
              <div>
                Last success:{' '}
                {item.lastSuccessfulCheck ? formatDateTime(item.lastSuccessfulCheck.checkedAt) : 'None yet'}
              </div>
              <div>
                Last failure:{' '}
                {item.lastFailedCheck
                  ? `${formatDateTime(item.lastFailedCheck.checkedAt)} (${item.lastFailedCheck.errorDetails || 'Failed'})`
                  : 'No failures recorded'}
              </div>
              <div>Total recorded checks: {item.totalChecks}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Response Time Chart */}
      <section className="rounded-xl border border-slate-200 bg-white/90 p-5 dark:border-slate-800 dark:bg-slate-900/70">
        <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-white">
          Measured Response Time History (ms)
        </h2>
        {chartData.length === 0 ? (
          <EmptyState
            title="No health check measurements yet"
            description="Click 'Run Health Check Now' to perform real HTTP probes and plot response times."
          />
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis dataKey="time" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                <YAxis unit=" ms" tick={{ fontSize: 11 }} stroke="#94a3b8" />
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
                <Line
                  type="monotone"
                  dataKey="responseTimeMs"
                  name="Response Time (ms)"
                  stroke="#0ea5e9"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Configure Target Form */}
        <section className="rounded-xl border border-slate-200 bg-white/90 p-5 dark:border-slate-800 dark:bg-slate-900/70">
          <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-white">
            Add or Update Monitored Target
          </h2>
          <form onSubmit={handleAddTarget} className="space-y-3">
            <div>
              <label htmlFor="mon-name" className="block text-xs font-medium text-slate-500">
                Target Name
              </label>
              <input
                id="mon-name"
                type="text"
                required
                placeholder="e.g. GitHub Pages Production"
                value={targetName}
                onChange={(e) => setTargetName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="mon-url" className="block text-xs font-medium text-slate-500">
                HTTP/HTTPS URL
              </label>
              <input
                id="mon-url"
                type="url"
                required
                placeholder="https://username.github.io/repo/"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="mon-type" className="block text-xs font-medium text-slate-500">
                Service Type
              </label>
              <select
                id="mon-type"
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as 'frontend' | 'backend' | 'external')}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="frontend">Frontend (Static/Pages)</option>
                <option value="backend">Backend API</option>
                <option value="external">External Endpoint</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Monitoring Target
            </button>
          </form>
        </section>

        {/* Error History */}
        <section className="rounded-xl border border-slate-200 bg-white/90 p-5 dark:border-slate-800 dark:bg-slate-900/70">
          <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-white">
            Failed Health Check History
          </h2>
          {(status?.recentErrors ?? []).length === 0 ? (
            <EmptyState
              title="No failed health checks recorded"
              description="All probes recorded so far returned healthy HTTP 2xx responses."
            />
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {status!.recentErrors.map((err) => (
                <div
                  key={err.id}
                  className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-3 text-xs"
                >
                  <div className="flex items-center justify-between font-semibold text-rose-500">
                    <span>{err.targetName}</span>
                    <span>{formatDateTime(err.checkedAt)}</span>
                  </div>
                  <div className="mt-1 text-slate-600 dark:text-slate-300">
                    {err.errorDetails || `HTTP ${err.httpStatus}`} ({err.responseTimeMs} ms)
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
