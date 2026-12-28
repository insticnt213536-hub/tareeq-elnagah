DROP TABLE IF EXISTS entries;
--> statement-breakpoint
DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
CREATE TABLE students (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, school TEXT NOT NULL DEFAULT '', salt TEXT NOT NULL, pass_hash TEXT NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE student_sessions (token TEXT PRIMARY KEY, student_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE results (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, name TEXT NOT NULL, school TEXT NOT NULL DEFAULT '', team_id INTEGER, subject_id TEXT NOT NULL, subject_name TEXT NOT NULL, model INTEGER NOT NULL, right_count INTEGER NOT NULL, done_count INTEGER NOT NULL, total_count INTEGER NOT NULL, pct INTEGER NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE rooms (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, subject_id TEXT NOT NULL, model INTEGER NOT NULL, host_name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE room_members (id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER NOT NULL, name TEXT NOT NULL, student_id INTEGER, right_count INTEGER NOT NULL DEFAULT 0, done_count INTEGER NOT NULL DEFAULT 0, total_count INTEGER NOT NULL DEFAULT 0, finished INTEGER NOT NULL DEFAULT 0, joined_at INTEGER NOT NULL, last_seen INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE room_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE teams (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, owner_name TEXT NOT NULL, logo_emoji TEXT NOT NULL DEFAULT '🏆', logo_color TEXT NOT NULL DEFAULT '#12306b', logo_blob_key TEXT, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE team_members (id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER NOT NULL, name TEXT NOT NULL, student_id INTEGER, is_captain INTEGER NOT NULL DEFAULT 0, joined_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE assignments (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, teacher_name TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', subject_id TEXT NOT NULL, model INTEGER NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE assignment_submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, assignment_id INTEGER NOT NULL, name TEXT NOT NULL, right_count INTEGER NOT NULL, done_count INTEGER NOT NULL, total_count INTEGER NOT NULL, pct INTEGER NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE live_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, subject_id TEXT NOT NULL, model INTEGER NOT NULL, q_index INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'lobby', team_a_code TEXT NOT NULL DEFAULT '', team_b_code TEXT NOT NULL DEFAULT '', host_token TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE live_participants (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, name TEXT NOT NULL, team_code TEXT NOT NULL DEFAULT '', joined_at INTEGER NOT NULL, last_seen INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE live_answers (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, participant_id INTEGER NOT NULL, q_index INTEGER NOT NULL, choice INTEGER NOT NULL, correct INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE admin_sessions (token TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE visits (id INTEGER PRIMARY KEY AUTOINCREMENT, visitor_id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE ratings (id INTEGER PRIMARY KEY AUTOINCREMENT, visitor_id TEXT NOT NULL UNIQUE, stars INTEGER NOT NULL, name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE team_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL);
