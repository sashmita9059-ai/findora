import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AuthenticatedRequest, logActivity, requireAuth } from '../middleware/auth.js';
import { confirmRecoveryStep } from '../agents/recoveryCoordinationAgent.js';
import { runNotificationAgent } from '../agents/notificationAgent.js';

const router = Router();

const recoveryActionSchema = z.object({
  action: z.enum(['verify_possession', 'confirm_recovered', 'close_case', 'escalate_dispute']),
  handoverCode: z.string().optional(),
});

router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(req.user!.id);
  const unreadCount = (
    db
      .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(req.user!.id) as { cnt: number }
  ).cnt;

  res.json({ notifications, unreadCount });
});

router.patch('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const notifId = String(req.params.id);
  const result = db
    .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
    .run(notifId, req.user!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Notification not found' });
    return;
  }
  res.json({ message: 'Notification marked as read.' });
});

router.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ message: 'All notifications marked as read.' });
});

router.get('/recovery', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';

  let query = `
    SELECT rr.*, cl.claim_code, cl.status as claim_status, cl.verification_score,
           l.report_code as lost_code, l.item_name as lost_name, l.status as lost_status, l.user_id as lost_user_id,
           f.report_code as found_code, f.item_name as found_name, f.status as found_status, f.user_id as found_user_id,
           f.possession_status
    FROM recovery_records rr
    JOIN claims cl ON rr.claim_id = cl.id
    JOIN lost_items l ON rr.lost_item_id = l.id
    JOIN found_items f ON rr.found_item_id = f.id
  `;
  const params: string[] = [];

  if (!isPrivileged) {
    query += ` WHERE l.user_id = ? OR f.user_id = ?`;
    params.push(req.user!.id, req.user!.id);
  }
  query += ` ORDER BY rr.created_at DESC`;

  const records = db.prepare(query).all(...params);
  res.json({ records });
});

router.get('/recovery/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';

  const recId = String(req.params.id);
  const record = db
    .prepare(
      `SELECT rr.*, cl.claim_code, cl.status as claim_status, cl.verification_score,
              l.report_code as lost_code, l.item_name as lost_name, l.status as lost_status,
              l.user_id as lost_user_id, l.last_seen_location, l.created_at as lost_created_at,
              f.report_code as found_code, f.item_name as found_name, f.status as found_status,
              f.user_id as found_user_id, f.found_location, f.possession_status
       FROM recovery_records rr
       JOIN claims cl ON rr.claim_id = cl.id
       JOIN lost_items l ON rr.lost_item_id = l.id
       JOIN found_items f ON rr.found_item_id = f.id
       WHERE rr.id = ? OR rr.claim_id = ?`,
    )
    .get(recId, recId) as Record<string, string | number | null> | undefined;

  if (!record) {
    res.status(404).json({ error: 'Recovery record not found' });
    return;
  }

  if (!isPrivileged && record.lost_user_id !== req.user!.id && record.found_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Unauthorized to view this recovery record' });
    return;
  }

  // Hide handover code from non-owner finders if not staff/admin/claimant
  const showHandoverCode = isPrivileged || record.lost_user_id === req.user!.id;

  res.json({
    record: {
      ...record,
      handover_code: showHandoverCode ? record.handover_code : 'PROTECTED',
    },
  });
});

router.post('/recovery/:id/action', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const parsed = recoveryActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recovery action' });
      return;
    }

    const recId = String(req.params.id);
    const updated = confirmRecoveryStep(
      recId,
      req.user!.id,
      req.user!.role,
      parsed.data.action,
      parsed.data.handoverCode,
    ) as Record<string, string | number>;

    if (parsed.data.action === 'confirm_recovered' && updated.status === 'item_recovered') {
      const db = getDb();
      const lost = db
        .prepare('SELECT user_id, item_name FROM lost_items WHERE id = ?')
        .get(updated.lost_item_id) as { user_id: string; item_name: string } | undefined;
      const found = db
        .prepare('SELECT user_id FROM found_items WHERE id = ?')
        .get(updated.found_item_id) as { user_id: string } | undefined;

      if (lost) {
        runNotificationAgent({
          userId: lost.user_id,
          type: 'item_recovered',
          title: 'Item Marked as Recovered',
          message: `Your item "${lost.item_name}" has been confirmed as recovered! Thank you for using FINDORA AI.`,
          relatedReportType: 'lost',
          relatedReportId: String(updated.lost_item_id),
          relatedClaimId: String(updated.claim_id),
          dedupeKey: `recovered_lost_${updated.id}`,
        });
      }
      if (found && (!lost || found.user_id !== lost.user_id)) {
        runNotificationAgent({
          userId: found.user_id,
          type: 'item_recovered',
          title: 'Found Item Returned to Owner',
          message: `The item you submitted ("${lost?.item_name || 'Found item'}") has been safely returned to its verified owner.`,
          relatedReportType: 'found',
          relatedReportId: String(updated.found_item_id),
          dedupeKey: `recovered_found_${updated.id}`,
        });
      }
    }

    logActivity(
      req.user!.id,
      `recovery_${parsed.data.action}`,
      'recovery_record',
      recId,
      undefined,
      req.ip,
    );

    res.json({ record: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Recovery action failed' });
  }
});

export default router;
