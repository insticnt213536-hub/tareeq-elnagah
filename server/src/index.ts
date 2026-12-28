// Standalone Railway HTTP server: static client, JSON action API, uploaded
// images, and a health endpoint. Railway provides PORT; DATA_DIR should be
// the mounted volume path (/data) in production.
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { Actions } from "./actions";
import type { ActionDefinition } from "./sdk";
import { createContext, databaseHealth, dataDir, readBlob } from "./runtime";

const projectRoot = resolve(import.meta.dir, "../..");
const distDir = join(projectRoot, "dist");
const port = Number(process.env.PORT || 3000);
const maxActionBodyBytes = 5 * 1024 * 1024;

const mimeTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

const securityHeaders: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
  "Content-Security-Policy": [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "script-src 'self' 'unsafe-inline' https://accounts.google.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com",
    "frame-src https://accounts.google.com",
    "form-action 'self'",
  ].join("; "),
};

function withHeaders(
  body: BodyInit | null,
  init: ResponseInit = {},
): Response {
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(securityHeaders)) {
    headers.set(name, value);
  }
  return new Response(body, { ...init, headers });
}

function jsonResponse(value: unknown, status = 200): Response {
  return withHeaders(JSON.stringify(value), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

const gzipCache = new Map<string, Uint8Array>();

async function serveFile(
  request: Request,
  filePath: string,
  cacheControl: string,
): Promise<Response> {
  const bytes = await readFile(filePath);
  const contentType =
    mimeTypes[extname(filePath).toLowerCase()] || "application/octet-stream";
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
  };

  const compressible =
    contentType.startsWith("text/") ||
    contentType.includes("javascript") ||
    contentType.includes("json") ||
    contentType.includes("svg");
  if (
    compressible &&
    bytes.length > 1024 &&
    (request.headers.get("accept-encoding") || "").includes("gzip")
  ) {
    const cached = gzipCache.get(filePath);
    const compressed = cached ?? Bun.gzipSync(bytes);
    if (!cached) gzipCache.set(filePath, compressed);
    headers["Content-Encoding"] = "gzip";
    headers.Vary = "Accept-Encoding";
    return withHeaders(compressed, { headers });
  }

  return withHeaders(bytes, { headers });
}

async function serveStatic(request: Request, pathname: string) {
  const decoded = decodeURIComponent(pathname);
  const relative = normalize(decoded.replace(/^\/+/, ""));
  const candidate = resolve(distDir, relative);
  const insideDist =
    candidate === distDir || candidate.startsWith(`${distDir}${sep}`);

  if (insideDist && existsSync(candidate)) {
    const info = await stat(candidate);
    if (info.isFile()) {
      const immutable = decoded.startsWith("/assets/");
      return serveFile(
        request,
        candidate,
        immutable
          ? "public, max-age=31536000, immutable"
          : "public, max-age=3600",
      );
    }
  }

  // SPA fallback. Missing asset-like paths still get the app shell; the
  // browser will surface a normal load error instead of an API response.
  return serveFile(request, join(distDir, "index.html"), "no-cache");
}

async function handleAction(request: Request): Promise<Response> {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > maxActionBodyBytes) {
    return jsonResponse({ error: "الطلب كبير زيادة عن اللازم." }, 413);
  }

  let payload: { action?: unknown; args?: unknown };
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > maxActionBodyBytes) {
      return jsonResponse({ error: "الطلب كبير زيادة عن اللازم." }, 413);
    }
    payload = JSON.parse(text) as { action?: unknown; args?: unknown };
  } catch {
    return jsonResponse({ error: "الطلب مش مفهوم، حدّث الصفحة وحاول تاني." }, 400);
  }

  const actionName = typeof payload.action === "string" ? payload.action : "";
  const definition = Actions[actionName as keyof typeof Actions] as
    | ActionDefinition
    | undefined;
  if (!definition) {
    return jsonResponse({ error: "الخدمة دي مش موجودة." }, 404);
  }

  const parsedArgs = definition.request.safeParse(payload.args ?? {});
  if (!parsedArgs.success) {
    return jsonResponse(
      { error: "في بيانات ناقصة أو مش مظبوطة، راجعها وحاول تاني." },
      400,
    );
  }

  try {
    const result = await definition.handler(createContext(), parsedArgs.data);
    const parsedResult = definition.response.safeParse(result);
    if (!parsedResult.success) {
      console.error(`Action ${actionName} returned an invalid response`, parsedResult.error);
      return jsonResponse({ error: "حصلت مشكلة في السيرفر، حاول تاني." }, 500);
    }
    return jsonResponse({ result: parsedResult.data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    // Action handlers throw short Arabic user-facing messages for expected
    // failures (for example, joining a closed room). Anything else is
    // logged and replaced with a generic message.
    if (/[\u0600-\u06FF]/.test(message) && message.length <= 240) {
      return jsonResponse({ error: message }, 400);
    }
    console.error(`Action ${actionName} failed`, error);
    return jsonResponse({ error: "حصلت مشكلة في السيرفر، حاول تاني." }, 500);
  }
}

const server = Bun.serve({
  port,
  hostname: "0.0.0.0",
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/healthz") {
      const ok = databaseHealth();
      return jsonResponse(
        { ok, service: "tareeq-elnagah" },
        ok ? 200 : 503,
      );
    }

    if (url.pathname === "/api/actions") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "الطريقة دي مش مسموحة." }, 405);
      }
      return handleAction(request);
    }

    if (url.pathname.startsWith("/blobs/")) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonResponse({ error: "الطريقة دي مش مسموحة." }, 405);
      }
      try {
        const key = decodeURIComponent(url.pathname.slice("/blobs/".length));
        const blob = await readBlob(key);
        if (!blob) return jsonResponse({ error: "الصورة مش موجودة." }, 404);
        return withHeaders(request.method === "HEAD" ? null : blob.bytes, {
          headers: {
            "Content-Type": blob.contentType,
            "Cache-Control": "public, max-age=31536000, immutable",
            "Content-Security-Policy": "sandbox",
          },
        });
      } catch {
        return jsonResponse({ error: "الصورة مش موجودة." }, 404);
      }
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return jsonResponse({ error: "الطريقة دي مش مسموحة." }, 405);
    }
    return serveStatic(request, url.pathname);
  },
});

console.log(`طريق النجاح شغال على http://0.0.0.0:${server.port}`);
console.log(`Data directory: ${dataDir}`);
