import { getDb } from '../db/database.js';
import { generateId } from '../utils/crypto.js';
import { runReportAnalysisAgent } from './reportAnalysisAgent.js';
import { runImageIntelligenceAgent } from './imageIntelligenceAgent.js';
import { runMatchmakingAgent } from './matchmakingAgent.js';
import {
  evaluateClaimVerification,
  generateVerificationQuestionsForMatch,
} from './ownershipVerificationAgent.js';
import { runNotificationAgent } from './notificationAgent.js';
import { createOrUpdateRecoveryPlan } from './recoveryCoordinationAgent.js';

async function executeWithTaskLogging<T>(
  traceId: string,
  agentName: string,
  triggerType: string,
  targetItemType: string,
  targetItemId: string,
  input: Record<string, unknown>,
  fn: () => Promise<T> | T,
  maxRetries = 2,
): Promise<T> {
  const db = getDb();
  const taskId = generateId();
  const start = Date.now();

  db.prepare(
    `INSERT INTO agent_tasks (
      id, trace_id, agent_name, trigger_type, target_item_type, target_item_id,
      status, attempt_count, input_json
    ) VALUES (?, ?, ?, ?, ?, ?, 'running', 1, ?)`,
  ).run(taskId, traceId, agentName, triggerType, targetItemType, targetItemId, JSON.stringify(input));

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const result = await fn();
      const durationMs = Date.now() - start;
      db.prepare(
        `UPDATE agent_tasks
         SET status = 'completed', attempt_count = ?, output_json = ?, duration_ms = ?, completed_at = datetime('now')
         WHERE id = ?`,
      ).run(attempt, JSON.stringify(result ?? {}), durationMs, taskId);
      return result;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        db.prepare(`UPDATE agent_tasks SET status = 'retrying', attempt_count = ? WHERE id = ?`).run(
          attempt + 1,
          taskId,
        );
      }
    }
  }

  const durationMs = Date.now() - start;
  const errMsg = lastError instanceof Error ? lastError.message : 'Agent execution error';
  db.prepare(
    `UPDATE agent_tasks
     SET status = 'failed', error_message = ?, duration_ms = ?, completed_at = datetime('now')
     WHERE id = ?`,
  ).run(errMsg, durationMs, taskId);
  throw lastError;
}

