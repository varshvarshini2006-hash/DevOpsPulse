import { Router } from 'express';
import { z } from 'zod';
import { getPipelineStatus } from '../services/pipelineService.js';

export const pipelineRouter = Router();

pipelineRouter.get('/status', async (req, res, next) => {
  try {
    const runId =
      typeof req.query.runId === 'string' && req.query.runId.trim() !== ''
        ? z.string().regex(/^\d+$/, 'runId must be numeric').parse(req.query.runId.trim())
        : undefined;
    const status = await getPipelineStatus(runId);
    res.json(status);
  } catch (err) {
    next(err);
  }
});
