import fs from 'node:fs';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { generateId, generateReportCode } from '../utils/crypto.js';
import { AuthenticatedRequest, logActivity, requireAuth } from '../middleware/auth.js';
import { imageUpload, verifyImageMagicBytes } from '../middleware/upload.js';
import { orchestrateNewReportPipeline } from '../agents/orchestrator.js';

const router = Router();

const lostReportSchema = z.object({
  itemName: z.string().min(2).max(120),
  categoryId: z.string().min(1),
  publicDescription: z.string().min(8).max(2000),
  lastSeenLocation: z.string().min(2).max(200),
  lostAt: z.string().min(4),
  identifyingCharacteristics: z.string().max(1000).optional().default(''),
  privateOwnershipClues: z.string().max(1000).optional().default(''),
});

const foundReportSchema = z.object({
  itemName: z.string().min(2).max(120),
  categoryId: z.string().min(1),
  publicDescription: z.string().min(8).max(2000),
  foundLocation: z.string().min(2).max(200),
  foundAt: z.string().min(4),
  visibleCharacteristics: z.string().max(1000).optional().default(''),
  privateSensitiveDetails: z.string().max(1000).optional().default(''),
  possessionStatus: z
    .enum(['with_finder', 'turned_in_security', 'lost_and_found_desk'])
    .default('with_finder'),
});

function serializeReportImage(img: Record<string, string | number>) {
  return {
    id: img.id,
    url: `/api/reports/images/${img.id}`,
    originalFilename: img.original_filename,
    mimeType: img.mime_type,
    analysis: img.analysis_id
      ? {
          provider: img.provider,
          mode: img.mode,
          probableCategory: img.probable_category,
          detectedObject: img.detected_object,
          primaryColor: img.primary_color,
          secondaryColors: JSON.parse(String(img.secondary_colors || '[]')),
          shape: img.shape,
          patterns: img.patterns,
          visibleFeatures: JSON.parse(String(img.visible_features || '[]')),
          generatedDescription: img.generated_description,
          confidence: img.confidence,
        }
      : null,
  };
}