export async function orchestrateNewReportPipeline(
  itemType: 'lost' | 'found',
  itemId: string,
  triggerType = 'new_report',
) {
  const db = getDb();
  const traceId = generateId();
  const table = itemType === 'lost' ? 'lost_items' : 'found_items';

  // Deterministic status transition: AI Analysis in Progress
  db.prepare(`UPDATE ${table} SET status = 'ai_analysis_in_progress', updated_at = datetime('now') WHERE id = ?`).run(
    itemId,
  );

  // Step 1: Report Analysis Agent
  const structuredReport = await executeWithTaskLogging(
    traceId,
    'ReportAnalysisAgent',
    triggerType,
    itemType,
    itemId,
    { itemType, itemId },
    () => runReportAnalysisAgent(itemType, itemId),
  );

  // Step 2: Image Intelligence Agent
  const imageAnalysis = await executeWithTaskLogging(
    traceId,
    'ImageIntelligenceAgent',
    triggerType,
    itemType,
    itemId,
    { itemType, itemId },
    () => runImageIntelligenceAgent(itemType, itemId),
  );

  // Step 3: Matchmaking Agent
  const matches = await executeWithTaskLogging(
    traceId,
    'MatchmakingAgent',
    triggerType,
    itemType,
    itemId,
    { itemType, itemId },
    () => runMatchmakingAgent(itemType, itemId),
  );

  const actionableMatches = matches.filter((m) => m.confidenceTier === 'high' || m.confidenceTier === 'medium');

  // Deterministic report status update (never auto-recovers!)
  const nextStatus = actionableMatches.length > 0 ? 'potential_match_found' : 'no_match_found';
  db.prepare(`UPDATE ${table} SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(nextStatus, itemId);

  // Also update opposite items that gained an actionable match
  for (const m of actionableMatches) {
    const oppTable = itemType === 'lost' ? 'found_items' : 'lost_items';
    const oppId = itemType === 'lost' ? m.foundItemId : m.lostItemId;
    db.prepare(
      `UPDATE ${oppTable}
       SET status = 'potential_match_found', updated_at = datetime('now')
       WHERE id = ? AND status IN ('report_submitted', 'ai_analysis_in_progress', 'no_match_found')`,
    ).run(oppId);
  }

  // Step 4 & 5: Pre-stage Ownership Verification Questions + Dispatch Notification Agent
  const notifiedList: string[] = [];
  for (const m of actionableMatches) {
    if (m.confidenceTier === 'high') {
      await executeWithTaskLogging(
        traceId,
        'OwnershipVerificationAgent',
        'prestage_questions',
        'match',
        m.matchId,
        { matchId: m.matchId },
        () => generateVerificationQuestionsForMatch(m.matchId),
      );
    }

    if (m.isNewOrUpgraded) {
      const sent = await executeWithTaskLogging(
        traceId,
        'NotificationAgent',
        'match_discovered',
        'match',
        m.matchId,
        { matchId: m.matchId, tier: m.confidenceTier },
        () => {
          const pct = Math.round(m.totalScore * 100);
          const ownerNotified = runNotificationAgent({
            userId: m.lostOwnerId,
            type: 'potential_match',
            title:
              m.confidenceTier === 'high'
                ? `High-Confidence Match Found (${pct}%)`
                : `Possible Match Identified (${pct}%)`,
            message: `FINDORA AI matched your lost "${m.lostItemName}" with a found "${m.foundItemName}". Review match details and complete ownership verification to claim.`,
            relatedReportType: 'lost',
            relatedReportId: m.lostItemId,
            relatedMatchId: m.matchId,
            dedupeKey: `match_lost_${m.matchId}_${m.confidenceTier}`,
          });

          if (m.foundOwnerId !== m.lostOwnerId && m.confidenceTier === 'high') {
            runNotificationAgent({
              userId: m.foundOwnerId,
              type: 'potential_match',
              title: `Potential Owner Matched (${pct}%)`,
              message: `A student's lost report for "${m.lostItemName}" matched your found item submission "${m.foundItemName}". Verification is handled securely by FINDORA AI.`,
              relatedReportType: 'found',
              relatedReportId: m.foundItemId,
              relatedMatchId: m.matchId,
              dedupeKey: `match_found_${m.matchId}_${m.confidenceTier}`,
            });
          }
          return ownerNotified;
        },
      );
      if (sent) notifiedList.push(m.matchId);
    }
  }

  return {
    traceId,
    structuredReport,
    imageAnalysis,
    matchCount: matches.length,
    actionableMatchCount: actionableMatches.length,
    notificationsSent: notifiedList.length,
    matches,
  };
}

