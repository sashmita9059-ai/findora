import { getDb } from '../db/database.js';
import { normalizeCampusZone, tokenize } from '../services/similarity.js';
import { ReportStructuredData } from '../types/domain.js';

const KNOWN_COLORS = [
  'black', 'white', 'silver', 'grey', 'gray', 'blue', 'navy', 'red', 'green',
  'yellow', 'gold', 'orange', 'brown', 'tan', 'purple', 'lavender', 'pink', 'charcoal',
];

const KNOWN_MATERIALS = [
  'leather', 'plastic', 'metal', 'aluminum', 'fabric', 'canvas', 'nylon',
  'silicone', 'glass', 'wood', 'cotton', 'denim', 'steel',
];

const KNOWN_BRANDS = [
  'apple', 'airpods', 'iphone', 'macbook', 'ipad', 'samsung', 'galaxy', 'sony',
  'bose', 'jbl', 'dell', 'hp', 'lenovo', 'thinkpad', 'asus', 'nike', 'adidas',
  'jansport', 'herschel', 'casio', 'rolex', 'fossil', 'rayban', 'logitech', 'anker',
];

export function runReportAnalysisAgent(
  itemType: 'lost' | 'found',
  itemId: string,
): ReportStructuredData {
  const db = getDb();
  const table = itemType === 'lost' ? 'lost_items' : 'found_items';

  const row = db
    .prepare(
      `SELECT r.*, c.slug as category_slug, c.name as category_name
       FROM ${table} r
       JOIN item_categories c ON r.category_id = c.id
       WHERE r.id = ?`,
    )
    .get(itemId) as Record<string, string | null> | undefined;

  if (!row) {
    throw new Error(`${itemType} report ${itemId} not found`);
  }

  const characteristics =
    itemType === 'lost' ? row.identifying_characteristics || '' : row.visible_characteristics || '';
  const location = itemType === 'lost' ? row.last_seen_location || '' : row.found_location || '';
  const combined = `${row.item_name || ''} ${row.public_description || ''} ${characteristics}`.toLowerCase();

  const keywords = [...new Set(tokenize(combined))].slice(0, 20);
  const colors = KNOWN_COLORS.filter((c) => combined.includes(c));
  const materials = KNOWN_MATERIALS.filter((m) => combined.includes(m));
  const brandsOrModels = KNOWN_BRANDS.filter((b) => combined.includes(b));
  const campusZone = normalizeCampusZone(location);

  const missingInformation: string[] = [];
  if (!characteristics.trim()) {
    missingInformation.push('Distinctive visual characteristics not specified');
  }
  if (colors.length === 0) {
    missingInformation.push('Primary color not mentioned in description');
  }
  const hasImage = db
    .prepare('SELECT id FROM item_images WHERE item_type = ? AND item_id = ? LIMIT 1')
    .get(itemType, itemId);
  if (!hasImage) {
    missingInformation.push('No photograph uploaded yet');
  }

  const structured: ReportStructuredData = {
    normalizedName: (row.item_name || '').trim(),
    inferredCategorySlug: row.category_slug || 'other',
    keywords,
    colors,
    brandsOrModels,
    materials,
    campusZone,
    missingInformation,
    summary: `${row.category_name}: ${row.item_name} (${campusZone.replace('_', ' ')} zone)`,
  };

  db.prepare(
    `UPDATE ${table} SET ai_structured_data = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(JSON.stringify(structured), itemId);

  return structured;
}
