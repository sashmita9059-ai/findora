import { getDb } from '../db/database.js';
import {
  cosineSimilarity,
  locationProximityScore,
  textSemanticSimilarity,
  timeProximityScore,
} from '../services/similarity.js';
import { generateId } from '../utils/crypto.js';
import { ConfidenceTier, MatchingWeights, ReportStructuredData } from '../types/domain.js';

export interface MatchCandidateResult {
  matchId: string;
  lostItemId: string;
  foundItemId: string;
  totalScore: number;
  confidenceTier: ConfidenceTier;
  isNewOrUpgraded: boolean;
  lostOwnerId: string;
  foundOwnerId: string;
  lostItemName: string;
  foundItemName: string;
}

const RELATED_CATEGORIES: Record<string, string[]> = {
  electronics: ['jewellery-and-accessories'],
  wallets: ['bags', 'id-cards'],
  'id-cards': ['wallets'],
  bags: ['wallets', 'clothing'],
};

export function getMatchingWeights(): MatchingWeights {
  const db = getDb();
  const row = db
    .prepare('SELECT value_json FROM system_settings WHERE key = ?')
    .get('matching_weights') as { value_json: string } | undefined;

  if (!row) {
    return {
      image: 0.35,
      description: 0.25,
      category: 0.15,
      location: 0.10,
      time: 0.10,
      characteristics: 0.05,
    };
  }
  return JSON.parse(row.value_json) as MatchingWeights;
}

function getLatestImageAnalysis(itemType: 'lost' | 'found', itemId: string) {
  const db = getDb();
  return db
    .prepare(
      `SELECT ia.*
       FROM item_images ii
       JOIN image_analysis ia ON ia.image_id = ii.id
       WHERE ii.item_type = ? AND ii.item_id = ?
       ORDER BY ii.created_at DESC
       LIMIT 1`,
    )
    .get(itemType, itemId) as Record<string, string | number> | undefined;
}

function computeImageScore(
  lostImg: Record<string, string | number> | undefined,
  foundImg: Record<string, string | number> | undefined,
  lostName: string,
  foundName: string,
): { score: number; note: string } {
  if (!lostImg || !foundImg) {
    if (lostImg || foundImg) {
      const imgAnalysis = lostImg || foundImg;
      const otherText = lostImg ? foundName : lostName;
      const detected = `${imgAnalysis?.detected_object || ''} ${imgAnalysis?.primary_color || ''} ${imgAnalysis?.generated_description || ''}`;
      const crossModal = textSemanticSimilarity(detected, otherText);
      const score = Number((0.3 + crossModal * 0.5).toFixed(4));
      return {
        score,
        note: 'Single image uploaded: cross-modal comparison between AI visual tags and report text.',
      };
    }
    return {
      score: 0.35,
      note: 'No images uploaded on either report; neutral baseline applied.',
    };
  }

  const embA = JSON.parse(String(lostImg.embedding_json || '[]')) as number[];
  const embB = JSON.parse(String(foundImg.embedding_json || '[]')) as number[];
  const vecSim = cosineSimilarity(embA, embB);

  const colorMatch =
    String(lostImg.primary_color || '').toLowerCase() ===
    String(foundImg.primary_color || '').toLowerCase()
      ? 1.0
      : 0.25;

  const objectSim = textSemanticSimilarity(
    `${lostImg.detected_object || ''} ${lostImg.shape || ''} ${lostImg.generated_description || ''}`,
    `${foundImg.detected_object || ''} ${foundImg.shape || ''} ${foundImg.generated_description || ''}`,
  );

  const score = Math.min(1, 0.55 * vecSim + 0.25 * colorMatch + 0.2 * objectSim);
  return {
    score: Number(score.toFixed(4)),
    note: `Visual embedding cosine=${(vecSim * 100).toFixed(0)}%, primary color ${lostImg.primary_color} vs ${foundImg.primary_color}.`,
  };
}