function getImagesForReport(itemType: 'lost' | 'found', itemId: string) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT ii.*, ia.id as analysis_id, ia.provider, ia.mode, ia.probable_category,
              ia.detected_object, ia.primary_color, ia.secondary_colors, ia.shape,
              ia.patterns, ia.visible_features, ia.generated_description, ia.confidence
       FROM item_images ii
       LEFT JOIN image_analysis ia ON ia.image_id = ii.id
       WHERE ii.item_type = ? AND ii.item_id = ?
       ORDER BY ii.created_at DESC`,
    )
    .all(itemType, itemId) as Array<Record<string, string | number>>;
  return rows.map(serializeReportImage);
}

router.get('/categories', (_req, res) => {
  const db = getDb();
  const categories = db
    .prepare('SELECT id, name, slug, description, icon, is_active FROM item_categories WHERE is_active = 1 ORDER BY sort_order ASC')
    .all();
  res.json({ categories });
});

router.post('/lost', requireAuth, imageUpload.single('image'), async (req: AuthenticatedRequest, res) => {
  try {
    const fileErr = (req as { fileValidationError?: string }).fileValidationError;
    if (fileErr) {
      res.status(400).json({ error: fileErr });
      return;
    }
    const parsed = lostReportSchema.safeParse(req.body);
    if (!parsed.success) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid lost item report' });
      return;
    }

    if (req.file && !verifyImageMagicBytes(req.file.path)) {
      fs.unlinkSync(req.file.path);
      res.status(400).json({ error: 'Invalid image file signature.' });
      return;
    }

    const db = getDb();
    const data = parsed.data;

    // Duplicate guard: same user submitting identical item name & location in last 10 minutes
    const duplicate = db
      .prepare(
        `SELECT id, report_code FROM lost_items
         WHERE user_id = ? AND lower(item_name) = lower(?) AND lower(last_seen_location) = lower(?)
         AND datetime(created_at) >= datetime('now', '-10 minutes')`,
      )
      .get(req.user!.id, data.itemName.trim(), data.lastSeenLocation.trim()) as
      | { id: string; report_code: string }
      | undefined;

    if (duplicate) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      res.status(409).json({
        error: `Duplicate submission detected (Report ${duplicate.report_code}). Please check My Reports.`,
      });
      return;
    }

    const category = db
      .prepare('SELECT id FROM item_categories WHERE id = ? OR slug = ?')
      .get(data.categoryId, data.categoryId) as { id: string } | undefined;
    if (!category) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      res.status(400).json({ error: 'Selected item category does not exist.' });
      return;
    }

    const id = generateId();
    const reportCode = generateReportCode('LST');

    db.prepare(
      `INSERT INTO lost_items (
        id, report_code, user_id, category_id, item_name, public_description,
        identifying_characteristics, private_ownership_clues, last_seen_location, lost_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'report_submitted')`,
    ).run(
      id,
      reportCode,
      req.user!.id,
      category.id,
      data.itemName.trim(),
      data.publicDescription.trim(),
      data.identifyingCharacteristics.trim(),
      data.privateOwnershipClues.trim(),
      data.lastSeenLocation.trim(),
      data.lostAt,
    );

    if (req.file) {
      db.prepare(
        `INSERT INTO item_images (
          id, item_type, item_id, uploader_id, file_path, original_filename, mime_type, size_bytes, is_private
        ) VALUES (?, 'lost', ?, ?, ?, ?, ?, ?, 0)`,
      ).run(
        generateId(),
        id,
        req.user!.id,
        req.file.path,
        req.file.originalname,
        req.file.mimetype,
        req.file.size,
      );
    }

    logActivity(req.user!.id, 'lost_report_created', 'lost_item', id, { reportCode }, req.ip);

    const aiResult = await orchestrateNewReportPipeline('lost', id, 'lost_submission');
    const updatedReport = db
      .prepare(
        `SELECT l.*, c.name as category_name, c.slug as category_slug
         FROM lost_items l JOIN item_categories c ON l.category_id = c.id
         WHERE l.id = ?`,
      )
      .get(id) as Record<string, string | null>;

    res.status(201).json({
      report: {
        ...updatedReport,
        aiStructuredData: updatedReport.ai_structured_data
          ? JSON.parse(updatedReport.ai_structured_data)
          : null,
        images: getImagesForReport('lost', id),
      },
      aiPipeline: {
        traceId: aiResult.traceId,
        imageAnalysis: aiResult.imageAnalysis,
        matchCount: aiResult.matchCount,
        actionableMatchCount: aiResult.actionableMatchCount,
        notificationsSent: aiResult.notificationsSent,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create lost report' });
  }
});

router.post('/found', requireAuth, imageUpload.single('image'), async (req: AuthenticatedRequest, res) => {
  try {
    const fileErr = (req as { fileValidationError?: string }).fileValidationError;
    if (fileErr) {
      res.status(400).json({ error: fileErr });
      return;
    }
    const parsed = foundReportSchema.safeParse(req.body);
    if (!parsed.success) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid found item report' });
      return;
    }

    if (req.file && !verifyImageMagicBytes(req.file.path)) {
      fs.unlinkSync(req.file.path);
      res.status(400).json({ error: 'Invalid image file signature.' });
      return;
    }

    const db = getDb();
    const data = parsed.data;

    const duplicate = db
      .prepare(
        `SELECT id, report_code FROM found_items
         WHERE user_id = ? AND lower(item_name) = lower(?) AND lower(found_location) = lower(?)
         AND datetime(created_at) >= datetime('now', '-10 minutes')`,
      )
      .get(req.user!.id, data.itemName.trim(), data.foundLocation.trim()) as
      | { id: string; report_code: string }
      | undefined;

    if (duplicate) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      res.status(409).json({
        error: `Duplicate submission detected (Report ${duplicate.report_code}). Please check My Reports.`,
      });
      return;
    }

    const category = db
      .prepare('SELECT id FROM item_categories WHERE id = ? OR slug = ?')
      .get(data.categoryId, data.categoryId) as { id: string } | undefined;
    if (!category) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      res.status(400).json({ error: 'Selected item category does not exist.' });
      return;
    }

    const id = generateId();
    const reportCode = generateReportCode('FND');

    db.prepare(
      `INSERT INTO found_items (
        id, report_code, user_id, category_id, item_name, public_description,
        visible_characteristics, private_sensitive_details, found_location, found_at,
        possession_status, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'report_submitted')`,
    ).run(
      id,
      reportCode,
      req.user!.id,
      category.id,
      data.itemName.trim(),
      data.publicDescription.trim(),
      data.visibleCharacteristics.trim(),
      data.privateSensitiveDetails.trim(),
      data.foundLocation.trim(),
      data.foundAt,
      data.possessionStatus,
    );

    if (req.file) {
      db.prepare(
        `INSERT INTO item_images (
          id, item_type, item_id, uploader_id, file_path, original_filename, mime_type, size_bytes, is_private
        ) VALUES (?, 'found', ?, ?, ?, ?, ?, ?, 0)`,
      ).run(
        generateId(),
        id,
        req.user!.id,
        req.file.path,
        req.file.originalname,
        req.file.mimetype,
        req.file.size,
      );
    }

    logActivity(req.user!.id, 'found_report_created', 'found_item', id, { reportCode }, req.ip);

    const aiResult = await orchestrateNewReportPipeline('found', id, 'found_submission');
    const updatedReport = db
      .prepare(
        `SELECT f.*, c.name as category_name, c.slug as category_slug
         FROM found_items f JOIN item_categories c ON f.category_id = c.id
         WHERE f.id = ?`,
      )
      .get(id) as Record<string, string | null>;

    res.status(201).json({
      report: {
        ...updatedReport,
        aiStructuredData: updatedReport.ai_structured_data
          ? JSON.parse(updatedReport.ai_structured_data)
          : null,
        images: getImagesForReport('found', id),
      },
      aiPipeline: {
        traceId: aiResult.traceId,
        imageAnalysis: aiResult.imageAnalysis,
        matchCount: aiResult.matchCount,
        actionableMatchCount: aiResult.actionableMatchCount,
        notificationsSent: aiResult.notificationsSent,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create found report' });
  }
});

router.get('/my', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;

  const lostRows = db
    .prepare(
      `SELECT l.*, c.name as category_name, c.slug as category_slug
       FROM lost_items l
       JOIN item_categories c ON l.category_id = c.id
       WHERE l.user_id = ?
       ORDER BY l.created_at DESC`,
    )
    .all(userId) as Array<Record<string, string | null>>;

  const foundRows = db
    .prepare(
      `SELECT f.*, c.name as category_name, c.slug as category_slug
       FROM found_items f
       JOIN item_categories c ON f.category_id = c.id
       WHERE f.user_id = ?
       ORDER BY f.created_at DESC`,
    )
    .all(userId) as Array<Record<string, string | null>>;

  const lost = lostRows.map((r) => ({
    ...r,
    reportType: 'lost' as const,
    aiStructuredData: r.ai_structured_data ? JSON.parse(r.ai_structured_data) : null,
    images: getImagesForReport('lost', r.id!),
  }));

  const found = foundRows.map((r) => ({
    ...r,
    reportType: 'found' as const,
    aiStructuredData: r.ai_structured_data ? JSON.parse(r.ai_structured_data) : null,
    images: getImagesForReport('found', r.id!),
  }));

  res.json({ lost, found });
});

router.get('/dashboard-summary', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;

  const totalLost = (
    db.prepare('SELECT COUNT(*) as cnt FROM lost_items WHERE user_id = ?').get(userId) as { cnt: number }
  ).cnt;
  const totalFound = (
    db.prepare('SELECT COUNT(*) as cnt FROM found_items WHERE user_id = ?').get(userId) as { cnt: number }
  ).cnt;
  const potentialMatches = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM potential_matches m
         JOIN lost_items l ON m.lost_item_id = l.id
         JOIN found_items f ON m.found_item_id = f.id
         WHERE (l.user_id = ? OR f.user_id = ?) AND m.confidence_tier IN ('high', 'medium')`,
      )
      .get(userId, userId) as { cnt: number }
  ).cnt;
  const pendingClaims = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM claims
         WHERE claimant_id = ? AND status IN ('pending_verification', 'admin_review', 'verification_passed', 'awaiting_collection')`,
      )
      .get(userId) as { cnt: number }
  ).cnt;
  const recoveredItems = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM lost_items
         WHERE user_id = ? AND status IN ('item_recovered', 'closed')`,
      )
      .get(userId) as { cnt: number }
  ).cnt;

  const recentRecovered = db
    .prepare(
      `SELECT l.report_code, l.item_name, c.name as category_name, rr.recovered_at
       FROM recovery_records rr
       JOIN lost_items l ON rr.lost_item_id = l.id
       JOIN item_categories c ON l.category_id = c.id
       WHERE rr.status IN ('item_recovered', 'closed')
       ORDER BY rr.recovered_at DESC
       LIMIT 5`,
    )
    .all();

  const recentActivity = db
    .prepare(
      `SELECT id, action, entity_type, entity_id, created_at
       FROM activity_logs
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 8`,
    )
    .all(userId);

  const notifications = db
    .prepare(
      `SELECT * FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 6`,
    )
    .all(userId);

  res.json({
    stats: {
      totalLost,
      totalFound,
      potentialMatches,
      pendingClaims,
      recoveredItems,
    },
    recentRecovered,
    recentActivity,
    notifications,
  });
});

