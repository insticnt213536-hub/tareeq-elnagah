// Server schema for the guidance-models site: real shared leaderboard,
// student accounts, study rooms + chat, school/team standings, teacher
// assignments, live sessions, visitors and ratings.
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

const ts = (name: string) =>
  integer(name, { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date());

export const students = sqliteTable("students", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  school: text("school").notNull().default(""),
  governorate: text("governorate").notNull().default(""),
  phone: text("phone").notNull().default(""),
  username: text("username").notNull().default(""),
  email: text("email").notNull().default(""),
  googleSub: text("google_sub").notNull().default(""),
  avatarBlobKey: text("avatar_blob_key"),
  salt: text("salt").notNull(),
  passHash: text("pass_hash").notNull(),
  createdAt: ts("created_at"),
});

export const studentSessions = sqliteTable("student_sessions", {
  token: text("token").primaryKey(),
  studentId: integer("student_id").notNull(),
  createdAt: ts("created_at"),
});

export const results = sqliteTable("results", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id"),
  name: text("name").notNull(),
  school: text("school").notNull().default(""),
  governorate: text("governorate").notNull().default(""),
  teamId: integer("team_id"),
  subjectId: text("subject_id").notNull(),
  subjectName: text("subject_name").notNull(),
  model: integer("model").notNull(),
  rightCount: integer("right_count").notNull(),
  doneCount: integer("done_count").notNull(),
  totalCount: integer("total_count").notNull(),
  pct: integer("pct").notNull(),
  createdAt: ts("created_at"),
});

export const rooms = sqliteTable("rooms", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  subjectId: text("subject_id").notNull(),
  model: integer("model").notNull(),
  hostName: text("host_name").notNull(),
  status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
  createdAt: ts("created_at"),
});

export const roomMembers = sqliteTable("room_members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roomId: integer("room_id").notNull(),
  name: text("name").notNull(),
  studentId: integer("student_id"),
  rightCount: integer("right_count").notNull().default(0),
  doneCount: integer("done_count").notNull().default(0),
  totalCount: integer("total_count").notNull().default(0),
  finished: integer("finished").notNull().default(0),
  joinedAt: ts("joined_at"),
  lastSeen: ts("last_seen"),
});

export const roomMessages = sqliteTable("room_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roomId: integer("room_id").notNull(),
  name: text("name").notNull(),
  text: text("text").notNull(),
  createdAt: ts("created_at"),
});

export const teams = sqliteTable("teams", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  ownerName: text("owner_name").notNull(),
  logoEmoji: text("logo_emoji").notNull().default("🏆"),
  logoColor: text("logo_color").notNull().default("#12306b"),
  logoBlobKey: text("logo_blob_key"),
  createdAt: ts("created_at"),
});

export const teamMembers = sqliteTable("team_members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  teamId: integer("team_id").notNull(),
  name: text("name").notNull(),
  studentId: integer("student_id"),
  isCaptain: integer("is_captain").notNull().default(0),
  joinedAt: ts("joined_at"),
});

export const teamMessages = sqliteTable("team_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  teamId: integer("team_id").notNull(),
  name: text("name").notNull(),
  text: text("text").notNull(),
  createdAt: ts("created_at"),
});

export const assignments = sqliteTable("assignments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  teacherName: text("teacher_name").notNull(),
  title: text("title").notNull().default(""),
  subjectId: text("subject_id").notNull(),
  model: integer("model").notNull(),
  createdAt: ts("created_at"),
});

export const assignmentSubmissions = sqliteTable("assignment_submissions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  assignmentId: integer("assignment_id").notNull(),
  name: text("name").notNull(),
  rightCount: integer("right_count").notNull(),
  doneCount: integer("done_count").notNull(),
  totalCount: integer("total_count").notNull(),
  pct: integer("pct").notNull(),
  createdAt: ts("created_at"),
});

