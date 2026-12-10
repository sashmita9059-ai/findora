import { getDb } from '../db/database.js';
import { evaluateVerificationAnswer } from '../services/similarity.js';
import { decryptSensitiveText, encryptSensitiveText, generateId } from '../utils/crypto.js';

export interface PublicVerificationQuestion {
  id: string;
  questionText: string;
  hint: string | null;
  questionOrder: number;
}

export function generateVerificationQuestionsForMatch(matchId: string): PublicVerificationQuestion[] {
  const db = getDb();

  const existing = db
    .prepare(
      `SELECT id, question_text, hint, question_order
       FROM verification_questions
       WHERE match_id = ?
       ORDER BY question_order ASC`,
    )
    .all(matchId) as Array<{
    id: string;
    question_text: string;
    hint: string | null;
    question_order: number;
  }>;

  if (existing.length > 0) {
    return existing.map((q) => ({
      id: q.id,
      questionText: q.question_text,
      hint: q.hint,
      questionOrder: q.question_order,
    }));
  }

  const matchRow = db
    .prepare(
      `SELECT m.id, m.lost_item_id, m.found_item_id,
              l.item_name as lost_name, l.private_ownership_clues, l.last_seen_location,
              f.item_name as found_name, f.private_sensitive_details, f.found_location,
              c.slug as category_slug
       FROM potential_matches m
       JOIN lost_items l ON m.lost_item_id = l.id
       JOIN found_items f ON m.found_item_id = f.id
       JOIN item_categories c ON f.category_id = c.id
       WHERE m.id = ?`,
    )
    .get(matchId) as Record<string, string | null> | undefined;

  if (!matchRow) {
    throw new Error('Potential match not found');
  }

  const questionsToCreate: Array<{
    questionText: string;
    expectedAnswer: string;
    clueSource: string;
    hint: string;
  }> = [];

  if (matchRow.private_sensitive_details?.trim()) {
    const promptByCat: Record<string, string> = {
      electronics: 'Describe any unique marking, sticker, engraving, wallpaper, or partial serial number on the found device.',
      wallets: 'Name specific contents inside the wallet (e.g., bank card issuer, transit card, or keepsake photo) that only the owner would know.',
      'id-cards': 'Provide the full ID number or exact holder name printed on the identification card.',
      bags: 'List at least two specific items inside the bag pockets or any custom keychain/tag attached.',
      keys: 'Describe the exact keychain, fob brand, or number and types of keys on the ring.',
    };
    questionsToCreate.push({
      questionText:
        promptByCat[matchRow.category_slug || ''] ||
        `What hidden or sensitive identifying detail on this ${matchRow.found_name} proves your ownership?`,
      expectedAnswer: matchRow.private_sensitive_details.trim(),
      clueSource: 'found_private_sensitive_details',
      hint: 'Refer to non-public serials, contents, engravings, or unique internal marks.',
    });
  }

  if (matchRow.private_ownership_clues?.trim()) {
    questionsToCreate.push({
      questionText:
        'Confirm the private ownership clue you originally recorded when reporting this item (e.g., secret mark, sticker, or inside detail).',
      expectedAnswer: matchRow.private_ownership_clues.trim(),
      clueSource: 'lost_private_ownership_clues',
      hint: 'Match the private clue saved in your lost item report.',
    });
  }

  if (matchRow.found_location?.trim()) {
    questionsToCreate.push({
      questionText: `Where on campus did you last have or misplace your ${matchRow.lost_name || 'item'}?`,
      expectedAnswer: matchRow.last_seen_location || matchRow.found_location,
      clueSource: 'location_consistency',
      hint: 'Mention the building, room, or campus zone.',
    });
  }

  const insertStmt = db.prepare(
    `INSERT INTO verification_questions (
      id, match_id, lost_item_id, found_item_id, question_text,
      expected_answer_encrypted, clue_source, hint, question_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  const created: PublicVerificationQuestion[] = [];
  questionsToCreate.forEach((q, idx) => {
    const qId = generateId();
    insertStmt.run(
      qId,
      matchRow.id,
      matchRow.lost_item_id,
      matchRow.found_item_id,
      q.questionText,
      encryptSensitiveText(q.expectedAnswer),
      q.clueSource,
      q.hint,
      idx + 1,
    );
    created.push({
      id: qId,
      questionText: q.questionText,
      hint: q.hint,
      questionOrder: idx + 1,
    });
  });

  return created;
}

export function evaluateClaimVerification(
  claimId: string,
  claimantId: string,
  answers: Array<{ questionId: string; answer: string }>,
): {
  averageScore: number;
  outcome: 'verification_passed' | 'admin_review' | 'verification_failed';
  requiresStaffReview: boolean;
  results: Array<{ questionId: string; score: number; isMatch: boolean; notes: string }>;
} {
  const db = getDb();

  const claim = db
    .prepare(
      `SELECT cl.*, m.lost_item_id, m.found_item_id, c.slug as category_slug
       FROM claims cl
       JOIN potential_matches m ON cl.match_id = m.id
       JOIN found_items f ON m.found_item_id = f.id
       JOIN item_categories c ON f.category_id = c.id
       WHERE cl.id = ? AND cl.claimant_id = ?`,
    )
    .get(claimId, claimantId) as Record<string, string> | undefined;

  if (!claim) {
    throw new Error('Claim not found or unauthorized');
  }

  const questions = db
    .prepare('SELECT * FROM verification_questions WHERE match_id = ? ORDER BY question_order ASC')
    .all(claim.match_id) as Array<{
    id: string;
    expected_answer_encrypted: string;
    clue_source: string;
  }>;

  const evalResults: Array<{ questionId: string; score: number; isMatch: boolean; notes: string }> = [];
  const insertAttempt = db.prepare(
    `INSERT INTO verification_attempts (
      id, claim_id, question_id, claimant_id, submitted_answer, similarity_score, is_match, evaluation_notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const q of questions) {
    const provided = answers.find((a) => a.questionId === q.id)?.answer || '';
    const expectedPlain = decryptSensitiveText(q.expected_answer_encrypted);
    const evaluation = evaluateVerificationAnswer(provided, expectedPlain);

    insertAttempt.run(
      generateId(),
      claimId,
      q.id,
      claimantId,
      provided,
      evaluation.score,
      evaluation.isMatch ? 1 : 0,
      evaluation.notes,
    );

    evalResults.push({
      questionId: q.id,
      score: evaluation.score,
      isMatch: evaluation.isMatch,
      notes: evaluation.notes,
    });
  }

  const avgScore =
    evalResults.length > 0
      ? Number((evalResults.reduce((acc, r) => acc + r.score, 0) / evalResults.length).toFixed(4))
      : 0;

  const highValueCategories = new Set(['electronics', 'wallets', 'id-cards', 'jewellery-and-accessories']);
  const isHighValue = highValueCategories.has(claim.category_slug);

  let outcome: 'verification_passed' | 'admin_review' | 'verification_failed';
  if (avgScore >= 0.7) {
    outcome = 'verification_passed';
  } else if (avgScore >= 0.4) {
    outcome = 'admin_review';
  } else {
    outcome = 'verification_failed';
  }

  const nextClaimStatus = isHighValue && outcome === 'verification_passed' ? 'verification_passed' : outcome;

  db.prepare(
    `UPDATE claims SET status = ?, verification_score = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(nextClaimStatus, avgScore, claimId);

  return {
    averageScore: avgScore,
    outcome,
    requiresStaffReview: isHighValue || outcome === 'admin_review',
    results: evalResults,
  };
}
