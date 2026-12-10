import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { config } from '../config.js';
import { generateId, generateSecureToken } from '../utils/crypto.js';
import {
  AuthenticatedRequest,
  authRateLimiter,
  logActivity,
  requireAuth,
  signToken,
} from '../middleware/auth.js';

const router = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  fullName: z.string().min(2).max(100),
  campusId: z.string().max(40).optional(),
  department: z.string().max(80).optional(),
  phone: z.string().max(30).optional(),
  campusZone: z.string().max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const forgotSchema = z.object({
  email: z.string().email(),
});

const resetSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8),
});

const profileUpdateSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  campusId: z.string().max(40).optional(),
  department: z.string().max(80).optional(),
  phone: z.string().max(30).optional(),
  campusZone: z.string().max(80).optional(),
});

router.post('/register', authRateLimiter, (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    return;
  }

  const { email, password, fullName, campusId, department, phone, campusZone } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();

  if (config.requireCampusEmail && !normalizedEmail.endsWith(`@${config.campusEmailDomain}`)) {
    res.status(400).json({
      error: `Registration requires an institutional @${config.campusEmailDomain} email address.`,
    });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const userId = generateId();
  const profileId = generateId();
  const passwordHash = bcrypt.hashSync(password, 10);
  const verificationToken = generateSecureToken();
  const isCampusDomain =
    normalizedEmail.endsWith('.edu') || normalizedEmail.endsWith(`@${config.campusEmailDomain}`);

  db.prepare(
    `INSERT INTO users (id, email, password_hash, role, email_verified, verification_token)
     VALUES (?, ?, ?, 'student', ?, ?)`,
  ).run(userId, normalizedEmail, passwordHash, isCampusDomain ? 1 : 0, verificationToken);

  db.prepare(
    `INSERT INTO user_profiles (id, user_id, full_name, campus_id, department, phone, campus_zone)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(profileId, userId, fullName.trim(), campusId || null, department || null, phone || null, campusZone || null);

  logActivity(userId, 'user_registered', 'user', userId, { email: normalizedEmail }, req.ip);

  const token = signToken({
    id: userId,
    email: normalizedEmail,
    role: 'student',
    fullName: fullName.trim(),
  });

  res.status(201).json({
    token,
    user: {
      id: userId,
      email: normalizedEmail,
      role: 'student',
      emailVerified: isCampusDomain,
      fullName: fullName.trim(),
      campusId: campusId || null,
      department: department || null,
      campusZone: campusZone || null,
    },
    verificationNotice: isCampusDomain
      ? 'Institutional email automatically verified.'
      : 'Account created. Institutional verification token generated.',
  });
});

router.post('/login', authRateLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const db = getDb();
  const user = db
    .prepare(
      `SELECT u.id, u.email, u.password_hash, u.role, u.email_verified, u.is_active,
              p.full_name, p.campus_id, p.department, p.phone, p.campus_zone
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.email = ?`,
    )
    .get(normalizedEmail) as Record<string, string | number | null> | undefined;

  if (!user || !bcrypt.compareSync(parsed.data.password, String(user.password_hash))) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (user.is_active === 0) {
    res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
    return;
  }

  const fullName = String(user.full_name || user.email);
  const token = signToken({
    id: String(user.id),
    email: String(user.email),
    role: user.role as 'student' | 'admin' | 'staff',
    fullName,
  });

  logActivity(String(user.id), 'user_login', 'user', String(user.id), undefined, req.ip);

  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      emailVerified: Boolean(user.email_verified),
      fullName,
      campusId: user.campus_id,
      department: user.department,
      phone: user.phone,
      campusZone: user.campus_zone,
    },
  });
});

router.post('/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  logActivity(req.user!.id, 'user_logout', 'user', req.user!.id, undefined, req.ip);
  res.json({ message: 'Logged out successfully.' });
});

router.post('/forgot-password', authRateLimiter, (req, res) => {
  const parsed = forgotSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email is required.' });
    return;
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const db = getDb();
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail) as
    | { id: string }
    | undefined;

  let devResetToken: string | undefined;
  if (user) {
    const token = generateSecureToken();
    const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    db.prepare('UPDATE users SET reset_token = ?, reset_token_expires = ? WHERE id = ?').run(
      token,
      expires,
      user.id,
    );
    logActivity(user.id, 'password_reset_requested', 'user', user.id, undefined, req.ip);
    if (config.nodeEnv !== 'production') {
      devResetToken = token;
    }
  }

  res.json({
    message: 'If an account matches that email, password reset instructions have been generated.',
    ...(devResetToken ? { devResetToken } : {}),
  });
});

router.post('/reset-password', authRateLimiter, (req, res) => {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request' });
    return;
  }

  const db = getDb();
  const user = db
    .prepare('SELECT id, reset_token_expires FROM users WHERE reset_token = ?')
    .get(parsed.data.token) as { id: string; reset_token_expires: string | null } | undefined;

  if (!user || !user.reset_token_expires || Date.parse(user.reset_token_expires) < Date.now()) {
    res.status(400).json({ error: 'Invalid or expired reset token.' });
    return;
  }

  const passwordHash = bcrypt.hashSync(parsed.data.newPassword, 10);
  db.prepare(
    `UPDATE users SET password_hash = ?, reset_token = NULL, reset_token_expires = NULL, updated_at = datetime('now') WHERE id = ?`,
  ).run(passwordHash, user.id);

  logActivity(user.id, 'password_reset_completed', 'user', user.id, undefined, req.ip);
  res.json({ message: 'Password has been reset successfully. You can now log in.' });
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const user = db
    .prepare(
      `SELECT u.id, u.email, u.role, u.email_verified, u.created_at,
              p.full_name, p.campus_id, p.department, p.phone, p.campus_zone
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = ?`,
    )
    .get(req.user!.id) as Record<string, string | number | null> | undefined;

  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  res.json({
    id: user.id,
    email: user.email,
    role: user.role,
    emailVerified: Boolean(user.email_verified),
    fullName: user.full_name,
    campusId: user.campus_id,
    department: user.department,
    phone: user.phone,
    campusZone: user.campus_zone,
    createdAt: user.created_at,
  });
});

router.patch('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update' });
    return;
  }

  const db = getDb();
  const { fullName, campusId, department, phone, campusZone } = parsed.data;
  db.prepare(
    `UPDATE user_profiles
     SET full_name = COALESCE(?, full_name),
         campus_id = COALESCE(?, campus_id),
         department = COALESCE(?, department),
         phone = COALESCE(?, phone),
         campus_zone = COALESCE(?, campus_zone),
         updated_at = datetime('now')
     WHERE user_id = ?`,
  ).run(fullName || null, campusId ?? null, department ?? null, phone ?? null, campusZone ?? null, req.user!.id);

  logActivity(req.user!.id, 'profile_updated', 'user', req.user!.id, undefined, req.ip);
  res.json({ message: 'Profile updated successfully.' });
});

export default router;
