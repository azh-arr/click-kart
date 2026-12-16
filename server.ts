import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { attachOptionalUser } from './server/auth.ts';
import { initSchema } from './server/db.ts';
import { authRouter } from './server/routes/auth.ts';
import { assistantRouter } from './server/routes/assistant.ts';
import { catalogRouter } from './server/routes/catalog.ts';
import { commerceRouter } from './server/routes/commerce.ts';
import { dashboardsRouter } from './server/routes/dashboards.ts';
import { seedDatabaseIfEmpty } from './server/seed.ts';

async function startServer() {
  initSchema();
  seedDatabaseIfEmpty();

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

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClickKart server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ClickKart server:', err);
  process.exit(1);
});
