import fs from 'node:fs';
import { getDb } from '../db/database.js';
import { analyzeItemImage } from '../services/visionService.js';
import { generateId } from '../utils/crypto.js';
import { ImageAnalysisOutput } from '../types/domain.js';

export async function runImageIntelligenceAgent(
  itemType: 'lost' | 'found',
  itemId: string,
): Promise<ImageAnalysisOutput | null> {
  const db = getDb();
  const table = itemType === 'lost' ? 'lost_items' : 'found_items';

  const report = db
    .prepare(`SELECT item_name, public_description FROM ${table} WHERE id = ?`)
    .get(itemId) as { item_name: string; public_description: string } | undefined;

  const images = db
    .prepare('SELECT * FROM item_images WHERE item_type = ? AND item_id = ? ORDER BY created_at DESC')
    .all(itemType, itemId) as Array<{
    id: string;
    file_path: string;
    mime_type: string;
  }>;

  if (images.length === 0) {
    return null;
  }

  let latestAnalysis: ImageAnalysisOutput | null = null;

  for (const img of images) {
    const existing = db
      .prepare('SELECT * FROM image_analysis WHERE image_id = ?')
      .get(img.id) as Record<string, string | number> | undefined;

    if (existing) {
      latestAnalysis = {
        provider: String(existing.provider),
        mode: existing.mode as ImageAnalysisOutput['mode'],
        probableCategory: String(existing.probable_category || 'Other'),
        detectedObject: String(existing.detected_object || 'Item'),
        primaryColor: String(existing.primary_color || 'Neutral'),
        secondaryColors: JSON.parse(String(existing.secondary_colors || '[]')),
        shape: String(existing.shape || 'Compact'),
        patterns: String(existing.patterns || 'Solid'),
        visibleFeatures: JSON.parse(String(existing.visible_features || '[]')),
        generatedDescription: String(existing.generated_description || ''),
        embedding: JSON.parse(String(existing.embedding_json || '[]')),
        confidence: Number(existing.confidence || 0.7),
      };
      continue;
    }

    if (!fs.existsSync(img.file_path)) {
      continue;
    }

    const contextHint = report ? `${report.item_name} ${report.public_description}` : '';
    const analysis = await analyzeItemImage(img.file_path, img.mime_type, contextHint);

    db.prepare(
      `INSERT INTO image_analysis (
        id, image_id, provider, mode, probable_category, detected_object,
        primary_color, secondary_colors, shape, patterns, visible_features,
        generated_description, embedding_json, confidence, raw_response_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      generateId(),
      img.id,
      analysis.provider,
      analysis.mode,
      analysis.probableCategory,
      analysis.detectedObject,
      analysis.primaryColor,
      JSON.stringify(analysis.secondaryColors),
      analysis.shape,
      analysis.patterns,
      JSON.stringify(analysis.visibleFeatures),
      analysis.generatedDescription,
      JSON.stringify(analysis.embedding),
      analysis.confidence,
      JSON.stringify(analysis.rawResponse || {}),
    );

    latestAnalysis = analysis;
  }

  return latestAnalysis;
}