// Secure image delivery: enforces privacy & authorization
router.get('/images/:imageId', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const imageId = String(req.params.imageId);
  const img = db.prepare('SELECT * FROM item_images WHERE id = ?').get(imageId) as
    | {
        id: string;
        item_type: 'lost' | 'found';
        item_id: string;
        uploader_id: string;
        file_path: string;
        mime_type: string;
        is_private: number;
      }
    | undefined;

  if (!img || !fs.existsSync(img.file_path)) {
    res.status(404).json({ error: 'Image not found' });
    return;
  }

  const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
  const isOwner = img.uploader_id === req.user!.id;

  if (img.is_private === 1 && !isPrivileged && !isOwner) {
    res.status(403).json({ error: 'Unauthorized to view private verification media' });
    return;
  }

  if (!isPrivileged && !isOwner) {
    // Allow viewing if the authenticated user has an actionable match involving this item
    const hasMatch = db
      .prepare(
        `SELECT m.id FROM potential_matches m
         JOIN lost_items l ON m.lost_item_id = l.id
         JOIN found_items f ON m.found_item_id = f.id
         WHERE ((m.lost_item_id = ? AND f.user_id = ?) OR (m.found_item_id = ? AND l.user_id = ?))
         AND m.confidence_tier IN ('high', 'medium')`,
      )
      .get(img.item_id, req.user!.id, img.item_id, req.user!.id);

    if (!hasMatch) {
      res.status(403).json({ error: 'You are not authorized to access this report image' });
      return;
    }
  }

  res.setHeader('Content-Type', img.mime_type);
  res.setHeader('Cache-Control', 'private, max-age=300');
  fs.createReadStream(img.file_path).pipe(res);
});

