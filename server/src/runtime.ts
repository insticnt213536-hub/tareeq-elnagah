// Railway runtime services: SQLite on the mounted volume, uploaded images
// beside it, optional OpenAI inference, and education-news search through
// the public Google News RSS feed.
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import * as schema from "./schema";
import type { Ctx } from "./sdk";

const projectRoot = resolve(import.meta.dir, "../..");
export const dataDir = resolve(
  process.env.DATA_DIR?.trim() || join(projectRoot, "data"),
);
export const databasePath = resolve(
  process.env.DATABASE_PATH?.trim() || join(dataDir, "app.db"),
);
export const blobsDir = join(dataDir, "blobs");

await mkdir(dirname(databasePath), { recursive: true });
await mkdir(blobsDir, { recursive: true });

const sqlite = new Database(databasePath, { create: true });
sqlite.exec("PRAGMA journal_mode = WAL;");
sqlite.exec("PRAGMA foreign_keys = ON;");
sqlite.exec("PRAGMA busy_timeout = 5000;");

async function applyMigrations() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _railway_migrations (
      name TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);
  const applied = new Set(
    sqlite
      .query<{ name: string }, []>("SELECT name FROM _railway_migrations")
      .all()
      .map((row) => row.name),
  );
  const migrationsDir = join(projectRoot, "drizzle");
  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(join(migrationsDir, file), "utf8");
    const statements = sql
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter(Boolean);
    const run = sqlite.transaction(() => {
      for (const statement of statements) sqlite.exec(statement);
      sqlite
        .query("INSERT INTO _railway_migrations (name, applied_at) VALUES (?, ?)")
        .run(file, Date.now());
    });
    run();
    console.log(`Applied migration ${file}`);
  }
}

await applyMigrations();

const db = drizzle(sqlite, { schema });

function safeBlobKey(key: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/.test(key) || key.includes("..")) {
    throw new Error("Invalid blob key");
  }
  return key;
}

function blobPaths(key: string) {
  const safe = safeBlobKey(key);
  return {
    data: join(blobsDir, safe),
    meta: join(blobsDir, `${safe}.meta.json`),
  };
}

export async function readBlob(key: string) {
  const paths = blobPaths(key);
  if (!existsSync(paths.data)) return null;
  const bytes = await readFile(paths.data);
  let contentType = "application/octet-stream";
  try {
    const meta = JSON.parse(await readFile(paths.meta, "utf8")) as {
      contentType?: string;
    };
    if (meta.contentType) contentType = meta.contentType;
  } catch {
    // Older or manually copied blobs still serve with a safe generic type;
    // the upload actions validate image bytes before storing them.
  }
  return { bytes, contentType };
}

async function completeWithOpenAI(
  prompt: string,
  options: { schema: unknown; timeout_secs?: number },
): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.OPENAI_MODEL?.trim();
  if (!apiKey || !model) {
    throw new Error("AI is not configured on this deployment");
  }

  const timeoutMs = Math.max(5, Math.min(options.timeout_secs ?? 45, 90)) * 1000;
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.3,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`AI provider returned ${response.status}`);
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const answer = payload.choices?.[0]?.message?.content?.trim();
  if (!answer) throw new Error("AI provider returned an empty answer");
  return answer;
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function xmlTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match?.[1] ? decodeXml(match[1]) : "";
}

let newsCache: { at: number; value: Awaited<ReturnType<Ctx["tool"]["web_search"]>> } | null =
  null;

async function searchEducationNews(query: string) {
  if (newsCache && Date.now() - newsCache.at < 30 * 60 * 1000) {
    return newsCache.value;
  }
  const params = new URLSearchParams({
    q: query,
    hl: "ar",
    gl: "EG",
    ceid: "EG:ar",
  });
  const response = await fetch(
    `https://news.google.com/rss/search?${params.toString()}`,
    {
      headers: { "User-Agent": "Mozilla/5.0 TareeqElNagah/1.0" },
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!response.ok) throw new Error(`News feed returned ${response.status}`);
  const xml = await response.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)]
    .slice(0, 8)
    .map((match) => {
      const block = match[1] ?? "";
      return {
        title: xmlTag(block, "title"),
        url: xmlTag(block, "link") || null,
        source: xmlTag(block, "source") || null,
        snippet: xmlTag(block, "description") || null,
        published_at: xmlTag(block, "pubDate") || null,
      };
    })
    .filter((item) => item.title && item.url);
  const value = { content: { results: items } };
  newsCache = { at: Date.now(), value };
  return value;
}

export function createContext(): Ctx {
  return {
    db: () => db,
    blobs: {
      async put(key, bytes, options) {
        const paths = blobPaths(key);
        await writeFile(paths.data, bytes);
        await writeFile(
          paths.meta,
          JSON.stringify({
            contentType: options?.contentType || "application/octet-stream",
          }),
        );
      },
      async getUrl(key) {
        return `/blobs/${encodeURIComponent(safeBlobKey(key))}`;
      },
    },
    invalidateQueries() {
      // The standalone client polls/refetches through normal actions; there
      // is no cross-client query cache to invalidate on the server.
    },
    inference: {
      complete: completeWithOpenAI,
    },
    tool: {
      web_search: searchEducationNews,
    },
  };
}

export function databaseHealth() {
  const row = sqlite
    .query<{ ok: number }, []>("SELECT 1 AS ok")
    .get();
  return row?.ok === 1;
}
