import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDataDir } from "./config";
import { getDb } from "./db";
import type { ParsedMessage } from "./types";

const MAX_ASSET_BYTES = 15 * 1024 * 1024; // 15 MB per image
const FETCH_TIMEOUT_MS = 10_000;
const CONCURRENCY = 6;

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/avif": "avif",
  "image/bmp": "bmp",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
};

const EXT_TO_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
};

export function getAssetsDir(): string {
  const dir = path.join(getDataDir(), "assets");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getRawDir(): string {
  const dir = path.join(getDataDir(), "raw");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getMimeFromFilename(filename: string): string {
  const ext = path.extname(filename).replace(/^\./, "").toLowerCase();
  return EXT_TO_MIME[ext] || "application/octet-stream";
}

function inferExt(contentType: string | null, urlHint?: string): string {
  if (contentType) {
    const base = contentType.split(";")[0].trim().toLowerCase();
    if (MIME_TO_EXT[base]) return MIME_TO_EXT[base];
  }
  if (urlHint) {
    try {
      const pathname = new URL(urlHint).pathname;
      const ext = path.extname(pathname).replace(/^\./, "").toLowerCase();
      if (EXT_TO_MIME[ext]) return ext === "jpeg" ? "jpg" : ext;
    } catch {
      // ignore invalid URL
    }
  }
  return "png";
}

export function saveBufferAsset(buffer: Buffer, ext: string): string {
  const hash = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 32);
  const safeExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "png";
  const filename = `${hash}.${safeExt}`;
  const fullPath = path.join(getAssetsDir(), filename);
  if (!fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath, buffer);
  }
  return `/api/assets/${filename}`;
}

export function saveDataUrlAsset(dataUrl: string): string | null {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1].trim().toLowerCase();
  const base64 = match[2].replace(/\s+/g, "");
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0 || buffer.length > MAX_ASSET_BYTES) return null;
  const ext = inferExt(mime);
  return saveBufferAsset(buffer, ext);
}

