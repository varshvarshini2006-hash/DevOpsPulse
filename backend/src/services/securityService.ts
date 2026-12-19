import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { WORKSPACE_ROOT } from '../config/env.js';
import { prisma } from '../database/client.js';
import { logger } from '../utils/logger.js';

const execFileAsync = promisify(execFile);

let securityScanInProgress = false;

export function isSecurityScanRunning(): boolean {
  return securityScanInProgress;
}

export interface SecurityFinding {
  packageName: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  advisory: string;
  installedVersion: string;
  recommendedFix: string;
  url?: string;
}

function reportsDir(): string {
  const dir = path.join(WORKSPACE_ROOT, 'reports');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function normalizeSeverity(sev: string): 'critical' | 'high' | 'medium' | 'low' | 'info' {
  const s = sev.toLowerCase();
  if (s === 'critical') return 'critical';
  if (s === 'high') return 'high';
  if (s === 'moderate' || s === 'medium') return 'medium';
  if (s === 'low') return 'low';
  return 'info';
}

function resolveScannerBinary(tool: 'trivy' | 'gitleaks'): string {
  const envPath =
    tool === 'trivy' ? process.env.TRIVY_PATH : process.env.GITLEAKS_PATH;
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }

  const exeName = process.platform === 'win32' ? `${tool}.exe` : tool;
  const localToolPath = path.join(os.homedir(), '.devopspulse', 'bin', exeName);
  if (fs.existsSync(localToolPath)) {
    return localToolPath;
  }

  return tool;
}

async function execCommandSafe(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs = 120000
): Promise<{ stdout: string; stderr: string; exitCode: number; notFound: boolean }> {
  const isExplicitPath = path.isAbsolute(command) || command.includes(path.sep);
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      shell: process.platform === 'win32' && !isExplicitPath,
    });
    return { stdout, stderr, exitCode: 0, notFound: false };
  } catch (err: unknown) {
    const e = err as {
      code?: string | number;
      stdout?: string;
      stderr?: string;
      message?: string;
    };
    const msg = `${e.stderr ?? ''} ${e.message ?? ''}`.toLowerCase();
    const notFound =
      e.code === 'ENOENT' ||
      msg.includes('is not recognized') ||
      msg.includes('command not found');

    return {
      stdout: e.stdout ?? '',
      stderr: e.stderr ?? e.message ?? '',
      exitCode: typeof e.code === 'number' ? e.code : 1,
      notFound,
    };
  }
}

