// Server actions: shared leaderboard/honor/monthly certificates, student
// accounts, study rooms + chat, teams (league, chat, logo, admin, matches),
// school standings, teacher assignments, live broadcast, admin dashboard,
// visitor counter, ratings, and an AI study assistant.
import { defineAction, z, type ActionsModule, type Ctx } from "./sdk";
import { and, asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";
import { MCQ_KEY, MODEL_TOTALS, SUBJECT_NAMES } from "./answerkey";

// Railway deployment: the owner sets ADMIN_USERNAME and ADMIN_PASSWORD as
// Railway variables. They are never committed to the repository. If either
// variable is missing, admin login stays disabled instead of falling back
// to a credential baked into the public code.
const ADMIN_USERNAME = process.env.ADMIN_USERNAME?.trim() ?? "";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "";

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(buf)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function token(): string {
  return crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
}

function code6(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  const rnd = new Uint8Array(6);
  crypto.getRandomValues(rnd);
  for (const n of rnd) out += chars[n % chars.length];
  return out;
}

async function studentFromToken(ctx: Ctx, tok: string | undefined) {
  if (!tok) return null;
  const db = ctx.db<typeof schema>();
  const [sess] = await db
    .select()
    .from(schema.studentSessions)
    .where(eq(schema.studentSessions.token, tok))
    .limit(1);
  if (!sess) return null;
  const [student] = await db
    .select()
    .from(schema.students)
    .where(eq(schema.students.id, sess.studentId))
    .limit(1);
  return student ?? null;
}

async function isAdmin(ctx: Ctx, tok: string | undefined): Promise<boolean> {
  if (!tok) return false;
  const db = ctx.db<typeof schema>();
  const [sess] = await db
    .select()
    .from(schema.adminSessions)
    .where(eq(schema.adminSessions.token, tok))
    .limit(1);
  return !!sess;
}

// Egyptian mobile numbers, normalized to 01xxxxxxxxx. Phone is a login
// identifier only: there is no SMS/OTP service in this environment, so no
// verification message is sent (stated plainly in the UI).
function normalizePhone(raw: string | undefined): string {
  let d = String(raw ?? "").replace(/[^0-9]/g, "");
  if (d.startsWith("0020")) d = d.slice(4);
  else if (d.startsWith("20") && d.length === 12) d = d.slice(2);
  if (d.length === 10 && d.startsWith("1")) d = "0" + d;
  return /^01[0125]\d{8}$/.test(d) ? d : "";
}

// Real "Sign in with Google" (Google Identity Services) needs an OAuth
// Web client created by the site owner in Google Cloud Console: the
// published site origin must be listed under "Authorized JavaScript
// origins", and the resulting Client ID (public, not a secret) goes here.
// Until then the UI shows no Google button at all (never a fake one) and
// says plainly that Google sign-in is not connected yet.
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";

function normalizeUsername(raw: string | undefined): string {
  const u = String(raw ?? "").trim().toLowerCase().replace(/^@+/, "");
  return /^[a-z0-9._-]{3,24}$/.test(u) ? u : "";
}

// Validate an uploaded profile photo by its real bytes (JPEG/PNG/GIF/WEBP),
// not just the claimed MIME type. Returns the bytes + true MIME, or null.
function decodeProfileImage(base64: string): { bytes: Uint8Array; mime: string } | null {
  if (!base64 || base64.length > 3600000) return null;
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  } catch { return null; }
  if (bytes.length < 100 || bytes.length > 2500000) return null;
  const b = (i: number) => bytes[i] ?? 0;
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return { bytes, mime: "image/jpeg" };
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return { bytes, mime: "image/png" };
  if (b(0) === 0x47 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x38) return { bytes, mime: "image/gif" };
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 &&
      b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) {
    return { bytes, mime: "image/webp" };
  }
  return null;
}

async function logActivity(
  ctx: Ctx, studentId: number | null, visitorId: string,
  kind: string, detail: string,
) {
  try {
    const db = ctx.db<typeof schema>();
    await db.insert(schema.activityLog).values({
      studentId, visitorId: visitorId ?? "", kind, detail: detail.slice(0, 300),
    });
  } catch { /* activity log must never break the main action */ }
}

// Student level, points & rank: each solved model earns its best
// percentage + 25 bonus; every 500 points is a level; more points =
// higher rank among registered students.
const LEVEL_TITLES = ["لسه بيبدأ", "مجتهد", "شاطر", "متفوق", "بطل", "نجم الأوائل", "أسطورة طريق النجاح"];
function tierOf(points: number) {
  // Bronze / silver / gold tiers by total points.
  if (points >= 2500) return { tier: "ذهبي", tierIcon: "🥇" };
  if (points >= 1000) return { tier: "فضي", tierIcon: "🥈" };
  return { tier: "برونزي", tierIcon: "🥉" };
}
function levelOf(points: number) {
  const level = Math.floor(points / 500) + 1;
  const title = LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)] ?? "لسه بيبدأ";
  const t = tierOf(points);
  return {
    points, level, levelTitle: title,
    tier: t.tier, tierIcon: t.tierIcon,
    levelProgressPct: Math.round(((points % 500) / 500) * 100),
    pointsToNext: 500 - (points % 500),
  };
}
function cairoDayKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(now);
}
async function studentPoints(ctx: Ctx, studentId: number): Promise<number> {
  // Every solved model earns points: its best percentage + 25 completion
  // bonus. Re-solving and improving your best score raises your points
  // (and therefore your rank); repeating the same score does not farm.
  const db = ctx.db<typeof schema>();
  const solved = await db.select().from(schema.modelProgress)
    .where(eq(schema.modelProgress.ownerKey, `s:${studentId}`)).limit(500);
  const base = solved.filter((r) => r.complete === 1)
    .reduce((a, r) => a + r.bestPct + 25, 0);
  const events = await db.select().from(schema.pointEvents)
    .where(eq(schema.pointEvents.studentId, studentId)).limit(2000);
  return Math.max(0, base + events.reduce((a, e) => a + e.points, 0));
}
async function studentRank(ctx: Ctx, studentId: number, myPoints: number) {
  const db = ctx.db<typeof schema>();
  const all = await db.select().from(schema.students).limit(100000);
  const progress = await db.select().from(schema.modelProgress).limit(100000);
  const byStudent = new Map<number, number>();
  for (const r of progress) {
    if (r.complete !== 1 || r.studentId == null) continue;
    byStudent.set(r.studentId, (byStudent.get(r.studentId) ?? 0) + r.bestPct + 25);
  }
  const events = await db.select().from(schema.pointEvents).limit(100000);
  for (const e of events) {
    byStudent.set(e.studentId, Math.max(0, (byStudent.get(e.studentId) ?? 0) + e.points));
  }
  let rank = 1;
  for (const st of all) {
    if (st.id === studentId) continue;
    if ((byStudent.get(st.id) ?? 0) > myPoints) rank++;
  }
  return { rank, studentsTotal: all.length };
}
async function publicStudent(ctx: Ctx, st: { id: number; name: string; username: string; school: string; avatarBlobKey: string | null }) {
  const pts = await studentPoints(ctx, st.id);
  const lv = levelOf(pts);
  return {
    id: st.id, name: st.name, username: st.username, school: st.school,
    avatarUrl: st.avatarBlobKey ? await ctx.blobs.getUrl(st.avatarBlobKey, { public: true }) : null,
    points: lv.points, level: lv.level, levelTitle: lv.levelTitle,
    tier: lv.tier, tierIcon: lv.tierIcon,
  };
}
const publicStudentRow = z.object({
  id: z.number(), name: z.string(), username: z.string(), school: z.string(),
  avatarUrl: z.string().nullable(),
  points: z.number(), level: z.number(), levelTitle: z.string(),
  tier: z.string(), tierIcon: z.string(),
});
async function areFriends(ctx: Ctx, a: number, b: number): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.friendships)
    .where(eq(schema.friendships.status, "accepted")).limit(2000);
  return rows.some((f) =>
    (f.requesterId === a && f.addresseeId === b) ||
    (f.requesterId === b && f.addresseeId === a));
}

const resultRow = z.object({
  id: z.number(),
  name: z.string(),
  school: z.string(),
  subj: z.string(),
  subjectId: z.string(),
  model: z.number(),
  right: z.number(),
  done: z.number(),
  total: z.number(),
  pct: z.number(),
  at: z.number(),
});

function mapResult(r: typeof schema.results.$inferSelect) {
  return {
    id: r.id,
    name: r.name,
    school: r.school,
    subj: r.subjectName,
    subjectId: r.subjectId,
    model: r.model,
    right: r.rightCount,
    done: r.doneCount,
    total: r.totalCount,
    pct: r.pct,
    at: r.createdAt.getTime(),
  };
}

function cairoMonthStart(now = new Date()): number {
  // Month start in Africa/Cairo (UTC+2 year-round since 2023 DST rules end
  // in October; January/December are +2). Compute via Intl parts.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const y = Number(parts.find((p) => p.type === "year")?.value ?? now.getUTCFullYear());
  const m = Number(parts.find((p) => p.type === "month")?.value ?? 1);
  // Cairo midnight of the 1st is 22:00 UTC previous day at +2 (21:00 at +3 DST).
  // Use +2; a one-hour edge at month boundary is acceptable for honor lists.
  return Date.UTC(y, m - 1, 1) - 2 * 3600 * 1000;
}

async function boardData(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const all = await db
    .select()
    .from(schema.results)
    .orderBy(desc(schema.results.pct), desc(schema.results.rightCount), asc(schema.results.createdAt))
    .limit(500);
  const weekAgo = Date.now() - 7 * 86400000;
  const monthStart = cairoMonthStart();
  const leaders = all.slice(0, 10).map(mapResult);
  const weekly = all.filter((r) => r.createdAt.getTime() >= weekAgo).slice(0, 10).map(mapResult);
  const monthly = all.filter((r) => r.createdAt.getTime() >= monthStart).slice(0, 10).map(mapResult);

  const schoolMap = new Map<string, { school: string; count: number; sum: number; best: number }>();
  for (const r of all) {
    const school = r.school.trim();
    if (!school) continue;
    const cur = schoolMap.get(school) ?? { school, count: 0, sum: 0, best: 0 };
    cur.count++;
    cur.sum += r.pct;
    cur.best = Math.max(cur.best, r.pct);
    schoolMap.set(school, cur);
  }
  const schools = [...schoolMap.values()]
    .map((s) => ({ school: s.school, count: s.count, avg: Math.round(s.sum / s.count), best: s.best }))
    .sort((a, b) => b.avg - a.avg || b.count - a.count)
    .slice(0, 10);

  // Team league: weekly points (sum of pct this week) + all-time.
  const teamRows = await db.select().from(schema.teams).orderBy(asc(schema.teams.id)).limit(100);
  const memberRows = await db.select().from(schema.teamMembers).limit(2000);
  const teamResults = all.filter((r) => r.teamId != null);
  const teams = teamRows.map((t) => {
    const mine = teamResults.filter((r) => r.teamId === t.id);
    const week = mine.filter((r) => r.createdAt.getTime() >= weekAgo);
    return {
      code: t.code,
      name: t.name,
      logoEmoji: t.logoEmoji,
      logoColor: t.logoColor,
      members: memberRows.filter((m) => m.teamId === t.id).length,
      points: mine.reduce((a, r) => a + r.pct, 0),
      weekPoints: week.reduce((a, r) => a + r.pct, 0),
      results: mine.length,
      avg: mine.length ? Math.round(mine.reduce((a, r) => a + r.pct, 0) / mine.length) : 0,
    };
  }).sort((a, b) => b.weekPoints - a.weekPoints || b.points - a.points);

  const govMap = new Map<string, { governorate: string; count: number; sum: number; best: number; topName: string }>();
  for (const r of all) {
    const gov = r.governorate.trim();
    if (!gov) continue;
    const cur = govMap.get(gov) ?? { governorate: gov, count: 0, sum: 0, best: 0, topName: "" };
    cur.count++;
    cur.sum += r.pct;
    if (r.pct > cur.best) { cur.best = r.pct; cur.topName = r.name; }
    govMap.set(gov, cur);
  }
  const governorates = [...govMap.values()]
    .map((g) => ({ governorate: g.governorate, count: g.count, avg: Math.round(g.sum / g.count), best: g.best, topName: g.topName }))
    .sort((x, y) => y.best - x.best || y.avg - x.avg)
    .slice(0, 27);

  const studentRows = await db.select().from(schema.students).limit(100000);
  const progressRows = await db.select().from(schema.modelProgress).limit(100000);
  const solvedModels = progressRows
    .filter((r) => r.complete === 1)
    .reduce((a, r) => a + Math.max(1, r.attempts), 0);
  const latest = [...all]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 5).map(mapResult);
  // Best student in each subject: highest summed best-scores in it.
  const nameById = new Map(studentRows.map((st) => [st.id, st.name]));
  const subjBest = new Map<string, Map<number, number>>();
  for (const r of progressRows) {
    if (r.complete !== 1 || r.studentId == null) continue;
    if (!subjBest.has(r.subjectId)) subjBest.set(r.subjectId, new Map());
    const m = subjBest.get(r.subjectId);
    if (m) m.set(r.studentId, (m.get(r.studentId) ?? 0) + r.bestPct + 25);
  }
  const subjectTops = [...subjBest.entries()].map(([subjectId, m]) => {
    let topId = 0, topPoints = 0;
    for (const [sid, pts] of m) if (pts > topPoints) { topId = sid; topPoints = pts; }
    return {
      subjectId,
      subjectName: SUBJECT_NAMES[subjectId] ?? subjectId,
      name: nameById.get(topId) ?? "",
      points: topPoints,
    };
  }).filter((t) => t.name).sort((a, b) => b.points - a.points);
  const visitRows = await db.select().from(schema.visits).limit(100000);
  const ratingRows = await db.select().from(schema.ratings).limit(100000);
  const ratingAvg = ratingRows.length
    ? Math.round((ratingRows.reduce((a, r) => a + r.stars, 0) / ratingRows.length) * 10) / 10
    : 0;

  return {
    leaders,
    weekly,
    monthly,
    schools,
    governorates,
    teams: teams.slice(0, 10),
    visitors: visitRows.length,
    studentsCount: studentRows.length,
    solvedModels,
    latest,
    subjectTops,
    ratingAvg,
    ratingCount: ratingRows.length,
    totalResults: all.length,
  };
}

