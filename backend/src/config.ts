import { config as loadDotenv } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

loadDotenv({ path: path.join(rootDir, '.env') });

const isVercel = Boolean(process.env.VERCEL);

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || (isVercel ? '*' : 'http://localhost:5173'),
  jwtSecret: process.env.JWT_SECRET || 'findora-dev-jwt-secret-change-in-production-min-32-chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  encryptionKey: process.env.ENCRYPTION_KEY || 'findora-dev-encryption-key-32-bytes!',
  databasePath: process.env.DATABASE_PATH
    ? path.resolve(rootDir, process.env.DATABASE_PATH)
    : isVercel
      ? '/tmp/findora/findora.db'
      : path.join(rootDir, 'backend', 'data', 'findora.db'),
  uploadDir: process.env.UPLOAD_DIR
    ? path.resolve(rootDir, process.env.UPLOAD_DIR)
    : isVercel
      ? '/tmp/findora/uploads'
      : path.join(rootDir, 'uploads'),
  maxImageSizeBytes: Number(process.env.MAX_IMAGE_SIZE_MB || 5) * 1024 * 1024,
  aiProvider: (process.env.AI_PROVIDER || 'auto') as 'auto' | 'gemini' | 'openai' | 'local-vision',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiVisionModel: process.env.GEMINI_VISION_MODEL || 'gemini-2.0-flash',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiVisionModel: process.env.OPENAI_VISION_MODEL || 'gpt-4o-mini',
  requireCampusEmail: process.env.REQUIRE_CAMPUS_EMAIL === 'true',
  campusEmailDomain: process.env.CAMPUS_EMAIL_DOMAIN || 'university.edu',
};