export async function runNpmAudit(cwd = WORKSPACE_ROOT) {
  const result = await execCommandSafe('npm', ['audit', '--json'], cwd);

  if (result.notFound) {
    return prisma.securityScan.create({
      data: {
        scanner: 'npm-audit',
        target: 'package-lock.json / node_modules',
        status: 'not_executed',
        summary: 'npm CLI is not available in this runtime.',
      },
    });
  }

  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(result.stdout || '{}') as Record<string, unknown>;
  } catch {
    return prisma.securityScan.create({
      data: {
        scanner: 'npm-audit',
        target: 'npm dependencies',
        status: 'error',
        summary: `Failed to parse npm audit output: ${result.stderr.slice(0, 300) || 'no lockfile or offline registry'}`,
      },
    });
  }

  if (parsed.error && typeof parsed.error === 'object') {
    const errObj = parsed.error as { summary?: string; detail?: string; code?: string };
    return prisma.securityScan.create({
      data: {
        scanner: 'npm-audit',
        target: 'npm dependencies',
        status: 'not_executed',
        summary: `npm audit could not complete (${errObj.code ?? 'error'}): ${errObj.summary || errObj.detail || 'Registry unreachable or lockfile missing.'}`,
      },
    });
  }

  const findings: SecurityFinding[] = [];
  const vulns = (parsed.vulnerabilities ?? {}) as Record<
    string,
    {
      name?: string;
      severity?: string;
      range?: string;
      via?: Array<string | { title?: string; url?: string; severity?: string }>;
      fixAvailable?: boolean | { name?: string; version?: string };
    }
  >;

  for (const [pkg, info] of Object.entries(vulns)) {
    const viaTitles = (info.via ?? [])
      .map((v) => (typeof v === 'string' ? v : v.title ?? 'Advisory'))
      .filter(Boolean);
    const viaUrl = (info.via ?? []).find((v) => typeof v === 'object' && v.url) as
      | { url?: string }
      | undefined;

    let recommendedFix = 'No automatic fix reported';
    if (info.fixAvailable === true) {
      recommendedFix = 'Run npm audit fix';
    } else if (info.fixAvailable && typeof info.fixAvailable === 'object') {
      recommendedFix = `Update ${info.fixAvailable.name ?? pkg} to ${info.fixAvailable.version ?? 'latest'}`;
    }

    findings.push({
      packageName: info.name ?? pkg,
      severity: normalizeSeverity(info.severity ?? 'info'),
      advisory: viaTitles.join('; ') || 'Dependency advisory',
      installedVersion: info.range ?? 'unknown',
      recommendedFix,
      url: viaUrl?.url,
    });
  }

  const counts = {
    critical: findings.filter((f) => f.severity === 'critical').length,
    high: findings.filter((f) => f.severity === 'high').length,
    medium: findings.filter((f) => f.severity === 'medium').length,
    low: findings.filter((f) => f.severity === 'low').length,
    info: findings.filter((f) => f.severity === 'info').length,
  };

  const reportFile = path.join(reportsDir(), `npm-audit-${Date.now()}.json`);
  fs.writeFileSync(reportFile, JSON.stringify({ generatedAt: new Date().toISOString(), counts, findings, raw: parsed }, null, 2));

  const status = counts.critical > 0 || counts.high > 0 ? 'fail' : 'pass';
  const summary =
    findings.length === 0
      ? '0 dependency vulnerabilities detected by npm audit.'
      : `Found ${findings.length} advisories (${counts.critical} critical, ${counts.high} high, ${counts.medium} medium, ${counts.low} low).`;

  return prisma.securityScan.create({
    data: {
      scanner: 'npm-audit',
      target: 'npm workspace dependencies',
      criticalCount: counts.critical,
      highCount: counts.high,
      mediumCount: counts.medium,
      lowCount: counts.low,
      infoCount: counts.info,
      status,
      summary,
      findingsJson: JSON.stringify(findings),
      reportPath: reportFile,
    },
  });
}

export async function runTrivyScan(cwd = WORKSPACE_ROOT) {
  const trivyBin = resolveScannerBinary('trivy');
  const versionCheck = await execCommandSafe(trivyBin, ['--version'], cwd, 15000);
  if (versionCheck.notFound || versionCheck.exitCode !== 0) {
    // Check if a CI-generated trivy report exists in reports/
    const ciReport = path.join(reportsDir(), 'trivy-fs.json');
    if (fs.existsSync(ciReport)) {
      return ingestTrivyReport(ciReport);
    }

    return prisma.securityScan.create({
      data: {
        scanner: 'trivy',
        target: 'filesystem & dependencies',
        status: 'not_configured',
        summary:
          'Trivy is not configured on this host: Trivy CLI is not installed and no CI report (reports/trivy-fs.json) is present.',
      },
    });
  }

  const outFile = path.join(reportsDir(), `trivy-${Date.now()}.json`);
  const scan = await execCommandSafe(
    trivyBin,
    [
      'fs',
      '--format',
      'json',
      '--skip-dirs',
      'node_modules',
      '--skip-dirs',
      'dist',
      '--skip-dirs',
      'coverage',
      '--skip-dirs',
      'reports',
      '--output',
      outFile,
      '.',
    ],
    cwd,
    180000
  );

  if (!fs.existsSync(outFile)) {
    return prisma.securityScan.create({
      data: {
        scanner: 'trivy',
        target: 'filesystem & dependencies',
        status: 'error',
        summary: `Trivy exited with code ${scan.exitCode}: ${scan.stderr.slice(0, 250)}`,
      },
    });
  }

  return ingestTrivyReport(outFile);
}

