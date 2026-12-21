import {
  encoder,
  MAX_PLAY_PROGRESS,
  RESERVED_USERNAMES,
  SECURITY_HEADERS,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  VALID_MEDIA_TYPES,
  VALID_STATUSES,
} from "./constants.js";

export function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

export function todayString() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function toBase64Url(bytes) {
  let str = "";
  for (let i = 0; i < bytes.length; i++) {
    str += String.fromCharCode(bytes[i]);
  }
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function sha256Bytes(text) {
  const buf = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return new Uint8Array(buf);
}

let cachedHmacSecret = "";
let cachedHmacKey = null;

export async function deriveHmacKey(secret) {
  if (cachedHmacKey && cachedHmacSecret === secret) {
    return cachedHmacKey;
  }
  const material = await sha256Bytes(`${secret}::anime-tracker-session-salt-v1`);
  const key = await crypto.subtle.importKey(
    "raw",
    material,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
  cachedHmacSecret = secret;
  cachedHmacKey = key;
  return key;
}

export async function hashUserPassword(password, saltB64 = null) {
  const saltBytes = saltB64
    ? fromBase64Url(saltB64)
    : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return {
    salt: saltB64 || toBase64Url(saltBytes),
    hash: toBase64Url(new Uint8Array(bits)),
  };
}

export async function verifyUserPassword(password, saltB64, expectedHashB64) {
  if (typeof password !== "string" || !password || !saltB64 || !expectedHashB64) {
    return false;
  }
  try {
    const derived = await hashUserPassword(password, saltB64);
    return timingSafeEqualBytes(fromBase64Url(derived.hash), fromBase64Url(expectedHashB64));
  } catch {
    return false;
  }
}

export async function createSessionToken(secret, user = { uid: "admin", username: "admin", role: "admin" }) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const nonce = toBase64Url(crypto.getRandomValues(new Uint8Array(12)));
  const payload = toBase64Url(
    encoder.encode(
      JSON.stringify({
        uid: user.uid,
        username: user.username,
        role: user.role,
        sv: Math.max(0, Number(user.sv) || 0),
        exp,
        nonce,
      })
    )
  );
  const key = await deriveHmacKey(secret);
  const sigBuf = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  const sig = toBase64Url(new Uint8Array(sigBuf));
  return `${payload}.${sig}`;
}

export async function verifySessionToken(token, secret) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  try {
    const key = await deriveHmacKey(secret);
    const sigBytes = fromBase64Url(sig);
    const valid = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(payload));
    if (!valid) return null;
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
    if (typeof data.exp !== "number" || data.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      uid: data.uid || "admin",
      username: data.username || "admin",
      role: data.role === "user" ? "user" : "admin",
      sv: Math.max(0, Number(data.sv) || 0),
      exp: data.exp,
    };
  } catch {
    return null;
  }
}


export function parseCookies(request) {
  const header = request.headers.get("Cookie") || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

export function buildSessionCookie(token, request, maxAge = SESSION_TTL_SECONDS) {
  const isHttps = new URL(request.url).protocol === "https:";
  const secureFlag = isHttps ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; HttpOnly${secureFlag}; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

export async function verifyPassword(input, secret) {
  if (typeof input !== "string" || !input) return false;
  const [a, b] = await Promise.all([sha256Bytes(input), sha256Bytes(secret)]);
  return timingSafeEqualBytes(a, b);
}

export function sanitizeTags(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, 12);
  }
  if (typeof raw === "string") {
    return raw
      .split(/[,，、\n]/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);
  }
  return [];
}

