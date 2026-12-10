import { Request, Response, NextFunction, type RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import rateLimitImport from 'express-rate-limit';
import { config } from '../config.js';
import { getDb } from '../db/database.js';
import { generateId } from '../utils/crypto.js';
import { UserRole } from '../types/domain.js';

type RateLimitFactory = (options: {
  windowMs: number;
  max: number;
  standardHeaders?: boolean;
  legacyHeaders?: boolean;
  validate?: boolean | Record<string, boolean>;
  message?: unknown;
}) => RequestHandler;

const rateLimit = (
  typeof rateLimitImport === 'function'
    ? rateLimitImport
    : (rateLimitImport as unknown as { default: RateLimitFactory }).default
) as RateLimitFactory;

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role, fullName: user.fullName },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'] },
  );
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : queryToken;

  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret) as {
      sub: string;
      email: string;
      role: UserRole;
      fullName: string;
    };
    const db = getDb();
    const userRow = db
      .prepare('SELECT id, email, role, is_active FROM users WHERE id = ?')
      .get(payload.sub) as { id: string; email: string; role: UserRole; is_active: number } | undefined;

    if (!userRow || userRow.is_active === 0) {
      res.status(401).json({ error: 'Account is inactive or not found' });
      return;
    }

    req.user = {
      id: userRow.id,
      email: userRow.email,
      role: userRow.role,
      fullName: payload.fullName,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    next();
    return;
  }
  try {
    const payload = jwt.verify(header.slice(7), config.jwtSecret) as {
      sub: string;
      email: string;
      role: UserRole;
      fullName: string;
    };
    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      fullName: payload.fullName,
    };
  } catch {
    // Ignore invalid optional token
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: `Requires role: ${roles.join(' or ')}` });
      return;
    }
    next();
  };
}

export function logActivity(
  userId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  details?: Record<string, unknown>,
  ipAddress?: string,
): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      generateId(),
      userId,
      action,
      entityType,
      entityId,
      details ? JSON.stringify(details) : null,
      ipAddress || null,
    );
  } catch {
    // Non-blocking audit logging
  }
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  message: { error: 'Rate limit exceeded. Please slow down.' },
});
