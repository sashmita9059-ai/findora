import express from 'express';
import cors from 'cors';
import helmetImport, { type HelmetOptions } from 'helmet';
import multer from 'multer';
import { config } from './config.js';
import { apiRateLimiter } from './middleware/auth.js';
import authRoutes from './routes/authRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import matchClaimRoutes from './routes/matchClaimRoutes.js';
import notificationRecoveryRoutes from './routes/notificationRecoveryRoutes.js';
import adminStaffRoutes from './routes/adminStaffRoutes.js';

const helmet = (
  typeof helmetImport === 'function'
    ? helmetImport
    : (helmetImport as unknown as { default: (options?: Readonly<HelmetOptions>) => express.RequestHandler }).default
) as (options?: Readonly<HelmetOptions>) => express.RequestHandler;

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: config.frontendUrl === '*' ? true : config.frontendUrl.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(apiRateLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'FINDORA AI Backend',
      aiProvider: config.geminiApiKey
        ? 'gemini-vision'
        : config.openaiApiKey
          ? 'openai-vision'
          : 'local-vision-fallback',
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api', matchClaimRoutes);
  app.use('/api', notificationRecoveryRoutes);
  app.use('/api', adminStaffRoutes);

  // Global error handler (handles multer file size/type errors cleanly)
  app.use((err: Error, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    // Drain unread multipart stream so HTTP clients receive the 400 JSON cleanly instead of ECONNRESET
    if (!req.readableEnded) {
      req.resume();
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'Uploaded image exceeds the 5MB limit.' });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    if (err) {
      res.status(400).json({ error: err.message || 'Unexpected server error' });
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
