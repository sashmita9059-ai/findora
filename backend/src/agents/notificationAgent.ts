import { getDb } from '../db/database.js';
import { generateId } from '../utils/crypto.js';

export interface NotificationPayload {
  userId: string;
  type:
    | 'potential_match'
    | 'verification_required'
    | 'verification_passed'
    | 'verification_escalated'
    | 'verification_failed'
    | 'admin_reviewed'
    | 'collection_ready'
    | 'item_recovered'
    | 'info_required';
  title: string;
  message: string;
  relatedReportType?: 'lost' | 'found';
  relatedReportId?: string;
  relatedMatchId?: string;
  relatedClaimId?: string;
  dedupeKey?: string;
}

export function runNotificationAgent(payload: NotificationPayload): boolean {
  const db = getDb();

  if (payload.dedupeKey) {
    const existing = db
      .prepare('SELECT id FROM notifications WHERE user_id = ? AND dedupe_key = ?')
      .get(payload.userId, payload.dedupeKey);
    if (existing) {
      return false; // Prevent duplicate alerts
    }
  }

  db.prepare(
    `INSERT INTO notifications (
      id, user_id, type, title, message,
      related_report_type, related_report_id, related_match_id, related_claim_id,
      is_read, channel, dedupe_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'in_app', ?)`,
  ).run(
    generateId(),
    payload.userId,
    payload.type,
    payload.title,
    payload.message,
    payload.relatedReportType || null,
    payload.relatedReportId || null,
    payload.relatedMatchId || null,
    payload.relatedClaimId || null,
    payload.dedupeKey || null,
  );

  return true;
}