export const liveSessions = sqliteTable("live_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  subjectId: text("subject_id").notNull(),
  model: integer("model").notNull(),
  qIndex: integer("q_index").notNull().default(0),
  state: text("state", { enum: ["lobby", "question", "reveal", "ended"] })
    .notNull()
    .default("lobby"),
  teamACode: text("team_a_code").notNull().default(""),
  teamBCode: text("team_b_code").notNull().default(""),
  hostToken: text("host_token").notNull().default(""),
  createdAt: ts("created_at"),
});

export const liveParticipants = sqliteTable("live_participants", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: integer("session_id").notNull(),
  name: text("name").notNull(),
  teamCode: text("team_code").notNull().default(""),
  joinedAt: ts("joined_at"),
  lastSeen: ts("last_seen"),
});

export const liveAnswers = sqliteTable("live_answers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: integer("session_id").notNull(),
  participantId: integer("participant_id").notNull(),
  qIndex: integer("q_index").notNull(),
  choice: integer("choice").notNull(),
  correct: integer("correct").notNull().default(0),
  createdAt: ts("created_at"),
});

export const adminSessions = sqliteTable("admin_sessions", {
  token: text("token").primaryKey(),
  createdAt: ts("created_at"),
});

export const visits = sqliteTable("visits", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  visitorId: text("visitor_id").notNull().unique(),
  createdAt: ts("created_at"),
});

// Everything a student does, saved on the server: per-model progress
// (solved check mark, best score, attempts) keyed by account or visitor,
// plus a small JSON state (starred hard questions, settings, reminder).
export const modelProgress = sqliteTable("model_progress", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerKey: text("owner_key").notNull(),
  studentId: integer("student_id"),
  visitorId: text("visitor_id").notNull().default(""),
  subjectId: text("subject_id").notNull(),
  model: integer("model").notNull(),
  rightCount: integer("right_count").notNull().default(0),
  doneCount: integer("done_count").notNull().default(0),
  totalCount: integer("total_count").notNull().default(0),
  bestPct: integer("best_pct").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  complete: integer("complete").notNull().default(0),
  updatedAt: ts("updated_at"),
});

export const studentState = sqliteTable("student_state", {
  studentId: integer("student_id").primaryKey(),
  state: text("state").notNull().default("{}"),
  updatedAt: ts("updated_at"),
});

export const activityLog = sqliteTable("activity_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id"),
  visitorId: text("visitor_id").notNull().default(""),
  kind: text("kind").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: ts("created_at"),
});

export const friendships = sqliteTable("friendships", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  requesterId: integer("requester_id").notNull(),
  addresseeId: integer("addressee_id").notNull(),
  status: text("status", { enum: ["pending", "accepted"] }).notNull().default("pending"),
  createdAt: ts("created_at"),
});

export const directMessages = sqliteTable("direct_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  fromId: integer("from_id").notNull(),
  toId: integer("to_id").notNull(),
  text: text("text").notNull(),
  readAt: integer("read_at", { mode: "timestamp_ms" }),
  createdAt: ts("created_at"),
});

export const pointEvents = sqliteTable("point_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  kind: text("kind").notNull(),
  points: integer("points").notNull(),
  detail: text("detail").notNull().default(""),
  dayKey: text("day_key").notNull().default(""),
  createdAt: ts("created_at"),
});

export const ratings = sqliteTable("ratings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  visitorId: text("visitor_id").notNull().unique(),
  stars: integer("stars").notNull(),
  name: text("name").notNull().default(""),
  createdAt: ts("created_at"),
});

// A verified Google sign-in waiting for the student to complete the
// required username + phone + password before the account is created.
// Only the ticket hash is stored; tickets expire after 30 minutes.
export const googlePending = sqliteTable("google_pending", {
  ticketHash: text("ticket_hash").primaryKey(),
  googleSub: text("google_sub").notNull(),
  email: text("email").notNull().default(""),
  name: text("name").notNull().default(""),
  picture: text("picture").notNull().default(""),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: ts("created_at"),
});