export function sanitizeInt(val, fallback = 0, min = 0, max = 9999) {
  if (val === null || val === undefined || val === "") return fallback;
  const n = Number.parseInt(val, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizePositiveIntOrNull(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function sanitizeRating(val, min = 1) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(10, Math.max(min, Math.round(n * 10) / 10));
}

export function sanitizeText(val, maxLen) {
  if (val === null || val === undefined) return "";
  return String(val).trim().slice(0, maxLen);
}

export function sanitizeCover(val) {
  const c = sanitizeText(val, 500);
  return /^https?:\/\/\S+$/i.test(c) ? c : "";
}

export function sanitizeDoubanId(val) {
  const s = sanitizeText(val, 20);
  return /^\d+$/.test(s) ? s : "";
}

export function sanitizeItem(raw, existing = null) {
  const today = todayString();
  const title = typeof raw.title === "string" ? raw.title.trim() : existing?.title || "";
  if (!title) {
    throw new Error("名称不能为空");
  }
  const mediaType = VALID_MEDIA_TYPES.includes(raw.mediaType)
    ? raw.mediaType
    : existing?.mediaType || "anime";
  const status = VALID_STATUSES.includes(raw.status)
    ? raw.status
    : existing?.status || "想看";
  const defaultTotal = mediaType === "movie" ? 1 : 12;
  const total =
    raw.total !== undefined
      ? sanitizeInt(raw.total, 0, 0, 9999)
      : existing?.total ?? defaultTotal;
  let watched =
    raw.watched !== undefined
      ? sanitizeInt(raw.watched, 0, 0, 9999)
      : existing?.watched ?? 0;
  if (total > 0 && watched > total) {
    watched = total;
  }
  const rating = raw.rating !== undefined ? sanitizeRating(raw.rating, 1) : existing?.rating ?? null;
  const tags = raw.tags !== undefined ? sanitizeTags(raw.tags) : existing?.tags || [];
  const note = raw.note !== undefined ? sanitizeText(raw.note, 500) : existing?.note || "";
  const cover = raw.cover !== undefined ? sanitizeCover(raw.cover) : existing?.cover || "";
  const summary =
    raw.summary !== undefined ? sanitizeText(raw.summary, 2000) : existing?.summary || "";
  const originalTitle =
    raw.originalTitle !== undefined
      ? sanitizeText(raw.originalTitle, 150)
      : existing?.originalTitle || "";
  const airDate =
    raw.airDate !== undefined ? sanitizeText(raw.airDate, 30) : existing?.airDate || "";
  const studio =
    raw.studio !== undefined ? sanitizeText(raw.studio, 100) : existing?.studio || "";
  const bgmId =
    raw.bgmId !== undefined
      ? sanitizePositiveIntOrNull(raw.bgmId)
      : existing?.bgmId ?? null;
  const bgmScore =
    raw.bgmScore !== undefined
      ? sanitizeRating(raw.bgmScore, 0.1)
      : existing?.bgmScore ?? null;
  const bgmRank =
    raw.bgmRank !== undefined
      ? sanitizePositiveIntOrNull(raw.bgmRank)
      : existing?.bgmRank ?? null;
  const doubanId =
    raw.doubanId !== undefined ? sanitizeDoubanId(raw.doubanId) : existing?.doubanId || "";
  const doubanScore =
    raw.doubanScore !== undefined
      ? sanitizeRating(raw.doubanScore, 0.1)
      : existing?.doubanScore ?? null;
  const imdbRaw = raw.imdbId !== undefined ? sanitizeText(raw.imdbId, 20) : existing?.imdbId || "";
  const imdbId = /^tt\d+$/i.test(imdbRaw) ? imdbRaw : "";
  const tmdbId =
    raw.tmdbId !== undefined
      ? sanitizePositiveIntOrNull(raw.tmdbId)
      : existing?.tmdbId ?? null;
  const tmdbTypeRaw =
    raw.tmdbType !== undefined ? String(raw.tmdbType || "").trim() : existing?.tmdbType || "";
  const tmdbType = tmdbTypeRaw === "movie" || tmdbTypeRaw === "tv" ? tmdbTypeRaw : "";
  const tmdbScore =
    raw.tmdbScore !== undefined
      ? sanitizeRating(raw.tmdbScore, 0.1)
      : existing?.tmdbScore ?? null;
  const directors =
    raw.directors !== undefined ? sanitizeText(raw.directors, 120) : existing?.directors || "";
  const actors =
    raw.actors !== undefined ? sanitizeText(raw.actors, 200) : existing?.actors || "";

  return {
    id: existing?.id || (typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : crypto.randomUUID()),
    mediaType,
    title: title.slice(0, 120),
    status,
    watched,
    total,
    rating,
    tags,
    note,
    cover,
    summary,
    originalTitle,
    airDate,
    studio,
    bgmId,
    bgmScore,
    bgmRank,
    doubanId,
    doubanScore,
    imdbId,
    tmdbId,
    tmdbType,
    tmdbScore,
    directors,
    actors,
    createdAt:
      existing?.createdAt ||
      (typeof raw.createdAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.createdAt)
        ? raw.createdAt
        : today),
    updatedAt: today,
  };
}


export function validateUsername(raw) {
  const username = typeof raw === "string" ? raw.trim() : "";
  if (username.length < 2 || username.length > 24) {
    return { ok: false, error: "用户名长度须为 2-24 个字符" };
  }
  if (!/^[a-zA-Z0-9_\-\u4e00-\u9fa5]+$/.test(username)) {
    return { ok: false, error: "用户名仅支持中英文、数字、下划线和短横线" };
  }
  const usernameLower = username.toLowerCase();
  if (RESERVED_USERNAMES.has(usernameLower)) {
    return { ok: false, error: "该用户名为系统保留名称，请换一个" };
  }
  return { ok: true, username, usernameLower };
}

export function validatePassword(raw) {
  if (typeof raw !== "string" || raw.length < 6 || raw.length > 72) {
    return { ok: false, error: "密码长度须为 6-72 位" };
  }
  return { ok: true, password: raw };
}


export function sanitizeProgressRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  const key = String(raw.key || "").trim().slice(0, 160);
  const title = String(raw.title || "").trim().slice(0, 120);
  if (!key || !title) return null;
  const clampNum = (v, min, max) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
  };
  const watchedEps = Array.isArray(raw.watchedEps)
    ? Array.from(
        new Set(
          raw.watchedEps
            .map((v) => Math.round(Number(v)))
            .filter((v) => Number.isFinite(v) && v > 0 && v <= 9999)
        )
      )
        .sort((a, b) => a - b)
        .slice(0, 200)
    : [];
  const bgmId = sanitizePositiveIntOrNull(raw.bgmId);
  const tmdbId = sanitizePositiveIntOrNull(raw.tmdbId);
  const tmdbType = raw.tmdbType === "movie" ? "movie" : raw.tmdbType === "tv" ? "tv" : "";
  return {
    key,
    title,
    mediaType: VALID_MEDIA_TYPES.includes(raw.mediaType) ? raw.mediaType : "anime",
    source: String(raw.source || "").slice(0, 32),
    sourceName: String(raw.sourceName || "").slice(0, 40),
    sourceTitle: String(raw.sourceTitle || "").slice(0, 120),
    sourceId: sanitizeText(raw.sourceId || "", 80),
    cover: sanitizeCover(raw.cover || ""),
    bgmId,
    tmdbId,
    tmdbType,
    total: sanitizeInt(raw.total, 0, 0, 9999),
    epIndex: Math.max(0, Math.round(Number(raw.epIndex) || 0)),
    epLabel: String(raw.epLabel || "").slice(0, 40),
    position: clampNum(raw.position, 0, 86400),
    duration: clampNum(raw.duration, 0, 86400),
    watchedEps,
    ...(raw.skipIntro !== undefined ? { skipIntro: sanitizeInt(raw.skipIntro, 0, 0, 600) } : {}),
    ...(raw.skipOutro !== undefined ? { skipOutro: sanitizeInt(raw.skipOutro, 0, 0, 600) } : {}),
    updatedAt: new Date().toISOString(),
  };
}


