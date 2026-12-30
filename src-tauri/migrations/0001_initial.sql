CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TEXT NOT NULL
);
INSERT OR IGNORE INTO schema_migrations (version, description, applied_at)
VALUES (1, 'create_initial_learning_tables', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

CREATE TABLE IF NOT EXISTS lesson_progress (
  lesson_id TEXT PRIMARY KEY NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_started',
  attempts_count INTEGER NOT NULL DEFAULT 0 CHECK (attempts_count >= 0),
  correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  completed_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exercise_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  exercise_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  is_correct INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
  answer_json TEXT NOT NULL,
  feedback_source TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_exercise_attempts_lesson_id ON exercise_attempts (lesson_id, created_at);
CREATE INDEX IF NOT EXISTS idx_exercise_attempts_exercise_id ON exercise_attempts (exercise_id, created_at);

CREATE TABLE IF NOT EXISTS srs_cards (
  card_id TEXT PRIMARY KEY NOT NULL,
  lesson_id TEXT NOT NULL,
  due_at TEXT NOT NULL,
  schedule_status TEXT NOT NULL DEFAULT 'active',
  reps INTEGER NOT NULL DEFAULT 0 CHECK (reps >= 0),
  lapses INTEGER NOT NULL DEFAULT 0 CHECK (lapses >= 0),
  state_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_srs_cards_due_at ON srs_cards (schedule_status, due_at);
CREATE INDEX IF NOT EXISTS idx_srs_cards_lesson_id ON srs_cards (lesson_id);

CREATE TABLE IF NOT EXISTS srs_revlogs (
  id TEXT PRIMARY KEY NOT NULL,
  card_id TEXT NOT NULL,
  rating TEXT NOT NULL,
  scheduled_days REAL NOT NULL,
  elapsed_days REAL NOT NULL,
  reviewed_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  state_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_srs_revlogs_card_id ON srs_revlogs (card_id, reviewed_at);

CREATE TABLE IF NOT EXISTS mistake_notebook (
  exercise_id TEXT PRIMARY KEY NOT NULL,
  lesson_id TEXT NOT NULL,
  error_count INTEGER NOT NULL DEFAULT 1 CHECK (error_count > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved')),
  last_error_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_mistake_notebook_status ON mistake_notebook (status, lesson_id);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY NOT NULL CHECK (key IN ('llm_enabled', 'llm_base_url', 'llm_model', 'srs_desired_retention')),
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
