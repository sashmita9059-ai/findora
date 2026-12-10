import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { generateId, generateReportCode } from '../utils/crypto.js';
import { AuthenticatedRequest, logActivity, requireAuth, requireRole } from '../middleware/auth.js';
import { generateVerificationQuestionsForMatch } from '../agents/ownershipVerificationAgent.js';
import { orchestrateClaimVerificationSubmission } from '../agents/orchestrator.js';
import { runMatchmakingAgent } from '../agents/matchmakingAgent.js';
import { runNotificationAgent } from '../agents/notificationAgent.js';

const router = Router();

const claimInitSchema = z.object({
  matchId: z.string().min(1),
});

const verifyAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        answer: z.string().min(1).max(500),
      }),
    )
    .min(1),
});

function getPublicImages(itemType: 'lost' | 'found', itemId: string) {
  const db = getDb();
  return db
    .prepare(
      `SELECT ii.id, ii.original_filename, ia.detected_object, ia.primary_color, ia.shape, ia.mode
       FROM item_images ii
       LEFT JOIN image_analysis ia ON ia.image_id = ii.id
       WHERE ii.item_type = ? AND ii.item_id = ? AND ii.is_private = 0`,
    )
    .all(itemType, itemId)
    .map((r) => {
      const row = r as Record<string, string | null>;
      return {
        id: row.id,
        url: `/api/reports/images/${row.id}`,
        detectedObject: row.detected_object,
        primaryColor: row.primary_color,
        shape: row.shape,
        mode: row.mode,
      };
    });
}

router.get('/matches', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
  const tierFilter = typeof req.query.tier === 'string' ? req.query.tier : '';

  let query = `
    SELECT m.*,
           l.report_code as lost_code, l.item_name as lost_name, l.public_description as lost_description,
           l.last_seen_location, l.lost_at, l.user_id as lost_user_id, l.status as lost_status,
           f.report_code as found_code, f.item_name as found_name, f.public_description as found_description,
           f.visible_characteristics as found_visible_characteristics, f.found_location, f.found_at,
           f.possession_status, f.user_id as found_user_id, f.status as found_status,
           lc.name as lost_category, fc.name as found_category,
           cl.id as claim_id, cl.claim_code, cl.status as claim_status, cl.verification_score
    FROM potential_matches m
    JOIN lost_items l ON m.lost_item_id = l.id
    JOIN found_items f ON m.found_item_id = f.id
    JOIN item_categories lc ON l.category_id = lc.id
    JOIN item_categories fc ON f.category_id = fc.id
    LEFT JOIN claims cl ON cl.match_id = m.id AND cl.claimant_id = l.user_id
    WHERE 1=1
  `;
  const params: string[] = [];

  if (!isPrivileged) {
    query += ` AND (l.user_id = ? OR f.user_id = ?) AND m.confidence_tier IN ('high', 'medium')`;
    params.push(req.user!.id, req.user!.id);
  }
  if (tierFilter && ['high', 'medium', 'low'].includes(tierFilter)) {
    query += ` AND m.confidence_tier = ?`;
    params.push(tierFilter);
  }

  query += ` ORDER BY m.total_score DESC, m.created_at DESC`;

  const rows = db.prepare(query).all(...params) as Array<Record<string, string | number | null>>;

  const matches = rows.map((r) => ({
    id: r.id,
    totalScore: r.total_score,
    confidenceTier: r.confidence_tier,
    scores: {
      image: r.image_score,
      description: r.description_score,
      category: r.category_score,
      location: r.location_score,
      time: r.time_score,
      characteristics: r.characteristics_score,
    },
    weights: JSON.parse(String(r.weights_snapshot_json || '{}')),
    explanation: JSON.parse(String(r.explanation_json || '{}')),
    status: r.status,
    createdAt: r.created_at,
    canClaim: r.lost_user_id === req.user!.id || isPrivileged,
    claim: r.claim_id
      ? {
          id: r.claim_id,
          claimCode: r.claim_code,
          status: r.claim_status,
          verificationScore: r.verification_score,
        }
      : null,
    lostItem: {
      id: r.lost_item_id,
      reportCode: r.lost_code,
      itemName: r.lost_name,
      category: r.lost_category,
      description: r.lost_description,
      location: r.last_seen_location,
      timestamp: r.lost_at,
      status: r.lost_status,
      isMine: r.lost_user_id === req.user!.id,
      images: getPublicImages('lost', String(r.lost_item_id)),
    },
    foundItem: {
      id: r.found_item_id,
      reportCode: r.found_code,
      itemName: r.found_name,
      category: r.found_category,
      // Keep sensitive details strictly redacted from public match feed
      description: r.found_description,
      visibleCharacteristics: r.found_visible_characteristics,
      location: r.found_location,
      timestamp: r.found_at,
      possessionStatus: r.possession_status,
      status: r.found_status,
      isMine: r.found_user_id === req.user!.id,
      images: getPublicImages('found', String(r.found_item_id)),
    },
  }));

  res.json({ matches });
});

