import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AuthenticatedRequest, logActivity, requireAuth, requireRole } from '../middleware/auth.js';
import { createOrUpdateRecoveryPlan } from '../agents/recoveryCoordinationAgent.js';
import { runNotificationAgent } from '../agents/notificationAgent.js';
import { generateId } from '../utils/crypto.js';

const router = Router();

const decisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  notes: z.string().max(1000).optional().default(''),
});

const weightsSchema = z.object({
  image: z.number().min(0).max(1),
  description: z.number().min(0).max(1),
  category: z.number().min(0).max(1),
  location: z.number().min(0).max(1),
  time: z.number().min(0).max(1),
  characteristics: z.number().min(0).max(1),
});

const categorySchema = z.object({
  name: z.string().min(2).max(60),
  description: z.string().max(200).optional().default(''),
  icon: z.string().max(40).optional().default('Package'),
});

const collectionScheduleSchema = z.object({
  collectionLocation: z.string().min(3).max(200),
  collectionWindow: z.string().min(3).max(200),
});

const possessionSchema = z.object({
  possessionStatus: z.enum(['with_finder', 'turned_in_security', 'lost_and_found_desk']),
});

// Public aggregate stats for the landing page
router.get('/public/stats', (_req, res) => {
  const db = getDb();
  const totalLost = (db.prepare('SELECT COUNT(*) as cnt FROM lost_items').get() as { cnt: number }).cnt;
  const totalFound = (db.prepare('SELECT COUNT(*) as cnt FROM found_items').get() as { cnt: number }).cnt;
  const totalMatches = (
    db.prepare(`SELECT COUNT(*) as cnt FROM potential_matches WHERE confidence_tier IN ('high', 'medium')`).get() as {
      cnt: number;
    }
  ).cnt;
  const totalRecovered = (
    db.prepare(`SELECT COUNT(*) as cnt FROM recovery_records WHERE status IN ('item_recovered', 'closed')`).get() as {
      cnt: number;
    }
  ).cnt;

  res.json({
    totalLost,
    totalFound,
    totalMatches,
    totalRecovered,
    activeAgents: 6,
  });
});

// Admin Overview & Analytics
router.get('/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
  const db = getDb();

  const totalUsers = (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }).cnt;
  const totalLost = (db.prepare('SELECT COUNT(*) as cnt FROM lost_items').get() as { cnt: number }).cnt;
  const totalFound = (db.prepare('SELECT COUNT(*) as cnt FROM found_items').get() as { cnt: number }).cnt;
  const successfulMatches = (
    db.prepare(`SELECT COUNT(*) as cnt FROM potential_matches WHERE confidence_tier IN ('high', 'medium')`).get() as {
      cnt: number;
    }
  ).cnt;
  const recoveredItems = (
    db.prepare(`SELECT COUNT(*) as cnt FROM recovery_records WHERE status IN ('item_recovered', 'closed')`).get() as {
      cnt: number;
    }
  ).cnt;
  const pendingClaims = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM claims WHERE status IN ('pending_verification', 'admin_review', 'verification_passed')`)
      .get() as { cnt: number }
  ).cnt;
  const reviewRequiredCount = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM claims WHERE status IN ('admin_review', 'verification_failed')`)
      .get() as { cnt: number }
  ).cnt;

  const byCategory = db
    .prepare(
      `SELECT c.name,
              (SELECT COUNT(*) FROM lost_items l WHERE l.category_id = c.id) as lostCount,
              (SELECT COUNT(*) FROM found_items f WHERE f.category_id = c.id) as foundCount
       FROM item_categories c
       WHERE c.is_active = 1
       ORDER BY c.sort_order ASC`,
    )
    .all();

  const confidenceDistribution = db
    .prepare(
      `SELECT confidence_tier as tier, COUNT(*) as count
       FROM potential_matches
       GROUP BY confidence_tier`,
    )
    .all();

  const agentStats = db
    .prepare(
      `SELECT agent_name as agentName, status, COUNT(*) as count, ROUND(AVG(duration_ms), 1) as avgDurationMs
       FROM agent_tasks
       GROUP BY agent_name, status`,
    )
    .all();

  const recentReports = db
    .prepare(
      `SELECT 'lost' as type, l.id, l.report_code, l.item_name, l.last_seen_location as location, l.status, l.created_at, p.full_name as reporter_name
       FROM lost_items l LEFT JOIN user_profiles p ON p.user_id = l.user_id
       UNION ALL
       SELECT 'found' as type, f.id, f.report_code, f.item_name, f.found_location as location, f.status, f.created_at, p.full_name as reporter_name
       FROM found_items f LEFT JOIN user_profiles p ON p.user_id = f.user_id
       ORDER BY created_at DESC LIMIT 20`,
    )
    .all();

  res.json({
    metrics: {
      totalUsers,
      totalLost,
      totalFound,
      successfulMatches,
      recoveredItems,
      pendingClaims,
      reviewRequiredCount,
    },
    charts: {
      byCategory,
      confidenceDistribution,
      agentStats,
    },
    recentReports,
  });
});