export async function cacheExternalImage(
  rawUrl: string
): Promise<{ localUrl: string | null; cached: boolean; error?: string }> {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { localUrl: null, cached: false };
  if (trimmed.startsWith("/api/assets/")) {
    return { localUrl: trimmed, cached: true };
  }
  if (trimmed.startsWith("data:")) {
    const saved = saveDataUrlAsset(trimmed);
    return { localUrl: saved, cached: Boolean(saved) };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { localUrl: null, cached: false, error: "invalid_url" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { localUrl: null, cached: false, error: "unsupported_protocol" };
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT local_filename FROM asset_cache WHERE source_url = ?")
    .get(trimmed) as { local_filename: string } | undefined;

  if (existing) {
    const fullPath = path.join(getAssetsDir(), existing.local_filename);
    if (fs.existsSync(fullPath)) {
      return { localUrl: `/api/assets/${existing.local_filename}`, cached: true };
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(trimmed, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "TRPG-Archive-Bot/1.0 (+self-hosted)",
        Accept: "image/*,*/*;q=0.8",
      },
    });
    if (!res.ok) {
      return { localUrl: null, cached: false, error: `http_${res.status}` };
    }
    const contentType = res.headers.get("content-type") || "";
    if (contentType && !contentType.toLowerCase().startsWith("image/") && !contentType.includes("octet-stream")) {
      return { localUrl: null, cached: false, error: `not_image_${contentType}` };
    }

    const contentLength = Number(res.headers.get("content-length") || "0");
    if (contentLength > MAX_ASSET_BYTES) {
      return { localUrl: null, cached: false, error: "too_large" };
    }

    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length === 0 || buffer.length > MAX_ASSET_BYTES) {
      return { localUrl: null, cached: false, error: "invalid_size" };
    }

    const ext = inferExt(contentType, trimmed);
    const localUrl = saveBufferAsset(buffer, ext);
    const localFilename = path.basename(localUrl);

    db.prepare(
      `INSERT INTO asset_cache (source_url, local_filename, content_type, size_bytes, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(source_url) DO UPDATE SET
         local_filename = excluded.local_filename,
         content_type = excluded.content_type,
         size_bytes = excluded.size_bytes`
    ).run(trimmed, localFilename, contentType || getMimeFromFilename(localFilename), buffer.length, new Date().toISOString());

    return { localUrl, cached: true };
  } catch (err) {
    return {
      localUrl: null,
      cached: false,
      error: err instanceof Error ? err.message : "fetch_failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

const IMG_SRC_RE = /(<img\b[^>]*?\bsrc=)(["'])([^"']+)\2/gi;

export interface CacheStats {
  totalUnique: number;
  cachedCount: number;
  failedCount: number;
  failedUrls: string[];
}

export async function cacheImagesInMessages(
  messages: ParsedMessage[],
  options: { downloadExternal: boolean }
): Promise<CacheStats> {
  const uniqueUrls = new Set<string>();
  const urlMap = new Map<string, string>();

  // 1. Collect all URLs & immediately materialize data: URLs locally
  for (const msg of messages) {
    if (msg.avatarUrl) {
      if (msg.avatarUrl.startsWith("data:")) {
        const local = saveDataUrlAsset(msg.avatarUrl);
        if (local) msg.avatarUrl = local;
      } else if (options.downloadExternal && /^https?:\/\//i.test(msg.avatarUrl)) {
        uniqueUrls.add(msg.avatarUrl);
      }
    }

    if (msg.contentHtml.includes("<img")) {
      msg.contentHtml = msg.contentHtml.replace(
        IMG_SRC_RE,
        (full, prefix: string, quote: string, src: string) => {
          const decoded = src.replace(/&amp;/g, "&").trim();
          if (decoded.startsWith("data:")) {
            const local = saveDataUrlAsset(decoded);
            if (local) return `${prefix}${quote}${local}${quote}`;
            return full;
          }
          if (options.downloadExternal && /^https?:\/\//i.test(decoded)) {
            uniqueUrls.add(decoded);
          }
          return full;
        }
      );
    }
  }

  const stats: CacheStats = {
    totalUnique: uniqueUrls.size,
    cachedCount: 0,
    failedCount: 0,
    failedUrls: [],
  };

  if (!options.downloadExternal || uniqueUrls.size === 0) {
    return stats;
  }

  // 2. Download unique external URLs with bounded concurrency
  const queue = Array.from(uniqueUrls);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < queue.length) {
      const idx = cursor++;
      const url = queue[idx];
      const result = await cacheExternalImage(url);
      if (result.localUrl) {
        urlMap.set(url, result.localUrl);
        stats.cachedCount++;
      } else {
        stats.failedCount++;
        if (stats.failedUrls.length < 30) {
          stats.failedUrls.push(url);
        }
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker())
  );

  // 3. Rewrite URLs in messages
  if (urlMap.size > 0) {
    for (const msg of messages) {
      if (msg.avatarUrl && urlMap.has(msg.avatarUrl)) {
        msg.avatarUrl = urlMap.get(msg.avatarUrl)!;
      }
      if (msg.contentHtml.includes("<img")) {
        msg.contentHtml = msg.contentHtml.replace(
          IMG_SRC_RE,
          (full, prefix: string, quote: string, src: string) => {
            const decoded = src.replace(/&amp;/g, "&").trim();
            const replacement = urlMap.get(decoded);
            if (replacement) {
              return `${prefix}${quote}${replacement}${quote}`;
            }
            return full;
          }
        );
      }
    }
  }

  return stats;
}

export function resolveSafeAssetPath(filename: string): string | null {
  if (!/^[a-zA-Z0-9._-]+$/.test(filename) || filename.includes("..")) {
    return null;
  }
  const fullPath = path.join(getAssetsDir(), filename);
  if (!fs.existsSync(fullPath)) return null;
  return fullPath;
}
