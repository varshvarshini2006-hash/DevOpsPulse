import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env.js';
import { prisma } from './database/client.js';
import { errorHandler } from './middleware/errorHandler.js';
import { dashboardRouter } from './routes/dashboardRoutes.js';
import { githubRouter } from './routes/githubRoutes.js';
import { monitoringRouter } from './routes/monitoringRoutes.js';
import { pipelineRouter } from './routes/pipelineRoutes.js';
import { securityRouter } from './routes/securityRoutes.js';

export function createApp() {
  const app = express();

  app.use(helmet());

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        // Allow requests with no origin (curl, health checks, server-to-server)
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: false,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again shortly.' },
  });
  app.use('/api', limiter);

  app.get('/api/health', async (_req, res) => {
    let dbStatus: 'connected' | 'error' = 'connected';
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'error';
    }

    res.status(dbStatus === 'connected' ? 200 : 503).json({
      status: dbStatus === 'connected' ? 'ok' : 'degraded',
      service: 'devopspulse-backend',
      version: '2.0.0',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database: dbStatus,
    });
  });

  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/github', githubRouter);
  app.use('/api/pipeline', pipelineRouter);
  app.use('/api/security', securityRouter);
  app.use('/api/monitoring', monitoringRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use(errorHandler);

  return app;
}
