ALTER TABLE students ADD COLUMN username TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE students ADD COLUMN email TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE students ADD COLUMN google_sub TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE UNIQUE INDEX students_username_unique ON students (username) WHERE username <> '';
--> statement-breakpoint
CREATE UNIQUE INDEX students_google_sub_unique ON students (google_sub) WHERE google_sub <> '';
--> statement-breakpoint
CREATE TABLE google_pending (
  ticket_hash TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  picture TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
