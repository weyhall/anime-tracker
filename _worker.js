const STORAGE_KEY = "anime_list_v1";
const SESSION_COOKIE = "anime_session";
const SESSION_TTL_SECONDS = 2592000;
const AUTH_CONFIG_KEY = "auth_config_v1";
const META_CONFIG_KEY = "meta_config_v1";
const AUTH_INVITES_KEY = "auth_invites_v1";
const AUTH_USERS_INDEX_KEY = "auth_users_index_v1";
const AUTH_USER_PREFIX = "auth_user_v1:";
const USER_LIST_PREFIX = "user_list_v1:";
const PLAY_PROGRESS_PREFIX = "play_progress_v1:";
const MAX_PLAY_PROGRESS = 300;
const RANKING_CACHE_KEY = "cache_community_ranking_v2";
const MAX_USER_ITEMS = 500;
const VALID_REG_MODES = ["invite", "open", "closed"];
const VALID_TMDB_MODES = ["tmdb", "hybrid", "bgm"];
const TMDB_API_BASE = "https://api.themoviedb.org/3";
const TMDB_IMG_BASE = "https://image.tmdb.org/t/p/w500";
const POSTER_MAX_BYTES = 5 * 1024 * 1024;
const POSTER_CACHE_CONTROL = "public, max-age=2592000, immutable";
const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "system",
  "guest",
  "anonymous",
  "null",
  "undefined",
  "owner",
]);
const VALID_STATUSES = ["在追", "想看", "已看完", "搁置"];
const VALID_MEDIA_TYPES = ["anime", "movie", "tv"];
const BGM_UA = "anime-tracker/1.0 (https://tv.1007.us.ci)";
const DOUBAN_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const DISCOVER_COLLECTIONS = {
  anime_season: { mediaType: "anime", label: "当季新番" },
  anime_hot: { mediaType: "anime", label: "年度热门" },
  anime_rank: { mediaType: "anime", label: "高分口碑" },
  anime_comedy: { mediaType: "anime", label: "喜剧推荐" },
  anime_movie: { mediaType: "anime", label: "剧场版" },
  movie_latest: { mediaType: "movie", label: "最新热映" },
  movie_recent: { mediaType: "movie", label: "近期热门" },
  movie_score: { mediaType: "movie", label: "高分佳作" },
  movie_us: { mediaType: "movie", label: "欧美大片" },
  movie_jp: { mediaType: "movie", label: "日本电影" },
  tv_hot: { mediaType: "tv", label: "综合热播" },
  tv_us: { mediaType: "tv", label: "欧美剧" },
  tv_domestic: { mediaType: "tv", label: "国产剧" },
  tv_jp: { mediaType: "tv", label: "日剧" },
  tv_kr: { mediaType: "tv", label: "韩剧" },
};

// ---------------------------------------------------------------------------
// 播放资源（第三方采集站）
// 均遵循 MacCMS 通用采集协议：/api.php/provide/vod/?ac=videolist&wd=<关键词>
// 返回 { list: [{ vod_name, vod_year, vod_play_url, ... }] }，
// vod_play_url 形如 "第01集$https://.../index.m3u8#第02集$https://.../index.m3u8"，
// 多播放源之间用 "$$$" 分隔。所有源均已实测支持 CORS(ACAO: *)，
// 因此浏览器可直接用 hls.js 播放，无需 Worker 中转。
// 新增/替换源只需改这个数组；enabled:false 可临时下线某一家。
// ---------------------------------------------------------------------------
const PLAY_SOURCES = [
  { key: "modu", name: "魔都资源", api: "https://caiji.moduapi.cc/api.php/provide/vod/", enabled: true },
  // 百度资源的 m3u8 域名 b3.bdzybf22.com 不返回 Access-Control-Allow-Origin，
  // 浏览器端必然被 CORS 拦截并往控制台打红字。虽然播放器会自动切到下一个源，
  // 但为了控制台干净直接关闭；若日后其域名放开了 CORS，改回 true 即可。
  { key: "bdzy", name: "百度资源", api: "https://api.apibdzy.com/api.php/provide/vod/", enabled: false },
  { key: "360zy", name: "360资源", api: "https://www.360zy.com/api.php/provide/vod/", enabled: true },
  { key: "ffzy", name: "非凡资源", api: "https://ffzy5.tv/api.php/provide/vod/", enabled: false },
  { key: "bfzy", name: "暴风资源", api: "https://bfzyapi.com/api.php/provide/vod/", enabled: false },
];
// 源开关变更时递增，作为缓存命名空间的一部分，避免旧缓存继续返回已下线源的地址
const PLAY_SOURCES_VERSION = "v2";
const PLAY_SEARCH_CACHE_KEY = "cache_play_search_" + PLAY_SOURCES_VERSION + ":";
const PLAY_SEARCH_TTL_SECONDS = 21600; // 6 小时

function normalizeTitleForMatch(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/[\s\u3000]/g, "")
    .replace(/[：:·・,，.。!！?？'"“”‘’《》()（）\[\]【】\-—–_/\\|~～]/g, "")
    .replace(/(国语|粤语|日语|英语|中字|高清|蓝光|完整版|未删减|第[一二三四五六七八九十\d]+季)/g, "")
    .trim();
}

function scoreTitleMatch(target, candidate) {
  const a = normalizeTitleForMatch(target);
  const b = normalizeTitleForMatch(candidate);
  if (!a || !b) return 0;
  if (a === b) return 100;
  if (b.startsWith(a) || a.startsWith(b)) {
    const shorter = Math.min(a.length, b.length);
    const longer = Math.max(a.length, b.length);
    return 70 + Math.round((shorter / longer) * 25);
  }
  if (b.includes(a)) {
    return 55 + Math.round((a.length / b.length) * 20);
  }
  return 0;
}

function parsePlayEpisodes(vodPlayUrl) {
  const groups = [];
  for (const groupRaw of String(vodPlayUrl || "").split("$$$")) {
    const episodes = [];
    for (const piece of groupRaw.split("#")) {
      const trimmed = piece.trim();
      if (!trimmed) continue;
      const sepIdx = trimmed.indexOf("$");
      let label = "";
      let url = trimmed;
      if (sepIdx >= 0) {
        label = trimmed.slice(0, sepIdx).trim();
        url = trimmed.slice(sepIdx + 1).trim();
      }
      if (!/^https?:\/\//i.test(url)) continue;
      episodes.push({ label: label || "第" + (episodes.length + 1) + "集", url });
    }
    if (episodes.length > 0) groups.push(episodes);
  }
  return groups;
}

async function searchOnePlaySource(source, keyword) {
  const target =
    source.api + "?ac=videolist&wd=" + encodeURIComponent(keyword) + "&pg=1";
  let res;
  try {
    res = await fetch(target, {
      headers: {
        "User-Agent": DOUBAN_UA,
        Accept: "application/json, text/plain, */*",
      },
      signal: AbortSignal.timeout(9000),
    });
  } catch {
    return [];
  }
  if (!res.ok) return [];
  let data;
  try {
    data = await res.json();
  } catch {
    return [];
  }
  const list = Array.isArray(data?.list) ? data.list : [];
  const out = [];
  for (const row of list) {
    const title = String(row.vod_name || "").trim();
    if (!title) continue;
    const groups = parsePlayEpisodes(row.vod_play_url);
    if (groups.length === 0) continue;
    const score = scoreTitleMatch(keyword, title);
    if (score <= 0) continue;
    out.push({
      source: source.key,
      sourceName: source.name,
      title,
      year: String(row.vod_year || "").trim(),
      area: String(row.vod_area || "").trim(),
      score, // 标题相似度，用于排序（不对外暴露为评分）
      remarks: String(row.vod_remarks || "").trim(),
      typeName: String(row.type_name || "").trim(),
      updatedAt: String(row.vod_time || "").trim(),
      groups,
    });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, 6);
}

async function searchPlaySources(env, keyword, refresh = false) {
  const kw = String(keyword || "").trim();
  if (!kw) return { keyword: "", results: [], errors: [] };
  const cacheKey = PLAY_SEARCH_CACHE_KEY + kw.toLowerCase();
  if (!refresh && env?.ANIME_KV) {
    try {
      const cached = await env.ANIME_KV.get(cacheKey, "json");
      if (cached && Array.isArray(cached.results)) return cached;
    } catch {
      // 缓存读失败不影响主流程
    }
  }

  const active = PLAY_SOURCES.filter((s) => s.enabled);
  const settled = await Promise.all(
    active.map((s) =>
      searchOnePlaySource(s, kw).catch(() => [])
    )
  );
  const results = [];
  const errors = [];
  settled.forEach((list, idx) => {
    if (list.length === 0) errors.push(active[idx].name);
    else results.push(...list);
  });
  // 跨源统一按「标题相似度」排序，同分时保持源内顺序
  results.sort((a, b) => b.score - a.score);
  const payload = {
    keyword: kw,
    results: results.slice(0, 30),
    errors,
    fetchedAt: Date.now(),
  };
  if (env?.ANIME_KV && payload.results.length > 0) {
    try {
      await env.ANIME_KV.put(cacheKey, JSON.stringify(payload), {
        expirationTtl: PLAY_SEARCH_TTL_SECONDS,
      });
    } catch {
      // 写入失败忽略
    }
  }
  return payload;
}

const SEED_ITEMS = [
  {
    id: "seed-makeine",
    mediaType: "anime",
    bgmId: 464376,
    title: "败犬女主太多了",
    status: "已看完",
    watched: 12,
    total: 12,
    rating: null,
    tags: ["校园日常", "恋爱喜剧", "青春群像"],
    note: "第1季12集；反套路吐槽+清爽文艺部日常，本次找番基准",
    createdAt: "2026-11-27",
    updatedAt: "2026-11-27",
  },
  {
    id: "seed-konobi",
    mediaType: "anime",
    bgmId: 150746,
    title: "这个美术社大有问题",
    status: "想看",
    watched: 0,
    total: 12,
    rating: null,
    tags: ["社团日常", "恋爱喜剧"],
    note: "同款文艺部式废柴社团日常，100%轻松搞笑零胃痛",
    createdAt: "2026-11-27",
    updatedAt: "2026-11-27",
  },
  {
    id: "seed-nozaki",
    mediaType: "anime",
    bgmId: 100449,
    title: "月刊少女野崎君",
    status: "想看",
    watched: 0,
    total: 12,
    rating: null,
    tags: ["恋爱喜剧", "反套路吐槽"],
    note: "八奈见级抽象脑回路，纯爆笑反套路天花板",
    createdAt: "2026-11-27",
    updatedAt: "2026-11-27",
  },
  {
    id: "seed-bokuyaba",
    mediaType: "anime",
    bgmId: 394260,
    title: "我心里危险的东西",
    status: "想看",
    watched: 0,
    total: 25,
    rating: null,
    tags: ["校园纯爱", "治愈甜番"],
    note: "2季共25集；边缘路人男主×吃货女主，熬过前2集一路高糖",
    createdAt: "2026-11-27",
    updatedAt: "2026-11-27",
  },
  {
    id: "seed-skip-loafer",
    mediaType: "anime",
    bgmId: 357961,
    title: "跃动青春",
    status: "想看",
    watched: 0,
    total: 12,
    rating: null,
    tags: ["青春群像", "校园日常"],
    note: "第1季12集；画风清澈不油腻，全员善良体面零胃痛",
    createdAt: "2026-11-27",
    updatedAt: "2026-11-27",
  },
  {
    id: "seed-horimiya",
    mediaType: "anime",
    bgmId: 315069,
    title: "堀与宫村",
    status: "想看",
    watched: 0,
    total: 13,
    rating: null,
    tags: ["直球恋爱", "校园日常"],
    note: "正篇13集（另有piece 13集）；零误会直球恋爱+损友日常",
    createdAt: "2026-11-27",
    updatedAt: "2026-11-27",
  },
  {
    id: "seed-kaguya",
    mediaType: "anime",
    bgmId: 248175,
    title: "辉夜大小姐想让我告白",
    status: "想看",
    watched: 0,
    total: 37,
    rating: null,
    tags: ["恋爱喜剧", "高能演出"],
    note: "3季正篇共37集；同为A-1制作，顶级演出与爆笑吐槽",
    createdAt: "2026-11-27",
    updatedAt: "2026-11-27",
  },
  {
    id: "seed-hyouka",
    mediaType: "anime",
    bgmId: 27364,
    title: "冰菓",
    status: "想看",
    watched: 0,
    total: 22,
    rating: null,
    tags: ["日常推理", "社团日常"],
    note: "正篇22集；节能旁观者男主+古典部日常，画面细腻淡雅",
    createdAt: "2026-11-27",
    updatedAt: "2026-11-27",
  },
  {
    id: "seed-aobuta",
    mediaType: "anime",
    bgmId: 240038,
    title: "青春猪头少年不会梦到兔女郎学姐",
    status: "想看",
    watched: 0,
    total: 13,
    rating: null,
    tags: ["校园青春", "轻科幻"],
    note: "备选，TV第1季13集；非多角恋胃痛，但部分章节偏感人催泪",
    createdAt: "2026-11-27",
    updatedAt: "2026-11-27",
  },
];

const SEED_BGM_MAP = new Map(SEED_ITEMS.map((x) => [x.id, x.bgmId]));

const encoder = new TextEncoder();

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
};

function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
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

function todayString() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function toBase64Url(bytes) {
  let str = "";
  for (let i = 0; i < bytes.length; i++) {
    str += String.fromCharCode(bytes[i]);
  }
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function sha256Bytes(text) {
  const buf = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return new Uint8Array(buf);
}

let cachedHmacSecret = "";
let cachedHmacKey = null;

async function deriveHmacKey(secret) {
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

async function hashUserPassword(password, saltB64 = null) {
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

async function verifyUserPassword(password, saltB64, expectedHashB64) {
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

async function createSessionToken(secret, user = { uid: "admin", username: "admin", role: "admin" }) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const nonce = toBase64Url(crypto.getRandomValues(new Uint8Array(12)));
  const payload = toBase64Url(
    encoder.encode(
      JSON.stringify({
        uid: user.uid,
        username: user.username,
        role: user.role,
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

async function verifySessionToken(token, secret) {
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
      exp: data.exp,
    };
  } catch {
    return null;
  }
}

async function getAuthenticatedUser(request, env) {
  const cookies = parseCookies(request);
  const session = await verifySessionToken(cookies[SESSION_COOKIE], env.ACCESS_PASSWORD);
  if (!session) return null;
  if (session.role === "admin") {
    return { uid: "admin", username: "admin", role: "admin" };
  }
  if (!env.ANIME_KV) return null;
  const record = await env.ANIME_KV.get(
    `${AUTH_USER_PREFIX}${String(session.username || "").toLowerCase()}`,
    "json"
  );
  if (!record || record.uid !== session.uid || record.disabled) {
    return null;
  }
  return { uid: record.uid, username: record.username, role: "user" };
}

function parseCookies(request) {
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

function buildSessionCookie(token, request, maxAge = SESSION_TTL_SECONDS) {
  const isHttps = new URL(request.url).protocol === "https:";
  const secureFlag = isHttps ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; HttpOnly${secureFlag}; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

async function verifyPassword(input, secret) {
  if (typeof input !== "string" || !input) return false;
  const [a, b] = await Promise.all([sha256Bytes(input), sha256Bytes(secret)]);
  return timingSafeEqualBytes(a, b);
}

function sanitizeTags(raw) {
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

function sanitizeInt(val, fallback = 0, min = 0, max = 9999) {
  if (val === null || val === undefined || val === "") return fallback;
  const n = Number.parseInt(val, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizePositiveIntOrNull(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function sanitizeRating(val, min = 1) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(10, Math.max(min, Math.round(n * 10) / 10));
}

function sanitizeText(val, maxLen) {
  if (val === null || val === undefined) return "";
  return String(val).trim().slice(0, maxLen);
}

function sanitizeCover(val) {
  const c = sanitizeText(val, 500);
  return /^https?:\/\/\S+$/i.test(c) ? c : "";
}

function sanitizeDoubanId(val) {
  const s = sanitizeText(val, 20);
  return /^\d+$/.test(s) ? s : "";
}

function sanitizeItem(raw, existing = null) {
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

function extractInfoboxField(infobox, keys, maxItems = 2, maxLen = 100) {
  if (!Array.isArray(infobox)) return "";
  for (const key of keys) {
    const entry = infobox.find((x) => x && x.key === key);
    if (!entry) continue;
    if (typeof entry.value === "string" && entry.value.trim()) {
      return entry.value.trim().slice(0, maxLen);
    }
    if (Array.isArray(entry.value)) {
      const names = entry.value
        .map((item) => (item && typeof item.v === "string" ? item.v.trim() : ""))
        .filter(Boolean)
        .slice(0, maxItems);
      if (names.length > 0) return names.join(" / ").slice(0, maxLen);
    }
  }
  return "";
}

function normalizeBgmSubject(subj) {
  if (!subj || !subj.id) return null;
  const rawScore = subj.rating?.score;
  const rawRank = subj.rating?.rank;
  return {
    bgmId: Number(subj.id),
    title: sanitizeText(subj.name_cn || subj.name || "", 120),
    originalTitle: sanitizeText(subj.name || "", 150),
    cover: sanitizeCover(subj.images?.common || subj.images?.medium || subj.images?.large || ""),
    airDate: sanitizeText(subj.date || "", 30),
    eps: sanitizeInt(subj.eps || subj.total_episodes || 0, 0, 0, 9999),
    bgmScore:
      typeof rawScore === "number" && rawScore > 0
        ? Math.round(rawScore * 10) / 10
        : null,
    bgmRank: typeof rawRank === "number" && rawRank > 0 ? rawRank : null,
    studio: extractInfoboxField(subj.infobox, ["动画制作", "制作", "出品"], 2, 100),
    directors: extractInfoboxField(subj.infobox, ["导演", "监督"], 3, 120),
    actors: extractInfoboxField(subj.infobox, ["主演", "演员"], 5, 200),
    summary: sanitizeText(subj.summary || "", 2000),
    metaTags: Array.isArray(subj.meta_tags)
      ? subj.meta_tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
      : [],
    platform: sanitizeText(subj.platform || "", 30),
  };
}

async function searchBgm(keyword, limit = 6, mediaType = "anime") {
  const kw = String(keyword || "").trim();
  if (!kw) return [];
  const bgmType = mediaType === "movie" || mediaType === "tv" ? 6 : 2;
  try {
    const res = await fetch(`https://api.bgm.tv/v0/search/subjects?limit=${limit}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": BGM_UA,
      },
      body: JSON.stringify({
        keyword: kw,
        filter: { type: [bgmType] },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = await res.json();
      return (Array.isArray(data.data) ? data.data : [])
        .map(normalizeBgmSubject)
        .filter(Boolean);
    }
  } catch {
  }

  // Fallback to legacy search endpoint + /v0/subjects/:id enrichment
  const legRes = await fetch(
    `https://api.bgm.tv/search/subject/${encodeURIComponent(kw)}?type=${bgmType}&responseGroup=small&max_results=${limit}`,
    {
      headers: { Accept: "application/json", "User-Agent": BGM_UA },
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!legRes.ok) {
    throw new Error(`Bangumi 搜索失败 (${legRes.status})`);
  }
  const legJson = await legRes.json();
  const list = Array.isArray(legJson.list) ? legJson.list.slice(0, limit) : [];
  const detailed = await Promise.all(
    list.map(async (item) => {
      if (!item?.id) return null;
      try {
        const full = await fetchBgmById(item.id);
        if (full) return full;
      } catch {
      }
      const rawImg = item.images?.common || item.images?.large || item.images?.medium || "";
      const safeImg = rawImg.replace(/^http:\/\//i, "https://");
      return {
        bgmId: Number(item.id),
        title: sanitizeText(item.name_cn || item.name || "", 120),
        originalTitle: sanitizeText(item.name || "", 150),
        cover: sanitizeCover(safeImg),
        airDate: sanitizeText(item.air_date || "", 30),
        eps: 0,
        bgmScore: null,
        bgmRank: null,
        studio: "",
        directors: "",
        actors: "",
        summary: sanitizeText(item.summary || "", 2000),
        metaTags: [],
        platform: "",
      };
    })
  );
  return detailed.filter(Boolean);
}

async function fetchBgmById(bgmId) {
  const id = sanitizePositiveIntOrNull(bgmId);
  if (!id) return null;
  const res = await fetch(`https://api.bgm.tv/v0/subjects/${id}`, {
    headers: {
      Accept: "application/json",
      "User-Agent": BGM_UA,
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error(`Bangumi 条目获取失败 (${res.status})`);
  }
  const subj = await res.json();
  return normalizeBgmSubject(subj);
}

function mergeBgmMetadata(existing, meta, force = false) {
  if (!meta) return existing;
  return {
    ...existing,
    bgmId: meta.bgmId || existing.bgmId || null,
    tmdbId: meta.tmdbId || existing.tmdbId || null,
    tmdbType: meta.tmdbType || existing.tmdbType || "",
    imdbId: meta.imdbId || existing.imdbId || "",
    cover: force || !existing.cover ? meta.cover || existing.cover || "" : existing.cover,
    summary: force || !existing.summary ? meta.summary || existing.summary || "" : existing.summary,
    originalTitle:
      force || !existing.originalTitle
        ? meta.originalTitle || existing.originalTitle || ""
        : existing.originalTitle,
    airDate: force || !existing.airDate ? meta.airDate || existing.airDate || "" : existing.airDate,
    studio: force || !existing.studio ? meta.studio || existing.studio || "" : existing.studio,
    directors: force || !existing.directors ? meta.directors || existing.directors || "" : existing.directors,
    actors: force || !existing.actors ? meta.actors || existing.actors || "" : existing.actors,
    bgmScore: meta.bgmScore ?? existing.bgmScore ?? null,
    bgmRank: meta.bgmRank ?? existing.bgmRank ?? null,
    tmdbScore: meta.tmdbScore ?? existing.tmdbScore ?? null,
  };
}

const TMDB_GENRE_ZH = {
  28: "动作",
  12: "冒险",
  16: "动画",
  35: "喜剧",
  80: "犯罪",
  99: "纪录片",
  18: "剧情",
  10751: "家庭",
  14: "奇幻",
  36: "历史",
  27: "恐怖",
  10402: "音乐",
  9648: "悬疑",
  10749: "爱情",
  878: "科幻",
  10770: "电视电影",
  53: "惊悚",
  10752: "战争",
  37: "西部",
  10759: "动作冒险",
  10762: "儿童",
  10763: "新闻",
  10764: "真人秀",
  10765: "科幻奇幻",
  10766: "肥皂剧",
  10767: "脱口秀",
  10768: "战争政治",
};

function mapTmdbGenres(genreIds, genreObjs) {
  const out = [];
  if (Array.isArray(genreObjs)) {
    for (const g of genreObjs) {
      const name = TMDB_GENRE_ZH[Number(g?.id)] || sanitizeText(g?.name || "", 24);
      if (name && !out.includes(name)) out.push(name);
    }
  }
  if (out.length === 0 && Array.isArray(genreIds)) {
    for (const id of genreIds) {
      const name = TMDB_GENRE_ZH[Number(id)];
      if (name && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

async function tmdbFetch(env, path, params = {}, overrideKey = null) {
  let key = typeof overrideKey === "string" ? overrideKey.trim() : "";
  if (!key) {
    const rt = await resolveTmdbRuntime(env);
    key = rt.apiKey;
  }
  if (!key) {
    throw new Error("未配置 TMDB 密钥");
  }
  const u = new URL(`${TMDB_API_BASE}${path.startsWith("/") ? path : `/${path}`}`);
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== "") {
      u.searchParams.set(k, String(v));
    }
  }
  const isBearer = key.includes(".") || key.length > 50;
  const headers = {
    Accept: "application/json",
    "User-Agent": BGM_UA,
  };
  if (isBearer) {
    headers["Authorization"] = `Bearer ${key}`;
  } else {
    u.searchParams.set("api_key", key);
  }
  const res = await fetch(u.toString(), {
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`TMDB 请求失败 (${res.status})`);
  }
  return res.json();
}

function normalizeTmdbListItem(raw, mediaType, tmdbKind) {
  const id = sanitizePositiveIntOrNull(raw?.id);
  if (!id) return null;
  const kind = tmdbKind === "movie" ? "movie" : "tv";
  const effectiveMediaType = VALID_MEDIA_TYPES.includes(mediaType)
    ? mediaType
    : kind === "movie"
      ? "movie"
      : "tv";
  const title = sanitizeText(raw.title || raw.name || raw.original_title || raw.original_name || "", 120);
  if (!title) return null;
  const originalTitle = sanitizeText(raw.original_title || raw.original_name || "", 150);
  const cover = raw.poster_path ? sanitizeCover(`${TMDB_IMG_BASE}${raw.poster_path}`) : "";
  const voteAvg = Number(raw.vote_average);
  const score = Number.isFinite(voteAvg) && voteAvg > 0 ? Math.round(voteAvg * 10) / 10 : null;
  const airDate = sanitizeText(String(raw.release_date || raw.first_air_date || "").slice(0, 10), 30);
  const tags = mapTmdbGenres(raw.genre_ids, raw.genres).slice(0, 4);
  const subtitle = [airDate, tags.slice(0, 2).join(" / ")].filter(Boolean).join(" · ");
  return {
    source: "tmdb",
    sourceId: `tmdb:${kind}:${id}`,
    tmdbId: id,
    tmdbType: kind,
    tmdbScore: score,
    bgmId: null,
    mediaType: effectiveMediaType,
    title,
    originalTitle,
    cover,
    score,
    rank: null,
    airDate,
    eps: kind === "movie" ? 1 : 0,
    tags,
    metaTags: tags,
    studio: "",
    directors: "",
    actors: "",
    summary: sanitizeText(raw.overview || "", 2000),
    subtitle,
    url: `https://www.themoviedb.org/${kind}/${id}`,
  };
}

function buildTmdbDiscoverSpec(collection) {
  const { today, seasonStart, curYear, prevYear, twoYearsAgo, maxDate } = getDiscoverDateBounds();
  const base = { language: "zh-CN", include_adult: "false" };
  const map = {
    anime_season: {
      path: "/discover/tv",
      tmdbKind: "tv",
      params: { ...base, with_genres: "16", with_origin_country: "JP", "first_air_date.gte": seasonStart, "first_air_date.lte": maxDate, sort_by: "popularity.desc" },
    },
    anime_hot: {
      path: "/discover/tv",
      tmdbKind: "tv",
      params: { ...base, with_genres: "16", with_origin_country: "JP", "first_air_date.gte": `${curYear}-01-01`, "first_air_date.lte": maxDate, sort_by: "popularity.desc" },
    },
    anime_rank: {
      path: "/discover/tv",
      tmdbKind: "tv",
      params: { ...base, with_genres: "16", with_origin_country: "JP", "vote_count.gte": "30", sort_by: "vote_average.desc" },
    },
    anime_comedy: {
      path: "/discover/tv",
      tmdbKind: "tv",
      params: { ...base, with_genres: "16,35", with_origin_country: "JP", sort_by: "popularity.desc" },
    },
    anime_movie: {
      path: "/discover/movie",
      tmdbKind: "movie",
      params: { ...base, with_genres: "16", with_origin_country: "JP", "vote_count.gte": "5", sort_by: "popularity.desc" },
    },
    movie_latest: {
      path: "/discover/movie",
      tmdbKind: "movie",
      params: { ...base, "primary_release_date.gte": seasonStart, "primary_release_date.lte": today, sort_by: "popularity.desc" },
    },
    movie_recent: {
      path: "/discover/movie",
      tmdbKind: "movie",
      params: { ...base, "primary_release_date.gte": `${prevYear}-01-01`, "primary_release_date.lte": today, sort_by: "popularity.desc" },
    },
    movie_score: {
      path: "/discover/movie",
      tmdbKind: "movie",
      params: { ...base, "vote_count.gte": "300", sort_by: "vote_average.desc" },
    },
    movie_us: {
      path: "/discover/movie",
      tmdbKind: "movie",
      params: { ...base, with_origin_country: "US|GB", "primary_release_date.gte": `${twoYearsAgo}-01-01`, sort_by: "popularity.desc" },
    },
    movie_jp: {
      path: "/discover/movie",
      tmdbKind: "movie",
      params: { ...base, with_origin_country: "JP", without_genres: "16", "primary_release_date.gte": `${twoYearsAgo}-01-01`, sort_by: "popularity.desc" },
    },
    tv_hot: {
      path: "/discover/tv",
      tmdbKind: "tv",
      params: { ...base, without_genres: "16,10767,10763", sort_by: "popularity.desc" },
    },
    tv_us: {
      path: "/discover/tv",
      tmdbKind: "tv",
      params: { ...base, with_origin_country: "US|GB", without_genres: "16,10767,10763", sort_by: "popularity.desc" },
    },
    tv_domestic: {
      path: "/discover/tv",
      tmdbKind: "tv",
      params: { ...base, with_origin_country: "CN|TW|HK", without_genres: "16,10767,10763", sort_by: "popularity.desc" },
    },
    tv_jp: {
      path: "/discover/tv",
      tmdbKind: "tv",
      params: { ...base, with_origin_country: "JP", without_genres: "16,10767,10763", sort_by: "popularity.desc" },
    },
    tv_kr: {
      path: "/discover/tv",
      tmdbKind: "tv",
      params: { ...base, with_origin_country: "KR", without_genres: "16,10767,10763", sort_by: "popularity.desc" },
    },
  };
  return map[collection] || null;
}

async function fetchTmdbDiscoverList(env, collection, meta, start = 0, count = 18, refresh = false) {
  const spec = buildTmdbDiscoverSpec(collection);
  if (!meta || !spec) {
    throw new Error("不支持的 TMDB 榜单类型");
  }
  const cacheKey = `cache_tmdb_discover_v1_${collection}_${start}_${count}`;
  let staleEntry = null;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json").catch(() => null);
    if (cached && cached.data && Array.isArray(cached.data.items) && cached.data.items.length > 0) {
      const fresh = Date.now() - Number(cached.fetchedAt || 0) < 1800 * 1000;
      if (!refresh && fresh) {
        return cached.data;
      }
      staleEntry = cached.data;
    }
  }

  try {
    const pageSize = 20;
    const firstPage = Math.floor(start / pageSize) + 1;
    const lastPage = Math.floor(Math.max(start, start + count - 1) / pageSize) + 1;
    const pageNums = firstPage === lastPage ? [firstPage] : [firstPage, lastPage];
    const responses = await Promise.all(
      pageNums.map((page) => tmdbFetch(env, spec.path, { ...spec.params, page }))
    );

    const combined = [];
    const seenIds = new Set();
    let totalResults = 0;
    for (const r of responses) {
      if (Number(r?.total_results || 0) > totalResults) {
        totalResults = Number(r.total_results);
      }
      for (const raw of Array.isArray(r?.results) ? r.results : []) {
        if (!raw?.id || seenIds.has(raw.id)) continue;
        seenIds.add(raw.id);
        combined.push(raw);
      }
    }

    const offsetInFirst = start - (firstPage - 1) * pageSize;
    const slicedRaw = combined.slice(offsetInFirst, offsetInFirst + count);
    const items = slicedRaw
      .map((x) => normalizeTmdbListItem(x, meta.mediaType, spec.tmdbKind))
      .filter(Boolean);

    if (items.length > 0) {
      const payload = {
        collection,
        label: meta.label,
        mediaType: meta.mediaType,
        source: "tmdb",
        total: Math.min(Number(totalResults || items.length), 500),
        start,
        count,
        items,
      };
      if (env.ANIME_KV) {
        await env.ANIME_KV.put(
          cacheKey,
          JSON.stringify({ fetchedAt: Date.now(), data: payload }),
          { expirationTtl: 1209600 }
        ).catch(() => {});
      }
      return payload;
    }
    throw new Error("TMDB 返回列表为空");
  } catch (err) {
    if (staleEntry && Array.isArray(staleEntry.items) && staleEntry.items.length > 0) {
      return {
        ...staleEntry,
        stale: true,
        sourceNote: "TMDB 接口临时波动，当前展示历史缓存",
      };
    }
    throw err;
  }
}

async function fetchTmdbDetail(env, kind, tmdbKind, tmdbId) {
  if (!VALID_MEDIA_TYPES.includes(kind)) {
    throw new Error("无效的影视类型");
  }
  const id = sanitizePositiveIntOrNull(tmdbId);
  const normKind = tmdbKind === "movie" ? "movie" : "tv";
  if (!id) {
    throw new Error("无效的 TMDB 条目 ID");
  }
  const cacheKey = `cache_tmdb_detail_v1_${normKind}_${id}`;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json").catch(() => null);
    if (cached && cached.tmdbId) {
      return { ...cached, mediaType: kind };
    }
  }

  const d = await tmdbFetch(env, `/${normKind}/${id}`, {
    language: "zh-CN",
    append_to_response: "credits,external_ids",
  });
  if (!d || !d.id) {
    throw new Error("未找到 TMDB 条目详情");
  }

  let rawOverview = sanitizeText(d.overview || "", 2000);
  if (!rawOverview) {
    try {
      const enData = await tmdbFetch(env, `/${normKind}/${id}`, { language: "en-US" });
      rawOverview = sanitizeText(enData?.overview || "", 2000);
    } catch {
    }
  }
  const summary = await ensureChineseSummary(env, rawOverview);

  const voteAvg = Number(d.vote_average);
  const score = Number.isFinite(voteAvg) && voteAvg > 0 ? Math.round(voteAvg * 10) / 10 : null;
  const crew = Array.isArray(d.credits?.crew) ? d.credits.crew : [];
  let directorsList = [];
  if (normKind === "tv" && Array.isArray(d.created_by) && d.created_by.length > 0) {
    directorsList = d.created_by.map((x) => String(x?.name || "").trim()).filter(Boolean);
  }
  if (directorsList.length === 0) {
    directorsList = crew
      .filter((x) => x && (x.job === "Director" || x.job === "Series Director"))
      .map((x) => String(x.name || "").trim())
      .filter(Boolean);
  }
  const directors = [...new Set(directorsList)].slice(0, 3).join(" / ").slice(0, 120);

  const actors = (Array.isArray(d.credits?.cast) ? d.credits.cast : [])
    .map((x) => String(x?.name || "").trim())
    .filter(Boolean)
    .slice(0, 5)
    .join(" / ")
    .slice(0, 200);

  const studiosRaw = Array.isArray(d.production_companies) && d.production_companies.length > 0
    ? d.production_companies
    : Array.isArray(d.networks)
      ? d.networks
      : [];
  const studio = studiosRaw
    .map((x) => String(x?.name || "").trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(" / ")
    .slice(0, 100);

  const imdbRaw = sanitizeText(d.external_ids?.imdb_id || d.imdb_id || "", 20);
  const imdbId = /^tt\d+$/i.test(imdbRaw) ? imdbRaw : "";
  const title = sanitizeText(d.title || d.name || d.original_title || d.original_name || "", 120);
  const originalTitle = sanitizeText(d.original_title || d.original_name || "", 150);
  const cover = d.poster_path ? sanitizeCover(`${TMDB_IMG_BASE}${d.poster_path}`) : "";
  const airDate = sanitizeText(String(d.release_date || d.first_air_date || "").slice(0, 10), 30);
  const genres = mapTmdbGenres(null, d.genres).slice(0, 6);
  const episodesCount = normKind === "movie" ? 1 : sanitizeInt(d.number_of_episodes || 0, 0, 0, 9999);

  const detail = {
    source: "tmdb",
    sourceId: `tmdb:${normKind}:${id}`,
    tmdbId: id,
    tmdbType: normKind,
    tmdbScore: score,
    bgmId: null,
    imdbId,
    mediaType: kind,
    title,
    originalTitle,
    cover,
    airDate,
    score,
    rank: null,
    genres,
    episodesCount,
    studio,
    directors,
    actors,
    summary,
    url: `https://www.themoviedb.org/${normKind}/${id}`,
  };
  if (env.ANIME_KV && detail.title) {
    await env.ANIME_KV.put(cacheKey, JSON.stringify(detail), { expirationTtl: 86400 }).catch(() => {});
  }
  return detail;
}

async function searchTmdb(env, keyword, limit = 6, mediaType = "anime") {
  const kw = String(keyword || "").trim();
  if (!kw) return [];
  if (mediaType === "movie") {
    const json = await tmdbFetch(env, "/search/movie", { query: kw, language: "zh-CN", include_adult: "false" });
    return (Array.isArray(json?.results) ? json.results : [])
      .slice(0, limit)
      .map((r) => normalizeTmdbListItem(r, "movie", "movie"))
      .filter(Boolean);
  }
  if (mediaType === "tv") {
    const json = await tmdbFetch(env, "/search/tv", { query: kw, language: "zh-CN", include_adult: "false" });
    return (Array.isArray(json?.results) ? json.results : [])
      .slice(0, limit)
      .map((r) => normalizeTmdbListItem(r, "tv", "tv"))
      .filter(Boolean);
  }
  const [tvJson, mvJson] = await Promise.all([
    tmdbFetch(env, "/search/tv", { query: kw, language: "zh-CN", include_adult: "false" }).catch(() => ({ results: [] })),
    tmdbFetch(env, "/search/movie", { query: kw, language: "zh-CN", include_adult: "false" }).catch(() => ({ results: [] })),
  ]);
  const combined = [];
  for (const r of Array.isArray(tvJson?.results) ? tvJson.results : []) {
    combined.push({ raw: r, kind: "tv" });
  }
  for (const r of Array.isArray(mvJson?.results) ? mvJson.results : []) {
    combined.push({ raw: r, kind: "movie" });
  }
  combined.sort((a, b) => {
    const aIsAnim = Array.isArray(a.raw?.genre_ids) && a.raw.genre_ids.includes(16) ? 1 : 0;
    const bIsAnim = Array.isArray(b.raw?.genre_ids) && b.raw.genre_ids.includes(16) ? 1 : 0;
    if (bIsAnim !== aIsAnim) return bIsAnim - aIsAnim;
    const aIsJp = Array.isArray(a.raw?.origin_country) && a.raw.origin_country.includes("JP") ? 1 : 0;
    const bIsJp = Array.isArray(b.raw?.origin_country) && b.raw.origin_country.includes("JP") ? 1 : 0;
    if (bIsJp !== aIsJp) return bIsJp - aIsJp;
    return Number(b.raw?.popularity || 0) - Number(a.raw?.popularity || 0);
  });
  return combined
    .slice(0, limit)
    .map(({ raw, kind }) => normalizeTmdbListItem(raw, "anime", kind))
    .filter(Boolean);
}

async function fetchTmdbSeries(env, tmdbKind, tmdbId) {
  const id = sanitizePositiveIntOrNull(tmdbId);
  const kind = tmdbKind === "movie" ? "movie" : "tv";
  if (!id) {
    throw new Error("缺少 TMDB ID");
  }
  const d = await tmdbFetch(env, `/${kind}/${id}`, { language: "zh-CN" });
  const subjectTitle = sanitizeText(d?.title || d?.name || "", 120);
  const relations = [];
  const groups = {};
  const groupOrder = [];

  if (kind === "movie" && d?.belongs_to_collection?.id) {
    const col = await tmdbFetch(env, `/collection/${d.belongs_to_collection.id}`, { language: "zh-CN" });
    const parts = Array.isArray(col?.parts) ? col.parts : [];
    const list = parts
      .filter((p) => p && Number(p.id) !== id)
      .map((p) => ({
        id: Number(p.id),
        tmdbId: Number(p.id),
        tmdbType: "movie",
        source: "tmdb",
        title: sanitizeText(p.title || p.original_title || "", 120),
        originalTitle: sanitizeText(p.original_title || "", 150),
        cover: p.poster_path ? sanitizeCover(`${TMDB_IMG_BASE}${p.poster_path}`) : "",
        subjectType: 6,
        relation: "系列合集",
        score: typeof p.vote_average === "number" && p.vote_average > 0 ? Math.round(p.vote_average * 10) / 10 : null,
        airDate: sanitizeText(String(p.release_date || "").slice(0, 10), 30),
        eps: 1,
      }))
      .sort((a, b) => String(a.airDate || "9999").localeCompare(String(b.airDate || "9999")));
    if (list.length > 0) {
      relations.push(...list);
      groups["系列合集"] = list;
      groupOrder.push("系列合集");
    }
  } else if (kind === "tv" && Array.isArray(d?.seasons)) {
    const list = d.seasons
      .filter((s) => s && s.season_number !== undefined)
      .sort((a, b) => {
        const sa = Number(a.season_number || 0);
        const sb = Number(b.season_number || 0);
        if (sa === 0 && sb !== 0) return 1;
        if (sb === 0 && sa !== 0) return -1;
        return sa - sb;
      })
      .map((s) => ({
        id: Number(s.id || id),
        tmdbId: id,
        tmdbType: "tv",
        seasonNumber: Number(s.season_number || 0),
        isSeason: true,
        source: "tmdb",
        title: sanitizeText(s.name || (Number(s.season_number) === 0 ? "特别篇" : `第 ${s.season_number} 季`), 120),
        originalTitle: "",
        cover: s.poster_path ? sanitizeCover(`${TMDB_IMG_BASE}${s.poster_path}`) : "",
        subjectType: 2,
        relation: "分季列表",
        score: typeof s.vote_average === "number" && s.vote_average > 0 ? Math.round(s.vote_average * 10) / 10 : null,
        airDate: sanitizeText(String(s.air_date || "").slice(0, 10), 30),
        eps: Number(s.episode_count || 0),
      }));
    if (list.length > 1 || (list.length === 1 && list[0].eps > 0)) {
      relations.push(...list);
      groups["分季列表"] = list;
      groupOrder.push("分季列表");
    }
  }

  return {
    source: "tmdb",
    tmdbId: id,
    tmdbType: kind,
    subjectTitle,
    relations,
    groups,
    groupOrder,
    hasRelations: relations.length > 0,
    animeCount: 0,
    indirectCount: 0,
  };
}

async function resolveItemMeta(env, rt, item, explicitBgmId = null, explicitTmdb = null) {
  const mediaType = item.mediaType || "anime";
  const reqTmdbId = sanitizePositiveIntOrNull(explicitTmdb?.tmdbId ?? item.tmdbId);
  const reqTmdbType =
    explicitTmdb?.tmdbType ||
    item.tmdbType ||
    (mediaType === "movie" ? "movie" : "tv");

  const shouldTryTmdb =
    rt &&
    rt.configured &&
    (reqTmdbId || (!explicitBgmId && rt.useTmdbFor(mediaType)));

  if (shouldTryTmdb) {
    try {
      let detail = null;
      if (reqTmdbId) {
        detail = await fetchTmdbDetail(env, mediaType, reqTmdbType, reqTmdbId);
      } else {
        const list = await searchTmdb(env, item.title, 1, mediaType);
        if (list[0]) {
          detail = await fetchTmdbDetail(env, mediaType, list[0].tmdbType, list[0].tmdbId);
        }
      }
      if (detail) {
        return {
          tmdbId: detail.tmdbId,
          tmdbType: detail.tmdbType,
          tmdbScore: detail.score,
          imdbId: detail.imdbId || "",
          bgmId: null,
          bgmScore: null,
          bgmRank: null,
          title: detail.title,
          originalTitle: detail.originalTitle,
          cover: detail.cover,
          airDate: detail.airDate,
          eps: detail.episodesCount,
          studio: detail.studio,
          directors: detail.directors,
          actors: detail.actors,
          summary: detail.summary,
          metaTags: detail.genres || [],
        };
      }
    } catch {
    }
  }

  const targetBgmId =
    sanitizePositiveIntOrNull(explicitBgmId) || item.bgmId || SEED_BGM_MAP.get(item.id) || null;
  if (targetBgmId) {
    const byId = await fetchBgmById(targetBgmId);
    if (byId) return byId;
  }
  const list = await searchBgm(item.title, 1, mediaType);
  return list[0] || null;
}

const DISCOVER_GENERIC_TAGS = new Set(["电影", "电视剧", "日本", "美国", "欧美", "中国", "华语", "韩国"]);

function getDiscoverDateBounds() {
  const today = todayString();
  const curYear = Number(today.slice(0, 4)) || 2026;
  const seasonStart = new Date(Date.now() + 8 * 3600 * 1000 - 95 * 86400 * 1000)
    .toISOString()
    .slice(0, 10);
  return {
    today,
    seasonStart,
    curYear,
    prevYear: curYear - 1,
    twoYearsAgo: curYear - 2,
    maxDate: `${curYear}-12-31`,
  };
}

function buildBgmDiscoverBody(collection) {
  const { today, seasonStart, curYear, prevYear, twoYearsAgo, maxDate } = getDiscoverDateBounds();
  const map = {
    anime_season: { sort: "heat", filter: { type: [2], air_date: [`>=${seasonStart}`, `<=${maxDate}`] } },
    anime_hot: { sort: "heat", filter: { type: [2], air_date: [`>=${curYear}-01-01`, `<=${maxDate}`] } },
    anime_rank: { sort: "rank", filter: { type: [2], air_date: [`>=${prevYear}-01-01`, `<=${today}`] } },
    anime_comedy: { sort: "heat", filter: { type: [2], meta_tags: ["喜剧"], air_date: [`>=${twoYearsAgo}-01-01`, `<=${maxDate}`] } },
    anime_movie: { sort: "heat", filter: { type: [2], meta_tags: ["剧场版"], air_date: [`>=${prevYear}-01-01`, `<=${maxDate}`] } },
    movie_latest: { sort: "heat", filter: { type: [6], meta_tags: ["电影"], air_date: [`>=${curYear}-01-01`, `<=${maxDate}`] } },
    movie_recent: { sort: "heat", filter: { type: [6], meta_tags: ["电影"], air_date: [`>=${prevYear}-01-01`, `<=${maxDate}`] } },
    movie_score: { sort: "score", filter: { type: [6], meta_tags: ["电影"], air_date: [`>=${twoYearsAgo}-01-01`, `<=${maxDate}`] } },
    movie_us: { sort: "heat", filter: { type: [6], meta_tags: ["电影", "欧美"], air_date: [`>=${prevYear}-01-01`, `<=${maxDate}`] } },
    movie_jp: { sort: "heat", filter: { type: [6], meta_tags: ["电影", "日本"], air_date: [`>=${prevYear}-01-01`, `<=${maxDate}`] } },
    tv_hot: { sort: "heat", filter: { type: [6], meta_tags: ["电视剧"], air_date: [`>=${prevYear}-06-01`, `<=${maxDate}`] } },
    tv_us: { sort: "heat", filter: { type: [6], meta_tags: ["电视剧", "欧美"], air_date: [`>=${prevYear}-01-01`, `<=${maxDate}`] } },
    tv_domestic: { sort: "heat", filter: { type: [6], meta_tags: ["电视剧", "华语"], air_date: [`>=${twoYearsAgo}-01-01`, `<=${maxDate}`] } },
    tv_jp: { sort: "heat", filter: { type: [6], meta_tags: ["电视剧", "日本"], air_date: [`>=${prevYear}-01-01`, `<=${maxDate}`] } },
    tv_kr: { sort: "heat", filter: { type: [6], meta_tags: ["电视剧", "韩国"], air_date: [`>=${twoYearsAgo}-01-01`, `<=${maxDate}`] } },
  };
  return map[collection] || null;
}

function normalizeBgmDiscoverItem(subj, mediaType) {
  const norm = normalizeBgmSubject(subj);
  if (!norm) return null;
  const filteredTags = norm.metaTags.filter((t) => !DISCOVER_GENERIC_TAGS.has(t));
  const tags = (filteredTags.length > 0 ? filteredTags : norm.metaTags).slice(0, 4);
  const subtitle = [
    norm.airDate,
    norm.platform || tags.slice(0, 2).join(" / "),
    norm.directors,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    source: "bgm",
    sourceId: String(norm.bgmId),
    bgmId: norm.bgmId,
    mediaType,
    title: norm.title,
    originalTitle: norm.originalTitle,
    cover: norm.cover,
    score: norm.bgmScore,
    rank: norm.bgmRank,
    airDate: norm.airDate,
    eps: mediaType === "movie" ? norm.eps || 1 : norm.eps,
    tags,
    studio: norm.studio,
    directors: norm.directors,
    actors: norm.actors,
    summary: norm.summary,
    subtitle,
    url: `https://bgm.tv/subject/${norm.bgmId}`,
  };
}

const GENRE_ZH_MAP = {
  Action: "动作",
  Adventure: "冒险",
  Animation: "动画",
  Biography: "传记",
  Comedy: "喜剧",
  Crime: "犯罪",
  Documentary: "纪录片",
  Drama: "剧情",
  Family: "家庭",
  Fantasy: "奇幻",
  History: "历史",
  Horror: "恐怖",
  Music: "音乐",
  Musical: "歌舞",
  Mystery: "悬疑",
  Romance: "爱情",
  "Sci-Fi": "科幻",
  Sport: "运动",
  Thriller: "惊悚",
  War: "战争",
  Western: "西部",
};

function mapGenresToZh(genres) {
  if (!Array.isArray(genres)) return [];
  return genres
    .map((g) => {
      const k = String(g || "").trim();
      return GENRE_ZH_MAP[k] || k;
    })
    .filter(Boolean)
    .slice(0, 4);
}

async function fetchAnimeCalendarFallback(env, collection, meta, start = 0, count = 18) {
  const cacheKey = "cache_bgm_calendar_v1";
  let all = null;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json");
    if (Array.isArray(cached) && cached.length > 0) {
      all = cached;
    }
  }
  if (!all) {
    const res = await fetch("https://api.bgm.tv/calendar", {
      headers: { Accept: "application/json", "User-Agent": BGM_UA },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      throw new Error(`Bangumi 放送表获取失败 (${res.status})`);
    }
    const days = await res.json();
    const seen = new Set();
    const merged = [];
    for (const day of Array.isArray(days) ? days : []) {
      const dayLabel = day?.weekday?.cn || "";
      for (const item of Array.isArray(day?.items) ? day.items : []) {
        if (!item?.id || seen.has(item.id)) continue;
        seen.add(item.id);
        const rawImg = item.images?.common || item.images?.large || item.images?.medium || "";
        const cover = sanitizeCover(rawImg.replace(/^http:\/\//i, "https://"));
        const score =
          typeof item.rating?.score === "number" && item.rating.score > 0
            ? Math.round(item.rating.score * 10) / 10
            : null;
        const rank = typeof item.rating?.rank === "number" && item.rating.rank > 0 ? item.rating.rank : null;
        const airDate = sanitizeText(item.air_date || "", 30);
        const title = sanitizeText(item.name_cn || item.name || "", 120);
        const originalTitle = sanitizeText(item.name || "", 150);
        merged.push({
          source: "bgm",
          sourceId: String(item.id),
          bgmId: Number(item.id),
          mediaType: "anime",
          title,
          originalTitle,
          cover,
          score,
          rank,
          airDate,
          eps: 0,
          tags: dayLabel ? [dayLabel + "更新", "当季新番"] : ["当季新番"],
          studio: "",
          directors: "",
          actors: "",
          summary: sanitizeText(item.summary || "", 2000),
          subtitle: [airDate, dayLabel ? dayLabel + "更新" : "", rank ? "#" + rank : ""]
            .filter(Boolean)
            .join(" · "),
          url: `https://bgm.tv/subject/${item.id}`,
        });
      }
    }
    all = merged;
    if (env.ANIME_KV && all.length > 0) {
      await env.ANIME_KV.put(cacheKey, JSON.stringify(all), { expirationTtl: 1800 });
    }
  }

  let list = all.slice();
  if (collection === "anime_rank") {
    list.sort((a, b) => (b.score || 0) - (a.score || 0));
  }
  const sliced = list.slice(start, start + count);
  return {
    collection,
    label: meta.label,
    mediaType: "anime",
    total: list.length,
    start,
    count,
    fallback: true,
    sourceNote: "Bangumi 搜索维护中，当前展示当季放送表（点开可看中文详情）",
    items: sliced,
  };
}

async function fetchCinemetaDiscoverFallback(env, collection, meta, start = 0, count = 18) {
  const catalogType = meta.mediaType === "tv" ? "series" : "movie";
  const cacheKey = `cache_cinemeta_${catalogType}_v1`;
  let all = null;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json");
    if (Array.isArray(cached) && cached.length > 0) {
      all = cached;
    }
  }
  if (!all) {
    const res = await fetch(`https://v3-cinemeta.strem.io/catalog/${catalogType}/top.json`, {
      headers: { Accept: "application/json", "User-Agent": BGM_UA },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      throw new Error(`备用影视源请求失败 (${res.status})`);
    }
    const json = await res.json();
    const metas = Array.isArray(json.metas) ? json.metas : [];
    all = metas
      .filter((m) => m && m.id && m.name)
      .map((m) => {
        const tags = mapGenresToZh(m.genres);
        const year = sanitizeText(m.releaseInfo || m.year || "", 20);
        const scoreNum = Number(m.imdbRating);
        const score = Number.isFinite(scoreNum) && scoreNum > 0 ? Math.round(scoreNum * 10) / 10 : null;
        return {
          source: "cinemeta",
          sourceId: String(m.id),
          bgmId: null,
          imdbId: String(m.id),
          mediaType: meta.mediaType,
          title: sanitizeText(m.name, 120),
          originalTitle: sanitizeText(m.name, 150),
          cover: sanitizeCover(m.poster || ""),
          score,
          rank: null,
          airDate: year,
          eps: meta.mediaType === "movie" ? 1 : 0,
          tags,
          studio: "",
          directors: "",
          actors: "",
          summary: sanitizeText(m.description || "", 2000),
          subtitle: [year, tags.slice(0, 2).join(" / ")].filter(Boolean).join(" · "),
          url: `https://www.imdb.com/title/${encodeURIComponent(String(m.id))}/`,
        };
      });
    if (env.ANIME_KV && all.length > 0) {
      await env.ANIME_KV.put(cacheKey, JSON.stringify(all), { expirationTtl: 1800 });
    }
  }

  let list = all.slice();
  if (collection === "movie_score") {
    list.sort((a, b) => (b.score || 0) - (a.score || 0));
  }
  const sliced = list.slice(start, start + count);
  return {
    collection,
    label: meta.label,
    mediaType: meta.mediaType,
    total: list.length,
    start,
    count,
    fallback: true,
    sourceNote: "Bangumi 搜索维护中，已自动切换备用影视源（点开自动译为中文）",
    items: sliced,
  };
}

async function fetchCinemetaDetail(env, kind, imdbId) {
  const cacheKey = `cache_cinemeta_detail_v1_${imdbId}`;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json");
    if (cached && cached.sourceId) {
      return { ...cached, mediaType: kind };
    }
  }

  const catalogType = kind === "tv" ? "series" : "movie";
  const res = await fetch(`https://v3-cinemeta.strem.io/meta/${catalogType}/${encodeURIComponent(imdbId)}.json`, {
    headers: { Accept: "application/json", "User-Agent": BGM_UA },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`备用影视详情获取失败 (${res.status})`);
  }
  const json = await res.json();
  const m = json?.meta;
  if (!m || !m.id) {
    throw new Error("未找到条目详情");
  }
  const scoreNum = Number(m.imdbRating);
  const score = Number.isFinite(scoreNum) && scoreNum > 0 ? Math.round(scoreNum * 10) / 10 : null;
  const rawDesc = sanitizeText(m.description || "", 2000);
  const translatedSummary = await ensureChineseSummary(env, rawDesc);
  const detail = {
    source: "cinemeta",
    sourceId: String(m.id),
    bgmId: null,
    imdbId: String(m.id),
    mediaType: kind,
    title: sanitizeText(m.name || "", 120),
    originalTitle: sanitizeText(m.name || "", 150),
    cover: sanitizeCover(m.poster || ""),
    airDate: sanitizeText(m.releaseInfo || m.year || "", 30),
    score,
    rank: null,
    genres: mapGenresToZh(m.genres),
    episodesCount:
      kind === "movie"
        ? 1
        : Array.isArray(m.videos) && m.videos.length > 0
          ? m.videos.length
          : 0,
    studio: "",
    directors: Array.isArray(m.director)
      ? m.director.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 3).join(" / ").slice(0, 120)
      : "",
    actors: Array.isArray(m.cast)
      ? m.cast.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 5).join(" / ").slice(0, 200)
      : "",
    summary: translatedSummary,
    url: `https://www.imdb.com/title/${encodeURIComponent(String(m.id))}/`,
  };
  if (env.ANIME_KV && detail.title) {
    await env.ANIME_KV.put(cacheKey, JSON.stringify(detail), { expirationTtl: 86400 });
  }
  return detail;
}

function bgmSubjectHeat(subj) {
  const col = subj?.collection || {};
  const wish = Number(col.wish || 0);
  const collect = Number(col.collect || 0);
  const doing = Number(col.doing || 0);
  const onHold = Number(col.on_hold || 0);
  const votes = Number(subj?.rating?.total || 0);
  const hasCover = subj?.images?.common || subj?.images?.large ? 5 : 0;
  return collect * 1.2 + doing * 2.2 + wish * 0.7 + onHold * 0.5 + votes * 1.5 + hasCover;
}

function hasAnyTag(subj, wantedList) {
  const wanted = new Set(wantedList.map((w) => String(w || "").trim().toLowerCase()));
  const pool = [];
  if (Array.isArray(subj?.meta_tags)) {
    for (const t of subj.meta_tags) pool.push(t);
  }
  if (Array.isArray(subj?.tags)) {
    for (const t of subj.tags) {
      if (t?.name) pool.push(t.name);
    }
  }
  if (subj?.platform) pool.push(subj.platform);
  return pool.some((t) => wanted.has(String(t || "").trim().toLowerCase()));
}

async function fetchBgmSubjectsCatalog(env, collection, meta, start = 0, count = 18, refresh = false) {
  const cacheKey = `cache_bgm_subj_catalog_v1_${collection}`;
  let staleItems = null;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json");
    if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
      const fresh = Date.now() - Number(cached.fetchedAt || 0) < 1800 * 1000;
      if (!refresh && fresh) {
        return {
          collection,
          label: meta.label,
          mediaType: meta.mediaType,
          total: cached.items.length,
          start,
          count,
          items: cached.items.slice(start, start + count),
        };
      }
      staleItems = cached.items;
    }
  }

  const { curYear, prevYear, twoYearsAgo } = getDiscoverDateBounds();
  const base = "https://api.bgm.tv/v0/subjects";
  const urlMap = {
    movie_latest: [
      `${base}?type=6&cat=6002&year=${curYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${curYear}&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${curYear}&limit=50&offset=50`,
    ],
    movie_recent: [
      `${base}?type=6&cat=6002&year=${curYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${prevYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${curYear}&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${prevYear}&limit=50&offset=0`,
    ],
    movie_score: [
      `${base}?type=6&cat=6002&year=${curYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${prevYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${twoYearsAgo}&sort=rank&limit=50&offset=0`,
    ],
    movie_us: [
      `${base}?type=6&cat=6002&year=${curYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${prevYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${curYear}&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${prevYear}&limit=50&offset=0`,
    ],
    movie_jp: [
      `${base}?type=6&cat=6002&year=${curYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${prevYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${curYear}&limit=50&offset=0`,
      `${base}?type=6&cat=6002&year=${prevYear}&limit=50&offset=0`,
    ],
    tv_hot: [
      `${base}?type=6&cat=1&year=${curYear}&limit=40&offset=0`,
      `${base}?type=6&cat=2&year=${curYear}&limit=40&offset=0`,
      `${base}?type=6&cat=3&year=${curYear}&limit=40&offset=0`,
      `${base}?type=6&cat=6001&year=${curYear}&limit=40&offset=0`,
      `${base}?type=6&year=${curYear}&sort=rank&limit=50&offset=0`,
    ],
    tv_us: [
      `${base}?type=6&cat=2&year=${curYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=2&year=${curYear}&limit=50&offset=0`,
      `${base}?type=6&cat=2&year=${prevYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=2&year=${prevYear}&limit=50&offset=0`,
    ],
    tv_domestic: [
      `${base}?type=6&cat=3&year=${curYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=3&year=${curYear}&limit=50&offset=0`,
      `${base}?type=6&cat=3&year=${prevYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=3&year=${prevYear}&limit=50&offset=0`,
    ],
    tv_jp: [
      `${base}?type=6&cat=1&year=${curYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=1&year=${curYear}&limit=50&offset=0`,
      `${base}?type=6&cat=1&year=${prevYear}&sort=rank&limit=50&offset=0`,
      `${base}?type=6&cat=1&year=${prevYear}&limit=50&offset=0`,
    ],
    tv_kr: [
      `${base}?type=6&cat=6001&year=${curYear}&limit=50&offset=0`,
      `${base}?type=6&cat=6001&year=${prevYear}&limit=50&offset=0`,
      `${base}?type=6&cat=6001&year=${twoYearsAgo}&limit=50&offset=0`,
    ],
  };

  const urls = urlMap[collection];
  if (!urls || urls.length === 0) return null;

  try {
    const pages = await Promise.all(
      urls.map(async (u) => {
        const res = await fetch(u, {
          headers: { Accept: "application/json", "User-Agent": BGM_UA },
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) return [];
        const json = await res.json();
        return Array.isArray(json.data) ? json.data : [];
      })
    );

    const byId = new Map();
    for (const arr of pages) {
      for (const s of arr) {
        if (!s || !s.id || byId.has(s.id)) continue;
        byId.set(s.id, s);
      }
    }

    let rawList = Array.from(byId.values());
    if (collection === "movie_us") {
      rawList = rawList.filter((s) => hasAnyTag(s, ["欧美", "美国", "英国"]));
    } else if (collection === "movie_jp") {
      rawList = rawList.filter((s) => hasAnyTag(s, ["日本"]));
    } else if (collection === "tv_hot") {
      rawList = rawList.filter(
        (s) => !["电影", "演出", "综艺"].includes(s.platform) && !hasAnyTag(s, ["电影"])
      );
    } else if (collection === "tv_kr") {
      rawList = rawList.filter((s) => hasAnyTag(s, ["韩国", "韩剧"]));
    } else if (collection === "movie_score") {
      rawList = rawList.filter((s) => Number(s?.rating?.score || 0) > 0);
    }

    if (collection === "movie_score") {
      rawList.sort((a, b) => {
        const sd = Number(b?.rating?.score || 0) - Number(a?.rating?.score || 0);
        if (sd !== 0) return sd;
        return bgmSubjectHeat(b) - bgmSubjectHeat(a);
      });
    } else {
      rawList.sort((a, b) => bgmSubjectHeat(b) - bgmSubjectHeat(a));
    }

    const items = rawList
      .map((s) => normalizeBgmDiscoverItem(s, meta.mediaType))
      .filter(Boolean);

    if (items.length > 0) {
      if (env.ANIME_KV) {
        await env.ANIME_KV.put(
          cacheKey,
          JSON.stringify({ fetchedAt: Date.now(), items }),
          { expirationTtl: 1209600 }
        );
      }
      return {
        collection,
        label: meta.label,
        mediaType: meta.mediaType,
        total: items.length,
        start,
        count,
        items: items.slice(start, start + count),
      };
    }
  } catch {
  }

  if (staleItems && staleItems.length > 0) {
    return {
      collection,
      label: meta.label,
      mediaType: meta.mediaType,
      total: staleItems.length,
      start,
      count,
      stale: true,
      sourceNote: "当前展示历史缓存",
      items: staleItems.slice(start, start + count),
    };
  }
  return null;
}

async function fetchBgmDiscoverList(env, collection, start = 0, count = 18, refresh = false) {
  const meta = DISCOVER_COLLECTIONS[collection];
  const reqBody = buildBgmDiscoverBody(collection);
  if (!meta || !reqBody) {
    throw new Error("不支持的榜单类型");
  }
  const cacheKey = `cache_bgm_discover_v2_${collection}_${start}_${count}`;
  const legacyKey = `cache_bgm_discover_${collection}_${start}_${count}`;
  let staleEntry = null;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json");
    if (cached && cached.data && Array.isArray(cached.data.items) && cached.data.items.length > 0) {
      const fresh = Date.now() - Number(cached.fetchedAt || 0) < 1800 * 1000;
      if (!refresh && fresh) {
        return cached.data;
      }
      staleEntry = cached.data;
    } else {
      const legacy = await env.ANIME_KV.get(legacyKey, "json");
      if (legacy && Array.isArray(legacy.items) && legacy.items.length > 0) {
        staleEntry = legacy;
      }
    }
  }

  const apiUrl = `https://api.bgm.tv/v0/search/subjects?limit=${count}&offset=${start}`;
  let lastStatus = 0;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": BGM_UA,
        },
        body: JSON.stringify(reqBody),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const json = await res.json();
        const rawItems = Array.isArray(json.data) ? json.data : [];
        const items = rawItems.map((x) => normalizeBgmDiscoverItem(x, meta.mediaType)).filter(Boolean);
        if (items.length > 0) {
          const payload = {
            collection,
            label: meta.label,
            mediaType: meta.mediaType,
            total: Number(json.total || items.length),
            start,
            count,
            items,
          };
          if (env.ANIME_KV) {
            await env.ANIME_KV.put(
              cacheKey,
              JSON.stringify({ fetchedAt: Date.now(), data: payload }),
              { expirationTtl: 1209600 }
            );
          }
          return payload;
        }
        break;
      }
      lastStatus = res.status;
      if (res.status !== 502 && res.status !== 503 && res.status !== 504) {
        break;
      }
    } catch (err) {
      lastErr = err;
    }
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 350));
    }
  }

  if (meta.mediaType !== "anime") {
    const catalogRes = await fetchBgmSubjectsCatalog(env, collection, meta, start, count, refresh);
    if (catalogRes && catalogRes.total > 0) {
      return catalogRes;
    }
  }

  if (staleEntry && Array.isArray(staleEntry.items) && staleEntry.items.length > 0) {
    return {
      ...staleEntry,
      stale: true,
      sourceNote: "Bangumi 搜索临时维护，当前展示历史缓存",
    };
  }

  if (meta.mediaType === "anime") {
    return fetchAnimeCalendarFallback(env, collection, meta, start, count);
  }
  try {
    return await fetchCinemetaDiscoverFallback(env, collection, meta, start, count);
  } catch {
    throw new Error(
      lastStatus ? `Bangumi 榜单请求失败 (${lastStatus})` : lastErr?.message || "榜单加载失败"
    );
  }
}

function detectNonChineseLang(text) {
  if (!text || typeof text !== "string") return null;
  const kana = (text.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
  const hangul = (text.match(/[\uac00-\ud7af]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;

  if (kana >= 3 && kana / Math.max(1, cjk + kana) >= 0.08) return "japanese";
  if (hangul >= 4 && hangul > cjk) return "korean";
  if (latin >= 20 && (cjk < 8 || latin > cjk * 3)) return "english";
  return null;
}

function splitTranslateChunks(text, maxLen = 600) {
  const paras = String(text).split(/\r?\n/);
  const chunks = [];
  let buf = "";
  for (const p of paras) {
    const trimmed = p.trim();
    if (!trimmed) continue;
    if (buf && buf.length + trimmed.length + 1 > maxLen) {
      chunks.push(buf);
      buf = "";
    }
    if (trimmed.length <= maxLen) {
      buf = buf ? `${buf}\n${trimmed}` : trimmed;
    } else {
      if (buf) {
        chunks.push(buf);
        buf = "";
      }
      for (let i = 0; i < trimmed.length; i += maxLen) {
        chunks.push(trimmed.slice(i, i + maxLen));
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

async function sha256Hex(text) {
  const bytes = await sha256Bytes(text);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

async function translateChunkToChinese(env, text, sourceLang) {
  if (env.AI && typeof env.AI.run === "function") {
    try {
      const res = await env.AI.run("@cf/meta/m2m100-1.2b", {
        text,
        source_lang: sourceLang,
        target_lang: "chinese",
      });
      const out = typeof res?.translated_text === "string" ? res.translated_text.trim() : "";
      if (out) return out;
    } catch {
    }
  }

  const langCode = sourceLang === "japanese" ? "ja" : sourceLang === "korean" ? "ko" : "en";
  try {
    const apiUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 480))}&langpair=${langCode}|zh-CN`;
    const res = await fetch(apiUrl, { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const j = await res.json();
      const out = typeof j?.responseData?.translatedText === "string" ? j.responseData.translatedText.trim() : "";
      if (out && !out.toUpperCase().includes("MYMEMORY WARNING")) {
        return out;
      }
    }
  } catch {
  }
  return "";
}

async function ensureChineseSummary(env, summary) {
  const clean = sanitizeText(summary || "", 2000);
  if (!clean) return "";
  const sourceLang = detectNonChineseLang(clean);
  if (!sourceLang) return clean;

  const hash = (await sha256Hex(`${sourceLang}:${clean}`)).slice(0, 24);
  const cacheKey = `cache_zh_v1_${sourceLang}_${hash}`;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "text");
    if (cached && /[\u4e00-\u9fff]/.test(cached)) {
      return cached;
    }
  }

  const chunks = splitTranslateChunks(clean, 600);
  const outParts = [];
  for (const chunk of chunks) {
    const translated = await translateChunkToChinese(env, chunk, sourceLang);
    if (!translated) return clean;
    outParts.push(translated);
  }
  const finalText = outParts.join("\n").trim().slice(0, 2000);
  if (!/[\u4e00-\u9fff]/.test(finalText)) {
    return clean;
  }
  if (env.ANIME_KV) {
    await env.ANIME_KV.put(cacheKey, finalText, { expirationTtl: 2592000 });
  }
  return finalText;
}

async function fetchBgmDiscoverDetail(env, kind, id) {
  if (!VALID_MEDIA_TYPES.includes(kind)) {
    throw new Error("无效的影视类型");
  }
  const bgmId = sanitizePositiveIntOrNull(id);
  if (!bgmId) {
    throw new Error("无效的条目 ID");
  }
  const cacheKey = `cache_bgm_detail_v2_${bgmId}`;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json");
    if (cached && cached.bgmId) {
      return { ...cached, mediaType: kind };
    }
  }

  const res = await fetch(`https://api.bgm.tv/v0/subjects/${bgmId}`, {
    headers: {
      Accept: "application/json",
      "User-Agent": BGM_UA,
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Bangumi 详情请求失败 (${res.status})`);
  }
  const subj = await res.json();
  const norm = normalizeBgmSubject(subj);
  if (!norm) {
    throw new Error("未找到条目详情");
  }
  const filteredTags = norm.metaTags.filter((t) => !DISCOVER_GENERIC_TAGS.has(t));
  const translatedSummary = await ensureChineseSummary(env, norm.summary);
  const detail = {
    bgmId: norm.bgmId,
    mediaType: kind,
    title: norm.title,
    originalTitle: norm.originalTitle,
    cover: norm.cover,
    airDate: norm.airDate,
    score: norm.bgmScore,
    rank: norm.bgmRank,
    genres: (filteredTags.length > 0 ? filteredTags : norm.metaTags).slice(0, 6),
    episodesCount: kind === "movie" ? norm.eps || 1 : norm.eps,
    studio: norm.studio,
    directors: norm.directors,
    actors: norm.actors,
    summary: translatedSummary,
    url: `https://bgm.tv/subject/${norm.bgmId}`,
  };
  if (env.ANIME_KV && detail.title) {
    await env.ANIME_KV.put(cacheKey, JSON.stringify(detail), { expirationTtl: 86400 });
  }
  return detail;
}

function validateUsername(raw) {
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

function validatePassword(raw) {
  if (typeof raw !== "string" || raw.length < 6 || raw.length > 72) {
    return { ok: false, error: "密码长度须为 6-72 位" };
  }
  return { ok: true, password: raw };
}

async function readAuthConfig(env) {
  if (!env.ANIME_KV) return { registrationMode: "invite" };
  const raw = await env.ANIME_KV.get(AUTH_CONFIG_KEY, "json");
  if (raw && VALID_REG_MODES.includes(raw.registrationMode)) {
    return { registrationMode: raw.registrationMode };
  }
  return { registrationMode: "invite" };
}

async function writeAuthConfig(env, cfg) {
  await env.ANIME_KV.put(AUTH_CONFIG_KEY, JSON.stringify(cfg));
}

async function readMetaConfig(env) {
  if (!env.ANIME_KV) return { tmdbApiKey: "", tmdbMode: "tmdb" };
  try {
    const raw = await env.ANIME_KV.get(META_CONFIG_KEY, "json");
    const tmdbMode = VALID_TMDB_MODES.includes(raw?.tmdbMode) ? raw.tmdbMode : "tmdb";
    const tmdbApiKey = typeof raw?.tmdbApiKey === "string" ? raw.tmdbApiKey.trim() : "";
    return { tmdbApiKey, tmdbMode };
  } catch {
    return { tmdbApiKey: "", tmdbMode: "tmdb" };
  }
}

async function writeMetaConfig(env, cfg) {
  if (!env.ANIME_KV) throw new Error("未绑定 ANIME_KV，无法保存配置");
  const tmdbMode = VALID_TMDB_MODES.includes(cfg?.tmdbMode) ? cfg.tmdbMode : "tmdb";
  const tmdbApiKey = typeof cfg?.tmdbApiKey === "string" ? cfg.tmdbApiKey.trim() : "";
  await env.ANIME_KV.put(META_CONFIG_KEY, JSON.stringify({ tmdbApiKey, tmdbMode }));
}

function maskSecretKey(key) {
  const k = String(key || "").trim();
  if (!k) return "";
  if (k.length <= 8) return "••••";
  return `${k.slice(0, 4)}••••${k.slice(-4)}`;
}

async function resolveTmdbRuntime(env) {
  const metaCfg = await readMetaConfig(env);
  const envKey = String(env.TMDB_API_KEY || env.TMDB_READ_ACCESS_TOKEN || "").trim();
  const kvKey = metaCfg.tmdbApiKey;
  const apiKey = envKey || kvKey;
  const keySource = envKey ? "env" : kvKey ? "kv" : "none";
  const mode = metaCfg.tmdbMode;
  return {
    apiKey,
    keySource,
    mode,
    configured: Boolean(apiKey),
    hasKvKey: Boolean(kvKey),
    useTmdbFor(mediaType = "anime") {
      if (!apiKey || mode === "bgm") return false;
      if (mode === "hybrid") return mediaType === "movie" || mediaType === "tv";
      return true;
    },
  };
}

async function readInvites(env) {
  if (!env.ANIME_KV) return [];
  const raw = await env.ANIME_KV.get(AUTH_INVITES_KEY, "json");
  return Array.isArray(raw) ? raw : [];
}

async function writeInvites(env, list) {
  await env.ANIME_KV.put(AUTH_INVITES_KEY, JSON.stringify(list));
}

function generateInviteCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let p1 = "";
  let p2 = "";
  for (let i = 0; i < 4; i++) p1 += chars[bytes[i] % chars.length];
  for (let i = 4; i < 8; i++) p2 += chars[bytes[i] % chars.length];
  return `TV-${p1}-${p2}`;
}

async function readUsersIndex(env) {
  if (!env.ANIME_KV) return [];
  const raw = await env.ANIME_KV.get(AUTH_USERS_INDEX_KEY, "json");
  return Array.isArray(raw) ? raw : [];
}

async function writeUsersIndex(env, list) {
  await env.ANIME_KV.put(AUTH_USERS_INDEX_KEY, JSON.stringify(list));
}

function getListStorageKey(user) {
  return user && user.role !== "admin" ? `${USER_LIST_PREFIX}${user.uid}` : STORAGE_KEY;
}

async function readAnimeList(env, user = { uid: "admin", role: "admin" }) {
  if (!env.ANIME_KV) {
    throw new Error("KV 命名空间 ANIME_KV 未绑定");
  }
  const key = getListStorageKey(user);
  const raw = await env.ANIME_KV.get(key, "json");
  if (Array.isArray(raw)) {
    return raw;
  }
  if (user.role === "admin") {
    const seeded = SEED_ITEMS.map((item) => sanitizeItem(item));
    await env.ANIME_KV.put(key, JSON.stringify(seeded));
    return seeded;
  }
  return [];
}

async function invalidateRankingCache(env) {
  if (env.ANIME_KV) {
    try {
      await env.ANIME_KV.delete(RANKING_CACHE_KEY);
    } catch {
    }
  }
}

async function writeAnimeList(env, user, items) {
  await env.ANIME_KV.put(getListStorageKey(user), JSON.stringify(items));
  await invalidateRankingCache(env);
}

/* ---------------- 观看历程 ---------------- */
const WATCH_HISTORY_PREFIX = "watch_history_v1:";
const WATCH_HISTORY_MAX_ROUNDS = 1000;
const WATCH_HISTORY_MAX_EVENTS = 10000;

function watchHistoryKey(uid, itemId) {
  return WATCH_HISTORY_PREFIX + uid + ":" + itemId;
}

function emptyRound() {
  return { roundNumber: 0, isCurrent: false, status: "", watchedEps: 0, totalEps: 0, startedOn: "", completedOn: "", rating: null, note: "", voided: false };
}

function emptyHistoryShell() {
  return { version: 1, revision: 0, rounds: [], events: [] };
}

async function readWatchHistory(env, uid, itemId) {
  if (!env || !env.ANIME_KV || !uid || !itemId) return emptyHistoryShell();
  try {
    const raw = await env.ANIME_KV.get(watchHistoryKey(uid, itemId), "json");
    if (raw && typeof raw === "object" && Array.isArray(raw.rounds)) {
      return { version: 1, revision: raw.revision || 0, rounds: raw.rounds || [], events: Array.isArray(raw.events) ? raw.events : [] };
    }
  } catch {}
  return emptyHistoryShell();
}

async function writeWatchHistory(env, uid, itemId, history) {
  if (!env || !env.ANIME_KV || !uid || !itemId) return;
  if (history.rounds.length > WATCH_HISTORY_MAX_ROUNDS) history.rounds = history.rounds.slice(-WATCH_HISTORY_MAX_ROUNDS);
  if (history.events.length > WATCH_HISTORY_MAX_EVENTS) history.events = history.events.slice(-WATCH_HISTORY_MAX_EVENTS);
  history.revision = (history.revision || 0) + 1;
  await env.ANIME_KV.put(watchHistoryKey(uid, itemId), JSON.stringify(history));
  return history;
}

function ensureBaselineRound(history, item) {
  if (history.rounds.length > 0) return history;
  const r = emptyRound();
  r.roundNumber = 1;
  r.isCurrent = true;
  r.status = item.status || "想看";
  r.watchedEps = Number(item.watched) || 0;
  r.totalEps = Number(item.total) || 0;
  history.rounds.push(r);
  return history;
}

async function recordTransitionEvent(env, uid, itemId, item, prevItem, occurredOn = "") {
  if (!uid || !itemId) return;
  const changed = prevItem.status !== item.status || prevItem.watched !== item.watched || prevItem.total !== item.total;
  if (!changed) return;
  const history = await readWatchHistory(env, uid, itemId);
  ensureBaselineRound(history, prevItem || item);
  const current = history.rounds.find((r) => r.isCurrent && !r.voided);
  if (current) {
    current.status = item.status || current.status;
    current.watchedEps = Number(item.watched) || 0;
    current.totalEps = Number(item.total) || 0;
    if (item.status === "已看完" && !current.completedOn) current.completedOn = occurredOn || todayString();
  }
  history.events.push({
    version: history.revision + 1, action: "transition", source: "patch",
    occurredOn: occurredOn || todayString(), note: "",
    recordedAt: new Date().toISOString(), operationId: crypto.randomUUID(),
    snapshot: { status: item.status, watched: item.watched, total: item.total },
  });
  await writeWatchHistory(env, uid, itemId, history);
}

async function applyHistoryCommand(env, uid, itemId, item, command) {
  const history = await readWatchHistory(env, uid, itemId);
  ensureBaselineRound(history, item);
  const opId = crypto.randomUUID();
  if (command.action === "start-rewatch") {
    const current = history.rounds.find((r) => r.isCurrent && !r.voided);
    if (!current || current.status !== "已看完") throw new Error("当前轮次未完成，无法开始重看");
    current.isCurrent = false;
    const nextNum = history.rounds.length + 1;
    const newRound = emptyRound();
    newRound.roundNumber = nextNum;
    newRound.isCurrent = true;
    newRound.status = "在追";
    newRound.watchedEps = 0;
    newRound.totalEps = Number(item.total) || current.totalEps;
    newRound.startedOn = command.startedOn || "";
    history.rounds.push(newRound);
    history.events.push({ version: history.revision + 1, action: "start-rewatch", source: command.source || "ui", occurredOn: command.startedOn || "", note: command.note || "", recordedAt: new Date().toISOString(), operationId: opId });
  } else if (command.action === "note") {
    if (!command.note || !command.note.trim()) throw new Error("随记内容不能为空");
    history.events.push({ version: history.revision + 1, action: "note", source: command.source || "ui", occurredOn: command.occurredOn || "", note: command.note, recordedAt: new Date().toISOString(), operationId: opId });
  } else if (command.action === "memory") {
    if (!command.note || !command.note.trim()) throw new Error("补录内容不能为空");
    if (!command.occurredOn || !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(command.occurredOn)) throw new Error("补录须填写日期（YYYY / YYYY-MM / YYYY-MM-DD）");
    history.events.push({ version: history.revision + 1, action: "memory", source: command.source || "ui", occurredOn: command.occurredOn, note: command.note, recordedAt: new Date().toISOString(), operationId: opId });
  } else if (command.action === "undo") {
    const last = [...history.events].reverse().find((e) => e.action !== "undo");
    if (!last) throw new Error("没有可撤销的操作");
    if (last.action === "start-rewatch") {
      const rewatchRound = [...history.rounds].reverse().find((r) => !r.voided && r.isCurrent);
      if (rewatchRound) {
        rewatchRound.isCurrent = false;
        rewatchRound.voided = true;
        const prev = [...history.rounds]
          .reverse()
          .find((r) => !r.voided && r.roundNumber < rewatchRound.roundNumber);
        if (prev) prev.isCurrent = true;
      }
    }
    history.events.push({ version: history.revision + 1, action: "undo", source: command.source || "ui", occurredOn: "", note: "", recordedAt: new Date().toISOString(), operationId: opId, targetRevision: last.version });
  } else {
    throw new Error("不支持的操作：" + command.action);
  }
  await writeWatchHistory(env, uid, itemId, history);
  return { history };
}

function buildAnnualReview(history, item, year) {
  const yearNum = Number(year);
  if (!yearNum || yearNum < 1000 || yearNum > 9999) return null;
  const months = [];
  for (let m = 1; m <= 12; m++) months.push({ month: `${yearNum}-${String(m).padStart(2, "0")}`, facts: 0, works: new Set() });
  let activityFacts = 0, notes = 0, completedRounds = 0, ratingSum = 0, ratingCount = 0;
  const monthUnknown = { facts: 0, works: new Set() };
  for (const ev of history.events) {
    if (ev.action === "note" || ev.action === "memory") {
      const evYear = String(ev.occurredOn || ev.recordedAt || "").slice(0, 4);
      if (evYear === String(yearNum)) notes++;
      continue;
    }
    if (!ev.occurredOn) continue;
    const yearPart = ev.occurredOn.slice(0, 4);
    if (yearPart !== String(yearNum)) continue;
    const monthPart = ev.occurredOn.slice(0, 7);
    if (monthPart.length === 7) {
      const idx = monthPart.slice(5) - 1;
      if (idx >= 0 && idx < 12) { months[idx].facts++; months[idx].works.add(item.id); }
    } else { monthUnknown.facts++; monthUnknown.works.add(item.id); }
    activityFacts++;
    if (ev.action === "transition" && ev.snapshot?.status === "已看完") completedRounds++;
  }
  for (const r of history.rounds) {
    if (r.voided) continue;
    if (r.status === "已看完" && r.rating) { ratingSum += Number(r.rating); ratingCount++; }
  }
  const worksSet = new Set();
  for (const m of months) {
    for (const w of m.works) worksSet.add(w);
  }
  for (const w of monthUnknown.works) worksSet.add(w);
  return {
    year: String(yearNum),
    months: months.map((m) => ({ month: m.month, facts: m.facts, works: m.works.size })),
    summary: { activityFacts, notes, works: worksSet.size, completedRounds, avgRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null, ratingCount },
    monthUnknown: { facts: monthUnknown.facts, works: monthUnknown.works.size },
  };
}

/* ---------------- 播放记录（跨设备续播） ---------------- */

function getPlayProgressKey(user) {
  return `${PLAY_PROGRESS_PREFIX}${user && user.uid ? user.uid : "admin"}`;
}

function sanitizeProgressRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  const key = String(raw.key || "").trim().slice(0, 160);
  const title = String(raw.title || "").trim().slice(0, 120);
  if (!key || !title) return null;
  const clampNum = (v, min, max) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
  };
  return {
    key,
    title,
    mediaType: VALID_MEDIA_TYPES.includes(raw.mediaType) ? raw.mediaType : "anime",
    source: String(raw.source || "").slice(0, 32),
    sourceName: String(raw.sourceName || "").slice(0, 40),
    sourceTitle: String(raw.sourceTitle || "").slice(0, 120),
    epIndex: Math.max(0, Math.round(Number(raw.epIndex) || 0)),
    epLabel: String(raw.epLabel || "").slice(0, 40),
    position: clampNum(raw.position, 0, 86400),
    duration: clampNum(raw.duration, 0, 86400),
    updatedAt: new Date().toISOString(),
  };
}

async function readPlayProgress(env, user) {
  if (!env.ANIME_KV) return {};
  const raw = await env.ANIME_KV.get(getPlayProgressKey(user), "json");
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

async function writePlayProgress(env, user, map) {
  await env.ANIME_KV.put(getPlayProgressKey(user), JSON.stringify(map));
}

function normalizeRankTitle(title) {
  return String(title || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

async function computeCommunityRankings(env, refresh = false) {
  if (!env.ANIME_KV) {
    throw new Error("KV 命名空间 ANIME_KV 未绑定");
  }
  if (!refresh) {
    const cached = await env.ANIME_KV.get(RANKING_CACHE_KEY, "json");
    if (cached && Array.isArray(cached.items)) {
      return cached;
    }
  }

  const [adminRaw, usersIndex] = await Promise.all([
    env.ANIME_KV.get(STORAGE_KEY, "json"),
    readUsersIndex(env),
  ]);

  const userLists = [];
  if (Array.isArray(adminRaw)) {
    userLists.push({ uid: "admin", username: "admin", items: adminRaw });
  }

  const otherLists = await Promise.all(
    usersIndex.map(async (unameLower) => {
      const rec = await env.ANIME_KV.get(`${AUTH_USER_PREFIX}${unameLower}`, "json");
      if (!rec || rec.disabled || !rec.uid) return null;
      const listRaw = await env.ANIME_KV.get(`${USER_LIST_PREFIX}${rec.uid}`, "json");
      return {
        uid: rec.uid,
        username: rec.username || unameLower,
        items: Array.isArray(listRaw) ? listRaw : [],
      };
    })
  );
  for (const ul of otherLists) {
    if (ul) userLists.push(ul);
  }

  const activeUserCount = userLists.length;
  const groups = new Map();
  const titleKeyToGroupKey = new Map();

  for (const { uid, username, items } of userLists) {
    for (const item of items) {
      if (!item || (item.status !== "在追" && item.status !== "想看")) continue;
      const mediaType =
        item.mediaType === "movie" || item.mediaType === "tv" ? item.mediaType : "anime";
      const normTitle = normalizeRankTitle(item.title);
      if (!normTitle) continue;
      const titleKey = `${mediaType}:${normTitle}`;

      let key = item.bgmId
        ? `bgm:${Number(item.bgmId)}`
        : item.tmdbId
          ? `tmdb:${item.tmdbType || (mediaType === "movie" ? "movie" : "tv")}:${Number(item.tmdbId)}`
          : item.imdbId
            ? `imdb:${String(item.imdbId).toLowerCase()}`
            : `title:${titleKey}`;

      if (!groups.has(key) && titleKeyToGroupKey.has(titleKey)) {
        key = titleKeyToGroupKey.get(titleKey);
      }

      let entry = groups.get(key);
      if (!entry) {
        entry = {
          key,
          mediaType,
          title: sanitizeText(item.title, 120),
          originalTitle: sanitizeText(item.originalTitle || "", 150),
          cover: sanitizeCover(item.cover || ""),
          airDate: sanitizeText(item.airDate || "", 30),
          score: sanitizeRating(item.tmdbScore ?? item.bgmScore, 0),
          bgmId: sanitizePositiveIntOrNull(item.bgmId),
          tmdbId: sanitizePositiveIntOrNull(item.tmdbId),
          tmdbType: item.tmdbType === "movie" || item.tmdbType === "tv" ? item.tmdbType : "",
          tmdbScore: sanitizeRating(item.tmdbScore, 0),
          imdbId: sanitizeText(item.imdbId || "", 30),
          eps: sanitizeInt(item.total, 0, 0, 9999),
          studio: sanitizeText(item.studio || "", 100),
          directors: sanitizeText(item.directors || "", 120),
          actors: sanitizeText(item.actors || "", 200),
          summary: sanitizeText(item.summary || "", 2000),
          tags: sanitizeTags(item.tags).slice(0, 4),
          watchingUids: new Set(),
          wantUids: new Set(),
          userEntries: new Map(),
        };
        groups.set(key, entry);
      } else {
        if (!entry.cover && item.cover) entry.cover = sanitizeCover(item.cover);
        if (!entry.originalTitle && item.originalTitle) {
          entry.originalTitle = sanitizeText(item.originalTitle, 150);
        }
        if (!entry.airDate && item.airDate) entry.airDate = sanitizeText(item.airDate, 30);
        if (!entry.score && (item.tmdbScore || item.bgmScore)) {
          entry.score = sanitizeRating(item.tmdbScore ?? item.bgmScore, 0);
        }
        if (!entry.bgmId && item.bgmId) entry.bgmId = sanitizePositiveIntOrNull(item.bgmId);
        if (!entry.tmdbId && item.tmdbId) entry.tmdbId = sanitizePositiveIntOrNull(item.tmdbId);
        if (!entry.tmdbType && (item.tmdbType === "movie" || item.tmdbType === "tv")) {
          entry.tmdbType = item.tmdbType;
        }
        if (!entry.tmdbScore && item.tmdbScore) entry.tmdbScore = sanitizeRating(item.tmdbScore, 0);
        if (!entry.imdbId && item.imdbId) entry.imdbId = sanitizeText(item.imdbId, 30);
        if (!entry.eps && item.total) entry.eps = sanitizeInt(item.total, 0, 0, 9999);
        if (!entry.studio && item.studio) entry.studio = sanitizeText(item.studio, 100);
        if (!entry.directors && item.directors) entry.directors = sanitizeText(item.directors, 120);
        if (!entry.actors && item.actors) entry.actors = sanitizeText(item.actors, 200);
        if (!entry.summary && item.summary) entry.summary = sanitizeText(item.summary, 2000);
        if ((!entry.tags || entry.tags.length === 0) && Array.isArray(item.tags)) {
          entry.tags = sanitizeTags(item.tags).slice(0, 4);
        }
      }

      if (!titleKeyToGroupKey.has(titleKey)) {
        titleKeyToGroupKey.set(titleKey, key);
      }

      const userEntry = {
        username: sanitizeText(username, 30),
        status: item.status,
        rating: sanitizeRating(item.rating, 1),
        note: sanitizeText(item.note || "", 180),
        watched: sanitizeInt(item.watched, 0, 0, 9999),
        total: sanitizeInt(item.total, 0, 0, 9999),
      };

      if (item.status === "在追") {
        entry.watchingUids.add(uid);
        entry.wantUids.delete(uid);
        entry.userEntries.set(uid, userEntry);
      } else if (!entry.watchingUids.has(uid)) {
        entry.wantUids.add(uid);
        entry.userEntries.set(uid, userEntry);
      }
    }
  }

  const list = Array.from(groups.values())
    .map((entry) => {
      const watchingCount = entry.watchingUids.size;
      const wantCount = entry.wantUids.size;
      const totalCount = watchingCount + wantCount;
      const entries = Array.from(entry.userEntries.values()).sort((a, b) => {
        const sd = (b.status === "在追" ? 1 : 0) - (a.status === "在追" ? 1 : 0);
        if (sd !== 0) return sd;
        const hd = (b.note || b.rating ? 1 : 0) - (a.note || a.rating ? 1 : 0);
        if (hd !== 0) return hd;
        const rd = Number(b.rating || 0) - Number(a.rating || 0);
        if (rd !== 0) return rd;
        return (a.username || "").localeCompare(b.username || "", "zh-CN");
      });
      const rated = entries.filter((e) => typeof e.rating === "number" && e.rating > 0);
      const ratingCount = rated.length;
      const avgUserRating =
        ratingCount > 0
          ? Math.round((rated.reduce((sum, e) => sum + e.rating, 0) / ratingCount) * 10) / 10
          : null;
      const source = entry.bgmId ? "bgm" : entry.imdbId ? "cinemeta" : "custom";
      const sourceId = entry.bgmId ? String(entry.bgmId) : entry.imdbId || "";
      const url = entry.bgmId
        ? `https://bgm.tv/subject/${entry.bgmId}`
        : entry.imdbId
          ? `https://www.imdb.com/title/${encodeURIComponent(entry.imdbId)}/`
          : "";
      return {
        key: entry.key,
        source,
        sourceId,
        mediaType: entry.mediaType,
        title: entry.title,
        originalTitle: entry.originalTitle,
        cover: entry.cover,
        airDate: entry.airDate,
        score: entry.score,
        avgUserRating,
        ratingCount,
        bgmId: entry.bgmId,
        imdbId: entry.imdbId,
        eps: entry.eps,
        studio: entry.studio,
        directors: entry.directors,
        actors: entry.actors,
        summary: entry.summary,
        tags: entry.tags,
        watchingCount,
        wantCount,
        totalCount,
        entries,
        url,
      };
    })
    .filter((x) => x.totalCount > 0)
    .sort((a, b) => {
      const td = b.totalCount - a.totalCount;
      if (td !== 0) return td;
      const wd = b.watchingCount - a.watchingCount;
      if (wd !== 0) return wd;
      const sd = Number(b.score || 0) - Number(a.score || 0);
      if (sd !== 0) return sd;
      return (a.title || "").localeCompare(b.title || "", "zh-CN");
    })
    .slice(0, 100);

  const payload = {
    updatedAt: new Date().toISOString(),
    activeUserCount,
    totalTitles: list.length,
    items: list,
  };
  await env.ANIME_KV.put(RANKING_CACHE_KEY, JSON.stringify(payload), { expirationTtl: 600 });
  return payload;
}

async function parseJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

async function buildInitialBootstrap(request, env) {
  if (!env.ACCESS_PASSWORD) return null;
  const [user, authCfg, rt] = await Promise.all([
    getAuthenticatedUser(request, env),
    readAuthConfig(env),
    resolveTmdbRuntime(env),
  ]);

  if (user) {
    const [items, cachedRanking] = await Promise.all([
      readAnimeList(env, user),
      env.ANIME_KV ? env.ANIME_KV.get(RANKING_CACHE_KEY, "json") : Promise.resolve(null),
    ]);
    return {
      authenticated: true,
      user: { uid: user.uid, username: user.username, role: user.role },
      registrationMode: authCfg.registrationMode,
      tmdbConfigured: rt.configured,
      tmdbMode: rt.mode,
      items,
      rankings: cachedRanking && Array.isArray(cachedRanking.items) ? cachedRanking : null,
    };
  }

  const animeCacheKey = rt.useTmdbFor("anime")
    ? "cache_tmdb_discover_v1_anime_season_0_18"
    : "cache_bgm_discover_v2_anime_season_0_18";
  const animeCache = env.ANIME_KV
    ? await env.ANIME_KV.get(animeCacheKey, "json")
    : null;
  const initialAnime =
    animeCache?.data && Array.isArray(animeCache.data.items) && animeCache.data.items.length > 0
      ? animeCache.data
      : null;

  // 注意：站内排行含其他用户的追番数据，游客 bootstrap 不下发（必须登录后走 /api/rankings）
  return {
    authenticated: false,
    user: null,
    registrationMode: authCfg.registrationMode,
    tmdbConfigured: rt.configured,
    tmdbMode: rt.mode,
    initialDiscover: initialAnime ? { anime_season: initialAnime } : null,
    rankings: null,
  };
}

const APP_CSS = `
    :root {
      color-scheme: light;
      --bg: #f6f7fb;
      --surface: rgba(255, 255, 255, 0.88);
      --surface-solid: #ffffff;
      --surface-soft: rgba(241, 245, 249, 0.8);
      --note-bg: rgba(248, 250, 252, 0.92);
      --glass-highlight: rgba(255, 255, 255, 0.72);
      --text: #0f172a;
      --text-secondary: #334155;
      --muted: #64748b;
      --border: rgba(148, 163, 184, 0.24);
      --border-strong: rgba(148, 163, 184, 0.42);
      --accent: #5b6cf9;
      --accent-2: #7c5cff;
      --accent-grad: linear-gradient(135deg, #5b6cf9 0%, #7c5cff 100%);
      --accent-soft: rgba(91, 108, 249, 0.12);
      --blue: #2563eb;
      --blue-soft: rgba(59, 130, 246, 0.13);
      --amber: #d97706;
      --amber-dot: #f59e0b;
      --amber-soft: rgba(245, 158, 11, 0.14);
      --green: #059669;
      --green-dot: #10b981;
      --green-soft: rgba(16, 185, 129, 0.14);
      --green-grad: linear-gradient(90deg, #10b981 0%, #34d399 100%);
      --slate: #64748b;
      --slate-soft: rgba(100, 116, 139, 0.13);
      --gold: #d97706;
      --gold-soft: linear-gradient(135deg, rgba(251, 191, 36, 0.22), rgba(245, 158, 11, 0.12));
      --pink: #db2777;
      --pink-soft: rgba(236, 72, 153, 0.12);
      --teal: #0d9488;
      --teal-soft: rgba(13, 148, 136, 0.14);
      --danger: #e11d48;
      --danger-soft: rgba(225, 29, 72, 0.1);
      --shimmer-base: rgba(148, 163, 184, 0.14);
      --shimmer-hi: rgba(255, 255, 255, 0.52);
      --shadow-sm: inset 0 1px 0 var(--glass-highlight), 0 2px 10px rgba(15, 23, 42, 0.045);
      --shadow: inset 0 1px 0 var(--glass-highlight), 0 12px 32px rgba(15, 23, 42, 0.07);
      --shadow-hover: inset 0 1px 0 var(--glass-highlight), 0 18px 42px rgba(91, 108, 249, 0.16);
      --radius: 16px;
    }

    html[data-theme="dark"] {
      color-scheme: dark;
      --bg: #0b1120;
      --surface: rgba(23, 33, 54, 0.84);
      --surface-solid: #172136;
      --surface-soft: rgba(30, 41, 59, 0.84);
      --note-bg: rgba(15, 23, 42, 0.6);
      --glass-highlight: rgba(255, 255, 255, 0.08);
      --text: #f1f5f9;
      --text-secondary: #cbd5e1;
      --muted: #94a3b8;
      --border: rgba(148, 163, 184, 0.16);
      --border-strong: rgba(148, 163, 184, 0.3);
      --accent: #818cf8;
      --accent-2: #a78bfa;
      --accent-grad: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
      --accent-soft: rgba(129, 140, 248, 0.16);
      --blue: #60a5fa;
      --blue-soft: rgba(96, 165, 250, 0.17);
      --amber: #fbbf24;
      --amber-dot: #fbbf24;
      --amber-soft: rgba(251, 191, 36, 0.16);
      --green: #34d399;
      --green-dot: #34d399;
      --green-soft: rgba(52, 211, 153, 0.16);
      --green-grad: linear-gradient(90deg, #10b981 0%, #34d399 100%);
      --slate: #94a3b8;
      --slate-soft: rgba(148, 163, 184, 0.15);
      --gold: #fbbf24;
      --gold-soft: linear-gradient(135deg, rgba(251, 191, 36, 0.24), rgba(245, 158, 11, 0.13));
      --pink: #f472b6;
      --pink-soft: rgba(244, 114, 182, 0.16);
      --teal: #2dd4bf;
      --teal-soft: rgba(45, 212, 191, 0.16);
      --danger: #fb7185;
      --danger-soft: rgba(251, 113, 133, 0.14);
      --shimmer-base: rgba(148, 163, 184, 0.12);
      --shimmer-hi: rgba(148, 163, 184, 0.24);
      --shadow-sm: inset 0 1px 0 var(--glass-highlight), 0 2px 10px rgba(0, 0, 0, 0.24);
      --shadow: inset 0 1px 0 var(--glass-highlight), 0 12px 32px rgba(0, 0, 0, 0.36);
      --shadow-hover: inset 0 1px 0 var(--glass-highlight), 0 16px 38px rgba(99, 102, 241, 0.22);
    }

    * { box-sizing: border-box; }
    html, .detail-modal, .modal, .admin-list, .bgm-results, .annual-review-modal .review-page {
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }
    html::-webkit-scrollbar,
    .detail-modal::-webkit-scrollbar,
    .modal::-webkit-scrollbar,
    .admin-list::-webkit-scrollbar,
    .bgm-results::-webkit-scrollbar,
    .annual-review-modal .review-page::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }
    html::-webkit-scrollbar-thumb,
    .detail-modal::-webkit-scrollbar-thumb,
    .modal::-webkit-scrollbar-thumb,
    .admin-list::-webkit-scrollbar-thumb,
    .bgm-results::-webkit-scrollbar-thumb,
    .annual-review-modal .review-page::-webkit-scrollbar-thumb {
      background: var(--border-strong);
      border-radius: 999px;
    }
    html::-webkit-scrollbar-track,
    .detail-modal::-webkit-scrollbar-track,
    .modal::-webkit-scrollbar-track,
    .admin-list::-webkit-scrollbar-track,
    .bgm-results::-webkit-scrollbar-track,
    .annual-review-modal .review-page::-webkit-scrollbar-track {
      background: transparent;
    }
    :focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    input:focus-visible, select:focus-visible, textarea:focus-visible {
      outline: none;
    }

    body {
      margin: 0;
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      background-color: var(--bg);
      color: var(--text);
      line-height: 1.55;
      min-height: 100vh;
      -webkit-font-smoothing: antialiased;
      position: relative;
      overflow-x: hidden;
    }
    body::before {
      content: "";
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: -1;
      background-image:
        radial-gradient(at 8% 4%, rgba(91, 108, 249, 0.14) 0px, transparent 48%),
        radial-gradient(at 92% 8%, rgba(244, 114, 182, 0.11) 0px, transparent 42%),
        radial-gradient(at 52% 96%, rgba(56, 189, 248, 0.1) 0px, transparent 52%);
    }
    html[data-theme="dark"] body::before {
      background-image:
        radial-gradient(at 10% 6%, rgba(99, 102, 241, 0.2) 0px, transparent 46%),
        radial-gradient(at 90% 10%, rgba(236, 72, 153, 0.12) 0px, transparent 42%),
        radial-gradient(at 50% 95%, rgba(14, 165, 233, 0.12) 0px, transparent 52%);
    }
    body.modal-open { overflow: hidden; }

    .hidden { display: none !important; }
    .img-fade {
      opacity: 0;
      transition: opacity 0.24s ease, transform 0.28s ease;
    }
    .img-fade.loaded {
      opacity: 1;
    }
    @keyframes viewFadeIn {
      from { opacity: 0; transform: translateY(5px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .view-enter {
      animation: viewFadeIn 0.22s ease-out;
    }
    /* 海报墙错峰入场：最多延后 12 张，避免长列表出现"排队"感 */
    @keyframes posterIn {
      from { opacity: 0; transform: translateY(10px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .poster-card {
      animation: posterIn 0.34s cubic-bezier(0.22, 1, 0.36, 1) backwards;
    }
    .poster-card:nth-child(1) { animation-delay: 0s; }
    .poster-card:nth-child(2) { animation-delay: 0.022s; }
    .poster-card:nth-child(3) { animation-delay: 0.044s; }
    .poster-card:nth-child(4) { animation-delay: 0.066s; }
    .poster-card:nth-child(5) { animation-delay: 0.088s; }
    .poster-card:nth-child(6) { animation-delay: 0.11s; }
    .poster-card:nth-child(7) { animation-delay: 0.132s; }
    .poster-card:nth-child(8) { animation-delay: 0.154s; }
    .poster-card:nth-child(9) { animation-delay: 0.176s; }
    .poster-card:nth-child(10) { animation-delay: 0.198s; }
    .poster-card:nth-child(11) { animation-delay: 0.22s; }
    .poster-card:nth-child(n+12) { animation-delay: 0.242s; }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        transition-duration: 0.01ms !important;
      }
      .img-fade { opacity: 1; }
    }
    button, input, select, textarea { font: inherit; color: inherit; }

    button {
      cursor: pointer;
      border: 1px solid var(--border);
      background: var(--surface);
      backdrop-filter: blur(10px);
      border-radius: 11px;
      padding: 8px 13px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: transform 0.14s ease, border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
    }
    button:hover:not(:disabled) {
      border-color: var(--border-strong);
      transform: translateY(-1px);
    }
    button:active:not(:disabled) { transform: translateY(0); }
    button:disabled { opacity: 0.45; cursor: not-allowed; }

    button.primary {
      background: var(--accent-grad);
      color: #fff;
      border-color: transparent;
      font-weight: 600;
      box-shadow: 0 6px 18px rgba(91, 108, 249, 0.26);
    }
    button.primary:hover:not(:disabled) {
      box-shadow: 0 8px 22px rgba(91, 108, 249, 0.36);
      opacity: 0.96;
    }

    button.icon-btn {
      width: 38px;
      height: 38px;
      padding: 0;
      border-radius: 11px;
    }

    button.ghost-btn {
      background: transparent;
      border-color: transparent;
      backdrop-filter: none;
      color: var(--muted);
      padding: 6px 9px;
      border-radius: 9px;
      font-size: 12px;
    }
    button.ghost-btn:hover:not(:disabled) {
      background: var(--surface-soft);
      color: var(--text);
      border-color: transparent;
      transform: none;
    }
    button.ghost-btn.danger:hover:not(:disabled) {
      background: var(--danger-soft);
      color: var(--danger);
    }

    input, select, textarea {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 11px;
      padding: 9px 13px;
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    select option {
      background: var(--surface-solid);
      color: var(--text);
    }
    input:focus, select:focus, textarea:focus {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }

    svg.ico {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
      stroke: currentColor;
      fill: none;
      stroke-width: 1.9;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    /* Initial boot splash */
    .boot-wrap {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
      padding: 20px;
      color: var(--muted);
      font-size: 13.5px;
    }
    .boot-badge {
      animation: pulse 1.3s ease-in-out infinite;
      margin: 0;
    }

    /* Auth badge & shared login form layout */
    .login-badge {
      width: 54px;
      height: 54px;
      margin: 0 auto 14px;
      border-radius: 16px;
      background: var(--accent-grad);
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 10px 24px rgba(91, 108, 249, 0.28);
    }
    .login-badge svg.ico { width: 26px; height: 26px; }
    .login-form { display: flex; flex-direction: column; gap: 12px; text-align: left; }
    .pw-field { position: relative; display: flex; align-items: center; }
    .pw-field input { width: 100%; padding-right: 42px; }
    .pw-toggle {
      position: absolute;
      right: 6px;
      width: 30px;
      height: 30px;
      padding: 0;
      border: none;
      background: transparent;
      backdrop-filter: none;
      color: var(--muted);
      border-radius: 8px;
    }
    .pw-toggle:hover { color: var(--text); transform: none; }
    .error-msg { color: var(--danger); font-size: 13px; min-height: 18px; text-align: center; }

    /* Main container */
    .container {
      max-width: 1220px;
      margin: 0 auto;
      padding: 24px 18px 64px;
    }

    /* Topbar */
    .topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 16px;
    }
    .brand { display: flex; align-items: center; gap: 13px; }
    .brand-logo {
      width: 44px;
      height: 44px;
      border-radius: 13px;
      background: var(--accent-grad);
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 8px 20px rgba(91, 108, 249, 0.26);
      flex-shrink: 0;
      position: relative;
      overflow: hidden;
    }
    /* 顶部一层柔光，让纯色渐变块不那么"平" */
    .brand-logo::before {
      content: "";
      position: absolute;
      inset: 0;
      background: linear-gradient(160deg, rgba(255, 255, 255, 0.32) 0%, rgba(255, 255, 255, 0) 58%);
      pointer-events: none;
    }
    .brand-logo svg.ico { width: 22px; height: 22px; position: relative; z-index: 1; }
    .brand-text h1 {
      margin: 0;
      font-size: 21px;
      font-weight: 750;
      letter-spacing: -0.02em;
      line-height: 1.25;
    }
    .brand-text span {
      display: block;
      margin-top: 2px;
      font-size: 13px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }

    .actions {
      display: flex;
      align-items: center;
      gap: 8px;
      position: relative;
      flex-wrap: wrap;
    }

    /* 3-mode segmented view switch */
    .view-switch {
      display: inline-flex;
      align-items: center;
      padding: 3px;
      border-radius: 11px;
      background: var(--surface);
      backdrop-filter: blur(10px);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-sm);
      gap: 2px;
    }
    .view-switch-btn {
      width: 32px;
      height: 30px;
      padding: 0;
      border: none;
      border-radius: 8px;
      background: transparent;
      backdrop-filter: none;
      color: var(--muted);
    }
    .view-switch-btn:hover:not(:disabled) {
      color: var(--text);
      background: var(--surface-soft);
      transform: none;
    }
    .view-switch-btn.active {
      background: var(--accent-soft);
      color: var(--accent);
    }

    .menu-wrap { position: relative; }
    .dropdown-menu {
      position: absolute;
      right: 0;
      top: calc(100% + 8px);
      width: 210px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 6px;
      box-shadow: var(--shadow);
      z-index: 40;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .dropdown-item {
      width: 100%;
      justify-content: flex-start;
      border: none;
      background: transparent;
      backdrop-filter: none;
      padding: 9px 11px;
      border-radius: 9px;
      font-size: 13.5px;
      color: var(--text-secondary);
    }
    .dropdown-item:hover {
      background: var(--surface-soft);
      color: var(--text);
      transform: none;
    }
    .dropdown-item.danger { color: var(--danger); }
    .dropdown-item.danger:hover { background: var(--danger-soft); }
    .dropdown-sep { height: 1px; background: var(--border); margin: 4px 6px; }
    .dropdown-user-header {
      padding: 8px 11px 6px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 12.5px;
      color: var(--muted);
    }
    .dropdown-user-name {
      font-weight: 700;
      color: var(--text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* User badge & Guest CTA */
    .user-chip {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 11px 5px 7px;
      border-radius: 999px;
      background: var(--surface);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-sm);
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
      max-width: 180px;
    }
    .user-chip-avatar {
      width: 24px;
      height: 24px;
      border-radius: 999px;
      background: var(--accent-grad);
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-weight: 750;
      flex-shrink: 0;
    }
    .user-chip-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .role-badge {
      font-size: 10.5px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      flex-shrink: 0;
    }
    .guest-cta-card {
      max-width: 480px;
      margin: 44px auto;
      padding: 34px 28px;
      text-align: center;
      background: var(--surface);
      backdrop-filter: blur(16px);
      border: 1px solid var(--border);
      border-radius: 22px;
      box-shadow: var(--shadow);
    }
    .guest-cta-card h2 {
      margin: 10px 0 8px;
      font-size: 20px;
      font-weight: 750;
    }
    .guest-cta-card p {
      margin: 0 0 22px;
      font-size: 13.5px;
      line-height: 1.65;
      color: var(--muted);
    }
    .guest-cta-actions {
      display: flex;
      justify-content: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    /* Auth Modal */
    .modal.auth-modal {
      max-width: 420px;
    }
    .login-form input {
      width: 100%;
    }
    .auth-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      padding: 4px;
      border-radius: 12px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      gap: 4px;
      margin-bottom: 16px;
    }
    .auth-tab {
      border: none;
      background: transparent;
      backdrop-filter: none;
      border-radius: 9px;
      padding: 8px 12px;
      font-size: 13.5px;
      font-weight: 650;
      color: var(--muted);
    }
    .auth-tab:hover:not(:disabled) { color: var(--text); transform: none; }
    .auth-tab.active {
      background: var(--surface-solid);
      color: var(--accent);
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
    }
    .auth-hint {
      font-size: 12.5px;
      line-height: 1.5;
      padding: 9px 12px;
      border-radius: 10px;
      background: var(--accent-soft);
      color: var(--text-secondary);
      margin-bottom: 2px;
    }
    .auth-hint.warn {
      background: var(--danger-soft);
      color: var(--danger);
    }
    .field-label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      margin-bottom: 5px;
    }

    /* Admin Modal */
    .modal.admin-modal {
      max-width: 720px;
    }
    .admin-section {
      padding: 15px 16px;
      border-radius: 15px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      margin-bottom: 14px;
    }
    .admin-section:last-child { margin-bottom: 0; }
    .admin-section-title {
      margin: 0 0 10px;
      font-size: 14px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .admin-section-sub {
      font-size: 12px;
      font-weight: 500;
      color: var(--muted);
    }
    .mode-switcher {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .mode-pill {
      padding: 10px 10px;
      border-radius: 11px;
      border: 1px solid var(--border);
      background: var(--surface-solid);
      color: var(--text-secondary);
      font-size: 13px;
      font-weight: 600;
      text-align: center;
      flex-direction: column;
      gap: 3px;
    }
    .mode-pill small {
      font-size: 11px;
      font-weight: 500;
      color: var(--muted);
    }
    .mode-pill.active {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent);
    }
    .mode-pill.active small { color: var(--accent); opacity: 0.85; }
    .invite-create-row {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) 96px minmax(0, 1.1fr) auto;
      gap: 8px;
      margin-bottom: 12px;
      align-items: center;
    }
    .invite-create-row input,
    .invite-create-row select {
      min-width: 0;
      width: 100%;
    }
    .invite-create-row button {
      white-space: nowrap;
    }
    .admin-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 240px;
      overflow-y: auto;
    }
    .admin-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 11px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      flex-wrap: wrap;
    }
    .admin-row-info {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      flex: 1;
    }
    .admin-row-main {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 13.5px;
      font-weight: 700;
    }
    .admin-row-meta {
      font-size: 11.5px;
      color: var(--muted);
    }
    .admin-row-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .admin-row-actions button {
      padding: 5px 9px;
      font-size: 12px;
      border-radius: 8px;
    }
    .invite-code-tag {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 13px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 7px;
      background: var(--accent-soft);
      color: var(--accent);
      letter-spacing: 0.03em;
    }
    .status-pill-ok {
      font-size: 11px;
      font-weight: 650;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--green-soft);
      color: var(--green);
    }
    .status-pill-ban {
      font-size: 11px;
      font-weight: 650;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--danger-soft);
      color: var(--danger);
    }
    .admin-empty {
      text-align: center;
      padding: 16px 10px;
      font-size: 12.5px;
      color: var(--muted);
    }

    /* Site-wide ranking leaderboard */
    .ranking-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 16px;
    }
    .ranking-filters {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .ranking-pill-group {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
    .ranking-tools {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .ranking-search {
      width: 215px;
      padding: 7px 11px;
      font-size: 13px;
      backdrop-filter: blur(10px);
    }
    .ranking-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .ranking-row {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      padding: 13px 16px;
      background: var(--surface);
      backdrop-filter: blur(12px);
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: var(--shadow-sm);
      cursor: pointer;
      contain: layout style;
      transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
    }
    .ranking-row:hover {
      transform: translateY(-2px);
      box-shadow: var(--shadow);
      border-color: var(--border-strong);
    }
    .ranking-row.top-1 {
      border-left: 3.5px solid #f59e0b;
      background: linear-gradient(135deg, rgba(251, 191, 36, 0.11) 0%, var(--surface) 44%);
    }
    .ranking-row.top-2 {
      border-left: 3.5px solid #94a3b8;
      background: linear-gradient(135deg, rgba(148, 163, 184, 0.1) 0%, var(--surface) 44%);
    }
    .ranking-row.top-3 {
      border-left: 3.5px solid #d97706;
      background: linear-gradient(135deg, rgba(217, 119, 6, 0.09) 0%, var(--surface) 44%);
    }
    html[data-theme="dark"] .ranking-row.top-1 {
      background: linear-gradient(135deg, rgba(251, 191, 36, 0.14) 0%, var(--surface) 48%);
    }
    html[data-theme="dark"] .ranking-row.top-2 {
      background: linear-gradient(135deg, rgba(148, 163, 184, 0.13) 0%, var(--surface) 48%);
    }
    html[data-theme="dark"] .ranking-row.top-3 {
      background: linear-gradient(135deg, rgba(217, 119, 6, 0.13) 0%, var(--surface) 48%);
    }
    .rank-medal {
      width: 34px;
      height: 34px;
      margin-top: 4px;
      border-radius: 11px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      color: var(--muted);
      font-size: 14px;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .rank-medal.rank-1 {
      background: linear-gradient(135deg, #f59e0b 0%, #fbbf24 100%);
      color: #fff;
      border-color: transparent;
      box-shadow: 0 6px 14px rgba(245, 158, 11, 0.32);
    }
    .rank-medal.rank-2 {
      background: linear-gradient(135deg, #94a3b8 0%, #cbd5e1 100%);
      color: #fff;
      border-color: transparent;
      box-shadow: 0 5px 12px rgba(148, 163, 184, 0.3);
    }
    .rank-medal.rank-3 {
      background: linear-gradient(135deg, #d97706 0%, #f59e0b 100%);
      color: #fff;
      border-color: transparent;
      box-shadow: 0 5px 12px rgba(217, 119, 6, 0.28);
    }
    .rank-thumb {
      width: 58px;
      height: 82px;
      border-radius: 10px;
      overflow: hidden;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 20px;
      font-weight: 800;
      position: relative;
      box-shadow: var(--shadow-sm);
    }
    .rank-thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .rank-info {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .rank-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .rank-title {
      margin: 0;
      font-size: 16px;
      font-weight: 730;
      line-height: 1.3;
    }
    .rank-type-pill {
      font-size: 11px;
      font-weight: 650;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      flex-shrink: 0;
    }
    .rank-meta {
      font-size: 12.5px;
      color: var(--muted);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .rank-side {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }
    .rank-counts {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .count-pill {
      font-size: 12px;
      font-weight: 650;
      padding: 4px 10px;
      border-radius: 999px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .count-pill.watching {
      background: var(--blue-soft);
      color: var(--blue);
    }
    .count-pill.want {
      background: var(--amber-soft);
      color: var(--amber);
    }
    .rank-total-count {
      font-size: 13px;
      font-weight: 750;
      color: var(--text);
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .rank-collect-btn {
      padding: 6px 12px;
      font-size: 12.5px;
      font-weight: 650;
      border-radius: 10px;
      white-space: nowrap;
    }
    .rank-collect-btn.saved {
      background: var(--green-soft);
      color: var(--green);
      border-color: transparent;
    }
    .rank-user-rating-pill {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--amber-soft);
      color: var(--amber);
      flex-shrink: 0;
    }
    .rank-users-block {
      margin-top: 6px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .rank-user-item {
      padding: 7px 10px;
      border-radius: 11px;
      background: var(--note-bg);
      border: 1px solid var(--border);
      border-left: 3px solid var(--accent-soft);
      font-size: 12px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      line-height: 1.42;
    }
    .rank-user-avatar {
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background: var(--accent-grad);
      color: #fff;
      font-size: 10.5px;
      font-weight: 750;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .rank-user-name {
      font-weight: 700;
      color: var(--text);
    }
    .rank-user-status {
      font-size: 10.5px;
      font-weight: 650;
      padding: 1px 6px;
      border-radius: 999px;
    }
    .rank-user-status.watching {
      background: var(--blue-soft);
      color: var(--blue);
    }
    .rank-user-status.want {
      background: var(--amber-soft);
      color: var(--amber);
    }
    .rank-user-score {
      font-size: 11px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--amber-soft);
      color: var(--amber);
      font-variant-numeric: tabular-nums;
    }
    .rank-user-prog {
      font-size: 11px;
      color: var(--muted);
    }
    .rank-user-note {
      flex-basis: 100%;
      color: var(--text-secondary);
      line-height: 1.45;
      word-break: break-word;
    }
    .rank-users-more {
      align-self: flex-start;
      border: none;
      background: transparent;
      backdrop-filter: none;
      padding: 2px 4px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--accent);
    }
    .rank-users-more:hover:not(:disabled) {
      transform: none;
      text-decoration: underline;
    }
    .mobile-dock {
      display: none;
    }

    /* Sticky channel navigation */
    .channel-bar {
      position: sticky;
      top: 10px;
      z-index: 25;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 18px;
      padding: 6px;
      border-radius: 18px;
      background: var(--surface);
      backdrop-filter: blur(16px);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-sm);
    }
    .channel-tabs {
      display: inline-flex;
      padding: 3px;
      border-radius: 14px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      gap: 3px;
    }
    .channel-tab {
      border: none;
      background: transparent;
      backdrop-filter: none;
      border-radius: 11px;
      padding: 8px 16px;
      font-size: 13.5px;
      font-weight: 600;
      letter-spacing: 0.1px;
      color: var(--muted);
      white-space: nowrap;
      flex-shrink: 0;
      position: relative;
      transition: color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;
    }
    .channel-tab:hover:not(:disabled) {
      color: var(--text);
      transform: none;
      background: var(--surface);
    }
    .channel-tab.active {
      background: var(--accent-grad);
      color: #fff;
      box-shadow: 0 6px 18px rgba(91, 108, 249, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.18);
    }
    .subview-tabs {
      display: inline-flex;
      padding: 3px;
      border-radius: 13px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      gap: 3px;
    }
    .subview-tab {
      border: none;
      background: transparent;
      backdrop-filter: none;
      border-radius: 10px;
      padding: 7px 14px;
      font-size: 13px;
      font-weight: 600;
      color: var(--muted);
      white-space: nowrap;
      transition: color 0.18s ease, background 0.18s ease;
    }
    .subview-tab:hover:not(:disabled) { color: var(--text); transform: none; background: var(--surface); }
    .subview-tab.active {
      background: var(--surface-solid);
      color: var(--accent);
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.07), inset 0 1px 0 var(--glass-highlight);
    }

    /* Discover panel */
    .discover-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 14px;
    }
    .discover-cats {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      align-items: center;
    }
    .discover-tools {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-left: auto;
    }
    .discover-search {
      width: 190px;
      padding: 7px 11px;
      font-size: 13px;
    }
    .discover-source-pill {
      font-size: 11px;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 999px;
      letter-spacing: 0.02em;
      white-space: nowrap;
      flex-shrink: 0;
      border: 1px solid transparent;
      background: var(--surface-soft);
      color: var(--muted);
    }
    .discover-source-pill.src-tmdb {
      background: var(--teal-soft);
      color: var(--teal);
      border-color: rgba(13, 148, 136, 0.22);
    }
    .discover-source-pill.src-bgm {
      background: var(--pink-soft);
      color: var(--pink);
      border-color: rgba(219, 39, 119, 0.2);
    }
    .discover-source-pill.src-cinemeta {
      background: var(--green-soft);
      color: var(--green);
      border-color: rgba(5, 150, 105, 0.2);
    }
    .discover-notice {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 13px;
      margin-bottom: 14px;
      border-radius: 12px;
      background: var(--accent-soft);
      border: 1px solid rgba(91, 108, 249, 0.2);
      color: var(--text-secondary);
      font-size: 12.5px;
    }
    .discover-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
      gap: 16px;
    }
    .poster-card {
      background: var(--surface);
      backdrop-filter: blur(12px);
      border: 1px solid var(--border);
      border-radius: 16px;
      overflow: hidden;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      cursor: pointer;
      position: relative;
      contain: layout style;
      transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.22s ease, border-color 0.22s ease;
    }
    /* 悬停时加一圈柔光轮廓，让卡片从网格里「浮起来」 */
    .poster-card::after {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: inherit;
      pointer-events: none;
      opacity: 0;
      box-shadow: 0 0 0 1px rgba(91, 108, 249, 0.28), 0 0 26px rgba(91, 108, 249, 0.18);
      transition: opacity 0.22s ease;
    }
    .poster-card:hover {
      transform: translateY(-6px);
      box-shadow: var(--shadow-hover);
      border-color: var(--border-strong);
    }
    .poster-card:hover::after { opacity: 1; }
    .poster-card-cover {
      position: relative;
      aspect-ratio: 2 / 3;
      width: 100%;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 36px;
      font-weight: 800;
    }
    .poster-card-cover::after {
      content: "";
      position: absolute;
      inset: auto 0 0 0;
      height: 46%;
      background: linear-gradient(180deg, transparent 0%, rgba(15, 23, 42, 0.30) 62%, rgba(15, 23, 42, 0.58) 100%);
      pointer-events: none;
      z-index: 1;
    }
    .poster-card-cover img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform 0.25s ease;
    }
    .poster-fallback {
      position: relative;
      z-index: 1;
      user-select: none;
    }
    .poster-card:hover .poster-card-cover img {
      transform: scale(1.045);
    }
    .poster-year-pill {
      position: absolute;
      left: 8px;
      bottom: 8px;
      z-index: 2;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.7);
      backdrop-filter: blur(6px);
      border: 1px solid rgba(255, 255, 255, 0.16);
      color: rgba(255, 255, 255, 0.94);
      font-size: 10.5px;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.02em;
      pointer-events: none;
    }
    .score-pill {
      position: absolute;
      top: 8px;
      left: 8px;
      z-index: 2;
      padding: 3px 8px 3px 7px;
      border-radius: 999px;
      background: linear-gradient(135deg, rgba(15, 23, 42, 0.82), rgba(15, 23, 42, 0.62));
      backdrop-filter: blur(8px);
      border: 1px solid rgba(251, 191, 36, 0.28);
      color: #fbbf24;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.2px;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.22);
    }
    .saved-pill {
      position: absolute;
      top: 8px;
      right: 8px;
      z-index: 2;
      padding: 3px 8px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.92);
      border: 1px solid rgba(255, 255, 255, 0.22);
      color: #fff;
      font-size: 11px;
      font-weight: 650;
      box-shadow: 0 2px 10px rgba(5, 150, 105, 0.32);
    }
    .saved-pill.st-在追 { background: rgba(37, 99, 235, 0.92); box-shadow: 0 2px 10px rgba(37, 99, 235, 0.32); }
    .saved-pill.st-想看 { background: rgba(217, 119, 6, 0.92); box-shadow: 0 2px 10px rgba(217, 119, 6, 0.32); }
    .saved-pill.st-已看完 { background: rgba(5, 150, 105, 0.92); }
    .saved-pill.st-搁置 { background: rgba(71, 85, 105, 0.9); box-shadow: 0 2px 10px rgba(71, 85, 105, 0.28); }
    .poster-card-body {
      padding: 12px 13px 13px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      flex: 1;
    }
    .poster-card-title {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      line-height: 1.34;
      letter-spacing: -0.1px;
      color: var(--text);
      display: -webkit-box;
      -webkit-line-clamp: 1;
      -webkit-box-orient: vertical;
      overflow: hidden;
      transition: color 0.18s ease;
    }
    .poster-card:hover .poster-card-title { color: var(--accent); }
    .poster-card-sub {
      margin: 0;
      font-size: 11.5px;
      color: var(--muted);
      line-height: 1.45;
      letter-spacing: 0.1px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      min-height: 33px;
    }
    .poster-card-btn {
      margin-top: auto;
      width: 100%;
      padding: 7px 10px;
      font-size: 12px;
      font-weight: 600;
      border-radius: 10px;
      background: var(--surface-soft);
      transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
    }
    .poster-card:hover .poster-card-btn:not(.saved) {
      background: var(--accent-soft);
      color: var(--accent);
      border-color: rgba(91, 108, 249, 0.25);
    }
    .poster-card-btn.saved {
      background: var(--green-soft);
      color: var(--green);
      border-color: transparent;
    }
    .discover-more {
      display: flex;
      justify-content: center;
      margin-top: 20px;
    }

    /* Shimmer skeleton cards */
    .skeleton-card {
      border-radius: 15px;
      background: var(--surface);
      border: 1px solid var(--border);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .sk-shimmer {
      background: linear-gradient(90deg, var(--shimmer-base) 25%, var(--shimmer-hi) 50%, var(--shimmer-base) 75%);
      background-size: 200% 100%;
      animation: shimmer 1.4s ease-in-out infinite;
    }
    .sk-cover { aspect-ratio: 2 / 3; width: 100%; }
    .sk-body { padding: 11px 12px 12px; display: flex; flex-direction: column; gap: 8px; }
    .sk-line { height: 13px; border-radius: 6px; width: 82%; }
    .sk-line.short { height: 11px; width: 58%; }
    .sk-btn { height: 28px; border-radius: 9px; width: 100%; margin-top: 4px; }
    @keyframes shimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
    @keyframes pulse {
      0%, 100% { opacity: 0.72; }
      50% { opacity: 0.38; }
    }

    /* Stats strip */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 16px;
    }
    .stat-card {
      background: var(--surface);
      backdrop-filter: blur(12px);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 13px 15px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      box-shadow: var(--shadow-sm);
      position: relative;
      overflow: hidden;
    }
    .stat-card:hover { box-shadow: var(--shadow); }
    .stat-card.active {
      border-color: var(--accent);
      background: var(--surface-solid);
      box-shadow: 0 0 0 3px var(--accent-soft), var(--shadow-sm);
    }
    .stat-card.active::after {
      content: "";
      position: absolute;
      inset: 0 0 auto 0;
      height: 3px;
      background: var(--accent-grad);
    }
    .stat-card[data-status="在追"].active {
      border-color: var(--blue);
      box-shadow: 0 0 0 3px var(--blue-soft), var(--shadow-sm);
    }
    .stat-card[data-status="在追"].active::after { background: linear-gradient(90deg, var(--blue), #38bdf8); }
    .stat-card[data-status="想看"].active {
      border-color: var(--amber-dot);
      box-shadow: 0 0 0 3px var(--amber-soft), var(--shadow-sm);
    }
    .stat-card[data-status="想看"].active::after { background: linear-gradient(90deg, var(--amber-dot), #fbbf24); }
    .stat-card[data-status="已看完"].active {
      border-color: var(--green-dot);
      box-shadow: 0 0 0 3px var(--green-soft), var(--shadow-sm);
    }
    .stat-card[data-status="已看完"].active::after { background: var(--green-grad); }
    .stat-card[data-status="搁置"].active {
      border-color: var(--slate);
      box-shadow: 0 0 0 3px var(--slate-soft), var(--shadow-sm);
    }
    .stat-card[data-status="搁置"].active::after { background: var(--slate); }
    .stat-head {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
      color: var(--muted);
      font-weight: 500;
    }
    .stat-dot { width: 8px; height: 8px; border-radius: 999px; flex-shrink: 0; }
    .dot-全部 { background: var(--accent-grad); }
    .dot-在追 { background: var(--blue); }
    .dot-想看 { background: var(--amber-dot); }
    .dot-已看完 { background: var(--green-dot); }
    .dot-搁置 { background: var(--slate); }
    .stat-value {
      font-size: 24px;
      font-weight: 750;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
    }

    /* Search & tag bar */
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 12px;
      align-items: center;
    }
    .search-box {
      flex: 1 1 240px;
      position: relative;
      display: flex;
      align-items: center;
    }
    .search-box svg.ico {
      position: absolute;
      left: 13px;
      color: var(--muted);
      pointer-events: none;
    }
    .search-input {
      width: 100%;
      padding-left: 38px;
      backdrop-filter: blur(10px);
    }
    .sort-select { min-width: 140px; backdrop-filter: blur(10px); }
    .random-pick-btn { white-space: nowrap; }

    .tag-filter-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      margin-bottom: 18px;
      align-items: center;
    }
    .filter-chip {
      font-size: 12px;
      padding: 5px 12px;
      border-radius: 999px;
      background: var(--surface);
      border: 1px solid var(--border);
      color: var(--muted);
      font-weight: 500;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
    }
    .filter-chip:hover:not(:disabled):not(.active) {
      color: var(--text);
      border-color: var(--border-strong);
      transform: translateY(-1px);
    }
    .filter-chip.active {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent);
      font-weight: 600;
      box-shadow: 0 2px 10px rgba(91, 108, 249, 0.14);
    }
    .filter-count-pill {
      font-size: 11.5px;
      color: var(--muted);
      margin-left: auto;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .filter-reset-btn {
      font-size: 11.5px;
      padding: 3px 9px;
      border-radius: 999px;
      color: var(--accent);
      background: var(--accent-soft);
      border-color: transparent;
      white-space: nowrap;
      flex-shrink: 0;
    }

    /* Grid, Poster Wall & Compact views */
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
      gap: 16px;
    }
    .cards-grid.poster-wall {
      grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
      gap: 16px;
    }
    .cards-grid.compact {
      grid-template-columns: 1fr;
      gap: 10px;
    }

    .anime-card {
      background: var(--surface);
      backdrop-filter: blur(14px);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      cursor: pointer;
      contain: layout style;
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .anime-card:hover {
      transform: translateY(-2px);
      box-shadow: var(--shadow-hover);
      border-color: var(--border-strong);
    }
    .anime-card:hover .card-title { color: var(--accent); }
    .card-accent-bar { height: 3.5px; width: 100%; flex-shrink: 0; }
    .status-bar-在追 { background: linear-gradient(90deg, var(--blue), #38bdf8); }
    .status-bar-想看 { background: linear-gradient(90deg, var(--amber-dot), #fbbf24); }
    .status-bar-已看完 { background: var(--green-grad); }
    .status-bar-搁置 { background: var(--slate); }

    .card-body {
      padding: 15px 16px 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      flex: 1;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
    }
    .card-identity {
      display: flex;
      align-items: flex-start;
      gap: 13px;
      min-width: 0;
      flex: 1;
    }
    .poster-thumb {
      position: relative;
      width: 70px;
      height: 98px;
      border-radius: 11px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 24px;
      font-weight: 750;
      overflow: hidden;
      box-shadow: 0 7px 18px rgba(15, 23, 42, 0.18);
      background-size: cover;
    }
    .poster-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .card-title-wrap { min-width: 0; flex: 1; padding-top: 2px; }
    .card-title {
      margin: 0;
      font-size: 16.5px;
      font-weight: 700;
      letter-spacing: -0.01em;
      line-height: 1.32;
      word-break: break-word;
      transition: color 0.15s ease;
    }
    .card-sub-meta {
      font-size: 11.5px;
      color: var(--muted);
      margin-top: 5px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Status select wrapper with real SVG chevron */
    .status-select-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      border-radius: 999px;
      flex-shrink: 0;
      transition: background-color 0.15s ease;
    }
    .status-select {
      appearance: none;
      -webkit-appearance: none;
      -moz-appearance: none;
      background: transparent;
      background-image: none;
      border: 1px solid transparent;
      padding: 4px 24px 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 650;
      color: inherit;
      cursor: pointer;
    }
    .status-select::picker-icon {
      display: none;
    }
    .status-select::-ms-expand {
      display: none;
    }
    .status-select:focus { box-shadow: 0 0 0 2px var(--accent-soft); }
    .status-chevron {
      position: absolute;
      right: 8px;
      width: 11px;
      height: 11px;
      pointer-events: none;
      stroke: currentColor;
      fill: none;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .status-在追 { background-color: var(--blue-soft); color: var(--blue); }
    .status-想看 { background-color: var(--amber-soft); color: var(--amber); }
    .status-已看完 { background-color: var(--green-soft); color: var(--green); }
    .status-搁置 { background-color: var(--slate-soft); color: var(--slate); }

    .progress-box { display: flex; flex-direction: column; gap: 7px; }
    .progress-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: 12.5px;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }
    .progress-text strong { color: var(--text); font-weight: 700; }
    .ep-controls { display: inline-flex; align-items: center; gap: 5px; }
    .ep-btn { padding: 3px 9px; border-radius: 8px; font-size: 12px; font-weight: 650; height: 27px; }
    .bar-track { height: 7px; border-radius: 999px; background: var(--surface-soft); overflow: hidden; }
    .bar-fill { height: 100%; background: var(--accent-grad); border-radius: 999px; transition: width 0.25s ease; }
    .bar-fill.done { background: var(--green-grad); }

    .tags-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .tag {
      font-size: 11.5px;
      padding: 2px 9px;
      border-radius: 999px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      color: var(--muted);
      cursor: pointer;
      transition: all 0.14s ease;
    }
    .tag:hover, .tag.active { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
    .rating-badge {
      font-size: 11.5px;
      padding: 2px 9px;
      border-radius: 999px;
      background: var(--gold-soft);
      color: var(--gold);
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .card-note {
      margin: 0;
      padding: 9px 11px;
      border-radius: 10px;
      background: var(--note-bg);
      border: 1px solid var(--border);
      font-size: 12.5px;
      color: var(--text-secondary);
      line-height: 1.5;
      word-break: break-word;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .card-note.empty { color: var(--muted); font-style: italic; }
    .card-note:not(.empty) { border-left: 3px solid var(--accent-soft); padding-left: 11px; }

    .card-foot {
      margin-top: auto;
      padding-top: 8px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12px;
      color: var(--muted);
    }
    .date-label { display: inline-flex; align-items: center; gap: 5px; font-variant-numeric: tabular-nums; }
    .foot-btns { display: flex; gap: 2px; }

    /* Poster Wall view cards */
    .poster-wall-card {
      background: var(--surface);
      backdrop-filter: blur(12px);
      border: 1px solid var(--border);
      border-radius: 15px;
      overflow: hidden;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      cursor: pointer;
      contain: layout style;
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .poster-wall-card:hover {
      transform: translateY(-3px);
      box-shadow: var(--shadow-hover);
      border-color: var(--border-strong);
    }
    .poster-wall-cover {
      position: relative;
      aspect-ratio: 2 / 3;
      width: 100%;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 38px;
      font-weight: 800;
    }
    .poster-wall-cover img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform 0.28s ease;
    }
    .poster-wall-card:hover .poster-wall-cover img { transform: scale(1.04); }
    .poster-wall-scrim {
      position: absolute;
      inset: auto 0 0 0;
      height: 48%;
      background: linear-gradient(180deg, transparent 0%, rgba(15, 23, 42, 0.78) 100%);
      pointer-events: none;
      z-index: 1;
    }
    .poster-status-pill {
      position: absolute;
      top: 8px;
      right: 8px;
      z-index: 2;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      color: #fff;
      backdrop-filter: blur(6px);
    }
    .poster-status-pill.st-在追 { background: rgba(37, 99, 235, 0.9); }
    .poster-status-pill.st-想看 { background: rgba(217, 119, 6, 0.9); }
    .poster-status-pill.st-已看完 { background: rgba(5, 150, 105, 0.92); }
    .poster-status-pill.st-搁置 { background: rgba(71, 85, 105, 0.88); }
    .poster-quick-btn {
      position: absolute;
      right: 8px;
      bottom: 11px;
      z-index: 3;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.28);
      background: rgba(15, 23, 42, 0.72);
      color: #fff;
      font-size: 11.5px;
      font-weight: 700;
      backdrop-filter: blur(8px);
    }
    .poster-quick-btn:hover:not(:disabled) {
      background: var(--accent);
      border-color: transparent;
      transform: scale(1.04);
    }
    .poster-quick-btn.done {
      background: rgba(16, 185, 129, 0.92);
      border-color: transparent;
    }
    .poster-wall-progress {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 4px;
      background: rgba(15, 23, 42, 0.48);
      z-index: 2;
    }
    .poster-wall-progress-fill {
      height: 100%;
      background: var(--accent-grad);
      transition: width 0.25s ease;
    }
    .poster-wall-progress-fill.done { background: var(--green-grad); }
    .poster-wall-info {
      padding: 10px 11px 11px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .poster-wall-title {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .poster-wall-meta {
      font-size: 11.5px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Compact row layout */
    .cards-grid.compact .anime-card { flex-direction: row; align-items: stretch; }
    .cards-grid.compact .card-accent-bar { width: 4px; height: auto; }
    .cards-grid.compact .card-body {
      padding: 11px 14px;
      flex-direction: row;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px 16px;
    }
    .cards-grid.compact .card-head { flex: 1 1 250px; align-items: center; }
    .cards-grid.compact .card-identity { align-items: center; }
    .cards-grid.compact .poster-thumb { width: 38px; height: 52px; border-radius: 8px; font-size: 14px; }
    .cards-grid.compact .progress-box { flex: 1 1 240px; max-width: 340px; }
    .cards-grid.compact .tags-row { flex: 1 1 180px; }
    .cards-grid.compact .card-note { display: none; }
    .cards-grid.compact .card-foot { margin-top: 0; padding-top: 0; border-top: none; gap: 10px; }
    .cards-grid.compact .date-label { display: none; }

    .empty-state {
      grid-column: 1 / -1;
      text-align: center;
      padding: 46px 20px;
      background: var(--surface);
      backdrop-filter: blur(12px);
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius);
      color: var(--muted);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
    }
    .empty-state-icon {
      width: 44px;
      height: 44px;
      border-radius: 13px;
      background: var(--accent-soft);
      color: var(--accent);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .empty-state-icon svg.ico { width: 22px; height: 22px; }
    .empty-state-text {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
      max-width: 420px;
    }
    .empty-state-actions {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    /* Modals */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.56);
      backdrop-filter: blur(6px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      z-index: 50;
    }
    .modal {
      width: 100%;
      max-width: 540px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 24px;
      box-shadow: var(--shadow);
      max-height: 92vh;
      overflow-y: auto;
      animation: popIn 0.16s ease-out;
      position: relative;
    }
    @keyframes popIn {
      from { opacity: 0; transform: scale(0.97) translateY(6px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }
    @keyframes sheetUp {
      from { opacity: 0; transform: translateY(28px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
    }
    .modal-header h2 { margin: 0; font-size: 18px; font-weight: 700; }
    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .form-field { display: flex; flex-direction: column; gap: 5px; font-size: 13px; }
    .form-field.full { grid-column: 1 / -1; }
    .form-field label { color: var(--muted); font-weight: 600; font-size: 12.5px; }
    .title-search-row { display: flex; gap: 8px; }
    .title-search-row input { flex: 1; }
    .bgm-results {
      margin-top: 6px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface-soft);
      max-height: 230px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
    }
    .bgm-item {
      width: 100%;
      border: none;
      border-bottom: 1px solid var(--border);
      border-radius: 0;
      background: transparent;
      backdrop-filter: none;
      padding: 9px 11px;
      display: flex;
      align-items: center;
      gap: 10px;
      text-align: left;
      justify-content: flex-start;
    }
    .bgm-item:last-child { border-bottom: none; }
    .bgm-item:hover { background: var(--accent-soft); transform: none; }
    .bgm-item-img {
      width: 34px;
      height: 46px;
      border-radius: 6px;
      object-fit: cover;
      flex-shrink: 0;
      background: var(--border);
    }
    .bgm-item-info { min-width: 0; flex: 1; }
    .bgm-item-title { font-size: 13.5px; font-weight: 650; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .bgm-item-sub { font-size: 11.5px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }

    /* Detail modal */
    .detail-modal {
      width: 100%;
      max-width: 760px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      border-radius: 22px;
      box-shadow: var(--shadow);
      max-height: 92vh;
      overflow-y: auto;
      position: relative;
      animation: popIn 0.16s ease-out;
    }
    .detail-banner {
      position: relative;
      height: 140px;
      overflow: hidden;
      background: var(--accent-grad);
    }
    .detail-banner-img {
      position: absolute;
      inset: -20px;
      width: calc(100% + 40px);
      height: calc(100% + 40px);
      object-fit: cover;
      filter: blur(22px) saturate(1.2);
      opacity: 0.55;
      transform: scale(1.08);
    }
    .detail-banner-mask {
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, rgba(15, 23, 42, 0.14) 0%, var(--surface-solid) 100%);
    }
    .detail-close-btn {
      position: absolute;
      top: 14px;
      right: 14px;
      z-index: 3;
      width: 34px;
      height: 34px;
      padding: 0;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.45);
      color: #fff;
      border: 1px solid rgba(255, 255, 255, 0.22);
    }
    .detail-close-btn:hover { background: rgba(15, 23, 42, 0.72); border-color: rgba(255,255,255,0.4); }

    .detail-body { position: relative; z-index: 2; padding: 0 26px 24px; margin-top: -66px; }
    .detail-top { display: flex; gap: 22px; align-items: flex-start; }
    .detail-poster {
      width: 168px;
      height: 236px;
      border-radius: 14px;
      flex-shrink: 0;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 48px;
      font-weight: 800;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.3);
      border: 3px solid var(--surface-solid);
    }
    .detail-poster img { width: 100%; height: 100%; object-fit: cover; display: block; }

    .detail-main { flex: 1; min-width: 0; padding-top: 22px; }
    .detail-title-row { display: flex; align-items: flex-start; gap: 6px; }
    .detail-title { margin: 0; font-size: 23px; font-weight: 780; line-height: 1.25; letter-spacing: -0.02em; }
    .detail-copy-btn {
      flex-shrink: 0;
      width: 28px;
      height: 28px;
      padding: 0;
      margin-top: 2px;
      border-radius: 8px;
      color: var(--muted);
    }
    .detail-copy-btn:hover:not(:disabled) { color: var(--accent); background: var(--accent-soft); }
    .detail-orig { margin: 4px 0 10px; font-size: 13.5px; color: var(--muted); }
    .detail-credits { margin: 0 0 10px; font-size: 12.5px; color: var(--text-secondary); line-height: 1.5; }

    .detail-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      align-items: center;
      margin-bottom: 12px;
    }
    .meta-pill {
      font-size: 12px;
      padding: 3px 10px;
      border-radius: 999px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      color: var(--text-secondary);
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .meta-pill.bgm {
      background: var(--pink-soft);
      border-color: transparent;
      color: var(--pink);
      font-weight: 650;
    }
    .meta-pill.douban {
      background: var(--green-soft);
      border-color: transparent;
      color: var(--green);
      font-weight: 650;
    }
    .meta-pill.tmdb {
      background: var(--teal-soft);
      border-color: transparent;
      color: var(--teal);
      font-weight: 650;
    }
    .tmdb-config-row {
      display: flex;
      gap: 8px;
      margin-top: 10px;
      flex-wrap: wrap;
      align-items: center;
    }
    .tmdb-config-row input {
      flex: 1 1 220px;
      min-width: 0;
    }
    .tmdb-config-hint {
      margin-top: 8px;
      font-size: 11.5px;
      color: var(--muted);
      line-height: 1.5;
    }
    .meta-src-tag {
      display: inline-block;
      font-size: 10.5px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 6px;
      margin-right: 6px;
      vertical-align: middle;
    }
    .meta-src-tag.tmdb { background: var(--teal-soft); color: var(--teal); }
    .meta-src-tag.bgm { background: var(--pink-soft); color: var(--pink); }

    /* ---------------- 播放：海报悬浮按钮 ---------------- */
    .poster-play-btn {
      position: absolute;
      inset: 0;
      margin: auto;
      width: 54px;
      height: 54px;
      border-radius: 50%;
      border: none !important;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 3;
      cursor: pointer;
      color: #fff;
      background: rgba(15, 23, 42, 0.55);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      box-shadow: 0 6px 20px rgba(15, 23, 42, 0.35), inset 0 0 0 1.5px rgba(255, 255, 255, 0.55);
      opacity: 0;
      transform: scale(0.82);
      transition: opacity 0.18s ease, transform 0.18s ease, background 0.18s ease;
      pointer-events: none;
    }
    .poster-play-btn svg {
      width: 24px;
      height: 24px;
      margin-left: 3px;
      fill: currentColor;
      display: block;
    }
    .poster-card:hover .poster-play-btn,
    .poster-wall-card:hover .poster-play-btn,
    .poster-play-btn:focus-visible {
      opacity: 1;
      transform: scale(1);
      pointer-events: auto;
    }
    .poster-play-btn:hover {
      background: var(--accent);
      box-shadow: 0 8px 26px rgba(91, 108, 249, 0.45), inset 0 0 0 1.5px rgba(255, 255, 255, 0.6);
    }
    .poster-play-btn.loading { pointer-events: none; }
    .poster-play-btn.loading svg { display: none; }
    .poster-play-btn.mini {
      width: 28px;
      height: 28px;
      box-shadow: 0 3px 10px rgba(15, 23, 42, 0.3), inset 0 0 0 1px rgba(255, 255, 255, 0.5);
    }
    .poster-play-btn.mini svg { width: 13px; height: 13px; margin-left: 1.5px; }
    .anime-card:hover .poster-play-btn.mini { opacity: 1; transform: scale(1); pointer-events: auto; }
    .poster-play-btn.loading::after {
      content: "";
      width: 20px;
      height: 20px;
      border-radius: 50%;
      border: 2.5px solid rgba(255, 255, 255, 0.35);
      border-top-color: #fff;
      animation: playspin 0.7s linear infinite;
    }
    @keyframes playspin { to { transform: rotate(360deg); } }
    /* 触屏设备没有 hover，直接常驻显示 */
    @media (hover: none) {
      .poster-play-btn {
        opacity: 1;
        transform: scale(1);
        pointer-events: auto;
        width: 38px;
        height: 38px;
      }
      .poster-play-btn svg { width: 17px; height: 17px; }
    }

    /* ---------------- 详情内嵌播放器 ---------------- */
    .dplayer {
      margin-bottom: 16px;
      border: 1px solid var(--border);
      border-radius: 16px;
      background: var(--surface-soft);
      overflow: hidden;
      box-shadow: var(--shadow-sm);
      animation: dplayerIn 0.26s ease;
    }
    @keyframes dplayerIn {
      from { opacity: 0; transform: translateY(-6px); }
      to { opacity: 1; transform: none; }
    }
    .dplayer.hidden { display: none; }

    .dplayer-stage {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      background: #05070d;
      overflow: hidden;
    }
    .dplayer-stage video {
      width: 100%;
      height: 100%;
      display: block;
      background: #05070d;
      outline: none;
    }

    /* 加载 / 错误遮罩 */
    .dplayer-overlay {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 20px;
      text-align: center;
      font-size: 13px;
      line-height: 1.6;
      color: rgba(255, 255, 255, 0.82);
      background: radial-gradient(120% 90% at 50% 40%, rgba(11, 17, 32, 0.72) 0%, rgba(5, 7, 13, 0.94) 100%);
      backdrop-filter: blur(2px);
      transition: opacity 0.22s ease;
      z-index: 2;
    }
    .dplayer-overlay.hidden { display: none; }
    .dplayer-overlay.is-error #dplayerOverlayText { max-width: 30em; }
    .dplayer-spinner {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: 2.5px solid rgba(255, 255, 255, 0.18);
      border-top-color: #fff;
      animation: dpspin 0.85s linear infinite;
    }
    .dplayer-overlay.is-error .dplayer-spinner {
      animation: none;
      border-color: rgba(244, 63, 94, 0.35);
      border-top-color: #f43f5e;
      position: relative;
    }
    @keyframes dpspin { to { transform: rotate(360deg); } }

    /* 全屏后的标题浮层 */
    .dplayer-fs-head {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      display: none;
      align-items: baseline;
      gap: 10px;
      padding: 14px 18px 40px;
      color: #fff;
      background: linear-gradient(180deg, rgba(0, 0, 0, 0.72) 0%, transparent 100%);
      pointer-events: none;
      z-index: 3;
      transition: opacity 0.25s ease;
    }
    .dplayer-fs-title {
      font-size: 15px;
      font-weight: 700;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .dplayer-fs-sub {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.66);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex: none;
      max-width: 50%;
    }
    .dplayer-stage:fullscreen { border-radius: 0; }
    .dplayer-stage:fullscreen .dplayer-fs-head { display: flex; }
    .dplayer-stage:fullscreen .dplayer-fs-btn { opacity: 0; pointer-events: none; }
    .dplayer-stage:-webkit-full-screen { border-radius: 0; }
    .dplayer-stage:-webkit-full-screen .dplayer-fs-head { display: flex; }
    .dplayer-stage:-webkit-full-screen .dplayer-fs-btn { opacity: 0; pointer-events: none; }

    .dplayer-fs-btn {
      position: absolute;
      right: 12px;
      bottom: 12px;
      width: 38px;
      height: 38px;
      padding: 0;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      background: rgba(10, 14, 25, 0.5);
      border: 1px solid rgba(255, 255, 255, 0.16) !important;
      backdrop-filter: blur(8px);
      opacity: 0;
      transition: opacity 0.18s ease, background 0.18s ease;
      z-index: 4;
    }
    .dplayer-fs-btn svg { width: 17px; height: 17px; }
    .dplayer-stage:hover .dplayer-fs-btn { opacity: 1; }
    .dplayer-fs-btn:hover { background: rgba(91, 108, 249, 0.85); }
    .dplayer-fs-btn:focus-visible { opacity: 1; }

    /* 下方面板 */
    .dplayer-panel {
      padding: 12px 14px 13px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      border-top: 1px solid var(--border);
    }

    /* 续播提示条 */
    .dplayer-resume {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding: 9px 12px;
      border-radius: 12px;
      background: var(--accent-soft);
      border: 1px solid rgba(91, 108, 249, 0.22);
    }
    .dplayer-resume.hidden { display: none; }
    .dplayer-resume-ico {
      width: 16px;
      height: 16px;
      flex: none;
      color: var(--accent);
    }
    .dplayer-resume-text {
      font-size: 12.5px;
      color: var(--text-secondary);
      margin-right: auto;
    }
    .dplayer-resume-text b { color: var(--text); font-weight: 700; }
    .dplayer-resume-time { color: var(--muted); margin-left: 2px; }
    .dplayer-resume-actions { display: flex; gap: 7px; flex-wrap: wrap; }
    .dplayer-resume-actions button {
      font-size: 12px;
      padding: 5px 11px;
      border-radius: 9px;
    }

    .dplayer-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }
    .dplayer-label {
      flex: none;
      min-width: 38px;
      padding-top: 4px;
      font-size: 12px;
      font-weight: 700;
      color: var(--muted);
      letter-spacing: 0.02em;
    }
    .dplayer-label-sub {
      font-style: normal;
      font-weight: 600;
      color: var(--muted);
      opacity: 0.75;
      margin-left: 1px;
    }

    .dplayer-sources {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      flex: 1;
      min-width: 0;
    }
    .dplayer-source {
      font-size: 12px;
      font-weight: 650;
      padding: 4px 12px;
      border-radius: 999px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      color: var(--text-secondary);
      transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
    }
    .dplayer-source:hover { border-color: var(--border-strong); color: var(--text); }
    .dplayer-source.active {
      background: var(--accent-soft);
      border-color: rgba(91, 108, 249, 0.4);
      color: var(--accent);
    }
    .dplayer-source .dplayer-source-badge {
      display: inline-block;
      margin-left: 5px;
      font-size: 10px;
      font-weight: 700;
      padding: 0 4px;
      border-radius: 4px;
      background: var(--green-soft);
      color: var(--green);
      vertical-align: 1px;
    }

    /* 剧集网格 */
    .dplayer-eps {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(58px, 1fr));
      gap: 6px;
      flex: 1;
      min-width: 0;
      max-height: 156px;
      overflow-y: auto;
      padding-right: 2px;
      scrollbar-width: thin;
    }
    .dplayer-ep {
      position: relative;
      font-size: 12px;
      font-weight: 600;
      padding: 6px 4px;
      border-radius: 8px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      color: var(--text-secondary);
      text-align: center;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease, transform 0.12s ease;
    }
    .dplayer-ep:hover {
      border-color: var(--accent);
      color: var(--accent);
      transform: translateY(-1px);
    }
    .dplayer-ep.active {
      background: var(--accent-grad);
      border-color: transparent;
      color: #fff;
      box-shadow: 0 3px 12px rgba(91, 108, 249, 0.34);
    }
    .dplayer-ep.active::after {
      content: "";
      position: absolute;
      left: 50%;
      bottom: 3px;
      width: 4px;
      height: 4px;
      margin-left: -2px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.85);
    }
    /* 看过的集数标记 */
    .dplayer-ep.seen:not(.active) {
      border-color: rgba(16, 185, 129, 0.32);
      color: var(--green);
      background: var(--green-soft);
    }

    .dplayer-tip {
      font-size: 11.5px;
      line-height: 1.6;
      color: var(--muted);
      min-height: 0;
    }
    .dplayer-tip:empty { display: none; }
    .dplayer-tip.error { color: var(--danger); }

    @media (max-width: 760px) {
      .dplayer { border-radius: 13px; margin-bottom: 13px; }
      .dplayer-panel { padding: 10px 11px 11px; gap: 9px; }
      .dplayer-row { flex-direction: column; gap: 6px; }
      .dplayer-label { padding-top: 0; }
      /* 竖排时子项必须占满宽度，否则 flex:1 会塌成 0 宽 */
      .dplayer-row > .dplayer-sources,
      .dplayer-row > .dplayer-eps { width: 100%; flex: none; }
      .dplayer-eps {
        grid-template-columns: repeat(auto-fill, minmax(52px, 1fr));
        max-height: 132px;
      }
      .dplayer-resume { padding: 8px 10px; }
      .dplayer-resume-actions { width: 100%; }
      .dplayer-resume-actions button { flex: 1; }
      .dplayer-fs-btn { width: 34px; height: 34px; right: 9px; bottom: 9px; }
    }
    @media (max-width: 420px) {
      .dplayer-eps { grid-template-columns: repeat(auto-fill, minmax(46px, 1fr)); }
    }

    /* 游客登录引导（排行 / 片单 / 播放受限时统一使用） */
    .login-gate {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 10px;
      padding: 44px 24px 48px;
      border-radius: var(--radius);
      background: var(--surface);
      border: 1px dashed var(--border-strong);
      box-shadow: var(--shadow-sm);
    }
    .login-gate svg {
      width: 42px;
      height: 42px;
      padding: 9px;
      box-sizing: border-box;
      border-radius: 13px;
      color: var(--accent);
      background: var(--accent-soft);
      margin-bottom: 2px;
    }
    .login-gate h3 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
      letter-spacing: -0.01em;
    }
    .login-gate p {
      margin: 0;
      max-width: 34em;
      font-size: 12.5px;
      line-height: 1.7;
      color: var(--muted);
    }
    .login-gate-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 9px;
      margin-top: 8px;
    }
    .login-gate-actions button { min-width: 92px; }
    @media (max-width: 760px) {
      .login-gate { padding: 34px 18px 38px; }
      .login-gate-actions { width: 100%; }
      .login-gate-actions button { flex: 1 1 0; }
    }

    .detail-progress {
      padding: 12px 14px;
      border-radius: 13px;
      background: var(--note-bg);
      border: 1px solid var(--border);
      margin-bottom: 12px;
    }

    /* Quick 1-10 rating bar inside detail modal */
    .quick-rating-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
      padding: 9px 12px;
      border-radius: 12px;
      background: var(--note-bg);
      border: 1px solid var(--border);
      margin-bottom: 12px;
    }
    .quick-rating-label {
      font-size: 12px;
      font-weight: 650;
      color: var(--muted);
      margin-right: 4px;
    }
    .rate-pill {
      min-width: 28px;
      height: 26px;
      padding: 0 7px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 650;
      background: var(--surface-soft);
      border: 1px solid transparent;
      color: var(--text-secondary);
      backdrop-filter: none;
    }
    .rate-pill:hover:not(:disabled) {
      border-color: var(--gold);
      color: var(--gold);
      transform: none;
    }
    .rate-pill.active {
      background: linear-gradient(135deg, #f59e0b 0%, #fbbf24 100%);
      color: #fff;
      border-color: transparent;
      box-shadow: 0 3px 10px rgba(245, 158, 11, 0.3);
    }
    .rate-clear {
      margin-left: auto;
      font-size: 11.5px;
      padding: 2px 8px;
      height: 24px;
      border-radius: 7px;
    }

    .detail-section { margin-top: 18px; }
    .detail-section-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }
    .detail-section-head h3 {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .detail-summary {
      margin: 0;
      font-size: 14px;
      color: var(--text-secondary);
      line-height: 1.72;
      white-space: pre-line;
    }
    .detail-summary.empty { color: var(--muted); font-style: italic; }

    .detail-note-box {
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--note-bg);
      border: 1px solid var(--border);
      font-size: 13.5px;
      color: var(--text-secondary);
      white-space: pre-line;
      cursor: text;
      transition: border-color 0.15s ease;
    }
    .detail-note-box:hover { border-color: var(--border-strong); }
    .detail-note-box.empty { color: var(--muted); font-style: italic; }
    .detail-note-editor {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .detail-note-editor textarea {
      width: 100%;
      resize: vertical;
      font-size: 13.5px;
      line-height: 1.6;
    }
    .detail-note-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .detail-note-hint {
      font-size: 11.5px;
      color: var(--muted);
    }

    .detail-footer {
      position: sticky;
      bottom: 0;
      z-index: 5;
      background: var(--surface-solid);
      margin: 18px -26px -24px;
      padding: 12px 26px 16px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }
    /* 详情底部的续播提示 */
    .detail-resume-hint {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 11px;
      border-radius: 999px;
      background: var(--accent-soft);
      border: 1px solid rgba(91, 108, 249, 0.22);
      font-size: 12px;
      font-weight: 600;
      color: var(--accent);
      max-width: 100%;
    }
    .detail-resume-hint.hidden { display: none; }
    .detail-resume-hint .ico { width: 13px; height: 13px; flex: none; }
    .detail-resume-hint span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ext-link {
      font-size: 13px;
      color: var(--accent);
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-weight: 600;
    }
    .ext-link:hover { text-decoration: underline; }

    /* Toast with optional undo action */
    .toast {
      position: fixed;
      left: 50%;
      bottom: 22px;
      transform: translateX(-50%);
      background: rgba(15, 23, 42, 0.92);
      color: #fff;
      backdrop-filter: blur(10px);
      padding: 9px 16px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 500;
      box-shadow: var(--shadow);
      z-index: 60;
      display: inline-flex;
      align-items: center;
      gap: 10px;
      max-width: 92vw;
    }
    html[data-theme="dark"] .toast {
      background: rgba(241, 245, 249, 0.95);
      color: #0f172a;
    }
    .toast-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .toast-undo-btn {
      border: none;
      background: rgba(129, 140, 248, 0.25);
      color: #a5b4fc;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      backdrop-filter: none;
      flex-shrink: 0;
    }
    html[data-theme="dark"] .toast-undo-btn {
      background: rgba(91, 108, 249, 0.16);
      color: #4f46e5;
    }
    .toast-undo-btn:hover { transform: none; opacity: 0.9; }

    /* Floating Back-to-Top button */
    .back-top-btn {
      position: fixed;
      right: 20px;
      bottom: 24px;
      width: 42px;
      height: 42px;
      padding: 0;
      border-radius: 999px;
      z-index: 35;
      box-shadow: var(--shadow);
      opacity: 0;
      pointer-events: none;
      transform: translateY(10px);
      transition: opacity 0.2s ease, transform 0.2s ease;
    }
    .back-top-btn.visible {
      opacity: 1;
      pointer-events: auto;
      transform: translateY(0);
    }

    /* ---------- 观看历程 ---------- */
    .history-timeline { display: flex; flex-direction: column; gap: 0; }
    .history-empty { padding: 14px 12px; text-align: center; font-size: 12px; color: var(--muted); border: 1px dashed var(--border); border-radius: 10px; }
    .history-round { display: flex; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--border); }
    .history-round:last-child { border-bottom: none; }
    .history-round-voided { opacity: 0.45; }
    .history-round-num { width: 26px; flex: 0 0 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: #fff; background: var(--accent-grad); }
    .history-round.done .history-round-num { background: linear-gradient(135deg, #10b981, #2dd4bf); }
    .history-round-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .history-round-status { font-size: 12.5px; font-weight: 650; color: var(--text); }
    .history-round-meta { font-size: 11px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 6px; }
    .history-round-meta b { font-weight: 600; color: var(--text); }
    .history-round-note { font-size: 11.5px; color: var(--text); line-height: 1.5; }
    .history-round-voided-tag { font-size: 10px; padding: 1px 6px; border-radius: 999px; background: rgba(239,68,68,.1); color: #ef4444; border: 1px solid rgba(239,68,68,.3); }
    .history-event { display: flex; gap: 8px; padding: 6px 0 6px 36px; font-size: 11px; color: var(--muted); border-bottom: 1px dashed var(--border); }
    .history-event:last-child { border-bottom: none; }
    .history-event-dot { width: 6px; height: 6px; border-radius: 50%; flex: 0 0 6px; margin-top: 5px; background: var(--border-strong); }
    .history-event-action { font-weight: 600; color: var(--text); }
    .history-event-date { color: var(--muted); }
    .history-event-note { color: var(--text); }
    .history-actions { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }

    /* ---------- 年度回顾 ---------- */
    .annual-review-modal { width: min(680px, 92vw); max-height: 86vh; display: flex; flex-direction: column; }
    .annual-review-modal .review-page { overflow-y: auto; padding: 4px 4px 20px; }
    .review-year-picker { padding: 6px 10px; border-radius: 8px; font-size: 13px; border: 1px solid var(--border); background: var(--surface); color: var(--text); cursor: pointer; }
    .review-page { padding: 20px 0 40px; }
    .review-head { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; flex-wrap: wrap; }
    .review-summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin-bottom: 20px; }
    .review-stat-card { padding: 14px 16px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 4px; }
    .review-stat-val { font-size: 24px; font-weight: 750; color: var(--text); }
    .review-stat-label { font-size: 11.5px; color: var(--muted); }
    .review-months { display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: 8px; margin-bottom: 20px; }
    .review-month { padding: 10px 8px; border-radius: 10px; text-align: center; background: var(--surface-soft); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 3px; }
    .review-month-label { font-size: 11px; color: var(--muted); }
    .review-month-val { font-size: 18px; font-weight: 700; color: var(--text); }
    .review-month-bar { height: 4px; border-radius: 2px; background: var(--border); overflow: hidden; margin-top: 4px; }
    .review-month-bar-fill { height: 100%; background: var(--accent-grad); border-radius: 2px; transition: width 0.4s ease; }
    .review-empty { padding: 40px 20px; text-align: center; color: var(--muted); font-size: 13px; }

    /* ---------- 系列关系 ---------- */
    .series-section { margin-top: 12px; }
    .series-group { margin-bottom: 10px; }
    .series-group-title { font-size: 13px; font-weight: 650; color: var(--text); margin-bottom: 6px; }
    .series-item { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 10px; cursor: pointer; transition: background 0.15s; }
    .series-item:hover { background: var(--surface-soft); }
    .series-item.series-item-season { cursor: default; }
    .series-item-arrow { color: var(--muted); font-size: 16px; line-height: 1; flex-shrink: 0; opacity: 0.55; transition: transform 0.15s ease, opacity 0.15s ease; }
    .series-item:not(.series-item-season):hover .series-item-arrow { opacity: 1; transform: translateX(2px); color: var(--accent); }
    .series-item-cover { width: 36px; height: 50px; border-radius: 6px; overflow: hidden; flex-shrink: 0; background: var(--surface-soft); }
    .series-item-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .series-item-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .series-item-title { font-size: 13px; font-weight: 600; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .series-item-orig { font-size: 11px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .series-item-meta { display: flex; gap: 8px; font-size: 11px; color: var(--muted); flex-wrap: wrap; }
    .series-item-score { color: #f59e0b; font-weight: 600; }
    .series-item-type { font-size: 10px; padding: 2px 7px; border-radius: 999px; color: #fff; flex-shrink: 0; font-weight: 600; }
    .series-item-cover-empty { display: flex; align-items: center; justify-content: center; font-size: 18px; }
    .series-item-kind { color: var(--muted); }
    .series-item-indirect { opacity: 0.92; }
    .series-item-indirect-tag { font-size: 9.5px; padding: 1px 5px; border-radius: 999px; background: var(--surface-soft); border: 1px dashed var(--border-strong); color: var(--muted); flex-shrink: 0; }
    .series-indirect-tip { font-size: 11px; color: var(--muted); padding: 6px 8px; margin-bottom: 8px; background: var(--surface-soft); border-radius: 8px; border-left: 3px solid var(--accent); }
    .series-empty { padding: 20px 14px; text-align: center; border: 1px dashed var(--border); border-radius: 12px; display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .series-empty-icon { font-size: 22px; line-height: 1; opacity: 0.55; }
    .series-empty-title { font-size: 13px; font-weight: 650; color: var(--text); line-height: 1.5; }
    .series-empty-desc { font-size: 11.5px; color: var(--muted); line-height: 1.65; }
    .series-empty-link { font-size: 11.5px; color: var(--accent); text-decoration: none; margin-top: 4px; }
    .series-empty-link:hover { text-decoration: underline; }

    @media (max-width: 760px) {
      .container { padding: 12px 12px calc(94px + env(safe-area-inset-bottom, 0px)); }
      .topbar {
        flex-wrap: nowrap;
        gap: 8px;
        margin-bottom: 12px;
      }
      .brand { min-width: 0; flex: 1; gap: 9px; }
      .brand-logo { width: 36px; height: 36px; border-radius: 11px; }
      .brand-logo svg.ico { width: 18px; height: 18px; }
      .brand-text { min-width: 0; }
      .brand-text h1 {
        font-size: 16.5px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .brand-text span {
        font-size: 11.5px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .actions { flex-shrink: 0; flex-wrap: nowrap; gap: 5px; }
      .actions button { padding: 7px 11px; font-size: 12.5px; }
      .actions button.icon-btn { width: 35px; height: 35px; }
      .user-chip { max-width: 94px; padding: 4px 8px 4px 5px; font-size: 12px; }
      .user-chip .role-badge { display: none; }
      #addBtnLabel { display: none; }
      #addBtn { width: 35px; height: 35px; padding: 0; }
      .channel-bar {
        top: 6px;
        padding: 6px;
        border-radius: 15px;
      }
      .channel-bar .channel-tabs { display: none; }
      .channel-bar.mobile-hidden { display: none; }
      .subview-tabs { width: 100%; justify-content: space-between; }
      .subview-tab { flex: 1; text-align: center; }

      .mobile-dock {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 4px;
        position: fixed;
        left: 14px;
        right: 14px;
        max-width: 420px;
        margin: 0 auto;
        bottom: calc(12px + env(safe-area-inset-bottom, 0px));
        z-index: 38;
        padding: 5px;
        border-radius: 28px;
        background: rgba(255, 255, 255, 0.52);
        backdrop-filter: blur(28px) saturate(1.85);
        -webkit-backdrop-filter: blur(28px) saturate(1.85);
        border: 1px solid rgba(255, 255, 255, 0.68);
        box-shadow:
          0 14px 36px rgba(15, 23, 42, 0.14),
          inset 0 1px 0 rgba(255, 255, 255, 0.88),
          inset 0 -1px 0 rgba(15, 23, 42, 0.05);
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        transition: opacity 0.16s ease;
      }
      html[data-theme="dark"] .mobile-dock {
        background: rgba(15, 23, 42, 0.56);
        border-color: rgba(255, 255, 255, 0.16);
        box-shadow:
          0 16px 40px rgba(0, 0, 0, 0.48),
          inset 0 1px 0 rgba(255, 255, 255, 0.18),
          inset 0 -1px 0 rgba(0, 0, 0, 0.25);
      }
      .mobile-dock.hidden { display: none; }
      body.modal-open .mobile-dock { opacity: 0; pointer-events: none; }
      .dock-thumb {
        position: absolute;
        top: 5px;
        bottom: 5px;
        left: 0;
        border-radius: 22px;
        pointer-events: none;
        z-index: 0;
        opacity: 0;
        background: rgba(255, 255, 255, 0.84);
        border: 1px solid rgba(255, 255, 255, 0.92);
        box-shadow:
          0 4px 14px rgba(91, 108, 249, 0.16),
          inset 0 1px 0 rgba(255, 255, 255, 0.95);
        transition: transform 0.3s cubic-bezier(0.22, 1.12, 0.36, 1), width 0.25s ease, opacity 0.18s ease;
      }
      html[data-theme="dark"] .dock-thumb {
        background: rgba(129, 140, 248, 0.24);
        border-color: rgba(255, 255, 255, 0.18);
        box-shadow:
          0 4px 16px rgba(99, 102, 241, 0.28),
          inset 0 1px 0 rgba(255, 255, 255, 0.22);
      }
      .mobile-dock.thumb-ready .dock-thumb { opacity: 1; }
      .mobile-dock.dragging .dock-thumb {
        transition: none;
        box-shadow:
          0 6px 20px rgba(91, 108, 249, 0.28),
          inset 0 1px 0 rgba(255, 255, 255, 0.95);
      }
      html[data-theme="dark"] .mobile-dock.dragging .dock-thumb {
        background: rgba(129, 140, 248, 0.34);
      }
      .dock-btn {
        position: relative;
        z-index: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 3px;
        padding: 7px 4px;
        border: none;
        border-radius: 22px;
        background: transparent;
        backdrop-filter: none;
        color: var(--muted);
        font-size: 11px;
        font-weight: 600;
        transition: color 0.18s ease, transform 0.16s ease;
      }
      .dock-btn svg.ico { width: 20px; height: 20px; transition: transform 0.16s ease; }
      .dock-btn.active,
      .dock-btn.drag-target {
        color: var(--accent);
        font-weight: 700;
      }
      .dock-btn.drag-target svg.ico { transform: scale(1.08); }
      .dock-btn:hover:not(:disabled) { transform: none; }
      .dock-btn:active:not(:disabled) { transform: scale(0.94); }

      .discover-cats, .tag-filter-bar, .ranking-filters {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
        padding-bottom: 2px;
        width: 100%;
      }
      .discover-cats::-webkit-scrollbar,
      .tag-filter-bar::-webkit-scrollbar,
      .ranking-filters::-webkit-scrollbar { display: none; }
      .ranking-toolbar { gap: 8px; }
      .ranking-pill-group { flex-wrap: nowrap; flex-shrink: 0; }
      .ranking-tools { width: 100%; flex-wrap: nowrap; }
      .ranking-search { flex: 1; width: auto; min-width: 0; }
      .discover-tools { width: 100%; margin-left: 0; }
      .discover-search { flex: 1; width: auto; min-width: 120px; }

      .stats-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .stats-grid .stat-card:first-child { grid-column: 1 / -1; flex-direction: row; justify-content: space-between; align-items: center; }
      .form-grid { grid-template-columns: 1fr; }
      .cards-grid { grid-template-columns: 1fr; }
      /* 移动端两列海报展示：发现页与个人片单海报墙保持 2:3 竖排海报双列网格 */
      .cards-grid.poster-wall,
      .discover-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
      .discover-grid .poster-card {
        flex-direction: column;
        align-items: stretch;
        border-radius: 14px;
        min-height: 0;
      }
      .discover-grid .poster-card-cover {
        width: 100%;
        flex: none;
        aspect-ratio: 2 / 3;
      }
      .discover-grid .poster-card-body {
        padding: 9px 10px 10px;
        gap: 5px;
        min-width: 0;
        justify-content: flex-start;
      }
      .discover-grid .poster-card-title {
        font-size: 13.5px;
        line-height: 1.3;
        -webkit-line-clamp: 1;
        display: -webkit-box;
      }
      .discover-grid .poster-card-sub {
        font-size: 11px;
        line-height: 1.38;
        -webkit-line-clamp: 1;
        min-height: 16px;
      }
      .discover-grid .poster-card-btn {
        margin-top: auto;
        width: 100%;
        padding: 6px 8px;
        font-size: 11.5px;
        border-radius: 9px;
      }
      .discover-grid .score-pill,
      .discover-grid .saved-pill,
      .discover-grid .poster-year-pill {
        font-size: 10px;
        padding: 2px 6px;
      }
      .discover-grid .score-pill,
      .discover-grid .saved-pill { top: 6px; }
      .discover-grid .score-pill { left: 6px; }
      .discover-grid .saved-pill { right: 6px; }
      .discover-grid .poster-year-pill { left: 6px; bottom: 6px; }
      .cards-grid.poster-wall .poster-wall-card {
        flex-direction: column;
        align-items: stretch;
        border-radius: 14px;
      }
      .cards-grid.poster-wall .poster-wall-cover {
        width: 100%;
        flex: none;
        aspect-ratio: 2 / 3;
      }
      .cards-grid.poster-wall .poster-wall-info {
        min-width: 0;
        padding: 8px 9px 9px;
      }
      .cards-grid.poster-wall .poster-wall-title { font-size: 13.5px; }
      .cards-grid.poster-wall .poster-wall-meta { font-size: 11px; }
      .cards-grid.poster-wall .poster-status-pill {
        font-size: 10px;
        padding: 2px 6px;
        top: 6px;
        right: 6px;
      }
      .cards-grid.poster-wall .poster-quick-btn {
        font-size: 10.5px;
        padding: 3px 8px;
        right: 6px;
        bottom: 8px;
      }

      /* Bottom-sheet modal presentation */
      .modal-backdrop { align-items: flex-end; padding: 0; }
      .modal, .detail-modal {
        border-radius: 22px 22px 0 0;
        max-height: 92vh;
        animation: sheetUp 0.2s ease-out;
      }
      .modal::before, .detail-modal::before {
        content: "";
        display: block;
        width: 40px;
        height: 4px;
        border-radius: 999px;
        background: var(--border-strong);
        margin: 10px auto 2px;
        position: relative;
        z-index: 4;
      }
      .detail-modal::before {
        position: absolute;
        left: 50%;
        top: 8px;
        transform: translateX(-50%);
        margin: 0;
        background: rgba(255, 255, 255, 0.55);
      }
      .detail-body { padding: 0 18px 22px; margin-top: -54px; }
      .detail-footer { margin: 16px -18px -22px; padding: 11px 18px calc(14px + env(safe-area-inset-bottom, 0px)); }
      .detail-top { flex-direction: column; align-items: center; text-align: center; gap: 14px; }
      .detail-poster { width: 138px; height: 194px; }
      .detail-main { padding-top: 0; width: 100%; }
      .detail-title-row { justify-content: center; }
      .detail-badges { justify-content: center; }
      .detail-main .tags-row { justify-content: center; }
      .quick-rating-bar { justify-content: center; }
      .back-top-btn { right: 14px; bottom: calc(82px + env(safe-area-inset-bottom, 0px)); }
      .toast { bottom: calc(82px + env(safe-area-inset-bottom, 0px)); }
      .mode-switcher { grid-template-columns: 1fr; }
      .invite-create-row { grid-template-columns: 1fr 1fr; }
      .invite-create-row button { grid-column: 1 / -1; }
      .ranking-row {
        flex-wrap: wrap;
        gap: 11px;
        padding: 12px;
      }
      .rank-side {
        width: 100%;
        justify-content: space-between;
        padding-top: 8px;
        border-top: 1px solid var(--border);
      }
      .rank-counts { justify-content: flex-start; }
    }`;

function renderHtml(bootstrap = null) {
  const bootstrapScript = bootstrap ? safeJsonForScript(bootstrap) : "null";
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>影视追番看板</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%235b6cf9'/%3E%3Cstop offset='100%25' stop-color='%237c5cff'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='32' height='32' rx='8' fill='url(%23g)'/%3E%3Crect x='6' y='11' width='20' height='14' rx='3' fill='none' stroke='%23fff' stroke-width='2.2'/%3E%3Cpolyline points='21 6 16 11 11 6' fill='none' stroke='%23fff' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E" />
  <script>(function(){try{var s=localStorage.getItem("anime_theme"),d=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.setAttribute("data-theme",(s==="dark"||s==="light")?s:(d?"dark":"light"));}catch(e){}})();</script>
  <link rel="stylesheet" href="/assets/app.${ASSET_VER}.css" />
</head>
<body>
  <div id="bootView" class="boot-wrap">
    <div class="login-badge boot-badge">
      <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="15" rx="3"/><polyline points="17 2 12 7 7 2"/></svg>
    </div>
    <span>正在加载看板...</span>
  </div>

  <div id="appView" class="container hidden">
    <header class="topbar">
      <div class="brand">
        <div class="brand-logo">
          <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="15" rx="3"/><polyline points="17 2 12 7 7 2"/></svg>
        </div>
        <div class="brand-text">
          <h1>影视追番看板</h1>
          <span id="summaryLine">云端 KV 实时保存</span>
        </div>
      </div>

      <div class="actions">
        <button type="button" id="openAuthBtn" class="primary hidden">登录 / 注册</button>

        <button type="button" id="userChip" class="user-chip hidden" title="账号信息">
          <span id="userChipAvatar" class="user-chip-avatar">A</span>
          <span id="userChipName" class="user-chip-name">admin</span>
          <span id="userChipRole" class="role-badge hidden">管理员</span>
        </button>

        <button id="addBtn" class="primary hidden">
          <svg class="ico" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span id="addBtnLabel">新增番剧</span>
        </button>

        <div id="viewSwitch" class="view-switch" role="group" aria-label="切换视图模式">
          <button type="button" class="view-switch-btn active" data-view="grid" title="详细卡片视图" aria-label="详细卡片视图">
            <svg class="ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/></svg>
          </button>
          <button type="button" class="view-switch-btn" data-view="poster" title="海报墙视图" aria-label="海报墙视图">
            <svg class="ico" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
          </button>
          <button type="button" class="view-switch-btn" data-view="compact" title="紧凑列表视图" aria-label="紧凑列表视图">
            <svg class="ico" viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
          </button>
        </div>

        <button id="themeBtn" class="icon-btn" title="切换深浅色主题" aria-label="切换主题">
          <svg id="themeIcon" class="ico" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </button>

        <div id="moreMenuWrap" class="menu-wrap hidden">
          <button id="moreMenuBtn" class="icon-btn" title="账号、导入导出与管理" aria-label="更多操作">
            <svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="12" r="1.5"/></svg>
          </button>
          <div id="moreMenu" class="dropdown-menu hidden">
            <div id="menuUserHeader" class="dropdown-user-header">
              <span id="menuUserName" class="dropdown-user-name">admin</span>
              <span id="menuUserRole" class="role-badge">管理员</span>
            </div>
            <div class="dropdown-sep"></div>
            <button type="button" id="adminPanelBtn" class="dropdown-item hidden">
              <svg class="ico" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              <span>管理后台（邀请码/用户）</span>
            </button>
            <button type="button" id="changePwBtn" class="dropdown-item hidden">
              <svg class="ico" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              <span>修改登录密码</span>
            </button>
            <button type="button" id="enrichAllBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>
              <span>补全封面与简介</span>
            </button>
            <button type="button" id="annualReviewBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M12 2v20M2 12h20"/></svg>
              <span>年度回顾</span>
            </button>
            <div class="dropdown-sep"></div>
            <button type="button" id="exportMdBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              <span>导出 Markdown</span>
            </button>
            <button type="button" id="exportJsonBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              <span>导出 JSON 备份</span>
            </button>
            <button type="button" id="importJsonBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
              <span>导入 JSON 恢复</span>
            </button>
            <div class="dropdown-sep"></div>
            <button type="button" id="logoutBtn" class="dropdown-item danger">
              <svg class="ico" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
              <span>退出登录</span>
            </button>
          </div>
          <input id="importFileInput" type="file" accept="application/json" class="hidden" />
        </div>
      </div>
    </header>

    <nav class="channel-bar">
      <div id="channelTabs" class="channel-tabs">
        <button type="button" class="channel-tab active" data-channel="anime">动漫追番</button>
        <button type="button" class="channel-tab" data-channel="movie">最新电影</button>
        <button type="button" class="channel-tab" data-channel="tv">最新电视剧</button>
        <button type="button" class="channel-tab" data-channel="ranking">站内排行</button>
      </div>
      <div id="subViewTabs" class="subview-tabs">
        <button type="button" class="subview-tab" data-subview="discover" id="discoverSubTabLabel">最新动漫</button>
        <button type="button" class="subview-tab active" data-subview="mine" id="mineSubTabLabel">我的追番 (0)</button>
      </div>
    </nav>

    <!-- 最新动漫 / 电影 / 电视剧榜单视图 -->
    <div id="discoverView" class="hidden">
      <div class="discover-toolbar">
        <div id="discoverCats" class="discover-cats"></div>
        <div class="discover-tools">
          <span id="discoverSourcePill" class="discover-source-pill hidden"></span>
          <input id="discoverFilterInput" class="discover-search" type="search" placeholder="筛选榜单片名/导演 (/)" />
          <button type="button" id="hideSavedBtn" class="filter-chip">隐藏已在清单</button>
          <button type="button" id="discoverRefreshBtn">
            <svg class="ico" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/></svg>
            <span>刷新最新</span>
          </button>
        </div>
      </div>
      <div id="discoverNotice" class="discover-notice hidden"></div>
      <div id="discoverGrid" class="discover-grid"></div>
      <div id="discoverMoreWrap" class="discover-more hidden">
        <button type="button" id="discoverMoreBtn">加载更多</button>
      </div>
    </div>

    <!-- 站内想看 / 在追排行视图 -->
    <div id="rankingView" class="hidden">
      <div class="ranking-toolbar">
        <div class="ranking-filters">
          <div id="rankStatusTabs" class="ranking-pill-group">
            <button type="button" class="filter-chip active" data-rank-mode="all">热追总榜</button>
            <button type="button" class="filter-chip" data-rank-mode="watching">在追排行</button>
            <button type="button" class="filter-chip" data-rank-mode="want">想看排行</button>
            <button type="button" class="filter-chip" data-rank-mode="rating">高分排行</button>
          </div>
          <div id="rankTypeTabs" class="ranking-pill-group">
            <button type="button" class="filter-chip active" data-rank-type="all">全部</button>
            <button type="button" class="filter-chip" data-rank-type="anime">动漫</button>
            <button type="button" class="filter-chip" data-rank-type="movie">电影</button>
            <button type="button" class="filter-chip" data-rank-type="tv">电视剧</button>
          </div>
        </div>
        <div class="ranking-tools">
          <input id="rankingFilterInput" class="ranking-search" type="search" placeholder="筛选片名、用户或短评 (/)" />
          <button type="button" id="rankingRefreshBtn">
            <svg class="ico" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/></svg>
            <span>刷新排行</span>
          </button>
        </div>
      </div>
      <div id="rankingList" class="ranking-list"></div>
    </div>

    <!-- 我的追番 / 影单 / 追剧清单视图 -->
    <div id="libraryView">
      <div id="guestLibraryCta" class="guest-cta-card hidden">
        <div class="login-badge">
          <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="15" rx="3"/><polyline points="17 2 12 7 7 2"/></svg>
        </div>
        <h2>登录即可管理你的专属清单</h2>
        <p>保存追番进度、个人评分与短评，跨设备云端实时同步，每个账号数据完全独立。</p>
        <div class="guest-cta-actions">
          <button type="button" id="guestLoginBtn" class="primary">登录账号</button>
          <button type="button" id="guestRegisterBtn">注册账号</button>
        </div>
      </div>

      <div id="libraryInner">
        <section id="statsGrid" class="stats-grid"></section>

        <section class="toolbar">
          <div class="search-box">
            <svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input id="searchInput" class="search-input" type="search" placeholder="搜索片名、标签或短评（按 / 聚焦）" />
          </div>
          <select id="sortSelect" class="sort-select">
            <option value="updated">按最近更新</option>
            <option value="rating">按评分高→低</option>
            <option value="progress">按观看进度</option>
            <option value="title">按名称排序</option>
          </select>
          <button type="button" id="randomPickBtn" class="random-pick-btn" title="从想看列表中随机抽一部">
            <svg class="ico" viewBox="0 0 24 24"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>
            <span>今天看哪部</span>
          </button>
        </section>

        <section id="tagFilterBar" class="tag-filter-bar"></section>

        <main id="cardsGrid" class="cards-grid"></main>
      </div>
    </div>
  </div>

  <!-- 手机端底部悬浮导航栏 -->
  <nav id="mobileDock" class="mobile-dock hidden" aria-label="底部频道导航">
    <span id="mobileDockThumb" class="dock-thumb" aria-hidden="true"></span>
    <button type="button" class="dock-btn active" data-channel="anime">
      <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="15" rx="3"/><polyline points="17 2 12 7 7 2"/></svg>
      <span>动漫</span>
    </button>
    <button type="button" class="dock-btn" data-channel="movie">
      <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="18" rx="2"/><line x1="7" y1="3" x2="7" y2="21"/><line x1="17" y1="3" x2="17" y2="21"/><line x1="2" y1="9" x2="7" y2="9"/><line x1="2" y1="15" x2="7" y2="15"/><line x1="17" y1="9" x2="22" y2="9"/><line x1="17" y1="15" x2="22" y2="15"/></svg>
      <span>电影</span>
    </button>
    <button type="button" class="dock-btn" data-channel="tv">
      <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="18" x2="12" y2="21"/></svg>
      <span>剧集</span>
    </button>
    <button type="button" class="dock-btn" data-channel="ranking">
      <svg class="ico" viewBox="0 0 24 24"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>
      <span>排行</span>
    </button>
  </nav>

  <!-- 统一详情弹窗（支持个人清单卡片 & 发现榜单卡片） -->
  <div id="detailBackdrop" class="modal-backdrop hidden">
    <div id="detailModal" class="detail-modal">
      <div id="detailBanner" class="detail-banner">
        <img id="detailBannerImg" class="detail-banner-img hidden" alt="" referrerpolicy="no-referrer" />
        <div class="detail-banner-mask"></div>
        <button type="button" id="detailCloseTop" class="detail-close-btn" aria-label="关闭详情">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="detail-body">
        <div class="detail-top">
          <div id="detailPoster" class="detail-poster"></div>
          <div class="detail-main">
            <div class="detail-title-row">
              <h2 id="detailTitle" class="detail-title"></h2>
              <button type="button" id="detailCopyTitleBtn" class="ghost-btn detail-copy-btn" title="复制片名" aria-label="复制片名">
                <svg class="ico" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              </button>
            </div>
            <p id="detailOrig" class="detail-orig"></p>
            <p id="detailCredits" class="detail-credits hidden"></p>
            <div id="detailBadges" class="detail-badges"></div>
            <div id="detailQuickRating" class="quick-rating-bar hidden"></div>
            <div id="detailProgress" class="detail-progress"></div>
            <div id="detailTags" class="tags-row"></div>
          </div>
        </div>

        <!-- 内嵌播放区：选集 / 线路 / 续播记录 -->
        <div id="detailPlayer" class="dplayer hidden">
          <div id="dplayerStage" class="dplayer-stage">
            <video id="dplayerVideo" controls playsinline preload="metadata" crossorigin="anonymous"></video>
            <div id="dplayerOverlay" class="dplayer-overlay">
              <div class="dplayer-spinner"></div>
              <span id="dplayerOverlayText">正在搜索播放资源…</span>
            </div>
            <div id="dplayerFsHead" class="dplayer-fs-head">
              <span id="dplayerFsTitle" class="dplayer-fs-title"></span>
              <span id="dplayerFsSub" class="dplayer-fs-sub"></span>
            </div>
            <button type="button" id="dplayerFsBtn" class="dplayer-fs-btn" aria-label="全屏播放">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/>
                <path d="M8 21H5a2 2 0 0 1-2-2v-3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>
              </svg>
            </button>
          </div>

          <div class="dplayer-panel">
            <div id="dplayerResume" class="dplayer-resume hidden">
              <svg class="dplayer-resume-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>
              </svg>
              <span class="dplayer-resume-text">
                上次看到 <b id="dplayerResumeLabel">第 1 集</b>
                <span id="dplayerResumeTime" class="dplayer-resume-time"></span>
              </span>
              <div class="dplayer-resume-actions">
                <button type="button" id="dplayerResumeBtn" class="primary">继续播放</button>
                <button type="button" id="dplayerRestartBtn" class="ghost-btn">从头开始</button>
              </div>
            </div>
            <div class="dplayer-row">
              <span class="dplayer-label">线路</span>
              <div id="dplayerSources" class="dplayer-sources"></div>
            </div>

            <div class="dplayer-row">
              <span class="dplayer-label">
                选集
                <em id="dplayerEpCount" class="dplayer-label-sub"></em>
              </span>
              <div id="dplayerEps" class="dplayer-eps"></div>
            </div>

            <div id="dplayerTip" class="dplayer-tip"></div>
          </div>
        </div>

        <div class="detail-section">
          <div class="detail-section-head">
            <h3>剧情简介</h3>
            <button type="button" id="detailEnrichBtn" class="ghost-btn">
              <svg class="ico" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
              <span>重新拉取简介/封面</span>
            </button>
          </div>
          <p id="detailSummary" class="detail-summary"></p>
        </div>

        <div id="detailNoteSection" class="detail-section">
          <div class="detail-section-head">
            <h3>我的短评 / 备注</h3>
            <button type="button" id="detailNoteEditBtn" class="ghost-btn">
              <svg class="ico" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              <span>编辑短评</span>
            </button>
          </div>
          <div id="detailNote" class="detail-note-box" title="点击编辑短评"></div>
          <div id="detailNoteEditor" class="detail-note-editor hidden">
            <textarea id="detailNoteInput" rows="3" placeholder="记录观感、推荐理由或进度备注..."></textarea>
            <div class="detail-note-actions">
              <span class="detail-note-hint">Ctrl+Enter 保存 · Esc 取消</span>
              <div style="display:flex;gap:8px;">
                <button type="button" id="detailNoteCancelBtn" class="ghost-btn">取消</button>
                <button type="button" id="detailNoteSaveBtn" class="primary">保存短评</button>
              </div>
            </div>
          </div>
        </div>

        <div id="detailHistorySection" class="detail-section hidden">
          <div class="detail-section-head">
            <h3>观看历程</h3>
            <div style="display:flex;gap:6px;">
              <button type="button" id="detailRewatchBtn" class="ghost-btn" style="font-size:12px;padding:4px 10px;">开始重看</button>
              <button type="button" id="detailMemoryBtn" class="ghost-btn" style="font-size:12px;padding:4px 10px;">补录往事</button>
            </div>
          </div>
          <div id="detailHistoryTimeline" class="history-timeline"></div>
        </div>

        <div id="detailSeriesSection" class="detail-section series-section hidden">
          <div class="detail-section-head">
            <h3>系列关系</h3>
          </div>
          <div id="detailSeriesBody"></div>
        </div>

        <div class="detail-footer">
          <a id="detailExtLink" class="ext-link hidden" target="_blank" rel="noopener noreferrer">查看外部条目 ↗</a>
          <div id="detailResumeHint" class="detail-resume-hint hidden">
            <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>
            </svg>
            <span id="detailResumeText"></span>
          </div>
          <div style="display:flex;gap:8px;margin-left:auto;flex-wrap:wrap;">
            <button type="button" id="detailPlayNowBtn" class="primary hidden">
              <svg class="ico" viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20" fill="currentColor" stroke="none"/></svg>
              <span>立即播放</span>
            </button>
            <button type="button" id="detailCollectWantBtn" class="primary hidden">+ 加入我的想看</button>
            <button type="button" id="detailCollectWatchBtn" class="hidden">+ 加入正在追</button>
            <button type="button" id="detailGoSavedBtn" class="hidden">✓ 已在我的清单 · 去查看</button>
            <button type="button" id="detailEditBtn">编辑条目</button>
            <button type="button" id="detailCloseBtn">关闭</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 新增 / 编辑弹窗 -->
  <div id="modalBackdrop" class="modal-backdrop hidden">
    <div class="modal">
      <div class="modal-header">
        <h2 id="modalTitle">新增条目</h2>
        <button type="button" id="closeModalX" class="ghost-btn" aria-label="关闭">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <form id="animeForm">
        <input id="itemId" type="hidden" />
        <input id="fBgmId" type="hidden" />
        <input id="fBgmScore" type="hidden" />
        <input id="fBgmRank" type="hidden" />
        <input id="fDoubanId" type="hidden" />
        <input id="fDoubanScore" type="hidden" />
        <input id="fTmdbId" type="hidden" />
        <input id="fTmdbType" type="hidden" />
        <input id="fTmdbScore" type="hidden" />
        <div class="form-grid">
          <div class="form-field full">
            <label for="fTitle">名称 *</label>
            <div class="title-search-row">
              <input id="fTitle" type="text" required placeholder="输入番名或影视片名" />
              <select id="metaSearchSource" title="搜索元数据来源" style="width:auto;flex:0 0 auto;">
                <option value="auto">自动</option>
                <option value="tmdb">TMDB</option>
                <option value="bgm">Bangumi</option>
              </select>
              <button type="button" id="bgmSearchBtn">搜索填充</button>
            </div>
            <div id="bgmResults" class="bgm-results hidden"></div>
          </div>
          <div class="form-field">
            <label for="fMediaType">分类频道</label>
            <select id="fMediaType">
              <option value="anime">动漫</option>
              <option value="movie">电影</option>
              <option value="tv">电视剧</option>
            </select>
          </div>
          <div class="form-field">
            <label for="fStatus">状态</label>
            <select id="fStatus">
              <option value="想看">想看</option>
              <option value="在追">在追</option>
              <option value="已看完">已看完</option>
              <option value="搁置">搁置</option>
            </select>
          </div>
          <div class="form-field">
            <label for="fWatched">已看集数</label>
            <input id="fWatched" type="number" min="0" max="9999" value="0" />
          </div>
          <div class="form-field">
            <label for="fTotal">总集数（电影填 1，待定填 0）</label>
            <input id="fTotal" type="number" min="0" max="9999" value="12" />
          </div>
          <div class="form-field">
            <label for="fRating">我的评分（1-10，可留空）</label>
            <input id="fRating" type="number" min="1" max="10" step="0.5" placeholder="例如：9" />
          </div>
          <div class="form-field">
            <label for="fAirDate">首播 / 上映日期</label>
            <input id="fAirDate" type="text" placeholder="2026-11-20" />
          </div>
          <div class="form-field full">
            <label for="fTags">风格标签（逗号分隔）</label>
            <input id="fTags" type="text" placeholder="校园日常, 恋爱喜剧" />
          </div>
          <div class="form-field">
            <label for="fStudio">动画制作 / 出品方</label>
            <input id="fStudio" type="text" placeholder="A-1 Pictures" />
          </div>
          <div class="form-field">
            <label for="fOrigTitle">原名</label>
            <input id="fOrigTitle" type="text" placeholder="日文 / 英文原名" />
          </div>
          <div class="form-field">
            <label for="fDirectors">导演（可选）</label>
            <input id="fDirectors" type="text" placeholder="导演姓名" />
          </div>
          <div class="form-field">
            <label for="fActors">主演（可选）</label>
            <input id="fActors" type="text" placeholder="主演1 / 主演2" />
          </div>
          <div class="form-field full">
            <label for="fCover">封面图 URL（可选）</label>
            <input id="fCover" type="url" placeholder="https://..." />
          </div>
          <div class="form-field full">
            <label for="fSummary">剧情简介（可选）</label>
            <textarea id="fSummary" rows="3" placeholder="剧情介绍..."></textarea>
          </div>
          <div class="form-field full">
            <label for="fNote">我的短评 / 备注</label>
            <textarea id="fNote" rows="2" placeholder="记录观感、推荐理由或观看进度备注..."></textarea>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" id="cancelModalBtn">取消</button>
          <button type="submit" id="saveModalBtn" class="primary">保存</button>
        </div>
      </form>
    </div>
  </div>

  <!-- 登录 / 注册弹窗 -->
  <div id="authBackdrop" class="modal-backdrop hidden">
    <div id="authModal" class="modal auth-modal">
      <div class="modal-header">
        <h2>账号登录与注册</h2>
        <button type="button" id="closeAuthX" class="ghost-btn" aria-label="关闭">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="auth-tabs" role="tablist">
        <button type="button" id="tabLoginBtn" class="auth-tab active" data-auth-tab="login">登录</button>
        <button type="button" id="tabRegisterBtn" class="auth-tab" data-auth-tab="register">注册账号</button>
      </div>

      <form id="loginForm" class="login-form">
        <div>
          <label class="field-label" for="loginUsername">用户名</label>
          <input id="loginUsername" type="text" placeholder="用户名（管理员填 admin）" autocomplete="username" />
        </div>
        <div>
          <label class="field-label" for="loginPassword">密码</label>
          <div class="pw-field">
            <input id="loginPassword" type="password" placeholder="请输入密码" autocomplete="current-password" required />
            <button type="button" id="pwToggleBtn" class="pw-toggle" title="显示/隐藏密码" aria-label="显示或隐藏密码">
              <svg class="ico" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
          </div>
        </div>
        <button type="submit" id="loginSubmitBtn" class="primary">登录进入</button>
        <div id="loginError" class="error-msg"></div>
      </form>

      <form id="registerForm" class="login-form hidden">
        <div id="regModeBanner" class="auth-hint"></div>
        <div id="regInviteWrap">
          <label class="field-label" for="regInviteCode">邀请码 *</label>
          <input id="regInviteCode" type="text" placeholder="请输入管理员提供的邀请码（如 TV-XXXX-XXXX）" autocomplete="off" />
        </div>
        <div>
          <label class="field-label" for="regUsername">用户名 *</label>
          <input id="regUsername" type="text" placeholder="2-24 位中英文、数字、_ 或 -" autocomplete="username" required />
        </div>
        <div>
          <label class="field-label" for="regPassword">密码 *</label>
          <input id="regPassword" type="password" placeholder="至少 6 位密码" autocomplete="new-password" required />
        </div>
        <div>
          <label class="field-label" for="regPasswordConfirm">确认密码 *</label>
          <input id="regPasswordConfirm" type="password" placeholder="再次输入密码" autocomplete="new-password" required />
        </div>
        <button type="submit" id="regSubmitBtn" class="primary">注册并进入</button>
        <div id="regError" class="error-msg"></div>
      </form>
    </div>
  </div>

  <!-- 管理员后台弹窗 -->
  <div id="adminBackdrop" class="modal-backdrop hidden">
    <div id="adminModal" class="modal admin-modal">
      <div class="modal-header">
        <h2>管理后台 · 邀请码与用户</h2>
        <button type="button" id="closeAdminX" class="ghost-btn" aria-label="关闭">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>

      <div class="admin-section">
        <div class="admin-section-title">
          <span>注册权限模式</span>
          <span class="admin-section-sub">实时生效</span>
        </div>
        <div id="regModeSwitcher" class="mode-switcher">
          <button type="button" class="mode-pill" data-mode="invite">
            <span>仅邀请码注册</span>
            <small>需输入有效邀请码</small>
          </button>
          <button type="button" class="mode-pill" data-mode="open">
            <span>开放自由注册</span>
            <small>访客可直接注册</small>
          </button>
          <button type="button" class="mode-pill" data-mode="closed">
            <span>关闭注册</span>
            <small>暂停新账号加入</small>
          </button>
        </div>
      </div>

      <div class="admin-section">
        <div class="admin-section-title">
          <span>元数据与 TMDB 接口</span>
          <span id="adminTmdbStatus" class="admin-section-sub">未配置</span>
        </div>
        <div id="tmdbModeSwitcher" class="mode-switcher">
          <button type="button" class="mode-pill" data-tmdb-mode="tmdb">
            <span>TMDB 优先</span>
            <small>三频道全走 TMDB</small>
          </button>
          <button type="button" class="mode-pill" data-tmdb-mode="hybrid">
            <span>混合模式</span>
            <small>影视用 TMDB / 动漫用 BGM</small>
          </button>
          <button type="button" class="mode-pill" data-tmdb-mode="bgm">
            <span>仅 Bangumi</span>
            <small>停用 TMDB 榜单与搜索</small>
          </button>
        </div>
        <form id="adminTmdbForm" class="tmdb-config-row">
          <input id="adminTmdbKeyInput" type="password" placeholder="粘贴 TMDB v3 API Key 或 v4 Read Access Token（留空保持不变）" autocomplete="off" />
          <button type="button" id="testTmdbBtn">测试连通</button>
          <button type="submit" id="saveTmdbBtn" class="primary">保存密钥</button>
          <button type="button" id="clearTmdbBtn" class="danger hidden">清除密钥</button>
        </form>
        <div class="tmdb-config-hint">自动识别 v3 API Key 与 v4 Bearer Token；若已在 Cloudflare 配置 Secret <code>TMDB_API_KEY</code>，则优先使用环境变量。</div>
      </div>

      <div class="admin-section">
        <div class="admin-section-title">
          <span>邀请码管理</span>
          <span id="adminInviteCount" class="admin-section-sub">0 个</span>
        </div>
        <form id="createInviteForm" class="invite-create-row">
          <input id="inviteNoteInput" type="text" placeholder="备注（如：给朋友）" maxlength="60" />
          <select id="inviteMaxUsesSelect" title="可用次数">
            <option value="1">1 次</option>
            <option value="5">5 次</option>
            <option value="10">10 次</option>
            <option value="0">不限次</option>
          </select>
          <input id="inviteCustomCodeInput" type="text" placeholder="自定义码（留空自动生成）" maxlength="32" />
          <button type="submit" id="createInviteBtn" class="primary">生成邀请码</button>
        </form>
        <div id="adminInviteList" class="admin-list"></div>
      </div>

      <div class="admin-section">
        <div class="admin-section-title">
          <span>已注册用户</span>
          <span id="adminUserCount" class="admin-section-sub">0 人</span>
        </div>
        <div id="adminUserList" class="admin-list"></div>
      </div>
    </div>
  </div>

  <!-- 普通用户修改密码弹窗 -->
  <div id="changePwBackdrop" class="modal-backdrop hidden">
    <div class="modal auth-modal">
      <div class="modal-header">
        <h2>修改登录密码</h2>
        <button type="button" id="closeChangePwX" class="ghost-btn" aria-label="关闭">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <form id="changePwForm" class="login-form">
        <div>
          <label class="field-label" for="curPwInput">当前密码</label>
          <input id="curPwInput" type="password" autocomplete="current-password" required />
        </div>
        <div>
          <label class="field-label" for="newPwInput">新密码（至少 6 位）</label>
          <input id="newPwInput" type="password" autocomplete="new-password" required />
        </div>
        <div>
          <label class="field-label" for="newPwConfirmInput">确认新密码</label>
          <input id="newPwConfirmInput" type="password" autocomplete="new-password" required />
        </div>
        <div class="modal-actions">
          <button type="button" id="cancelChangePwBtn">取消</button>
          <button type="submit" id="saveChangePwBtn" class="primary">保存新密码</button>
        </div>
        <div id="changePwError" class="error-msg"></div>
      </form>
    </div>
  </div>

  <!-- 年度回顾弹窗 -->
  <div id="annualReviewBackdrop" class="modal-backdrop hidden">
    <div class="modal annual-review-modal">
      <div class="modal-header">
        <h2>年度回顾</h2>
        <div style="display:flex;gap:8px;align-items:center;">
          <select id="annualReviewYear" class="review-year-picker"></select>
          <button type="button" id="closeAnnualReviewX" class="ghost-btn" aria-label="关闭">
            <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>
      <div id="annualReviewBody" class="review-page"></div>
    </div>
  </div>

  <button type="button" id="backToTopBtn" class="back-top-btn" title="回到顶部" aria-label="回到顶部">
    <svg class="ico" viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/></svg>
  </button>

  <div id="toast" class="toast hidden"></div>

  <script>window.__BOOTSTRAP__ = ${bootstrapScript};</script>
  <script defer src="/assets/app.${ASSET_VER}.js"></script>
</body>
</html>`;
}

const APP_JS = `
    const STATUS_ORDER = ["全部", "在追", "想看", "已看完", "搁置"];
    const VALID_VIEW_MODES = ["grid", "poster", "compact"];
    const CARD_PALETTES = [
      "linear-gradient(135deg, #6366f1 0%, #38bdf8 100%)",
      "linear-gradient(135deg, #ec4899 0%, #fb923c 100%)",
      "linear-gradient(135deg, #10b981 0%, #2dd4bf 100%)",
      "linear-gradient(135deg, #f59e0b 0%, #fb7185 100%)",
      "linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%)",
      "linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%)"
    ];
    const CHANNEL_CATS = {
      anime: [
        { key: "anime_season", label: "当季新番" },
        { key: "anime_hot", label: "年度热门" },
        { key: "anime_rank", label: "高分口碑" },
        { key: "anime_comedy", label: "喜剧推荐" },
        { key: "anime_movie", label: "剧场版" }
      ],
      movie: [
        { key: "movie_latest", label: "最新热映" },
        { key: "movie_recent", label: "近期热门" },
        { key: "movie_score", label: "高分佳作" },
        { key: "movie_us", label: "欧美大片" },
        { key: "movie_jp", label: "日本电影" }
      ],
      tv: [
        { key: "tv_hot", label: "综合热播" },
        { key: "tv_us", label: "欧美剧" },
        { key: "tv_domestic", label: "国产剧" },
        { key: "tv_jp", label: "日剧" },
        { key: "tv_kr", label: "韩剧" }
      ]
    };

    let allItems = [];
    let currentUser = null;
    let registrationMode = "invite";
    let adminOverviewData = null;
    let activeAuthTab = "login";
    let activeChannel = "anime";
    let activeSubView = "discover";
    let activeDiscoverCol = { anime: "anime_season", movie: "movie_latest", tv: "tv_hot" };
    let discoverState = {
      anime: { items: [], total: 0, start: 0, loading: false, error: "", col: "", source: "", sourceNote: "", reqSeq: 0, abortCtrl: null },
      movie: { items: [], total: 0, start: 0, loading: false, error: "", col: "", source: "", sourceNote: "", reqSeq: 0, abortCtrl: null },
      tv: { items: [], total: 0, start: 0, loading: false, error: "", col: "", source: "", sourceNote: "", reqSeq: 0, abortCtrl: null }
    };
    let rankingState = { items: [], activeUserCount: 0, totalTitles: 0, loading: false, loaded: false, error: "" };
    const discoverCache = new Map();
    const detailCache = new Map();
    let rankingDirtyBypass = false;
    let detailReqSeq = 0;
    let detailSeriesSeq = 0;
    let activeRankMode = "all";
    let activeRankType = "all";
    let activeStatus = "全部";
    let activeTag = "";
    let hideSavedInDiscover = false;
    const savedView = localStorage.getItem("anime_view");
    let viewMode = VALID_VIEW_MODES.includes(savedView) ? savedView : "grid";
    let activeDetailMode = null; // "saved" | "discover"
    let activeDetailId = null;
    let activeDiscoverDetail = null;
    let isEditingDetailNote = false;
    const pendingItemIds = new Set();
    let lastDeletedItem = null;

    const bootView = document.getElementById("bootView");
    const appView = document.getElementById("appView");
    const openAuthBtn = document.getElementById("openAuthBtn");
    const userChip = document.getElementById("userChip");
    const addBtn = document.getElementById("addBtn");
    const moreMenuWrap = document.getElementById("moreMenuWrap");
    const authBackdrop = document.getElementById("authBackdrop");
    const adminBackdrop = document.getElementById("adminBackdrop");
    const changePwBackdrop = document.getElementById("changePwBackdrop");
    const loginForm = document.getElementById("loginForm");
    const loginUsername = document.getElementById("loginUsername");
    const loginPassword = document.getElementById("loginPassword");
    const loginError = document.getElementById("loginError");
    const registerForm = document.getElementById("registerForm");
    const regModeBanner = document.getElementById("regModeBanner");
    const regInviteWrap = document.getElementById("regInviteWrap");
    const regInviteCode = document.getElementById("regInviteCode");
    const regUsername = document.getElementById("regUsername");
    const regPassword = document.getElementById("regPassword");
    const regPasswordConfirm = document.getElementById("regPasswordConfirm");
    const regError = document.getElementById("regError");
    const changePwForm = document.getElementById("changePwForm");
    const changePwError = document.getElementById("changePwError");
    const summaryLine = document.getElementById("summaryLine");
    const addBtnLabel = document.getElementById("addBtnLabel");
    const viewSwitch = document.getElementById("viewSwitch");
    const subViewTabs = document.getElementById("subViewTabs");
    const mineSubTabLabel = document.getElementById("mineSubTabLabel");
    const discoverView = document.getElementById("discoverView");
    const rankingView = document.getElementById("rankingView");
    const rankingFilterInput = document.getElementById("rankingFilterInput");
    const rankingList = document.getElementById("rankingList");
    const rankingRefreshBtn = document.getElementById("rankingRefreshBtn");
    const libraryView = document.getElementById("libraryView");
    const discoverCats = document.getElementById("discoverCats");
    const discoverFilterInput = document.getElementById("discoverFilterInput");
    const hideSavedBtn = document.getElementById("hideSavedBtn");
    const discoverNotice = document.getElementById("discoverNotice");
    const discoverGrid = document.getElementById("discoverGrid");
    const discoverMoreWrap = document.getElementById("discoverMoreWrap");
    const discoverMoreBtn = document.getElementById("discoverMoreBtn");
    const statsGrid = document.getElementById("statsGrid");
    const tagFilterBar = document.getElementById("tagFilterBar");
    const cardsGrid = document.getElementById("cardsGrid");
    const searchInput = document.getElementById("searchInput");
    const sortSelect = document.getElementById("sortSelect");
    const randomPickBtn = document.getElementById("randomPickBtn");
    const detailBackdrop = document.getElementById("detailBackdrop");
    const modalBackdrop = document.getElementById("modalBackdrop");
    const annualReviewBackdrop = document.getElementById("annualReviewBackdrop");
    const animeForm = document.getElementById("animeForm");
    const bgmResultsEl = document.getElementById("bgmResults");
    const moreMenu = document.getElementById("moreMenu");
    const toastEl = document.getElementById("toast");
    const backToTopBtn = document.getElementById("backToTopBtn");

    function pickGradient(title) {
      let hash = 0;
      for (let i = 0; i < title.length; i++) {
        hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
      }
      return CARD_PALETTES[hash % CARD_PALETTES.length];
    }

    function escapeHtml(str) {
      return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function debounce(fn, wait = 120) {
      let timer = null;
      return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), wait);
      };
    }

    function buildEmptyState(iconPaths, text, actions = []) {
      const box = document.createElement("div");
      box.className = "empty-state";
      const icWrap = document.createElement("div");
      icWrap.className = "empty-state-icon";
      icWrap.appendChild(createSvgIcon(iconPaths));
      const p = document.createElement("p");
      p.className = "empty-state-text";
      p.textContent = text;
      box.append(icWrap, p);
      if (actions.length > 0) {
        const actRow = document.createElement("div");
        actRow.className = "empty-state-actions";
        for (const a of actions) {
          const btn = document.createElement("button");
          btn.type = "button";
          if (a.primary) btn.className = "primary";
          btn.textContent = a.label;
          btn.addEventListener("click", a.onClick);
          actRow.appendChild(btn);
        }
        box.appendChild(actRow);
      }
      return box;
    }

    function createSvgIcon(paths) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "ico");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.innerHTML = paths;
      return svg;
    }

    function isSafeHttpUrl(u) {
      return typeof u === "string" && /^https?:\\/\\/\\S+$/i.test(u);
    }

    function toDisplayCover(u) {
      if (!isSafeHttpUrl(u)) return "";
      if (/^https?:\\/\\/(img\\d+\\.doubanio\\.com|lain\\.bgm\\.tv|image\\.tmdb\\.org)\\//i.test(u)) {
        return "/api/img?u=" + encodeURIComponent(u);
      }
      return u;
    }

    function attachSmoothImg(img, src, alt, eager = false, onErr = null) {
      img.classList.add("img-fade");
      img.decoding = "async";
      img.loading = eager ? "eager" : "lazy";
      if (eager) img.fetchPriority = "high";
      img.referrerPolicy = "no-referrer";
      img.alt = alt || "";
      img.addEventListener("load", () => img.classList.add("loaded"));
      if (typeof onErr === "function") {
        img.addEventListener("error", onErr);
      }
      img.src = src;
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add("loaded");
      }
    }

    function getItemMediaType(item) {
      return item.mediaType === "movie" || item.mediaType === "tv" ? item.mediaType : "anime";
    }

    function isMovieSingleItem(item) {
      return getItemMediaType(item) === "movie" && Number(item.total || 0) <= 1;
    }

    function isItemDone(item) {
      const total = Number(item.total || 0);
      const watched = Number(item.watched || 0);
      return item.status === "已看完" || (total > 0 && watched >= total);
    }

    function findSavedMatch(bgmId, title, mediaType, tmdbId = null) {
      return allItems.find((x) => {
        if (bgmId && x.bgmId && Number(x.bgmId) === Number(bgmId)) return true;
        if (tmdbId && x.tmdbId && Number(x.tmdbId) === Number(tmdbId)) return true;
        return getItemMediaType(x) === mediaType && x.title === title;
      }) || null;
    }

    function buildSavedLookup() {
      const byBgmId = new Map();
      const byTmdbId = new Map();
      const byTitleKey = new Map();
      for (const x of allItems) {
        if (x.bgmId) {
          const k = Number(x.bgmId);
          if (!byBgmId.has(k)) byBgmId.set(k, x);
        }
        if (x.tmdbId) {
          const k = Number(x.tmdbId);
          if (!byTmdbId.has(k)) byTmdbId.set(k, x);
        }
        const tk = getItemMediaType(x) + "\\0" + (x.title || "");
        if (!byTitleKey.has(tk)) byTitleKey.set(tk, x);
      }
      return {
        match(bgmId, title, mediaType, tmdbId = null) {
          if (bgmId) {
            const hit = byBgmId.get(Number(bgmId));
            if (hit) return hit;
          }
          if (tmdbId) {
            const hit = byTmdbId.get(Number(tmdbId));
            if (hit) return hit;
          }
          return byTitleKey.get((mediaType || "anime") + "\\0" + (title || "")) || null;
        },
      };
    }

    function syncBodyScrollLock() {
      const anyOpen =
        !detailBackdrop.classList.contains("hidden") ||
        !modalBackdrop.classList.contains("hidden") ||
        !authBackdrop.classList.contains("hidden") ||
        !adminBackdrop.classList.contains("hidden") ||
        !changePwBackdrop.classList.contains("hidden") ||
        (annualReviewBackdrop && !annualReviewBackdrop.classList.contains("hidden"));
      document.body.classList.toggle("modal-open", anyOpen);
    }

    function updateThemeIcon() {
      const dark = document.documentElement.getAttribute("data-theme") === "dark";
      const icon = document.getElementById("themeIcon");
      icon.innerHTML = dark
        ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
        : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
    }

    function updateViewButtons() {
      viewSwitch.querySelectorAll(".view-switch-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.view === viewMode);
      });
      cardsGrid.classList.toggle("compact", viewMode === "compact");
      cardsGrid.classList.toggle("poster-wall", viewMode === "poster");
    }

    function initTheme() {
      const stored = localStorage.getItem("anime_theme");
      const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      const saved = stored === "dark" || stored === "light" ? stored : (prefersDark ? "dark" : "light");
      document.documentElement.setAttribute("data-theme", saved);
      updateThemeIcon();
      updateViewButtons();
    }

    function toggleTheme() {
      const cur = document.documentElement.getAttribute("data-theme") || "light";
      const next = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("anime_theme", next);
      updateThemeIcon();
    }

    let toastTimer = null;
    function showToast(msg, actionLabel = "", onAction = null, duration = 2600) {
      toastEl.innerHTML = "";
      const txt = document.createElement("span");
      txt.className = "toast-text";
      txt.textContent = msg;
      toastEl.appendChild(txt);
      if (actionLabel && typeof onAction === "function") {
        const actBtn = document.createElement("button");
        actBtn.type = "button";
        actBtn.className = "toast-undo-btn";
        actBtn.textContent = actionLabel;
        actBtn.addEventListener("click", () => {
          clearTimeout(toastTimer);
          toastEl.classList.add("hidden");
          onAction();
        });
        toastEl.appendChild(actBtn);
      }
      toastEl.classList.remove("hidden");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.add("hidden"), duration);
    }

    async function api(path, options = {}) {
      const res = await fetch(path, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          ...(options.headers || {}),
        },
      });
      if (
        res.status === 401 &&
        path !== "/api/login" &&
        path !== "/api/register" &&
        path !== "/api/account/password"
      ) {
        currentUser = null;
        allItems = [];
        syncAuthUI();
        render();
        openAuthModal("login");
        throw new Error("未登录或会话已过期");
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "请求失败 (" + res.status + ")");
      }
      return data;
    }

    function syncAuthUI() {
      const loggedIn = Boolean(currentUser);
      const isAdmin = loggedIn && currentUser.role === "admin";
      openAuthBtn.classList.toggle("hidden", loggedIn);
      userChip.classList.toggle("hidden", !loggedIn);
      addBtn.classList.toggle("hidden", !loggedIn);
      moreMenuWrap.classList.toggle("hidden", !loggedIn);
      document.getElementById("discoverRefreshBtn").classList.toggle("hidden", !loggedIn);
      hideSavedBtn.classList.toggle("hidden", !loggedIn);
      document.getElementById("adminPanelBtn").classList.toggle("hidden", !isAdmin);
      document.getElementById("changePwBtn").classList.toggle("hidden", !loggedIn || isAdmin);

      if (loggedIn) {
        const uname = currentUser.username || "user";
        document.getElementById("userChipAvatar").textContent = uname.slice(0, 1).toUpperCase();
        document.getElementById("userChipName").textContent = uname;
        document.getElementById("userChipRole").classList.toggle("hidden", !isAdmin);
        document.getElementById("menuUserName").textContent = uname;
        const mRole = document.getElementById("menuUserRole");
        mRole.textContent = isAdmin ? "管理员" : "普通用户";
      }

      const submitBtn = document.getElementById("regSubmitBtn");
      regModeBanner.classList.remove("warn");
      if (registrationMode === "closed") {
        regModeBanner.textContent = "管理员当前已关闭新用户注册，已有账号请直接登录。";
        regModeBanner.classList.add("warn");
        regInviteWrap.classList.add("hidden");
        regInviteCode.required = false;
        submitBtn.disabled = true;
      } else if (registrationMode === "invite") {
        regModeBanner.textContent = "当前开启邀请制注册，请向管理员获取邀请码后注册。";
        regInviteWrap.classList.remove("hidden");
        regInviteCode.required = true;
        submitBtn.disabled = false;
      } else {
        regModeBanner.textContent = "当前开放自由注册，创建账号后即可保存你的个人清单。";
        regInviteWrap.classList.add("hidden");
        regInviteCode.required = false;
        submitBtn.disabled = false;
      }
    }

    function switchAuthTab(tab) {
      activeAuthTab = tab === "register" ? "register" : "login";
      const isReg = activeAuthTab === "register";
      document.getElementById("tabLoginBtn").classList.toggle("active", !isReg);
      document.getElementById("tabRegisterBtn").classList.toggle("active", isReg);
      loginForm.classList.toggle("hidden", isReg);
      registerForm.classList.toggle("hidden", !isReg);
      loginError.textContent = "";
      regError.textContent = "";
    }

    function openAuthModal(tab = "login", prefillInvite = "") {
      syncAuthUI();
      switchAuthTab(tab);
      if (prefillInvite) {
        regInviteCode.value = String(prefillInvite).trim().toUpperCase();
      }
      authBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      if (activeAuthTab === "register") {
        if (registrationMode === "invite" && !regInviteCode.value) regInviteCode.focus();
        else regUsername.focus();
      } else {
        loginUsername.focus();
      }
    }

    function closeAuthModal() {
      authBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    function showApp() {
      bootView.classList.add("hidden");
      appView.classList.remove("hidden");
      document.getElementById("mobileDock").classList.remove("hidden");
      requestAnimationFrame(() => syncMobileDockThumb());
    }

    async function loadList() {
      const data = await api("/api/anime");
      allItems = Array.isArray(data.items) ? data.items : [];
      showApp();
      render();
      if (allItems.some((x) => getItemMediaType(x) === "anime" && (!x.cover || !x.summary))) {
        enrichMissingInBackground();
      }
    }

    let enrichingBg = false;
    async function enrichMissingInBackground() {
      if (enrichingBg) return;
      enrichingBg = true;
      try {
        const data = await api("/api/anime/enrich-all", {
          method: "POST",
          body: JSON.stringify({ force: false }),
        });
        if (Array.isArray(data.items) && data.updated > 0) {
          allItems = data.items;
          render();
          if (activeDetailMode === "saved" && activeDetailId) {
            const cur = allItems.find((x) => x.id === activeDetailId);
            if (cur) renderSavedDetail(cur);
          }
        }
      } catch {
      } finally {
        enrichingBg = false;
      }
    }

    function getChannelItems() {
      return allItems.filter((x) => getItemMediaType(x) === activeChannel);
    }

    function syncMobileDockThumb(targetBtn = null) {
      const dock = document.getElementById("mobileDock");
      const thumb = document.getElementById("mobileDockThumb");
      if (!dock || !thumb || dock.offsetWidth === 0) return;
      const btn = targetBtn || dock.querySelector(".dock-btn.active");
      if (!btn) return;
      thumb.style.width = btn.offsetWidth + "px";
      thumb.style.transform = "translateX(" + btn.offsetLeft + "px)";
      dock.classList.add("thumb-ready");
    }

    function renderNavigation() {
      document.querySelectorAll("#channelTabs .channel-tab").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.channel === activeChannel);
      });
      document.querySelectorAll("#mobileDock .dock-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.channel === activeChannel);
      });
      requestAnimationFrame(() => syncMobileDockThumb());

      const isRanking = activeChannel === "ranking";
      subViewTabs.classList.toggle("hidden", isRanking);
      document.querySelector(".channel-bar").classList.toggle("mobile-hidden", isRanking);

      const channelForItems = isRanking ? "anime" : activeChannel;
      const channelCount = allItems.filter((x) => getItemMediaType(x) === channelForItems).length;
      const minePrefix = channelForItems === "movie" ? "我的影单" : channelForItems === "tv" ? "我的追剧" : "我的追番";
      document.getElementById("discoverSubTabLabel").textContent = channelForItems === "anime" ? "最新动漫" : "最新热门";
      mineSubTabLabel.textContent = currentUser ? minePrefix + " (" + channelCount + ")" : minePrefix;
      addBtnLabel.textContent = channelForItems === "movie" ? "新增电影" : channelForItems === "tv" ? "新增剧集" : "新增番剧";

      document.querySelectorAll("#subViewTabs .subview-tab").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.subview === activeSubView);
      });

      const showDiscover = !isRanking && activeSubView === "discover";
      const showLibrary = !isRanking && activeSubView === "mine";
      rankingView.classList.toggle("hidden", !isRanking);
      discoverView.classList.toggle("hidden", !showDiscover);
      libraryView.classList.toggle("hidden", !showLibrary);
      // 游客看不到排行数据，隐藏上方的排序/筛选工具条，只留登录引导
      const rankToolbar = document.querySelector(".ranking-toolbar");
      if (rankToolbar) rankToolbar.classList.toggle("hidden", !currentUser);
      viewSwitch.classList.toggle("hidden", !showLibrary || !currentUser);
    }

    function getDiscoverKey(item) {
      return item?.sourceId || (item?.bgmId ? String(item.bgmId) : item?.imdbId || "");
    }

    function getFilteredRankedItems() {
      const q = rankingFilterInput ? rankingFilterInput.value.trim().toLowerCase() : "";
      const list = (rankingState.items || []).filter((item) => {
        if (activeRankType !== "all" && item.mediaType !== activeRankType) return false;
        if (activeRankMode === "watching" && Number(item.watchingCount || 0) <= 0) return false;
        if (activeRankMode === "want" && Number(item.wantCount || 0) <= 0) return false;
        if (activeRankMode === "rating" && !(Number(item.avgUserRating || 0) > 0)) return false;
        if (Number(item.totalCount || 0) <= 0) return false;
        if (!q) return true;
        const userText = (item.entries || [])
          .map((u) => (u.username || "") + " " + (u.note || ""))
          .join(" ");
        const hay = [
          item.title,
          item.originalTitle || "",
          item.studio || "",
          item.directors || "",
          ...(item.tags || []),
          userText,
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
      list.sort((a, b) => {
        if (activeRankMode === "watching") {
          const d = Number(b.watchingCount || 0) - Number(a.watchingCount || 0);
          if (d !== 0) return d;
        } else if (activeRankMode === "want") {
          const d = Number(b.wantCount || 0) - Number(a.wantCount || 0);
          if (d !== 0) return d;
        } else if (activeRankMode === "rating") {
          const rd = Number(b.avgUserRating || 0) - Number(a.avgUserRating || 0);
          if (rd !== 0) return rd;
          const rc = Number(b.ratingCount || 0) - Number(a.ratingCount || 0);
          if (rc !== 0) return rc;
          const td = Number(b.totalCount || 0) - Number(a.totalCount || 0);
          if (td !== 0) return td;
        } else {
          const td = Number(b.totalCount || 0) - Number(a.totalCount || 0);
          if (td !== 0) return td;
          const wd = Number(b.watchingCount || 0) - Number(a.watchingCount || 0);
          if (wd !== 0) return wd;
        }
        return Number(b.score || 0) - Number(a.score || 0);
      });
      return list;
    }

    function markRankingsDirty() {
      rankingState.loaded = false;
      rankingDirtyBypass = true;
      if (activeChannel === "ranking") {
        loadRankings(false);
      }
    }

    async function loadRankings(refresh = false, silent = false) {
      if (!currentUser) {
        // 游客不请求排行接口，直接渲染登录引导
        rankingState.loaded = false;
        rankingState.items = [];
        if (!silent && activeChannel === "ranking") {
          renderSummary();
          renderRankingPanel();
        }
        return;
      }
      if (rankingState.loading) return;
      rankingState.loading = true;
      if (!silent) {
        rankingState.error = "";
        if (activeChannel === "ranking") {
          renderRankingPanel();
        }
      }
      const bypass = Boolean(refresh || rankingDirtyBypass);
      rankingDirtyBypass = false;
      try {
        const data = await api(
          "/api/rankings?refresh=" + (refresh ? "1" : "0"),
          bypass ? { cache: "no-store" } : {}
        );
        rankingState.items = Array.isArray(data.items) ? data.items : [];
        rankingState.activeUserCount = Number(data.activeUserCount || 0);
        rankingState.totalTitles = Number(data.totalTitles || rankingState.items.length);
        rankingState.loaded = true;
      } catch (err) {
        if (!silent) {
          rankingState.error = err.message || "加载排行失败";
        }
      } finally {
        rankingState.loading = false;
        if (activeChannel === "ranking") {
          renderSummary();
          renderRankingPanel();
        }
      }
    }

    function renderRankingPanel() {
      document.querySelectorAll("#rankStatusTabs .filter-chip").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.rankMode === activeRankMode);
      });
      document.querySelectorAll("#rankTypeTabs .filter-chip").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.rankType === activeRankType);
      });

      rankingList.innerHTML = "";

      // 游客：不展示任何排行数据，只给登录引导
      if (!currentUser) {
        const gate = document.createElement("div");
        gate.className = "login-gate";
        gate.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
          '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>' +
          '<h3>站内排行仅限登录用户查看</h3>' +
          '<p>登录后可查看全站追番热度、在追人数与站内评分排行。</p>';
        const actions = document.createElement("div");
        actions.className = "login-gate-actions";
        const loginBtn = document.createElement("button");
        loginBtn.type = "button";
        loginBtn.className = "primary";
        loginBtn.textContent = "登录";
        loginBtn.addEventListener("click", () => openAuthModal("login"));
        const regBtn = document.createElement("button");
        regBtn.type = "button";
        regBtn.textContent = "注册新账号";
        regBtn.addEventListener("click", () => openAuthModal("register"));
        actions.append(loginBtn, regBtn);
        gate.appendChild(actions);
        rankingList.appendChild(gate);
        return;
      }

      if (rankingState.loading && rankingState.items.length === 0) {
        for (let i = 0; i < 5; i++) {
          const sk = document.createElement("div");
          sk.className = "ranking-row";
          const b1 = document.createElement("div");
          b1.className = "rank-medal sk-shimmer";
          const b2 = document.createElement("div");
          b2.className = "rank-thumb sk-shimmer";
          const info = document.createElement("div");
          info.className = "rank-info";
          const l1 = document.createElement("div");
          l1.className = "sk-line sk-shimmer";
          const l2 = document.createElement("div");
          l2.className = "sk-line short sk-shimmer";
          info.append(l1, l2);
          sk.append(b1, b2, info);
          rankingList.appendChild(sk);
        }
        return;
      }

      if (rankingState.error && rankingState.items.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "加载失败：" + rankingState.error;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "primary";
        retry.style.marginLeft = "10px";
        retry.textContent = "重试";
        retry.addEventListener("click", () => loadRankings(true));
        empty.appendChild(retry);
        rankingList.appendChild(empty);
        return;
      }

      const list = getFilteredRankedItems();
      if (list.length === 0) {
        const hasFilter = Boolean(
          (rankingFilterInput && rankingFilterInput.value.trim()) ||
          activeRankMode !== "all" ||
          activeRankType !== "all"
        );
        const actions = hasFilter
          ? [
              {
                label: "重置筛选条件",
                primary: true,
                onClick: () => {
                  activeRankMode = "all";
                  activeRankType = "all";
                  if (rankingFilterInput) rankingFilterInput.value = "";
                  renderSummary();
                  renderRankingPanel();
                },
              },
            ]
          : [];
        rankingList.appendChild(
          buildEmptyState(
            '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/>',
            hasFilter ? "当前筛选条件下暂无上榜作品，换个关键词或维度试试。" : "暂无排行作品，快去添加「在追」或「想看」吧。",
            actions
          )
        );
        return;
      }

      const typeLabelMap = { anime: "动漫", movie: "电影", tv: "电视剧" };
      const savedLookup = currentUser ? buildSavedLookup() : null;
      const frag = document.createDocumentFragment();
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const saved = savedLookup ? savedLookup.match(item.bgmId, item.title, item.mediaType, item.tmdbId) : null;
        const gradient = pickGradient(item.title || "");

        const row = document.createElement("article");
        row.className = "ranking-row" + (i < 3 ? " top-" + (i + 1) : "");
        row.addEventListener("click", () => {
          if (saved) openDetail(saved.id);
          else openDiscoverDetail(item);
        });

        const medal = document.createElement("div");
        medal.className = "rank-medal" + (i < 3 ? " rank-" + (i + 1) : "");
        medal.textContent = String(i + 1);

        const thumb = document.createElement("div");
        thumb.className = "rank-thumb";
        fillPosterElement(thumb, item, gradient, i < 6);

        const info = document.createElement("div");
        info.className = "rank-info";

        const titleRow = document.createElement("div");
        titleRow.className = "rank-title-row";
        const titleEl = document.createElement("h3");
        titleEl.className = "rank-title";
        titleEl.textContent = item.title;
        const tPill = document.createElement("span");
        tPill.className = "rank-type-pill";
        tPill.textContent = typeLabelMap[item.mediaType] || "动漫";
        titleRow.append(titleEl, tPill);
        if (item.avgUserRating) {
          const rPill = document.createElement("span");
          rPill.className = "rank-user-rating-pill";
          rPill.textContent = "站内 ★ " + item.avgUserRating;
          titleRow.appendChild(rPill);
        }

        const metaEl = document.createElement("div");
        metaEl.className = "rank-meta";
        const parts = [];
        if (item.airDate) parts.push(item.airDate);
        if (item.score) parts.push((item.tmdbId ? "TMDB ★ " : "BGM ★ ") + item.score);
        if (item.studio) parts.push(item.studio);
        else if (item.directors) parts.push(item.directors);
        if (Array.isArray(item.tags) && item.tags.length > 0) parts.push(item.tags.slice(0, 3).join(" / "));
        metaEl.textContent = parts.join(" · ") || "点击查看简介与详情";

        info.append(titleRow, metaEl);

        const rawEntries = Array.isArray(item.entries) ? item.entries : [];
        const visibleEntries = rawEntries.filter((u) => {
          if (activeRankMode === "watching") return u.status === "在追";
          if (activeRankMode === "want") return u.status === "想看";
          return true;
        });
        if (visibleEntries.length > 0) {
          const usersBlock = document.createElement("div");
          usersBlock.className = "rank-users-block";
          const limit = 4;
          const buildUserRow = (u) => {
            const uRow = document.createElement("div");
            uRow.className = "rank-user-item";

            const av = document.createElement("span");
            av.className = "rank-user-avatar";
            av.style.background = pickGradient(u.username || "");
            av.textContent = (u.username || "?").slice(0, 1).toUpperCase();

            const uname = document.createElement("span");
            uname.className = "rank-user-name";
            uname.textContent = u.username || "匿名用户";

            const st = document.createElement("span");
            st.className = "rank-user-status " + (u.status === "在追" ? "watching" : "want");
            st.textContent = u.status;

            uRow.append(av, uname, st);

            if (u.status === "在追" && u.watched > 0 && item.mediaType !== "movie") {
              const prog = document.createElement("span");
              prog.className = "rank-user-prog";
              prog.textContent = u.total > 0 ? "看到 " + u.watched + "/" + u.total + " 集" : "看到第 " + u.watched + " 集";
              uRow.appendChild(prog);
            }
            if (u.rating) {
              const sc = document.createElement("span");
              sc.className = "rank-user-score";
              sc.textContent = "★ " + u.rating;
              uRow.appendChild(sc);
            }
            if (u.note) {
              const nt = document.createElement("span");
              nt.className = "rank-user-note";
              nt.textContent = "“" + u.note + "”";
              uRow.appendChild(nt);
            }
            return uRow;
          };

          for (const u of visibleEntries.slice(0, limit)) {
            usersBlock.appendChild(buildUserRow(u));
          }
          if (visibleEntries.length > limit) {
            const moreBtn = document.createElement("button");
            moreBtn.type = "button";
            moreBtn.className = "rank-users-more";
            moreBtn.textContent = "展开其余 " + (visibleEntries.length - limit) + " 位用户的评价";
            moreBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              moreBtn.remove();
              for (const u of visibleEntries.slice(limit)) {
                usersBlock.appendChild(buildUserRow(u));
              }
            });
            usersBlock.appendChild(moreBtn);
          }
          info.appendChild(usersBlock);
        }

        const side = document.createElement("div");
        side.className = "rank-side";

        const counts = document.createElement("div");
        counts.className = "rank-counts";
        if (item.watchingCount > 0) {
          const wp = document.createElement("span");
          wp.className = "count-pill watching";
          wp.textContent = item.watchingCount + " 人在追";
          counts.appendChild(wp);
        }
        if (item.wantCount > 0) {
          const wtp = document.createElement("span");
          wtp.className = "count-pill want";
          wtp.textContent = item.wantCount + " 人想看";
          counts.appendChild(wtp);
        }
        const tot = document.createElement("span");
        tot.className = "rank-total-count";
        tot.textContent = "共 " + item.totalCount + " 人";
        counts.appendChild(tot);

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "rank-collect-btn" + (saved ? " saved" : "");
        btn.textContent = saved ? "✓ 已在清单" : "+ 加入想看";
        btn.addEventListener("click", async (e) => {
          e.stopPropagation();
          if (!currentUser) {
            showToast("请先登录或注册后再收藏到个人清单");
            openAuthModal("login");
            return;
          }
          if (saved) {
            openDetail(saved.id);
            return;
          }
          btn.disabled = true;
          btn.textContent = "加入中...";
          try {
            await quickCollectDiscoverItem(item, "想看");
          } finally {
            btn.disabled = false;
          }
        });

        side.append(counts, btn);
        row.append(medal, thumb, info, side);
        frag.appendChild(row);
      }
      rankingList.replaceChildren(frag);
    }

    function renderSummary() {
      if (activeChannel === "ranking") {
        if (!currentUser) {
          summaryLine.textContent = "站内热追排行 · 登录后可查看全站追番热度与在追人数";
          return;
        }
        const shownCount = getFilteredRankedItems().length;
        summaryLine.textContent =
          "站内热追排行 · 统计 " +
          rankingState.activeUserCount +
          " 位用户 · 共 " +
          shownCount +
          " 部作品上榜";
        return;
      }
      if (activeSubView === "discover") {
        const st = discoverState[activeChannel];
        const cat = (CHANNEL_CATS[activeChannel] || []).find((c) => c.key === activeDiscoverCol[activeChannel]);
        const label = cat ? cat.label : "最新热门";
        const chName = activeChannel === "movie" ? "电影频道" : activeChannel === "tv" ? "电视剧频道" : "动漫频道";
        summaryLine.textContent =
          chName +
          " · " +
          label +
          (st.total ? " · 共 " + st.total + " 部" : "") +
          " · 点击海报看简介与收藏";
        return;
      }
      if (!currentUser) {
        summaryLine.textContent = "访客浏览模式 · 登录后即可管理个人追番清单";
        return;
      }
      const list = getChannelItems();
      if (activeChannel === "movie") {
        const doneCount = list.filter((item) => isItemDone(item)).length;
        summaryLine.textContent = "共 " + list.length + " 部电影 · 已看完 " + doneCount + " 部 · 云端实时保存";
        return;
      }
      let totalWatched = 0;
      for (const item of list) {
        totalWatched += Number(item.watched || 0);
      }
      const unitLabel = activeChannel === "tv" ? "部剧集" : "部番剧";
      summaryLine.textContent = "共 " + list.length + " " + unitLabel + " · 累计已看 " + totalWatched + " 集 · 云端实时保存";
    }

    async function loadDiscover(channel, append = false, refresh = false, silent = false) {
      const col = activeDiscoverCol[channel];
      const st = discoverState[channel];
      if (!st || !col) return;
      if (append && st.loading) return;
      if (!append && !refresh) {
        const cached = discoverCache.get(col);
        if (cached && Date.now() - cached.fetchedAt < 300000 && cached.items.length > 0) {
          st.col = col;
          st.items = cached.items.slice();
          st.total = cached.total;
          st.source = cached.source || "";
          st.sourceNote = cached.sourceNote || "";
          st.error = "";
          if (!silent && activeChannel === channel && activeSubView === "discover") {
            renderSummary();
            renderDiscoverPanel();
          }
          return;
        }
      }
      if (!append && st.abortCtrl) {
        st.abortCtrl.abort();
        st.abortCtrl = null;
      }
      const ctrl = new AbortController();
      st.abortCtrl = ctrl;
      const mySeq = ++st.reqSeq;
      const nextStart = append ? st.items.length : 0;
      st.loading = true;
      if (!silent) {
        st.error = "";
        if (!append && st.col !== col) {
          st.items = [];
          st.total = 0;
          st.source = "";
          st.sourceNote = "";
        }
        st.col = col;
        if (activeChannel === channel && activeSubView === "discover") {
          renderDiscoverPanel();
        }
      }

      try {
        const data = await api(
          "/api/discover/list?collection=" +
            encodeURIComponent(col) +
            "&start=" +
            nextStart +
            "&count=18&refresh=" +
            (refresh ? "1" : "0"),
          { signal: ctrl.signal }
        );
        if (mySeq !== st.reqSeq) return;
        const incoming = Array.isArray(data.items) ? data.items : [];
        if (append) {
          const seen = new Set(st.items.map((x) => getDiscoverKey(x)));
          for (const x of incoming) {
            const k = getDiscoverKey(x);
            if (!seen.has(k)) st.items.push(x);
          }
        } else {
          st.items = incoming;
        }
        st.col = col;
        st.total = Number(data.total || st.items.length);
        st.source = data.source || (st.items[0] && st.items[0].source) || "";
        st.sourceNote = data.sourceNote || "";
        st.error = "";
        if (st.items.length > 0) {
          discoverCache.set(col, {
            items: st.items.slice(),
            total: st.total,
            source: st.source,
            sourceNote: st.sourceNote,
            fetchedAt: Date.now(),
          });
        }
      } catch (err) {
        if (err && err.name === "AbortError") return;
        if (mySeq === st.reqSeq && !silent) {
          st.error = err.message || "加载榜单失败";
        }
      } finally {
        if (mySeq === st.reqSeq) {
          st.abortCtrl = null;
          st.loading = false;
          if (activeChannel === channel && activeSubView === "discover") {
            renderSummary();
            renderDiscoverPanel();
          }
        }
      }
    }

    function createSkeletonCard() {
      const sk = document.createElement("div");
      sk.className = "skeleton-card";
      const cov = document.createElement("div");
      cov.className = "sk-cover sk-shimmer";
      const bd = document.createElement("div");
      bd.className = "sk-body";
      const l1 = document.createElement("div");
      l1.className = "sk-line sk-shimmer";
      const l2 = document.createElement("div");
      l2.className = "sk-line short sk-shimmer";
      const b = document.createElement("div");
      b.className = "sk-btn sk-shimmer";
      bd.append(l1, l2, b);
      sk.append(cov, bd);
      return sk;
    }

    function renderDiscoverPanel() {
      if (!CHANNEL_CATS[activeChannel]) return;
      const cats = CHANNEL_CATS[activeChannel] || [];
      const curCol = activeDiscoverCol[activeChannel];
      const st = discoverState[activeChannel];

      discoverCats.innerHTML = "";
      const catsFrag = document.createDocumentFragment();
      for (const c of cats) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "filter-chip" + (c.key === curCol ? " active" : "");
        btn.textContent = c.label;
        btn.addEventListener("click", () => {
          activeDiscoverCol[activeChannel] = c.key;
          loadDiscover(activeChannel, false, false);
        });
        catsFrag.appendChild(btn);
      }
      discoverCats.replaceChildren(catsFrag);

      const srcPill = document.getElementById("discoverSourcePill");
      if (srcPill) {
        const src = st.source || (st.items[0] && st.items[0].source) || "";
        const srcLabel = src === "tmdb" ? "TMDB" : src === "cinemeta" ? "Cinemeta" : src === "bgm" ? "Bangumi" : "";
        srcPill.className = "discover-source-pill" + (srcLabel ? " src-" + src : " hidden");
        srcPill.textContent = srcLabel;
      }

      hideSavedBtn.classList.toggle("active", hideSavedInDiscover);
      if (st.sourceNote) {
        discoverNotice.textContent = st.sourceNote;
        discoverNotice.classList.remove("hidden");
      } else {
        discoverNotice.textContent = "";
        discoverNotice.classList.add("hidden");
      }

      discoverGrid.innerHTML = "";
      if (st.loading && st.items.length === 0) {
        const skFrag = document.createDocumentFragment();
        for (let i = 0; i < 6; i++) {
          skFrag.appendChild(createSkeletonCard());
        }
        discoverGrid.replaceChildren(skFrag);
        discoverMoreWrap.classList.add("hidden");
        return;
      }

      if (st.error && st.items.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "加载失败：" + st.error;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "primary";
        retry.style.marginLeft = "10px";
        retry.textContent = "重试";
        retry.addEventListener("click", () => loadDiscover(activeChannel, false, true));
        empty.appendChild(retry);
        discoverGrid.appendChild(empty);
        discoverMoreWrap.classList.add("hidden");
        return;
      }

      const savedLookup = buildSavedLookup();
      const dKw = discoverFilterInput.value.trim().toLowerCase();
      const visibleEntries = [];
      for (const item of st.items) {
        const saved = savedLookup.match(item.bgmId, item.title, item.mediaType, item.tmdbId);
        if (hideSavedInDiscover && saved) continue;
        if (dKw) {
          const hay = [
            item.title,
            item.originalTitle || "",
            item.studio || "",
            item.directors || "",
            item.actors || "",
            ...(item.tags || []),
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(dKw)) continue;
        }
        visibleEntries.push({ item, saved });
      }

      if (visibleEntries.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = st.items.length === 0 ? "该分类暂无数据" : "当前筛选条件下暂无匹配条目";
        discoverGrid.appendChild(empty);
        const hasMoreEmpty = st.items.length < st.total;
        discoverMoreWrap.classList.toggle("hidden", !hasMoreEmpty);
        discoverMoreBtn.disabled = st.loading;
        discoverMoreBtn.textContent = st.loading ? "加载中..." : "加载更多 (" + st.items.length + " / " + st.total + ")";
        return;
      }

      const gridFrag = document.createDocumentFragment();
      for (let dIdx = 0; dIdx < visibleEntries.length; dIdx++) {
        const { item, saved } = visibleEntries[dIdx];
        const card = document.createElement("article");
        card.className = "poster-card";
        card.addEventListener("click", () => openDiscoverDetail(item));

        const coverBox = document.createElement("div");
        coverBox.className = "poster-card-cover";
        fillPosterElement(coverBox, item, pickGradient(item.title || ""), dIdx < 6);

        if (item.score) {
          const sp = document.createElement("span");
          sp.className = "score-pill";
          sp.textContent = "★ " + item.score;
          coverBox.appendChild(sp);
        }
        if (item.airDate && /^\\d{4}/.test(item.airDate)) {
          const yp = document.createElement("span");
          yp.className = "poster-year-pill";
          yp.textContent = item.airDate.slice(0, 4);
          coverBox.appendChild(yp);
        }
        // 海报悬浮播放按钮：先打开详情，再在详情内开始播放
        const playBtn = playPosterButton();
        playBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          playFromDiscoverCard(item);
        });
        coverBox.appendChild(playBtn);

        if (saved) {
          const sv = document.createElement("span");
          sv.className = "saved-pill st-" + saved.status;
          sv.textContent = saved.status;
          coverBox.appendChild(sv);
        }

        const body = document.createElement("div");
        body.className = "poster-card-body";

        const titleEl = document.createElement("h3");
        titleEl.className = "poster-card-title";
        titleEl.textContent = item.title;

        // 简介只在「未收藏」时展示：已收藏的条目信息密度更高，
        // 省掉两行简介能让标题与按钮更聚焦，也避免大段重复文案。
        let subEl = null;
        if (!saved) {
          subEl = document.createElement("p");
          subEl.className = "poster-card-sub";
          subEl.textContent = item.subtitle || item.summary || "点击查看剧情简介";
        }

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "poster-card-btn" + (saved ? " saved" : "");
        btn.textContent = saved ? "✓ 已在清单 · 查看" : "+ 加入想看";
        btn.addEventListener("click", async (e) => {
          e.stopPropagation();
          if (!currentUser) {
            showToast("请先登录或注册后再收藏到个人清单");
            openAuthModal("login");
            return;
          }
          if (saved) {
            openDetail(saved.id);
            return;
          }
          btn.disabled = true;
          btn.textContent = "加入中...";
          try {
            await quickCollectDiscoverItem(item, "想看");
          } finally {
            btn.disabled = false;
          }
        });

        if (subEl) body.append(titleEl, subEl, btn);
        else body.append(titleEl, btn);
        card.append(coverBox, body);
        gridFrag.appendChild(card);
      }
      discoverGrid.replaceChildren(gridFrag);

      const hasMore = st.items.length < st.total;
      discoverMoreWrap.classList.toggle("hidden", !hasMore);
      discoverMoreBtn.disabled = st.loading;
      discoverMoreBtn.textContent = st.loading ? "加载中..." : "加载更多 (" + st.items.length + " / " + st.total + ")";
    }

    async function quickCollectDiscoverItem(discoverItem, status = "想看", preloadedDetail = null) {
      let detail = preloadedDetail;
      const discoverId = getDiscoverKey(discoverItem);
      if (
        !detail &&
        discoverId &&
        (!discoverItem.summary ||
          !discoverItem.directors ||
          discoverItem.source === "cinemeta" ||
          discoverItem.source === "tmdb")
      ) {
        try {
          detail = await api(
            "/api/discover/detail?kind=" +
              encodeURIComponent(discoverItem.mediaType) +
              "&id=" +
              encodeURIComponent(discoverId)
          );
        } catch {
          detail = null;
        }
      }
      const totalEps =
        detail?.episodesCount ||
        discoverItem.eps ||
        (discoverItem.mediaType === "movie" ? 1 : 0);
      const effSource = detail?.source || discoverItem.source || "";
      const isNonBgm = effSource === "cinemeta" || effSource === "tmdb";
      const payload = {
        mediaType: discoverItem.mediaType,
        title: detail?.title || discoverItem.title,
        originalTitle: detail?.originalTitle || discoverItem.originalTitle || "",
        status,
        watched: status === "已看完" ? totalEps : 0,
        total: totalEps,
        tags: (detail?.genres?.length ? detail.genres : discoverItem.tags) || [],
        cover: detail?.cover || discoverItem.cover || "",
        airDate: detail?.airDate || discoverItem.airDate || "",
        studio: detail?.studio || discoverItem.studio || "",
        directors: detail?.directors || discoverItem.directors || "",
        actors: detail?.actors || discoverItem.actors || "",
        summary: detail?.summary || discoverItem.summary || "",
        bgmId: isNonBgm ? null : discoverItem.bgmId || null,
        bgmScore: isNonBgm ? null : detail?.score ?? discoverItem.score ?? null,
        bgmRank: isNonBgm ? null : detail?.rank ?? discoverItem.rank ?? null,
        tmdbId: effSource === "tmdb" ? (detail?.tmdbId || discoverItem.tmdbId || null) : null,
        tmdbType: effSource === "tmdb" ? (detail?.tmdbType || discoverItem.tmdbType || "") : "",
        tmdbScore: effSource === "tmdb" ? (detail?.score ?? discoverItem.tmdbScore ?? discoverItem.score ?? null) : null,
        imdbId: detail?.imdbId || discoverItem.imdbId || "",
        note: "",
      };
      const res = await api("/api/anime", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      allItems.unshift(res.item);
      markRankingsDirty();
      render();
      showToast("已将《" + res.item.title + "》加入「" + status + "」");
      return res.item;
    }

    function renderStats() {
      const list = getChannelItems();
      const counts = { 全部: list.length, 在追: 0, 想看: 0, 已看完: 0, 搁置: 0 };
      for (const item of list) {
        if (counts[item.status] !== undefined) counts[item.status]++;
      }
      const frag = document.createDocumentFragment();
      for (const st of STATUS_ORDER) {
        const btn = document.createElement("button");
        btn.className = "stat-card" + (activeStatus === st ? " active" : "");
        btn.type = "button";
        btn.dataset.status = st;

        const head = document.createElement("span");
        head.className = "stat-head";
        const dot = document.createElement("span");
        dot.className = "stat-dot dot-" + st;
        const label = document.createElement("span");
        label.textContent = st;
        head.append(dot, label);

        const val = document.createElement("span");
        val.className = "stat-value";
        val.textContent = String(counts[st] || 0);

        btn.append(head, val);
        btn.addEventListener("click", () => {
          activeStatus = st;
          renderLibrary();
        });
        frag.appendChild(btn);
      }
      statsGrid.replaceChildren(frag);
    }

    function renderTagFilterBar(filteredCount = null, totalCount = null) {
      const list = getChannelItems();
      const freq = new Map();
      for (const item of list) {
        for (const t of item.tags || []) {
          freq.set(t, (freq.get(t) || 0) + 1);
        }
      }
      const topTags = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
        .slice(0, 10)
        .map(([tag]) => tag);

      const isFiltered = activeStatus !== "全部" || activeTag !== "" || searchInput.value.trim() !== "";

      if (topTags.length === 0 && !isFiltered) {
        tagFilterBar.innerHTML = "";
        return;
      }

      const frag = document.createDocumentFragment();
      if (topTags.length > 0) {
        const allChip = document.createElement("button");
        allChip.type = "button";
        allChip.className = "filter-chip" + (activeTag === "" ? " active" : "");
        allChip.textContent = "全部风格";
        allChip.addEventListener("click", () => {
          activeTag = "";
          renderLibrary();
        });
        frag.appendChild(allChip);

        for (const t of topTags) {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = "filter-chip" + (activeTag === t ? " active" : "");
          chip.textContent = t;
          chip.addEventListener("click", () => {
            activeTag = activeTag === t ? "" : t;
            renderLibrary();
          });
          frag.appendChild(chip);
        }
      }

      if (isFiltered) {
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "filter-reset-btn";
        resetBtn.textContent = "重置筛选";
        resetBtn.addEventListener("click", () => {
          activeStatus = "全部";
          activeTag = "";
          searchInput.value = "";
          renderLibrary();
        });
        frag.appendChild(resetBtn);

        if (filteredCount !== null && totalCount !== null) {
          const cnt = document.createElement("span");
          cnt.className = "filter-count-pill";
          cnt.textContent = "显示 " + filteredCount + " / " + totalCount + " 部";
          frag.appendChild(cnt);
        }
      }
      tagFilterBar.replaceChildren(frag);
    }

    function getFilteredItems() {
      const kw = searchInput.value.trim().toLowerCase();
      const sortBy = sortSelect.value;
      const list = getChannelItems().filter((item) => {
        if (activeStatus !== "全部" && item.status !== activeStatus) return false;
        if (activeTag && !(item.tags || []).includes(activeTag)) return false;
        if (!kw) return true;
        const hay = [
          item.title,
          item.originalTitle || "",
          item.studio || "",
          item.directors || "",
          item.actors || "",
          item.note || "",
          ...(item.tags || []),
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(kw);
      });

      list.sort((a, b) => {
        if (sortBy === "rating") {
          return (b.rating || b.doubanScore || b.tmdbScore || b.bgmScore || 0) - (a.rating || a.doubanScore || a.tmdbScore || a.bgmScore || 0) || (b.updatedAt || "").localeCompare(a.updatedAt || "");
        }
        if (sortBy === "progress") {
          const pa = a.total > 0 ? a.watched / a.total : 0;
          const pb = b.total > 0 ? b.watched / b.total : 0;
          return pb - pa || (b.updatedAt || "").localeCompare(a.updatedAt || "");
        }
        if (sortBy === "title") {
          return (a.title || "").localeCompare(b.title || "", "zh-CN");
        }
        return (b.updatedAt || "").localeCompare(a.updatedAt || "") || (a.title || "").localeCompare(b.title || "", "zh-CN");
      });
      return list;
    }

    async function patchItem(id, payload) {
      const data = await api("/api/anime/" + encodeURIComponent(id), {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const idx = allItems.findIndex((x) => x.id === id);
      if (idx !== -1) allItems[idx] = data.item;
      markRankingsDirty();
      render();
      if (activeDetailMode === "saved" && activeDetailId === id) {
        renderSavedDetail(data.item);
      }
      return data.item;
    }

    async function toggleMovieWatched(item, btnEl = null) {
      if (pendingItemIds.has(item.id)) return;
      pendingItemIds.add(item.id);
      if (btnEl) btnEl.disabled = true;
      const idx = allItems.findIndex((x) => x.id === item.id);
      const prevSnapshot = idx !== -1 ? { ...allItems[idx] } : null;
      try {
        const done = isItemDone(item);
        const targetTotal = Number(item.total || 0) > 0 ? Number(item.total) : 1;
        const nextWatched = done ? 0 : targetTotal;
        const nextStatus = done ? "想看" : "已看完";
        if (idx !== -1) {
          allItems[idx] = { ...allItems[idx], watched: nextWatched, status: nextStatus };
          render();
          if (activeDetailMode === "saved" && activeDetailId === item.id) {
            renderSavedDetail(allItems[idx]);
          }
        }
        await patchItem(item.id, { watched: nextWatched, status: nextStatus });
        showToast(done ? "已将《" + item.title + "》标为未观看" : "已看完《" + item.title + "》");
      } catch (err) {
        if (idx !== -1 && prevSnapshot) {
          allItems[idx] = prevSnapshot;
          render();
          if (activeDetailMode === "saved" && activeDetailId === item.id) {
            renderSavedDetail(prevSnapshot);
          }
        }
        throw err;
      } finally {
        pendingItemIds.delete(item.id);
        if (btnEl) btnEl.disabled = false;
      }
    }

    async function stepEpisode(item, delta, btnEl = null) {
      if (pendingItemIds.has(item.id)) return;
      pendingItemIds.add(item.id);
      if (btnEl) btnEl.disabled = true;
      const idx = allItems.findIndex((x) => x.id === item.id);
      const prevSnapshot = idx !== -1 ? { ...allItems[idx] } : null;
      try {
        let nextWatched = Math.max(0, (item.watched || 0) + delta);
        if (item.total > 0 && nextWatched > item.total) nextWatched = item.total;
        let nextStatus = item.status;
        if (delta > 0 && item.status === "想看" && nextWatched > 0) {
          nextStatus = "在追";
        }
        if (item.total > 0 && nextWatched >= item.total) {
          nextStatus = "已看完";
        }
        if (idx !== -1) {
          allItems[idx] = { ...allItems[idx], watched: nextWatched, status: nextStatus };
          render();
          if (activeDetailMode === "saved" && activeDetailId === item.id) {
            renderSavedDetail(allItems[idx]);
          }
        }
        await patchItem(item.id, { watched: nextWatched, status: nextStatus });
        showToast("已更新进度：" + item.title + " (" + nextWatched + "/" + (item.total || "?") + ")");
      } catch (err) {
        if (idx !== -1 && prevSnapshot) {
          allItems[idx] = prevSnapshot;
          render();
          if (activeDetailMode === "saved" && activeDetailId === item.id) {
            renderSavedDetail(prevSnapshot);
          }
        }
        throw err;
      } finally {
        pendingItemIds.delete(item.id);
        if (btnEl) btnEl.disabled = false;
      }
    }

    function fillPosterElement(el, item, gradient, eager = false) {
      el.innerHTML = "";
      el.style.background = gradient;
      const fallbackChar = (item.title || "?").trim().charAt(0).toUpperCase();
      const makeFallback = () => {
        const fb = document.createElement("span");
        fb.className = "poster-fallback";
        fb.textContent = fallbackChar;
        return fb;
      };
      const displayUrl = toDisplayCover(item.cover);
      if (displayUrl) {
        const img = document.createElement("img");
        attachSmoothImg(img, displayUrl, item.title, eager, () => {
          img.remove();
          if (!el.querySelector(".poster-fallback")) {
            el.prepend(makeFallback());
          }
        });
        el.appendChild(img);
      } else {
        el.appendChild(makeFallback());
      }
    }

    function buildSubMetaText(item) {
      const parts = [];
      if (item.airDate) parts.push(item.airDate.slice(0, 10));
      if (item.studio) parts.push(item.studio);
      else if (item.directors) parts.push("导演 " + item.directors);
      if (item.doubanScore) parts.push("豆瓣 " + item.doubanScore);
      else if (item.tmdbScore) parts.push("TMDB " + item.tmdbScore);
      else if (item.bgmScore) parts.push("BGM " + item.bgmScore);
      return parts.join(" · ");
    }

    function buildProgressBlock(item) {
      const progressBox = document.createElement("div");
      progressBox.className = "progress-box";

      const progressRow = document.createElement("div");
      progressRow.className = "progress-row";

      if (isMovieSingleItem(item)) {
        const done = isItemDone(item);
        const progressLabel = document.createElement("span");
        progressLabel.className = "progress-text";
        if (done) {
          const s = document.createElement("strong");
          s.textContent = "已观看";
          progressLabel.append(s);
        } else {
          progressLabel.textContent = "未观看";
        }

        const epControls = document.createElement("div");
        epControls.className = "ep-controls";
        const toggleBtn = document.createElement("button");
        toggleBtn.className = "ep-btn" + (done ? "" : " primary");
        toggleBtn.type = "button";
        toggleBtn.textContent = done ? "取消已看" : "标记已看";
        toggleBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleMovieWatched(item, toggleBtn).catch((err) => showToast(err.message));
        });
        epControls.appendChild(toggleBtn);
        progressRow.append(progressLabel, epControls);

        const track = document.createElement("div");
        track.className = "bar-track";
        const fill = document.createElement("div");
        fill.className = "bar-fill" + (done ? " done" : "");
        fill.style.width = (done ? 100 : 0) + "%";
        track.appendChild(fill);
        progressBox.append(progressRow, track);
        return progressBox;
      }

      const pct = item.total > 0 ? Math.min(100, Math.round((item.watched / item.total) * 100)) : 0;
      const progressLabel = document.createElement("span");
      progressLabel.className = "progress-text";
      if (item.total > 0) {
        const s = document.createElement("strong");
        s.textContent = item.watched + " / " + item.total;
        progressLabel.append("已看 ", s, " 集 (" + pct + "%)");
      } else {
        const s = document.createElement("strong");
        s.textContent = String(item.watched);
        progressLabel.append("已看 ", s, " 集 · 总集数待定");
      }

      const epControls = document.createElement("div");
      epControls.className = "ep-controls";

      const minusBtn = document.createElement("button");
      minusBtn.className = "ep-btn";
      minusBtn.type = "button";
      minusBtn.textContent = "-1";
      minusBtn.disabled = (item.watched || 0) <= 0;
      minusBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        stepEpisode(item, -1, minusBtn).catch((err) => showToast(err.message));
      });

      const plusBtn = document.createElement("button");
      plusBtn.className = "ep-btn primary";
      plusBtn.type = "button";
      plusBtn.textContent = "+1 集";
      plusBtn.disabled = item.total > 0 && item.watched >= item.total;
      plusBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        stepEpisode(item, 1, plusBtn).catch((err) => showToast(err.message));
      });

      epControls.append(minusBtn, plusBtn);
      progressRow.append(progressLabel, epControls);

      const track = document.createElement("div");
      track.className = "bar-track";
      const fill = document.createElement("div");
      fill.className = "bar-fill" + (item.status === "已看完" || pct === 100 ? " done" : "");
      fill.style.width = (item.total > 0 ? pct : item.watched > 0 ? 15 : 0) + "%";
      track.appendChild(fill);
      progressBox.append(progressRow, track);
      return progressBox;
    }

    function buildStatusSelect(item) {
      const wrap = document.createElement("span");
      wrap.className = "status-select-wrap status-" + item.status;

      const statusSel = document.createElement("select");
      statusSel.className = "status-select";
      for (const st of ["在追", "想看", "已看完", "搁置"]) {
        const opt = document.createElement("option");
        opt.value = st;
        opt.textContent = st;
        if (item.status === st) opt.selected = true;
        statusSel.appendChild(opt);
      }
      statusSel.addEventListener("click", (e) => e.stopPropagation());
      statusSel.addEventListener("change", async (e) => {
        e.stopPropagation();
        try {
          await patchItem(item.id, { status: statusSel.value });
          showToast("状态已改为「" + statusSel.value + "」");
        } catch (err) {
          showToast(err.message);
          render();
        }
      });

      const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      chevron.setAttribute("class", "status-chevron");
      chevron.setAttribute("viewBox", "0 0 12 12");
      chevron.innerHTML = '<path d="M3 4.5l3 3 3-3"/>';

      wrap.append(statusSel, chevron);
      return wrap;
    }

    function createPosterWallCard(item) {
      const gradient = pickGradient(item.title || "");
      const card = document.createElement("article");
      card.className = "poster-wall-card";
      card.addEventListener("click", () => openDetail(item.id));

      const coverBox = document.createElement("div");
      coverBox.className = "poster-wall-cover";
      fillPosterElement(coverBox, item, gradient);

      const scrim = document.createElement("div");
      scrim.className = "poster-wall-scrim";
      coverBox.appendChild(scrim);

      const displayScore = item.rating ?? item.doubanScore ?? item.tmdbScore ?? item.bgmScore;
      if (displayScore !== null && displayScore !== undefined) {
        const sp = document.createElement("span");
        sp.className = "score-pill";
        sp.textContent = "★ " + displayScore;
        coverBox.appendChild(sp);
      }

      const stPill = document.createElement("span");
      stPill.className = "poster-status-pill st-" + item.status;
      stPill.textContent = item.status;
      coverBox.appendChild(stPill);

      // 海报悬浮播放按钮：先打开详情，再在详情内开始播放
      const playBtn = playPosterButton();
      playBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        openDetail(item.id);
        requestAnimationFrame(() => {
          startPlayByTitle(item.title, { key: item.id, mediaType: getItemMediaType(item) });
        });
      });
      coverBox.appendChild(playBtn);

      const done = isItemDone(item);
      const isMovie = isMovieSingleItem(item);
      const qBtn = document.createElement("button");
      qBtn.type = "button";
      qBtn.className = "poster-quick-btn" + (done ? " done" : "");
      if (isMovie) {
        qBtn.textContent = done ? "✓ 已看" : "✓ 标为已看";
        qBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleMovieWatched(item, qBtn).catch((err) => showToast(err.message));
        });
      } else if (!done) {
        qBtn.textContent = "+1 集";
        qBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          stepEpisode(item, 1, qBtn).catch((err) => showToast(err.message));
        });
      } else {
        qBtn.textContent = "✓ 已完结";
        qBtn.disabled = true;
      }
      coverBox.appendChild(qBtn);

      const pct = isMovie
        ? (done ? 100 : 0)
        : (item.total > 0 ? Math.min(100, Math.round((item.watched / item.total) * 100)) : (item.watched > 0 ? 15 : 0));
      const progTrack = document.createElement("div");
      progTrack.className = "poster-wall-progress";
      const progFill = document.createElement("div");
      progFill.className = "poster-wall-progress-fill" + (done || pct === 100 ? " done" : "");
      progFill.style.width = pct + "%";
      progTrack.appendChild(progFill);
      coverBox.appendChild(progTrack);

      const info = document.createElement("div");
      info.className = "poster-wall-info";
      const titleEl = document.createElement("h3");
      titleEl.className = "poster-wall-title";
      titleEl.textContent = item.title;

      const metaEl = document.createElement("div");
      metaEl.className = "poster-wall-meta";
      if (isMovie) {
        metaEl.textContent = [done ? "已观看" : "未观看", item.airDate ? item.airDate.slice(0, 4) : ""].filter(Boolean).join(" · ");
      } else {
        metaEl.textContent = (item.total > 0 ? item.watched + " / " + item.total + " 集" : "已看 " + item.watched + " 集") +
          (item.studio ? " · " + item.studio : "");
      }

      info.append(titleEl, metaEl);
      card.append(coverBox, info);
      return card;
    }

    async function softDeleteItem(item) {
      if (pendingItemIds.has(item.id)) return;
      pendingItemIds.add(item.id);
      try {
        await api("/api/anime/" + encodeURIComponent(item.id), { method: "DELETE" });
        allItems = allItems.filter((x) => x.id !== item.id);
        lastDeletedItem = item;
        if (activeDetailId === item.id) closeDetail();
        markRankingsDirty();
        render();
        showToast("已删除《" + item.title + "》", "撤销", async () => {
          if (!lastDeletedItem) return;
          const restoreTarget = lastDeletedItem;
          lastDeletedItem = null;
          try {
            const res = await api("/api/anime", {
              method: "POST",
              body: JSON.stringify(restoreTarget),
            });
            allItems.unshift(res.item);
            markRankingsDirty();
            render();
            showToast("已恢复《" + res.item.title + "》");
          } catch (err) {
            showToast("恢复失败：" + err.message);
          }
        }, 5500);
      } catch (err) {
        showToast(err.message);
      } finally {
        pendingItemIds.delete(item.id);
      }
    }

    function renderCards(items = getFilteredItems()) {
      updateViewButtons();
      cardsGrid.innerHTML = "";
      if (items.length === 0) {
        const hasChannelItems = getChannelItems().length > 0;
        const hasFilter = hasChannelItems && (activeStatus !== "全部" || activeTag || searchInput.value.trim());
        const msg = hasFilter
          ? "当前筛选条件下没有匹配的作品，试试清空筛选条件。"
          : activeChannel === "anime"
            ? "你的追番清单还是空的，去「最新动漫」挑几部或点右上角新增吧。"
            : "当前清单还没有收藏，可以切到「最新热门」一键加入或点右上角新增。";
        const acts = hasFilter
          ? [
              {
                label: "清空筛选条件",
                primary: true,
                onClick: () => {
                  activeStatus = "全部";
                  activeTag = "";
                  searchInput.value = "";
                  renderLibrary();
                },
              },
            ]
          : [
              {
                label: activeChannel === "anime" ? "逛逛最新动漫" : "去最新热门发现",
                primary: true,
                onClick: () => {
                  activeSubView = "discover";
                  syncUrlHash();
                  render();
                  const st = discoverState[activeChannel];
                  if (st && st.items.length === 0 && !st.loading) {
                    loadDiscover(activeChannel, false, false);
                  }
                },
              },
            ];
        cardsGrid.appendChild(
          buildEmptyState(
            '<rect x="2" y="7" width="20" height="15" rx="3"/><polyline points="17 2 12 7 7 2"/>',
            msg,
            acts
          )
        );
        return;
      }

      if (viewMode === "poster") {
        const wallFrag = document.createDocumentFragment();
        for (const item of items) {
          wallFrag.appendChild(createPosterWallCard(item));
        }
        cardsGrid.replaceChildren(wallFrag);
        return;
      }

      const cardsFrag = document.createDocumentFragment();
      for (const item of items) {
        const gradient = pickGradient(item.title || "");
        const card = document.createElement("article");
        card.className = "anime-card";
        card.addEventListener("click", () => openDetail(item.id));

        const accentBar = document.createElement("div");
        accentBar.className = "card-accent-bar status-bar-" + item.status;

        const body = document.createElement("div");
        body.className = "card-body";

        const head = document.createElement("div");
        head.className = "card-head";

        const identity = document.createElement("div");
        identity.className = "card-identity";
        const thumb = document.createElement("div");
        thumb.className = "poster-thumb";
        fillPosterElement(thumb, item, gradient);

        // 缩略图悬浮播放角标：打开详情并开始播放
        const thumbPlay = playPosterButton("mini");
        thumbPlay.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          openDetail(item.id);
          requestAnimationFrame(() => {
            startPlayByTitle(item.title, { key: item.id, mediaType: getItemMediaType(item) });
          });
        });
        thumb.appendChild(thumbPlay);

        const titleWrap = document.createElement("div");
        titleWrap.className = "card-title-wrap";
        const titleEl = document.createElement("h3");
        titleEl.className = "card-title";
        titleEl.textContent = item.title;
        titleWrap.appendChild(titleEl);

        const subText = buildSubMetaText(item);
        if (subText) {
          const subEl = document.createElement("div");
          subEl.className = "card-sub-meta";
          subEl.textContent = subText;
          titleWrap.appendChild(subEl);
        }
        identity.append(thumb, titleWrap);

        head.append(identity, buildStatusSelect(item));

        const progressBox = buildProgressBlock(item);

        const tagsRow = document.createElement("div");
        tagsRow.className = "tags-row";
        if (item.rating !== null && item.rating !== undefined) {
          const rBadge = document.createElement("span");
          rBadge.className = "rating-badge";
          const star = createSvgIcon('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>');
          star.style.width = "12px";
          star.style.height = "12px";
          star.style.fill = "currentColor";
          rBadge.append(star, String(item.rating));
          tagsRow.appendChild(rBadge);
        }
        for (const t of item.tags || []) {
          const tagEl = document.createElement("button");
          tagEl.type = "button";
          tagEl.className = "tag" + (activeTag === t ? " active" : "");
          tagEl.textContent = t;
          tagEl.addEventListener("click", (e) => {
            e.stopPropagation();
            activeTag = activeTag === t ? "" : t;
            renderLibrary();
          });
          tagsRow.appendChild(tagEl);
        }

        const noteEl = document.createElement("p");
        noteEl.className = "card-note" + (item.note ? "" : " empty");
        noteEl.textContent = item.note || (item.summary ? item.summary : "点击卡片查看简介与封面详情");

        const foot = document.createElement("div");
        foot.className = "card-foot";
        const dateEl = document.createElement("span");
        dateEl.className = "date-label";
        const calIcon = createSvgIcon('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>');
        calIcon.style.width = "13px";
        calIcon.style.height = "13px";
        dateEl.append(calIcon, item.updatedAt || "-");

        const footBtns = document.createElement("div");
        footBtns.className = "foot-btns";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "ghost-btn";
        editBtn.append(createSvgIcon('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>'), "编辑");
        editBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openModal(item);
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "ghost-btn danger";
        delBtn.append(createSvgIcon('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>'), "删除");
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          softDeleteItem(item);
        });

        footBtns.append(editBtn, delBtn);
        foot.append(dateEl, footBtns);

        body.append(head, progressBox, tagsRow, noteEl, foot);
        card.append(accentBar, body);
        cardsFrag.appendChild(card);
      }
      cardsGrid.replaceChildren(cardsFrag);
    }

    function renderLibrary(skipSummary = false) {
      if (!skipSummary) renderSummary();
      const guestCta = document.getElementById("guestLibraryCta");
      const libInner = document.getElementById("libraryInner");
      if (!currentUser) {
        guestCta.classList.remove("hidden");
        libInner.classList.add("hidden");
        return;
      }
      guestCta.classList.add("hidden");
      libInner.classList.remove("hidden");
      const channelTotal = getChannelItems().length;
      const filtered = getFilteredItems();
      renderStats();
      renderTagFilterBar(filtered.length, channelTotal);
      renderCards(filtered);
    }

    function render() {
      renderNavigation();
      renderSummary();
      if (activeChannel === "ranking") {
        renderRankingPanel();
      } else if (activeSubView === "discover") {
        renderDiscoverPanel();
      } else {
        renderLibrary(true);
      }
    }

    function setDetailNoteEditMode(editing, item = null) {
      isEditingDetailNote = editing;
      const noteBox = document.getElementById("detailNote");
      const editor = document.getElementById("detailNoteEditor");
      const editBtn = document.getElementById("detailNoteEditBtn");
      const input = document.getElementById("detailNoteInput");
      if (editing) {
        if (item) input.value = item.note || "";
        noteBox.classList.add("hidden");
        editBtn.classList.add("hidden");
        editor.classList.remove("hidden");
        input.focus();
      } else {
        editor.classList.add("hidden");
        noteBox.classList.remove("hidden");
        editBtn.classList.remove("hidden");
      }
    }

    function renderQuickRatingBar(item) {
      const bar = document.getElementById("detailQuickRating");
      bar.innerHTML = "";
      bar.classList.remove("hidden");
      const label = document.createElement("span");
      label.className = "quick-rating-label";
      label.textContent = "我的评分";
      bar.appendChild(label);

      const curScore = item.rating !== null && item.rating !== undefined ? Number(item.rating) : null;
      for (let n = 1; n <= 10; n++) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "rate-pill" + (curScore !== null && Math.round(curScore) === n ? " active" : "");
        b.textContent = String(n);
        b.addEventListener("click", async () => {
          if (pendingItemIds.has(item.id)) return;
          pendingItemIds.add(item.id);
          bar.querySelectorAll("button").forEach((el) => { el.disabled = true; });
          try {
            await patchItem(item.id, { rating: n });
            showToast("已评分 ★ " + n);
          } catch (err) {
            showToast(err.message);
          } finally {
            pendingItemIds.delete(item.id);
            bar.querySelectorAll("button").forEach((el) => { el.disabled = false; });
          }
        });
        bar.appendChild(b);
      }

      if (curScore !== null) {
        const clr = document.createElement("button");
        clr.type = "button";
        clr.className = "ghost-btn rate-clear";
        clr.textContent = "清除";
        clr.addEventListener("click", async () => {
          if (pendingItemIds.has(item.id)) return;
          pendingItemIds.add(item.id);
          bar.querySelectorAll("button").forEach((el) => { el.disabled = true; });
          try {
            await patchItem(item.id, { rating: null });
            showToast("已清除评分");
          } catch (err) {
            showToast(err.message);
          } finally {
            pendingItemIds.delete(item.id);
            bar.querySelectorAll("button").forEach((el) => { el.disabled = false; });
          }
        });
        bar.appendChild(clr);
      }
    }

    // 每次打开详情先清空「观看历程 / 系列关系」，避免残留上一条内容
    function resetDetailSidePanels() {
      detailHistorySeq++;
      detailSeriesSeq++;
      const hs = document.getElementById("detailHistorySection");
      const ht = document.getElementById("detailHistoryTimeline");
      if (hs) hs.classList.add("hidden");
      if (ht) ht.innerHTML = "";
      const ss = document.getElementById("detailSeriesSection");
      const sb = document.getElementById("detailSeriesBody");
      if (ss) ss.classList.add("hidden");
      if (sb) sb.innerHTML = "";
    }

    function renderSavedDetail(item) {
      const gradient = pickGradient(item.title || "");
      const banner = document.getElementById("detailBanner");
      const bannerImg = document.getElementById("detailBannerImg");
      const displayCover = toDisplayCover(item.cover);
      banner.style.background = gradient;
      if (displayCover) {
        bannerImg.src = displayCover;
        bannerImg.classList.remove("hidden");
      } else {
        bannerImg.removeAttribute("src");
        bannerImg.classList.add("hidden");
      }

      fillPosterElement(document.getElementById("detailPoster"), item, gradient);
      document.getElementById("detailTitle").textContent = item.title;

      const origEl = document.getElementById("detailOrig");
      origEl.textContent = item.originalTitle || "";
      origEl.classList.toggle("hidden", !item.originalTitle);

      const creditsEl = document.getElementById("detailCredits");
      const credits = [item.directors ? "导演：" + item.directors : "", item.actors ? "主演：" + item.actors : ""].filter(Boolean).join(" · ");
      creditsEl.textContent = credits;
      creditsEl.classList.toggle("hidden", !credits);

      const badges = document.getElementById("detailBadges");
      badges.innerHTML = "";
      badges.appendChild(buildStatusSelect(item));

      if (item.airDate) {
        const b = document.createElement("span");
        b.className = "meta-pill";
        b.textContent = (getItemMediaType(item) === "movie" ? "上映 " : "首播 ") + item.airDate;
        badges.appendChild(b);
      }
      if (item.studio) {
        const b = document.createElement("span");
        b.className = "meta-pill";
        b.textContent = item.studio;
        badges.appendChild(b);
      }
      if (item.doubanScore) {
        const b = document.createElement("span");
        b.className = "meta-pill douban";
        b.textContent = "豆瓣 ★ " + item.doubanScore;
        badges.appendChild(b);
      }
      if (item.tmdbScore) {
        const b = document.createElement("span");
        b.className = "meta-pill tmdb";
        b.textContent = "TMDB ★ " + item.tmdbScore;
        badges.appendChild(b);
      }
      if (item.bgmScore) {
        const b = document.createElement("span");
        b.className = "meta-pill bgm";
        b.textContent = "BGM ★ " + item.bgmScore + (item.bgmRank ? " (#" + item.bgmRank + ")" : "");
        badges.appendChild(b);
      }
      if (item.rating !== null && item.rating !== undefined) {
        const b = document.createElement("span");
        b.className = "rating-badge";
        b.textContent = "我的评分 ★ " + item.rating;
        badges.appendChild(b);
      }

      renderQuickRatingBar(item);

      const progWrap = document.getElementById("detailProgress");
      progWrap.innerHTML = "";
      progWrap.classList.remove("hidden");
      progWrap.appendChild(buildProgressBlock(item));

      const tagsWrap = document.getElementById("detailTags");
      tagsWrap.innerHTML = "";
      for (const t of item.tags || []) {
        const tagEl = document.createElement("button");
        tagEl.type = "button";
        tagEl.className = "tag" + (activeTag === t ? " active" : "");
        tagEl.textContent = t;
        tagEl.addEventListener("click", () => {
          activeChannel = getItemMediaType(item);
          activeSubView = "mine";
          activeTag = t;
          closeDetail();
          render();
        });
        tagsWrap.appendChild(tagEl);
      }

      const summaryEl = document.getElementById("detailSummary");
      if (item.summary) {
        summaryEl.textContent = item.summary;
        summaryEl.classList.remove("empty");
      } else {
        summaryEl.textContent = "暂无剧情简介。";
        summaryEl.classList.add("empty");
      }

      document.getElementById("detailNoteSection").classList.remove("hidden");
      const noteEl = document.getElementById("detailNote");
      noteEl.textContent = item.note || "暂无短评（点击此处快速记录）";
      noteEl.classList.toggle("empty", !item.note);
      setDetailNoteEditMode(false, item);

      document.getElementById("detailEnrichBtn").classList.remove("hidden");
      document.getElementById("detailPlayNowBtn").classList.remove("hidden");
      refreshDetailPlayBtn(item.id, item.title);
      document.getElementById("detailCollectWantBtn").classList.add("hidden");
      document.getElementById("detailCollectWatchBtn").classList.add("hidden");
      document.getElementById("detailGoSavedBtn").classList.add("hidden");
      document.getElementById("detailEditBtn").classList.remove("hidden");

      const extLink = document.getElementById("detailExtLink");
      if (item.tmdbId) {
        const tKind = item.tmdbType || (getItemMediaType(item) === "movie" ? "movie" : "tv");
        extLink.href = "https://www.themoviedb.org/" + encodeURIComponent(tKind) + "/" + encodeURIComponent(String(item.tmdbId));
        extLink.textContent = "在 TMDB 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else if (item.imdbId) {
        extLink.href = "https://www.imdb.com/title/" + encodeURIComponent(item.imdbId) + "/";
        extLink.textContent = "在 IMDb 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else if (item.doubanId) {
        extLink.href = "https://movie.douban.com/subject/" + encodeURIComponent(item.doubanId) + "/";
        extLink.textContent = "在豆瓣查看条目 ↗";
        extLink.classList.remove("hidden");
      } else if (item.bgmId) {
        extLink.href = "https://bgm.tv/subject/" + encodeURIComponent(String(item.bgmId));
        extLink.textContent = "在 Bangumi 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else {
        extLink.removeAttribute("href");
        extLink.classList.add("hidden");
      }
    }

    function renderDiscoverDetail(baseItem, detail = null, loading = false) {
      const merged = detail ? { ...baseItem, ...detail } : baseItem;
      const gradient = pickGradient(merged.title || "");
      const banner = document.getElementById("detailBanner");
      const bannerImg = document.getElementById("detailBannerImg");
      const displayCover = toDisplayCover(merged.cover);
      banner.style.background = gradient;
      if (displayCover) {
        bannerImg.src = displayCover;
        bannerImg.classList.remove("hidden");
      } else {
        bannerImg.removeAttribute("src");
        bannerImg.classList.add("hidden");
      }

      fillPosterElement(document.getElementById("detailPoster"), merged, gradient);
      document.getElementById("detailTitle").textContent = merged.title;

      const origEl = document.getElementById("detailOrig");
      origEl.textContent = merged.originalTitle || (detail ? "" : merged.subtitle || "");
      origEl.classList.toggle("hidden", !origEl.textContent);

      const creditsEl = document.getElementById("detailCredits");
      const credits = [
        merged.directors ? "导演：" + merged.directors : "",
        merged.actors ? "主演：" + merged.actors : "",
      ]
        .filter(Boolean)
        .join(" · ");
      creditsEl.textContent = credits;
      creditsEl.classList.toggle("hidden", !credits);

      const badges = document.getElementById("detailBadges");
      badges.innerHTML = "";

      const typePill = document.createElement("span");
      typePill.className = "meta-pill";
      typePill.textContent = merged.mediaType === "anime" ? "动漫" : merged.mediaType === "tv" ? "电视剧" : "电影";
      badges.appendChild(typePill);

      if (merged.airDate) {
        const b = document.createElement("span");
        b.className = "meta-pill";
        b.textContent = (merged.mediaType === "movie" ? "上映 " : "首播 ") + merged.airDate;
        badges.appendChild(b);
      }
      if ((merged.episodesCount || merged.eps) && merged.mediaType !== "movie") {
        const b = document.createElement("span");
        b.className = "meta-pill";
        b.textContent = "共 " + (merged.episodesCount || merged.eps) + " 集";
        badges.appendChild(b);
      }
      if (merged.studio) {
        const b = document.createElement("span");
        b.className = "meta-pill";
        b.textContent = merged.studio;
        badges.appendChild(b);
      }
      if (merged.score) {
        const b = document.createElement("span");
        const pillCls = merged.source === "tmdb" ? "tmdb" : merged.source === "cinemeta" ? "douban" : "bgm";
        const scorePrefix = merged.source === "tmdb" ? "TMDB ★ " : merged.source === "cinemeta" ? "IMDb ★ " : "BGM ★ ";
        b.className = "meta-pill " + pillCls;
        b.textContent =
          scorePrefix +
          merged.score +
          (merged.rank ? " (#" + merged.rank + ")" : "");
        badges.appendChild(b);
      }

      document.getElementById("detailQuickRating").classList.add("hidden");
      document.getElementById("detailProgress").classList.add("hidden");
      document.getElementById("detailNoteSection").classList.add("hidden");
      document.getElementById("detailEnrichBtn").classList.add("hidden");
      document.getElementById("detailPlayNowBtn").classList.remove("hidden");
      refreshDetailPlayBtn(getDiscoverKey(merged) || merged.title, merged.title);
      document.getElementById("detailEditBtn").classList.add("hidden");

      const tagsWrap = document.getElementById("detailTags");
      tagsWrap.innerHTML = "";
      for (const t of (merged.genres && merged.genres.length ? merged.genres : merged.tags) || []) {
        const tagEl = document.createElement("span");
        tagEl.className = "tag";
        tagEl.textContent = t;
        tagsWrap.appendChild(tagEl);
      }

      const summaryEl = document.getElementById("detailSummary");
      const waitingChinese = loading && merged.source === "cinemeta" && !/[\\u4e00-\\u9fa5]/.test(merged.summary || "");
      if (merged.summary && !waitingChinese) {
        summaryEl.textContent = merged.summary;
        summaryEl.classList.remove("empty");
      } else {
        summaryEl.textContent = loading ? "正在加载中文剧情简介与演职员信息..." : "暂无剧情简介";
        summaryEl.classList.add("empty");
      }

      const saved = findSavedMatch(merged.bgmId, merged.title, merged.mediaType, merged.tmdbId);
      document.getElementById("detailCollectWantBtn").classList.toggle("hidden", Boolean(saved));
      document.getElementById("detailCollectWatchBtn").classList.toggle("hidden", Boolean(saved) || merged.mediaType === "movie");
      const goBtn = document.getElementById("detailGoSavedBtn");
      goBtn.classList.toggle("hidden", !saved);
      if (saved) {
        goBtn.textContent = "✓ 已在清单（" + saved.status + "）· 去查看";
      }

      const extLink = document.getElementById("detailExtLink");
      if (merged.url) {
        extLink.href = merged.url;
        extLink.textContent =
          merged.source === "tmdb"
            ? "在 TMDB 查看条目 ↗"
            : merged.source === "cinemeta"
              ? "在 IMDb 查看条目 ↗"
              : "在 Bangumi 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else if (merged.tmdbId) {
        const tKind = merged.tmdbType || (merged.mediaType === "movie" ? "movie" : "tv");
        extLink.href = "https://www.themoviedb.org/" + encodeURIComponent(tKind) + "/" + encodeURIComponent(String(merged.tmdbId));
        extLink.textContent = "在 TMDB 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else if (merged.bgmId) {
        extLink.href = "https://bgm.tv/subject/" + encodeURIComponent(String(merged.bgmId));
        extLink.textContent = "在 Bangumi 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else {
        extLink.removeAttribute("href");
        extLink.classList.add("hidden");
      }
    }

    async function enrichOne(id, force = false) {
      const data = await api("/api/anime/" + encodeURIComponent(id) + "/enrich", {
        method: "POST",
        body: JSON.stringify({ force }),
      });
      const idx = allItems.findIndex((x) => x.id === id);
      if (idx !== -1) allItems[idx] = data.item;
      markRankingsDirty();
      render();
      if (activeDetailMode === "saved" && activeDetailId === id) {
        renderSavedDetail(data.item);
      }
      return data.item;
    }

    // ======================================================================
    // 播放模块：第三方采集站搜索 + hls.js 播放
    // ======================================================================
    const playSearchInflight = new Map(); // kw -> Promise
    const playSearchCache = new Map(); // kw -> payload
    let hlsLoaderPromise = null;

    function loadHlsLib() {
      if (window.Hls) return Promise.resolve(window.Hls);
      if (hlsLoaderPromise) return hlsLoaderPromise;
      hlsLoaderPromise = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js";
        s.async = true;
        s.onload = () => (window.Hls ? resolve(window.Hls) : reject(new Error("hls.js 加载失败")));
        s.onerror = () => reject(new Error("hls.js 加载失败，请检查网络"));
        document.head.appendChild(s);
      });
      return hlsLoaderPromise;
    }

    function playPosterButton(extraClass = "") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "poster-play-btn" + (extraClass ? " " + extraClass : "");
      btn.setAttribute("aria-label", "播放");
      btn.title = "播放";
      btn.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.54.84l10.28-6.86a1 1 0 0 0 0-1.68L9.54 4.3A1 1 0 0 0 8 5.14z"/></svg>';
      return btn;
    }

    async function searchPlay(keyword, refresh = false) {
      const kw = String(keyword || "").trim();
      if (!kw) return { keyword: "", results: [], errors: [] };
      const cacheKey = kw.toLowerCase();
      if (!refresh && playSearchCache.has(cacheKey)) return playSearchCache.get(cacheKey);
      if (playSearchInflight.has(cacheKey)) return playSearchInflight.get(cacheKey);
      const p = api(
        "/api/play/search?kw=" + encodeURIComponent(kw) + (refresh ? "&refresh=1" : "")
      )
        .then((data) => {
          const payload = { results: [], errors: [], ...data };
          playSearchCache.set(cacheKey, payload);
          return payload;
        })
        .finally(() => playSearchInflight.delete(cacheKey));
      playSearchInflight.set(cacheKey, p);
      return p;
    }

    // 从标题里剥掉「第X季」「剧场版」等噪音，用于提高采集站命中率
    // 注意：本文件整体是一个模板字符串，正则里的反斜杠必须写成双份。
    function playSearchKeyword(title) {
      return String(title || "")
        .replace(/[（(【\\[][^）)】\\]]*[）)】\\]]/g, " ")
        .replace(/\\s*第\\s*[0-9一二三四五六七八九十]+\\s*[季期部]\\s*/g, " ")
        .replace(/\\s*(剧场版|电影版|TV版|特别篇|总集篇|OVA|OAD)\\s*/gi, " ")
        .replace(/\\s+/g, " ")
        .trim();
    }

    /* ================= 播放核心（详情内嵌播放器） ================= */

    // 源开关一变就换命名空间，旧缓存自然失效（与后端 PLAY_SOURCES_VERSION 保持同值）
    const PLAY_CACHE_VERSION = "v2";
    const PLAY_CACHE_PREFIX = "anime_play_cache_" + PLAY_CACHE_VERSION + ":";
    const PLAY_PROGRESS_LS = "anime_play_progress_v1";
    const PLAY_SEEN_PREFIX = "anime_ep_seen_v1:";

    let playSession = null; // { key, title, mediaType, results, srcIndex, epIndex, eps }
    let hlsInstance = null;
    let onPlayFatal = null; // 致命错误的兜底回调（自动切源 / 连播）
    let playSearchSeq = 0; // 防止旧请求覆盖新会话
    let progressSaveTimer = null;
    let remoteProgressSyncTimer = null;

    /* ---------- 本地进度（含秒级断点） ---------- */

    function readLocalProgress() {
      try {
        const raw = JSON.parse(localStorage.getItem(PLAY_PROGRESS_LS) || "{}");
        return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
      } catch {
        return {};
      }
    }

    function writeLocalProgress(map) {
      try {
        localStorage.setItem(PLAY_PROGRESS_LS, JSON.stringify(map));
      } catch {}
    }

    function getLocalProgress(key) {
      if (!key) return null;
      const rec = readLocalProgress()[key];
      return rec && typeof rec === "object" ? rec : null;
    }

    function saveLocalProgress(patch) {
      if (!playSession || !playSession.key) return;
      const map = readLocalProgress();
      const prev = map[playSession.key] || {};
      map[playSession.key] = { ...prev, ...patch, title: playSession.title, updatedAt: Date.now() };
      // 只保留最近 120 条，防 localStorage 膨胀
      const keys = Object.keys(map);
      if (keys.length > 120) {
        keys
          .sort((a, b) => Number(map[b].updatedAt || 0) - Number(map[a].updatedAt || 0))
          .slice(120)
          .forEach((k) => delete map[k]);
      }
      writeLocalProgress(map);
    }

    // 服务端只存精简记录（用于跨设备「上次看到第几集」）
    // opts.position / opts.duration 可显式覆盖（切集瞬间 video 还停留在上一集的秒数）
    function pushProgressToServer(opts = {}) {
      if (!currentUser || !playSession || !playSession.key) return;
      const cur = playSession.results[playSession.srcIndex];
      const ep = playSession.eps[playSession.epIndex];
      if (!cur || !ep) return;
      const video = document.getElementById("dplayerVideo");
      const position = typeof opts.position === "number"
        ? opts.position
        : video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const duration = typeof opts.duration === "number"
        ? opts.duration
        : video && Number.isFinite(video.duration) ? video.duration : 0;
      const payload = {
        key: playSession.key,
        title: playSession.title,
        mediaType: playSession.mediaType || "anime",
        source: cur.source,
        sourceName: cur.sourceName,
        sourceTitle: cur.title,
        epIndex: playSession.epIndex,
        epLabel: ep.label,
        position: position,
        duration: duration,
      };
      clearTimeout(remoteProgressSyncTimer);
      const fire = () => {
        api("/api/play/progress", { method: "PUT", body: JSON.stringify(payload) })
          .then((data) => {
            if (data && data.record) remoteProgressCache[playSession ? playSession.key : payload.key] = data.record;
          })
          .catch(() => {});
      };
      // 逻辑动作（切集 / 关闭）立即同步，播放中拖动则节流
      if (opts.immediate) fire();
      else remoteProgressSyncTimer = setTimeout(fire, 4000);
    }

    let remoteProgressCache = {}; // key -> record（当前会话内的服务端记录镜像）

    async function loadRemoteProgress(force = false) {
      if (!currentUser) {
        remoteProgressCache = {};
        return {};
      }
      if (!force && remoteProgressLoaded) return remoteProgressCache;
      remoteProgressLoaded = true;
      try {
        const data = await api("/api/play/progress");
        remoteProgressCache = data && data.items ? data.items : {};
      } catch {
        remoteProgressCache = {};
      }
      return remoteProgressCache;
    }
    let remoteProgressLoaded = false;

    /** 合并本地（有秒数）与服务端（跨设备）记录 */
    function resolveProgress(key, title) {
      const local = getLocalProgress(key);
      const remote = remoteProgressCache[key];
      if (local && remote) {
        return Number(local.updatedAt || 0) > Date.parse(remote.updatedAt || 0) ? local : { ...remote, updatedAt: Date.parse(remote.updatedAt || 0) || 0 };
      }
      if (local) return local;
      if (remote) return { ...remote, updatedAt: Date.parse(remote.updatedAt || 0) || 0 };
      // 退化为按标题匹配（列表里改过标题时仍能续上）
      const hit = Object.values({ ...remoteProgressCache, ...readLocalProgress() }).find(
        (r) => r && r.title && title && r.title === title
      );
      return hit || null;
    }

    /* ---------- 已看集数标记 ---------- */

    function readSeenEps(key) {
      if (!key) return new Set();
      try {
        const raw = JSON.parse(localStorage.getItem(PLAY_SEEN_PREFIX + key) || "[]");
        return new Set(Array.isArray(raw) ? raw.map(String) : []);
      } catch {
        return new Set();
      }
    }

    function markSeenEp(key, fingerprint) {
      if (!key || !fingerprint) return;
      const seen = readSeenEps(key);
      if (seen.has(fingerprint)) return;
      seen.add(fingerprint);
      try {
        localStorage.setItem(PLAY_SEEN_PREFIX + key, JSON.stringify([...seen].slice(-400)));
      } catch {}
    }

    /* ---------- 搜索缓存（sessionStorage，刷新后仍可秒开） ---------- */

    // 已下线片源：source 键名 + URL 域名，命中任一即视为脏缓存丢弃
    const DEAD_SOURCE_KEYS = ["bdzy"];
    const DEAD_SOURCE_HOSTS = ["bdzybf22.com"];

    function cacheEntryIsStale(obj) {
      const results = (obj && obj.results) || [];
      return results.some((r) => {
        if (DEAD_SOURCE_KEYS.includes(String(r.source || ""))) return true;
        let urls = [];
        try { urls = flattenEps(r).map((e) => String(e.url || "")); } catch { return false; }
        return urls.some((u) => DEAD_SOURCE_HOSTS.some((h) => u.includes(h)));
      });
    }

    function readSearchCache(kw) {
      try {
        const raw = sessionStorage.getItem(PLAY_CACHE_PREFIX + kw.toLowerCase());
        if (!raw) return null;
        const obj = JSON.parse(raw);
        if (!obj || !Array.isArray(obj.results)) return null;
        if (Date.now() - Number(obj.ts || 0) > 30 * 60 * 1000) return null;
        // 老版本缓存里可能还留着已下线片源，直接作废重新搜
        if (cacheEntryIsStale(obj)) return null;
        return obj;
      } catch {
        return null;
      }
    }

    function writeSearchCache(kw, payload) {
      try {
        sessionStorage.setItem(
          PLAY_CACHE_PREFIX + kw.toLowerCase(),
          JSON.stringify({ ts: Date.now(), results: payload.results || [], errors: payload.errors || [] })
        );
      } catch {}
    }

    /* ---------- 工具 ---------- */

    function flattenEps(source) {
      const out = [];
      (source?.groups || []).forEach((eps, gi) => {
        eps.forEach((ep) => out.push({ ...ep, group: gi }));
      });
      return out;
    }

    function epFingerprint(source, ep) {
      return (source?.source || "") + "|" + (ep?.url || "");
    }

    /** 已看的稳定标识：优先用集数序号，退化为下标（跨线路可复用） */
    function seenKeyOf(ep, idx) {
      const n = epOrder(ep?.label);
      return n > 0 ? "e" + n : "i" + idx;
    }

    /** 从「第12集 / 12 / EP12 / 第十二集」里抽出集数序号，用于跨线路对齐 */
    function epOrder(label) {
      const s = String(label || "");
      const m = s.match(/[0-9]+/);
      if (m) return parseInt(m[0], 10);
      // 中文数字兜底
      const cn = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
      const cm = s.match(/第([一二三四五六七八九十]+)[集话期]/);
      if (cm) {
        const t = cm[1];
        if (t.length === 1) return cn[t] || 0;
        if (t.length === 2 && t[0] === "十") return 10 + (cn[t[1]] || 0);
        if (t.length === 2 && t[1] === "十") return (cn[t[0]] || 0) * 10;
        if (t.length === 3 && t[1] === "十") return (cn[t[0]] || 0) * 10 + (cn[t[2]] || 0);
      }
      return 0;
    }

    function formatDuration(sec) {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const ss = s % 60;
      const pad = (n) => String(n).padStart(2, "0");
      return h > 0 ? h + ":" + pad(m) + ":" + pad(ss) : m + ":" + pad(ss);
    }

    function destroyPlayer() {
      onPlayFatal = null;
      if (hlsInstance) {
        try { hlsInstance.destroy(); } catch {}
        hlsInstance = null;
      }
      const v = document.getElementById("dplayerVideo");
      if (v) {
        try { v.pause(); } catch {}
        v.removeAttribute("src");
        v.load();
      }
    }

    function setOverlay(text, isError = false, showSpinner = true) {
      const ov = document.getElementById("dplayerOverlay");
      const spinner = ov.querySelector(".dplayer-spinner");
      document.getElementById("dplayerOverlayText").textContent = text;
      ov.classList.toggle("is-error", Boolean(isError));
      ov.classList.remove("hidden");
      if (spinner) spinner.style.display = showSpinner && !isError ? "" : "none";
    }

    function hideOverlay() {
      document.getElementById("dplayerOverlay").classList.add("hidden");
    }

    function setFsHead(title, sub) {
      document.getElementById("dplayerFsTitle").textContent = title || "";
      document.getElementById("dplayerFsSub").textContent = sub || "";
    }

    /* ---------- 底层播放 ---------- */

    async function playUrl(url, title, subLabel, fatalHandler = null, startAt = 0) {
      const video = document.getElementById("dplayerVideo");
      const tip = document.getElementById("dplayerTip");
      tip.textContent = "";
      tip.classList.remove("error");
      setFsHead(title, subLabel);
      setOverlay("正在加载视频…", false, true);

      destroyPlayer();
      onPlayFatal = fatalHandler;
      const isM3u8 = /\\.m3u8(\\?|$)/i.test(url);
      const seekTo = Number(startAt) || 0;

      const attachSeek = () => {
        if (seekTo > 3) {
          try { video.currentTime = seekTo; } catch {}
        }
      };

      video.addEventListener("loadedmetadata", attachSeek, { once: true });

      if (isM3u8) {
        try {
          const Hls = await loadHlsLib();
          if (Hls.isSupported()) {
            hlsInstance = new Hls({
              enableWorker: true,
              lowLatencyMode: false,
              maxBufferLength: 30,
              manifestLoadingTimeOut: 12000,
              manifestLoadingMaxRetry: 1,
            });
            hlsInstance.loadSource(url);
            hlsInstance.attachMedia(video);
            hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
              setOverlay("正在缓冲…", false, true);
            });
            hlsInstance.on(Hls.Events.ERROR, (_evt, data) => {
              if (!data?.fatal) return;
              const detail = data.details || "无法加载";
              const isNetErr = /manifest|level|frag|timeout/i.test(detail);
              if (isNetErr && typeof onPlayFatal === "function") {
                const fn = onPlayFatal;
                onPlayFatal = null;
                fn(detail);
              } else {
                setOverlay("该线路播放失败（" + detail + "）", true, false);
                tip.textContent = "可以换一个线路或剧集再试。";
                tip.classList.add("error");
              }
            });
          } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
            video.src = url; // Safari 原生 HLS
          } else {
            setOverlay("当前浏览器不支持 HLS 播放", true, false);
            return;
          }
        } catch (err) {
          setOverlay(err.message, true, false);
          return;
        }
      } else {
        video.src = url;
      }

      try {
        await video.play();
      } catch {
        // 自动播放被拦截时保留遮罩以外的控件，用户点一下即播
      }
    }

    /* ---------- 渲染：线路 / 剧集 / 续播条 ---------- */

    function renderSourceTabs() {
      const box = document.getElementById("dplayerSources");
      box.innerHTML = "";
      if (!playSession) return;
      const seenLabel = new Set();
      playSession.results.forEach((r, i) => {
        const label = r.sourceName + (r.year ? " " + r.year : "");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "dplayer-source" + (i === playSession.srcIndex ? " active" : "");
        btn.textContent = seenLabel.has(label) ? r.sourceName : label;
        if (seenLabel.has(label)) {
          const badge = document.createElement("span");
          badge.className = "dplayer-source-badge";
          badge.textContent = r.year || "备";
          btn.appendChild(badge);
        }
        seenLabel.add(label);
        const count = flattenEps(r).length;
        btn.title = r.title + (r.remarks ? " · " + r.remarks : "") + " · " + count + " 集";
        btn.addEventListener("click", () => switchSource(i));
        box.appendChild(btn);
      });
    }

    function renderEpisodeGrid() {
      const box = document.getElementById("dplayerEps");
      const countEl = document.getElementById("dplayerEpCount");
      box.innerHTML = "";
      if (!playSession) return;
      const cur = playSession.results[playSession.srcIndex];
      playSession.eps = flattenEps(cur);
      if (countEl) countEl.textContent = playSession.eps.length ? "共 " + playSession.eps.length + " 集" : "";
      const seen = readSeenEps(playSession.key);

      playSession.eps.forEach((ep, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        const isActive = idx === playSession.epIndex;
        const isSeen = seen.has(seenKeyOf(ep, idx));
        btn.className = "dplayer-ep" + (isActive ? " active" : "") + (isSeen && !isActive ? " seen" : "");
        btn.textContent = ep.label || "第 " + (idx + 1) + " 集";
        btn.title = (ep.label || "") + (isSeen ? "（已看过）" : "");
        btn.addEventListener("click", () => pickEpisode(idx));
        box.appendChild(btn);
      });

      // 让当前集滚动到可视区
      const active = box.querySelector(".dplayer-ep.active");
      if (active && typeof active.scrollIntoView === "function") {
        try { active.scrollIntoView({ block: "nearest" }); } catch {}
      }
    }

    function renderResumeBar() {
      const bar = document.getElementById("dplayerResume");
      if (!playSession) {
        bar.classList.add("hidden");
        return;
      }
      const rec = resolveProgress(playSession.key, playSession.title);
      if (!rec || !rec.epLabel) {
        bar.classList.add("hidden");
        return;
      }
      // 只有当「上次记录」与当前正在播放的集数不同，才提示续播
      const curEp = playSession.eps[playSession.epIndex];
      const sameEp =
        curEp && rec.epLabel && (curEp.label === rec.epLabel || epOrder(curEp.label) === epOrder(rec.epLabel));
      // 已经在播这一集时，续播条没有意义（进度条本身就是续播）；切集后才提示
      if (sameEp) {
        bar.classList.add("hidden");
        return;
      }
      document.getElementById("dplayerResumeLabel").textContent = rec.epLabel;
      const tEl = document.getElementById("dplayerResumeTime");
      const pos = Number(rec.position || 0);
      tEl.textContent = pos > 3 ? "（" + formatDuration(pos) + "）" : "";
      bar.classList.remove("hidden");
      bar.dataset.resumeIndex = String(Number(rec.epIndex) || 0);
      bar.dataset.resumePosition = String(pos);
      bar.dataset.resumeSource = rec.source || "";
    }

    /* ---------- 会话控制 ---------- */

    function switchSource(idx, opts = {}) {
      if (!playSession) return;
      if (idx < 0 || idx >= playSession.results.length) return;
      // 记住切换前的集数标签，尽量在新线路里定位到同一集
      const prevEp = playSession.eps[playSession.epIndex];
      const prevLabel = opts.keepEpisode === false ? "" : prevEp?.label || "";
      const prevIndex = playSession.epIndex;
      playSession.srcIndex = idx;
      playSession.triedSources = new Set(playSession.triedSources || []);
      renderSourceTabs();

      // 先刷新集数（renderEpisodeGrid 会重建 playSession.eps）
      playSession.epIndex = 0;
      renderEpisodeGrid();

      let startEp = 0;
      if (prevLabel) {
        // 先按标签精确匹配，再按集数序号对齐（「第1集」↔「第01集」）
        let hit = playSession.eps.findIndex((e) => e.label === prevLabel);
        if (hit < 0) {
          const n = epOrder(prevLabel);
          if (n > 0) hit = playSession.eps.findIndex((e) => epOrder(e.label) === n);
        }
        if (hit < 0) hit = Math.min(prevIndex, playSession.eps.length - 1);
        startEp = Math.max(0, hit);
      }
      if (typeof opts.epIndex === "number") startEp = opts.epIndex;
      startEp = Math.min(Math.max(0, startEp), playSession.eps.length - 1);
      pickEpisode(startEp, { startAt: opts.startAt || 0 });
    }

    function pickEpisode(flatIdx, opts = {}) {
      if (!playSession) return;
      const cur = playSession.results[playSession.srcIndex];
      const ep = playSession.eps[flatIdx];
      if (!ep) return;
      playSession.epIndex = flatIdx;
      // 选集即视为已观看过（不依赖视频是否成功出画面）
      markSeenEp(playSession.key, seenKeyOf(ep, flatIdx));

      const sub = cur.sourceName + " · " + ep.label;
      const startAt = Number(opts.startAt) || 0;
      // 先落盘再渲染：续播条与底部按钮都读这份记录，顺序反了会显示上一集
      saveLocalProgress({
        epIndex: flatIdx,
        epLabel: ep.label,
        source: cur.source,
        sourceName: cur.sourceName,
        position: startAt,
        duration: 0,
      });
      // 切集属于逻辑动作，立即把「看到第几集」同步到服务端（跨设备生效）。
      // 必须显式传 position，否则会把上一集残留的 currentTime 写到新集上。
      pushProgressToServer({ immediate: true, position: startAt, duration: 0 });

      renderEpisodeGrid();
      renderResumeBar();
      refreshDetailPlayBtn(playSession.key, playSession.title);

      playUrl(ep.url, playSession.title, sub, (detail) => {
        // 当前线路不可用：自动找个没试过的源
        const tried = playSession.triedSources || (playSession.triedSources = new Set());
        tried.add(playSession.srcIndex);
        const total = playSession.results.length;
        if (tried.size >= total) {
          setOverlay("所有片源都无法播放", true, false);
          const tip = document.getElementById("dplayerTip");
          tip.textContent = "该片暂时没有可用的播放资源（" + detail + "），可稍后再试或换一部。";
          tip.classList.add("error");
          return;
        }
        let next = -1;
        for (let i = 1; i <= total; i++) {
          const cand = (playSession.srcIndex + i) % total;
          if (!tried.has(cand)) { next = cand; break; }
        }
        const tip = document.getElementById("dplayerTip");
        tip.textContent = cur.sourceName + " 线路不可用，正在自动切换到下一个片源…";
        setOverlay("线路不可用，正在切换片源…", false, true);
        switchSource(next < 0 ? 0 : next);
      }, startAt);
    }

    /** 连播下一集 */
    function playNextEpisode() {
      if (!playSession) return false;
      const next = playSession.epIndex + 1;
      if (next >= playSession.eps.length) return false;
      const tip = document.getElementById("dplayerTip");
      tip.textContent = "正在连播下一集…";
      pickEpisode(next);
      return true;
    }

    /**
     * 统一拦截：播放 / 排行 / 片单均仅限登录用户
     * @returns {boolean} true 表示已拦截（需要登录）
     */
    function requireLogin(actionHint = "该功能") {
      if (currentUser) return false;
      showToast("请先登录或注册后再" + actionHint);
      openAuthModal("login");
      return true;
    }

    /** 让「立即播放」按钮与底部续播提示反映观看记录 */
    function refreshDetailPlayBtn(key, title) {
      const btn = document.getElementById("detailPlayNowBtn");
      const hint = document.getElementById("detailResumeHint");
      const hintText = document.getElementById("detailResumeText");
      if (!btn) return;
      const label = btn.querySelector("span");
      const rec = resolveProgress(key, title);
      const has = rec && (rec.epLabel || Number(rec.position) > 3);
      // 播放器已展开且正在播这一集时，按钮与胶囊都是冗余信息，收起提示
      const playerOpen = !document.getElementById("detailPlayer").classList.contains("hidden");
      const curEp = playSession && playSession.key === key ? playSession.eps[playSession.epIndex] : null;
      const playingThisEp =
        !!(playerOpen && curEp && rec && rec.epLabel &&
          (curEp.label === rec.epLabel || epOrder(curEp.label) === epOrder(rec.epLabel)));
      if (has) {
        const pos = Number(rec.position) || 0;
        const where = rec.epLabel || "上次进度";
        if (label) label.textContent = "继续播放";
        btn.title = "从上次的进度继续观看";
        if (hint && hintText) {
          hintText.textContent = "上次看到 " + where + (pos > 3 ? " · " + formatDuration(pos) : "");
          hint.classList.toggle("hidden", playingThisEp);
        }
      } else {
        if (label) label.textContent = "开始播放";
        btn.title = "搜索片源并开始播放";
        if (hint) hint.classList.add("hidden");
      }
    }

    /** 发现榜单卡片：打开详情后立即开始播放 */
    async function playFromDiscoverCard(item) {
      if (requireLogin("使用播放功能")) return;
      await openDiscoverDetail(item);
      const meta = {
        title: item.title,
        key: getDiscoverKey(item) || item.title,
        mediaType: item.mediaType || "anime",
      };
      startPlayByTitle(meta.title, { key: meta.key, mediaType: meta.mediaType });
    }

    function openDetailPlayer() {
      const el = document.getElementById("detailPlayer");
      el.classList.remove("hidden");
      // 滚动到播放区，避免用户看不到
      requestAnimationFrame(() => {
        try { el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch {}
      });
    }

    function hideDetailPlayer() {
      document.getElementById("detailPlayer").classList.add("hidden");
    }

    /** 关闭播放区：停止播放并落盘进度 */
    function teardownPlayer() {
      const prevKey = playSession ? playSession.key : "";
      const prevTitle = playSession ? playSession.title : "";
      if (playSession) pushProgressToServer({ immediate: true });
      clearTimeout(progressSaveTimer);
      document.exitFullscreen?.().catch(() => {});
      destroyPlayer();
      hlsInstance = null;
      onPlayFatal = null;
      playSession = null;
      remoteProgressSyncTimer = null;
      const box = document.getElementById("dplayerEps");
      if (box) box.innerHTML = "";
      const src = document.getElementById("dplayerSources");
      if (src) src.innerHTML = "";
      const resume = document.getElementById("dplayerResume");
      if (resume) resume.classList.add("hidden");
      const tip = document.getElementById("dplayerTip");
      if (tip) { tip.textContent = ""; tip.classList.remove("error"); }
      hideOverlay();
      // 关闭后详情页的按钮/胶囊要反映刚存下的记录
      if (prevKey) refreshDetailPlayBtn(prevKey, prevTitle);
    }

    /** 播放器视频事件绑定（只绑一次） */
    let playerEventsBound = false;
    function bindPlayerEvents() {
      if (playerEventsBound) return;
      playerEventsBound = true;
      const video = document.getElementById("dplayerVideo");

      const onReady = () => {
        hideOverlay();
        // 记录本次已看
        if (playSession) {
          const cur = playSession.results[playSession.srcIndex];
          const ep = playSession.eps[playSession.epIndex];
          if (ep) markSeenEp(playSession.key, seenKeyOf(ep, playSession.epIndex));
          renderEpisodeGrid();
          // 起播瞬间的 currentTime 可能还是上一集残留的秒数，只写集标识与时长
          saveLocalProgress({
            duration: Number.isFinite(video.duration) ? video.duration : 0,
          });
        }
      };
      video.addEventListener("loadeddata", onReady);

      // 真正出画面就撤掉遮罩（playing / timeupdate 双保险，避免 waiting 卡住遮罩）
      const dismissOverlay = () => {
        if (video.readyState >= 2) hideOverlay();
      };
      video.addEventListener("playing", dismissOverlay);
      video.addEventListener("canplay", dismissOverlay);
      video.addEventListener("timeupdate", () => {
        if (video.currentTime > 0.15) dismissOverlay();
      });
      video.addEventListener("waiting", () => {
        // 只在确实还没出画面时提示缓冲
        if (video.readyState < 2) setOverlay("正在缓冲…", false, true);
      });

      video.addEventListener("timeupdate", () => {
        if (!playSession || !video.duration) return;
        saveLocalProgress({
          position: video.currentTime || 0,
          duration: Number.isFinite(video.duration) ? video.duration : 0,
        });
      });

      video.addEventListener("pause", () => {
        if (playSession) pushProgressToServer({ immediate: false });
      });

      video.addEventListener("ended", () => {
        if (!playSession) return;
        saveLocalProgress({ position: 0, duration: 0 });
        pushProgressToServer({ immediate: true });
        if (!playNextEpisode()) {
          const tip = document.getElementById("dplayerTip");
          tip.textContent = "已播放完整部剧集。";
          setOverlay("播放完毕", false, false);
        }
      });

      video.addEventListener("error", () => {
        if (!playSession) return;
        const tip = document.getElementById("dplayerTip");
        tip.textContent = "视频加载失败，请换一个线路或剧集。";
        tip.classList.add("error");
        setOverlay("视频加载失败", true, false);
      });

      // 每 15 秒把进度回写服务端（跨设备）
      setInterval(() => {
        if (!playSession) return;
        if (document.getElementById("dplayerVideo")?.paused) return;
        pushProgressToServer({ immediate: true });
      }, 15000);
    }

    /**
     * 统一入口：打开详情内嵌播放器
     * @param {string} title 片名
     * @param {object} opts { key, mediaType, preferSource, epIndex, startAt, skipResume }
     */
    async function startPlayByTitle(title, opts = {}) {
      if (requireLogin("使用播放功能")) return;
      const key = opts.key || title || "";
      const kw = playSearchKeyword(title) || title;
      if (!kw) {
        showToast("片名为空，无法搜索播放资源");
        return;
      }

      openDetailPlayer();
      bindPlayerEvents();

      const tip = document.getElementById("dplayerTip");
      const epsBox = document.getElementById("dplayerEps");
      const srcBox = document.getElementById("dplayerSources");
      epsBox.innerHTML = "";
      srcBox.innerHTML = "";
      tip.textContent = "";
      tip.classList.remove("error");
      document.getElementById("dplayerEpCount").textContent = "";
      document.getElementById("dplayerResume").classList.add("hidden");
      setFsHead(title, "正在搜索播放资源…");
      setOverlay("正在搜索播放资源…", false, true);

      const seq = ++playSearchSeq;

      // 已缓存则秒开
      let data = readSearchCache(kw);
      if (!data) {
        try {
          data = await searchPlay(kw);
          writeSearchCache(kw, data);
        } catch (err) {
          if (seq !== playSearchSeq) return;
          setOverlay("搜索播放资源失败", true, false);
          tip.textContent = err.message || "搜索失败，请稍后重试。";
          tip.classList.add("error");
          return;
        }
      }
      if (seq !== playSearchSeq) return; // 期间切了别的片子

      const results = (data.results || []).filter((r) => flattenEps(r).length > 0);
      if (results.length === 0) {
        setOverlay("没有找到可用片源", true, false);
        tip.textContent =
          "没有找到《" + title + "》的播放资源。" +
          (data.errors && data.errors.length ? "（" + data.errors.join("、") + " 暂时不可用）" : "") +
          " 可以试试去掉季数后缀，或换一部同类影片。";
        tip.classList.add("error");
        return;
      }

      playSession = {
        key,
        title,
        mediaType: opts.mediaType || "anime",
        results,
        srcIndex: 0,
        epIndex: 0,
        eps: [],
        triedSources: new Set(),
      };
      renderSourceTabs();
      renderEpisodeGrid();

      // 上次的线路优先
      // 跨设备场景：本地没有记录时，服务端记录可能还在路上，必须先等它回来，
      // 否则 resolveProgress 拿到 null 会从第 1 集重新开始。
      if (!opts.skipResume && currentUser && !remoteProgressLoaded) {
        await loadRemoteProgress();
        if (seq !== playSearchSeq) return;
      }
      const rec = opts.skipResume ? null : resolveProgress(key, title);
      let startSrc = 0;
      if (opts.preferSource) {
        const found = results.findIndex((r) => r.source + "|" + r.title === opts.preferSource);
        if (found >= 0) startSrc = found;
      } else if (rec && rec.source) {
        const found = results.findIndex((r) => r.source === rec.source);
        if (found >= 0) startSrc = found;
      }
      playSession.srcIndex = startSrc;
      renderSourceTabs();

      const startEp = typeof opts.epIndex === "number" ? opts.epIndex : rec ? Number(rec.epIndex) || 0 : 0;
      const startAt = typeof opts.startAt === "number" && opts.startAt > 0 ? opts.startAt : 0;

      renderEpisodeGrid();
      const safeEp = Math.min(Math.max(0, startEp), playSession.eps.length - 1);
      pickEpisode(safeEp, { startAt });
      renderResumeBar();
      // 起播后按钮文案应立刻变成「继续播放」，否则用户会以为记录没生效
      refreshDetailPlayBtn(key, title);
    }

    function openDetail(id) {
      const item = allItems.find((x) => x.id === id);
      if (!item) return;
      activeDetailMode = "saved";
      activeDetailId = id;
      activeDiscoverDetail = null;
      teardownPlayer();
      hideDetailPlayer();
      renderSavedDetail(item);
      detailBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      // 观看历程 + 系列关系（我的片单详情同样支持）
      resetDetailSidePanels();
      loadDetailHistory(item.id);
      if (item.bgmId) {
        loadSeriesRelations({ bgmId: item.bgmId, title: item.title });
      } else if (item.tmdbId) {
        loadSeriesRelations({
          tmdbId: item.tmdbId,
          tmdbType: item.tmdbType || (getItemMediaType(item) === "movie" ? "movie" : "tv"),
          title: item.title,
        });
      }
      // 远程记录返回后刷新按钮文案（跨设备打开详情时第一次读不到服务端数据）
      loadRemoteProgress().then(() => {
        if (activeDetailMode === "saved" && activeDetailId === id) {
          refreshDetailPlayBtn(item.id, item.title);
        }
      }).catch(() => {});
      if ((getItemMediaType(item) === "anime" || item.tmdbId) && (!item.cover || !item.summary)) {
        enrichOne(id, false).catch(() => {});
      }
    }

    async function openDiscoverDetail(item) {
      const key = getDiscoverKey(item);
      const mySeq = ++detailReqSeq;
      activeDetailMode = "discover";
      activeDetailId = null;
      activeDiscoverDetail = { base: item, detail: null };
      teardownPlayer();
      hideDetailPlayer();

      // 发现详情同样要显示续播状态：远程记录回来后刷新按钮文案
      const syncBtn = () => {
        if (mySeq === detailReqSeq && activeDetailMode === "discover" && getDiscoverKey(activeDiscoverDetail?.base) === key) {
          refreshDetailPlayBtn(key || item.title, item.title);
        }
      };
      loadRemoteProgress().then(syncBtn).catch(() => {});

      // 观看历程（仅当已登录且已在个人清单时加载） + 系列关系（公开元数据，无论走缓存还是网络分支都要加载）
      resetDetailSidePanels();
      const savedForHistory = currentUser ? findSavedMatch(item.bgmId, item.title, item.mediaType, item.tmdbId) : null;
      if (savedForHistory) {
        loadDetailHistory(savedForHistory.id);
      }
      if (item.bgmId) {
        loadSeriesRelations({ bgmId: item.bgmId, title: item.title });
      } else if (item.tmdbId) {
        loadSeriesRelations({
          tmdbId: item.tmdbId,
          tmdbType: item.tmdbType || (item.mediaType === "movie" ? "movie" : "tv"),
          title: item.title,
        });
      }

      if (!key) {
        renderDiscoverDetail(item, null, false);
        detailBackdrop.classList.remove("hidden");
        syncBodyScrollLock();
        return;
      }
      const cacheId = item.mediaType + ":" + key;
      const cachedDetail = detailCache.get(cacheId);
      if (cachedDetail) {
        activeDiscoverDetail.detail = cachedDetail;
        renderDiscoverDetail(item, cachedDetail, false);
        detailBackdrop.classList.remove("hidden");
        syncBodyScrollLock();
        syncBtn();
        return;
      }
      renderDiscoverDetail(item, null, true);
      detailBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      syncBtn();

      try {
        const detail = await api(
          "/api/discover/detail?kind=" +
            encodeURIComponent(item.mediaType) +
            "&id=" +
            encodeURIComponent(key)
        );
        if (detail && detail.title) {
          detailCache.set(cacheId, detail);
        }
        if (mySeq === detailReqSeq && activeDetailMode === "discover" && getDiscoverKey(activeDiscoverDetail?.base) === key) {
          activeDiscoverDetail.detail = detail;
          renderDiscoverDetail(item, detail, false);
        }
      } catch {
        if (mySeq === detailReqSeq && activeDetailMode === "discover" && getDiscoverKey(activeDiscoverDetail?.base) === key) {
          renderDiscoverDetail(item, null, false);
        }
      }
    }

    function closeDetail() {
      isEditingDetailNote = false;
      activeDetailMode = null;
      activeDetailId = null;
      activeDiscoverDetail = null;
      // 关闭详情即结束播放会话，并落盘进度
      teardownPlayer();
      hideDetailPlayer();
      detailBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    function openModal(item = null) {
      const fallbackChannel = activeChannel === "movie" || activeChannel === "tv" ? activeChannel : "anime";
      const defaultType = item ? getItemMediaType(item) : fallbackChannel;
      const defaultTotal = item ? item.total ?? 12 : defaultType === "movie" ? 1 : 12;
      document.getElementById("modalTitle").textContent = item ? "编辑条目" : "新增条目";
      document.getElementById("itemId").value = item ? item.id : "";
      document.getElementById("fMediaType").value = defaultType;
      document.getElementById("fBgmId").value = item && item.bgmId ? String(item.bgmId) : "";
      document.getElementById("fBgmScore").value = item && item.bgmScore ? String(item.bgmScore) : "";
      document.getElementById("fBgmRank").value = item && item.bgmRank ? String(item.bgmRank) : "";
      document.getElementById("fDoubanId").value = item && item.doubanId ? item.doubanId : "";
      document.getElementById("fDoubanScore").value = item && item.doubanScore ? String(item.doubanScore) : "";
      document.getElementById("fTmdbId").value = item && item.tmdbId ? String(item.tmdbId) : "";
      document.getElementById("fTmdbType").value = item && item.tmdbType ? item.tmdbType : "";
      document.getElementById("fTmdbScore").value = item && item.tmdbScore ? String(item.tmdbScore) : "";
      document.getElementById("fTitle").value = item ? item.title : "";
      document.getElementById("fStatus").value = item ? item.status : "想看";
      document.getElementById("fRating").value = item && item.rating !== null ? String(item.rating) : "";
      document.getElementById("fWatched").value = item ? String(item.watched ?? 0) : "0";
      document.getElementById("fTotal").value = String(defaultTotal);
      document.getElementById("fTags").value = item ? (item.tags || []).join(", ") : "";
      document.getElementById("fAirDate").value = item ? item.airDate || "" : "";
      document.getElementById("fStudio").value = item ? item.studio || "" : "";
      document.getElementById("fOrigTitle").value = item ? item.originalTitle || "" : "";
      document.getElementById("fDirectors").value = item ? item.directors || "" : "";
      document.getElementById("fActors").value = item ? item.actors || "" : "";
      document.getElementById("fCover").value = item ? item.cover || "" : "";
      document.getElementById("fSummary").value = item ? item.summary || "" : "";
      document.getElementById("fNote").value = item ? item.note || "" : "";
      bgmResultsEl.innerHTML = "";
      bgmResultsEl.classList.add("hidden");
      modalBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      document.getElementById("fTitle").focus();
    }

    function closeModal() {
      modalBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    function downloadFile(filename, content, mime) {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }

    function exportMarkdown() {
      const channels = [
        { key: "anime", label: "动漫追番" },
        { key: "movie", label: "电影清单" },
        { key: "tv", label: "电视剧清单" },
      ];
      const groups = ["在追", "想看", "已看完", "搁置"];
      const lines = ["# 影视追番进度导出（" + new Date().toISOString().slice(0, 10) + "）", ""];
      for (const ch of channels) {
        const chItems = allItems.filter((x) => getItemMediaType(x) === ch.key);
        if (chItems.length === 0) continue;
        lines.push("## " + ch.label + " (" + chItems.length + ")", "");
        for (const g of groups) {
          const sub = chItems.filter((x) => x.status === g);
          if (sub.length === 0) continue;
          lines.push("### " + g + " (" + sub.length + ")");
          for (const x of sub) {
            const mark = g === "已看完" ? "x" : " ";
            const prog = x.total > 0 ? x.watched + "/" + x.total : x.watched + "/?";
            const rate = x.rating ? " ★" + x.rating : "";
            const note = x.note ? " — " + x.note : "";
            lines.push("- [" + mark + "] **" + x.title + "**（" + prog + rate + "）" + note);
          }
          lines.push("");
        }
      }
      downloadFile("影视追番进度清单.md", lines.join("\\n"), "text/markdown;charset=utf-8");
      showToast("已导出 Markdown");
    }

    async function handleAuthSuccess(user) {
      currentUser = user;
      syncAuthUI();
      closeAuthModal();
      const u = new URL(window.location.href);
      if (u.searchParams.has("invite")) {
        u.searchParams.delete("invite");
        window.history.replaceState({}, "", u.pathname + (u.search || "") + (u.hash || ""));
      }
      await loadList();
      syncUrlHash();
      if (activeDetailMode === "discover" && activeDiscoverDetail?.base) {
        renderDiscoverDetail(activeDiscoverDetail.base, activeDiscoverDetail.detail, false);
      }
      // 登录态下才允许拉排行；之前游客阶段已把缓存清空，这里补一次
      if (!rankingState.loaded) {
        loadRankings(false);
      }
    }

    document.getElementById("pwToggleBtn").addEventListener("click", () => {
      loginPassword.type = loginPassword.type === "password" ? "text" : "password";
    });
    openAuthBtn.addEventListener("click", () => openAuthModal("login"));
    document.getElementById("guestLoginBtn").addEventListener("click", () => openAuthModal("login"));
    document.getElementById("guestRegisterBtn").addEventListener("click", () => openAuthModal("register"));
    document.getElementById("tabLoginBtn").addEventListener("click", () => switchAuthTab("login"));
    document.getElementById("tabRegisterBtn").addEventListener("click", () => switchAuthTab("register"));
    document.getElementById("closeAuthX").addEventListener("click", closeAuthModal);
    authBackdrop.addEventListener("click", (e) => {
      if (e.target === authBackdrop) closeAuthModal();
    });

    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      loginError.textContent = "";
      const btn = document.getElementById("loginSubmitBtn");
      btn.disabled = true;
      btn.textContent = "登录中...";
      try {
        const data = await api("/api/login", {
          method: "POST",
          body: JSON.stringify({
            username: loginUsername.value.trim(),
            password: loginPassword.value,
          }),
        });
        loginPassword.value = "";
        await handleAuthSuccess(data.user);
        showToast("欢迎回来，" + (data.user?.username || "admin"));
      } catch (err) {
        loginError.textContent = err.message;
      } finally {
        btn.disabled = false;
        btn.textContent = "登录进入";
      }
    });

    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      regError.textContent = "";
      if (registrationMode === "closed") {
        regError.textContent = "当前已关闭新用户注册";
        return;
      }
      const uname = regUsername.value.trim();
      const pwd = regPassword.value;
      const pwd2 = regPasswordConfirm.value;
      if (pwd !== pwd2) {
        regError.textContent = "两次输入的密码不一致";
        return;
      }
      const btn = document.getElementById("regSubmitBtn");
      btn.disabled = true;
      btn.textContent = "注册中...";
      try {
        const data = await api("/api/register", {
          method: "POST",
          body: JSON.stringify({
            username: uname,
            password: pwd,
            inviteCode: regInviteCode.value.trim(),
          }),
        });
        regPassword.value = "";
        regPasswordConfirm.value = "";
        regInviteCode.value = "";
        activeSubView = "mine";
        await handleAuthSuccess(data.user);
        showToast("注册成功！欢迎加入，" + (data.user?.username || uname));
      } catch (err) {
        regError.textContent = err.message;
      } finally {
        btn.disabled = false;
        btn.textContent = "注册并进入";
      }
    });

    function parseHashRoute() {
      const raw = String(window.location.hash || "").replace(/^#/, "").trim().toLowerCase();
      if (!raw) return null;
      if (raw === "ranking") return { channel: "ranking", subView: "discover" };
      const [ch, sv] = raw.split("/");
      if (ch === "anime" || ch === "movie" || ch === "tv") {
        const subView = sv === "mine" ? "mine" : sv === "discover" ? "discover" : null;
        return { channel: ch, subView };
      }
      return null;
    }

    function syncUrlHash() {
      const nextHash =
        activeChannel === "ranking"
          ? "#ranking"
          : "#" + activeChannel + (activeSubView === "mine" && currentUser ? "/mine" : "");
      if (window.location.hash !== nextHash) {
        try {
          window.history.replaceState(
            null,
            "",
            window.location.pathname + window.location.search + nextHash
          );
        } catch {}
      }
    }

    function switchChannel(next, skipHashSync = false) {
      if (!next || next === activeChannel) return;
      // 站内排行：游客也可进入，但只看到登录引导页（数据由服务端拦截，不会下发）
      activeChannel = next;
      activeStatus = "全部";
      activeTag = "";
      if (next === "ranking") {
        if (!skipHashSync) syncUrlHash();
        render();
        if (!rankingState.loaded && !rankingState.loading) {
          loadRankings(false);
        }
        return;
      }
      activeSubView = !currentUser ? "discover" : (next === "anime" ? "mine" : "discover");
      if (!skipHashSync) syncUrlHash();
      render();
      if (activeSubView === "discover") {
        const st = discoverState[next];
        if (st.items.length === 0 && !st.loading) {
          loadDiscover(next, false, false);
        }
      }
    }

    let lastDockDragAt = 0;
    document.querySelectorAll("#channelTabs .channel-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchChannel(btn.dataset.channel));
    });
    document.querySelectorAll("#mobileDock .dock-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (Date.now() - lastDockDragAt < 250) return;
        switchChannel(btn.dataset.channel);
      });
    });

    (function initMobileDockSwipe() {
      const dock = document.getElementById("mobileDock");
      const thumb = document.getElementById("mobileDockThumb");
      if (!dock || !thumb) return;
      let drag = null;

      function resolveBtnIndex(clientX, btns) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < btns.length; i++) {
          const r = btns[i].getBoundingClientRect();
          const cx = r.left + r.width / 2;
          const d = Math.abs(clientX - cx);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        return bestIdx;
      }

      dock.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        const btns = Array.from(dock.querySelectorAll(".dock-btn"));
        if (btns.length === 0) return;
        const activeIdx = Math.max(0, btns.findIndex((b) => b.classList.contains("active")));
        drag = {
          pointerId: e.pointerId,
          startX: e.clientX,
          moved: false,
          captured: false,
          targetIdx: activeIdx,
          rect: dock.getBoundingClientRect(),
          btns,
        };
      });

      dock.addEventListener("pointermove", (e) => {
        if (!drag || e.pointerId !== drag.pointerId) return;
        if (!drag.moved) {
          if (Math.abs(e.clientX - drag.startX) < 6) return;
          drag.moved = true;
          dock.classList.add("dragging");
          try {
            dock.setPointerCapture(e.pointerId);
            drag.captured = true;
          } catch {}
        }
        const btns = drag.btns;
        const btnW = btns[0].offsetWidth;
        const minX = btns[0].offsetLeft;
        const maxX = btns[btns.length - 1].offsetLeft;
        const rawX = e.clientX - drag.rect.left - btnW / 2;
        const x = Math.max(minX, Math.min(maxX, rawX));
        thumb.style.width = btnW + "px";
        thumb.style.transform = "translateX(" + x.toFixed(1) + "px) scale(1.03)";

        const nextIdx = resolveBtnIndex(e.clientX, btns);
        if (nextIdx !== drag.targetIdx) {
          drag.targetIdx = nextIdx;
          if (navigator.vibrate) {
            try { navigator.vibrate(8); } catch {}
          }
        }
        for (let i = 0; i < btns.length; i++) {
          btns[i].classList.toggle("drag-target", i === drag.targetIdx);
        }
      });

      function finishDrag(e) {
        if (!drag || e.pointerId !== drag.pointerId) return;
        const cur = drag;
        drag = null;
        if (cur.captured) {
          try { dock.releasePointerCapture(e.pointerId); } catch {}
        }
        dock.classList.remove("dragging");
        cur.btns.forEach((b) => b.classList.remove("drag-target"));
        if (!cur.moved) return;
        lastDockDragAt = Date.now();
        const targetBtn = cur.btns[cur.targetIdx];
        if (targetBtn && targetBtn.dataset.channel && targetBtn.dataset.channel !== activeChannel) {
          switchChannel(targetBtn.dataset.channel);
        } else {
          syncMobileDockThumb();
        }
      }

      dock.addEventListener("pointerup", finishDrag);
      dock.addEventListener("pointercancel", finishDrag);
      window.addEventListener("resize", debounce(() => syncMobileDockThumb(), 100));
    })();
    document.querySelectorAll("#channelTabs .channel-tab").forEach((btn) => {
      btn.addEventListener("mouseenter", () => {
        const ch = btn.dataset.channel;
        if (!ch || ch === activeChannel) return;
        if (ch === "ranking") {
          if (currentUser && !rankingState.loaded && !rankingState.loading) {
            loadRankings(false, true);
          }
          return;
        }
        if (CHANNEL_CATS[ch]) {
          const st = discoverState[ch];
          const col = activeDiscoverCol[ch];
          const cached = discoverCache.get(col);
          if ((!cached || Date.now() - cached.fetchedAt >= 300000) && st && st.items.length === 0 && !st.loading) {
            loadDiscover(ch, false, false, true);
          }
        }
      });
    });

    document.querySelectorAll("#rankStatusTabs .filter-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextMode = btn.dataset.rankMode;
        if (!nextMode || nextMode === activeRankMode) return;
        activeRankMode = nextMode;
        renderSummary();
        renderRankingPanel();
      });
    });
    document.querySelectorAll("#rankTypeTabs .filter-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextType = btn.dataset.rankType;
        if (!nextType || nextType === activeRankType) return;
        activeRankType = nextType;
        renderSummary();
        renderRankingPanel();
      });
    });
    if (rankingFilterInput) {
      rankingFilterInput.addEventListener("input", debounce(() => {
        renderSummary();
        renderRankingPanel();
      }, 120));
    }
    rankingRefreshBtn.addEventListener("click", () => loadRankings(true));

    document.querySelectorAll("#subViewTabs .subview-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.subview;
        if (!next || next === activeSubView) return;
        // 个人片单：游客可切换，但只渲染登录引导卡（数据由服务端拦截）
        activeSubView = next;
        activeStatus = "全部";
        activeTag = "";
        syncUrlHash();
        render();
        if (next === "discover" && CHANNEL_CATS[activeChannel]) {
          const st = discoverState[activeChannel];
          if (st.items.length === 0 && !st.loading) {
            loadDiscover(activeChannel, false, false);
          }
        }
      });
    });

    discoverFilterInput.addEventListener("input", debounce(renderDiscoverPanel, 120));
    hideSavedBtn.addEventListener("click", () => {
      hideSavedInDiscover = !hideSavedInDiscover;
      renderDiscoverPanel();
    });

    document.getElementById("discoverRefreshBtn").addEventListener("click", () => {
      if (CHANNEL_CATS[activeChannel]) {
        loadDiscover(activeChannel, false, true);
      }
    });
    discoverMoreBtn.addEventListener("click", () => {
      if (CHANNEL_CATS[activeChannel]) {
        loadDiscover(activeChannel, true, false);
      }
    });

    randomPickBtn.addEventListener("click", () => {
      const filtered = getFilteredItems();
      const wantPool = filtered.filter((x) => x.status === "想看");
      const pool = wantPool.length > 0 ? wantPool : filtered;
      if (pool.length === 0) {
        showToast("当前列表为空，换个筛选条件试试");
        return;
      }
      const picked = pool[Math.floor(Math.random() * pool.length)];
      openDetail(picked.id);
      showToast("今天就看：《" + picked.title + "》！");
    });

    document.getElementById("bgmSearchBtn").addEventListener("click", async () => {
      const q = document.getElementById("fTitle").value.trim();
      if (!q) {
        showToast("请先输入名称关键词");
        return;
      }
      const btn = document.getElementById("bgmSearchBtn");
      const srcSel = document.getElementById("metaSearchSource");
      const srcMode = srcSel ? srcSel.value : "auto";
      btn.disabled = true;
      btn.textContent = "搜索中...";
      try {
        const mt = document.getElementById("fMediaType").value || "anime";
        const data = await api(
          "/api/bgm/search?q=" +
            encodeURIComponent(q) +
            "&mediaType=" +
            encodeURIComponent(mt) +
            "&source=" +
            encodeURIComponent(srcMode)
        );
        const results = data.results || [];
        bgmResultsEl.innerHTML = "";
        if (results.length === 0) {
          showToast("未找到匹配的元数据条目");
          bgmResultsEl.classList.add("hidden");
          return;
        }
        for (const r of results) {
          const isTmdb = r.source === "tmdb";
          const row = document.createElement("button");
          row.type = "button";
          row.className = "bgm-item";
          const thumbSrc = toDisplayCover(r.cover);
          if (thumbSrc) {
            const img = document.createElement("img");
            img.className = "bgm-item-img";
            img.src = thumbSrc;
            img.alt = r.title;
            img.referrerPolicy = "no-referrer";
            row.appendChild(img);
          }
          const info = document.createElement("div");
          info.className = "bgm-item-info";
          const t = document.createElement("div");
          t.className = "bgm-item-title";
          const srcTag = document.createElement("span");
          srcTag.className = "meta-src-tag " + (isTmdb ? "tmdb" : "bgm");
          srcTag.textContent = isTmdb ? "TMDB" : "BGM";
          t.append(srcTag, document.createTextNode(r.title));
          const s = document.createElement("div");
          s.className = "bgm-item-sub";
          const rScore = isTmdb ? r.tmdbScore ?? r.score : r.bgmScore;
          const tagHint = Array.isArray(r.tags) && r.tags.length ? r.tags.slice(0, 2).join("/") : "";
          s.textContent =
            [r.airDate, r.studio || tagHint, r.eps ? r.eps + "集" : "", rScore ? "★" + rScore : ""]
              .filter(Boolean)
              .join(" · ") || r.originalTitle;
          info.append(t, s);
          row.appendChild(info);
          row.addEventListener("click", async () => {
            const isCreate = !document.getElementById("itemId").value.trim();
            if (isCreate && r.title) document.getElementById("fTitle").value = r.title;
            if (isCreate && r.eps > 0) document.getElementById("fTotal").value = String(r.eps);
            const rTags = (r.metaTags && r.metaTags.length ? r.metaTags : r.tags) || [];
            if (isCreate && !document.getElementById("fTags").value.trim() && rTags.length) {
              document.getElementById("fTags").value = rTags.slice(0, 4).join(", ");
            }
            if (isTmdb) {
              document.getElementById("fBgmId").value = "";
              document.getElementById("fBgmScore").value = "";
              document.getElementById("fBgmRank").value = "";
              document.getElementById("fTmdbId").value = r.tmdbId ? String(r.tmdbId) : "";
              document.getElementById("fTmdbType").value = r.tmdbType || "";
              document.getElementById("fTmdbScore").value = rScore ? String(rScore) : "";
            } else {
              document.getElementById("fTmdbId").value = "";
              document.getElementById("fTmdbType").value = "";
              document.getElementById("fTmdbScore").value = "";
              document.getElementById("fBgmId").value = r.bgmId ? String(r.bgmId) : "";
              document.getElementById("fBgmScore").value = r.bgmScore ? String(r.bgmScore) : "";
              document.getElementById("fBgmRank").value = r.bgmRank ? String(r.bgmRank) : "";
            }
            document.getElementById("fOrigTitle").value = r.originalTitle || "";
            document.getElementById("fAirDate").value = r.airDate || "";
            document.getElementById("fStudio").value = r.studio || "";
            document.getElementById("fDirectors").value = r.directors || "";
            document.getElementById("fActors").value = r.actors || "";
            document.getElementById("fCover").value = r.cover || "";
            document.getElementById("fSummary").value = r.summary || "";
            bgmResultsEl.classList.add("hidden");
            showToast("已填充《" + r.title + "》资料");

            if (isTmdb && r.tmdbId) {
              try {
                const detail = await api(
                  "/api/discover/detail?kind=" +
                    encodeURIComponent(mt) +
                    "&id=" +
                    encodeURIComponent("tmdb:" + (r.tmdbType || "tv") + ":" + r.tmdbId)
                );
                if (
                  detail &&
                  !modalBackdrop.classList.contains("hidden") &&
                  document.getElementById("fTmdbId").value === String(r.tmdbId)
                ) {
                  if (isCreate && detail.episodesCount > 0) {
                    document.getElementById("fTotal").value = String(detail.episodesCount);
                  }
                  if (detail.studio) document.getElementById("fStudio").value = detail.studio;
                  if (detail.directors) document.getElementById("fDirectors").value = detail.directors;
                  if (detail.actors) document.getElementById("fActors").value = detail.actors;
                  if (detail.summary) document.getElementById("fSummary").value = detail.summary;
                  if (detail.score) document.getElementById("fTmdbScore").value = String(detail.score);
                }
              } catch {
              }
            }
          });
          bgmResultsEl.appendChild(row);
        }
        bgmResultsEl.classList.remove("hidden");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "搜索填充";
      }
    });

    animeForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById("saveModalBtn");
      if (saveBtn.disabled) return;
      saveBtn.disabled = true;
      saveBtn.textContent = "保存中...";

      const id = document.getElementById("itemId").value.trim();
      const ratingRaw = document.getElementById("fRating").value.trim();
      const bgmIdRaw = document.getElementById("fBgmId").value.trim();
      const bgmScoreRaw = document.getElementById("fBgmScore").value.trim();
      const bgmRankRaw = document.getElementById("fBgmRank").value.trim();
      const doubanScoreRaw = document.getElementById("fDoubanScore").value.trim();
      const tmdbIdRaw = document.getElementById("fTmdbId").value.trim();
      const tmdbScoreRaw = document.getElementById("fTmdbScore").value.trim();
      const payload = {
        mediaType: document.getElementById("fMediaType").value,
        title: document.getElementById("fTitle").value.trim(),
        status: document.getElementById("fStatus").value,
        rating: ratingRaw === "" ? null : Number(ratingRaw),
        watched: Number(document.getElementById("fWatched").value || 0),
        total: Number(document.getElementById("fTotal").value || 0),
        tags: document.getElementById("fTags").value,
        airDate: document.getElementById("fAirDate").value.trim(),
        studio: document.getElementById("fStudio").value.trim(),
        originalTitle: document.getElementById("fOrigTitle").value.trim(),
        directors: document.getElementById("fDirectors").value.trim(),
        actors: document.getElementById("fActors").value.trim(),
        cover: document.getElementById("fCover").value.trim(),
        summary: document.getElementById("fSummary").value.trim(),
        note: document.getElementById("fNote").value.trim(),
        bgmId: bgmIdRaw ? Number(bgmIdRaw) : null,
        bgmScore: bgmScoreRaw ? Number(bgmScoreRaw) : null,
        bgmRank: bgmRankRaw ? Number(bgmRankRaw) : null,
        doubanId: document.getElementById("fDoubanId").value.trim(),
        doubanScore: doubanScoreRaw ? Number(doubanScoreRaw) : null,
        tmdbId: tmdbIdRaw ? Number(tmdbIdRaw) : null,
        tmdbType: document.getElementById("fTmdbType").value.trim(),
        tmdbScore: tmdbScoreRaw ? Number(tmdbScoreRaw) : null,
      };
      try {
        if (id) {
          await patchItem(id, payload);
          showToast("已保存修改");
        } else {
          const data = await api("/api/anime", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          allItems.unshift(data.item);
          activeChannel = getItemMediaType(data.item);
          activeSubView = "mine";
          markRankingsDirty();
          render();
          showToast("已新增《" + data.item.title + "》");
        }
        closeModal();
      } catch (err) {
        showToast(err.message);
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = "保存";
      }
    });

    // Inline note editing inside detail modal
    document.getElementById("detailNoteEditBtn").addEventListener("click", () => {
      const item = allItems.find((x) => x.id === activeDetailId);
      if (item) setDetailNoteEditMode(true, item);
    });
    document.getElementById("detailNote").addEventListener("click", () => {
      if (activeDetailMode !== "saved") return;
      const item = allItems.find((x) => x.id === activeDetailId);
      if (item) setDetailNoteEditMode(true, item);
    });
    document.getElementById("detailNoteCancelBtn").addEventListener("click", () => {
      setDetailNoteEditMode(false);
    });
    async function saveDetailInlineNote() {
      if (!activeDetailId) return;
      const saveBtn = document.getElementById("detailNoteSaveBtn");
      if (saveBtn.disabled) return;
      saveBtn.disabled = true;
      saveBtn.textContent = "保存中...";
      try {
        const nextNote = document.getElementById("detailNoteInput").value.trim();
        await patchItem(activeDetailId, { note: nextNote });
        setDetailNoteEditMode(false);
        showToast("短评已保存");
      } catch (err) {
        showToast(err.message);
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = "保存短评";
      }
    }
    document.getElementById("detailNoteSaveBtn").addEventListener("click", saveDetailInlineNote);
    document.getElementById("detailNoteInput").addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        saveDetailInlineNote();
      } else if (e.key === "Escape") {
        e.stopPropagation();
        setDetailNoteEditMode(false);
      }
    });

    document.getElementById("detailCloseTop").addEventListener("click", closeDetail);
    document.getElementById("detailCloseBtn").addEventListener("click", closeDetail);
    const detailCopyTitleBtn = document.getElementById("detailCopyTitleBtn");
    if (detailCopyTitleBtn) {
      detailCopyTitleBtn.addEventListener("click", () => {
        const title = (document.getElementById("detailTitle")?.textContent || "").trim();
        if (title) copyText(title, "已复制片名：" + title);
      });
    }

    // ---- 播放器交互（详情内嵌） ----
    function currentDetailPlayMeta() {
      if (activeDetailMode === "saved") {
        const item = allItems.find((x) => x.id === activeDetailId);
        if (!item) return null;
        return { title: item.title, key: item.id, mediaType: getItemMediaType(item) };
      }
      const base = activeDiscoverDetail?.base;
      if (!base) return null;
      return { title: base.title, key: getDiscoverKey(base) || base.title, mediaType: base.mediaType || "anime" };
    }

    document.getElementById("detailPlayNowBtn").addEventListener("click", () => {
      const meta = currentDetailPlayMeta();
      if (!meta) return;
      startPlayByTitle(meta.title, { key: meta.key, mediaType: meta.mediaType });
    });

    // 续播条：继续 / 从头
    document.getElementById("dplayerResumeBtn").addEventListener("click", () => {
      const bar = document.getElementById("dplayerResume");
      const idx = Number(bar.dataset.resumeIndex) || 0;
      const pos = Number(bar.dataset.resumePosition) || 0;
      bar.classList.add("hidden");
      pickEpisode(idx, { startAt: pos });
    });
    document.getElementById("dplayerRestartBtn").addEventListener("click", () => {
      const bar = document.getElementById("dplayerResume");
      const idx = Number(bar.dataset.resumeIndex) || 0;
      bar.classList.add("hidden");
      pickEpisode(idx, { startAt: 0 });
    });

    // 全屏
    document.getElementById("dplayerFsBtn").addEventListener("click", () => {
      const stage = document.getElementById("dplayerStage");
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      } else if (stage.requestFullscreen) {
        stage.requestFullscreen().catch(() => {});
      }
    });

    detailBackdrop.addEventListener("click", (e) => {
      if (e.target === detailBackdrop) closeDetail();
    });
    document.getElementById("detailRewatchBtn").addEventListener("click", () => {
      if (activeDetailId) startRewatch(activeDetailId);
    });
    document.getElementById("detailMemoryBtn").addEventListener("click", () => {
      if (activeDetailId) addMemory(activeDetailId);
    });
    document.getElementById("closeAnnualReviewX").addEventListener("click", closeAnnualReview);
    document.getElementById("annualReviewBackdrop").addEventListener("click", (e) => {
      if (e.target === document.getElementById("annualReviewBackdrop")) closeAnnualReview();
    });
    document.getElementById("detailEditBtn").addEventListener("click", () => {
      const item = allItems.find((x) => x.id === activeDetailId);
      if (!item) return;
      closeDetail();
      openModal(item);
    });
    document.getElementById("detailEnrichBtn").addEventListener("click", async () => {
      if (!activeDetailId) return;
      const btn = document.getElementById("detailEnrichBtn");
      btn.disabled = true;
      try {
        await enrichOne(activeDetailId, true);
        showToast("已刷新简介与封面");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    async function handleDetailCollect(status) {
      if (!activeDiscoverDetail?.base) return;
      if (!currentUser) {
        showToast("请先登录或注册后再收藏到个人清单");
        openAuthModal("login");
        return;
      }
      const b1 = document.getElementById("detailCollectWantBtn");
      const b2 = document.getElementById("detailCollectWatchBtn");
      b1.disabled = true;
      b2.disabled = true;
      try {
        const saved = await quickCollectDiscoverItem(
          activeDiscoverDetail.base,
          status,
          activeDiscoverDetail.detail
        );
        renderDiscoverDetail(activeDiscoverDetail.base, activeDiscoverDetail.detail, false);
        if (saved) renderDiscoverPanel();
      } catch (err) {
        showToast(err.message);
      } finally {
        b1.disabled = false;
        b2.disabled = false;
      }
    }

    document.getElementById("detailCollectWantBtn").addEventListener("click", () => handleDetailCollect("想看"));
    document.getElementById("detailCollectWatchBtn").addEventListener("click", () => handleDetailCollect("在追"));
    document.getElementById("detailGoSavedBtn").addEventListener("click", () => {
      if (!activeDiscoverDetail?.base) return;
      const { bgmId, tmdbId, title, mediaType } = activeDiscoverDetail.base;
      const saved = findSavedMatch(bgmId, title, mediaType, tmdbId);
      if (!saved) return;
      activeChannel = getItemMediaType(saved);
      activeSubView = "mine";
      render();
      openDetail(saved.id);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (annualReviewBackdrop && !annualReviewBackdrop.classList.contains("hidden")) {
          closeAnnualReview();
          return;
        }
        if (!changePwBackdrop.classList.contains("hidden")) {
          closeChangePwModal();
          return;
        }
        if (!adminBackdrop.classList.contains("hidden")) {
          closeAdminModal();
          return;
        }
        if (!authBackdrop.classList.contains("hidden")) {
          closeAuthModal();
          return;
        }
        if (!modalBackdrop.classList.contains("hidden")) {
          closeModal();
          return;
        }
        if (!detailBackdrop.classList.contains("hidden")) {
          if (isEditingDetailNote) setDetailNoteEditMode(false);
          else closeDetail();
          return;
        }
      }
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = document.activeElement?.tagName;
        const inField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
        const modalOpen =
          !modalBackdrop.classList.contains("hidden") ||
          !detailBackdrop.classList.contains("hidden") ||
          !authBackdrop.classList.contains("hidden") ||
          !adminBackdrop.classList.contains("hidden") ||
          !changePwBackdrop.classList.contains("hidden") ||
          (annualReviewBackdrop && !annualReviewBackdrop.classList.contains("hidden"));
        if (!inField && !modalOpen && !appView.classList.contains("hidden")) {
          e.preventDefault();
          if (activeChannel === "ranking" && currentUser && rankingFilterInput) rankingFilterInput.focus();
          else if (activeSubView === "discover") discoverFilterInput.focus();
          else searchInput.focus();
        }
      }
    });

    document.getElementById("addBtn").addEventListener("click", () => openModal(null));
    document.getElementById("cancelModalBtn").addEventListener("click", closeModal);
    document.getElementById("closeModalX").addEventListener("click", closeModal);
    modalBackdrop.addEventListener("click", (e) => {
      if (e.target === modalBackdrop) closeModal();
    });

    viewSwitch.querySelectorAll(".view-switch-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.view;
        if (!VALID_VIEW_MODES.includes(next) || next === viewMode) return;
        viewMode = next;
        localStorage.setItem("anime_view", viewMode);
        renderLibrary();
      });
    });
    document.getElementById("themeBtn").addEventListener("click", toggleTheme);

    userChip.addEventListener("click", (e) => {
      e.stopPropagation();
      moreMenu.classList.toggle("hidden");
    });
    document.getElementById("moreMenuBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      moreMenu.classList.toggle("hidden");
    });
    document.addEventListener("click", (e) => {
      if (!moreMenu.contains(e.target)) {
        moreMenu.classList.add("hidden");
      }
    });

    function openAdminModal() {
      adminBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      loadAdminOverview();
    }

    function closeAdminModal() {
      adminBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    async function copyText(text, okMsg) {
      try {
        await navigator.clipboard.writeText(text);
        showToast(okMsg);
      } catch {
        prompt("请手动复制：", text);
      }
    }

    function syncAdminTmdbUI(tmdb) {
      const cfg = tmdb || { configured: false, keySource: "none", mode: "tmdb", keyMask: "", hasKvKey: false };
      const statusEl = document.getElementById("adminTmdbStatus");
      if (statusEl) {
        if (cfg.configured) {
          const srcLabel = cfg.keySource === "env" ? "环境变量 Secret" : "管理后台 KV";
          statusEl.textContent = "已配置（" + srcLabel + "：" + (cfg.keyMask || "••••") + "）";
          statusEl.style.color = "var(--green)";
        } else {
          statusEl.textContent = "未配置（回退 Bangumi / Cinemeta）";
          statusEl.style.color = "var(--muted)";
        }
      }
      document.querySelectorAll("#tmdbModeSwitcher .mode-pill").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tmdbMode === (cfg.mode || "tmdb"));
      });
      const clearBtn = document.getElementById("clearTmdbBtn");
      if (clearBtn) clearBtn.classList.toggle("hidden", !cfg.hasKvKey);
    }

    function renderAdminOverview(data) {
      adminOverviewData = data;
      registrationMode = data.registrationMode || "invite";
      syncAuthUI();
      syncAdminTmdbUI(data.tmdb);

      document.querySelectorAll("#regModeSwitcher .mode-pill").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.mode === registrationMode);
      });

      const invites = Array.isArray(data.invites) ? data.invites : [];
      document.getElementById("adminInviteCount").textContent = invites.length + " 个";
      const invList = document.getElementById("adminInviteList");
      invList.innerHTML = "";
      if (invites.length === 0) {
        const emp = document.createElement("div");
        emp.className = "admin-empty";
        emp.textContent = "暂无邀请码，点击上方按钮生成一个即可分享给好友。";
        invList.appendChild(emp);
      } else {
        for (const inv of invites) {
          const row = document.createElement("div");
          row.className = "admin-row";
          const info = document.createElement("div");
          info.className = "admin-row-info";
          const main = document.createElement("div");
          main.className = "admin-row-main";
          const codeTag = document.createElement("span");
          codeTag.className = "invite-code-tag";
          codeTag.textContent = inv.code;
          const used = Number(inv.usedCount || 0);
          const max = Number(inv.maxUses || 0);
          const exhausted = max > 0 && used >= max;
          const useBadge = document.createElement("span");
          useBadge.className = exhausted ? "status-pill-ban" : "status-pill-ok";
          useBadge.textContent = max > 0 ? "已用 " + used + "/" + max : "已用 " + used + " · 不限次";
          main.append(codeTag, useBadge);

          const meta = document.createElement("div");
          meta.className = "admin-row-meta";
          meta.textContent =
            (inv.note ? "备注：" + inv.note + " · " : "") +
            "创建于 " +
            (inv.createdAt ? inv.createdAt.slice(0, 10) : "-");
          info.append(main, meta);

          const acts = document.createElement("div");
          acts.className = "admin-row-actions";
          const copyLinkBtn = document.createElement("button");
          copyLinkBtn.type = "button";
          copyLinkBtn.textContent = "复制邀请链接";
          copyLinkBtn.addEventListener("click", () => {
            const shareUrl = window.location.origin + "/?invite=" + encodeURIComponent(inv.code);
            copyText(shareUrl, "已复制邀请注册链接");
          });
          const copyCodeBtn = document.createElement("button");
          copyCodeBtn.type = "button";
          copyCodeBtn.textContent = "复制码";
          copyCodeBtn.addEventListener("click", () => copyText(inv.code, "已复制邀请码 " + inv.code));
          const delInvBtn = document.createElement("button");
          delInvBtn.type = "button";
          delInvBtn.className = "danger";
          delInvBtn.textContent = "删除";
          delInvBtn.addEventListener("click", async () => {
            if (!confirm("确定删除邀请码 " + inv.code + "？")) return;
            try {
              const res = await api("/api/admin/invites/" + encodeURIComponent(inv.code), { method: "DELETE" });
              renderAdminOverview({ ...adminOverviewData, invites: res.invites || [] });
              showToast("已删除邀请码");
            } catch (err) {
              showToast(err.message);
            }
          });
          acts.append(copyLinkBtn, copyCodeBtn, delInvBtn);
          row.append(info, acts);
          invList.appendChild(row);
        }
      }

      const users = Array.isArray(data.users) ? data.users : [];
      document.getElementById("adminUserCount").textContent = users.length + " 人";
      const userList = document.getElementById("adminUserList");
      userList.innerHTML = "";
      if (users.length === 0) {
        const emp = document.createElement("div");
        emp.className = "admin-empty";
        emp.textContent = "暂无其他注册用户。";
        userList.appendChild(emp);
      } else {
        for (const u of users) {
          const row = document.createElement("div");
          row.className = "admin-row";
          const info = document.createElement("div");
          info.className = "admin-row-info";
          const main = document.createElement("div");
          main.className = "admin-row-main";
          const nameEl = document.createElement("span");
          nameEl.textContent = u.username;
          const stPill = document.createElement("span");
          stPill.className = u.disabled ? "status-pill-ban" : "status-pill-ok";
          stPill.textContent = u.disabled ? "已禁用" : "正常";
          main.append(nameEl, stPill);

          const meta = document.createElement("div");
          meta.className = "admin-row-meta";
          meta.textContent =
            "清单 " +
            Number(u.itemCount || 0) +
            " 条 · 注册于 " +
            (u.createdAt ? u.createdAt.slice(0, 10) : "-") +
            (u.invitedByCode ? " · 邀请码 " + u.invitedByCode : "");
          info.append(main, meta);

          const acts = document.createElement("div");
          acts.className = "admin-row-actions";
          const toggleBtn = document.createElement("button");
          toggleBtn.type = "button";
          toggleBtn.textContent = u.disabled ? "启用" : "禁用";
          toggleBtn.addEventListener("click", async () => {
            try {
              await api("/api/admin/users/" + encodeURIComponent(u.username), {
                method: "PATCH",
                body: JSON.stringify({ disabled: !u.disabled }),
              });
              showToast((!u.disabled ? "已禁用 " : "已启用 ") + u.username);
              loadAdminOverview();
            } catch (err) {
              showToast(err.message);
            }
          });
          const resetPwBtn = document.createElement("button");
          resetPwBtn.type = "button";
          resetPwBtn.textContent = "重置密码";
          resetPwBtn.addEventListener("click", async () => {
            const np = prompt("为用户「" + u.username + "」设置新密码（6-72 位）：");
            if (!np) return;
            try {
              await api("/api/admin/users/" + encodeURIComponent(u.username), {
                method: "PATCH",
                body: JSON.stringify({ newPassword: np }),
              });
              showToast("已重置「" + u.username + "」的密码");
            } catch (err) {
              showToast(err.message);
            }
          });
          const delUserBtn = document.createElement("button");
          delUserBtn.type = "button";
          delUserBtn.className = "danger";
          delUserBtn.textContent = "删除";
          delUserBtn.addEventListener("click", async () => {
            if (!confirm("确定删除用户「" + u.username + "」及其全部追番数据？不可恢复。")) return;
            try {
              await api("/api/admin/users/" + encodeURIComponent(u.username), { method: "DELETE" });
              showToast("已删除用户「" + u.username + "」");
              loadAdminOverview();
            } catch (err) {
              showToast(err.message);
            }
          });
          acts.append(toggleBtn, resetPwBtn, delUserBtn);
          row.append(info, acts);
          userList.appendChild(row);
        }
      }
    }

    async function loadAdminOverview() {
      try {
        const data = await api("/api/admin/overview");
        renderAdminOverview(data);
      } catch (err) {
        showToast(err.message);
      }
    }

    document.getElementById("adminPanelBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      openAdminModal();
    });
    document.getElementById("closeAdminX").addEventListener("click", closeAdminModal);
    adminBackdrop.addEventListener("click", (e) => {
      if (e.target === adminBackdrop) closeAdminModal();
    });

    document.querySelectorAll("#regModeSwitcher .mode-pill").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextMode = btn.dataset.mode;
        if (!nextMode || nextMode === registrationMode) return;
        try {
          const res = await api("/api/admin/settings", {
            method: "PATCH",
            body: JSON.stringify({ registrationMode: nextMode }),
          });
          renderAdminOverview({ ...(adminOverviewData || {}), registrationMode: res.registrationMode });
          const names = { invite: "仅邀请码注册", open: "开放自由注册", closed: "关闭注册" };
          showToast("已切换为：" + (names[nextMode] || nextMode));
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    document.getElementById("createInviteForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("createInviteBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/invites", {
          method: "POST",
          body: JSON.stringify({
            note: document.getElementById("inviteNoteInput").value.trim(),
            maxUses: Number(document.getElementById("inviteMaxUsesSelect").value),
            code: document.getElementById("inviteCustomCodeInput").value.trim(),
          }),
        });
        document.getElementById("inviteNoteInput").value = "";
        document.getElementById("inviteCustomCodeInput").value = "";
        renderAdminOverview({ ...(adminOverviewData || {}), invites: res.invites || [] });
        showToast("已生成邀请码：" + (res.invite?.code || ""));
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    function clearClientDiscoverCaches() {
      discoverCache.clear();
      detailCache.clear();
      for (const ch of Object.keys(discoverState)) {
        discoverState[ch].col = "";
        discoverState[ch].items = [];
        discoverState[ch].total = 0;
        discoverState[ch].source = "";
        discoverState[ch].sourceNote = "";
      }
      if (activeSubView === "discover" && CHANNEL_CATS[activeChannel]) {
        loadDiscover(activeChannel, false, true);
      }
    }

    document.querySelectorAll("#tmdbModeSwitcher .mode-pill").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextMode = btn.dataset.tmdbMode;
        const curMode = adminOverviewData?.tmdb?.mode || "tmdb";
        if (!nextMode || nextMode === curMode) return;
        try {
          const res = await api("/api/admin/tmdb", {
            method: "PATCH",
            body: JSON.stringify({ tmdbMode: nextMode }),
          });
          adminOverviewData = { ...(adminOverviewData || {}), tmdb: res.tmdb };
          syncAdminTmdbUI(res.tmdb);
          clearClientDiscoverCaches();
          const names = { tmdb: "TMDB 优先", hybrid: "混合模式", bgm: "仅 Bangumi" };
          showToast("元数据源已切换为：" + (names[nextMode] || nextMode));
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    document.getElementById("adminTmdbForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = document.getElementById("adminTmdbKeyInput");
      const apiKey = input.value.trim();
      if (!apiKey) {
        showToast("请输入 TMDB API Key 或 Bearer Token");
        return;
      }
      const btn = document.getElementById("saveTmdbBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/tmdb", {
          method: "PATCH",
          body: JSON.stringify({ apiKey }),
        });
        input.value = "";
        adminOverviewData = { ...(adminOverviewData || {}), tmdb: res.tmdb };
        syncAdminTmdbUI(res.tmdb);
        clearClientDiscoverCaches();
        showToast("TMDB 密钥已保存");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("testTmdbBtn").addEventListener("click", async () => {
      const btn = document.getElementById("testTmdbBtn");
      const apiKey = document.getElementById("adminTmdbKeyInput").value.trim();
      btn.disabled = true;
      btn.textContent = "测试中...";
      try {
        const res = await api("/api/admin/tmdb/test", {
          method: "POST",
          body: JSON.stringify(apiKey ? { apiKey } : {}),
        });
        showToast("TMDB 连通成功（识别为 " + (res.keyType || "有效密钥") + "）");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "测试连通";
      }
    });

    document.getElementById("clearTmdbBtn").addEventListener("click", async () => {
      if (!confirm("确定清除后台保存的 TMDB 密钥？")) return;
      const btn = document.getElementById("clearTmdbBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/tmdb", {
          method: "PATCH",
          body: JSON.stringify({ clearKey: true }),
        });
        adminOverviewData = { ...(adminOverviewData || {}), tmdb: res.tmdb };
        syncAdminTmdbUI(res.tmdb);
        clearClientDiscoverCaches();
        showToast("已清除后台 TMDB 密钥");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    function openChangePwModal() {
      changePwError.textContent = "";
      changePwForm.reset();
      changePwBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      document.getElementById("curPwInput").focus();
    }

    function closeChangePwModal() {
      changePwBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    document.getElementById("changePwBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      openChangePwModal();
    });
    document.getElementById("closeChangePwX").addEventListener("click", closeChangePwModal);
    document.getElementById("cancelChangePwBtn").addEventListener("click", closeChangePwModal);
    changePwBackdrop.addEventListener("click", (e) => {
      if (e.target === changePwBackdrop) closeChangePwModal();
    });
    changePwForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      changePwError.textContent = "";
      const newPassword = document.getElementById("newPwInput").value;
      const confirmPw = document.getElementById("newPwConfirmInput").value;
      if (newPassword !== confirmPw) {
        changePwError.textContent = "两次输入的新密码不一致";
        return;
      }
      const btn = document.getElementById("saveChangePwBtn");
      btn.disabled = true;
      try {
        await api("/api/account/password", {
          method: "POST",
          body: JSON.stringify({
            currentPassword: document.getElementById("curPwInput").value,
            newPassword,
          }),
        });
        closeChangePwModal();
        showToast("密码已更新");
      } catch (err) {
        changePwError.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("enrichAllBtn").addEventListener("click", async () => {
      moreMenu.classList.add("hidden");
      showToast("正在补全封面与简介...");
      try {
        const data = await api("/api/anime/enrich-all", {
          method: "POST",
          body: JSON.stringify({ force: false }),
        });
        allItems = data.items || allItems;
        render();
        showToast(
          "已完成：本次补全了 " +
            (data.updated || 0) +
            " 部资料" +
            (data.remaining ? "（还有 " + data.remaining + " 部可继续补全）" : "")
        );
      } catch (err) {
        showToast(err.message);
      }
    });
    document.getElementById("annualReviewBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      openAnnualReview();
    });

    document.getElementById("exportMdBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      exportMarkdown();
    });
    document.getElementById("exportJsonBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      downloadFile("media-tracker-backup.json", JSON.stringify(allItems, null, 2), "application/json;charset=utf-8");
      showToast("已导出 JSON 备份");
    });
    document.getElementById("importJsonBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      document.getElementById("importFileInput").click();
    });
    document.getElementById("importFileInput").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const items = Array.isArray(parsed) ? parsed : parsed.items;
        if (!Array.isArray(items)) throw new Error("JSON 格式须为条目数组");
        if (!confirm("导入将覆盖当前云端列表（共 " + items.length + " 条），确定继续？")) return;
        const data = await api("/api/anime/import", {
          method: "POST",
          body: JSON.stringify({ items }),
        });
        allItems = data.items || [];
        markRankingsDirty();
        render();
        showToast("已成功导入 " + allItems.length + " 条记录");
      } catch (err) {
        showToast(err.message);
      } finally {
        e.target.value = "";
      }
    });
    document.getElementById("logoutBtn").addEventListener("click", async () => {
      moreMenu.classList.add("hidden");
      await fetch("/api/logout", { method: "POST" });
      currentUser = null;
      allItems = [];
      closeDetail();
      closeAdminModal();
      closeChangePwModal();
      syncAuthUI();
      // 退出后清空排行缓存，并离开受限频道
      rankingState.items = [];
      rankingState.activeUserCount = 0;
      rankingState.totalTitles = 0;
      rankingState.loaded = false;
      if (activeChannel === "ranking") activeChannel = "anime";
      activeSubView = "discover";
      syncUrlHash();
      render();
      const st = discoverState[activeChannel];
      if (st && st.items.length === 0 && !st.loading) {
        loadDiscover(activeChannel, false, false);
      }
      showToast("已退出登录，当前为访客浏览模式");
    });
    searchInput.addEventListener("input", debounce(renderLibrary, 120));
    sortSelect.addEventListener("change", renderLibrary);

    window.addEventListener("scroll", () => {
      backToTopBtn.classList.toggle("visible", window.scrollY > 360);
    }, { passive: true });
    backToTopBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    window.addEventListener("hashchange", () => {
      const route = parseHashRoute();
      if (!route) return;
      if (route.channel === "ranking") {
        switchChannel("ranking", true);
        return;
      }
      activeChannel = route.channel;
      activeStatus = "全部";
      activeTag = "";
      activeSubView = route.subView === "mine" && currentUser ? "mine" : (route.subView === "discover" ? "discover" : (!currentUser ? "discover" : (route.channel === "anime" ? "mine" : "discover")));
      render();
      if (activeSubView === "discover" && discoverState[activeChannel] && discoverState[activeChannel].items.length === 0 && !discoverState[activeChannel].loading) {
        loadDiscover(activeChannel, false, false);
      }
    });

    /* ==================== 观看历程 ==================== */
    let detailHistory = null;
    let detailHistorySeq = 0;

    async function loadDetailHistory(itemId) {
      if (!currentUser || !itemId) return;
      const seq = ++detailHistorySeq;
      const section = document.getElementById("detailHistorySection");
      const timeline = document.getElementById("detailHistoryTimeline");
      if (!section || !timeline) return;
      try {
        const data = await api("/api/anime/" + encodeURIComponent(itemId) + "/history");
        if (seq !== detailHistorySeq) return;
        detailHistory = data.history;
        renderDetailHistory(data.history);
      } catch {
        if (seq !== detailHistorySeq) return;
        section.classList.add("hidden");
      }
    }

    function renderDetailHistory(history) {
      const section = document.getElementById("detailHistorySection");
      const timeline = document.getElementById("detailHistoryTimeline");
      if (!section || !timeline) return;
      const rounds = (history.rounds || []).filter((r) => !r.voided);
      const events = history.events || [];
      if (!rounds.length && !events.length) { section.classList.add("hidden"); timeline.innerHTML = ""; return; }
      section.classList.remove("hidden");
      timeline.innerHTML = "";
      for (const r of rounds) {
        const card = document.createElement("div");
        card.className = "history-round" + (r.status === "已看完" ? " done" : "");
        if (r.voided) card.classList.add("history-round-voided");
        const num = document.createElement("div");
        num.className = "history-round-num";
        num.textContent = r.roundNumber;
        card.appendChild(num);
        const body = document.createElement("div");
        body.className = "history-round-body";
        const status = document.createElement("div");
        status.className = "history-round-status";
        status.textContent = r.status + (r.isCurrent ? "（当前）" : "");
        body.appendChild(status);
        const meta = document.createElement("div");
        meta.className = "history-round-meta";
        const parts = [];
        if (r.watchedEps || r.totalEps) parts.push("进度 " + (r.watchedEps || 0) + "/" + (r.totalEps || "?"));
        if (r.startedOn) parts.push("开始 " + r.startedOn);
        if (r.completedOn) parts.push("完成 " + r.completedOn);
        if (r.rating) parts.push("评分 " + r.rating);
        meta.textContent = parts.join(" · ");
        body.appendChild(meta);
        if (r.note) { const note = document.createElement("div"); note.className = "history-round-note"; note.textContent = r.note; body.appendChild(note); }
        if (r.voided) { const tag = document.createElement("span"); tag.className = "history-round-voided-tag"; tag.textContent = "已撤销"; body.appendChild(tag); }
        card.appendChild(body);
        timeline.appendChild(card);
      }
      const recent = [...events].reverse().slice(0, 20);
      for (const ev of recent) {
        const row = document.createElement("div");
        row.className = "history-event";
        const dot = document.createElement("div");
        dot.className = "history-event-dot";
        row.appendChild(dot);
        const action = document.createElement("span");
        action.className = "history-event-action";
        const labels = { transition: "进度更新", "start-rewatch": "开始重看", note: "随记", memory: "补录往事", undo: "撤销操作" };
        action.textContent = labels[ev.action] || ev.action;
        row.appendChild(action);
        if (ev.occurredOn) { const date = document.createElement("span"); date.className = "history-event-date"; date.textContent = " · " + ev.occurredOn; row.appendChild(date); }
        if (ev.note) { const note = document.createElement("span"); note.className = "history-event-note"; note.textContent = " · " + ev.note; row.appendChild(note); }
        timeline.appendChild(row);
      }
    }

    async function startRewatch(itemId) {
      if (!currentUser) { showToast("请先登录"); return; }
      try {
        const res = await api("/api/anime/" + encodeURIComponent(itemId) + "/history", { method: "POST", body: JSON.stringify({ action: "start-rewatch" }) });
        if (res && res.item) {
          const idx = allItems.findIndex((x) => x.id === res.item.id);
          if (idx !== -1) allItems[idx] = res.item;
          if (activeDetailMode === "saved" && activeDetailId === res.item.id) {
            renderSavedDetail(res.item);
          }
          markRankingsDirty();
        }
        showToast("已开始重看");
        await loadDetailHistory(itemId);
        render();
      } catch (err) { showToast(err.message || "操作失败"); }
    }

    async function addMemory(itemId) {
      const note = prompt("补录往事：填写日期和内容（格式：YYYY-MM-DD 内容）");
      if (!note) return;
      const parts = note.split(/\\s+/);
      const date = parts[0] || "";
      const text = parts.slice(1).join(" ") || note;
      if (!/^\\d{4}(-\\d{2}(-\\d{2})?)?$/.test(date)) { showToast("日期格式应为 YYYY / YYYY-MM / YYYY-MM-DD"); return; }
      try {
        await api("/api/anime/" + encodeURIComponent(itemId) + "/history", { method: "POST", body: JSON.stringify({ action: "memory", occurredOn: date, note: text }) });
        showToast("已补录");
        await loadDetailHistory(itemId);
      } catch (err) { showToast(err.message || "补录失败"); }
    }

    /* ==================== 系列关系 ==================== */
    function openDiscoverByBgmId(bgmId, relItem = null) {
      const numId = Number(bgmId);
      if (!numId || numId <= 0) return;
      const mediaType = relItem && relItem.subjectType === 6 ? "movie" : "anime";
      const saved = currentUser ? findSavedMatch(numId, relItem?.title || "", mediaType) : null;
      if (saved) {
        openDetail(saved.id);
        return;
      }
      openDiscoverDetail({
        bgmId: numId,
        source: "bgm",
        sourceId: String(numId),
        mediaType,
        title: (relItem && (relItem.title || relItem.originalTitle)) || ("#" + numId),
        originalTitle: (relItem && relItem.originalTitle) || "",
        cover: relItem && isSafeHttpUrl(relItem.cover) ? relItem.cover : "",
        score: relItem && relItem.score ? relItem.score : null,
        airDate: (relItem && relItem.airDate) || "",
        eps: (relItem && relItem.eps) || 0,
      });
    }

    function openDiscoverByTmdbItem(relItem) {
      const tmdbId = Number(relItem?.tmdbId || relItem?.id);
      if (!tmdbId || tmdbId <= 0 || relItem?.isSeason) return;
      const tmdbType = relItem.tmdbType === "movie" ? "movie" : "tv";
      const mediaType = tmdbType === "movie" ? "movie" : "tv";
      const saved = currentUser ? findSavedMatch(null, relItem.title || "", mediaType, tmdbId) : null;
      if (saved) {
        openDetail(saved.id);
        return;
      }
      openDiscoverDetail({
        source: "tmdb",
        sourceId: "tmdb:" + tmdbType + ":" + tmdbId,
        tmdbId,
        tmdbType,
        tmdbScore: relItem.score || null,
        mediaType,
        title: relItem.title || relItem.originalTitle || ("TMDB #" + tmdbId),
        originalTitle: relItem.originalTitle || "",
        cover: isSafeHttpUrl(relItem.cover) ? relItem.cover : "",
        score: relItem.score || null,
        airDate: relItem.airDate || "",
        eps: relItem.eps || (tmdbType === "movie" ? 1 : 0),
      });
    }

    async function loadSeriesRelations(refOrBgmId, maybeTitle = "") {
      const ref =
        refOrBgmId && typeof refOrBgmId === "object"
          ? refOrBgmId
          : { bgmId: refOrBgmId, title: maybeTitle };
      const section = document.getElementById("detailSeriesSection");
      const body = document.getElementById("detailSeriesBody");
      if (!section || !body || (!ref.bgmId && !ref.tmdbId)) return;
      const seq = ++detailSeriesSeq;
      section.classList.remove("hidden");
      body.innerHTML = '<div style="padding:12px;text-align:center;color:var(--muted);font-size:12px;">加载中...</div>';
      try {
        const qs = ref.bgmId
          ? "bgmId=" + encodeURIComponent(ref.bgmId) + "&title=" + encodeURIComponent(ref.title || "")
          : "tmdbId=" +
            encodeURIComponent(ref.tmdbId) +
            "&tmdbType=" +
            encodeURIComponent(ref.tmdbType || "tv") +
            "&title=" +
            encodeURIComponent(ref.title || "");
        const data = await api("/api/series?" + qs);
        if (seq !== detailSeriesSeq) return;
        renderSeriesRelations(data);
      } catch (err) {
        if (seq !== detailSeriesSeq) return;
        body.innerHTML = '<div style="padding:12px;text-align:center;color:var(--muted);font-size:12px;">系列关系加载失败：' + escapeHtml(err.message || "未知错误") + "</div>";
      }
    }

    function renderSeriesRelations(data) {
      const body = document.getElementById("detailSeriesBody");
      if (!body) return;
      if (!data.hasRelations) {
        const name = data.subjectTitle || data.subjectName || "";
        const nameHtml = name
          ? '<strong style="color:var(--text);font-weight:650;">《' + escapeHtml(name) + "》</strong> "
          : "该条目";
        if (data.source === "tmdb" && data.tmdbId) {
          const safeTmdbId = Number(data.tmdbId) || 0;
          const safeKind = data.tmdbType === "movie" ? "movie" : "tv";
          body.innerHTML =
            '<div class="series-empty">' +
            '<div class="series-empty-icon">🔗</div>' +
            '<div class="series-empty-title">未找到 ' + nameHtml + "的系列合集</div>" +
            '<div class="series-empty-desc">TMDB 条目 <span style="font-family:monospace;color:var(--text);">#' + safeTmdbId + "</span> 暂无系列合集或分季信息。</div>" +
            '<a class="series-empty-link" href="https://www.themoviedb.org/' + safeKind + "/" + safeTmdbId + '" target="_blank" rel="noopener noreferrer">在 TMDB 上查看该条目 ↗</a>' +
            "</div>";
          return;
        }
        const safeBgmId = Number(data.bgmId) || 0;
        body.innerHTML =
          '<div class="series-empty">' +
          '<div class="series-empty-icon">🔗</div>' +
          '<div class="series-empty-title">未找到 ' + nameHtml + "的系列关系</div>" +
          '<div class="series-empty-desc">Bangumi 条目 <span style="font-family:monospace;color:var(--text);">#' + safeBgmId + "</span> 的关联作品列表为空。<br>可能是独立作品，或 Bangumi 尚未收录其续作/前作/外传信息。</div>" +
          '<a class="series-empty-link" href="https://bgm.tv/subject/' + safeBgmId + '" target="_blank" rel="noopener noreferrer">在 Bangumi 上查看该条目 ↗</a>' +
          "</div>";
        return;
      }
      const groups = data.groups || {};
      const order = Array.isArray(data.groupOrder) && data.groupOrder.length
        ? data.groupOrder
        : Object.keys(groups);
      const relationColor = {
        "前传": "#8b5cf6", "续集": "#3b82f6", "番外篇": "#10b981", "衍生": "#f59e0b",
        "系列合集": "#0d9488", "分季列表": "#6366f1",
        "书籍": "#0ea5e9", "片头曲": "#ec4899", "片尾曲": "#f43f5e", "其他": "#6b7280",
      };
      const typeIcon = { 1: "📖", 2: "📺", 3: "🎵", 4: "🎮", 6: "🎬" };
      const itemMap = new Map();
      let html = "";
      if (data.indirectCount > 0) {
        html += '<div class="series-indirect-tip">已额外追溯跨季关系，补全 ' + Number(data.indirectCount) + " 条间接关联</div>";
      }
      for (const rel of order) {
        const items = groups[rel];
        if (!items || !items.length) continue;
        const color = relationColor[rel] || "#6b7280";
        html += '<div class="series-group">';
        html += '<div class="series-group-title"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + color + ';margin-right:6px;"></span>' + escapeHtml(rel) + "（" + items.length + "）</div>";
        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx];
          const itemKey = String(item.source === "tmdb" ? "tmdb_" + idx + "_" + (item.id || item.tmdbId || 0) : Number(item.id) || 0);
          itemMap.set(itemKey, item);
          const safeCover = isSafeHttpUrl(item.cover) ? escapeHtml(toDisplayCover(item.cover)) : "";
          const coverHtml = safeCover
            ? '<div class="series-item-cover"><img src="' + safeCover + '" alt="" referrerpolicy="no-referrer" loading="lazy" class="series-cover-img"></div>'
            : '<div class="series-item-cover series-item-cover-empty">' + (typeIcon[item.subjectType] || "📄") + "</div>";
          const metaParts = [];
          if (item.score) metaParts.push('<span class="series-item-score">★ ' + escapeHtml(item.score) + "</span>");
          if (item.airDate) metaParts.push('<span class="series-item-date">' + escapeHtml(item.airDate) + "</span>");
          if (item.eps) metaParts.push('<span class="series-item-eps">' + Number(item.eps) + " 集</span>");
          if (item.subjectType !== 2 && !item.isSeason) {
            metaParts.push('<span class="series-item-kind">' + (typeIcon[item.subjectType] || "") + " " + ({ 1: "书籍", 3: "音乐", 4: "游戏", 6: "三次元" }[item.subjectType] || "其他") + "</span>");
          }
          const itemClass = "series-item" + (item.indirect ? " series-item-indirect" : "") + (item.isSeason ? " series-item-season" : "");
          html += '<div class="' + itemClass + '" data-rel-key="' + escapeHtml(itemKey) + '">';
          html += coverHtml;
          html += '<div class="series-item-info">';
          html += '<div class="series-item-title">' + escapeHtml(item.title || item.originalTitle || "未知") + "</div>";
          if (item.originalTitle && item.originalTitle !== item.title) {
            html += '<div class="series-item-orig">' + escapeHtml(item.originalTitle) + "</div>";
          }
          if (metaParts.length) html += '<div class="series-item-meta">' + metaParts.join("") + "</div>";
          html += "</div>";
          if (item.indirect) html += '<span class="series-item-indirect-tag">间接</span>';
          if (!item.isSeason) html += '<span class="series-item-arrow" aria-hidden="true">›</span>';
          html += "</div>";
        }
        html += "</div>";
      }
      if (!html) html = '<div style="padding:12px;text-align:center;color:var(--muted);font-size:12px;">暂无系列关系</div>';
      body.innerHTML = html;
      body.querySelectorAll(".series-item").forEach((el) => {
        el.addEventListener("click", () => {
          const relItem = itemMap.get(el.dataset.relKey || "");
          if (!relItem || relItem.isSeason) return;
          if (relItem.source === "tmdb") {
            openDiscoverByTmdbItem(relItem);
          } else if (relItem.id) {
            openDiscoverByBgmId(Number(relItem.id), relItem);
          }
        });
      });
      body.querySelectorAll(".series-cover-img").forEach((img) => {
        img.addEventListener("error", () => { img.parentElement.style.display = "none"; });
      });
    }

    /* ==================== 年度回顾 ==================== */
    function openAnnualReview(year) {
      const overlay = document.getElementById("annualReviewBackdrop");
      if (!overlay) return;
      const sel = document.getElementById("annualReviewYear");
      const y = year || (sel && Number(sel.value)) || new Date().getFullYear();
      if (sel) sel.value = String(y);
      overlay.dataset.year = y;
      overlay.classList.remove("hidden");
      syncBodyScrollLock();
      loadAnnualReview(y);
    }

    function closeAnnualReview() {
      const overlay = document.getElementById("annualReviewBackdrop");
      if (overlay) overlay.classList.add("hidden");
      syncBodyScrollLock();
    }

    async function loadAnnualReview(year) {
      const body = document.getElementById("annualReviewBody");
      if (!body) return;
      body.innerHTML = '<div class="review-empty">加载中...</div>';
      try {
        const data = await api("/api/watch-review?year=" + encodeURIComponent(year));
        renderAnnualReview(data);
      } catch (err) {
        body.innerHTML = '<div class="review-empty">' + escapeHtml(err.message || "加载失败") + "</div>";
      }
    }

    function renderAnnualReview(data) {
      const body = document.getElementById("annualReviewBody");
      if (!body) return;
      const s = data.summary;
      const maxFacts = Math.max(1, ...data.months.map((m) => m.facts));
      const cards = [
        { val: s.works, label: "观看作品" },
        { val: s.completedRounds, label: "完成轮次" },
        { val: s.activityFacts, label: "观看记录" },
        { val: s.notes, label: "随记/补录" },
        { val: s.avgRating ?? "—", label: "评分均分" },
      ];
      let html = '<div class="review-summary-grid">';
      for (const c of cards) {
        html += '<div class="review-stat-card"><div class="review-stat-val">' + c.val + '</div><div class="review-stat-label">' + c.label + '</div></div>';
      }
      html += "</div>";
      html += '<div class="review-months">';
      for (const m of data.months) {
        const pct = maxFacts > 0 ? Math.round((m.facts / maxFacts) * 100) : 0;
        html += '<div class="review-month"><div class="review-month-label">' + m.month.split("-")[1] + "月</div><div class='review-month-val'>" + m.facts + '</div><div class="review-month-bar"><div class="review-month-bar-fill" style="width:' + pct + '%"></div></div></div>';
      }
      html += "</div>";
      if (data.monthUnknown && data.monthUnknown.facts > 0) {
        html += '<div style="font-size:12px;color:var(--muted);padding:10px 0;">另有 ' + data.monthUnknown.facts + " 条记录只有年份精度，未分配到具体月份。</div>";
      }
      if (!s.works && !s.activityFacts) html = '<div class="review-empty">这一年还没有观看记录</div>' + html;
      body.innerHTML = html;
    }

    async function initApp() {
      initTheme();
      const inviteParam = new URLSearchParams(window.location.search).get("invite") || "";
      const hashRoute = parseHashRoute();
      const boot = window.__BOOTSTRAP__ || null;
      if (boot) {
        window.__BOOTSTRAP__ = null;
        currentUser = boot.authenticated ? boot.user : null;
        registrationMode = boot.registrationMode || "invite";
        if (boot.rankings && Array.isArray(boot.rankings.items)) {
          rankingState.items = boot.rankings.items;
          rankingState.activeUserCount = Number(boot.rankings.activeUserCount || 0);
          rankingState.totalTitles = Number(boot.rankings.totalTitles || rankingState.items.length);
          rankingState.loaded = true;
        }
        syncAuthUI();

        if (currentUser) {
          allItems = Array.isArray(boot.items) ? boot.items : [];
        } else {
          allItems = [];
        }

        if (hashRoute) {
          activeChannel = hashRoute.channel;
          if (hashRoute.channel === "ranking") {
            activeSubView = "discover";
          } else if (hashRoute.subView === "mine" && currentUser) {
            activeSubView = "mine";
          } else if (hashRoute.subView === "discover") {
            activeSubView = "discover";
          } else {
            activeSubView = !currentUser ? "discover" : (hashRoute.channel === "anime" ? "mine" : "discover");
          }
        } else {
          activeChannel = "anime";
          activeSubView = currentUser ? "mine" : "discover";
        }

        const initAnime = boot.initialDiscover && boot.initialDiscover.anime_season;
        if (initAnime && Array.isArray(initAnime.items) && initAnime.items.length > 0) {
          const st = discoverState.anime;
          st.col = "anime_season";
          st.items = initAnime.items;
          st.total = Number(initAnime.total || initAnime.items.length);
          st.source = initAnime.source || (initAnime.items[0] && initAnime.items[0].source) || "";
          st.sourceNote = initAnime.sourceNote || "";
          discoverCache.set("anime_season", {
            items: st.items.slice(),
            total: st.total,
            source: st.source,
            sourceNote: st.sourceNote,
            fetchedAt: Date.now(),
          });
        }

        showApp();
        render();
        syncUrlHash();

        if (activeChannel === "ranking") {
          if (currentUser && !rankingState.loaded && !rankingState.loading) {
            loadRankings(false);
          }
        } else if (activeSubView === "discover") {
          const st = discoverState[activeChannel];
          if (st && st.items.length === 0 && !st.loading) {
            loadDiscover(activeChannel, false, false);
          }
        }

        if (currentUser && allItems.some((x) => getItemMediaType(x) === "anime" && (!x.cover || !x.summary))) {
          enrichMissingInBackground();
        }
        if (!currentUser && inviteParam) {
          openAuthModal("register", inviteParam);
        }
        setTimeout(() => {
          if (currentUser && !rankingState.loaded && !rankingState.loading) {
            loadRankings(false, true);
          }
        }, 900);
        return;
      }

      try {
        const res = await fetch("/api/me");
        const me = await res.json();
        currentUser = me.authenticated ? me.user : null;
        registrationMode = me.registrationMode || "invite";
      } catch {
        currentUser = null;
      }
      syncAuthUI();
      if (currentUser) {
        activeChannel = hashRoute ? hashRoute.channel : "anime";
        activeSubView = hashRoute && hashRoute.subView === "discover" ? "discover" : (activeChannel === "anime" ? "mine" : "discover");
        await loadList();
        syncUrlHash();
      } else {
        allItems = [];
        activeChannel = hashRoute ? hashRoute.channel : "anime";
        activeSubView = "discover";
        showApp();
        render();
        syncUrlHash();
        if (activeChannel !== "ranking") {
          loadDiscover(activeChannel, false, false);
        }
        if (inviteParam) {
          openAuthModal("register", inviteParam);
        }
      }
    }

    // 年度回顾年份选择器：填充最近 5 年并绑定切换事件
    (function initReviewYearPicker() {
      const sel = document.getElementById("annualReviewYear");
      if (!sel) return;
      const curYear = new Date().getFullYear();
      let html = "";
      for (let y = curYear; y >= curYear - 4; y--) {
        html += '<option value="' + y + '"' + (y === curYear ? " selected" : "") + ">" + y + " 年</option>";
      }
      sel.innerHTML = html;
      sel.addEventListener("change", () => {
        const y = Number(sel.value) || curYear;
        const overlay = document.getElementById("annualReviewBackdrop");
        if (overlay) overlay.dataset.year = String(y);
        loadAnnualReview(y);
      });
    })();

    initApp();`;

const ASSET_VER = fnv1aHex(APP_CSS + "\n" + APP_JS);

async function handlePosterProxy(request, url, env, ctx) {
  const rawUrl = url.searchParams.get("u") || "";
  let target;
  try {
    target = new URL(rawUrl);
  } catch {
    return jsonResponse({ error: "无效的图片地址" }, 400);
  }
  if (
    target.protocol !== "https:" ||
    !/^(img\d+\.doubanio\.com|lain\.bgm\.tv|image\.tmdb\.org)$/i.test(target.hostname)
  ) {
    return jsonResponse({ error: "不支持的图片域名" }, 400);
  }

  const normalizedUrl = target.toString();
  const hostBucket =
    target.hostname === "image.tmdb.org"
      ? "tmdb"
      : target.hostname === "lain.bgm.tv"
        ? "bgm"
        : "douban";
  const urlHash = (await sha256Hex(normalizedUrl)).slice(0, 40);
  const r2Key = `posters/${hostBucket}/${urlHash}`;
  const etag = `"${urlHash.slice(0, 24)}"`;
  const isHead = request.method.toUpperCase() === "HEAD";
  const ifNoneMatch = request.headers.get("If-None-Match") || "";
  const edgeCache = typeof caches !== "undefined" ? caches.default : null;
  const edgeKey = new Request(`${url.origin}/__edge_cache__/img/${hostBucket}/${urlHash}`);

  const scheduleWrite = async (p) => {
    const guarded = Promise.resolve(p).catch(() => {});
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(guarded);
    else await guarded;
  };

  if (edgeCache) {
    const edgeHit = await edgeCache.match(edgeKey).catch(() => null);
    if (edgeHit) {
      const hitCt = edgeHit.headers.get("Content-Type") || "image/jpeg";
      if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === "*")) {
        return new Response(null, {
          status: 304,
          headers: {
            "Cache-Control": POSTER_CACHE_CONTROL,
            ETag: etag,
            "X-Poster-Cache": "EDGE-304",
            ...SECURITY_HEADERS,
          },
        });
      }
      if (isHead) {
        return new Response(null, {
          status: 200,
          headers: {
            "Content-Type": hitCt,
            "Cache-Control": POSTER_CACHE_CONTROL,
            ETag: etag,
            "X-Poster-Cache": "EDGE-HIT",
            ...SECURITY_HEADERS,
          },
        });
      }
      return new Response(edgeHit.body, {
        status: 200,
        headers: {
          "Content-Type": hitCt,
          "Cache-Control": POSTER_CACHE_CONTROL,
          ETag: etag,
          "X-Poster-Cache": "EDGE-HIT",
          ...SECURITY_HEADERS,
        },
      });
    }
  }

  if (env.POSTER_R2) {
    try {
      const r2Obj = isHead
        ? await env.POSTER_R2.head(r2Key)
        : await env.POSTER_R2.get(r2Key);
      if (r2Obj) {
        const ct = r2Obj.httpMetadata?.contentType || "image/jpeg";
        if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === "*")) {
          return new Response(null, {
            status: 304,
            headers: {
              "Cache-Control": POSTER_CACHE_CONTROL,
              ETag: etag,
              "X-Poster-Cache": "R2-304",
              ...SECURITY_HEADERS,
            },
          });
        }
        if (isHead) {
          return new Response(null, {
            status: 200,
            headers: {
              "Content-Type": ct,
              ...(typeof r2Obj.size === "number" ? { "Content-Length": String(r2Obj.size) } : {}),
              "Cache-Control": POSTER_CACHE_CONTROL,
              ETag: etag,
              "X-Poster-Cache": "R2-HIT",
              ...SECURITY_HEADERS,
            },
          });
        }
        const buf = await r2Obj.arrayBuffer();
        if (edgeCache) {
          await scheduleWrite(
            edgeCache.put(
              edgeKey,
              new Response(buf, {
                status: 200,
                headers: {
                  "Content-Type": ct,
                  "Cache-Control": POSTER_CACHE_CONTROL,
                  ETag: etag,
                  "X-Poster-Cache": "EDGE-HIT",
                },
              })
            )
          );
        }
        return new Response(buf, {
          status: 200,
          headers: {
            "Content-Type": ct,
            "Content-Length": String(buf.byteLength),
            "Cache-Control": POSTER_CACHE_CONTROL,
            ETag: etag,
            "X-Poster-Cache": "R2-HIT",
            ...SECURITY_HEADERS,
          },
        });
      }
    } catch {
    }
  }

  const isDouban = target.hostname.endsWith("doubanio.com");
  const headers = { "User-Agent": isDouban ? DOUBAN_UA : BGM_UA };
  if (isDouban) {
    headers["Referer"] = "https://movie.douban.com/";
  }
  let upstream;
  try {
    upstream = await fetch(normalizedUrl, {
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return new Response("Image Fetch Timeout", { status: 504, headers: SECURITY_HEADERS });
  }
  if (upstream.status >= 300 && upstream.status < 400) {
    return jsonResponse({ error: "不支持的图片重定向" }, 400);
  }
  if (!upstream.ok) {
    return new Response("Image Fetch Failed", { status: upstream.status, headers: SECURITY_HEADERS });
  }
  const ct = (upstream.headers.get("Content-Type") || "image/jpeg").split(";")[0].trim() || "image/jpeg";
  if (!ct.toLowerCase().startsWith("image/")) {
    return jsonResponse({ error: "上游响应不是图片" }, 502);
  }
  const clHeader = Number(upstream.headers.get("Content-Length") || 0);
  if (clHeader > POSTER_MAX_BYTES) {
    return jsonResponse({ error: "图片体积超过 5MB 上限" }, 413);
  }
  const buf = await upstream.arrayBuffer();
  if (!buf || buf.byteLength === 0) {
    return jsonResponse({ error: "上游返回空图片" }, 502);
  }
  if (buf.byteLength > POSTER_MAX_BYTES) {
    return jsonResponse({ error: "图片体积超过 5MB 上限" }, 413);
  }

  if (env.POSTER_R2) {
    await scheduleWrite(
      env.POSTER_R2.put(r2Key, buf, {
        httpMetadata: {
          contentType: ct,
          cacheControl: POSTER_CACHE_CONTROL,
        },
        customMetadata: {
          src: normalizedUrl.slice(0, 300),
          cachedAt: new Date().toISOString(),
        },
      })
    );
  }
  if (edgeCache) {
    await scheduleWrite(
      edgeCache.put(
        edgeKey,
        new Response(buf, {
          status: 200,
          headers: {
            "Content-Type": ct,
            "Cache-Control": POSTER_CACHE_CONTROL,
            ETag: etag,
            "X-Poster-Cache": "EDGE-HIT",
          },
        })
      )
    );
  }
  return new Response(isHead ? null : buf, {
    status: 200,
    headers: {
      "Content-Type": ct,
      "Content-Length": String(buf.byteLength),
      "Cache-Control": POSTER_CACHE_CONTROL,
      ETag: etag,
      "X-Poster-Cache": "MISS",
      ...SECURITY_HEADERS,
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    if ((method === "GET" || method === "HEAD") && (pathname === `/assets/app.${ASSET_VER}.css` || pathname === "/assets/app.css")) {
      return new Response(method === "HEAD" ? null : APP_CSS, {
        status: 200,
        headers: {
          "Content-Type": "text/css; charset=utf-8",
          "Cache-Control": pathname === `/assets/app.${ASSET_VER}.css` ? "public, max-age=31536000, immutable" : "public, max-age=300",
          ...SECURITY_HEADERS,
        },
      });
    }

    if ((method === "GET" || method === "HEAD") && (pathname === `/assets/app.${ASSET_VER}.js` || pathname === "/assets/app.js")) {
      return new Response(method === "HEAD" ? null : APP_JS, {
        status: 200,
        headers: {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": pathname === `/assets/app.${ASSET_VER}.js` ? "public, max-age=31536000, immutable" : "public, max-age=300",
          ...SECURITY_HEADERS,
        },
      });
    }

    if (pathname === "/" && (method === "GET" || method === "HEAD")) {
      if (method === "HEAD") {
        return new Response(null, {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            ...SECURITY_HEADERS,
          },
        });
      }
      const bootstrap = await buildInitialBootstrap(request, env).catch(() => null);
      return new Response(renderHtml(bootstrap), {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          ...SECURITY_HEADERS,
        },
      });
    }

    if (pathname === "/api/health" && (method === "GET" || method === "HEAD")) {
      if (method === "HEAD") {
        return new Response(null, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            ...SECURITY_HEADERS,
          },
        });
      }
      const [authCfg, rt] = await Promise.all([
        readAuthConfig(env),
        resolveTmdbRuntime(env),
      ]);
      return jsonResponse({
        ok: true,
        storage: "kv",
        bound: Boolean(env.ANIME_KV),
        posterR2Bound: Boolean(env.POSTER_R2),
        aiBound: Boolean(env.AI),
        passwordConfigured: Boolean(env.ACCESS_PASSWORD),
        registrationMode: authCfg.registrationMode,
        tmdbConfigured: rt.configured,
        tmdbMode: rt.mode,
        tmdbKeySource: rt.keySource,
      });
    }

    if (pathname === "/api/img" && (method === "GET" || method === "HEAD")) {
      return handlePosterProxy(request, url, env, ctx);
    }

    if (!env.ACCESS_PASSWORD) {
      return jsonResponse({ error: "服务未配置 ACCESS_PASSWORD secret" }, 500);
    }

    if (pathname === "/api/me" && method === "GET") {
      const [user, authCfg] = await Promise.all([
        getAuthenticatedUser(request, env),
        readAuthConfig(env),
      ]);
      return jsonResponse({
        authenticated: Boolean(user),
        user: user ? { uid: user.uid, username: user.username, role: user.role } : null,
        registrationMode: authCfg.registrationMode,
      });
    }

    if (pathname === "/api/login" && method === "POST") {
      const body = await parseJsonBody(request);
      const uname = typeof body?.username === "string" ? body.username.trim() : "";
      const pwd = typeof body?.password === "string" ? body.password : "";
      if (!pwd) {
        return jsonResponse({ error: "请输入密码" }, 400);
      }

      if (!uname || uname.toLowerCase() === "admin") {
        if (!(await verifyPassword(pwd, env.ACCESS_PASSWORD))) {
          return jsonResponse({ error: "用户名或密码错误" }, 401);
        }
        const user = { uid: "admin", username: "admin", role: "admin" };
        const token = await createSessionToken(env.ACCESS_PASSWORD, user);
        return jsonResponse(
          { ok: true, user },
          200,
          { "Set-Cookie": buildSessionCookie(token, request) }
        );
      }

      if (!env.ANIME_KV) {
        return jsonResponse({ error: "KV 命名空间 ANIME_KV 未绑定" }, 500);
      }
      const record = await env.ANIME_KV.get(`${AUTH_USER_PREFIX}${uname.toLowerCase()}`, "json");
      if (!record) {
        return jsonResponse({ error: "用户名或密码错误" }, 401);
      }
      if (record.disabled) {
        return jsonResponse({ error: "该账号已被管理员禁用" }, 403);
      }
      const pwdOk = await verifyUserPassword(pwd, record.salt, record.passwordHash);
      if (!pwdOk) {
        return jsonResponse({ error: "用户名或密码错误" }, 401);
      }
      const user = { uid: record.uid, username: record.username, role: "user" };
      const token = await createSessionToken(env.ACCESS_PASSWORD, user);
      return jsonResponse(
        { ok: true, user },
        200,
        { "Set-Cookie": buildSessionCookie(token, request) }
      );
    }

    if (pathname === "/api/register" && method === "POST") {
      if (!env.ANIME_KV) {
        return jsonResponse({ error: "KV 命名空间 ANIME_KV 未绑定" }, 500);
      }
      const body = await parseJsonBody(request);
      if (!body) {
        return jsonResponse({ error: "无效的请求体" }, 400);
      }
      const authCfg = await readAuthConfig(env);
      if (authCfg.registrationMode === "closed") {
        return jsonResponse({ error: "当前已关闭新用户注册" }, 403);
      }

      const uCheck = validateUsername(body.username);
      if (!uCheck.ok) {
        return jsonResponse({ error: uCheck.error }, 400);
      }
      const pCheck = validatePassword(body.password);
      if (!pCheck.ok) {
        return jsonResponse({ error: pCheck.error }, 400);
      }

      const existing = await env.ANIME_KV.get(`${AUTH_USER_PREFIX}${uCheck.usernameLower}`, "json");
      if (existing) {
        return jsonResponse({ error: "该用户名已被注册" }, 409);
      }

      let matchedInviteIdx = -1;
      let matchedCode = "";
      let invites = [];
      if (authCfg.registrationMode === "invite") {
        const code = String(body.inviteCode || "").trim().toUpperCase();
        if (!code) {
          return jsonResponse({ error: "当前仅限邀请码注册，请填写邀请码" }, 400);
        }
        invites = await readInvites(env);
        matchedInviteIdx = invites.findIndex((inv) => String(inv.code || "").toUpperCase() === code);
        if (matchedInviteIdx === -1) {
          return jsonResponse({ error: "邀请码无效或已失效" }, 400);
        }
        const inv = invites[matchedInviteIdx];
        if (inv.maxUses > 0 && Number(inv.usedCount || 0) >= inv.maxUses) {
          return jsonResponse({ error: "邀请码无效或已达到使用上限" }, 400);
        }
        matchedCode = inv.code;
      }

      const uid = "u_" + toBase64Url(crypto.getRandomValues(new Uint8Array(9)));
      const { salt, hash } = await hashUserPassword(pCheck.password);
      const nowIso = new Date().toISOString();
      const userRecord = {
        uid,
        username: uCheck.username,
        usernameLower: uCheck.usernameLower,
        role: "user",
        salt,
        passwordHash: hash,
        createdAt: nowIso,
        disabled: false,
        invitedByCode: matchedCode,
      };
      await env.ANIME_KV.put(`${AUTH_USER_PREFIX}${uCheck.usernameLower}`, JSON.stringify(userRecord));

      const usersIndex = await readUsersIndex(env);
      if (!usersIndex.includes(uCheck.usernameLower)) {
        usersIndex.unshift(uCheck.usernameLower);
        await writeUsersIndex(env, usersIndex);
      }

      if (authCfg.registrationMode === "invite" && matchedInviteIdx !== -1) {
        invites[matchedInviteIdx].usedCount = Number(invites[matchedInviteIdx].usedCount || 0) + 1;
        invites[matchedInviteIdx].lastUsedAt = nowIso;
        await writeInvites(env, invites);
      }

      const user = { uid, username: uCheck.username, role: "user" };
      const token = await createSessionToken(env.ACCESS_PASSWORD, user);
      return jsonResponse(
        { ok: true, user },
        201,
        { "Set-Cookie": buildSessionCookie(token, request) }
      );
    }

    if (pathname === "/api/logout" && method === "POST") {
      return jsonResponse(
        { ok: true },
        200,
        { "Set-Cookie": buildSessionCookie("", request, 0) }
      );
    }

    if (pathname.startsWith("/api/")) {
      const user = await getAuthenticatedUser(request, env);

      if (pathname === "/api/play/search" && method === "GET") {
        // 播放资源仅限登录用户使用
        if (!user) {
          return jsonResponse({ error: "请先登录或注册后再使用播放功能" }, 401);
        }
        const kw = (url.searchParams.get("kw") || "").trim();
        if (!kw) return jsonResponse({ error: "缺少搜索关键词" }, 400);
        if (kw.length > 60) return jsonResponse({ error: "关键词过长" }, 400);
        const refresh = url.searchParams.get("refresh") === "1";
        try {
          const data = await searchPlaySources(env, kw, refresh);
          return jsonResponse(data, 200, {
            "Cache-Control": "private, max-age=120",
          });
        } catch (err) {
          return jsonResponse({ error: err.message }, 502);
        }
      }

      if (pathname === "/api/discover/list" && method === "GET") {
        const collection = (url.searchParams.get("collection") || "").trim();
        const colMeta = DISCOVER_COLLECTIONS[collection];
        if (!colMeta) {
          return jsonResponse({ error: "无效的榜单类型" }, 400);
        }
        const start = sanitizeInt(url.searchParams.get("start"), 0, 0, 500);
        const count = sanitizeInt(url.searchParams.get("count"), 18, 1, 30);
        const refresh = Boolean(user) && url.searchParams.get("refresh") === "1";
        const rt = await resolveTmdbRuntime(env);
        const useTmdb = rt.useTmdbFor(colMeta.mediaType);
        const edgeCache = typeof caches !== "undefined" ? caches.default : null;
        const edgeKey = new Request(
          `${url.origin}/__edge_cache__/discover/list?collection=${encodeURIComponent(collection)}&start=${start}&count=${count}&src=${useTmdb ? "tmdb" : "bgm"}`
        );
        if (!refresh && edgeCache) {
          const edgeHit = await edgeCache.match(edgeKey).catch(() => null);
          if (edgeHit) return edgeHit;
        }
        try {
          let data = null;
          if (useTmdb) {
            try {
              data = await fetchTmdbDiscoverList(env, collection, colMeta, start, count, refresh);
            } catch {
              data = null;
            }
          }
          if (!data) {
            data = await fetchBgmDiscoverList(env, collection, start, count, refresh);
          }
          const bodyStr = JSON.stringify(data);
          const hasItems = Array.isArray(data?.items) && data.items.length > 0;
          const cacheHeader = hasItems
            ? "public, max-age=180, stale-while-revalidate=600"
            : "no-store";
          if (hasItems && edgeCache) {
            const toStore = new Response(bodyStr, {
              status: 200,
              headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": cacheHeader,
                "X-Edge-Cache": "HIT",
              },
            });
            if (ctx && typeof ctx.waitUntil === "function") {
              ctx.waitUntil(edgeCache.put(edgeKey, toStore).catch(() => {}));
            } else {
              await edgeCache.put(edgeKey, toStore).catch(() => {});
            }
          }
          return new Response(bodyStr, {
            status: 200,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": cacheHeader,
              "X-Edge-Cache": "MISS",
            },
          });
        } catch (err) {
          return jsonResponse({ error: err.message }, 502);
        }
      }

      if (pathname === "/api/discover/detail" && method === "GET") {
        const kind = (url.searchParams.get("kind") || "").trim();
        const id = (url.searchParams.get("id") || "").trim();
        if (!VALID_MEDIA_TYPES.includes(kind) || !/^(\d+|tt\d+|tmdb:(?:movie|tv):\d+)$/i.test(id)) {
          return jsonResponse({ error: "无效的影视参数" }, 400);
        }
        const edgeCache = typeof caches !== "undefined" ? caches.default : null;
        const edgeKey = new Request(
          `${url.origin}/__edge_cache__/discover/detail?kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}`
        );
        if (edgeCache) {
          const edgeHit = await edgeCache.match(edgeKey).catch(() => null);
          if (edgeHit) return edgeHit;
        }
        try {
          const tmdbMatch = /^tmdb:(movie|tv):(\d+)$/i.exec(id);
          const detail = tmdbMatch
            ? await fetchTmdbDetail(env, kind, tmdbMatch[1].toLowerCase(), Number(tmdbMatch[2]))
            : /^tt\d+$/i.test(id)
              ? await fetchCinemetaDetail(env, kind, id)
              : await fetchBgmDiscoverDetail(env, kind, id);
          const bodyStr = JSON.stringify(detail);
          const cacheHeader = "public, max-age=600, stale-while-revalidate=3600";
          if (detail && detail.title && edgeCache) {
            const toStore = new Response(bodyStr, {
              status: 200,
              headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": cacheHeader,
                "X-Edge-Cache": "HIT",
              },
            });
            if (ctx && typeof ctx.waitUntil === "function") {
              ctx.waitUntil(edgeCache.put(edgeKey, toStore).catch(() => {}));
            } else {
              await edgeCache.put(edgeKey, toStore).catch(() => {});
            }
          }
          return new Response(bodyStr, {
            status: 200,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": cacheHeader,
              "X-Edge-Cache": "MISS",
            },
          });
        } catch (err) {
          return jsonResponse({ error: err.message }, 502);
        }
      }

      if (pathname === "/api/series" && method === "GET") {
        const bgmId = sanitizePositiveIntOrNull(url.searchParams.get("bgmId"));
        const tmdbId = sanitizePositiveIntOrNull(url.searchParams.get("tmdbId"));
        const rawTmdbType = (url.searchParams.get("tmdbType") || "tv").trim().toLowerCase();
        const tmdbType = rawTmdbType === "movie" ? "movie" : "tv";
        if (!bgmId && !tmdbId) return jsonResponse({ error: "缺少 Bangumi 或 TMDB ID" }, 400);
        const subjectTitle = sanitizeText(url.searchParams.get("title") || "", 120);
        const edgeCache = typeof caches !== "undefined" ? caches.default : null;

        if (!bgmId && tmdbId) {
          const edgeKey = new Request(`${url.origin}/__edge_cache__/series?tmdbType=${tmdbType}&tmdbId=${tmdbId}`);
          if (edgeCache) {
            const edgeHit = await edgeCache.match(edgeKey).catch(() => null);
            if (edgeHit) {
              const cachedPayload = await edgeHit.json().catch(() => null);
              if (cachedPayload) {
                return jsonResponse(
                  { ...cachedPayload, subjectTitle: subjectTitle || cachedPayload.subjectTitle || "" },
                  200,
                  { "Cache-Control": "public, max-age=1800, stale-while-revalidate=7200", "X-Edge-Cache": "HIT" }
                );
              }
            }
          }
          const kvCacheKey = `cache_tmdb_series_v1_${tmdbType}_${tmdbId}`;
          if (env.ANIME_KV) {
            const kvCached = await env.ANIME_KV.get(kvCacheKey, "json").catch(() => null);
            if (kvCached && typeof kvCached === "object" && Array.isArray(kvCached.relations)) {
              const bodyStr = JSON.stringify(kvCached);
              if (edgeCache) {
                const toStore = new Response(bodyStr, {
                  status: 200,
                  headers: {
                    "Content-Type": "application/json; charset=utf-8",
                    "Cache-Control": "public, max-age=1800, stale-while-revalidate=7200",
                  },
                });
                if (ctx && typeof ctx.waitUntil === "function") {
                  ctx.waitUntil(edgeCache.put(edgeKey, toStore).catch(() => {}));
                } else {
                  await edgeCache.put(edgeKey, toStore).catch(() => {});
                }
              }
              return jsonResponse(
                { ...kvCached, subjectTitle: subjectTitle || kvCached.subjectTitle || "" },
                200,
                { "Cache-Control": "public, max-age=1800, stale-while-revalidate=7200", "X-Edge-Cache": "KV-HIT" }
              );
            }
          }
          try {
            const cacheablePayload = await fetchTmdbSeries(env, tmdbType, tmdbId);
            if (env.ANIME_KV) {
              const kvWrite = env.ANIME_KV.put(kvCacheKey, JSON.stringify(cacheablePayload), { expirationTtl: 86400 }).catch(() => {});
              if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(kvWrite);
              else await kvWrite;
            }
            if (edgeCache) {
              const toStore = new Response(JSON.stringify(cacheablePayload), {
                status: 200,
                headers: {
                  "Content-Type": "application/json; charset=utf-8",
                  "Cache-Control": "public, max-age=1800, stale-while-revalidate=7200",
                },
              });
              if (ctx && typeof ctx.waitUntil === "function") {
                ctx.waitUntil(edgeCache.put(edgeKey, toStore).catch(() => {}));
              } else {
                await edgeCache.put(edgeKey, toStore).catch(() => {});
              }
            }
            return jsonResponse(
              { ...cacheablePayload, subjectTitle: subjectTitle || cacheablePayload.subjectTitle || "" },
              200,
              { "Cache-Control": "public, max-age=1800, stale-while-revalidate=7200", "X-Edge-Cache": "MISS" }
            );
          } catch (err) {
            return jsonResponse({ error: err.message }, 502);
          }
        }

        const edgeKey = new Request(`${url.origin}/__edge_cache__/series?bgmId=${bgmId}`);
        if (edgeCache) {
          const edgeHit = await edgeCache.match(edgeKey).catch(() => null);
          if (edgeHit) {
            const cachedPayload = await edgeHit.json().catch(() => null);
            if (cachedPayload) {
              return jsonResponse(
                { ...cachedPayload, subjectTitle },
                200,
                { "Cache-Control": "public, max-age=1800, stale-while-revalidate=7200", "X-Edge-Cache": "HIT" }
              );
            }
          }
        }
        const kvCacheKey = `cache_bgm_series_v1_${bgmId}`;
        if (env.ANIME_KV) {
          const kvCached = await env.ANIME_KV.get(kvCacheKey, "json").catch(() => null);
          if (kvCached && typeof kvCached === "object" && Array.isArray(kvCached.relations)) {
            const bodyStr = JSON.stringify(kvCached);
            if (edgeCache) {
              const toStore = new Response(bodyStr, {
                status: 200,
                headers: {
                  "Content-Type": "application/json; charset=utf-8",
                  "Cache-Control": "public, max-age=1800, stale-while-revalidate=7200",
                },
              });
              if (ctx && typeof ctx.waitUntil === "function") {
                ctx.waitUntil(edgeCache.put(edgeKey, toStore).catch(() => {}));
              } else {
                await edgeCache.put(edgeKey, toStore).catch(() => {});
              }
            }
            return jsonResponse(
              { ...kvCached, subjectTitle },
              200,
              { "Cache-Control": "public, max-age=1800, stale-while-revalidate=7200", "X-Edge-Cache": "KV-HIT" }
            );
          }
        }
        try {
          // Bangumi 的关联条目接口（/subjects/{id} 的 relatedSubjects 已废弃且恒为空）
          const res = await fetch(`https://api.bgm.tv/v0/subjects/${bgmId}/subjects`, {
            headers: { Accept: "application/json", "User-Agent": BGM_UA },
            signal: AbortSignal.timeout(10000),
          });
          if (!res.ok) return jsonResponse({ error: "Bangumi 请求失败" }, 502);
          const raw = await res.json();
          const relArr = Array.isArray(raw) ? raw : [];
          // SUBJECT_TYPE: 1=书籍 2=动画 3=音乐 4=游戏 6=三次元
          const TYPE_ANIME = 2;
          const normalize = (r) => ({
            id: Number(r.id) || 0,
            title: sanitizeText(r.name_cn || r.name || "", 120),
            originalTitle: sanitizeText(r.name || "", 150),
            cover: (r.images && (r.images.grid || r.images.small || r.images.common)) || "",
            subjectType: Number(r.type) || 0,
            relation: String(r.relation || "").trim(),
            score: null,
            airDate: "",
            eps: 0,
          });
          // 第一层：直接关联（排除自引用）
          const direct = relArr
            .filter((r) => r && r.id && Number(r.id) !== bgmId)
            .map(normalize);
          const byId = new Map(direct.map((r) => [r.id, r]));

          // 第二层：追溯前传/续集链（上限 4 条种子，避免触发 Workers 50 子请求限制）
          const chainSeed = direct.filter((r) => r.subjectType === TYPE_ANIME && (r.relation === "前传" || r.relation === "续集"));
          const chainIds = new Set(chainSeed.map((r) => r.id));
          const secondLayer = await Promise.all(
            chainSeed.slice(0, 4).map(async (seed) => {
              try {
                const rRes = await fetch(`https://api.bgm.tv/v0/subjects/${seed.id}/subjects`, {
                  headers: { Accept: "application/json", "User-Agent": BGM_UA },
                  signal: AbortSignal.timeout(8000),
                });
                if (!rRes.ok) return [];
                const arr = await rRes.json();
                return (Array.isArray(arr) ? arr : [])
                  .filter((r) => {
                    const rid = Number(r?.id);
                    return rid && rid !== bgmId && !byId.has(rid) && !chainIds.has(rid);
                  })
                  .filter((r) => Number(r.type) === TYPE_ANIME && (r.relation === "前传" || r.relation === "续集"))
                  .map(normalize);
              } catch {
                return [];
              }
            })
          );
          for (const list of secondLayer) {
            for (const r of list) {
              if (!byId.has(r.id)) {
                r.indirect = true;
                byId.set(r.id, r);
              }
            }
          }
          const all = [...byId.values()];

          // 优先为动画/三次元或核心前后传补充详情，总详情子请求限制在 16 条以内并分批并发
          const coreRels = new Set(["前传", "续集", "番外篇", "衍生"]);
          const detailTargets = [...all]
            .sort((a, b) => {
              const ap = (a.subjectType === TYPE_ANIME || a.subjectType === 6 ? 2 : 0) + (coreRels.has(a.relation) ? 1 : 0);
              const bp = (b.subjectType === TYPE_ANIME || b.subjectType === 6 ? 2 : 0) + (coreRels.has(b.relation) ? 1 : 0);
              return bp - ap;
            })
            .slice(0, 16);
          for (let i = 0; i < detailTargets.length; i += 5) {
            const batch = detailTargets.slice(i, i + 5);
            await Promise.all(
              batch.map(async (r) => {
                try {
                  const rRes = await fetch(`https://api.bgm.tv/v0/subjects/${r.id}`, {
                    headers: { Accept: "application/json", "User-Agent": BGM_UA },
                    signal: AbortSignal.timeout(8000),
                  });
                  if (rRes.ok) {
                    const d = await rRes.json();
                    r.score = d.rating && d.rating.score ? Math.round(d.rating.score * 10) / 10 : null;
                    r.airDate = d.date ? String(d.date).slice(0, 10) : "";
                    r.eps = Number(d.eps) || 0;
                    if (!r.cover && d.images) r.cover = d.images.grid || d.images.small || "";
                  }
                } catch {}
              })
            );
          }

          const groupOrder = ["前传", "续集", "番外篇", "衍生", "书籍", "片头曲", "片尾曲", "其他"];
          const groups = {};
          for (const r of all) {
            let label = r.relation || "其他";
            if (!groupOrder.includes(label)) label = "其他";
            if (!groups[label]) groups[label] = [];
            groups[label].push(r);
          }
          // 组内按首播日期排序，链式关系更直观
          for (const k of Object.keys(groups)) {
            groups[k].sort((a, b) => String(a.airDate || "9999").localeCompare(String(b.airDate || "9999")));
          }
          const cacheablePayload = {
            bgmId,
            relations: all,
            groups,
            groupOrder: groupOrder.filter((k) => groups[k] && groups[k].length),
            hasRelations: all.length > 0,
            animeCount: all.filter((r) => r.subjectType === TYPE_ANIME).length,
            indirectCount: all.filter((r) => r.indirect).length,
          };
          if (env.ANIME_KV) {
            const kvWrite = env.ANIME_KV.put(kvCacheKey, JSON.stringify(cacheablePayload), { expirationTtl: 86400 }).catch(() => {});
            if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(kvWrite);
            else await kvWrite;
          }
          if (edgeCache) {
            const toStore = new Response(JSON.stringify(cacheablePayload), {
              status: 200,
              headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": "public, max-age=1800, stale-while-revalidate=7200",
              },
            });
            if (ctx && typeof ctx.waitUntil === "function") {
              ctx.waitUntil(edgeCache.put(edgeKey, toStore).catch(() => {}));
            } else {
              await edgeCache.put(edgeKey, toStore).catch(() => {});
            }
          }
          return jsonResponse(
            { ...cacheablePayload, subjectTitle },
            200,
            { "Cache-Control": "public, max-age=1800, stale-while-revalidate=7200", "X-Edge-Cache": "MISS" }
          );
        } catch (err) {
          return jsonResponse({ error: err.message }, 502);
        }
      }

      if (!user) {
        return jsonResponse({ error: "未授权，请先登录" }, 401);
      }

      if (pathname === "/api/rankings" && method === "GET") {
        const refresh = url.searchParams.get("refresh") === "1";
        try {
          const data = await computeCommunityRankings(env, refresh);
          // 站内排行含其他用户的追番数据，只允许登录用户读取，禁止公共缓存
          return jsonResponse(data, 200, refresh ? {} : { "Cache-Control": "private, max-age=30" });
        } catch (err) {
          return jsonResponse({ error: err.message }, 500);
        }
      }

      if (pathname === "/api/account/password" && method === "POST") {
        if (user.role === "admin") {
          return jsonResponse({ error: "管理员密码由 Cloudflare Secret (ACCESS_PASSWORD) 管理" }, 400);
        }
        const body = await parseJsonBody(request);
        if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
        const pCheck = validatePassword(body.newPassword);
        if (!pCheck.ok) return jsonResponse({ error: pCheck.error }, 400);
        const record = await env.ANIME_KV.get(`${AUTH_USER_PREFIX}${user.username.toLowerCase()}`, "json");
        if (!record) return jsonResponse({ error: "账号不存在" }, 404);
        const curOk = await verifyUserPassword(String(body.currentPassword || ""), record.salt, record.passwordHash);
        if (!curOk) return jsonResponse({ error: "原密码不正确" }, 401);
        const { salt, hash } = await hashUserPassword(pCheck.password);
        record.salt = salt;
        record.passwordHash = hash;
        await env.ANIME_KV.put(`${AUTH_USER_PREFIX}${record.usernameLower}`, JSON.stringify(record));
        return jsonResponse({ ok: true });
      }

      if (pathname.startsWith("/api/admin/")) {
        if (user.role !== "admin") {
          return jsonResponse({ error: "仅管理员可执行此操作" }, 403);
        }

        if (pathname === "/api/admin/overview" && method === "GET") {
          const [authCfg, invites, usersIndex, metaCfg, rt] = await Promise.all([
            readAuthConfig(env),
            readInvites(env),
            readUsersIndex(env),
            readMetaConfig(env),
            resolveTmdbRuntime(env),
          ]);
          const users = (
            await Promise.all(
              usersIndex.map(async (unameLower) => {
                const rec = await env.ANIME_KV.get(`${AUTH_USER_PREFIX}${unameLower}`, "json");
                if (!rec) return null;
                const list = await env.ANIME_KV.get(`${USER_LIST_PREFIX}${rec.uid}`, "json");
                return {
                  uid: rec.uid,
                  username: rec.username,
                  createdAt: rec.createdAt || "",
                  disabled: Boolean(rec.disabled),
                  invitedByCode: rec.invitedByCode || "",
                  itemCount: Array.isArray(list) ? list.length : 0,
                };
              })
            )
          ).filter(Boolean);
          return jsonResponse({
            registrationMode: authCfg.registrationMode,
            invites,
            users,
            tmdb: {
              configured: rt.configured,
              keySource: rt.keySource,
              mode: rt.mode,
              keyMask: maskSecretKey(rt.apiKey),
              hasKvKey: Boolean(metaCfg.tmdbApiKey),
            },
          });
        }

        if (pathname === "/api/admin/tmdb" && method === "PATCH") {
          const body = await parseJsonBody(request);
          if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
          const cur = await readMetaConfig(env);
          let nextMode = cur.tmdbMode;
          if (body.tmdbMode !== undefined) {
            if (!VALID_TMDB_MODES.includes(body.tmdbMode)) {
              return jsonResponse({ error: "无效的元数据源模式" }, 400);
            }
            nextMode = body.tmdbMode;
          }
          let nextKey = cur.tmdbApiKey;
          if (body.clearKey === true) {
            nextKey = "";
          } else if (typeof body.apiKey === "string") {
            const trimmed = body.apiKey.trim();
            if (trimmed) {
              if (trimmed.length > 512 || /\s/.test(trimmed)) {
                return jsonResponse({ error: "TMDB 密钥格式无效（不应包含空格或换行）" }, 400);
              }
              nextKey = trimmed;
            }
          }
          await writeMetaConfig(env, { tmdbApiKey: nextKey, tmdbMode: nextMode });
          const rt = await resolveTmdbRuntime(env);
          return jsonResponse({
            ok: true,
            tmdb: {
              configured: rt.configured,
              keySource: rt.keySource,
              mode: rt.mode,
              keyMask: maskSecretKey(rt.apiKey),
              hasKvKey: Boolean(nextKey),
            },
          });
        }

        if (pathname === "/api/admin/tmdb/test" && method === "POST") {
          const body = (await parseJsonBody(request)) || {};
          const rt = await resolveTmdbRuntime(env);
          const candidate = typeof body.apiKey === "string" && body.apiKey.trim()
            ? body.apiKey.trim()
            : rt.apiKey;
          if (!candidate) {
            return jsonResponse({ ok: false, error: "请先输入或保存 TMDB 密钥" }, 400);
          }
          if (candidate.length > 512 || /\s/.test(candidate)) {
            return jsonResponse({ ok: false, error: "TMDB 密钥格式无效（不应包含空格或换行）" }, 400);
          }
          try {
            await tmdbFetch(env, "/configuration", {}, candidate);
            const isBearer = candidate.includes(".") || candidate.length > 50;
            return jsonResponse({
              ok: true,
              keyType: isBearer ? "v4 Bearer Token" : "v3 API Key",
            });
          } catch (err) {
            return jsonResponse({ ok: false, error: err.message || "TMDB 连通性测试失败" }, 502);
          }
        }

        if (pathname === "/api/admin/settings" && method === "PATCH") {
          const body = await parseJsonBody(request);
          if (!body || !VALID_REG_MODES.includes(body.registrationMode)) {
            return jsonResponse({ error: "无效的注册模式" }, 400);
          }
          await writeAuthConfig(env, { registrationMode: body.registrationMode });
          return jsonResponse({ ok: true, registrationMode: body.registrationMode });
        }

        if (pathname === "/api/admin/invites" && method === "POST") {
          const body = (await parseJsonBody(request)) || {};
          const invites = await readInvites(env);
          let code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
          if (code) {
            if (!/^[A-Z0-9_-]{4,32}$/.test(code)) {
              return jsonResponse({ error: "自定义邀请码仅支持 4-32 位字母、数字、_ 或 -" }, 400);
            }
          } else {
            code = generateInviteCode();
          }
          if (invites.some((inv) => String(inv.code || "").toUpperCase() === code)) {
            return jsonResponse({ error: "该邀请码已存在" }, 409);
          }
          const maxUses = sanitizeInt(body.maxUses, 1, 0, 999);
          const note = sanitizeText(body.note, 60);
          const invite = {
            code,
            maxUses,
            usedCount: 0,
            note,
            createdAt: new Date().toISOString(),
            lastUsedAt: "",
          };
          invites.unshift(invite);
          await writeInvites(env, invites);
          return jsonResponse({ invite, invites }, 201);
        }

        if (pathname.startsWith("/api/admin/invites/") && method === "DELETE") {
          const code = decodeURIComponent(pathname.slice("/api/admin/invites/".length)).trim().toUpperCase();
          if (!code || code.includes("/")) return jsonResponse({ error: "Not Found" }, 404);
          const invites = await readInvites(env);
          const next = invites.filter((inv) => String(inv.code || "").toUpperCase() !== code);
          if (next.length === invites.length) {
            return jsonResponse({ error: "未找到该邀请码" }, 404);
          }
          await writeInvites(env, next);
          return jsonResponse({ ok: true, invites: next });
        }

        if (pathname.startsWith("/api/admin/users/")) {
          const unameLower = decodeURIComponent(pathname.slice("/api/admin/users/".length))
            .trim()
            .toLowerCase();
          if (!unameLower || unameLower.includes("/")) {
            return jsonResponse({ error: "Not Found" }, 404);
          }
          if (unameLower === "admin") {
            return jsonResponse({ error: "无法操作内置管理员账号" }, 400);
          }
          const rec = await env.ANIME_KV.get(`${AUTH_USER_PREFIX}${unameLower}`, "json");
          if (!rec) {
            return jsonResponse({ error: "未找到该用户" }, 404);
          }

          if (method === "PATCH") {
            const body = await parseJsonBody(request);
            if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
            const disabledChanged =
              typeof body.disabled === "boolean" && Boolean(rec.disabled) !== body.disabled;
            if (typeof body.disabled === "boolean") {
              rec.disabled = body.disabled;
            }
            if (typeof body.newPassword === "string" && body.newPassword.length > 0) {
              const pCheck = validatePassword(body.newPassword);
              if (!pCheck.ok) return jsonResponse({ error: pCheck.error }, 400);
              const { salt, hash } = await hashUserPassword(pCheck.password);
              rec.salt = salt;
              rec.passwordHash = hash;
            }
            await env.ANIME_KV.put(`${AUTH_USER_PREFIX}${unameLower}`, JSON.stringify(rec));
            if (disabledChanged) {
              await invalidateRankingCache(env);
            }
            return jsonResponse({
              ok: true,
              user: {
                uid: rec.uid,
                username: rec.username,
                disabled: Boolean(rec.disabled),
                createdAt: rec.createdAt || "",
              },
            });
          }

          if (method === "DELETE") {
            await env.ANIME_KV.delete(`${AUTH_USER_PREFIX}${unameLower}`);
            await env.ANIME_KV.delete(`${USER_LIST_PREFIX}${rec.uid}`);
            const usersIndex = await readUsersIndex(env);
            await writeUsersIndex(
              env,
              usersIndex.filter((u) => u !== unameLower)
            );
            await invalidateRankingCache(env);
            return jsonResponse({ ok: true });
          }
        }

        return jsonResponse({ error: "Not Found" }, 404);
      }

      if ((pathname === "/api/bgm/search" || pathname === "/api/meta/search") && method === "GET") {
        const q = (url.searchParams.get("q") || "").trim();
        const mt = (url.searchParams.get("mediaType") || "anime").trim();
        const source = (url.searchParams.get("source") || "auto").trim();
        if (!q) return jsonResponse({ results: [], provider: "bgm", tmdbConfigured: false });
        const rt = await resolveTmdbRuntime(env);
        if (source === "tmdb" && !rt.configured) {
          return jsonResponse({ error: "未配置 TMDB 密钥，请先在管理后台或 Worker Secret 中配置" }, 400);
        }
        const wantTmdb = source === "tmdb" || (source === "auto" && rt.useTmdbFor(mt));
        try {
          if (wantTmdb) {
            try {
              const tmdbResults = await searchTmdb(env, q, 6, mt);
              if (source === "tmdb" || tmdbResults.length > 0) {
                const translated = await Promise.all(
                  tmdbResults.map(async (r) => ({
                    ...r,
                    summary: await ensureChineseSummary(env, r.summary),
                  }))
                );
                return jsonResponse({
                  results: translated,
                  provider: "tmdb",
                  tmdbConfigured: rt.configured,
                });
              }
            } catch (err) {
              if (source === "tmdb") throw err;
            }
          }
          const results = await searchBgm(q, 6, mt);
          const translated = await Promise.all(
            results.map(async (r) => ({
              ...r,
              source: "bgm",
              summary: await ensureChineseSummary(env, r.summary),
            }))
          );
          return jsonResponse({
            results: translated,
            provider: "bgm",
            tmdbConfigured: rt.configured,
          });
        } catch (err) {
          return jsonResponse({ error: err.message }, 502);
        }
      }

      if (pathname === "/api/play/progress" && method === "GET") {
        try {
          const map = await readPlayProgress(env, user);
          return jsonResponse({ items: map }, 200, { "Cache-Control": "no-store" });
        } catch (err) {
          return jsonResponse({ error: err.message }, 500);
        }
      }

      if (pathname === "/api/play/progress" && method === "PUT") {
        const body = await parseJsonBody(request);
        if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
        const rec = sanitizeProgressRecord(body);
        if (!rec) return jsonResponse({ error: "缺少必填字段 key / title" }, 400);
        try {
          const map = await readPlayProgress(env, user);
          map[rec.key] = rec;
          // 超出上限时按更新时间淘汰最旧记录，避免 KV 无限膨胀
          const keys = Object.keys(map);
          if (keys.length > MAX_PLAY_PROGRESS) {
            keys
              .sort((a, b) => String(map[a].updatedAt || "").localeCompare(String(map[b].updatedAt || "")))
              .slice(0, keys.length - MAX_PLAY_PROGRESS)
              .forEach((k) => delete map[k]);
          }
          await writePlayProgress(env, user, map);
          return jsonResponse({ ok: true, record: rec }, 200, { "Cache-Control": "no-store" });
        } catch (err) {
          return jsonResponse({ error: err.message }, 500);
        }
      }

      if (pathname === "/api/anime" && method === "GET") {
        const items = await readAnimeList(env, user);
        return jsonResponse({ items });
      }

      if (pathname === "/api/anime" && method === "POST") {
        const body = await parseJsonBody(request);
        if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
        try {
          const items = await readAnimeList(env, user);
          if (items.length >= MAX_USER_ITEMS) {
            return jsonResponse({ error: `单账号最多保存 ${MAX_USER_ITEMS} 条记录` }, 400);
          }
          const item = sanitizeItem(body);
          if (item.summary) {
            item.summary = await ensureChineseSummary(env, item.summary);
          }
          items.unshift(item);
          await writeAnimeList(env, user, items);
          return jsonResponse({ item }, 201);
        } catch (err) {
          return jsonResponse({ error: err.message }, 400);
        }
      }

      if (pathname === "/api/anime/import" && method === "POST") {
        const body = await parseJsonBody(request);
        if (!body || !Array.isArray(body.items)) {
          return jsonResponse({ error: "请求体须包含 items 数组" }, 400);
        }
        if (body.items.length > MAX_USER_ITEMS) {
          return jsonResponse({ error: `单账号最多导入 ${MAX_USER_ITEMS} 条记录` }, 400);
        }
        try {
          const sanitized = body.items.map((x) => sanitizeItem(x));
          await writeAnimeList(env, user, sanitized);
          return jsonResponse({ items: sanitized });
        } catch (err) {
          return jsonResponse({ error: err.message }, 400);
        }
      }

      if (pathname === "/api/anime/enrich-all" && method === "POST") {
        const body = (await parseJsonBody(request)) || {};
        const force = Boolean(body.force);
        const [items, rt] = await Promise.all([
          readAnimeList(env, user),
          resolveTmdbRuntime(env),
        ]);
        const pendingIndexes = [];
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          const mt = item.mediaType || "anime";
          if (mt !== "anime" && !rt.useTmdbFor(mt)) continue;
          if (!force && item.cover && item.summary && (item.studio || item.directors) && item.airDate) continue;
          pendingIndexes.push(i);
        }
        const batchIndexes = pendingIndexes.slice(0, 12);
        const remaining = Math.max(0, pendingIndexes.length - batchIndexes.length);
        let updatedCount = 0;
        const nextItems = items.slice();

        for (let offset = 0; offset < batchIndexes.length; offset += 3) {
          const slice = batchIndexes.slice(offset, offset + 3);
          await Promise.all(
            slice.map(async (idx) => {
              const item = nextItems[idx];
              try {
                const meta = await resolveItemMeta(env, rt, item);
                if (!meta) return;
                const merged = mergeBgmMetadata(item, meta, force);
                if (merged.summary) {
                  merged.summary = await ensureChineseSummary(env, merged.summary);
                }
                if (
                  merged.cover !== item.cover ||
                  merged.summary !== item.summary ||
                  merged.studio !== item.studio ||
                  merged.airDate !== item.airDate ||
                  merged.directors !== item.directors ||
                  merged.actors !== item.actors ||
                  merged.bgmId !== item.bgmId ||
                  merged.tmdbId !== item.tmdbId ||
                  merged.tmdbScore !== item.tmdbScore ||
                  merged.imdbId !== item.imdbId
                ) {
                  nextItems[idx] = merged;
                  updatedCount++;
                }
              } catch {}
            })
          );
        }

        if (updatedCount > 0) {
          await writeAnimeList(env, user, nextItems);
        }
        return jsonResponse({ updated: updatedCount, remaining, items: nextItems });
      }

      if (pathname === "/api/watch-review" && method === "GET") {
        if (!user) return jsonResponse({ error: "请先登录" }, 401);
        const year = (url.searchParams.get("year") || "").trim();
        if (!/^\d{4}$/.test(year)) return jsonResponse({ error: "年份须为四位数字" }, 400);
        const items = await readAnimeList(env, user);
        const yearNum = Number(year);
        const allMonths = Array.from({ length: 12 }, (_, i) => ({ month: `${year}-${String(i + 1).padStart(2, "0")}`, facts: 0, works: 0 }));
        let totalFacts = 0, totalNotes = 0, totalCompleted = 0, totalWorks = 0, ratingSum = 0, ratingCount = 0;
        const monthUnknown = { facts: 0, works: 0 };
        const scanItems = items.slice(0, 45);
        for (let i = 0; i < scanItems.length; i += 8) {
          const batch = scanItems.slice(i, i + 8);
          const histories = await Promise.all(
            batch.map((item) => readWatchHistory(env, user.uid, item.id))
          );
          for (let j = 0; j < batch.length; j++) {
            const history = histories[j];
            if (!history.events.length && !history.rounds.length) continue;
            const review = buildAnnualReview(history, batch[j], yearNum);
            if (!review) continue;
            for (let m = 0; m < 12; m++) {
              allMonths[m].facts += review.months[m].facts;
              allMonths[m].works += review.months[m].works;
            }
            monthUnknown.facts += review.monthUnknown.facts;
            monthUnknown.works += review.monthUnknown.works;
            totalFacts += review.summary.activityFacts;
            totalNotes += review.summary.notes;
            totalCompleted += review.summary.completedRounds;
            totalWorks += review.summary.works;
            if (review.summary.avgRating) {
              ratingSum += review.summary.avgRating * (review.summary.ratingCount || 0);
              ratingCount += review.summary.ratingCount || 0;
            }
          }
        }
        return jsonResponse({
          year, months: allMonths,
          summary: { activityFacts: totalFacts, notes: totalNotes, works: totalWorks, completedRounds: totalCompleted, avgRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null, ratingCount },
          monthUnknown: { facts: monthUnknown.facts, works: monthUnknown.works },
        });
      }

      if (pathname.startsWith("/api/anime/")) {
        const rest = pathname.slice("/api/anime/".length);
        const isEnrich = rest.endsWith("/enrich");
        const isHistory = rest.endsWith("/history");
        const isAnimeSub = isEnrich || isHistory;
        const idRaw = isEnrich ? rest.slice(0, -"/enrich".length) : (isHistory ? rest.slice(0, -"/history".length) : rest);
        const id = decodeURIComponent(idRaw);
        if (!id || id.includes("/")) {
          return jsonResponse({ error: "Not Found" }, 404);
        }

        const items = await readAnimeList(env, user);
        const idx = items.findIndex((x) => x.id === id);
        if (idx === -1) {
          return jsonResponse({ error: "未找到该条目记录" }, 404);
        }

        if (isEnrich && method === "POST") {
          const body = (await parseJsonBody(request)) || {};
          try {
            const rt = await resolveTmdbRuntime(env);
            const explicitTmdb = body.tmdbId ? { tmdbId: body.tmdbId, tmdbType: body.tmdbType } : null;
            const meta = await resolveItemMeta(env, rt, items[idx], body.bgmId, explicitTmdb);
            if (!meta) {
              return jsonResponse({ error: "未匹配到元数据条目" }, 404);
            }
            const merged = mergeBgmMetadata(items[idx], meta, Boolean(body.force));
            if (merged.summary) {
              merged.summary = await ensureChineseSummary(env, merged.summary);
            }
            items[idx] = merged;
            await writeAnimeList(env, user, items);
            return jsonResponse({ item: merged });
          } catch (err) {
            return jsonResponse({ error: err.message }, 502);
          }
        }

        // 观看历程：读取
        if (isHistory && method === "GET") {
          const history = await readWatchHistory(env, user.uid, id);
          return jsonResponse({ history });
        }

        // 观看历程：手动操作
        if (isHistory && method === "POST") {
          const body = await parseJsonBody(request);
          if (!body || !body.action) return jsonResponse({ error: "缺少操作类型" }, 400);
          try {
            const result = await applyHistoryCommand(env, user.uid, id, items[idx], body);
            if (body.action === "start-rewatch") {
              items[idx] = {
                ...items[idx],
                status: "在追",
                watched: 0,
                updatedAt: todayString(),
              };
              await writeAnimeList(env, user, items);
              return jsonResponse({ ...result, item: items[idx] });
            }
            return jsonResponse(result);
          } catch (err) {
            return jsonResponse({ error: err.message }, 400);
          }
        }

        if (!isAnimeSub && method === "PATCH") {
          const body = await parseJsonBody(request);
          if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
          try {
            const prev = items[idx];
            const updated = sanitizeItem(body, prev);
            if (body.summary !== undefined && updated.summary) {
              updated.summary = await ensureChineseSummary(env, updated.summary);
            }
            items[idx] = updated;
            await writeAnimeList(env, user, items);
            if (prev.status !== updated.status || prev.watched !== updated.watched || prev.total !== updated.total) {
              try { await recordTransitionEvent(env, user.uid, id, updated, prev); } catch {}
            }
            return jsonResponse({ item: updated });
          } catch (err) {
            return jsonResponse({ error: err.message }, 400);
          }
        }

        if (!isAnimeSub && method === "DELETE") {
          items.splice(idx, 1);
          await writeAnimeList(env, user, items);
          if (env.ANIME_KV) {
            await env.ANIME_KV.delete(watchHistoryKey(user.uid, id)).catch(() => {});
          }
          return jsonResponse({ ok: true });
        }
      }

      return jsonResponse({ error: "Not Found" }, 404);
    }

    return new Response("Not Found", { status: 404 });
  },
};
