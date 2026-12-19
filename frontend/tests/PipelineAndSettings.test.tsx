import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../src/api/client';
import { ToastProvider } from '../src/context/ToastContext';
import { PipelinePage } from '../src/pages/PipelinePage';
import { SettingsPage } from '../src/pages/SettingsPage';

vi.mock('../src/api/client', () => ({
  apiClient: {
    getPipelineStatus: vi.fn(),
    triggerSecurityScan: vi.fn(),
    triggerMonitoringCheck: vi.fn(),
    getRepository: vi.fn(),
    getBranches: vi.fn(),
    getReleases: vi.fn(),
    connectGithub: vi.fn(),
    disconnectGithub: vi.fn(),
  },
  getApiBaseUrl: vi.fn(() => ''),
  setApiBaseUrl: vi.fn(),
}));

describe('PipelinePage & SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays real Security Scan and Monitor stage execution results and supports triggering checks', async () => {
    vi.mocked(apiClient.getPipelineStatus).mockResolvedValue({
      connected: true,
      repository: {
        id: 1,
        owner: 'octocat',
        name: 'repo',
        url: 'https://github.com/octocat/repo',
        defaultBranch: 'main',
        description: null,
        isPrivate: false,
        connectionStatus: 'connected',
        lastError: null,
        lastSyncedAt: null,
        rateLimitLimit: 60,
        rateLimitRemaining: 59,
        rateLimitResetAt: null,
      },
      runs: [
        {
          id: 1,
          githubRunId: '501',
          name: 'CI Pipeline',
          workflowId: '10',
          runNumber: 12,
          branch: 'main',
          commitSha: '1234567abcdef',
          commitMessage: 'test: pipeline mapping',
          actor: 'devuser',
          event: 'push',
          status: 'completed',
          conclusion: 'success',
          htmlUrl: 'https://github.com/octocat/repo/actions/runs/501',
          startedAt: '2026-12-01T10:00:00Z',
          completedAt: '2026-12-01T10:01:00Z',
          durationMs: 60000,
        },
      ],
      selectedRun: {
        githubRunId: '501',
        name: 'CI Pipeline',
        runNumber: 12,
        branch: 'main',
        commitSha: '1234567abcdef',
        commitMessage: 'test: pipeline mapping',
        actor: 'devuser',
        event: 'push',
        status: 'completed',
        conclusion: 'success',
        htmlUrl: 'https://github.com/octocat/repo/actions/runs/501',
        startedAt: '2026-12-01T10:00:00Z',
        completedAt: '2026-12-01T10:01:00Z',
        durationMs: 60000,
      },
      stages: [
        {
          key: 'source',
          label: 'Source',
          status: 'success',
          source: 'github-actions',
          startedAt: '2026-12-01T10:00:00Z',
          completedAt: '2026-12-01T10:00:00Z',
          durationMs: null,
          errorMessage: null,
          matchedJobs: [],
        },
        {
          key: 'test',
          label: 'Test',
          status: 'success',
          source: 'github-actions',
          startedAt: '2026-12-01T10:00:05Z',
          completedAt: '2026-12-01T10:00:55Z',
          durationMs: 50000,
          errorMessage: null,
          matchedJobs: [
            {
              id: 901,
              name: 'Build and Test',
              status: 'completed',
              conclusion: 'success',
              started_at: '2026-12-01T10:00:05Z',
              completed_at: '2026-12-01T10:00:55Z',
              html_url: 'https://github.com/octocat/repo/runs/901',
              steps: [
                {
                  name: 'Run Vitest',
                  status: 'completed',
                  conclusion: 'success',
                  number: 1,
                  started_at: '2026-12-01T10:00:10Z',
                  completed_at: '2026-12-01T10:00:50Z',
                },
              ],
            },
          ],
        },
        {
          key: 'security',
          label: 'Security Scan',
          status: 'failed',
          source: 'security-scanner',
          startedAt: '2026-12-01T10:05:00Z',
          completedAt: '2026-12-01T10:05:00Z',
          durationMs: null,
          errorMessage: 'npm-audit: Found 2 high advisories',
          matchedJobs: [],
          securityDetails: {
            status: 'failed',
            lastExecutedAt: '2026-12-01T10:05:00Z',
            executedCount: 1,
            totalFindings: 2,
            criticalCount: 0,
            highCount: 2,
            mediumCount: 0,
            lowCount: 0,
            scanners: [
              {
                id: 1,
                scanner: 'npm-audit',
                target: 'npm workspace dependencies',
                status: 'fail',
                summary: 'Found 2 high advisories',
                scanTime: '2026-12-01T10:05:00Z',
                criticalCount: 0,
                highCount: 2,
                mediumCount: 0,
                lowCount: 0,
                infoCount: 0,
              },
            ],
          },
        },
        {
          key: 'monitor',
          label: 'Monitor',
          status: 'success',
          source: 'http-monitoring',
          startedAt: '2026-12-01T10:06:00Z',
          completedAt: '2026-12-01T10:06:00Z',
          durationMs: 12,
          errorMessage: null,
          matchedJobs: [],
          monitoringDetails: {
            status: 'success',
            lastCheckedAt: '2026-12-01T10:06:00Z',
            totalTargets: 1,
            healthyTargets: 1,
            failedTargets: 0,
            avgLatencyMs: 12,
            overallUptimePercent: 100,
            intervalMs: 60000,
            targets: [
              {
                id: 1,
                name: 'Backend API Health',
                url: 'http://localhost:4000/api/health',
                type: 'backend',
                uptimePercent: 100,
                avgResponseTimeMs: 12,
                totalChecks: 3,
                latestCheck: {
                  httpStatus: 200,
                  responseTimeMs: 12,
                  success: true,
                  errorDetails: null,
                  checkedAt: '2026-12-01T10:06:00Z',
                },
              },
            ],
          },
        },
      ],
      securitySummary: {
        status: 'failed',
        lastExecutedAt: '2026-12-01T10:05:00Z',
        executedCount: 1,
        totalFindings: 2,
        criticalCount: 0,
        highCount: 2,
        mediumCount: 0,
        lowCount: 0,
        scanners: [],
      },
      monitoringSummary: {
        status: 'success',
        lastCheckedAt: '2026-12-01T10:06:00Z',
        totalTargets: 1,
        healthyTargets: 1,
        failedTargets: 0,
        avgLatencyMs: 12,
        overallUptimePercent: 100,
        intervalMs: 60000,
        targets: [],
      },
      generatedAt: '2026-12-01T10:06:05Z',
    });

    vi.mocked(apiClient.triggerSecurityScan).mockResolvedValueOnce({ executed: [] });
    vi.mocked(apiClient.triggerMonitoringCheck).mockResolvedValueOnce({ checks: [] });

    render(
      <MemoryRouter>
        <ToastProvider>
          <PipelinePage refreshSignal={0} />
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('CI Pipeline #12')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Test/i }));
    expect(screen.getByText('Build and Test')).toBeInTheDocument();
    expect(screen.getByText('1. Run Vitest')).toBeInTheDocument();

    const securityStageBtn = screen
      .getAllByRole('button', { name: /Security Scan/i })
      .find((el) => !/Run Security Scan/i.test(el.textContent || ''))!;
    fireEvent.click(securityStageBtn);
    expect(screen.getAllByText(/Found 2 high advisories/i).length).toBeGreaterThan(0);

    const monitorStageBtn = screen
      .getAllByRole('button', { name: /Monitor/i })
      .find((el) => !/Run Health Check/i.test(el.textContent || ''))!;
    fireEvent.click(monitorStageBtn);
    expect(screen.getByText('Backend API Health')).toBeInTheDocument();
    expect(screen.getByText(/HTTP: 200/i)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Run Security Scan/i })[0]);
    await waitFor(() => {
      expect(apiClient.triggerSecurityScan).toHaveBeenCalledWith('all');
    });

    fireEvent.click(screen.getAllByRole('button', { name: /Run Health Check/i })[0]);
    await waitFor(() => {
      expect(apiClient.triggerMonitoringCheck).toHaveBeenCalled();
    });
  });

  it('connects a repository on SettingsPage and clears the token input', async () => {
    vi.mocked(apiClient.getRepository).mockResolvedValue({ connected: false, repository: null });
    vi.mocked(apiClient.connectGithub).mockResolvedValueOnce({
      connected: true,
      authenticated: true,
      rateLimit: { limit: 5000, remaining: 4999, resetAt: null },
      repository: {
        id: 1,
        owner: 'octocat',
        name: 'hello-world',
        url: 'https://github.com/octocat/hello-world',
        defaultBranch: 'main',
        description: null,
        isPrivate: false,
        connectionStatus: 'connected',
        lastError: null,
        lastSyncedAt: new Date().toISOString(),
        rateLimitLimit: 5000,
        rateLimitRemaining: 4999,
        rateLimitResetAt: null,
      },
    });
    vi.mocked(apiClient.getBranches).mockResolvedValue({ connected: true, branches: [] });
    vi.mocked(apiClient.getReleases).mockResolvedValue({ connected: true, releases: [] });

    const onUpdated = vi.fn();
    render(
      <MemoryRouter>
        <ToastProvider>
          <SettingsPage onRepositoryUpdated={onUpdated} />
        </ToastProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/GitHub Owner/i), { target: { value: 'octocat' } });
    fireEvent.change(screen.getByLabelText(/Repository Name/i), { target: { value: 'hello-world' } });
    const tokenInput = screen.getByLabelText(/Personal Access Token/i) as HTMLInputElement;
    fireEvent.change(tokenInput, { target: { value: 'ghp_testtoken123456' } });

    fireEvent.click(screen.getByRole('button', { name: /Test & Connect Repository/i }));

    await waitFor(() => {
      expect(apiClient.connectGithub).toHaveBeenCalledWith({
        owner: 'octocat',
        name: 'hello-world',
        token: 'ghp_testtoken123456',
      });
      expect(onUpdated).toHaveBeenCalled();
      expect(tokenInput.value).toBe('');
    });
  });
});
