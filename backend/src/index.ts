import { config } from './config.js';
import { getDb } from './db/database.js';
import { ensureSeedData } from './db/seed.js';
import { createApp } from './app.js';

async function bootstrap() {
  getDb();
  await ensureSeedData();

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`FINDORA AI Backend listening on http://localhost:${config.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start FINDORA AI server:', err);
  process.exit(1);
});