router.get('/matches/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
  const matchId = String(req.params.id);
  const row = db
    .prepare(
      `SELECT m.*,
              l.report_code as lost_code, l.item_name as lost_name, l.public_description as lost_description,
              l.last_seen_location, l.lost_at, l.user_id as lost_user_id, l.status as lost_status,
              f.report_code as found_code, f.item_name as found_name, f.public_description as found_description,
              f.visible_characteristics as found_visible_characteristics, f.found_location, f.found_at,
              f.possession_status, f.user_id as found_user_id, f.status as found_status,
              lc.name as lost_category, fc.name as found_category
       FROM potential_matches m
       JOIN lost_items l ON m.lost_item_id = l.id
       JOIN found_items f ON m.found_item_id = f.id
       JOIN item_categories lc ON l.category_id = lc.id
       JOIN item_categories fc ON f.category_id = fc.id
       WHERE m.id = ?`,
    )
    .get(matchId) as Record<string, string | number | null> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  if (!isPrivileged && row.lost_user_id !== req.user!.id && row.found_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Unauthorized to view this match' });
    return;
  }

  const existingClaim = db
    .prepare('SELECT id, claim_code, status, verification_score FROM claims WHERE match_id = ? AND claimant_id = ?')
    .get(row.id, row.lost_user_id);

  res.json({
    match: {
      id: row.id,
      totalScore: row.total_score,
      confidenceTier: row.confidence_tier,
      scores: {
        image: row.image_score,
        description: row.description_score,
        category: row.category_score,
        location: row.location_score,
        time: row.time_score,
        characteristics: row.characteristics_score,
      },
      weights: JSON.parse(String(row.weights_snapshot_json || '{}')),
      explanation: JSON.parse(String(row.explanation_json || '{}')),
      status: row.status,
      claim: existingClaim || null,
      lostItem: {
        id: row.lost_item_id,
        reportCode: row.lost_code,
        itemName: row.lost_name,
        category: row.lost_category,
        description: row.lost_description,
        location: row.last_seen_location,
        timestamp: row.lost_at,
        status: row.lost_status,
        images: getPublicImages('lost', String(row.lost_item_id)),
      },
      foundItem: {
        id: row.found_item_id,
        reportCode: row.found_code,
        itemName: row.found_name,
        category: row.found_category,
        description: row.found_description,
        visibleCharacteristics: row.found_visible_characteristics,
        location: row.found_location,
        timestamp: row.found_at,
        possessionStatus: row.possession_status,
        status: row.found_status,
        images: getPublicImages('found', String(row.found_item_id)),
      },
    },
  });
});

router.post('/matches/re-evaluate', requireAuth, requireRole('admin', 'staff'), (_req, res) => {
  const db = getDb();
  const activeLost = db
    .prepare(`SELECT id FROM lost_items WHERE status NOT IN ('item_recovered', 'closed')`)
    .all() as Array<{ id: string }>;

  let evaluatedCount = 0;
  for (const item of activeLost) {
    const resList = runMatchmakingAgent('lost', item.id);
    evaluatedCount += resList.length;
  }

  res.json({ message: 'Matching engine re-evaluated active reports.', matchesEvaluated: evaluatedCount });
});

