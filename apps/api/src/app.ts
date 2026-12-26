import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { authRateLimiter, globalApiRateLimiter } from './middleware/rateLimit.js';
import { adminRouter } from './routes/adminRoutes.js';
import { authRouter } from './routes/authRoutes.js';
import { docsRouter } from './routes/docsRoutes.js';
import { matchRouter } from './routes/matchRoutes.js';
import { metrics, metricsMiddleware } from './services/metricsService.js';
import { errorHandler } from './utils/errors.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  const allowedOrigins = env.FRONTEND_URL.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (
          env.NODE_ENV !== 'production' ||
          allowedOrigins.includes(origin) ||
          allowedOrigins.includes('*')
        ) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(metricsMiddleware);

  // Prometheus scrape endpoint
  app.get('/metrics', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.status(200).send(metrics.toPrometheusText());
  });

  // Exact required health endpoint
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api', globalApiRateLimiter);
  app.use('/api', docsRouter);
  app.use('/api/auth', authRateLimiter, authRouter);
  app.use('/api/matches', matchRouter);
  app.use('/api/admin', adminRouter);

  // 404 handler for unknown API routes
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
  });

  app.use(errorHandler);

  return app;
}
