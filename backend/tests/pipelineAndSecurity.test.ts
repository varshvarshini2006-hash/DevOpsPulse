import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/database/client.js';
import { runGitleaksScan, runTrivyScan } from '../src/services/securityService.js';

const app = createApp();

describe('Pipeline, Security & Monitoring Integration', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.workflowRun.deleteMany();
    await prisma.deployment.deleteMany();
    await prisma.repository.deleteMany();
    await prisma.monitoringCheck.deleteMany();
    await prisma.monitoringTarget.deleteMany();
    await prisma.securityScan.deleteMany();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await prisma.workflowRun.deleteMany();
    await prisma.deployment.deleteMany();
    await prisma.repository.deleteMany();
    await prisma.monitoringCheck.deleteMany();
    await prisma.monitoringTarget.deleteMany();
    await prisma.securityScan.deleteMany();
    await prisma.$disconnect();
  });

  it('reports pending/not_configured accurately in GET /api/pipeline/status before executions', async () => {
    const res = await request(app).get('/api/pipeline/status');
    expect(res.status).toBe(200);
    expect(res.body.connected).toBe(false);

    const byKey = new Map(
      res.body.stages.map((s: { key: string; status: string }) => [s.key, s.status])
    );
    expect(byKey.get('source')).toBe('not_configured');
    expect(byKey.get('build')).toBe('not_configured');
    expect(byKey.get('security')).toBe('pending');
    expect(byKey.get('monitor')).toBe('pending');
  });

  it('reflects real passed and failed SecurityScan records on Pipeline Security Scan stage even when CI run has no security job', async () => {
    const repo = await prisma.repository.create({
      data: {
        owner: 'octocat',
        name: 'sec-demo',
        url: 'https://github.com/octocat/sec-demo',
        connectionStatus: 'connected',
      },
    });

    await prisma.workflowRun.create({
      data: {
        githubRunId: '5001',
        repositoryId: repo.id,
        name: 'Build Only CI',
        runNumber: 1,
        branch: 'main',
        commitSha: '1234567890abcdef',
        status: 'completed',
        conclusion: 'success',
        htmlUrl: 'https://github.com/octocat/sec-demo/actions/runs/5001',
        startedAt: new Date(),
        completedAt: new Date(),
        durationMs: 10000,
        jobsJson: JSON.stringify([
          {
            id: 1,
            name: 'Build and Test',
            status: 'completed',
            conclusion: 'success',
            started_at: new Date().toISOString(),
            completed_at: new Date().toISOString(),
            html_url: 'https://github.com/octocat/sec-demo/runs/1',
            steps: [],
          },
        ]),
      },
    });

    // Mock GitHub workflow-runs call to return our run without security/monitor jobs
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          total_count: 1,
          workflow_runs: [
            {
              id: 5001,
              name: 'Build Only CI',
              workflow_id: 1,
              run_number: 1,
              head_branch: 'main',
              head_sha: '1234567890abcdef',
              head_commit: { message: 'ci: build only' },
              actor: { login: 'octocat' },
              event: 'push',
              status: 'completed',
              conclusion: 'success',
              html_url: 'https://github.com/octocat/sec-demo/actions/runs/5001',
              run_started_at: new Date().toISOString(),
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    // Case A: Passing npm-audit scan
    await prisma.securityScan.create({
      data: {
        scanner: 'npm-audit',
        target: 'npm workspace dependencies',
        status: 'pass',
        summary: '0 dependency vulnerabilities detected by npm audit.',
      },
    });

    const passRes = await request(app).get('/api/pipeline/status');
    expect(passRes.status).toBe(200);
    const secPass = passRes.body.stages.find((s: { key: string }) => s.key === 'security');
    expect(secPass.status).toBe('success');

    // Case B: Failed npm-audit scan (e.g. high severity advisories found)
    await prisma.securityScan.create({
      data: {
        scanner: 'npm-audit',
        target: 'npm workspace dependencies',
        highCount: 3,
        status: 'fail',
        summary: 'Found 3 high advisories.',
      },
    });

    // Mock fetch again for second call
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          total_count: 1,
          workflow_runs: [
            {
              id: 5001,
              name: 'Build Only CI',
              workflow_id: 1,
              run_number: 1,
              head_branch: 'main',
              head_sha: '1234567890abcdef',
              head_commit: { message: 'ci: build only' },
              actor: { login: 'octocat' },
              event: 'push',
              status: 'completed',
              conclusion: 'success',
              html_url: 'https://github.com/octocat/sec-demo/actions/runs/5001',
              run_started_at: new Date().toISOString(),
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const failRes = await request(app).get('/api/pipeline/status');
    expect(failRes.status).toBe(200);
    const secFail = failRes.body.stages.find((s: { key: string }) => s.key === 'security');
    expect(secFail.status).toBe('failed');
    expect(secFail.errorMessage).toContain('npm-audit');
  });

  it('marks pipeline Security Scan as not_configured when only unavailable scanners exist', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devopspulse-sec-'));
    try {
      const trivy = await runTrivyScan(tmpDir);
      const gitleaks = await runGitleaksScan(tmpDir);
      expect(['not_configured', 'pass', 'fail']).toContain(trivy.status);
      expect(['not_configured', 'pass', 'fail']).toContain(gitleaks.status);

      // Force explicit not_configured records to verify pipeline aggregation
      await prisma.securityScan.deleteMany();
      await prisma.securityScan.createMany({
        data: [
          {
            scanner: 'trivy',
            target: 'filesystem',
            status: 'not_configured',
            summary: 'Trivy CLI not installed',
          },
          {
            scanner: 'gitleaks',
            target: 'git',
            status: 'not_configured',
            summary: 'Gitleaks CLI not installed',
          },
        ],
      });

      const res = await request(app).get('/api/pipeline/status');
      const sec = res.body.stages.find((s: { key: string }) => s.key === 'security');
      expect(sec.status).toBe('not_configured');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('connects real HTTP monitoring health checks (200 vs 503) to Pipeline Monitor stage', async () => {
    let healthy = true;
    const server = http.createServer((_req, res) => {
      if (healthy) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      } else {
        res.writeHead(503, { 'Content-Type': 'text/plain' });
        res.end('Down');
      }
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;

    try {
      await request(app).post('/api/monitoring/targets').send({
        name: 'Pipeline Probe Target',
        url: `http://127.0.0.1:${port}/health`,
        type: 'backend',
      });

      await request(app).post('/api/monitoring/check');
      const okRes = await request(app).get('/api/pipeline/status');
      const monOk = okRes.body.stages.find((s: { key: string }) => s.key === 'monitor');
      expect(monOk.status).toBe('success');
      expect(monOk.monitoringDetails.healthyTargets).toBe(1);

      healthy = false;
      await request(app).post('/api/monitoring/check');
      const failRes = await request(app).get('/api/pipeline/status');
      const monFail = failRes.body.stages.find((s: { key: string }) => s.key === 'monitor');
      expect(monFail.status).toBe('failed');
      expect(monFail.errorMessage).toContain('HTTP 503');
    } finally {
      server.close();
    }
  });
});
