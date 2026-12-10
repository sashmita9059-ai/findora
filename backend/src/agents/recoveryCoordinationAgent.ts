import { getDb } from '../db/database.js';
import { generateHandoverCode, generateId } from '../utils/crypto.js';

export function suggestCampusCollectionPoint(possessionStatus: string, foundLocation: string): {
  location: string;
  window: string;
} {
  if (possessionStatus === 'turned_in_security') {
    return {
      location: 'Campus Central Security Office (Main Gate Block A)',
      window: 'Mon–Sat, 08:00 AM – 08:00 PM (Bring Campus Photo ID)',
    };
  }
  if (possessionStatus === 'lost_and_found_desk') {
    return {
      location: 'Student Union Lost & Found Desk (Ground Floor Counter 2)',
      window: 'Mon–Fri, 09:00 AM – 05:30 PM (Bring Campus Photo ID)',
    };
  }
  return {
    location: `Staff-Supervised Handover Booth — Student Union Desk (Found near ${foundLocation})`,
    window: 'Within 48 hours, 10:00 AM – 05:00 PM (Staff Verification Required)',
  };
}

export function createOrUpdateRecoveryPlan(claimId: string, staffId?: string, customLocation?: string, customWindow?: string) {
  const db = getDb();
  const claim = db
    .prepare(
      `SELECT cl.*, m.lost_item_id, m.found_item_id, f.possession_status, f.found_location
       FROM claims cl
       JOIN potential_matches m ON cl.match_id = m.id
       JOIN found_items f ON m.found_item_id = f.id
       WHERE cl.id = ?`,
    )
    .get(claimId) as Record<string, string> | undefined;

  if (!claim) {
    throw new Error('Claim not found');
  }

  const suggestion = suggestCampusCollectionPoint(claim.possession_status, claim.found_location);
  const existing = db
    .prepare('SELECT * FROM recovery_records WHERE claim_id = ?')
    .get(claimId) as Record<string, string | number> | undefined;

  if (existing) {
    db.prepare(
      `UPDATE recovery_records
       SET staff_id = COALESCE(?, staff_id),
           collection_location = COALESCE(?, collection_location),
           collection_window = COALESCE(?, collection_window),
           status = 'awaiting_collection',
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(staffId || null, customLocation || null, customWindow || null, existing.id);
    return db.prepare('SELECT * FROM recovery_records WHERE id = ?').get(existing.id);
  }

  const id = generateId();
  const handoverCode = generateHandoverCode();

  db.prepare(
    `INSERT INTO recovery_records (
      id, claim_id, lost_item_id, found_item_id, staff_id,
      collection_location, collection_window, handover_code, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_collection')`,
  ).run(
    id,
    claimId,
    claim.lost_item_id,
    claim.found_item_id,
    staffId || null,
    customLocation || suggestion.location,
    customWindow || suggestion.window,
    handoverCode,
  );

  db.prepare(`UPDATE claims SET status = 'awaiting_collection', updated_at = datetime('now') WHERE id = ?`).run(claimId);
  db.prepare(`UPDATE lost_items SET status = 'awaiting_collection', updated_at = datetime('now') WHERE id = ?`).run(claim.lost_item_id);
  db.prepare(`UPDATE found_items SET status = 'awaiting_collection', updated_at = datetime('now') WHERE id = ?`).run(claim.found_item_id);

  return db.prepare('SELECT * FROM recovery_records WHERE id = ?').get(id);
}

export function confirmRecoveryStep(
  recoveryId: string,
  actorId: string,
  actorRole: 'student' | 'staff' | 'admin',
  action: 'verify_possession' | 'confirm_recovered' | 'close_case' | 'escalate_dispute',
  handoverCodeProvided?: string,
) {
  const db = getDb();
  const rec = db
    .prepare(
      `SELECT rr.*, l.user_id as lost_owner_id, f.user_id as found_owner_id
       FROM recovery_records rr
       JOIN lost_items l ON rr.lost_item_id = l.id
       JOIN found_items f ON rr.found_item_id = f.id
       WHERE rr.id = ?`,
    )
    .get(recoveryId) as Record<string, string | number> | undefined;

  if (!rec) {
    throw new Error('Recovery record not found');
  }

  if (action === 'verify_possession') {
    if (actorRole !== 'staff' && actorRole !== 'admin') {
      throw new Error('Only staff or administrators can verify physical possession');
    }
    db.prepare(
      `UPDATE recovery_records SET staff_verified_possession = 1, staff_id = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(actorId, recoveryId);
  } else if (action === 'confirm_recovered') {
    const isLostOwner = rec.lost_owner_id === actorId;
    const isFinder = rec.found_owner_id === actorId;
    const isStaffOrAdmin = actorRole === 'staff' || actorRole === 'admin';

    if (!isLostOwner && !isFinder && !isStaffOrAdmin) {
      throw new Error('Not authorized to confirm recovery for this item');
    }

    if (isLostOwner && handoverCodeProvided && handoverCodeProvided.trim() !== rec.handover_code) {
      throw new Error('Invalid handover verification code');
    }

    if (isLostOwner) {
      db.prepare(`UPDATE recovery_records SET claimant_confirmed = 1, updated_at = datetime('now') WHERE id = ?`).run(recoveryId);
    }
    if (isFinder || isStaffOrAdmin) {
      db.prepare(
        `UPDATE recovery_records SET finder_confirmed = 1, staff_verified_possession = 1, updated_at = datetime('now') WHERE id = ?`,
      ).run(recoveryId);
    }

    const updated = db.prepare('SELECT * FROM recovery_records WHERE id = ?').get(recoveryId) as Record<
      string,
      string | number
    >;

    if (updated.claimant_confirmed === 1 || isStaffOrAdmin) {
      db.prepare(
        `UPDATE recovery_records SET status = 'item_recovered', recovered_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
      ).run(recoveryId);
      db.prepare(`UPDATE claims SET status = 'recovered', updated_at = datetime('now') WHERE id = ?`).run(rec.claim_id);
      db.prepare(`UPDATE lost_items SET status = 'item_recovered', updated_at = datetime('now') WHERE id = ?`).run(rec.lost_item_id);
      db.prepare(`UPDATE found_items SET status = 'item_recovered', updated_at = datetime('now') WHERE id = ?`).run(rec.found_item_id);
      db.prepare(`UPDATE potential_matches SET status = 'resolved', updated_at = datetime('now') WHERE lost_item_id = ? AND found_item_id = ?`).run(
        rec.lost_item_id,
        rec.found_item_id,
      );
    }
  } else if (action === 'close_case') {
    if (actorRole !== 'staff' && actorRole !== 'admin') {
      throw new Error('Only staff or administrators can close a recovery record');
    }
    db.prepare(`UPDATE recovery_records SET status = 'closed', updated_at = datetime('now') WHERE id = ?`).run(recoveryId);
    db.prepare(`UPDATE claims SET status = 'closed', updated_at = datetime('now') WHERE id = ?`).run(rec.claim_id);
    db.prepare(`UPDATE lost_items SET status = 'closed', updated_at = datetime('now') WHERE id = ?`).run(rec.lost_item_id);
    db.prepare(`UPDATE found_items SET status = 'closed', updated_at = datetime('now') WHERE id = ?`).run(rec.found_item_id);
  } else if (action === 'escalate_dispute') {
    db.prepare(`UPDATE recovery_records SET status = 'admin_review_required', updated_at = datetime('now') WHERE id = ?`).run(recoveryId);
    db.prepare(`UPDATE claims SET status = 'admin_review', updated_at = datetime('now') WHERE id = ?`).run(rec.claim_id);
    db.prepare(`UPDATE lost_items SET status = 'admin_review_required', updated_at = datetime('now') WHERE id = ?`).run(rec.lost_item_id);
  }

  return db.prepare('SELECT * FROM recovery_records WHERE id = ?').get(recoveryId);
}