function ingestTrivyReport(reportFile: string) {
  const raw = JSON.parse(fs.readFileSync(reportFile, 'utf8')) as {
    Results?: Array<{
      Target?: string;
      Vulnerabilities?: Array<{
        PkgName?: string;
        Severity?: string;
        Title?: string;
        VulnerabilityID?: string;
        InstalledVersion?: string;
        FixedVersion?: string;
        PrimaryURL?: string;
      }>;
    }>;
  };

  const findings: SecurityFinding[] = [];
  for (const res of raw.Results ?? []) {
    for (const v of res.Vulnerabilities ?? []) {
      findings.push({
        packageName: v.PkgName ?? res.Target ?? 'unknown',
        severity: normalizeSeverity(v.Severity ?? 'info'),
        advisory: `${v.VulnerabilityID ?? ''} ${v.Title ?? 'Vulnerability'}`.trim(),
        installedVersion: v.InstalledVersion ?? 'unknown',
        recommendedFix: v.FixedVersion ? `Upgrade to ${v.FixedVersion}` : 'No fixed version published',
        url: v.PrimaryURL,
      });
    }
  }

  const counts = {
    critical: findings.filter((f) => f.severity === 'critical').length,
    high: findings.filter((f) => f.severity === 'high').length,
    medium: findings.filter((f) => f.severity === 'medium').length,
    low: findings.filter((f) => f.severity === 'low').length,
    info: findings.filter((f) => f.severity === 'info').length,
  };

  return prisma.securityScan.create({
    data: {
      scanner: 'trivy',
      target: 'filesystem & dependencies',
      criticalCount: counts.critical,
      highCount: counts.high,
      mediumCount: counts.medium,
      lowCount: counts.low,
      infoCount: counts.info,
      status: counts.critical > 0 || counts.high > 0 ? 'fail' : 'pass',
      summary: `Trivy scanned filesystem: ${findings.length} vulnerabilities (${counts.critical} critical, ${counts.high} high).`,
      findingsJson: JSON.stringify(findings),
      reportPath: reportFile,
    },
  });
}

export async function runGitleaksScan(cwd = WORKSPACE_ROOT) {
  const gitleaksBin = resolveScannerBinary('gitleaks');
  const versionCheck = await execCommandSafe(gitleaksBin, ['version'], cwd, 15000);
  if (versionCheck.notFound || versionCheck.exitCode !== 0) {
    const ciReport = path.join(reportsDir(), 'gitleaks.json');
    if (fs.existsSync(ciReport)) {
      return ingestGitleaksReport(ciReport);
    }

    return prisma.securityScan.create({
      data: {
        scanner: 'gitleaks',
        target: 'git repository & workspace',
        status: 'not_configured',
        summary:
          'Gitleaks is not configured on this host: Gitleaks CLI is not installed and no CI report (reports/gitleaks.json) is present.',
      },
    });
  }

  const outFile = path.join(reportsDir(), `gitleaks-${Date.now()}.json`);
  await execCommandSafe(
    gitleaksBin,
    ['detect', '--source', '.', '--report-format', 'json', '--report-path', outFile, '--no-banner'],
    cwd,
    120000
  );

  if (!fs.existsSync(outFile)) {
    return prisma.securityScan.create({
      data: {
        scanner: 'gitleaks',
        target: 'git repository & workspace',
        status: 'pass',
        summary: 'Gitleaks completed with 0 leaks detected.',
        findingsJson: JSON.stringify([]),
      },
    });
  }

  return ingestGitleaksReport(outFile);
}

function ingestGitleaksReport(reportFile: string) {
  const leaks = JSON.parse(fs.readFileSync(reportFile, 'utf8')) as Array<{
    RuleID?: string;
    File?: string;
    StartLine?: number;
    Description?: string;
  }>;

  const findings: SecurityFinding[] = leaks.map((l) => ({
    packageName: l.File ?? 'repository',
    severity: 'critical',
    advisory: `${l.RuleID ?? 'Secret'}: ${l.Description ?? 'Potential secret detected'} (line ${l.StartLine ?? '?'})`,
    installedVersion: 'commit/file',
    recommendedFix: 'Revoke credential immediately, remove from source, and rotate secret.',
  }));

  return prisma.securityScan.create({
    data: {
      scanner: 'gitleaks',
      target: 'git repository & workspace',
      criticalCount: findings.length,
      status: findings.length > 0 ? 'fail' : 'pass',
      summary:
        findings.length === 0
          ? 'Gitleaks found 0 exposed secrets.'
          : `Gitleaks detected ${findings.length} potential exposed secret(s).`,
      findingsJson: JSON.stringify(findings),
      reportPath: reportFile,
    },
  });
}