function computeCharacteristicsScore(
  lostStruct: ReportStructuredData | null,
  foundStruct: ReportStructuredData | null,
  lostChars: string,
  foundChars: string,
): number {
  const charTextSim = textSemanticSimilarity(lostChars, foundChars);
  if (!lostStruct || !foundStruct) return charTextSim;

  const colorOverlap = lostStruct.colors.some((c) => foundStruct.colors.includes(c)) ? 1 : 0;
  const brandOverlap = lostStruct.brandsOrModels.some((b) => foundStruct.brandsOrModels.includes(b))
    ? 1
    : 0;
  const matOverlap = lostStruct.materials.some((m) => foundStruct.materials.includes(m)) ? 1 : 0;

  const attrAvg = (colorOverlap + brandOverlap + matOverlap) / 3;
  return Number(Math.max(charTextSim, 0.5 * charTextSim + 0.5 * attrAvg).toFixed(4));
}

export function runMatchmakingAgent(
  targetType: 'lost' | 'found',
  targetId: string,
): MatchCandidateResult[] {
  const db = getDb();
  const weights = getMatchingWeights();

  const lostRows = (
    targetType === 'lost'
      ? db
          .prepare(
            `SELECT l.*, c.slug as category_slug, c.name as category_name
             FROM lost_items l JOIN item_categories c ON l.category_id = c.id
             WHERE l.id = ? AND l.status NOT IN ('item_recovered', 'closed')`,
          )
          .all(targetId)
      : db
          .prepare(
            `SELECT l.*, c.slug as category_slug, c.name as category_name
             FROM lost_items l JOIN item_categories c ON l.category_id = c.id
             WHERE l.status NOT IN ('item_recovered', 'closed')`,
          )
          .all()
  ) as Array<Record<string, string | null>>;

  const foundRows = (
    targetType === 'found'
      ? db
          .prepare(
            `SELECT f.*, c.slug as category_slug, c.name as category_name
             FROM found_items f JOIN item_categories c ON f.category_id = c.id
             WHERE f.id = ? AND f.status NOT IN ('item_recovered', 'closed')`,
          )
          .all(targetId)
      : db
          .prepare(
            `SELECT f.*, c.slug as category_slug, c.name as category_name
             FROM found_items f JOIN item_categories c ON f.category_id = c.id
             WHERE f.status NOT IN ('item_recovered', 'closed')`,
          )
          .all()
  ) as Array<Record<string, string | null>>;

  const results: MatchCandidateResult[] = [];

  for (const lost of lostRows) {
    for (const found of foundRows) {
      // Do not match a user's own lost report with their own found report unless needed, wait:
      // Normally different users, though if testing/reporting for another, allow if different IDs
      const lostImg = getLatestImageAnalysis('lost', lost.id!);
      const foundImg = getLatestImageAnalysis('found', found.id!);

      const imgResult = computeImageScore(
        lostImg,
        foundImg,
        `${lost.item_name} ${lost.public_description}`,
        `${found.item_name} ${found.public_description}`,
      );

      const descScore = Number(
        textSemanticSimilarity(
          `${lost.item_name} ${lost.public_description}`,
          `${found.item_name} ${found.public_description}`,
        ).toFixed(4),
      );

      let catScore = 0.2;
      if (lost.category_id === found.category_id) {
        catScore = 1.0;
      } else if (
        RELATED_CATEGORIES[lost.category_slug || '']?.includes(found.category_slug || '') ||
        RELATED_CATEGORIES[found.category_slug || '']?.includes(lost.category_slug || '')
      ) {
        catScore = 0.65;
      }

      const locScore = Number(
        locationProximityScore(lost.last_seen_location || '', found.found_location || '').toFixed(4),
      );
      const timeScore = Number(
        timeProximityScore(lost.lost_at || '', found.found_at || '').toFixed(4),
      );

      const lostStruct = lost.ai_structured_data
        ? (JSON.parse(lost.ai_structured_data) as ReportStructuredData)
        : null;
      const foundStruct = found.ai_structured_data
        ? (JSON.parse(found.ai_structured_data) as ReportStructuredData)
        : null;

      const charScore = computeCharacteristicsScore(
        lostStruct,
        foundStruct,
        lost.identifying_characteristics || '',
        found.visible_characteristics || '',
      );

      const totalScore = Number(
        (
          imgResult.score * weights.image +
          descScore * weights.description +
          catScore * weights.category +
          locScore * weights.location +
          timeScore * weights.time +
          charScore * weights.characteristics
        ).toFixed(4),
      );

      // Ignore completely unrelated items below 0.28
      if (totalScore < 0.28) continue;

      const confidenceTier: ConfidenceTier =
        totalScore >= 0.7 ? 'high' : totalScore >= 0.45 ? 'medium' : 'low';

      const explanation = {
        summary: `${Math.round(totalScore * 100)}% overall confidence (${confidenceTier.toUpperCase()})`,
        factors: [
          {
            factor: 'Image Similarity',
            weight: weights.image,
            score: imgResult.score,
            detail: imgResult.note,
          },
          {
            factor: 'Description Similarity',
            weight: weights.description,
            score: descScore,
            detail: `Semantic overlap between "${lost.item_name}" and "${found.item_name}".`,
          },
          {
            factor: 'Category Alignment',
            weight: weights.category,
            score: catScore,
            detail: `${lost.category_name} vs ${found.category_name}.`,
          },
          {
            factor: 'Location Proximity',
            weight: weights.location,
            score: locScore,
            detail: `"${lost.last_seen_location}" vs "${found.found_location}".`,
          },
          {
            factor: 'Time Window',
            weight: weights.time,
            score: timeScore,
            detail: `Lost ${lost.lost_at?.slice(0, 16)} vs Found ${found.found_at?.slice(0, 16)}.`,
          },
          {
            factor: 'Additional Characteristics',
            weight: weights.characteristics,
            score: charScore,
            detail: 'Comparison of brand, color, material, and visible attributes.',
          },
        ],
      };

      const existing = db
        .prepare('SELECT id, confidence_tier, total_score FROM potential_matches WHERE lost_item_id = ? AND found_item_id = ?')
        .get(lost.id, found.id) as { id: string; confidence_tier: ConfidenceTier; total_score: number } | undefined;

      let matchId: string;
      let isNewOrUpgraded = false;

      if (existing) {
        matchId = existing.id;
        if (existing.confidence_tier === 'low' && confidenceTier !== 'low') {
          isNewOrUpgraded = true;
        }
        db.prepare(
          `UPDATE potential_matches
           SET total_score = ?, confidence_tier = ?, image_score = ?, description_score = ?,
               category_score = ?, location_score = ?, time_score = ?, characteristics_score = ?,
               weights_snapshot_json = ?, explanation_json = ?, updated_at = datetime('now')
           WHERE id = ?`,
        ).run(
          totalScore,
          confidenceTier,
          imgResult.score,
          descScore,
          catScore,
          locScore,
          timeScore,
          charScore,
          JSON.stringify(weights),
          JSON.stringify(explanation),
          matchId,
        );
      } else {
        matchId = generateId();
        isNewOrUpgraded = true;
        db.prepare(
          `INSERT INTO potential_matches (
            id, lost_item_id, found_item_id, total_score, confidence_tier,
            image_score, description_score, category_score, location_score,
            time_score, characteristics_score, weights_snapshot_json, explanation_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          matchId,
          lost.id,
          found.id,
          totalScore,
          confidenceTier,
          imgResult.score,
          descScore,
          catScore,
          locScore,
          timeScore,
          charScore,
          JSON.stringify(weights),
          JSON.stringify(explanation),
        );
      }

      results.push({
        matchId,
        lostItemId: lost.id!,
        foundItemId: found.id!,
        totalScore,
        confidenceTier,
        isNewOrUpgraded,
        lostOwnerId: lost.user_id!,
        foundOwnerId: found.user_id!,
        lostItemName: lost.item_name!,
        foundItemName: found.item_name!,
      });
    }
  }

  return results.sort((a, b) => b.totalScore - a.totalScore);
}