router.post('/claims', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = claimInitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'matchId is required' });
    return;
  }

  const db = getDb();
  const match = db
    .prepare(
      `SELECT m.*, l.user_id as lost_owner_id, l.item_name as lost_name
       FROM potential_matches m
       JOIN lost_items l ON m.lost_item_id = l.id
       WHERE m.id = ?`,
    )
    .get(parsed.data.matchId) as Record<string, string> | undefined;

  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  if (match.lost_owner_id !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Only the owner of the lost item report can initiate a claim.' });
    return;
  }

  let claim = db
    .prepare('SELECT * FROM claims WHERE match_id = ? AND claimant_id = ?')
    .get(match.id, req.user!.id) as Record<string, string | number | null> | undefined;

  if (!claim) {
    const claimId = generateId();
    const claimCode = generateReportCode('CLM');
    db.prepare(
      `INSERT INTO claims (id, claim_code, match_id, claimant_id, status)
       VALUES (?, ?, ?, ?, 'pending_verification')`,
    ).run(claimId, claimCode, match.id, req.user!.id);

    db.prepare(`UPDATE potential_matches SET status = 'claim_initiated', updated_at = datetime('now') WHERE id = ?`).run(
      match.id,
    );
    db.prepare(
      `UPDATE lost_items SET status = 'ownership_verification_pending', updated_at = datetime('now') WHERE id = ?`,
    ).run(match.lost_item_id);

    runNotificationAgent({
      userId: req.user!.id,
      type: 'verification_required',
      title: 'Ownership Verification Questions Ready',
      message: `Please answer the AI-generated verification questions for "${match.lost_name}" to prove ownership.`,
      relatedMatchId: match.id,
      relatedClaimId: claimId,
      dedupeKey: `claim_init_${claimId}`,
    });

    logActivity(req.user!.id, 'claim_initiated', 'claim', claimId, { matchId: match.id }, req.ip);
    claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(claimId) as Record<string, string | number | null>;
  }

  const questions = generateVerificationQuestionsForMatch(match.id);
  res.status(201).json({ claim, questions });
});

router.get('/claims/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
  const claimId = String(req.params.id);
  const claim = db
    .prepare(
      `SELECT cl.*, m.total_score, m.confidence_tier, m.lost_item_id, m.found_item_id,
              l.report_code as lost_code, l.item_name as lost_name, l.last_seen_location,
              f.report_code as found_code, f.item_name as found_name, f.found_location, f.possession_status
       FROM claims cl
       JOIN potential_matches m ON cl.match_id = m.id
       JOIN lost_items l ON m.lost_item_id = l.id
       JOIN found_items f ON m.found_item_id = f.id
       WHERE cl.id = ?`,
    )
    .get(claimId) as Record<string, string | number | null> | undefined;

  if (!claim) {
    res.status(404).json({ error: 'Claim not found' });
    return;
  }

  if (!isPrivileged && claim.claimant_id !== req.user!.id) {
    res.status(403).json({ error: 'Unauthorized to access this claim' });
    return;
  }

  // NEVER select expected_answer_encrypted!
  const questions = db
    .prepare(
      `SELECT id, question_text as questionText, hint, question_order as questionOrder
       FROM verification_questions
       WHERE match_id = ?
       ORDER BY question_order ASC`,
    )
    .all(claim.match_id);

  const attempts = db
    .prepare(
      `SELECT id, question_id, submitted_answer, similarity_score, is_match, evaluation_notes, created_at
       FROM verification_attempts
       WHERE claim_id = ?
       ORDER BY created_at DESC`,
    )
    .all(claim.id);

  const recovery = db.prepare('SELECT * FROM recovery_records WHERE claim_id = ?').get(claim.id) || null;

  res.json({
    claim,
    questions,
    attempts,
    recovery,
    foundImages: getPublicImages('found', String(claim.found_item_id)),
  });
});

router.post('/claims/:id/verify', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = verifyAnswersSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please answer all verification questions.' });
      return;
    }

    const claimId = String(req.params.id);
    const result = await orchestrateClaimVerificationSubmission(
      claimId,
      req.user!.id,
      parsed.data.answers,
    );

    logActivity(
      req.user!.id,
      'verification_submitted',
      'claim',
      claimId,
      { outcome: result.outcome, score: result.averageScore },
      req.ip,
    );

    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to evaluate verification' });
  }
});

export default router;
