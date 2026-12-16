import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachOptionalUser } from './server/auth.ts';
import { checkDbConnection, closeDb, initSchema } from './server/db.ts';
import { authRouter } from './server/routes/auth.ts';
import { assistantRouter } from './server/routes/assistant.ts';
import { catalogRouter } from './server/routes/catalog.ts';
import { commerceRouter } from './server/routes/commerce.ts';
import { dashboardsRouter } from './server/routes/dashboards.ts';
import { seedDatabaseIfEmpty } from './server/seed.ts';

export interface CreateAppOptions {
  serveFrontend?: boolean;
  skipDbInit?: boolean;
  httpServer?: http.Server;
}

export async function createApp(options: CreateAppOptions = {}) {
  if (!options.skipDbInit) {
    await initSchema();
    await seedDatabaseIfEmpty();
  }

  const app = express();
  app.set('trust proxy', 1);

  // Basic security headers (framing-safe for AI Studio iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(attachOptionalUser);

  // API routes
  app.use('/api/auth', authRouter);
  app.use('/api/assistant', assistantRouter);
  app.use('/api/catalog', catalogRouter);
  app.use('/api', commerceRouter);
  app.use('/api', dashboardsRouter);

  app.get('/api/health', async (_req, res) => {
    const dbOk = await checkDbConnection();
    res.status(dbOk ? 200 : 503).json({ ok: dbOk, database: 'postgresql' });
  });

  if (options.serveFrontend !== false) {
    const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));

    if (!isProd) {
      const { createServer: createViteServer } = await import('vite');
      const hmrDisabled = process.env.DISABLE_HMR === 'true' || !options.httpServer;
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: hmrDisabled ? false : true,
          ws: hmrDisabled ? undefined : { server: options.httpServer },
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(
        express.static(distDir, {
          setHeaders(res, filePath) {
            if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            } else if (filePath.endsWith('.webmanifest')) {
              res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Centralized error boundary so unhandled DB/route failures never leak credentials or stack traces
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error('ClickKart server error:', err instanceof Error ? err.message : err);
    if (res.headersSent) {
      return;
    }
    if (req.path.startsWith('/api')) {
      res.status(500).json({ error: 'Internal server error.' });
      return;
    }
    res.status(500).send('Internal server error.');
  });

  return app;
}

async function startServer() {
  const httpServer = http.createServer();
  const app = await createApp({ httpServer });
  httpServer.on('request', app);

  const PORT = Number(process.env.PORT) || 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ClickKart server running on port ${PORT}`);
  });

  const shutdown = async () => {
    const forceTimer = setTimeout(async () => {
      await closeDb().catch(() => {});
      process.exit(0);
    }, 1500);
    forceTimer.unref();
    httpServer.closeAllConnections?.();
    httpServer.close(async () => {
      clearTimeout(forceTimer);
      await closeDb();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectExecution) {
  startServer().catch(async (err) => {
    console.error('Failed to start ClickKart server:', err instanceof Error ? err.message : err);
    await closeDb();
    process.exit(1);
  });
}
