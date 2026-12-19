import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { GitHubApiError } from '../services/githubService.js';
import { logger } from '../utils/logger.js';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation error',
      details: err.issues.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  if (err instanceof GitHubApiError) {
    logger.warn('GitHub API error', {
      statusCode: err.statusCode,
      message: err.message,
    });
    res.status(err.statusCode).json({
      error: err.message,
      rateLimitRemaining: err.rateLimitRemaining ?? null,
      rateLimitResetAt: err.rateLimitResetAt ?? null,
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  logger.error('Unhandled API error', { message });
  res.status(500).json({
    error: message,
  });
}
