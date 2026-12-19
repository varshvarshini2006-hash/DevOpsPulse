import { useCallback, useEffect, useState } from 'react';
import { Download, Play, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiClient } from '../api/client';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/StateFeedback';
import { StatusBadge } from '../components/StatusBadge';
import { useToast } from '../context/ToastContext';
import type { SecurityScanRecord } from '../types/api';
import { formatDateTime } from '../utils/format';

export function SecurityPage({ refreshSignal }: { refreshSignal: number }) {
  const { addToast } = useToast();
  const [scans, setScans] = useState<SecurityScanRecord[]>([]);
  const [selectedScanId, setSelectedScanId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadScans = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getSecurityScans();
      setScans(res.scans);
      if (res.scans.length > 0) {
        setSelectedScanId((prev) => prev ?? res.scans[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load security scans');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadScans();
  }, [loadScans, refreshSignal]);

  const handleRunScan = async (scanner: 'all' | 'npm-audit' | 'trivy' | 'gitleaks') => {
    setRunning(scanner);
    setError(null);
    try {
      const res = await apiClient.triggerSecurityScan(scanner);
      addToast('success', `Completed ${res.executed.length} security scan check(s).`);
      await loadScans();
      if (res.executed[0]) {
        setSelectedScanId(res.executed[0].id);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to execute security scan';
      setError(msg);
      addToast('error', msg);
    } finally {
      setRunning(null);
    }
  };

  if (loading && scans.length === 0) {
    return <LoadingSkeleton cards={3} />;
  }

  const selectedScan = scans.find((s) => s.id === selectedScanId) ?? scans[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Automated Security Center
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real dependency, filesystem, and secret scanning via npm audit, Trivy, and Gitleaks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={running !== null}
            onClick={() => handleRunScan('all')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {running === 'all' ? 'Scanning...' : 'Run All Scanners'}
          </button>
          <button
            type="button"
            disabled={running !== null}
            onClick={() => handleRunScan('npm-audit')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            {running === 'npm-audit' ? 'Running...' : 'npm audit'}
          </button>
          <button
            type="button"
            disabled={running !== null}
            onClick={() => handleRunScan('trivy')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            {running === 'trivy' ? 'Running...' : 'Trivy'}
          </button>
          <button
            type="button"
            disabled={running !== null}
            onClick={() => handleRunScan('gitleaks')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            {running === 'gitleaks' ? 'Running...' : 'Gitleaks'}
          </button>
          <button
            type="button"
            onClick={loadScans}
            disabled={loading}
            aria-label="Refresh security scans"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadScans} />}

      {scans.length === 0 ? (
        <EmptyState
          title="No security scans recorded yet"
          description="Click 'Run All Scanners' to execute npm audit and check Trivy/Gitleaks availability. Unavailable scanners are marked 'Not Executed' rather than inventing 0 vulnerabilities."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Scan History List */}
          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Recorded Scan Runs
            </h2>
            <div className="space-y-2.5">
              {scans.map((scan) => (
                <button
                  key={scan.id}
                  type="button"
                  onClick={() => setSelectedScanId(scan.id)}
                  className={`w-full rounded-xl border p-4 text-left transition-all ${
                    selectedScan?.id === scan.id
                      ? 'border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/40'
                      : 'border-slate-200 bg-white/90 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold uppercase text-slate-900 dark:text-white">
                      {scan.scanner}
                    </span>
                    <StatusBadge status={scan.status} />
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                    {scan.summary}
                  </p>
                  <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-500">
                    <span>{formatDateTime(scan.scanTime)}</span>
                    {scan.status !== 'not_executed' &&
                      scan.status !== 'not_configured' &&
                      scan.status !== 'error' && (
                        <span>
                          C:{scan.criticalCount} H:{scan.highCount} M:{scan.mediumCount} L:{scan.lowCount}
                        </span>
                      )}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Selected Scan Details */}
          <section className="rounded-xl border border-slate-200 bg-white/90 p-5 dark:border-slate-800 dark:bg-slate-900/70 lg:col-span-2">
            {selectedScan && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2.5">
                      {selectedScan.status === 'pass' ? (
                        <ShieldCheck className="h-5 w-5 text-emerald-500" />
                      ) : (
                        <ShieldAlert className="h-5 w-5 text-amber-500" />
                      )}
                      <h2 className="font-mono text-lg font-bold uppercase text-slate-900 dark:text-white">
                        {selectedScan.scanner}
                      </h2>
                      <StatusBadge status={selectedScan.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Target: {selectedScan.target} • Executed: {formatDateTime(selectedScan.scanTime)}
                    </p>
                  </div>

                  <a
                    href={apiClient.getSecurityReportUrl(selectedScan.id)}
                    download
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download JSON Report
                  </a>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                  {selectedScan.summary}
                </div>

                {selectedScan.status === 'not_executed' || selectedScan.status === 'not_configured' ? (
                  <EmptyState
                    title={
                      selectedScan.status === 'not_configured'
                        ? 'Scanner Not Configured on Host'
                        : 'Scanner Not Executed in This Environment'
                    }
                    description={selectedScan.summary}
                  />
                ) : (selectedScan.findings ?? []).length === 0 ? (
                  <EmptyState
                    title="Zero vulnerabilities reported"
                    description="The executed scan completed without detecting vulnerabilities."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          <th className="pb-2.5 font-medium">Severity</th>
                          <th className="pb-2.5 font-medium">Package / Target</th>
                          <th className="pb-2.5 font-medium">Advisory</th>
                          <th className="pb-2.5 font-medium">Installed</th>
                          <th className="pb-2.5 font-medium">Recommended Fix</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                        {selectedScan.findings!.map((f, i) => (
                          <tr key={`${f.packageName}-${i}`} className="align-top">
                            <td className="py-3 pr-3">
                              <SeverityPill severity={f.severity} />
                            </td>
                            <td className="py-3 pr-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {f.packageName}
                            </td>
                            <td className="py-3 pr-3 text-slate-700 dark:text-slate-300">
                              {f.advisory}
                            </td>
                            <td className="py-3 pr-3 font-mono text-slate-500">
                              {f.installedVersion}
                            </td>
                            <td className="py-3 text-slate-600 dark:text-slate-400">
                              {f.recommendedFix}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function SeverityPill({ severity }: { severity: string }) {
  const styles: Record<string, string> = {
    critical: 'border-rose-500/40 bg-rose-500/15 text-rose-400',
    high: 'border-orange-500/40 bg-orange-500/15 text-orange-400',
    medium: 'border-amber-500/40 bg-amber-500/15 text-amber-400',
    low: 'border-sky-500/40 bg-sky-500/15 text-sky-400',
    info: 'border-slate-500/40 bg-slate-500/15 text-slate-400',
  };
  return (
    <span
      className={`inline-block rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${
        styles[severity] || styles.info
      }`}
    >
      {severity}
    </span>
  );
}
