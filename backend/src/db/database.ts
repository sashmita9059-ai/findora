import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(customPath?: string): DatabaseSync {
  if (dbInstance) return dbInstance;

  const targetPath = customPath || config.databasePath;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initializeSchema(db);
  dbInstance = db;
  return db;
}

export function setDbForTesting(db: DatabaseSync): void {
  dbInstance = db;
  db.exec('PRAGMA foreign_keys = ON;');
  initializeSchema(db);
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    -- 1. users
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student', 'admin', 'staff')) DEFAULT 'student',
      email_verified INTEGER NOT NULL DEFAULT 0,
      verification_token TEXT,
      reset_token TEXT,
      reset_token_expires TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 2. user_profiles
    CREATE TABLE IF NOT EXISTS user_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      campus_id TEXT,
      department TEXT,
      phone TEXT,
      campus_zone TEXT,
      avatar_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 3. item_categories
    CREATE TABLE IF NOT EXISTS item_categories (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT,
      icon TEXT DEFAULT 'Package',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 4. lost_items
    CREATE TABLE IF NOT EXISTS lost_items (
      id TEXT PRIMARY KEY,
      report_code TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES item_categories(id),
      item_name TEXT NOT NULL,
      public_description TEXT NOT NULL,
      identifying_characteristics TEXT,
      private_ownership_clues TEXT,
      last_seen_location TEXT NOT NULL,
      lost_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'report_submitted',
      ai_structured_data TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 5. found_items
    CREATE TABLE IF NOT EXISTS found_items (
      id TEXT PRIMARY KEY,
      report_code TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES item_categories(id),
      item_name TEXT NOT NULL,
      public_description TEXT NOT NULL,
      visible_characteristics TEXT,
      private_sensitive_details TEXT,
      found_location TEXT NOT NULL,
      found_at TEXT NOT NULL,
      possession_status TEXT NOT NULL CHECK (possession_status IN ('with_finder', 'turned_in_security', 'lost_and_found_desk')) DEFAULT 'with_finder',
      status TEXT NOT NULL DEFAULT 'report_submitted',
      ai_structured_data TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 6. item_images
    CREATE TABLE IF NOT EXISTS item_images (
      id TEXT PRIMARY KEY,
      item_type TEXT NOT NULL CHECK (item_type IN ('lost', 'found')),
      item_id TEXT NOT NULL,
      uploader_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      file_path TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
      is_private INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 7. image_analysis
    CREATE TABLE IF NOT EXISTS image_analysis (
      id TEXT PRIMARY KEY,
      image_id TEXT UNIQUE NOT NULL REFERENCES item_images(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      mode TEXT NOT NULL,
      probable_category TEXT,
      detected_object TEXT,
      primary_color TEXT,
      secondary_colors TEXT DEFAULT '[]',
      shape TEXT,
      patterns TEXT,
      visible_features TEXT DEFAULT '[]',
      generated_description TEXT,
      embedding_json TEXT,
      confidence REAL DEFAULT 0.0,
      raw_response_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 8. potential_matches
    CREATE TABLE IF NOT EXISTS potential_matches (
      id TEXT PRIMARY KEY,
      lost_item_id TEXT NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
      found_item_id TEXT NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
      total_score REAL NOT NULL,
      confidence_tier TEXT NOT NULL CHECK (confidence_tier IN ('high', 'medium', 'low')),
      image_score REAL NOT NULL DEFAULT 0,
      description_score REAL NOT NULL DEFAULT 0,
      category_score REAL NOT NULL DEFAULT 0,
      location_score REAL NOT NULL DEFAULT 0,
      time_score REAL NOT NULL DEFAULT 0,
      characteristics_score REAL NOT NULL DEFAULT 0,
      weights_snapshot_json TEXT NOT NULL,
      explanation_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (lost_item_id, found_item_id)
    );

    -- 9. verification_questions
    CREATE TABLE IF NOT EXISTS verification_questions (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES potential_matches(id) ON DELETE CASCADE,
      lost_item_id TEXT NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
      found_item_id TEXT NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
      question_text TEXT NOT NULL,
      expected_answer_encrypted TEXT NOT NULL,
      clue_source TEXT NOT NULL,
      hint TEXT,
      question_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 10. claims
    CREATE TABLE IF NOT EXISTS claims (
      id TEXT PRIMARY KEY,
      claim_code TEXT UNIQUE NOT NULL,
      match_id TEXT NOT NULL REFERENCES potential_matches(id) ON DELETE CASCADE,
      claimant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending_verification',
      verification_score REAL DEFAULT 0,
      staff_notes TEXT,
      admin_decision_notes TEXT,
      reviewed_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (match_id, claimant_id)
    );

    -- 11. verification_attempts
    CREATE TABLE IF NOT EXISTS verification_attempts (
      id TEXT PRIMARY KEY,
      claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL REFERENCES verification_questions(id) ON DELETE CASCADE,
      claimant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      submitted_answer TEXT NOT NULL,
      similarity_score REAL NOT NULL DEFAULT 0,
      is_match INTEGER NOT NULL DEFAULT 0,
      evaluation_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 12. notifications
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      related_report_type TEXT,
      related_report_id TEXT,
      related_match_id TEXT,
      related_claim_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      channel TEXT NOT NULL DEFAULT 'in_app',
      dedupe_key TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, dedupe_key)
    );

    -- 13. recovery_records
    CREATE TABLE IF NOT EXISTS recovery_records (
      id TEXT PRIMARY KEY,
      claim_id TEXT UNIQUE NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
      lost_item_id TEXT NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
      found_item_id TEXT NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
      staff_id TEXT REFERENCES users(id),
      collection_location TEXT NOT NULL,
      collection_window TEXT,
      handover_code TEXT NOT NULL,
      staff_verified_possession INTEGER NOT NULL DEFAULT 0,
      claimant_confirmed INTEGER NOT NULL DEFAULT 0,
      finder_confirmed INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'awaiting_collection',
      recovered_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 14. agent_tasks
    CREATE TABLE IF NOT EXISTS agent_tasks (
      id TEXT PRIMARY KEY,
      trace_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      trigger_type TEXT NOT NULL,
      target_item_type TEXT,
      target_item_id TEXT,
      status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed', 'retrying')),
      attempt_count INTEGER NOT NULL DEFAULT 1,
      input_json TEXT,
      output_json TEXT,
      error_message TEXT,
      duration_ms INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    -- 15. activity_logs
    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details_json TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Configurable system settings (e.g. matching weights)
    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Indexes
    CREATE INDEX IF NOT EXISTS idx_lost_items_user_status ON lost_items(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_lost_items_category ON lost_items(category_id);
    CREATE INDEX IF NOT EXISTS idx_found_items_user_status ON found_items(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_found_items_category ON found_items(category_id);
    CREATE INDEX IF NOT EXISTS idx_item_images_item ON item_images(item_type, item_id);
    CREATE INDEX IF NOT EXISTS idx_potential_matches_score ON potential_matches(total_score DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_agent_tasks_trace ON agent_tasks(trace_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at DESC);
  `);

  // Ensure default matching weights exist
  const existingWeights = db
    .prepare('SELECT key FROM system_settings WHERE key = ?')
    .get('matching_weights');
  if (!existingWeights) {
    db.prepare('INSERT INTO system_settings (key, value_json) VALUES (?, ?)').run(
      'matching_weights',
      JSON.stringify({
        image: 0.35,
        description: 0.25,
        category: 0.15,
        location: 0.10,
        time: 0.10,
        characteristics: 0.05,
      }),
    );
  }
}
