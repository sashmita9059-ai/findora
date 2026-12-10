import express from 'express';
import { config } from './config.js';
import { getDb } from './db/database.js';
import { ensureSeedData } from './db/seed.js';
import { createApp } from './app.js';

let initPromise: Promise<void> | null = null;
function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      getDb();
      await ensureSeedData();
    })();
  }
  return initPromise;
}

const serverApp = express();
serverApp.use(async (_req, _res, next) => {
  try {
    await ensureInitialized();
    next();
  } catch (err) {
    next(err);
  }
});
serverApp.use(createApp());

if (!process.env.VERCEL) {
  ensureInitialized()
    .then(() => {
      serverApp.listen(config.port, () => {
        console.log(`FINDORA AI Backend listening on http://localhost:${config.port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start FINDORA AI server:', err);
      process.exit(1);
    });
}

export default serverApp;