export async function runAllSecurityScans() {
  return runSecurityScansByType('all');
}

export async function runSecurityScansByType(
  scanner: 'all' | 'npm-audit' | 'trivy' | 'gitleaks'
) {
  logger.info('Executing security scans', { scanner });
  securityScanInProgress = true;
  try {
    if (scanner === 'npm-audit') return [await runNpmAudit()];
    if (scanner === 'trivy') return [await runTrivyScan()];
    if (scanner === 'gitleaks') return [await runGitleaksScan()];
    return await Promise.all([runNpmAudit(), runTrivyScan(), runGitleaksScan()]);
  } finally {
    securityScanInProgress = false;
  }
}

export async function getSecurityPipelineStageStatus() {
  const recentScans = await prisma.securityScan.findMany({
    orderBy: { scanTime: 'desc' },
    take: 30,
  });

  const latestByScanner = new Map<string, (typeof recentScans)[number]>();
  for (const scan of recentScans) {
    if (!latestByScanner.has(scan.scanner)) {
      latestByScanner.set(scan.scanner, scan);
    }
  }

  const scanners = Array.from(latestByScanner.values()).map((s) => ({
    id: s.id,
    scanner: s.scanner,
    target: s.target,
    status: s.status,
    summary: s.summary,
    scanTime: s.scanTime.toISOString(),
    criticalCount: s.criticalCount,
    highCount: s.highCount,
    mediumCount: s.mediumCount,
    lowCount: s.lowCount,
    infoCount: s.infoCount,
  }));

  const executed = scanners.filter((s) => s.status === 'pass' || s.status === 'fail');
  const failed = scanners.filter((s) => s.status === 'fail' || s.status === 'error');
  const lastExecutedAt =
    scanners.length > 0
      ? scanners.map((s) => s.scanTime).sort().reverse()[0]
      : null;

  let status: 'running' | 'pending' | 'success' | 'failed' | 'not_configured' = 'pending';
  if (securityScanInProgress) {
    status = 'running';
  } else if (scanners.length === 0) {
    status = 'pending';
  } else if (failed.length > 0) {
    status = 'failed';
  } else if (executed.length > 0) {
    status = 'success';
  } else {
    status = 'not_configured';
  }

  const criticalCount = executed.reduce((sum, s) => sum + s.criticalCount, 0);
  const highCount = executed.reduce((sum, s) => sum + s.highCount, 0);
  const mediumCount = executed.reduce((sum, s) => sum + s.mediumCount, 0);
  const lowCount = executed.reduce((sum, s) => sum + s.lowCount, 0);
  const totalFindings = criticalCount + highCount + mediumCount + lowCount;

  return {
    status,
    lastExecutedAt,
    scanners,
    executedCount: executed.length,
    totalFindings,
    criticalCount,
    highCount,
    mediumCount,
    lowCount,
  };
}

export async function listSecurityScans() {
  const scans = await prisma.securityScan.findMany({
    orderBy: { scanTime: 'desc' },
    take: 30,
  });

  return scans.map((s) => ({
    ...s,
    findings: s.findingsJson ? (JSON.parse(s.findingsJson) as SecurityFinding[]) : [],
    hasDownloadableReport: Boolean(s.reportPath && fs.existsSync(s.reportPath)),
  }));
}

export async function getSecurityScanReport(id: number) {
  const scan = await prisma.securityScan.findUnique({ where: { id } });
  if (!scan) return null;
  if (scan.reportPath && fs.existsSync(scan.reportPath)) {
    return {
      filename: path.basename(scan.reportPath),
      content: fs.readFileSync(scan.reportPath, 'utf8'),
    };
  }
  return {
    filename: `${scan.scanner}-scan-${scan.id}.json`,
    content: JSON.stringify(
      {
        id: scan.id,
        scanner: scan.scanner,
        target: scan.target,
        scanTime: scan.scanTime,
        status: scan.status,
        summary: scan.summary,
        counts: {
          critical: scan.criticalCount,
          high: scan.highCount,
          medium: scan.mediumCount,
          low: scan.lowCount,
          info: scan.infoCount,
        },
        findings: scan.findingsJson ? JSON.parse(scan.findingsJson) : [],
      },
      null,
      2
    ),
  };
}