router.get('/admin/users', requireAuth, requireRole('admin'), (_req, res) => {
  const db = getDb();
  const users = db
    .prepare(
      `SELECT u.id, u.email, u.role, u.email_verified, u.is_active, u.created_at,
              p.full_name, p.campus_id, p.department, p.campus_zone
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       ORDER BY u.created_at DESC`,
    )
    .all();
  res.json({ users });
});

router.patch('/admin/users/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const { role, isActive } = req.body as { role?: 'student' | 'admin' | 'staff'; isActive?: boolean };
  if (role && !['student', 'admin', 'staff'].includes(role)) {
    res.status(400).json({ error: 'Invalid role' });
    return;
  }

  const targetUserId = String(req.params.id);
  db.prepare(
    `UPDATE users
     SET role = COALESCE(?, role),
         is_active = COALESCE(?, is_active),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(role || null, typeof isActive === 'boolean' ? (isActive ? 1 : 0) : null, targetUserId);

  logActivity(req.user!.id, 'admin_user_updated', 'user', targetUserId, { role, isActive }, req.ip);
  res.json({ message: 'User updated.' });
});

router.get('/admin/claims', requireAuth, requireRole('admin', 'staff'), (_req, res) => {
  const db = getDb();
  const claims = db
    .prepare(
      `SELECT cl.*, m.total_score, m.confidence_tier,
              l.report_code as lost_code, l.item_name as lost_name, l.private_ownership_clues,
              f.report_code as found_code, f.item_name as found_name, f.private_sensitive_details, f.possession_status,
              up.full_name as claimant_name, u.email as claimant_email
       FROM claims cl
       JOIN potential_matches m ON cl.match_id = m.id
       JOIN lost_items l ON m.lost_item_id = l.id
       JOIN found_items f ON m.found_item_id = f.id
       JOIN users u ON cl.claimant_id = u.id
       LEFT JOIN user_profiles up ON up.user_id = u.id
       ORDER BY cl.created_at DESC`,
    )
    .all() as Array<Record<string, string | number | null>>;

  const enriched = claims.map((c) => ({
    ...c,
    attempts: db
      .prepare(
        `SELECT va.submitted_answer, va.similarity_score, va.is_match, va.evaluation_notes, vq.question_text
         FROM verification_attempts va
         JOIN verification_questions vq ON va.question_id = vq.id
         WHERE va.claim_id = ?`,
      )
      .all(c.id),
  }));

  res.json({ claims: enriched });
});

router.post('/admin/claims/:id/decision', requireAuth, requireRole('admin', 'staff'), (req: AuthenticatedRequest, res) => {
  const parsed = decisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid decision payload' });
    return;
  }

  const db = getDb();
  const claimId = String(req.params.id);
  const claim = db
    .prepare(
      `SELECT cl.*, m.lost_item_id, m.found_item_id, l.item_name as lost_name
       FROM claims cl
       JOIN potential_matches m ON cl.match_id = m.id
       JOIN lost_items l ON m.lost_item_id = l.id
       WHERE cl.id = ?`,
    )
    .get(claimId) as Record<string, string> | undefined;

  if (!claim) {
    res.status(404).json({ error: 'Claim not found' });
    return;
  }

  if (parsed.data.decision === 'approve') {
    db.prepare(
      `UPDATE claims SET status = 'approved', admin_decision_notes = ?, reviewed_by = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(parsed.data.notes, req.user!.id, claim.id);

    const recovery = createOrUpdateRecoveryPlan(claim.id, req.user!.id);

    runNotificationAgent({
      userId: claim.claimant_id,
      type: 'admin_reviewed',
      title: 'Claim Approved — Collection Ready',
      message: `An administrator/staff member approved your claim for "${claim.lost_name}". View your Recovery Tracking page for collection details.`,
      relatedReportType: 'lost',
      relatedReportId: claim.lost_item_id,
      relatedClaimId: claim.id,
      dedupeKey: `claim_approved_${claim.id}`,
    });

    logActivity(req.user!.id, 'claim_approved', 'claim', claim.id, { notes: parsed.data.notes }, req.ip);
    res.json({ message: 'Claim approved and collection staged.', recovery });
  } else {
    db.prepare(
      `UPDATE claims SET status = 'rejected', admin_decision_notes = ?, reviewed_by = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(parsed.data.notes, req.user!.id, claim.id);
    db.prepare(`UPDATE lost_items SET status = 'claim_rejected', updated_at = datetime('now') WHERE id = ?`).run(
      claim.lost_item_id,
    );

    runNotificationAgent({
      userId: claim.claimant_id,
      type: 'admin_reviewed',
      title: 'Claim Rejected After Review',
      message: `Your claim for "${claim.lost_name}" was rejected. Reason: ${parsed.data.notes || 'Insufficient ownership verification.'}`,
      relatedReportType: 'lost',
      relatedReportId: claim.lost_item_id,
      relatedClaimId: claim.id,
      dedupeKey: `claim_rejected_${claim.id}`,
    });

    logActivity(req.user!.id, 'claim_rejected', 'claim', claim.id, { notes: parsed.data.notes }, req.ip);
    res.json({ message: 'Claim rejected.' });
  }
});

router.get('/admin/agents', requireAuth, requireRole('admin'), (_req, res) => {
  const db = getDb();
  const tasks = db
    .prepare('SELECT * FROM agent_tasks ORDER BY created_at DESC LIMIT 100')
    .all();
  res.json({ tasks });
});

router.get('/admin/logs', requireAuth, requireRole('admin'), (_req, res) => {
  const db = getDb();
  const logs = db
    .prepare(
      `SELECT al.*, u.email as actor_email
       FROM activity_logs al
       LEFT JOIN users u ON al.user_id = u.id
       ORDER BY al.created_at DESC LIMIT 120`,
    )
    .all();
  res.json({ logs });
});

router.get('/admin/weights', requireAuth, requireRole('admin'), (_req, res) => {
  const db = getDb();
  const row = db
    .prepare('SELECT value_json FROM system_settings WHERE key = ?')
    .get('matching_weights') as { value_json: string } | undefined;
  res.json({ weights: row ? JSON.parse(row.value_json) : null });
});

router.put('/admin/weights', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const parsed = weightsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid weights object' });
    return;
  }

  const w = parsed.data;
  const sum = w.image + w.description + w.category + w.location + w.time + w.characteristics;
  if (Math.abs(sum - 1) > 0.02) {
    res.status(400).json({ error: `Weights must sum to 1.0 (100%). Current sum: ${sum.toFixed(2)}` });
    return;
  }

  const db = getDb();
  db.prepare(`UPDATE system_settings SET value_json = ?, updated_at = datetime('now') WHERE key = ?`).run(
    JSON.stringify(w),
    'matching_weights',
  );
  logActivity(req.user!.id, 'matching_weights_updated', 'system_settings', 'matching_weights', w, req.ip);
  res.json({ weights: w });
});

router.post('/admin/categories', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid category payload' });
    return;
  }
  const db = getDb();
  const slug = parsed.data.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const id = generateId();

  try {
    db.prepare(
      `INSERT INTO item_categories (id, name, slug, description, icon, sort_order)
       VALUES (?, ?, ?, ?, ?, 99)`,
    ).run(id, parsed.data.name.trim(), slug, parsed.data.description, parsed.data.icon);
    logActivity(req.user!.id, 'category_created', 'item_category', id, { name: parsed.data.name }, req.ip);
    res.status(201).json({ id, name: parsed.data.name.trim(), slug });
  } catch {
    res.status(409).json({ error: 'Category already exists.' });
  }
});

// Staff Inventory & Handover Management
router.get('/staff/inventory', requireAuth, requireRole('staff', 'admin'), (_req, res) => {
  const db = getDb();
  const foundItems = db
    .prepare(
      `SELECT f.*, c.name as category_name, up.full_name as finder_name, u.email as finder_email
       FROM found_items f
       JOIN item_categories c ON f.category_id = c.id
       JOIN users u ON f.user_id = u.id
       LEFT JOIN user_profiles up ON up.user_id = u.id
       ORDER BY f.created_at DESC`,
    )
    .all();

  const recoveries = db
    .prepare(
      `SELECT rr.*, cl.claim_code, cl.status as claim_status, cl.verification_score,
              l.report_code as lost_code, l.item_name as lost_name,
              f.report_code as found_code, f.item_name as found_name,
              up.full_name as claimant_name
       FROM recovery_records rr
       JOIN claims cl ON rr.claim_id = cl.id
       JOIN lost_items l ON rr.lost_item_id = l.id
       JOIN found_items f ON rr.found_item_id = f.id
       JOIN users u ON cl.claimant_id = u.id
       LEFT JOIN user_profiles up ON up.user_id = u.id
       ORDER BY rr.created_at DESC`,
    )
    .all();

  res.json({ foundItems, recoveries });
});

router.post('/staff/found/:id/possession', requireAuth, requireRole('staff', 'admin'), (req: AuthenticatedRequest, res) => {
  const parsed = possessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid possession status' });
    return;
  }

  const db = getDb();
  const foundId = String(req.params.id);
  const result = db
    .prepare(`UPDATE found_items SET possession_status = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(parsed.data.possessionStatus, foundId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Found item not found' });
    return;
  }

  logActivity(
    req.user!.id,
    'staff_updated_possession',
    'found_item',
    foundId,
    parsed.data,
    req.ip,
  );
  res.json({ message: 'Possession status updated.' });
});

router.post(
  '/staff/claims/:id/schedule-collection',
  requireAuth,
  requireRole('staff', 'admin'),
  (req: AuthenticatedRequest, res) => {
    const parsed = collectionScheduleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Collection location and window are required' });
      return;
    }

    const claimId = String(req.params.id);
    try {
      const recovery = createOrUpdateRecoveryPlan(
        claimId,
        req.user!.id,
        parsed.data.collectionLocation,
        parsed.data.collectionWindow,
      ) as Record<string, string>;

      const db = getDb();
      const claim = db.prepare('SELECT claimant_id FROM claims WHERE id = ?').get(claimId) as
        | { claimant_id: string }
        | undefined;

      if (claim) {
        runNotificationAgent({
          userId: claim.claimant_id,
          type: 'collection_ready',
          title: 'Collection Arrangement Scheduled',
          message: `Pickup scheduled at ${parsed.data.collectionLocation} (${parsed.data.collectionWindow}). Handover code: ${recovery.handover_code}.`,
          relatedClaimId: claimId,
          dedupeKey: `collection_sched_${claimId}_${parsed.data.collectionLocation}`,
        });
      }

      logActivity(req.user!.id, 'collection_scheduled', 'claim', claimId, parsed.data, req.ip);
      res.json({ recovery });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to schedule collection' });
    }
  },
);

export default router;
