import { CheckCircle2, Clock, Loader2, MinusCircle, Settings2, XCircle } from 'lucide-react';

export function StatusBadge({
  status,
  conclusion,
}: {
  status: string;
  conclusion?: string | null;
}) {
  const normalized = (conclusion || status || 'unknown').toLowerCase();

  if (
    normalized === 'success' ||
    normalized === 'pass' ||
    normalized === 'healthy' ||
    normalized === 'connected'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span className="capitalize">{normalized}</span>
      </span>
    );
  }

  if (
    normalized === 'failed' ||
    normalized === 'failure' ||
    normalized === 'fail' ||
    normalized === 'error' ||
    normalized === 'down' ||
    normalized === 'timed_out'
  ) {
    const label =
      normalized === 'failed' || normalized === 'failure' || normalized === 'fail'
        ? 'Failed'
        : normalized.replace('_', ' ');
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-600 dark:text-rose-400">
        <XCircle className="h-3.5 w-3.5" />
        <span className="capitalize">{label}</span>
      </span>
    );
  }

  if (normalized === 'in_progress' || normalized === 'running' || normalized === 'queued') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium text-sky-600 dark:text-sky-400">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span className="capitalize">{normalized.replace('_', ' ')}</span>
      </span>
    );
  }

  if (normalized === 'not_configured') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-500/30 bg-slate-500/10 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
        <Settings2 className="h-3.5 w-3.5" />
        <span>Not Configured</span>
      </span>
    );
  }

  if (
    normalized === 'not_executed' ||
    normalized === 'skipped' ||
    normalized === 'cancelled' ||
    normalized === 'degraded'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
        <MinusCircle className="h-3.5 w-3.5" />
        <span className="capitalize">{normalized.replace('_', ' ')}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-500/30 bg-slate-500/10 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
      <Clock className="h-3.5 w-3.5" />
      <span className="capitalize">{normalized.replace('_', ' ')}</span>
    </span>
  );
}
