import crypto from 'node:crypto';
import { config } from '../config.js';

function getAesKey(): Buffer {
  return crypto.createHash('sha256').update(config.encryptionKey).digest();
}

export function encryptSensitiveText(plainText: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitiveText(cipherPayload: string): string {
  const parts = cipherPayload.split(':');
  if (parts.length !== 3) return cipherPayload;
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv('aes-256-gcm', getAesKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function generateId(): string {
  return crypto.randomUUID();
}

export function generateReportCode(prefix: 'LST' | 'FND' | 'CLM'): string {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `${prefix}-${datePart}-${rand}`;
}

export function generateHandoverCode(): string {
  return `FND-${crypto.randomInt(100000, 999999)}`;
}

export function generateSecureToken(): string {
  return crypto.randomBytes(24).toString('hex');
}
