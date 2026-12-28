CREATE TABLE model_progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_key TEXT NOT NULL,
  student_id INTEGER,
  visitor_id TEXT NOT NULL DEFAULT '',
  subject_id TEXT NOT NULL,
  model INTEGER NOT NULL,
  right_count INTEGER NOT NULL DEFAULT 0,
  done_count INTEGER NOT NULL DEFAULT 0,
  total_count INTEGER NOT NULL DEFAULT 0,
  best_pct INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  complete INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX model_progress_owner_model
  ON model_progress (owner_key, subject_id, model);
--> statement-breakpoint
CREATE TABLE student_state (
  student_id INTEGER PRIMARY KEY,
  state TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
ALTER TABLE students ADD COLUMN phone TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER,
  visitor_id TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
ALTER TABLE students ADD COLUMN avatar_blob_key TEXT;
--> statement-breakpoint
CREATE TABLE friendships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_id INTEGER NOT NULL,
  addressee_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX friendships_pair ON friendships (requester_id, addressee_id);
--> statement-breakpoint
CREATE TABLE direct_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id INTEGER NOT NULL,
  to_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  read_at INTEGER,
  created_at INTEGER NOT NULL
);
