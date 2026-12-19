import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { apiClient } from '../src/api/client';
import { ToastProvider } from '../src/context/ToastContext';
import { MonitoringPage } from '../src/pages/MonitoringPage';
import { SecurityPage } from '../src/pages/SecurityPage';

vi.mock('../src/api/client', () => ({
  apiClient: {
    getSecurityScans: vi.fn(),
    triggerSecurityScan: vi.fn(),
    getSecurityReportUrl: vi.fn((id: number) => `/api/security/scans/${id}/report`),
    getMonitoringStatus: vi.fn(),
    getMonitoringHistory: vi.fn(),
    triggerMonitoringCheck: vi.fn(),
    upsertMonitoringTarget: vi.fn(),
  },
}));

describe('SecurityPage & MonitoringPage transparency', () => {
  it('shows Not Configured clearly instead of fake 0 vulnerabilities when Trivy is unavailable', async () => {
    vi.mocked(apiClient.getSecurityScans).mockResolvedValueOnce({
      scans: [
        {
          id: 1,
          scanner: 'trivy',
          target: 'filesystem',
          scanTime: new Date().toISOString(),
          criticalCount: 0,
          highCount: 0,
          mediumCount: 0,
          lowCount: 0,
          infoCount: 0,
          status: 'not_configured',
          summary: 'Trivy is not configured on this host: Trivy CLI is not installed.',
          findings: [],
        },
      ],
    });

    render(
      <MemoryRouter>
        <ToastProvider>
          <SecurityPage refreshSignal={0} />
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Scanner Not Configured on Host')).toBeInTheDocument();
    });
  });

  it('displays host resource metrics limitation on MonitoringPage', async () => {
    vi.mocked(apiClient.getMonitoringStatus).mockResolvedValueOnce({
      targets: [],
      recentErrors: [],
      intervalMs: 60000,
      hostMetricsAvailable: false,
      hostMetricsNote:
        'Host resource metrics unavailable: static/external targets such as GitHub Pages do not expose CPU or RAM telemetry.',
    });
    vi.mocked(apiClient.getMonitoringHistory).mockResolvedValueOnce({ history: [] });

    render(
      <MemoryRouter>
        <ToastProvider>
          <MonitoringPage refreshSignal={0} />
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Host resource metrics unavailable/i)).toBeInTheDocument();
    });
  });
});
