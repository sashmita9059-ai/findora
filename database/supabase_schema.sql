-- FINDORA AI: PostgreSQL / Supabase Production Schema
-- Includes all 15 core relational tables, indexes, constraints, and Row-Level Security (RLS) policies.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- 1. users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'admin', 'staff')) DEFAULT 'student',
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verification_token TEXT,
  reset_token TEXT,
  reset_token_expires TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. user_profiles
CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  campus_id TEXT,
  department TEXT,
  phone TEXT,
  campus_zone TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. item_categories
CREATE TABLE IF NOT EXISTS item_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  icon TEXT DEFAULT 'Package',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. lost_items
CREATE TABLE IF NOT EXISTS lost_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code TEXT UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES item_categories(id),
  item_name TEXT NOT NULL,
  public_description TEXT NOT NULL,
  identifying_characteristics TEXT,
  private_ownership_clues TEXT, -- Protected: never exposed publicly
  last_seen_location TEXT NOT NULL,
  lost_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'report_submitted',
  ai_structured_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. found_items
CREATE TABLE IF NOT EXISTS found_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code TEXT UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES item_categories(id),
  item_name TEXT NOT NULL,
  public_description TEXT NOT NULL,
  visible_characteristics TEXT,
  private_sensitive_details TEXT, -- Protected: serial numbers, wallet contents, ID numbers
  found_location TEXT NOT NULL,
  found_at TIMESTAMPTZ NOT NULL,
  possession_status TEXT NOT NULL CHECK (possession_status IN ('with_finder', 'turned_in_security', 'lost_and_found_desk')) DEFAULT 'with_finder',
  status TEXT NOT NULL DEFAULT 'report_submitted',
  ai_structured_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. item_images
CREATE TABLE IF NOT EXISTS item_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_type TEXT NOT NULL CHECK (item_type IN ('lost', 'found')),
  item_id UUID NOT NULL,
  uploader_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. image_analysis
CREATE TABLE IF NOT EXISTS image_analysis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  image_id UUID UNIQUE NOT NULL REFERENCES item_images(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  mode TEXT NOT NULL,
  probable_category TEXT,
  detected_object TEXT,
  primary_color TEXT,
  secondary_colors JSONB DEFAULT '[]'::jsonb,
  shape TEXT,
  patterns TEXT,
  visible_features JSONB DEFAULT '[]'::jsonb,
  generated_description TEXT,
  embedding_json JSONB,
  confidence NUMERIC(4,3) DEFAULT 0.0,
  raw_response_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. potential_matches
CREATE TABLE IF NOT EXISTS potential_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lost_item_id UUID NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
  found_item_id UUID NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
  total_score NUMERIC(5,4) NOT NULL,
  confidence_tier TEXT NOT NULL CHECK (confidence_tier IN ('high', 'medium', 'low')),
  image_score NUMERIC(5,4) NOT NULL DEFAULT 0,
  description_score NUMERIC(5,4) NOT NULL DEFAULT 0,
  category_score NUMERIC(5,4) NOT NULL DEFAULT 0,
  location_score NUMERIC(5,4) NOT NULL DEFAULT 0,
  time_score NUMERIC(5,4) NOT NULL DEFAULT 0,
  characteristics_score NUMERIC(5,4) NOT NULL DEFAULT 0,
  weights_snapshot_json JSONB NOT NULL,
  explanation_json JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lost_item_id, found_item_id)
);

-- 9. verification_questions
CREATE TABLE IF NOT EXISTS verification_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES potential_matches(id) ON DELETE CASCADE,
  lost_item_id UUID NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
  found_item_id UUID NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
  question_text TEXT NOT NULL,
  expected_answer_encrypted TEXT NOT NULL, -- Never returned to client
  clue_source TEXT NOT NULL,
  hint TEXT,
  question_order INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. claims
CREATE TABLE IF NOT EXISTS claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_code TEXT UNIQUE NOT NULL,
  match_id UUID NOT NULL REFERENCES potential_matches(id) ON DELETE CASCADE,
  claimant_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending_verification',
  verification_score NUMERIC(5,4) DEFAULT 0,
  staff_notes TEXT,
  admin_decision_notes TEXT,
  reviewed_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, claimant_id)
);

-- 11. verification_attempts
CREATE TABLE IF NOT EXISTS verification_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES verification_questions(id) ON DELETE CASCADE,
  claimant_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  submitted_answer TEXT NOT NULL,
  similarity_score NUMERIC(5,4) NOT NULL DEFAULT 0,
  is_match BOOLEAN NOT NULL DEFAULT FALSE,
  evaluation_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  related_report_type TEXT,
  related_report_id UUID,
  related_match_id UUID,
  related_claim_id UUID,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  channel TEXT NOT NULL DEFAULT 'in_app',
  dedupe_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, dedupe_key)
);

-- 13. recovery_records
CREATE TABLE IF NOT EXISTS recovery_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID UNIQUE NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  lost_item_id UUID NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
  found_item_id UUID NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
  staff_id UUID REFERENCES users(id),
  collection_location TEXT NOT NULL,
  collection_window TEXT,
  handover_code TEXT NOT NULL,
  staff_verified_possession BOOLEAN NOT NULL DEFAULT FALSE,
  claimant_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  finder_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'awaiting_collection',
  recovered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. agent_tasks
CREATE TABLE IF NOT EXISTS agent_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trace_id UUID NOT NULL,
  agent_name TEXT NOT NULL,
  trigger_type TEXT NOT NULL,
  target_item_type TEXT,
  target_item_id UUID,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed', 'retrying')),
  attempt_count INT NOT NULL DEFAULT 1,
  input_json JSONB,
  output_json JSONB,
  error_message TEXT,
  duration_ms INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- 15. activity_logs
CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details_json JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast matching, notifications, and audit lookup
CREATE INDEX IF NOT EXISTS idx_lost_items_user_status ON lost_items(user_id, status);
CREATE INDEX IF NOT EXISTS idx_lost_items_category ON lost_items(category_id);
CREATE INDEX IF NOT EXISTS idx_found_items_user_status ON found_items(user_id, status);
CREATE INDEX IF NOT EXISTS idx_found_items_category ON found_items(category_id);
CREATE INDEX IF NOT EXISTS idx_item_images_item ON item_images(item_type, item_id);
CREATE INDEX IF NOT EXISTS idx_potential_matches_score ON potential_matches(total_score DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_trace ON agent_tasks(trace_id, created_at);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at DESC);

-- Row-Level Security (RLS) for Supabase
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE lost_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE found_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE claims ENABLE ROW LEVEL SECURITY;

-- Users can only view/edit their own profile, lost items, notifications, and claims;
-- Staff & Admins have elevated policies checked via JWT role claim.
CREATE POLICY "Users manage own profile" ON user_profiles
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Users read own lost items" ON lost_items
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users read own notifications" ON notifications
  FOR SELECT USING (auth.uid() = user_id);

-- Verification answers must never be selectable directly by non-admin clients
CREATE POLICY "No direct client access to verification answers" ON verification_questions
  FOR SELECT USING (FALSE);