const boardResponse = z.object({
  leaders: z.array(resultRow),
  weekly: z.array(resultRow),
  monthly: z.array(resultRow),
  schools: z.array(z.object({ school: z.string(), count: z.number(), avg: z.number(), best: z.number() })),
  governorates: z.array(z.object({ governorate: z.string(), count: z.number(), avg: z.number(), best: z.number(), topName: z.string() })),
  teams: z.array(z.object({
    code: z.string(), name: z.string(), logoEmoji: z.string(), logoColor: z.string(),
    members: z.number(), points: z.number(), weekPoints: z.number(),
    results: z.number(), avg: z.number(),
  })),
  visitors: z.number(),
  studentsCount: z.number(),
  solvedModels: z.number(),
  latest: z.array(resultRow),
  subjectTops: z.array(z.object({
    subjectId: z.string(), subjectName: z.string(),
    name: z.string(), points: z.number(),
  })),
  ratingAvg: z.number(),
  ratingCount: z.number(),
  totalResults: z.number(),
});

const nameField = z.string().trim().min(1).max(40);
const codeField = z.string().trim().min(4).max(12);

export const Actions = {
  getBoard: defineAction({
    description: "Returns the shared leaderboard, weekly honor, monthly top, latest top students, school and team standings, visitor count, registered students count, solved models count and site rating.",
    request: z.object({}),
    response: boardResponse,
    async handler(ctx) {
      return boardData(ctx);
    },
  }),

  pingVisit: defineAction({
    description: "Counts one unique visitor (by a browser-generated id) and returns the visitor total.",
    request: z.object({ visitorId: z.string().min(8).max(80) }),
    response: z.object({ visitors: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.visits)
        .where(eq(schema.visits.visitorId, args.visitorId)).limit(1);
      if (!existing) {
        await db.insert(schema.visits).values({ visitorId: args.visitorId });
        ctx.invalidateQueries();
      }
      const rows = await db.select().from(schema.visits).limit(100000);
      return { visitors: rows.length };
    },
  }),

  rateSite: defineAction({
    description: "Saves a student's 1-5 star rating of the site (one per browser) and returns the average.",
    request: z.object({
      visitorId: z.string().min(8).max(80),
      stars: z.number().int().min(1).max(5),
      name: z.string().trim().max(40).default(""),
    }),
    response: z.object({ ratingAvg: z.number(), ratingCount: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.ratings)
        .where(eq(schema.ratings.visitorId, args.visitorId)).limit(1);
      if (existing) {
        await db.update(schema.ratings)
          .set({ stars: args.stars, name: args.name })
          .where(eq(schema.ratings.id, existing.id));
      } else {
        await db.insert(schema.ratings).values({
          visitorId: args.visitorId, stars: args.stars, name: args.name,
        });
      }
      ctx.invalidateQueries();
      const rows = await db.select().from(schema.ratings).limit(100000);
      return {
        ratingAvg: rows.length
          ? Math.round((rows.reduce((a, r) => a + r.stars, 0) / rows.length) * 10) / 10
          : 0,
        ratingCount: rows.length,
      };
    },
  }),

  submitResult: defineAction({
    description: "Records a finished model's score on the shared leaderboard for a logged-in student (registration required) and reports the student's rank.",
    request: z.object({
      name: nameField,
      school: z.string().trim().max(80).default(""),
      governorate: z.string().trim().max(40).default(""),
      subjectId: z.string().min(1).max(30),
      model: z.number().int().min(1).max(15),
      right: z.number().int().min(0).max(200),
      done: z.number().int().min(1).max(200),
      total: z.number().int().min(1).max(200),
      studentToken: z.string().max(200).optional(),
      teamCode: z.string().trim().max(12).optional(),
    }),
    response: z.object({
      id: z.number(), pct: z.number(), rank: z.number(),
      inTop10: z.boolean(), message: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const subjectName = SUBJECT_NAMES[args.subjectId];
      const totals = MODEL_TOTALS[args.subjectId];
      if (!subjectName || !totals || args.model > totals.length) {
        throw new Error("المادة أو النموذج مش موجود");
      }
      const expectedTotal = totals[args.model - 1] ?? args.total;
      const total = Math.min(args.total, expectedTotal || args.total);
      const right = Math.min(args.right, total);
      const pct = Math.round((right * 100) / total);
      const student = await studentFromToken(ctx, args.studentToken);
      if (!student) throw new Error("سجّل دخول الأول عشان نتيجتك تتسجل في الأوائل وتقدمك يتحفظ على حسابك");
      let teamId: number | null = null;
      if (args.teamCode) {
        const [team] = await db.select().from(schema.teams)
          .where(eq(schema.teams.code, args.teamCode.toUpperCase())).limit(1);
        if (team) teamId = team.id;
      }
      const [inserted] = await db.insert(schema.results).values({
        studentId: student?.id ?? null,
        name: args.name,
        school: args.school || student?.school || "",
        governorate: args.governorate || student?.governorate || "",
        teamId,
        subjectId: args.subjectId,
        subjectName,
        model: args.model,
        rightCount: right,
        doneCount: Math.min(args.done, total),
        totalCount: total,
        pct,
      }).returning();
      if (!inserted) throw new Error("معرفناش نسجّل النتيجة");
      await logActivity(ctx, student?.id ?? null, "", "result",
        `سجّل نتيجة ${subjectName} — النموذج ${args.model}: ${right} من ${total} (${pct}%)`);
      ctx.invalidateQueries();
      const board = await boardData(ctx);
      const rank = board.leaders.findIndex((r) => r.id === inserted.id) + 1;
      const inTop10 = rank > 0;
      return {
        id: inserted.id,
        pct,
        rank,
        inTop10,
        message: inTop10
          ? `اتسجلت يا ${args.name}! نتيجتك ${right} صح من ${total} (${pct}%) وانت رقم ${rank} في ترتيب الأوائل على السيرفر.`
          : `اتسجلت نتيجتك يا ${args.name}: ${right} صح من ${total} (${pct}%). لسه مدخلتش أول 10، كمّل وهتوصل.`,
      };
    },
  }),

  getAuthConfig: defineAction({
    description: "Returns whether real Sign in with Google is connected (OAuth Client ID configured by the site owner) so the UI only shows the Google button when it truly works.",
    request: z.object({}),
    response: z.object({ googleEnabled: z.boolean(), googleClientId: z.string() }),
    async handler() {
      return { googleEnabled: !!GOOGLE_CLIENT_ID, googleClientId: GOOGLE_CLIENT_ID };
    },
  }),

  googleLogin: defineAction({
    description: "Verifies a Google Identity Services credential on the server. A returning student is logged in directly; a new student gets a short-lived ticket plus their Google name, email and photo so the registration form fills itself and they only add username, phone and password.",
    request: z.object({ credential: z.string().min(20).max(4000) }),
    response: z.object({
      ok: z.boolean(), token: z.string(), message: z.string(),
      needsCompletion: z.boolean(), ticket: z.string(),
      name: z.string(), email: z.string(), picture: z.string(),
    }),
    async handler(ctx, args) {
      const fail = (message: string) => ({
        ok: false, token: "", message,
        needsCompletion: false, ticket: "", name: "", email: "", picture: "",
      });
      if (!GOOGLE_CLIENT_ID) {
        return fail("تسجيل جوجل لسه مش متوصل بمعرّف OAuth من صاحب المنصة، اعمل حسابك بالبيانات اللي تحت.");
      }
      let info: Record<string, unknown>;
      try {
        const res = await fetch("https://oauth2.googleapis.com/tokeninfo", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ id_token: args.credential }),
        });
        if (!res.ok) return fail("معرفناش نتحقق من حساب جوجل، حاول تاني.");
        info = (await res.json()) as Record<string, unknown>;
      } catch {
        return fail("معرفناش نوصل لجوجل للتحقق من الحساب، حاول تاني.");
      }
      const aud = String(info.aud ?? "");
      const iss = String(info.iss ?? "");
      const exp = Number(info.exp ?? 0);
      const sub = String(info.sub ?? "");
      const email = String(info.email ?? "").trim().toLowerCase();
      const emailVerified = info.email_verified === true || info.email_verified === "true";
      if (aud !== GOOGLE_CLIENT_ID || !sub || exp * 1000 < Date.now() ||
          (iss !== "accounts.google.com" && iss !== "https://accounts.google.com") ||
          !email || !emailVerified) {
        return fail("حساب جوجل ده معرفناش نتحقق منه، اختار حساب تاني أو اعمل حساب بالبيانات.");
      }
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.students)
        .where(eq(schema.students.googleSub, sub)).limit(1);
      if (existing) {
        const tok = token();
        await db.insert(schema.studentSessions).values({ token: tok, studentId: existing.id });
        await logActivity(ctx, existing.id, "", "login", "سجّل دخول بحساب جوجل");
        return {
          ok: true, token: tok, message: `نورت يا ${existing.name}! دخلت بحساب جوجل.`,
          needsCompletion: false, ticket: "", name: existing.name,
          email: existing.email, picture: "",
        };
      }
      const name = String(info.name ?? "").trim().slice(0, 40);
      const picture = String(info.picture ?? "").trim().slice(0, 500);
      const ticket = token();
      await db.insert(schema.googlePending).values({
        ticketHash: await sha256(ticket),
        googleSub: sub, email, name, picture,
        expiresAt: new Date(Date.now() + 30 * 60000),
      });
      return {
        ok: true, token: "",
        message: "اتملت بياناتك من جوجل، كمّل اليوزر ورقم الهاتف وكلمة السر عشان حسابك يتعمل.",
        needsCompletion: true, ticket, name, email, picture,
      };
    },
  }),

  registerStudent: defineAction({
    description: "Creates a student account. Required: name, unique username, Egyptian mobile number, profile photo (uploaded, or the Google account photo when completing a Google sign-in) and password. School and governorate are optional. Phone is a login identifier only; no SMS verification is sent.",
    request: z.object({
      name: nameField,
      username: z.string().trim().min(3).max(25),
      school: z.string().trim().max(80).default(""),
      governorate: z.string().trim().max(40).default(""),
      phone: z.string().trim().min(1).max(20),
      password: z.string().min(4).max(60),
      imageBase64: z.string().max(3600000).default(""),
      googleTicket: z.string().max(200).default(""),
    }),
    response: z.object({ ok: z.boolean(), token: z.string(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const username = normalizeUsername(args.username);
      if (!username) {
        return { ok: false, token: "", message: "اليوزر لازم يكون من 3 لـ 24 حرف إنجليزي صغير أو رقم أو نقطة أو شرطة، من غير مسافات." };
      }
      const phone = normalizePhone(args.phone);
      if (!phone) {
        return { ok: false, token: "", message: "رقم الهاتف مطلوب ولازم يكون مظبوط: 11 رقم بيبدأ بـ 01." };
      }
      const [usernameOwner] = await db.select().from(schema.students)
        .where(eq(schema.students.username, username)).limit(1);
      if (usernameOwner) {
        return { ok: false, token: "", message: "اليوزر ده مستخدم قبل كده، اختار يوزر تاني." };
      }
      const [phoneOwner] = await db.select().from(schema.students)
        .where(eq(schema.students.phone, phone)).limit(1);
      if (phoneOwner) {
        return { ok: false, token: "", message: "رقم الهاتف ده مسجل على حساب تاني، سجّل دخول بيه أو باليوزر وكلمة السر." };
      }
      // Completing a verified Google sign-in links the account and can
      // supply the profile photo from the Google account itself.
      let googleSub = "", email = "", googlePicture = "";
      let pendingHash = "";
      if (args.googleTicket) {
        pendingHash = await sha256(args.googleTicket);
        const [pending] = await db.select().from(schema.googlePending)
          .where(eq(schema.googlePending.ticketHash, pendingHash)).limit(1);
        if (!pending || pending.expiresAt.getTime() < Date.now()) {
          return { ok: false, token: "", message: "جلسة تسجيل جوجل خلصت، دوس زرار جوجل واختار حسابك من جديد." };
        }
        googleSub = pending.googleSub;
        email = pending.email;
        googlePicture = pending.picture;
        const [googleOwner] = await db.select().from(schema.students)
          .where(eq(schema.students.googleSub, googleSub)).limit(1);
        if (googleOwner) {
          return { ok: false, token: "", message: "حساب جوجل ده مربوط بحساب طالب أصلاً، سجّل دخول بجوجل على طول." };
        }
      }
      let photo = decodeProfileImage(args.imageBase64);
      if (!photo && googlePicture) {
        try {
          const picUrl = new URL(googlePicture);
          if (picUrl.protocol === "https:" && picUrl.hostname.endsWith("googleusercontent.com")) {
            const res = await fetch(picUrl.toString());
            if (res.ok) {
              const buf = new Uint8Array(await res.arrayBuffer());
              let bin = "";
              for (let i = 0; i < buf.length; i += 8192) {
                bin += String.fromCharCode(...buf.subarray(i, i + 8192));
              }
              photo = decodeProfileImage(btoa(bin));
            }
          }
        } catch { photo = null; }
      }
      if (!photo) {
        return { ok: false, token: "", message: "الصورة الشخصية مطلوبة: اختار صورة JPG أو PNG من جهازك عشان حسابك يتعمل." };
      }
      const avatarKey = `avatar-reg-${token().slice(0, 20)}`;
      await ctx.blobs.put(avatarKey, photo.bytes, { contentType: photo.mime, public: true });
      const salt = token().slice(0, 16);
      const passHash = await sha256(salt + ":" + args.password);
      const [student] = await db.insert(schema.students).values({
        name: args.name, username, email, googleSub,
        school: args.school, governorate: args.governorate, phone,
        avatarBlobKey: avatarKey, salt, passHash,
      }).returning();
      if (!student) throw new Error("معرفناش نعمل الحساب");
      if (pendingHash) {
        await db.delete(schema.googlePending)
          .where(eq(schema.googlePending.ticketHash, pendingHash));
      }
      const tok = token();
      await db.insert(schema.studentSessions).values({ token: tok, studentId: student.id });
      await logActivity(ctx, student.id, "", "register",
        googleSub ? "عمل حساب جديد بحساب جوجل" : "عمل حساب جديد على المنصة");
      ctx.invalidateQueries();
      return { ok: true, token: tok, message: `أهلاً بيك يا ${args.name}! حسابك اتعمل باليوزر @${username} وتقدمك هيتحفظ على السيرفر.` };
    },
  }),

  loginStudent: defineAction({
    description: "Logs a student in with username OR Egyptian mobile number (or the old account name) plus password. No SMS code; phone and username are identifiers protected by the password.",
    request: z.object({ name: z.string().trim().min(1).max(40), password: z.string().min(1).max(60) }),
    response: z.object({ ok: z.boolean(), token: z.string(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const phone = normalizePhone(args.name);
      const username = normalizeUsername(args.name);
      let student: typeof schema.students.$inferSelect | undefined;
      if (phone) {
        [student] = await db.select().from(schema.students)
          .where(eq(schema.students.phone, phone)).limit(1);
      }
      if (!student && username) {
        [student] = await db.select().from(schema.students)
          .where(eq(schema.students.username, username)).limit(1);
      }
      if (!student) {
        [student] = await db.select().from(schema.students)
          .where(eq(schema.students.name, args.name)).limit(1);
      }
      if (!student) return { ok: false, token: "", message: "مفيش حساب باليوزر أو رقم الهاتف ده، اعمل حساب جديد الأول." };
      const passHash = await sha256(student.salt + ":" + args.password);
      if (passHash !== student.passHash) {
        return { ok: false, token: "", message: "كلمة السر غلط، جرّب تاني." };
      }
      const tok = token();
      await db.insert(schema.studentSessions).values({ token: tok, studentId: student.id });
      await logActivity(ctx, student.id, "", "login",
        phone ? "سجّل دخول برقم الهاتف" : username && student.username === username ? "سجّل دخول باليوزر" : "سجّل دخول بالاسم");
      return { ok: true, token: tok, message: `نورت يا ${student.name}!` };
    },
  }),

  getMe: defineAction({
    description: "Returns the logged-in student's profile, saved results, streak and teams.",
    request: z.object({ token: z.string().max(200) }),
    response: z.object({
      ok: z.boolean(),
      name: z.string(),
      username: z.string(),
      email: z.string(),
      school: z.string(),
      governorate: z.string(),
      phone: z.string(),
      avatarUrl: z.string().nullable(),
      points: z.number(),
      level: z.number(),
      levelTitle: z.string(),
      tier: z.string(),
      tierIcon: z.string(),
      levelProgressPct: z.number(),
      pointsToNext: z.number(),
      rank: z.number(),
      studentsTotal: z.number(),
      streakDays: z.number(),
      studiedToday: z.boolean(),
      results: z.array(resultRow),
      teams: z.array(z.object({ code: z.string(), name: z.string(), logoEmoji: z.string(), logoColor: z.string(), memberId: z.number(), isAdmin: z.boolean() })),
    }),
    async handler(ctx, args) {
      const empty = { ok: false, name: "", username: "", email: "", school: "", governorate: "", phone: "", avatarUrl: null, points: 0, level: 1, levelTitle: "لسه بيبدأ", tier: "برونزي", tierIcon: "🥉", levelProgressPct: 0, pointsToNext: 500, rank: 0, studentsTotal: 0, streakDays: 0, studiedToday: false, results: [], teams: [] };
      const student = await studentFromToken(ctx, args.token);
      if (!student) return empty;
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.results)
        .where(eq(schema.results.studentId, student.id))
        .orderBy(desc(schema.results.createdAt)).limit(200);
      // Streak: consecutive Cairo days with a result, ending today/yesterday.
      const dayKey = (t: number) =>
        new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date(t));
      const days = new Set(rows.map((r) => dayKey(r.createdAt.getTime())));
      let streak = 0;
      const cursor = new Date();
      if (!days.has(dayKey(cursor.getTime()))) cursor.setDate(cursor.getDate() - 1);
      while (days.has(dayKey(cursor.getTime()))) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      }
      const memberships = await db.select().from(schema.teamMembers)
        .where(eq(schema.teamMembers.studentId, student.id)).limit(20);
      const teamList: { code: string; name: string; logoEmoji: string; logoColor: string; memberId: number; isAdmin: boolean }[] = [];
      for (const m of memberships) {
        const [t] = await db.select().from(schema.teams)
          .where(eq(schema.teams.id, m.teamId)).limit(1);
        if (t) teamList.push({ code: t.code, name: t.name, logoEmoji: t.logoEmoji, logoColor: t.logoColor, memberId: m.id, isAdmin: m.isCaptain === 1 });
      }
      const myPoints = await studentPoints(ctx, student.id);
      const lv = levelOf(myPoints);
      const rk = await studentRank(ctx, student.id, myPoints);
      return {
        ok: true,
        avatarUrl: student.avatarBlobKey
          ? await ctx.blobs.getUrl(student.avatarBlobKey, { public: true }) : null,
        points: lv.points, level: lv.level, levelTitle: lv.levelTitle,
        tier: lv.tier, tierIcon: lv.tierIcon,
        levelProgressPct: lv.levelProgressPct, pointsToNext: lv.pointsToNext,
        rank: rk.rank, studentsTotal: rk.studentsTotal,
        name: student.name,
        username: student.username,
        email: student.email,
        school: student.school,
        governorate: student.governorate,
        phone: student.phone,
        streakDays: streak,
        studiedToday: days.has(dayKey(Date.now())),
        results: rows.map(mapResult),
        teams: teamList,
      };
    },
  }),

  // ---- Saved progress & student state (everything the student does) ----
  saveModelProgress: defineAction({
    description: "Saves a student's progress on one model on the server (partial or finished), so a solved model keeps its check mark and best score and can be re-solved.",
    request: z.object({
      studentToken: z.string().max(200).optional(),
      visitorId: z.string().trim().min(1).max(80),
      subjectId: z.string().min(1).max(30),
      model: z.number().int().min(1).max(15),
      right: z.number().int().min(0).max(500),
      done: z.number().int().min(0).max(500),
      total: z.number().int().min(0).max(500),
      finished: z.boolean(),
      durationSec: z.number().int().min(0).max(86400).default(0),
      solutionsOpened: z.number().int().min(0).max(500).default(0),
    }),
    response: z.object({
      ok: z.boolean(), complete: z.boolean(),
      bestPct: z.number(), attempts: z.number(),
      points: z.number(), level: z.number(), levelTitle: z.string(),
      rank: z.number(), studentsTotal: z.number(), penalty: z.number(),
      tier: z.string(), tierIcon: z.string(),
    }),
    async handler(ctx, args) {
      if (!SUBJECT_NAMES[args.subjectId]) return { ok: false, complete: false, bestPct: 0, attempts: 0, points: 0, level: 1, levelTitle: "لسه بيبدأ", rank: 0, studentsTotal: 0, penalty: 0, tier: "برونزي", tierIcon: "🥉" };
      const db = ctx.db<typeof schema>();
      const student = await studentFromToken(ctx, args.studentToken);
      const ownerKey = student ? `s:${student.id}` : `v:${args.visitorId}`;
      const pct = args.total > 0 ? Math.round((args.right * 100) / args.total) : 0;
      const [existing] = await db.select().from(schema.modelProgress)
        .where(and(
          eq(schema.modelProgress.ownerKey, ownerKey),
          eq(schema.modelProgress.subjectId, args.subjectId),
          eq(schema.modelProgress.model, args.model),
        )).limit(1);
      const complete = (existing?.complete === 1) || (args.finished && args.total > 0 && args.done >= args.total);
      const bestPct = Math.max(existing?.bestPct ?? 0, args.finished ? pct : 0);
      const attempts = (existing?.attempts ?? 0) + (args.finished ? 1 : 0);
      const values = {
        ownerKey,
        studentId: student?.id ?? null,
        visitorId: args.visitorId,
        subjectId: args.subjectId,
        model: args.model,
        rightCount: args.right,
        doneCount: Math.max(args.done, complete ? args.total : 0),
        totalCount: args.total,
        bestPct,
        attempts,
        complete: complete ? 1 : 0,
        updatedAt: new Date(),
      };
      if (existing) {
        await db.update(schema.modelProgress).set(values)
          .where(eq(schema.modelProgress.id, existing.id));
      } else {
        await db.insert(schema.modelProgress).values(values);
      }
      // Honest anti-cheat limits: we can only spot obvious signals —
      // finishing impossibly fast, or opening the solution for (nearly)
      // every question before answering. That deducts points once per
      // model per day; it cannot catch copying from outside the site.
      let penalty = 0;
      if (args.finished && student && args.total >= 5) {
        const tooFast = args.durationSec > 0 && args.durationSec < args.total * 2;
        // Even a single cheating sign deducts: one attempt to open the
        // solution before answering (after the on-screen warning), or
        // finishing impossibly fast.
        const openedAll = args.solutionsOpened >= 1;
        if (tooFast || openedAll) {
          const dayKey = cairoDayKey();
          const detail = `${args.subjectId}|${args.model}`;
          const prior = await db.select().from(schema.pointEvents)
            .where(eq(schema.pointEvents.studentId, student.id)).limit(2000);
          const already = prior.some((e) =>
            e.kind === "penalty" && e.dayKey === dayKey && e.detail === detail);
          if (!already) {
            penalty = 25;
            await db.insert(schema.pointEvents).values({
              studentId: student.id, kind: "penalty", points: -25,
              detail, dayKey,
            });
            await logActivity(ctx, student.id, "", "penalty",
              `اتخصم 25 نقطة: علامة غش واحدة في ${SUBJECT_NAMES[args.subjectId]} — النموذج ${args.model} (حل بسرعة مش طبيعية أو محاولة فتح الحل قبل الإجابة بعد التحذير)`);
          }
        }
      }
      if (args.finished) {
        await logActivity(ctx, student?.id ?? null, args.visitorId, "model",
          `خلص حل ${SUBJECT_NAMES[args.subjectId]} — النموذج ${args.model}: ${args.right} من ${args.total} (${pct}%)`);
      }
      ctx.invalidateQueries();
      if (student) {
        const pts = await studentPoints(ctx, student.id);
        const lv = levelOf(pts);
        const rk = await studentRank(ctx, student.id, pts);
        return {
          ok: true, complete, bestPct, attempts,
          points: pts, level: lv.level, levelTitle: lv.levelTitle,
          rank: rk.rank, studentsTotal: rk.studentsTotal, penalty,
          tier: lv.tier, tierIcon: lv.tierIcon,
        };
      }
      return { ok: true, complete, bestPct, attempts, points: 0, level: 1, levelTitle: "لسه بيبدأ", rank: 0, studentsTotal: 0, penalty: 0, tier: "برونزي", tierIcon: "🥉" };
    },
  }),

  getModelProgress: defineAction({
    description: "Returns the student's saved progress for every model (solved check marks, best scores, attempts), merging visitor progress into the account on login.",
    request: z.object({
      studentToken: z.string().max(200).optional(),
      visitorId: z.string().trim().min(1).max(80),
    }),
    response: z.object({
      rows: z.array(z.object({
        subjectId: z.string(), model: z.number(),
        right: z.number(), done: z.number(), total: z.number(),
        bestPct: z.number(), attempts: z.number(), complete: z.boolean(),
      })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const student = await studentFromToken(ctx, args.studentToken);
      if (student) {
        // Claim progress saved as a visitor on this device into the account.
        const visitorRows = await db.select().from(schema.modelProgress)
          .where(eq(schema.modelProgress.ownerKey, `v:${args.visitorId}`)).limit(500);
        for (const vr of visitorRows) {
          const [mine] = await db.select().from(schema.modelProgress)
            .where(and(
              eq(schema.modelProgress.ownerKey, `s:${student.id}`),
              eq(schema.modelProgress.subjectId, vr.subjectId),
              eq(schema.modelProgress.model, vr.model),
            )).limit(1);
          if (!mine) {
            await db.update(schema.modelProgress)
              .set({ ownerKey: `s:${student.id}`, studentId: student.id })
              .where(eq(schema.modelProgress.id, vr.id));
          } else {
            await db.update(schema.modelProgress).set({
              bestPct: Math.max(mine.bestPct, vr.bestPct),
              attempts: mine.attempts + vr.attempts,
              complete: mine.complete === 1 || vr.complete === 1 ? 1 : 0,
              doneCount: Math.max(mine.doneCount, vr.doneCount),
              updatedAt: new Date(),
            }).where(eq(schema.modelProgress.id, mine.id));
            await db.delete(schema.modelProgress)
              .where(eq(schema.modelProgress.id, vr.id));
          }
        }
      }
      const ownerKey = student ? `s:${student.id}` : `v:${args.visitorId}`;
      const rows = await db.select().from(schema.modelProgress)
        .where(eq(schema.modelProgress.ownerKey, ownerKey)).limit(500);
      return {
        rows: rows.map((r) => ({
          subjectId: r.subjectId, model: r.model,
          right: r.rightCount, done: r.doneCount, total: r.totalCount,
          bestPct: r.bestPct, attempts: r.attempts, complete: r.complete === 1,
        })),
      };
    },
  }),

  saveStudentState: defineAction({
    description: "Saves the logged-in student's small personal state (starred hard questions, settings, reminder) on the server.",
    request: z.object({
      token: z.string().max(200),
      state: z.string().max(60000),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const student = await studentFromToken(ctx, args.token);
      if (!student) return { ok: false };
      try { JSON.parse(args.state); } catch { return { ok: false }; }
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.studentState)
        .where(eq(schema.studentState.studentId, student.id)).limit(1);
      if (existing) {
        await db.update(schema.studentState)
          .set({ state: args.state, updatedAt: new Date() })
          .where(eq(schema.studentState.studentId, student.id));
      } else {
        await db.insert(schema.studentState)
          .values({ studentId: student.id, state: args.state });
      }
      return { ok: true };
    },
  }),

  getStudentState: defineAction({
    description: "Returns the logged-in student's saved personal state (starred hard questions, settings, reminder).",
    request: z.object({ token: z.string().max(200) }),
    response: z.object({ ok: z.boolean(), state: z.string() }),
    async handler(ctx, args) {
      const student = await studentFromToken(ctx, args.token);
      if (!student) return { ok: false, state: "{}" };
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.studentState)
        .where(eq(schema.studentState.studentId, student.id)).limit(1);
      return { ok: true, state: row?.state ?? "{}" };
    },
  }),

  claimMemberships: defineAction({
    description: "Links team/room memberships made as a guest on this device to the student's account, so the student stays in their team across devices.",
    request: z.object({
      token: z.string().max(200),
      teamCode: z.string().trim().max(12).optional(),
      teamMemberId: z.number().int().positive().optional(),
      roomCode: z.string().trim().max(12).optional(),
      roomMemberId: z.number().int().positive().optional(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const student = await studentFromToken(ctx, args.token);
      if (!student) return { ok: false };
      const db = ctx.db<typeof schema>();
      if (args.teamCode && args.teamMemberId) {
        const [team] = await db.select().from(schema.teams)
          .where(eq(schema.teams.code, args.teamCode.toUpperCase())).limit(1);
        if (team) {
          await db.update(schema.teamMembers).set({ studentId: student.id })
            .where(and(
              eq(schema.teamMembers.id, args.teamMemberId),
              eq(schema.teamMembers.teamId, team.id),
            ));
        }
      }
      if (args.roomCode && args.roomMemberId) {
        const [room] = await db.select().from(schema.rooms)
          .where(eq(schema.rooms.code, args.roomCode.toUpperCase())).limit(1);
        if (room) {
          await db.update(schema.roomMembers).set({ studentId: student.id })
            .where(and(
              eq(schema.roomMembers.id, args.roomMemberId),
              eq(schema.roomMembers.roomId, room.id),
            ));
        }
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  leaveTeam: defineAction({
    description: "Leaves a team. If the team admin leaves, admin passes to the oldest remaining member; if the admin is the only member, the team is deleted. Only the team admin can delete a team with members in it.",
    request: z.object({
      code: codeField,
      memberId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.boolean(), message: z.string(), teamDeleted: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [team] = await db.select().from(schema.teams)
        .where(eq(schema.teams.code, args.code.toUpperCase())).limit(1);
      if (!team) return { ok: false, message: "التيم مش موجود.", teamDeleted: false };
      const members = await db.select().from(schema.teamMembers)
        .where(eq(schema.teamMembers.teamId, team.id))
        .orderBy(asc(schema.teamMembers.joinedAt), asc(schema.teamMembers.id)).limit(200);
      const me = members.find((m) => m.id === args.memberId);
      if (!me) return { ok: false, message: "انت مش عضو في التيم ده.", teamDeleted: false };
      const others = members.filter((m) => m.id !== me.id);
      await db.delete(schema.teamMembers).where(eq(schema.teamMembers.id, me.id));
      if (!others.length) {
        await db.delete(schema.teamMessages).where(eq(schema.teamMessages.teamId, team.id));
        await db.delete(schema.teams).where(eq(schema.teams.id, team.id));
        ctx.invalidateQueries();
        return { ok: true, message: `خرجت من تيم «${team.name}»، وبما إنك كنت العضو الوحيد فالتيم اتحذف.`, teamDeleted: true };
      }
      if (me.isCaptain === 1) {
        const next = others[0];
        if (next) {
          await db.update(schema.teamMembers).set({ isCaptain: 1 })
            .where(eq(schema.teamMembers.id, next.id));
        }
        ctx.invalidateQueries();
        return { ok: true, message: `خرجت من تيم «${team.name}»، وبقى ${next?.name ?? ""} هو أدمن التيم مكانك.`, teamDeleted: false };
      }
      ctx.invalidateQueries();
      return { ok: true, message: `خرجت من تيم «${team.name}». تقدر ترجع له تاني بكود الدعوة.`, teamDeleted: false };
    },
  }),

  setPhone: defineAction({
    description: "Links or changes the Egyptian mobile number used to log in to the student's account. No SMS verification is sent; the number is only a login identifier protected by the password.",
    request: z.object({ token: z.string().max(200), phone: z.string().trim().max(20) }),
    response: z.object({ ok: z.boolean(), message: z.string(), phone: z.string() }),
    async handler(ctx, args) {
      const student = await studentFromToken(ctx, args.token);
      if (!student) return { ok: false, message: "سجّل دخول الأول.", phone: "" };
      const phone = normalizePhone(args.phone);
      if (!phone) return { ok: false, message: "رقم الموبايل مش مظبوط، اكتبه 11 رقم بيبدأ بـ 01.", phone: student.phone };
      const db = ctx.db<typeof schema>();
      const [owner] = await db.select().from(schema.students)
        .where(eq(schema.students.phone, phone)).limit(1);
      if (owner && owner.id !== student.id) {
        return { ok: false, message: "رقم الموبايل ده مسجل على حساب تاني.", phone: student.phone };
      }
      await db.update(schema.students).set({ phone })
        .where(eq(schema.students.id, student.id));
      await logActivity(ctx, student.id, "", "phone", "ربط رقم موبايل بحسابه لتسجيل الدخول");
      ctx.invalidateQueries();
      return { ok: true, message: "اتربط رقم الموبايل بحسابك، تقدر تسجّل دخول بيه وكلمة السر.", phone };
    },
  }),

  getActivity: defineAction({
    description: "Returns the logged-in student's recent activity log (logins, finished models, recorded results, team events).",
    request: z.object({ token: z.string().max(200) }),
    response: z.object({
      ok: z.boolean(),
      items: z.array(z.object({
        kind: z.string(), detail: z.string(), at: z.number(),
      })),
    }),
    async handler(ctx, args) {
      const student = await studentFromToken(ctx, args.token);
      if (!student) return { ok: false, items: [] };
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.activityLog)
        .where(eq(schema.activityLog.studentId, student.id))
        .orderBy(desc(schema.activityLog.id)).limit(60);
      return {
        ok: true,
        items: rows.map((r) => ({ kind: r.kind, detail: r.detail, at: r.createdAt.getTime() })),
      };
    },
  }),

  exportAccount: defineAction({
    description: "Exports a full backup of the student's account (profile, results, model progress, teams, saved state, activity) as JSON text to download.",
    request: z.object({ token: z.string().max(200) }),
    response: z.object({ ok: z.boolean(), backup: z.string() }),
    async handler(ctx, args) {
      const student = await studentFromToken(ctx, args.token);
      if (!student) return { ok: false, backup: "" };
      const db = ctx.db<typeof schema>();
      const results = await db.select().from(schema.results)
        .where(eq(schema.results.studentId, student.id))
        .orderBy(desc(schema.results.createdAt)).limit(500);
      const progress = await db.select().from(schema.modelProgress)
        .where(eq(schema.modelProgress.ownerKey, `s:${student.id}`)).limit(500);
      const memberships = await db.select().from(schema.teamMembers)
        .where(eq(schema.teamMembers.studentId, student.id)).limit(20);
      const teams: { code: string; name: string; isAdmin: boolean }[] = [];
      for (const m of memberships) {
        const [t] = await db.select().from(schema.teams)
          .where(eq(schema.teams.id, m.teamId)).limit(1);
        if (t) teams.push({ code: t.code, name: t.name, isAdmin: m.isCaptain === 1 });
      }
      const [stateRow] = await db.select().from(schema.studentState)
        .where(eq(schema.studentState.studentId, student.id)).limit(1);
      const activity = await db.select().from(schema.activityLog)
        .where(eq(schema.activityLog.studentId, student.id))
        .orderBy(desc(schema.activityLog.id)).limit(200);
      const backup = {
        app: "طريق النجاح — الصف الثالث الإعدادي",
        exportedAt: new Date().toISOString(),
        profile: {
          name: student.name, username: student.username, email: student.email,
          school: student.school,
          governorate: student.governorate, phone: student.phone,
        },
        results: results.map((r) => ({
          subjectId: r.subjectId, subjectName: r.subjectName, model: r.model,
          right: r.rightCount, done: r.doneCount, total: r.totalCount,
          pct: r.pct, at: r.createdAt.getTime(),
        })),
        progress: progress.map((r) => ({
          subjectId: r.subjectId, model: r.model,
          right: r.rightCount, done: r.doneCount, total: r.totalCount,
          bestPct: r.bestPct, attempts: r.attempts, complete: r.complete === 1,
        })),
        teams,
        state: stateRow?.state ?? "{}",
        activity: activity.map((r) => ({
          kind: r.kind, detail: r.detail, at: r.createdAt.getTime(),
        })),
      };
      await logActivity(ctx, student.id, "", "backup", "نزّل نسخة احتياطية من حسابه");
      return { ok: true, backup: JSON.stringify(backup, null, 2) };
    },
  }),

  importAccount: defineAction({
    description: "Restores a downloaded account backup into the logged-in account: saved state and model progress (best scores and check marks merged). Results and teams stay as server records and are not duplicated.",
    request: z.object({
      token: z.string().max(200),
      backup: z.string().max(400000),
    }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const student = await studentFromToken(ctx, args.token);
      if (!student) return { ok: false, message: "سجّل دخول الأول عشان تسترجع النسخة." };
      let data: {
        state?: unknown;
        progress?: {
          subjectId?: unknown; model?: unknown; right?: unknown;
          done?: unknown; total?: unknown; bestPct?: unknown;
          attempts?: unknown; complete?: unknown;
        }[];
      };
      try { data = JSON.parse(args.backup); } catch {
        return { ok: false, message: "الملف ده مش نسخة احتياطية سليمة من المنصة." };
      }
      const db = ctx.db<typeof schema>();
      let restoredModels = 0;
      if (Array.isArray(data.progress)) {
        for (const p of data.progress.slice(0, 500)) {
          const subjectId = String(p.subjectId ?? "");
          const model = Number(p.model);
          if (!SUBJECT_NAMES[subjectId] || !(model >= 1 && model <= 15)) continue;
          const [mine] = await db.select().from(schema.modelProgress)
            .where(and(
              eq(schema.modelProgress.ownerKey, `s:${student.id}`),
              eq(schema.modelProgress.subjectId, subjectId),
              eq(schema.modelProgress.model, model),
            )).limit(1);
          const values = {
            ownerKey: `s:${student.id}`,
            studentId: student.id,
            visitorId: "",
            subjectId, model,
            rightCount: Math.max(0, Math.min(500, Number(p.right) || 0)),
            doneCount: Math.max(0, Math.min(500, Number(p.done) || 0)),
            totalCount: Math.max(0, Math.min(500, Number(p.total) || 0)),
            bestPct: Math.max(mine?.bestPct ?? 0, Math.max(0, Math.min(100, Number(p.bestPct) || 0))),
            attempts: Math.max(mine?.attempts ?? 0, Math.max(0, Number(p.attempts) || 0)),
            complete: mine?.complete === 1 || p.complete === true ? 1 : 0,
            updatedAt: new Date(),
          };
          if (mine) {
            await db.update(schema.modelProgress).set(values)
              .where(eq(schema.modelProgress.id, mine.id));
          } else {
            await db.insert(schema.modelProgress).values(values);
          }
          restoredModels++;
        }
      }
      if (typeof data.state === "string" && data.state.length <= 60000) {
        try {
          JSON.parse(data.state);
          const [existing] = await db.select().from(schema.studentState)
            .where(eq(schema.studentState.studentId, student.id)).limit(1);
          if (existing) {
            await db.update(schema.studentState)
              .set({ state: data.state, updatedAt: new Date() })
              .where(eq(schema.studentState.studentId, student.id));
          } else {
            await db.insert(schema.studentState)
              .values({ studentId: student.id, state: data.state });
          }
        } catch { /* keep current state */ }
      }
      await logActivity(ctx, student.id, "", "backup",
        `استرجع نسخة احتياطية (${restoredModels} نموذج)`);
      ctx.invalidateQueries();
      return {
        ok: true,
        message: `اتسترجعت النسخة الاحتياطية: تقدم ${restoredModels} نموذج وعلاماتك وإعداداتك رجعت. النتائج والتيمات فضلت زي ما هي على السيرفر من غير تكرار.`,
      };
    },
  }),

  uploadAvatar: defineAction({
    description: "Uploads the student's profile picture and saves it on the server.",
    request: z.object({
      token: z.string().max(200),
      imageBase64: z.string().min(10).max(3000000),
      imageMime: z.string().max(40).default("image/png"),
    }),
    response: z.object({ ok: z.boolean(), message: z.string(), avatarUrl: z.string().nullable() }),
    async handler(ctx, args) {
      const student = await studentFromToken(ctx, args.token);
      if (!student) return { ok: false, message: "سجّل دخول الأول.", avatarUrl: null };
      const mime = args.imageMime.startsWith("image/") ? args.imageMime : "image/png";
      const bytes = Uint8Array.from(atob(args.imageBase64), (c) => c.charCodeAt(0));
      const key = `avatar-${student.id}-${Date.now()}`;
      await ctx.blobs.put(key, bytes, { contentType: mime, public: true });
      const db = ctx.db<typeof schema>();
      await db.update(schema.students).set({ avatarBlobKey: key })
        .where(eq(schema.students.id, student.id));
      await logActivity(ctx, student.id, "", "avatar", "غيّر صورته الشخصية");
      ctx.invalidateQueries();
      return {
        ok: true, message: "اتحفظت صورتك الشخصية على السيرفر.",
        avatarUrl: await ctx.blobs.getUrl(key, { public: true }),
      };
    },
  }),

  searchStudents: defineAction({
    description: "Searches students by name, username or exact mobile number to add as friends, showing each one's level, points and friendship status.",
    request: z.object({
      token: z.string().max(200),
      query: z.string().trim().min(2).max(40),
    }),
    response: z.object({
      ok: z.boolean(),
      students: z.array(publicStudentRow.extend({
        relation: z.enum(["none", "friend", "pending_out", "pending_in"]),
      })),
    }),
    async handler(ctx, args) {
      const me = await studentFromToken(ctx, args.token);
      if (!me) return { ok: false, students: [] };
      const db = ctx.db<typeof schema>();
      const phone = normalizePhone(args.query);
      const all = await db.select().from(schema.students).limit(2000);
      const q = args.query.trim().toLowerCase().replace(/^@+/, "");
      const matches = all.filter((st) => st.id !== me.id && (
        (phone && st.phone === phone) ||
        st.name.toLowerCase().includes(q) ||
        (st.username && st.username.includes(q))
      )).slice(0, 10);
      const rels = await db.select().from(schema.friendships).limit(2000);
      const relationOf = (otherId: number) => {
        const f = rels.find((r) =>
          (r.requesterId === me.id && r.addresseeId === otherId) ||
          (r.requesterId === otherId && r.addresseeId === me.id));
        if (!f) return "none" as const;
        if (f.status === "accepted") return "friend" as const;
        return f.requesterId === me.id ? "pending_out" as const : "pending_in" as const;
      };
      const students = [];
      for (const st of matches) {
        students.push({ ...(await publicStudent(ctx, st)), relation: relationOf(st.id) });
      }
      return { ok: true, students };
    },
  }),

  sendFriendRequest: defineAction({
    description: "Sends a friend request to another student (auto-accepts if they already sent you one).",
    request: z.object({
      token: z.string().max(200),
      studentId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const me = await studentFromToken(ctx, args.token);
      if (!me) return { ok: false, message: "سجّل دخول الأول." };
      if (args.studentId === me.id) return { ok: false, message: "مينفعش تبعت طلب صداقة لنفسك." };
      const db = ctx.db<typeof schema>();
      const [other] = await db.select().from(schema.students)
        .where(eq(schema.students.id, args.studentId)).limit(1);
      if (!other) return { ok: false, message: "الطالب ده مش موجود." };
      const rels = await db.select().from(schema.friendships).limit(2000);
      const existing = rels.find((r) =>
        (r.requesterId === me.id && r.addresseeId === other.id) ||
        (r.requesterId === other.id && r.addresseeId === me.id));
      if (existing?.status === "accepted") {
        return { ok: true, message: `انت و${other.name} أصحاب أصلاً.` };
      }
      if (existing && existing.requesterId === other.id) {
        await db.update(schema.friendships).set({ status: "accepted" })
          .where(eq(schema.friendships.id, existing.id));
        await logActivity(ctx, me.id, "", "friend", `بقى صاحب ${other.name}`);
        await logActivity(ctx, other.id, "", "friend", `بقى صاحب ${me.name}`);
        ctx.invalidateQueries();
        return { ok: true, message: `بقيتوا أصحاب انت و${other.name}!` };
      }
      if (existing) return { ok: true, message: `طلب الصداقة لـ${other.name} مبعوت ومستني يقبله.` };
      await db.insert(schema.friendships).values({
        requesterId: me.id, addresseeId: other.id, status: "pending",
      });
      await logActivity(ctx, me.id, "", "friend", `بعت طلب صداقة لـ${other.name}`);
      ctx.invalidateQueries();
      return { ok: true, message: `اتبعت طلب الصداقة لـ${other.name}.` };
    },
  }),

  respondFriendRequest: defineAction({
    description: "Accepts or declines an incoming friend request, or removes an existing friend.",
    request: z.object({
      token: z.string().max(200),
      friendshipId: z.number().int().positive(),
      accept: z.boolean(),
    }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const me = await studentFromToken(ctx, args.token);
      if (!me) return { ok: false, message: "سجّل دخول الأول." };
      const db = ctx.db<typeof schema>();
      const [f] = await db.select().from(schema.friendships)
        .where(eq(schema.friendships.id, args.friendshipId)).limit(1);
      if (!f || (f.requesterId !== me.id && f.addresseeId !== me.id)) {
        return { ok: false, message: "الطلب ده مش موجود." };
      }
      const otherId = f.requesterId === me.id ? f.addresseeId : f.requesterId;
      const [other] = await db.select().from(schema.students)
        .where(eq(schema.students.id, otherId)).limit(1);
      if (args.accept && f.status === "pending" && f.addresseeId === me.id) {
        await db.update(schema.friendships).set({ status: "accepted" })
          .where(eq(schema.friendships.id, f.id));
        await logActivity(ctx, me.id, "", "friend", `قبل طلب صداقة ${other?.name ?? ""}`);
        await logActivity(ctx, otherId, "", "friend", `بقى صاحب ${me.name}`);
        ctx.invalidateQueries();
        return { ok: true, message: `بقيتوا أصحاب انت و${other?.name ?? ""}!` };
      }
      await db.delete(schema.friendships).where(eq(schema.friendships.id, f.id));
      await logActivity(ctx, me.id, "", "friend",
        f.status === "accepted" ? `شال ${other?.name ?? ""} من أصحابه` : `رفض طلب صداقة ${other?.name ?? ""}`);
      ctx.invalidateQueries();
      return {
        ok: true,
        message: f.status === "accepted"
          ? `شلت ${other?.name ?? ""} من أصحابك.`
          : "اترفض طلب الصداقة.",
      };
    },
  }),

  listFriends: defineAction({
    description: "Returns the student's friends (with level, points, avatar, unread message count) plus incoming and outgoing friend requests.",
    request: z.object({ token: z.string().max(200) }),
    response: z.object({
      ok: z.boolean(),
      friends: z.array(publicStudentRow.extend({
        friendshipId: z.number(), unread: z.number(),
      })),
      incoming: z.array(publicStudentRow.extend({ friendshipId: z.number() })),
      outgoing: z.array(publicStudentRow.extend({ friendshipId: z.number() })),
    }),
    async handler(ctx, args) {
      const me = await studentFromToken(ctx, args.token);
      if (!me) return { ok: false, friends: [], incoming: [], outgoing: [] };
      const db = ctx.db<typeof schema>();
      const rels = (await db.select().from(schema.friendships).limit(2000))
        .filter((f) => f.requesterId === me.id || f.addresseeId === me.id);
      const unreadRows = await db.select().from(schema.directMessages)
        .where(eq(schema.directMessages.toId, me.id)).limit(2000);
      const friends = [], incoming = [], outgoing = [];
      for (const f of rels) {
        const otherId = f.requesterId === me.id ? f.addresseeId : f.requesterId;
        const [other] = await db.select().from(schema.students)
          .where(eq(schema.students.id, otherId)).limit(1);
        if (!other) continue;
        const pub = await publicStudent(ctx, other);
        if (f.status === "accepted") {
          friends.push({
            ...pub, friendshipId: f.id,
            unread: unreadRows.filter((m) => m.fromId === otherId && !m.readAt).length,
          });
        } else if (f.addresseeId === me.id) {
          incoming.push({ ...pub, friendshipId: f.id });
        } else {
          outgoing.push({ ...pub, friendshipId: f.id });
        }
      }
      return { ok: true, friends, incoming, outgoing };
    },
  }),

  sendDirectMessage: defineAction({
    description: "Sends a direct message to a friend (friends only) and saves it on the server.",
    request: z.object({
      token: z.string().max(200),
      toStudentId: z.number().int().positive(),
      text: z.string().trim().min(1).max(500),
    }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const me = await studentFromToken(ctx, args.token);
      if (!me) return { ok: false, message: "سجّل دخول الأول." };
      if (!(await areFriends(ctx, me.id, args.toStudentId))) {
        return { ok: false, message: "الرسائل بين الأصحاب بس، ابعت طلب صداقة الأول." };
      }
      const db = ctx.db<typeof schema>();
      await db.insert(schema.directMessages).values({
        fromId: me.id, toId: args.toStudentId, text: args.text,
      });
      ctx.invalidateQueries();
      return { ok: true, message: "اتبعتت." };
    },
  }),

  getConversation: defineAction({
    description: "Returns the direct-message conversation with a friend and marks their messages as read.",
    request: z.object({
      token: z.string().max(200),
      friendId: z.number().int().positive(),
    }),
    response: z.object({
      ok: z.boolean(),
      friendName: z.string(),
      messages: z.array(z.object({
        id: z.number(), mine: z.boolean(), text: z.string(), at: z.number(),
      })),
    }),
    async handler(ctx, args) {
      const me = await studentFromToken(ctx, args.token);
      if (!me) return { ok: false, friendName: "", messages: [] };
      const db = ctx.db<typeof schema>();
      const [friend] = await db.select().from(schema.students)
        .where(eq(schema.students.id, args.friendId)).limit(1);
      if (!friend || !(await areFriends(ctx, me.id, args.friendId))) {
        return { ok: false, friendName: "", messages: [] };
      }
      const rows = (await db.select().from(schema.directMessages)
        .orderBy(asc(schema.directMessages.id)).limit(2000))
        .filter((m) =>
          (m.fromId === me.id && m.toId === args.friendId) ||
          (m.fromId === args.friendId && m.toId === me.id))
        .slice(-100);
      const unread = rows.filter((m) => m.toId === me.id && !m.readAt);
      for (const m of unread) {
        await db.update(schema.directMessages).set({ readAt: new Date() })
          .where(eq(schema.directMessages.id, m.id));
      }
      return {
        ok: true,
        friendName: friend.name,
        messages: rows.map((m) => ({
          id: m.id, mine: m.fromId === me.id, text: m.text,
          at: m.createdAt.getTime(),
        })),
      };
    },
  }),

  translateWord: defineAction({
    description: "Translates a hard English word (or short phrase) from a prep-3 question into simple Arabic with a short example.",
    request: z.object({ word: z.string().trim().min(1).max(60) }),
    response: z.object({ ok: z.boolean(), translation: z.string() }),
    async handler(ctx, args) {
      try {
        const answer = await ctx.inference.complete(
          `طالب في الصف الثالث الإعدادي في مصر بيذاكر إنجليزي ووقف عند الكلمة أو العبارة دي: «${args.word}». ` +
            "ترجمها للعربي البسيط، وقول نوعها (اسم/فعل/صفة) لو ينفع، واديله مثال قصير بالإنجليزي وترجمته. " +
            "خليك مختصر جدًا في سطرين أو تلاتة، ومتخترعش معنى غلط؛ لو الكلمة مش واضحة قول كده.",
          { schema: z.string(), timeout_secs: 45 },
        );
        return { ok: true, translation: String(answer).slice(0, 1200) };
      } catch {
        return { ok: false, translation: "" };
      }
    },
  }),

  claimDailyChallenge: defineAction({
    description: "Awards double points (+50 instead of 25) for answering today's daily challenge correctly, once per Cairo day.",
    request: z.object({ token: z.string().max(200) }),
    response: z.object({
      ok: z.boolean(), message: z.string(),
      points: z.number(), rank: z.number(), studentsTotal: z.number(),
    }),
    async handler(ctx, args) {
      const student = await studentFromToken(ctx, args.token);
      if (!student) {
        return { ok: false, message: "اعمل حساب أو سجّل دخول عشان نقاط التحدي تتحفظ لك.", points: 0, rank: 0, studentsTotal: 0 };
      }
      const db = ctx.db<typeof schema>();
      const dayKey = cairoDayKey();
      const prior = await db.select().from(schema.pointEvents)
        .where(eq(schema.pointEvents.studentId, student.id)).limit(2000);
      const already = prior.some((e) => e.kind === "challenge" && e.dayKey === dayKey);
      if (already) {
        const pts = await studentPoints(ctx, student.id);
        const rk = await studentRank(ctx, student.id, pts);
        return {
          ok: true,
          message: "خدت نقاط تحدي النهارده خلاص، تعالى بكره لتحدي جديد بنقاط مضاعفة.",
          points: pts, rank: rk.rank, studentsTotal: rk.studentsTotal,
        };
      }
      await db.insert(schema.pointEvents).values({
        studentId: student.id, kind: "challenge", points: 50,
        detail: "تحدي اليوم — نقاط مضاعفة", dayKey,
      });
      await logActivity(ctx, student.id, "", "challenge",
        "حل تحدي اليوم وخد 50 نقطة مضاعفة");
      const pts = await studentPoints(ctx, student.id);
      const rk = await studentRank(ctx, student.id, pts);
      ctx.invalidateQueries();
      return {
        ok: true,
        message: `🎯 خدت 50 نقطة مضاعفة من تحدي اليوم! نقاطك دلوقتي ${pts} وترتيبك ${rk.rank} من ${rk.studentsTotal}.`,
        points: pts, rank: rk.rank, studentsTotal: rk.studentsTotal,
      };
    },
  }),

  explainMistake: defineAction({
    description: "Explains in simple Egyptian Arabic why the student's answer was wrong and why the correct answer is right.",
    request: z.object({
      question: z.string().trim().min(1).max(1000),
      chosen: z.string().trim().max(500).default(""),
      correct: z.string().trim().max(500).default(""),
      solution: z.string().trim().max(1500).default(""),
    }),
    response: z.object({ ok: z.boolean(), explanation: z.string() }),
    async handler(ctx, args) {
      try {
        const answer = await ctx.inference.complete(
          "طالب في الصف الثالث الإعدادي في مصر غلط في السؤال ده:\n" +
            `السؤال: ${args.question}\n` +
            (args.chosen ? `إجابته: ${args.chosen}\n` : "") +
            (args.correct ? `الإجابة الصح: ${args.correct}\n` : "") +
            (args.solution ? `الحل النموذجي: ${args.solution}\n` : "") +
            "اشرح له بالعربي البسيط القريب من اللهجة المصرية: هو غلط ليه، والصح ليه صح، وازاي يفتكرها في الامتحان. " +
            "خليك مشجع ومختصر في حدود 5 سطور، ومتخترعش معلومة غلط.",
          { schema: z.string(), timeout_secs: 45 },
        );
        return { ok: true, explanation: String(answer).slice(0, 2000) };
      } catch {
        return { ok: false, explanation: "" };
      }
    },
  }),

  // ---- Study rooms ----
  createRoom: defineAction({
    description: "Creates a group study room for one model for a logged-in student (registration required) and returns its join code.",
    request: z.object({
      hostName: nameField,
      roomName: z.string().trim().min(1).max(60),
      subjectId: z.string().min(1).max(30),
      model: z.number().int().min(1).max(15),
      studentToken: z.string().max(200).optional(),
    }),
    response: z.object({ code: z.string(), memberId: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (!SUBJECT_NAMES[args.subjectId]) throw new Error("المادة مش موجودة");
      const student = await studentFromToken(ctx, args.studentToken);
      if (!student) throw new Error("سجّل دخول الأول عشان تعمل غرفة مذاكرة");
      let code = code6();
      for (let i = 0; i < 5; i++) {
        const [dupe] = await db.select().from(schema.rooms)
          .where(eq(schema.rooms.code, code)).limit(1);
        if (!dupe) break;
        code = code6();
      }
      const [room] = await db.insert(schema.rooms).values({
        code, name: args.roomName, subjectId: args.subjectId,
        model: args.model, hostName: args.hostName,
      }).returning();
      if (!room) throw new Error("معرفناش نعمل الغرفة");
      const [member] = await db.insert(schema.roomMembers).values({
        roomId: room.id, name: args.hostName, studentId: student?.id ?? null,
      }).returning();
      await logActivity(ctx, student?.id ?? null, "", "room", `عمل غرفة مذاكرة «${args.roomName}»`);
      ctx.invalidateQueries();
      return { code, memberId: member?.id ?? 0 };
    },
  }),

  joinRoom: defineAction({
    description: "Joins a study room by code; registration (student login) is required.",
    request: z.object({
      code: codeField, name: nameField,
      studentToken: z.string().max(200).optional(),
    }),
    response: z.object({
      ok: z.boolean(), message: z.string(), memberId: z.number(),
      subjectId: z.string(), model: z.number(), roomName: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [room] = await db.select().from(schema.rooms)
        .where(eq(schema.rooms.code, args.code.toUpperCase())).limit(1);
      if (!room) return { ok: false, message: "مفيش غرفة بالكود ده، اتأكد من الكود.", memberId: 0, subjectId: "", model: 0, roomName: "" };
      if (room.status === "closed") return { ok: false, message: "الغرفة دي اتقفلت.", memberId: 0, subjectId: "", model: 0, roomName: "" };
      const student = await studentFromToken(ctx, args.studentToken);
      if (!student) return { ok: false, message: "سجّل دخول الأول عشان تدخل غرفة المذاكرة.", memberId: 0, subjectId: "", model: 0, roomName: "" };
      const [member] = await db.insert(schema.roomMembers).values({
        roomId: room.id, name: args.name, studentId: student?.id ?? null,
      }).returning();
      ctx.invalidateQueries();
      return {
        ok: true, message: `دخلت غرفة «${room.name}» يا ${args.name}!`,
        memberId: member?.id ?? 0, subjectId: room.subjectId,
        model: room.model, roomName: room.name,
      };
    },
  }),

  getRoom: defineAction({
    description: "Returns a study room's members with live progress and recent chat messages.",
    request: z.object({ code: codeField }),
    response: z.object({
      ok: z.boolean(), roomName: z.string(), subjectId: z.string(),
      subjectName: z.string(), model: z.number(), status: z.string(),
      members: z.array(z.object({
        id: z.number(), name: z.string(), right: z.number(),
        done: z.number(), total: z.number(), finished: z.boolean(),
      })),
      messages: z.array(z.object({ id: z.number(), name: z.string(), text: z.string(), at: z.number() })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [room] = await db.select().from(schema.rooms)
        .where(eq(schema.rooms.code, args.code.toUpperCase())).limit(1);
      if (!room) {
        return { ok: false, roomName: "", subjectId: "", subjectName: "", model: 0, status: "", members: [], messages: [] };
      }
      const members = await db.select().from(schema.roomMembers)
        .where(eq(schema.roomMembers.roomId, room.id))
        .orderBy(desc(schema.roomMembers.rightCount), asc(schema.roomMembers.joinedAt)).limit(100);
      const messages = await db.select().from(schema.roomMessages)
        .where(eq(schema.roomMessages.roomId, room.id))
        .orderBy(desc(schema.roomMessages.id)).limit(50);
      return {
        ok: true, roomName: room.name, subjectId: room.subjectId,
        subjectName: SUBJECT_NAMES[room.subjectId] ?? room.subjectId,
        model: room.model, status: room.status,
        members: members.map((m) => ({
          id: m.id, name: m.name, right: m.rightCount,
          done: m.doneCount, total: m.totalCount, finished: m.finished === 1,
        })),
        messages: messages.reverse().map((m) => ({
          id: m.id, name: m.name, text: m.text, at: m.createdAt.getTime(),
        })),
      };
    },
  }),

  updateRoomProgress: defineAction({
    description: "Updates a room member's live solving progress so friends see it.",
    request: z.object({
      code: codeField, memberId: z.number().int().positive(),
      right: z.number().int().min(0).max(200),
      done: z.number().int().min(0).max(200),
      total: z.number().int().min(0).max(200),
      finished: z.boolean(),
      durationSec: z.number().int().min(0).max(86400).default(0),
      solutionsOpened: z.number().int().min(0).max(500).default(0),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [room] = await db.select().from(schema.rooms)
        .where(eq(schema.rooms.code, args.code.toUpperCase())).limit(1);
      if (!room) return { ok: false };
      await db.update(schema.roomMembers).set({
        rightCount: args.right, doneCount: args.done, totalCount: args.total,
        finished: args.finished ? 1 : 0, lastSeen: new Date(),
      }).where(and(
        eq(schema.roomMembers.id, args.memberId),
        eq(schema.roomMembers.roomId, room.id),
      ));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  sendRoomMessage: defineAction({
    description: "Posts a chat message inside a study room.",
    request: z.object({
      code: codeField, memberId: z.number().int().positive(),
      text: z.string().trim().min(1).max(500),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [room] = await db.select().from(schema.rooms)
        .where(eq(schema.rooms.code, args.code.toUpperCase())).limit(1);
      if (!room || room.status === "closed") return { ok: false };
      const [member] = await db.select().from(schema.roomMembers)
        .where(and(eq(schema.roomMembers.id, args.memberId), eq(schema.roomMembers.roomId, room.id)))
        .limit(1);
      if (!member) return { ok: false };
      await db.insert(schema.roomMessages).values({
        roomId: room.id, name: member.name, text: args.text,
      });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ---- Teams ----
  createTeam: defineAction({
    description: "Creates a student team with an invite code for a logged-in student (registration required); the creator becomes the team admin (أدمن التيم).",
    request: z.object({
      teamName: z.string().trim().min(1).max(50),
      ownerName: nameField,
      logoEmoji: z.string().trim().max(8).default("🏆"),
      logoColor: z.string().trim().max(20).default("#12306b"),
      studentToken: z.string().max(200).optional(),
    }),
    response: z.object({ code: z.string(), memberId: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const student = await studentFromToken(ctx, args.studentToken);
      if (!student) throw new Error("سجّل دخول الأول عشان تعمل تيم");
      let code = code6();
      for (let i = 0; i < 5; i++) {
        const [dupe] = await db.select().from(schema.teams)
          .where(eq(schema.teams.code, code)).limit(1);
        if (!dupe) break;
        code = code6();
      }
      const [team] = await db.insert(schema.teams).values({
        code, name: args.teamName, ownerName: args.ownerName,
        logoEmoji: args.logoEmoji || "🏆", logoColor: args.logoColor || "#12306b",
      }).returning();
      if (!team) throw new Error("معرفناش نعمل التيم");
      const [member] = await db.insert(schema.teamMembers).values({
        teamId: team.id, name: args.ownerName,
        studentId: student?.id ?? null, isCaptain: 1,
      }).returning();
      await logActivity(ctx, student?.id ?? null, "", "team", `عمل تيم «${args.teamName}» وبقى أدمن التيم`);
      ctx.invalidateQueries();
      return { code, memberId: member?.id ?? 0 };
    },
  }),

  joinTeam: defineAction({
    description: "Joins a team by its invite code; registration (student login) is required.",
    request: z.object({
      code: codeField, name: nameField,
      studentToken: z.string().max(200).optional(),
    }),
    response: z.object({ ok: z.boolean(), message: z.string(), memberId: z.number(), teamName: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [team] = await db.select().from(schema.teams)
        .where(eq(schema.teams.code, args.code.toUpperCase())).limit(1);
      if (!team) return { ok: false, message: "مفيش تيم بالكود ده، اتأكد من الكود.", memberId: 0, teamName: "" };
      const student = await studentFromToken(ctx, args.studentToken);
      if (!student) return { ok: false, message: "سجّل دخول الأول عشان تنضم للتيم وتفضل فيه على أي جهاز.", memberId: 0, teamName: "" };
      const members = await db.select().from(schema.teamMembers)
        .where(eq(schema.teamMembers.teamId, team.id)).limit(200);
      const existing = members.find((m) =>
        (student && m.studentId === student.id) || m.name === args.name);
      if (existing) {
        return { ok: true, message: `انت أصلاً في تيم «${team.name}» يا ${args.name}!`, memberId: existing.id, teamName: team.name };
      }
      const [member] = await db.insert(schema.teamMembers).values({
        teamId: team.id, name: args.name, studentId: student?.id ?? null, isCaptain: 0,
      }).returning();
      await logActivity(ctx, student?.id ?? null, "", "team", `انضم لتيم «${team.name}»`);
      ctx.invalidateQueries();
      return { ok: true, message: `انضميت لتيم «${team.name}» يا ${args.name}!`, memberId: member?.id ?? 0, teamName: team.name };
    },
  }),

  getTeam: defineAction({
    description: "Returns a team's members, points, logo and recent chat.",
    request: z.object({ code: codeField }),
    response: z.object({
      ok: z.boolean(), name: z.string(), logoEmoji: z.string(),
      logoColor: z.string(), logoUrl: z.string().nullable(),
      points: z.number(), weekPoints: z.number(),
      members: z.array(z.object({ id: z.number(), name: z.string(), isAdmin: z.boolean() })),
      messages: z.array(z.object({ id: z.number(), name: z.string(), text: z.string(), at: z.number() })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [team] = await db.select().from(schema.teams)
        .where(eq(schema.teams.code, args.code.toUpperCase())).limit(1);
      if (!team) {
        return { ok: false, name: "", logoEmoji: "", logoColor: "", logoUrl: null, points: 0, weekPoints: 0, members: [], messages: [] };
      }
      const members = await db.select().from(schema.teamMembers)
        .where(eq(schema.teamMembers.teamId, team.id))
        .orderBy(desc(schema.teamMembers.isCaptain), asc(schema.teamMembers.joinedAt)).limit(200);
      const mine = await db.select().from(schema.results)
        .where(eq(schema.results.teamId, team.id)).limit(1000);
      const weekAgo = Date.now() - 7 * 86400000;
      const messages = await db.select().from(schema.teamMessages)
        .where(eq(schema.teamMessages.teamId, team.id))
        .orderBy(desc(schema.teamMessages.id)).limit(50);
      return {
        ok: true, name: team.name, logoEmoji: team.logoEmoji, logoColor: team.logoColor,
        logoUrl: team.logoBlobKey ? await ctx.blobs.getUrl(team.logoBlobKey, { public: true }) : null,
        points: mine.reduce((a, r) => a + r.pct, 0),
        weekPoints: mine.filter((r) => r.createdAt.getTime() >= weekAgo).reduce((a, r) => a + r.pct, 0),
        members: members.map((m) => ({ id: m.id, name: m.name, isAdmin: m.isCaptain === 1 })),
        messages: messages.reverse().map((m) => ({ id: m.id, name: m.name, text: m.text, at: m.createdAt.getTime() })),
      };
    },
  }),

  sendTeamMessage: defineAction({
    description: "Posts a chat message inside a team.",
    request: z.object({
      code: codeField, memberId: z.number().int().positive(),
      text: z.string().trim().min(1).max(500),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [team] = await db.select().from(schema.teams)
        .where(eq(schema.teams.code, args.code.toUpperCase())).limit(1);
      if (!team) return { ok: false };
      const [member] = await db.select().from(schema.teamMembers)
        .where(and(eq(schema.teamMembers.id, args.memberId), eq(schema.teamMembers.teamId, team.id)))
        .limit(1);
      if (!member) return { ok: false };
      await db.insert(schema.teamMessages).values({
        teamId: team.id, name: member.name, text: args.text,
      });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  captainTeam: defineAction({
    description: "Team-admin-only management (أدمن التيم بس): rename, change logo emoji/color, upload logo image, remove a member, or delete the team. Only the team admin can delete the team.",
    request: z.object({
      code: codeField, memberId: z.number().int().positive(),
      action: z.enum(["rename", "logo", "logoImage", "removeMember", "deleteTeam"]),
      name: z.string().trim().max(50).optional(),
      logoEmoji: z.string().trim().max(8).optional(),
      logoColor: z.string().trim().max(20).optional(),
      targetMemberId: z.number().int().positive().optional(),
      imageBase64: z.string().max(3000000).optional(),
      imageMime: z.string().max(40).optional(),
    }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [team] = await db.select().from(schema.teams)
        .where(eq(schema.teams.code, args.code.toUpperCase())).limit(1);
      if (!team) return { ok: false, message: "التيم مش موجود." };
      const [member] = await db.select().from(schema.teamMembers)
        .where(and(eq(schema.teamMembers.id, args.memberId), eq(schema.teamMembers.teamId, team.id)))
        .limit(1);
      if (!member || member.isCaptain !== 1) {
        return { ok: false, message: "دي صلاحية أدمن التيم بس، وحذف التيم للأدمن بس." };
      }
      if (args.action === "rename" && args.name) {
        await db.update(schema.teams).set({ name: args.name }).where(eq(schema.teams.id, team.id));
      } else if (args.action === "logo") {
        await db.update(schema.teams).set({
          logoEmoji: args.logoEmoji || team.logoEmoji,
          logoColor: args.logoColor || team.logoColor,
        }).where(eq(schema.teams.id, team.id));
      } else if (args.action === "logoImage" && args.imageBase64) {
        const mime = args.imageMime && args.imageMime.startsWith("image/") ? args.imageMime : "image/png";
        const bytes = Uint8Array.from(atob(args.imageBase64), (c) => c.charCodeAt(0));
        const key = `team-logo-${team.id}-${Date.now()}`;
        await ctx.blobs.put(key, bytes, { contentType: mime, public: true });
        await db.update(schema.teams).set({ logoBlobKey: key }).where(eq(schema.teams.id, team.id));
      } else if (args.action === "removeMember" && args.targetMemberId) {
        if (args.targetMemberId === member.id) return { ok: false, message: "الأدمن مينفعش يشيل نفسه، استخدم زرار الخروج من التيم." };
        await db.delete(schema.teamMembers).where(and(
          eq(schema.teamMembers.id, args.targetMemberId),
          eq(schema.teamMembers.teamId, team.id),
        ));
      } else if (args.action === "deleteTeam") {
        await db.delete(schema.teamMembers).where(eq(schema.teamMembers.teamId, team.id));
        await db.delete(schema.teamMessages).where(eq(schema.teamMessages.teamId, team.id));
        await db.delete(schema.teams).where(eq(schema.teams.id, team.id));
      }
      ctx.invalidateQueries();
      return { ok: true, message: "اتنفذ يا أدمن!" };
    },
  }),

  // ---- Teacher assignments ----
  createAssignment: defineAction({
    description: "Teacher mode: creates an assignment (one model) with a code to send to students.",
    request: z.object({
      teacherName: nameField,
      title: z.string().trim().max(80).default(""),
      subjectId: z.string().min(1).max(30),
      model: z.number().int().min(1).max(15),
    }),
    response: z.object({ code: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (!SUBJECT_NAMES[args.subjectId]) throw new Error("المادة مش موجودة");
      let code = code6();
      for (let i = 0; i < 5; i++) {
        const [dupe] = await db.select().from(schema.assignments)
          .where(eq(schema.assignments.code, code)).limit(1);
        if (!dupe) break;
        code = code6();
      }
      await db.insert(schema.assignments).values({
        code, teacherName: args.teacherName, title: args.title,
        subjectId: args.subjectId, model: args.model,
      });
      ctx.invalidateQueries();
      return { code };
    },
  }),

  getAssignment: defineAction({
    description: "Returns a teacher assignment and its student submissions.",
    request: z.object({ code: codeField }),
    response: z.object({
      ok: z.boolean(), teacherName: z.string(), title: z.string(),
      subjectId: z.string(), subjectName: z.string(), model: z.number(),
      submissions: z.array(z.object({
        id: z.number(), name: z.string(), right: z.number(),
        total: z.number(), pct: z.number(), at: z.number(),
      })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [a] = await db.select().from(schema.assignments)
        .where(eq(schema.assignments.code, args.code.toUpperCase())).limit(1);
      if (!a) {
        return { ok: false, teacherName: "", title: "", subjectId: "", subjectName: "", model: 0, submissions: [] };
      }
      const subs = await db.select().from(schema.assignmentSubmissions)
        .where(eq(schema.assignmentSubmissions.assignmentId, a.id))
        .orderBy(desc(schema.assignmentSubmissions.pct), asc(schema.assignmentSubmissions.createdAt))
        .limit(200);
      return {
        ok: true, teacherName: a.teacherName, title: a.title,
        subjectId: a.subjectId, subjectName: SUBJECT_NAMES[a.subjectId] ?? a.subjectId,
        model: a.model,
        submissions: subs.map((s) => ({
          id: s.id, name: s.name, right: s.rightCount,
          total: s.totalCount, pct: s.pct, at: s.createdAt.getTime(),
        })),
      };
    },
  }),

  submitAssignment: defineAction({
    description: "Records a student's finished model as a submission to a teacher assignment.",
    request: z.object({
      code: codeField, name: nameField,
      right: z.number().int().min(0).max(200),
      done: z.number().int().min(0).max(200),
      total: z.number().int().min(1).max(200),
    }),
    response: z.object({ ok: z.boolean(), pct: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [a] = await db.select().from(schema.assignments)
        .where(eq(schema.assignments.code, args.code.toUpperCase())).limit(1);
      if (!a) return { ok: false, pct: 0 };
      const total = Math.max(1, args.total);
      const right = Math.min(args.right, total);
      const pct = Math.round((right * 100) / total);
      await db.insert(schema.assignmentSubmissions).values({
        assignmentId: a.id, name: args.name, rightCount: right,
        doneCount: Math.min(args.done, total), totalCount: total, pct,
      });
      ctx.invalidateQueries();
      return { ok: true, pct };
    },
  }),

  // ---- Live broadcast ----
  createLive: defineAction({
    description: "Admin starts a live model-solving broadcast and gets a join code.",
    request: z.object({
      adminToken: z.string().max(200),
      subjectId: z.string().min(1).max(30),
      model: z.number().int().min(1).max(15),
    }),
    response: z.object({ ok: z.boolean(), code: z.string(), message: z.string() }),
    async handler(ctx, args) {
      if (!(await isAdmin(ctx, args.adminToken))) {
        return { ok: false, code: "", message: "البث المباشر من لوحة تحكم عبدالعزيز بس." };
      }
      const db = ctx.db<typeof schema>();
      if (!SUBJECT_NAMES[args.subjectId]) throw new Error("المادة مش موجودة");
      let code = code6();
      for (let i = 0; i < 5; i++) {
        const [dupe] = await db.select().from(schema.liveSessions)
          .where(eq(schema.liveSessions.code, code)).limit(1);
        if (!dupe) break;
        code = code6();
      }
      await db.insert(schema.liveSessions).values({
        code, subjectId: args.subjectId, model: args.model,
      });
      ctx.invalidateQueries();
      return { ok: true, code, message: `البث اتعمل! ابعت الكود ${code} للطلبة.` };
    },
  }),

  joinLive: defineAction({
    description: "Joins a live broadcast by code.",
    request: z.object({ code: codeField, name: nameField, teamCode: z.string().trim().max(12).optional() }),
    response: z.object({ ok: z.boolean(), message: z.string(), participantId: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [s] = await db.select().from(schema.liveSessions)
        .where(eq(schema.liveSessions.code, args.code.toUpperCase())).limit(1);
      if (!s) return { ok: false, message: "مفيش بث بالكود ده.", participantId: 0 };
      if (s.state === "ended") return { ok: false, message: "البث ده خلص خلاص.", participantId: 0 };
      const teamCode = (args.teamCode ?? "").toUpperCase();
      if (s.teamACode && teamCode !== s.teamACode && teamCode !== s.teamBCode) {
        return { ok: false, message: "دي مباراة بين تيمين، اختار تيمك الأول.", participantId: 0 };
      }
      const [p] = await db.insert(schema.liveParticipants).values({
        sessionId: s.id, name: args.name, teamCode,
      }).returning();
      ctx.invalidateQueries();
      return { ok: true, message: `دخلت البث يا ${args.name}!`, participantId: p?.id ?? 0 };
    },
  }),

  getLive: defineAction({
    description: "Returns live broadcast state, current question index, answer counts and top participants.",
    request: z.object({
      code: codeField,
      participantId: z.number().int().positive().optional(),
    }),
    response: z.object({
      ok: z.boolean(), subjectId: z.string(), subjectName: z.string(),
      model: z.number(), qIndex: z.number(), qTotal: z.number(),
      state: z.string(), participants: z.number(),
      counts: z.array(z.number()), myChoice: z.number(),
      correctChoice: z.number(),
      top: z.array(z.object({ name: z.string(), score: z.number() })),
      teamACode: z.string(), teamBCode: z.string(),
      teamAName: z.string(), teamBName: z.string(),
      teamAScore: z.number(), teamBScore: z.number(),
    }),
    async handler(ctx, args) {
      const empty = {
        ok: false, subjectId: "", subjectName: "", model: 0, qIndex: 0,
        qTotal: 0, state: "", participants: 0, counts: [], myChoice: -1,
        correctChoice: -1, top: [],
        teamACode: "", teamBCode: "", teamAName: "", teamBName: "",
        teamAScore: 0, teamBScore: 0,
      };
      const db = ctx.db<typeof schema>();
      const [s] = await db.select().from(schema.liveSessions)
        .where(eq(schema.liveSessions.code, args.code.toUpperCase())).limit(1);
      if (!s) return empty;
      const key = MCQ_KEY[s.subjectId]?.[s.model - 1] ?? [];
      const parts = await db.select().from(schema.liveParticipants)
        .where(eq(schema.liveParticipants.sessionId, s.id)).limit(500);
      const answers = await db.select().from(schema.liveAnswers)
        .where(eq(schema.liveAnswers.sessionId, s.id)).limit(5000);
      const counts = [0, 0, 0, 0, 0];
      let myChoice = -1;
      for (const a of answers) {
        if (a.qIndex === s.qIndex && a.choice >= 0 && a.choice < counts.length) {
          counts[a.choice] = (counts[a.choice] ?? 0) + 1;
        }
        if (args.participantId && a.participantId === args.participantId && a.qIndex === s.qIndex) {
          myChoice = a.choice;
        }
      }
      const scoreBy = new Map<number, number>();
      for (const a of answers) {
        if (a.correct === 1) scoreBy.set(a.participantId, (scoreBy.get(a.participantId) ?? 0) + 1);
      }
      const top = parts
        .map((p) => ({ name: p.name, score: scoreBy.get(p.id) ?? 0 }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);
      let teamAName = "", teamBName = "", teamAScore = 0, teamBScore = 0;
      if (s.teamACode) {
        const [ta] = await db.select().from(schema.teams)
          .where(eq(schema.teams.code, s.teamACode)).limit(1);
        const [tb] = await db.select().from(schema.teams)
          .where(eq(schema.teams.code, s.teamBCode)).limit(1);
        teamAName = ta?.name ?? s.teamACode;
        teamBName = tb?.name ?? s.teamBCode;
        const teamOf = new Map(parts.map((p) => [p.id, p.teamCode]));
        for (const a of answers) {
          if (a.correct !== 1) continue;
          if (teamOf.get(a.participantId) === s.teamACode) teamAScore++;
          else if (teamOf.get(a.participantId) === s.teamBCode) teamBScore++;
        }
      }
      return {
        ok: true, subjectId: s.subjectId,
        subjectName: SUBJECT_NAMES[s.subjectId] ?? s.subjectId,
        model: s.model, qIndex: s.qIndex, qTotal: key.length,
        state: s.state, participants: parts.length,
        counts, myChoice,
        correctChoice: s.state === "reveal" || s.state === "ended" ? (key[s.qIndex] ?? -1) : -1,
        top,
        teamACode: s.teamACode, teamBCode: s.teamBCode,
        teamAName, teamBName, teamAScore, teamBScore,
      };
    },
  }),

  answerLive: defineAction({
    description: "Answers the current live broadcast question (graded on the server).",
    request: z.object({
      code: codeField, participantId: z.number().int().positive(),
      qIndex: z.number().int().min(0).max(200),
      choice: z.number().int().min(0).max(9),
    }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [s] = await db.select().from(schema.liveSessions)
        .where(eq(schema.liveSessions.code, args.code.toUpperCase())).limit(1);
      if (!s || s.state !== "question" || s.qIndex !== args.qIndex) {
        return { ok: false, message: "السؤال ده مش شغال دلوقتي." };
      }
      const existing = await db.select().from(schema.liveAnswers).where(and(
        eq(schema.liveAnswers.sessionId, s.id),
        eq(schema.liveAnswers.participantId, args.participantId),
        eq(schema.liveAnswers.qIndex, args.qIndex),
      )).limit(1);
      if (existing.length) return { ok: false, message: "جاوبت على السؤال ده خلاص." };
      const correct = (MCQ_KEY[s.subjectId]?.[s.model - 1]?.[args.qIndex] ?? -1) === args.choice ? 1 : 0;
      await db.insert(schema.liveAnswers).values({
        sessionId: s.id, participantId: args.participantId,
        qIndex: args.qIndex, choice: args.choice, correct,
      });
      ctx.invalidateQueries();
      return { ok: true, message: "اتسجلت إجابتك!" };
    },
  }),

  controlLive: defineAction({
    description: "Admin controls a live broadcast: start, reveal answer, next question, or end.",
    request: z.object({
      adminToken: z.string().max(200), code: codeField,
      action: z.enum(["start", "reveal", "next", "end"]),
    }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      if (!(await isAdmin(ctx, args.adminToken))) {
        return { ok: false, message: "دي صلاحية عبدالعزيز بس." };
      }
      const db = ctx.db<typeof schema>();
      const [s] = await db.select().from(schema.liveSessions)
        .where(eq(schema.liveSessions.code, args.code.toUpperCase())).limit(1);
      if (!s) return { ok: false, message: "البث مش موجود." };
      const qTotal = MCQ_KEY[s.subjectId]?.[s.model - 1]?.length ?? 0;
      if (args.action === "start") {
        await db.update(schema.liveSessions).set({ state: "question", qIndex: 0 })
          .where(eq(schema.liveSessions.id, s.id));
      } else if (args.action === "reveal") {
        await db.update(schema.liveSessions).set({ state: "reveal" })
          .where(eq(schema.liveSessions.id, s.id));
      } else if (args.action === "next") {
        if (s.qIndex + 1 >= qTotal) {
          await db.update(schema.liveSessions).set({ state: "ended" })
            .where(eq(schema.liveSessions.id, s.id));
        } else {
          await db.update(schema.liveSessions)
            .set({ state: "question", qIndex: s.qIndex + 1 })
            .where(eq(schema.liveSessions.id, s.id));
        }
      } else {
        await db.update(schema.liveSessions).set({ state: "ended" })
          .where(eq(schema.liveSessions.id, s.id));
      }
      ctx.invalidateQueries();
      return { ok: true, message: "تمام!" };
    },
  }),

  createMatch: defineAction({
    description: "Creates a live match between two teams on one model; returns join code and host token.",
    request: z.object({
      teamACode: codeField, teamBCode: codeField,
      subjectId: z.string().min(1).max(30),
      model: z.number().int().min(1).max(15),
    }),
    response: z.object({ ok: z.boolean(), code: z.string(), hostToken: z.string(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const a = args.teamACode.toUpperCase(), b = args.teamBCode.toUpperCase();
      if (a === b) return { ok: false, code: "", hostToken: "", message: "اختار تيمين مختلفين." };
      const [ta] = await db.select().from(schema.teams).where(eq(schema.teams.code, a)).limit(1);
      const [tb] = await db.select().from(schema.teams).where(eq(schema.teams.code, b)).limit(1);
      if (!ta || !tb) return { ok: false, code: "", hostToken: "", message: "اتأكد من كود التيمين." };
      if (!SUBJECT_NAMES[args.subjectId]) throw new Error("المادة مش موجودة");
      let code = code6();
      for (let i = 0; i < 5; i++) {
        const [dupe] = await db.select().from(schema.liveSessions)
          .where(eq(schema.liveSessions.code, code)).limit(1);
        if (!dupe) break;
        code = code6();
      }
      const hostToken = token();
      await db.insert(schema.liveSessions).values({
        code, subjectId: args.subjectId, model: args.model,
        teamACode: a, teamBCode: b, hostToken,
      });
      ctx.invalidateQueries();
      return { ok: true, code, hostToken, message: `المباراة اتعملت بين «${ta.name}» و«${tb.name}»! كود الدخول ${code}` };
    },
  }),

  controlMatch: defineAction({
    description: "Match host controls a team match: start, reveal, next, or end (host token or admin).",
    request: z.object({
      hostToken: z.string().max(200).optional(),
      adminToken: z.string().max(200).optional(),
      code: codeField,
      action: z.enum(["start", "reveal", "next", "end"]),
    }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [s] = await db.select().from(schema.liveSessions)
        .where(eq(schema.liveSessions.code, args.code.toUpperCase())).limit(1);
      if (!s) return { ok: false, message: "المباراة مش موجودة." };
      const allowed = (args.hostToken && s.hostToken && args.hostToken === s.hostToken)
        || (await isAdmin(ctx, args.adminToken));
      if (!allowed) return { ok: false, message: "دي صلاحية منظم المباراة بس." };
      const qTotal = MCQ_KEY[s.subjectId]?.[s.model - 1]?.length ?? 0;
      if (args.action === "start") {
        await db.update(schema.liveSessions).set({ state: "question", qIndex: 0 })
          .where(eq(schema.liveSessions.id, s.id));
      } else if (args.action === "reveal") {
        await db.update(schema.liveSessions).set({ state: "reveal" })
          .where(eq(schema.liveSessions.id, s.id));
      } else if (args.action === "next") {
        if (s.qIndex + 1 >= qTotal) {
          await db.update(schema.liveSessions).set({ state: "ended" })
            .where(eq(schema.liveSessions.id, s.id));
        } else {
          await db.update(schema.liveSessions)
            .set({ state: "question", qIndex: s.qIndex + 1 })
            .where(eq(schema.liveSessions.id, s.id));
        }
      } else {
        await db.update(schema.liveSessions).set({ state: "ended" })
          .where(eq(schema.liveSessions.id, s.id));
      }
      ctx.invalidateQueries();
      return { ok: true, message: "تمام!" };
    },
  }),

  // ---- Admin ----
  adminLogin: defineAction({
    description: "Logs the site owner into the admin dashboard.",
    request: z.object({
      username: z.string().trim().min(1).max(40),
      password: z.string().min(1).max(80),
    }),
    response: z.object({ ok: z.boolean(), token: z.string(), message: z.string() }),
    async handler(ctx, args) {
      const expectedHash = ADMIN_USERNAME && ADMIN_PASSWORD
        ? await sha256(ADMIN_USERNAME + ":" + ADMIN_PASSWORD)
        : "";
      const hash = await sha256(args.username + ":" + args.password);
      if (!expectedHash || hash !== expectedHash) {
        return { ok: false, token: "", message: "اليوزر أو الباسورد غلط." };
      }
      const db = ctx.db<typeof schema>();
      const tok = token();
      await db.insert(schema.adminSessions).values({ token: tok });
      return { ok: true, token: tok, message: "أهلاً بيك يا عبدالعزيز!" };
    },
  }),

  adminData: defineAction({
    description: "Admin dashboard data: counts, recent results, monthly top, rooms, teams, assignments and live sessions.",
    request: z.object({ adminToken: z.string().max(200) }),
    response: z.object({
      ok: z.boolean(),
      students: z.number(), results: z.number(), rooms: z.number(),
      teams: z.number(), visitors: z.number(),
      ratingAvg: z.number(), ratingCount: z.number(),
      monthly: z.array(resultRow),
      recent: z.array(resultRow),
      roomList: z.array(z.object({
        code: z.string(), name: z.string(), subjectName: z.string(),
        model: z.number(), hostName: z.string(), status: z.string(), members: z.number(),
      })),
      teamList: z.array(z.object({
        code: z.string(), name: z.string(), logoEmoji: z.string(),
        logoColor: z.string(), members: z.number(), weekPoints: z.number(),
      })),
      assignmentList: z.array(z.object({
        code: z.string(), teacherName: z.string(), subjectName: z.string(),
        model: z.number(), submissions: z.number(),
      })),
      liveList: z.array(z.object({
        code: z.string(), subjectName: z.string(), model: z.number(), state: z.string(),
      })),
    }),
    async handler(ctx, args) {
      const empty = {
        ok: false, students: 0, results: 0, rooms: 0, teams: 0, visitors: 0,
        ratingAvg: 0, ratingCount: 0, monthly: [], recent: [],
        roomList: [], teamList: [], assignmentList: [], liveList: [],
      };
      if (!(await isAdmin(ctx, args.adminToken))) return empty;
      const db = ctx.db<typeof schema>();
      const board = await boardData(ctx);
      const studentRows = await db.select().from(schema.students).limit(100000);
      const recent = await db.select().from(schema.results)
        .orderBy(desc(schema.results.createdAt)).limit(30);
      const roomRows = await db.select().from(schema.rooms)
        .orderBy(desc(schema.rooms.createdAt)).limit(50);
      const memberRows = await db.select().from(schema.roomMembers).limit(5000);
      const assignmentRows = await db.select().from(schema.assignments)
        .orderBy(desc(schema.assignments.createdAt)).limit(50);
      const subRows = await db.select().from(schema.assignmentSubmissions).limit(10000);
      const liveRows = await db.select().from(schema.liveSessions)
        .orderBy(desc(schema.liveSessions.createdAt)).limit(20);
      return {
        ok: true,
        students: studentRows.length,
        results: board.totalResults,
        rooms: roomRows.length,
        teams: board.teams.length,
        visitors: board.visitors,
        ratingAvg: board.ratingAvg,
        ratingCount: board.ratingCount,
        monthly: board.monthly,
        recent: recent.map(mapResult),
        roomList: roomRows.map((r) => ({
          code: r.code, name: r.name,
          subjectName: SUBJECT_NAMES[r.subjectId] ?? r.subjectId,
          model: r.model, hostName: r.hostName, status: r.status,
          members: memberRows.filter((m) => m.roomId === r.id).length,
        })),
        teamList: board.teams.map((t) => ({
          code: t.code, name: t.name, logoEmoji: t.logoEmoji,
          logoColor: t.logoColor, members: t.members, weekPoints: t.weekPoints,
        })),
        assignmentList: assignmentRows.map((a) => ({
          code: a.code, teacherName: a.teacherName,
          subjectName: SUBJECT_NAMES[a.subjectId] ?? a.subjectId,
          model: a.model,
          submissions: subRows.filter((s) => s.assignmentId === a.id).length,
        })),
        liveList: liveRows.map((l) => ({
          code: l.code, subjectName: SUBJECT_NAMES[l.subjectId] ?? l.subjectId,
          model: l.model, state: l.state,
        })),
      };
    },
  }),

  adminManage: defineAction({
    description: "Admin management: delete a result, close or delete a room, delete a team, or end a live session.",
    request: z.object({
      adminToken: z.string().max(200),
      action: z.enum(["deleteResult", "closeRoom", "deleteRoom", "deleteTeam", "endLive"]),
      id: z.number().int().positive().optional(),
      code: z.string().trim().max(12).optional(),
    }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      if (!(await isAdmin(ctx, args.adminToken))) {
        return { ok: false, message: "دي صلاحية عبدالعزيز بس." };
      }
      const db = ctx.db<typeof schema>();
      const code = (args.code ?? "").toUpperCase();
      if (args.action === "deleteResult" && args.id) {
        await db.delete(schema.results).where(eq(schema.results.id, args.id));
      } else if (args.action === "closeRoom" && code) {
        await db.update(schema.rooms).set({ status: "closed" })
          .where(eq(schema.rooms.code, code));
      } else if (args.action === "deleteRoom" && code) {
        const [room] = await db.select().from(schema.rooms)
          .where(eq(schema.rooms.code, code)).limit(1);
        if (room) {
          await db.delete(schema.roomMembers).where(eq(schema.roomMembers.roomId, room.id));
          await db.delete(schema.roomMessages).where(eq(schema.roomMessages.roomId, room.id));
          await db.delete(schema.rooms).where(eq(schema.rooms.id, room.id));
        }
      } else if (args.action === "deleteTeam" && code) {
        const [team] = await db.select().from(schema.teams)
          .where(eq(schema.teams.code, code)).limit(1);
        if (team) {
          await db.delete(schema.teamMembers).where(eq(schema.teamMembers.teamId, team.id));
          await db.delete(schema.teamMessages).where(eq(schema.teamMessages.teamId, team.id));
          await db.delete(schema.teams).where(eq(schema.teams.id, team.id));
        }
      } else if (args.action === "endLive" && code) {
        await db.update(schema.liveSessions).set({ state: "ended" })
          .where(eq(schema.liveSessions.code, code));
      }
      ctx.invalidateQueries();
      return { ok: true, message: "اتنفذ!" };
    },
  }),

  getEducationNews: defineAction({
    description: "Latest real education/exam news for prep-3 students from web search, with source links.",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      items: z.array(z.object({
        title: z.string(), url: z.string(), source: z.string(),
        snippet: z.string(), publishedAt: z.string(),
      })),
    }),
    async handler(ctx) {
      try {
        const res = await ctx.tool.web_search(
          "امتحانات الشهادة الإعدادية 2027 وزارة التربية والتعليم جدول ضوابط",
        );
        const content = res.content as unknown as {
          results?: { title: string; url: string | null; source: string | null; snippet: string | null; published_at: string | null }[];
        };
        const items = (content?.results ?? [])
          .filter((r) => r.url && r.title)
          .slice(0, 8)
          .map((r) => ({
            title: r.title,
            url: r.url ?? "",
            source: r.source ?? "",
            snippet: (r.snippet ?? "").replace(/\s+/g, " ").slice(0, 220),
            publishedAt: r.published_at ?? "",
          }));
        return { ok: items.length > 0, items };
      } catch {
        return { ok: false, items: [] };
      }
    },
  }),

  askAssistantAI: defineAction({
    description: "AI study assistant answering a prep-3 student's question in simple Egyptian Arabic.",
    request: z.object({ question: z.string().trim().min(2).max(500) }),
    response: z.object({ ok: z.boolean(), answer: z.string() }),
    async handler(ctx, args) {
      try {
        const answer = await ctx.inference.complete(
          `طالب في الصف الثالث الإعدادي في مصر (الترم الأول 2026/2027) بيسأل: «${args.question}»\n` +
            "جاوب بالعربية البسيطة القريبة من اللهجة المصرية، شرح واضح خطوة خطوة لو السؤال مسألة، " +
            "وخليك في حدود منهج تالتة إعدادي. لو السؤال بره المنهج أو مش واضح، قول كده بلطف واطلب توضيح. " +
            "متخترعش أرقام أو قوانين غلط، ولو مش متأكد قول إنك مش متأكد.",
          { schema: z.string(), timeout_secs: 60 },
        );
        return { ok: true, answer: String(answer).slice(0, 4000) };
      } catch {
        return {
          ok: false,
          answer: "المساعد الذكي مش متاح دلوقتي، جرّب زرار «اسأل» العادي وهيدور لك في أسئلة وحلول الموقع نفسه.",
        };
      }
    },
  }),
} satisfies ActionsModule;
