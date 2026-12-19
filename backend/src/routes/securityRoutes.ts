import { Router } from 'express';
import { z } from 'zod';
import {
  getSecurityScanReport,
  listSecurityScans,
  runSecurityScansByType,
} from '../services/securityService.js';

export const securityRouter = Router();

securityRouter.get('/scans', async (_req, res, next) => {
  try {
    const scans = await listSecurityScans();
    res.json({ scans });
  } catch (err) {
    next(err);
  }
});

const scanRequestSchema = z.object({
  scanner: z.enum(['all', 'npm-audit', 'trivy', 'gitleaks']).default('all'),
});

securityRouter.post('/scan', async (req, res, next) => {
  try {
    const { scanner } = scanRequestSchema.parse(req.body ?? {});
    const results = await runSecurityScansByType(scanner);
    res.json({ executed: results });
  } catch (err) {
    next(err);
  }
});

securityRouter.get('/scans/:id/report', async (req, res, next) => {
  try {
    const id = z.coerce.number().int().positive().parse(req.params.id);
    const report = await getSecurityScanReport(id);
    if (!report) {
      res.status(404).json({ error: 'Security scan report not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${report.filename}"`);
    res.send(report.content);
  } catch (err) {
    next(err);
  }
});