router.get('/:type/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const type = String(req.params.type);
  const id = String(req.params.id);
  if (type !== 'lost' && type !== 'found') {
    res.status(400).json({ error: 'Invalid report type' });
    return;
  }

  const db = getDb();
  const table = type === 'lost' ? 'lost_items' : 'found_items';
  const row = db
    .prepare(
      `SELECT r.*, c.name as category_name, c.slug as category_slug
       FROM ${table} r JOIN item_categories c ON r.category_id = c.id
       WHERE r.id = ?`,
    )
    .get(id) as Record<string, string | null> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Report not found' });
    return;
  }

  const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
  const isOwner = row.user_id === req.user!.id;

  if (!isPrivileged && !isOwner) {
    res.status(403).json({ error: 'Access denied to another user’s private report details' });
    return;
  }

  const agentTasks = db
    .prepare(
      `SELECT id, trace_id, agent_name, status, attempt_count, duration_ms, created_at, completed_at
       FROM agent_tasks
       WHERE target_item_id = ?
       ORDER BY created_at DESC LIMIT 20`,
    )
    .all(id);

  res.json({
    report: {
      ...row,
      aiStructuredData: row.ai_structured_data ? JSON.parse(row.ai_structured_data) : null,
      images: getImagesForReport(type, id),
    },
    agentTasks,
  });
});

export default router;
