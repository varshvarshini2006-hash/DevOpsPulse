import type {
  DashboardResponse,
  DeploymentRecord,
  GitHubBranch,
  GitHubCommit,
  GitHubRelease,
  HealthResponse,
  MonitoringCheckRecord,
  MonitoringStatusResponse,
  PipelineStatusResponse,
  RateLimitInfo,
  RepositoryRecord,
  SecurityScanRecord,
  WorkflowRunDetailsResponse,
  WorkflowRunRecord,
} from '../types/api';

const API_BASE_STORAGE_KEY = 'devopspulse_api_base';

export function getApiBaseUrl(): string {
  try {
    const stored = localStorage.getItem(API_BASE_STORAGE_KEY);
    if (stored && stored.trim()) {
      return stored.trim().replace(/\/$/, '');
    }
  } catch {
    // ignore storage errors in restricted environments
  }
  const envBase = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (envBase && envBase.trim()) {
    // In local Vite dev on localhost:5173, prefer relative /api proxy unless overridden
    if (
      typeof window !== 'undefined' &&
      window.location.port === '5173' &&
      envBase.includes('localhost:4000')
    ) {
      return '';
    }
    return envBase.trim().replace(/\/$/, '');
  }
  return '';
}

export function setApiBaseUrl(url: string): void {
  try {
    if (!url.trim()) {
      localStorage.removeItem(API_BASE_STORAGE_KEY);
    } else {
      localStorage.setItem(API_BASE_STORAGE_KEY, url.trim().replace(/\/$/, ''));
    }
  } catch {
    // ignore
  }
}

export class ApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBaseUrl();
  const url = `${base}${path}`;

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    throw new ApiError(
      `Backend API unreachable (${base || 'same-origin /api'}): ${msg}. Ensure the DevOpsPulse backend server is running.`,
      0
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const body = (await res.json()) as { error?: string; details?: Array<{ message: string }> };
      if (body?.details?.length) {
        message = body.details.map((d) => d.message).join('; ');
      } else if (body?.error) {
        message = body.error;
      }
    }
    throw new ApiError(message, res.status);
  }

  return (await res.json()) as T;
}

export const apiClient = {
  getHealth: () => request<HealthResponse>('/api/health'),

  getDashboard: (days = 30) => request<DashboardResponse>(`/api/dashboard?days=${days}`),

  connectGithub: (payload: { owner: string; name: string; token?: string }) =>
    request<{
      connected: boolean;
      repository: RepositoryRecord;
      rateLimit: RateLimitInfo;
      authenticated: boolean;
    }>('/api/github/connect', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  disconnectGithub: () =>
    request<{ connected: boolean }>('/api/github/disconnect', { method: 'POST' }),

  getRepository: () =>
    request<{
      connected: boolean;
      repository: RepositoryRecord | null;
      rateLimit?: RateLimitInfo;
      authenticated?: boolean;
    }>('/api/github/repository'),

  getBranches: () =>
    request<{ connected: boolean; branches: GitHubBranch[] }>('/api/github/branches'),

  getCommits: (limit = 15) =>
    request<{ connected: boolean; commits: GitHubCommit[] }>(`/api/github/commits?limit=${limit}`),

  getWorkflowRuns: (params?: { status?: string; branch?: string; days?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.branch) qs.set('branch', params.branch);
    if (params?.days !== undefined) qs.set('days', String(params.days));
    const query = qs.toString();
    return request<{
      connected: boolean;
      runs: WorkflowRunRecord[];
      source: string;
      warning?: string;
    }>(`/api/github/workflow-runs${query ? `?${query}` : ''}`);
  },

  getWorkflowRunDetails: (runId: string) =>
    request<WorkflowRunDetailsResponse>(`/api/github/workflow-runs/${runId}`),

  getPipelineStatus: (runId?: string) => {
    const qs = runId ? `?runId=${encodeURIComponent(runId)}` : '';
    return request<PipelineStatusResponse>(`/api/pipeline/status${qs}`);
  },

  getDeployments: () =>
    request<{ connected: boolean; deployments: DeploymentRecord[] }>('/api/github/deployments'),

  getReleases: () =>
    request<{ connected: boolean; releases: GitHubRelease[] }>('/api/github/releases'),

  getSecurityScans: () => request<{ scans: SecurityScanRecord[] }>('/api/security/scans'),

  triggerSecurityScan: (scanner: 'all' | 'npm-audit' | 'trivy' | 'gitleaks' = 'all') =>
    request<{ executed: SecurityScanRecord[] }>('/api/security/scan', {
      method: 'POST',
      body: JSON.stringify({ scanner }),
    }),

  getSecurityReportUrl: (scanId: number) => `${getApiBaseUrl()}/api/security/scans/${scanId}/report`,

  getMonitoringStatus: () => request<MonitoringStatusResponse>('/api/monitoring/status'),

  getMonitoringHistory: (limit = 60, target?: string) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (target) qs.set('target', target);
    return request<{ history: MonitoringCheckRecord[] }>(`/api/monitoring/history?${qs.toString()}`);
  },

  triggerMonitoringCheck: () =>
    request<{ checks: MonitoringCheckRecord[] }>('/api/monitoring/check', {
      method: 'POST',
    }),

  upsertMonitoringTarget: (payload: {
    name: string;
    url: string;
    type: 'backend' | 'frontend' | 'external';
    enabled?: boolean;
  }) =>
    request<{ target: unknown }>('/api/monitoring/targets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
