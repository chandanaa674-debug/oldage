import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config, ensureDirectories } from './server/config.ts';
import { getDb } from './server/db/sqlite.ts';
import { repository } from './server/db/repository.ts';
import { seedSampleData } from './server/db/seed.ts';
import { apiRouter } from './server/routes/api.ts';

async function bootstrapOptionalEnvSeed(): Promise<void> {
  const envEmail = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
  const envPassword = process.env.SEED_ADMIN_PASSWORD || '';
  if (!repository.hasAdminAccount() && envEmail && envPassword.length >= 8) {
    const adminUser = repository.createUser({
      email: envEmail,
      password: envPassword,
      role: 'admin',
      name: 'Facility Admin',
      active: true,
    });
    seedSampleData({
      adminActor: {
        id: adminUser.id,
        email: adminUser.email,
        role: 'admin',
        name: adminUser.name,
        caretakerId: null,
        active: true,
        photoUrl: null,
      },
      sampleCaretakerPassword: process.env.SEED_CARETAKER_PASSWORD || undefined,
    });
    console.log('[MedMinder] Initialized admin account and sample data from environment variables.');
  }
}

async function startServer(): Promise<void> {
  ensureDirectories();
  getDb();
  await bootstrapOptionalEnvSeed();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.use('/api', apiRouter);

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = config.nodeEnv === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`[MedMinder] Server running at http://localhost:${config.port}`);
  });
}

startServer().catch((err) => {
  console.error('[MedMinder] Failed to start server:', err);
  process.exit(1);
});