export async function orchestrateClaimVerificationSubmission(
  claimId: string,
  claimantId: string,
  answers: Array<{ questionId: string; answer: string }>,
) {
  const db = getDb();
  const traceId = generateId();

  const evalResult = await executeWithTaskLogging(
    traceId,
    'OwnershipVerificationAgent',
    'evaluate_answers',
    'claim',
    claimId,
    { claimId, answerCount: answers.length },
    () => evaluateClaimVerification(claimId, claimantId, answers),
  );

  const claimRow = db
    .prepare(
      `SELECT cl.*, m.lost_item_id, m.found_item_id, l.item_name as lost_name
       FROM claims cl
       JOIN potential_matches m ON cl.match_id = m.id
       JOIN lost_items l ON m.lost_item_id = l.id
       WHERE cl.id = ?`,
    )
    .get(claimId) as Record<string, string> | undefined;

  if (!claimRow) throw new Error('Claim not found');

  if (evalResult.outcome === 'verification_passed' && !evalResult.requiresStaffReview) {
    db.prepare(`UPDATE lost_items SET status = 'verification_successful', updated_at = datetime('now') WHERE id = ?`).run(
      claimRow.lost_item_id,
    );
    await executeWithTaskLogging(
      traceId,
      'RecoveryCoordinationAgent',
      'auto_stage_collection',
      'claim',
      claimId,
      { claimId },
      () => createOrUpdateRecoveryPlan(claimId),
    );
    await executeWithTaskLogging(
      traceId,
      'NotificationAgent',
      'verification_passed',
      'claim',
      claimId,
      { claimId },
      () =>
        runNotificationAgent({
          userId: claimantId,
          type: 'collection_ready',
          title: 'Ownership Verified — Collection Ready',
          message: `Your ownership verification for "${claimRow.lost_name}" succeeded. Check your Recovery Tracking page for your handover code and collection instructions.`,
          relatedReportType: 'lost',
          relatedReportId: claimRow.lost_item_id,
          relatedClaimId: claimId,
          dedupeKey: `claim_collection_${claimId}`,
        }),
    );
  } else if (evalResult.outcome === 'verification_passed' && evalResult.requiresStaffReview) {
    // High-value item: require authorized staff/admin review before releasing!
    db.prepare(`UPDATE claims SET status = 'admin_review', updated_at = datetime('now') WHERE id = ?`).run(claimId);
    db.prepare(`UPDATE lost_items SET status = 'admin_review_required', updated_at = datetime('now') WHERE id = ?`).run(
      claimRow.lost_item_id,
    );

    await executeWithTaskLogging(
      traceId,
      'NotificationAgent',
      'high_value_staff_review',
      'claim',
      claimId,
      { claimId },
      () =>
        runNotificationAgent({
          userId: claimantId,
          type: 'verification_escalated',
          title: 'Verification Passed — Staff Authorization Queued',
          message: `Your answers for "${claimRow.lost_name}" passed AI verification (${Math.round(evalResult.averageScore * 100)}%). Because this is a high-value item category, campus staff will finalize release authorization shortly.`,
          relatedReportType: 'lost',
          relatedReportId: claimRow.lost_item_id,
          relatedClaimId: claimId,
          dedupeKey: `claim_staff_review_${claimId}`,
        }),
    );
  } else if (evalResult.outcome === 'admin_review') {
    db.prepare(`UPDATE lost_items SET status = 'admin_review_required', updated_at = datetime('now') WHERE id = ?`).run(
      claimRow.lost_item_id,
    );
    await executeWithTaskLogging(
      traceId,
      'NotificationAgent',
      'uncertain_verification',
      'claim',
      claimId,
      { claimId },
      () =>
        runNotificationAgent({
          userId: claimantId,
          type: 'verification_escalated',
          title: 'Claim Forwarded for Administrator Review',
          message: `Your verification responses for "${claimRow.lost_name}" scored ${Math.round(evalResult.averageScore * 100)}% and require manual administrator review.`,
          relatedReportType: 'lost',
          relatedReportId: claimRow.lost_item_id,
          relatedClaimId: claimId,
          dedupeKey: `claim_admin_review_${claimId}`,
        }),
    );
  } else {
    db.prepare(`UPDATE lost_items SET status = 'verification_failed', updated_at = datetime('now') WHERE id = ?`).run(
      claimRow.lost_item_id,
    );
    await executeWithTaskLogging(
      traceId,
      'NotificationAgent',
      'verification_failed',
      'claim',
      claimId,
      { claimId },
      () =>
        runNotificationAgent({
          userId: claimantId,
          type: 'verification_failed',
          title: 'Ownership Verification Unsuccessful',
          message: `Your responses did not sufficiently match the protected details for "${claimRow.lost_name}". You may request an administrator review if you believe this is an error.`,
          relatedReportType: 'lost',
          relatedReportId: claimRow.lost_item_id,
          relatedClaimId: claimId,
          dedupeKey: `claim_failed_${claimId}`,
        }),
    );
  }

  return { traceId, ...evalResult };
}