export function normalizeRankTitle(title) {
  return String(title || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}


export function normalizeSyncTitle(t) {
  return String(t || "")
    .toLowerCase()
    .replace(/[\s\-_:：·・!！?？.,，。'"“”‘’()（）\[\]【】]/g, "");
}


export function randomHexToken(byteLen = 16) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

export function maskSecretKey(key) {
  if (!key || typeof key !== "string") return "";
  const s = key.trim();
  if (s.length <= 8) return "****";
  return s.slice(0, 4) + "****" + s.slice(-4);
}

export function generateInviteCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let out = "TV-";
  for (let i = 0; i < 8; i++) {
    if (i === 4) out += "-";
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function validateExternalHttpUrl(raw) {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s || s.length > 500) {
    return { ok: false, error: "URL 不能为空且长度不能超过 500 个字符" };
  }
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    return { ok: false, error: "URL 格式无效" };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "仅支持 http:// 或 https:// 协议" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "URL 不允许携带账号或密码" };
  }
  let host = (parsed.hostname || "").toLowerCase();
  if (host.startsWith("[") && host.endsWith("]")) {
    host = host.slice(1, -1);
  }
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, error: "禁止填写本地或内网域名" };
  }
  if (
    host === "0.0.0.0" ||
    host === "::" ||
    host === "::1" ||
    /^\d+$/.test(host) ||
    /^0x[0-9a-f]+$/i.test(host) ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
    /^(fc|fd|fe[89ab])/i.test(host) ||
    (!host.includes(".") && !host.includes(":"))
  ) {
    return { ok: false, error: "禁止访问内网或保留 IP 地址" };
  }
  return { ok: true, url: parsed.toString() };
}

export function sanitizePlaySourceInput(raw, { allowAdult = false } = {}) {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "源配置必须是对象" };
  }
  if (!allowAdult && String(raw.group || "").trim().toLowerCase() === "adult") {
    return { ok: false, skippedAdult: true, error: "已自动跳过成人分组源" };
  }
  const apiRaw = String(raw.api || raw.baseUrl || "").trim();
  const urlCheck = validateExternalHttpUrl(apiRaw);
  if (!urlCheck.ok) {
    return { ok: false, error: urlCheck.error };
  }
  let name = sanitizeText(raw.name || raw.title || "", 40);
  if (!name) {
    try {
      name = new URL(urlCheck.url).hostname.slice(0, 40);
    } catch {
      name = "自定义源";
    }
  }
  let key = String(raw.key || raw.id || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 32);
  if (key.length < 2) {
    key = "src_" + fnv1aHex(urlCheck.url);
  }
  return {
    ok: true,
    source: {
      key,
      name,
      api: urlCheck.url,
      enabled: raw.enabled !== false,
      globalCdn: Boolean(raw.globalCdn),
      searchable: raw.searchable !== false,
    },
  };
}

export function parseSourcesJsonImport(input) {
  let data = input;
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return { ok: false, error: "JSON 内容不能为空" };
    if (trimmed.length > 512 * 1024) return { ok: false, error: "JSON 内容过大（超过 512KB）" };
    try {
      data = JSON.parse(trimmed);
    } catch {
      return { ok: false, error: "JSON 解析失败，请检查格式" };
    }
  }
  let list = null;
  if (Array.isArray(data)) list = data;
  else if (data && Array.isArray(data.sources)) list = data.sources;
  else if (data && Array.isArray(data.list)) list = data.list;
  if (!list) {
    return { ok: false, error: "未识别的源格式（需为数组，或含 sources / list 字段）" };
  }

  const out = [];
  const seenKeys = new Set();
  const seenApis = new Set();
  let skipped = 0;
  let skippedAdult = 0;

  for (const item of list) {
    const res = sanitizePlaySourceInput(item, { allowAdult: false });
    if (!res.ok) {
      if (res.skippedAdult) skippedAdult++;
      else skipped++;
      continue;
    }
    const apiNorm = res.source.api.replace(/\/+$/, "").toLowerCase();
    if (seenApis.has(apiNorm)) {
      skipped++;
      continue;
    }
    let finalKey = res.source.key;
    if (seenKeys.has(finalKey)) {
      finalKey = (finalKey.slice(0, 23) + "_" + fnv1aHex(apiNorm)).slice(0, 32);
    }
    seenKeys.add(finalKey);
    seenApis.add(apiNorm);
    out.push({ ...res.source, key: finalKey });
    if (out.length >= 100) break;
  }

  return { ok: true, sources: out, skipped, skippedAdult };
}

