import {
  AUTH_CONFIG_KEY,
  AUTH_INVITES_KEY,
  AUTH_USERS_INDEX_KEY,
  AUTH_USER_PREFIX,
  D1_MAX_USER_ITEMS,
  LOGIN_RATE_WINDOW_SECONDS,
  MAX_PLAY_PROGRESS,
  MAX_USER_ITEMS,
  META_CONFIG_KEY,
  PLAY_PROGRESS_PREFIX,
  PLAY_SOURCES,
  PLAY_SOURCES_CONFIG_KEY,
  RANKING_CACHE_KEY,
  SEED_ITEMS,
  SESSION_COOKIE,
  STORAGE_KEY,
  TOKEN_CALENDAR_PREFIX,
  TOKEN_WEBHOOK_PREFIX,
  USER_INTEGRATIONS_PREFIX,
  USER_LIST_PREFIX,
  VALID_REG_MODES,
  VALID_TMDB_MODES,
  WATCH_HISTORY_MAX_EVENTS,
  WATCH_HISTORY_MAX_ROUNDS,
  WATCH_HISTORY_PREFIX,
} from "./constants.js";
import {
  normalizeRankTitle,
  parseCookies,
  randomHexToken,
  sanitizeCover,
  sanitizeInt,
  sanitizeItem,
  sanitizePositiveIntOrNull,
  sanitizeRating,
  sanitizeTags,
  sanitizeText,
  todayString,
  verifySessionToken,
} from "./sanitize.js";

export function getMaxUserItems(env) {
  return env && env.DB ? D1_MAX_USER_ITEMS : MAX_USER_ITEMS;
}

export function hasStorageBound(env) {
  return Boolean((env && env.DB) || (env && env.ANIME_KV));
}

export function getListStorageKey(user) {
  return user && user.role !== "admin" ? `${USER_LIST_PREFIX}${user.uid}` : STORAGE_KEY;
}

export async function invalidateRankingCache(env) {
  if (env && env.ANIME_KV) {
    try {
      await env.ANIME_KV.delete(RANKING_CACHE_KEY);
    } catch {}
  }
}

export async function clearDiscoverAndRankingCaches(env) {
  await invalidateRankingCache(env);
  if (!env || !env.ANIME_KV) return 0;
  let cleared = 0;
  const prefixes = ["cache_tmdb_discover_", "cache_bgm_discover_", "cache_vod_short_discover_"];
  for (const prefix of prefixes) {
    try {
      const listed = await env.ANIME_KV.list({ prefix, limit: 100 });
      const keys = Array.isArray(listed?.keys) ? listed.keys : [];
      if (keys.length > 0) {
        await Promise.all(keys.map((k) => env.ANIME_KV.delete(k.name).catch(() => {})));
        cleared += keys.length;
      }
    } catch {}
  }
  return cleared;
}

export async function readTotalItemsCount(env) {
  if (env && env.DB) {
    try {
      const row = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM items").first();
      return Number(row?.cnt || 0);
    } catch {
      return 0;
    }
  }
  return 0;
}

/* ---------------- Auth & Meta Config ---------------- */
function normalizeAuthConfig(raw) {
  const obj = raw && typeof raw === "object" ? raw : {};
  return {
    registrationMode: VALID_REG_MODES.includes(obj.registrationMode) ? obj.registrationMode : "invite",
    adminPasswordSalt: typeof obj.adminPasswordSalt === "string" ? obj.adminPasswordSalt : "",
    adminPasswordHash: typeof obj.adminPasswordHash === "string" ? obj.adminPasswordHash : "",
    adminPasswordUpdatedAt: typeof obj.adminPasswordUpdatedAt === "string" ? obj.adminPasswordUpdatedAt : "",
    adminSessionVersion: Math.max(0, Number(obj.adminSessionVersion) || 0),
  };
}

export async function readAuthConfig(env) {
  if (env && env.DB) {
    try {
      const row = await env.DB.prepare("SELECT value FROM app_config WHERE key = ?").bind(AUTH_CONFIG_KEY).first();
      if (row && row.value) {
        return normalizeAuthConfig(JSON.parse(row.value));
      }
    } catch {}
  }
  if (!env || !env.ANIME_KV) return normalizeAuthConfig(null);
  try {
    const raw = await env.ANIME_KV.get(AUTH_CONFIG_KEY, "json");
    if (raw && typeof raw === "object") {
      return normalizeAuthConfig(raw);
    }
  } catch {}
  return normalizeAuthConfig(null);
}

export async function writeAuthConfig(env, patch) {
  const current = await readAuthConfig(env);
  const next = normalizeAuthConfig({ ...current, ...(patch && typeof patch === "object" ? patch : {}) });
  const val = JSON.stringify(next);
  if (env && env.DB) {
    await env.DB.prepare("INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)")
      .bind(AUTH_CONFIG_KEY, val)
      .run();
    return next;
  }
  if (env && env.ANIME_KV) {
    await env.ANIME_KV.put(AUTH_CONFIG_KEY, val);
  }
  return next;
}

export async function readMetaConfig(env) {
  if (env && env.DB) {
    try {
      const row = await env.DB.prepare("SELECT value FROM app_config WHERE key = ?").bind(META_CONFIG_KEY).first();
      if (row && row.value) {
        const raw = JSON.parse(row.value);
        return {
          tmdbApiKey: typeof raw?.tmdbApiKey === "string" ? raw.tmdbApiKey.trim() : "",
          tmdbMode: VALID_TMDB_MODES.includes(raw?.tmdbMode) ? raw.tmdbMode : "tmdb",
        };
      }
    } catch {}
  }
  if (!env || !env.ANIME_KV) return { tmdbApiKey: "", tmdbMode: "tmdb" };
  try {
    const raw = await env.ANIME_KV.get(META_CONFIG_KEY, "json");
    if (raw && typeof raw === "object") {
      return {
        tmdbApiKey: typeof raw.tmdbApiKey === "string" ? raw.tmdbApiKey.trim() : "",
        tmdbMode: VALID_TMDB_MODES.includes(raw.tmdbMode) ? raw.tmdbMode : "tmdb",
      };
    }
  } catch {}
  return { tmdbApiKey: "", tmdbMode: "tmdb" };
}

export async function writeMetaConfig(env, cfg) {
  const tmdbApiKey = typeof cfg.tmdbApiKey === "string" ? cfg.tmdbApiKey.trim() : "";
  const tmdbMode = VALID_TMDB_MODES.includes(cfg.tmdbMode) ? cfg.tmdbMode : "tmdb";
  const val = JSON.stringify({ tmdbApiKey, tmdbMode });
  if (env && env.DB) {
    await env.DB.prepare("INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)")
      .bind(META_CONFIG_KEY, val)
      .run();
    return;
  }
  if (!env || !env.ANIME_KV) throw new Error("未绑定 ANIME_KV，无法保存配置");
  await env.ANIME_KV.put(META_CONFIG_KEY, val);
}

/* ---------------- Play Sources Config ---------------- */
function normalizePlaySourcesConfig(raw) {
  if (!raw || typeof raw !== "object") {
    return { version: 0, overrides: {}, customSources: [], subscriptions: [], updatedAt: "" };
  }
  return {
    version: Math.max(0, Number(raw.version) || 0),
    overrides:
      raw.overrides && typeof raw.overrides === "object" && !Array.isArray(raw.overrides)
        ? raw.overrides
        : {},
    customSources: Array.isArray(raw.customSources) ? raw.customSources.slice(0, 50) : [],
    subscriptions: Array.isArray(raw.subscriptions) ? raw.subscriptions.slice(0, 10) : [],
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
}

export async function readPlaySourcesConfig(env) {
  if (env && env.DB) {
    try {
      const row = await env.DB.prepare("SELECT value FROM app_config WHERE key = ?")
        .bind(PLAY_SOURCES_CONFIG_KEY)
        .first();
      if (row && row.value) {
        return normalizePlaySourcesConfig(JSON.parse(row.value));
      }
    } catch {}
  }
  if (!env || !env.ANIME_KV) {
    return normalizePlaySourcesConfig(null);
  }
  try {
    const raw = await env.ANIME_KV.get(PLAY_SOURCES_CONFIG_KEY, "json");
    return normalizePlaySourcesConfig(raw);
  } catch {}
  return normalizePlaySourcesConfig(null);
}

export async function writePlaySourcesConfig(env, cfg) {
  const norm = normalizePlaySourcesConfig(cfg);
  const payload = {
    version: Math.max(1, Number(norm.version) || 1),
    overrides: norm.overrides,
    customSources: norm.customSources.slice(0, 50),
    subscriptions: norm.subscriptions.slice(0, 10),
    updatedAt: new Date().toISOString(),
  };
  const val = JSON.stringify(payload);
  if (env && env.DB) {
    await env.DB.prepare("INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)")
      .bind(PLAY_SOURCES_CONFIG_KEY, val)
      .run();
    return payload;
  }
  if (!env || !env.ANIME_KV) throw new Error("未绑定 ANIME_KV，无法保存采集源配置");
  await env.ANIME_KV.put(PLAY_SOURCES_CONFIG_KEY, val);
  return payload;
}

export async function resolveEffectivePlaySources(env) {
  const cfg = await readPlaySourcesConfig(env);
  const builtinKeys = new Set(PLAY_SOURCES.map((s) => s.key));
  const builtin = PLAY_SOURCES.map((s) => {
    const ov = cfg.overrides && cfg.overrides[s.key];
    return {
      ...s,
      enabled: ov && typeof ov.enabled === "boolean" ? ov.enabled : Boolean(s.enabled),
      globalCdn: ov && typeof ov.globalCdn === "boolean" ? ov.globalCdn : Boolean(s.globalCdn),
      builtin: true,
      sourceOrigin: "builtin",
    };
  });
  const custom = [];
  for (const c of cfg.customSources || []) {
    if (!c || !c.key || builtinKeys.has(c.key) || !c.api) continue;
    custom.push({
      key: String(c.key),
      name: String(c.name || c.key),
      api: String(c.api),
      enabled: c.enabled !== false,
      globalCdn: Boolean(c.globalCdn),
      searchable: c.searchable !== false,
      builtin: false,
      sourceOrigin: String(c.sourceOrigin || "manual"),
    });
  }
  return {
    version: cfg.version || 0,
    sources: [...builtin, ...custom],
    subscriptions: cfg.subscriptions || [],
    updatedAt: cfg.updatedAt || "",
  };
}

/* ---------------- Invites ---------------- */
export async function readInvites(env) {
  if (env && env.DB) {
    const res = await env.DB.prepare(
      "SELECT code, max_uses, used_count, note, created_at, last_used_at FROM invites ORDER BY created_at DESC"
    ).all();
    return (res.results || []).map((r) => ({
      code: r.code,
      maxUses: Number(r.max_uses) || 0,
      usedCount: Number(r.used_count) || 0,
      note: r.note || "",
      createdAt: r.created_at || "",
      lastUsedAt: r.last_used_at || "",
    }));
  }
  if (!env || !env.ANIME_KV) return [];
  const raw = await env.ANIME_KV.get(AUTH_INVITES_KEY, "json");
  return Array.isArray(raw) ? raw : [];
}

export async function writeInvites(env, list) {
  if (env && env.DB) {
    const stmts = [env.DB.prepare("DELETE FROM invites")];
    for (const inv of Array.isArray(list) ? list : []) {
      if (!inv || !inv.code) continue;
      stmts.push(
        env.DB.prepare(
          "INSERT OR REPLACE INTO invites (code, max_uses, used_count, note, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?)"
        ).bind(
          String(inv.code),
          Number(inv.maxUses) || 0,
          Number(inv.usedCount) || 0,
          String(inv.note || ""),
          String(inv.createdAt || ""),
          String(inv.lastUsedAt || "")
        )
      );
    }
    await env.DB.batch(stmts);
    return;
  }
  await env.ANIME_KV.put(AUTH_INVITES_KEY, JSON.stringify(list));
}

export async function consumeInviteAtomic(env, rawCode, nowIso) {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) return { ok: false, code: "" };
  if (env && env.DB) {
    const res = await env.DB.prepare(
      "UPDATE invites SET used_count = used_count + 1, last_used_at = ? WHERE UPPER(code) = ? AND (max_uses = 0 OR used_count < max_uses)"
    )
      .bind(nowIso || new Date().toISOString(), code)
      .run();
    const changes = Number(res?.meta?.changes || 0);
    if (changes === 1) {
      const row = await env.DB.prepare("SELECT code FROM invites WHERE UPPER(code) = ?").bind(code).first().catch(() => null);
      return { ok: true, code: row?.code || code };
    }
    return { ok: false, code: "" };
  }
  const invites = await readInvites(env);
  const idx = invites.findIndex((inv) => String(inv.code || "").toUpperCase() === code);
  if (idx === -1) return { ok: false, code: "" };
  const inv = invites[idx];
  if (inv.maxUses > 0 && Number(inv.usedCount || 0) >= inv.maxUses) {
    return { ok: false, code: "" };
  }
  inv.usedCount = Number(inv.usedCount || 0) + 1;
  inv.lastUsedAt = nowIso || new Date().toISOString();
  await writeInvites(env, invites);
  return { ok: true, code: inv.code };
}

export async function releaseInviteAtomic(env, rawCode) {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) return;
  if (env && env.DB) {
    await env.DB.prepare(
      "UPDATE invites SET used_count = MAX(0, used_count - 1) WHERE UPPER(code) = ?"
    )
      .bind(code)
      .run()
      .catch(() => {});
    return;
  }
  const invites = await readInvites(env);
  const idx = invites.findIndex((inv) => String(inv.code || "").toUpperCase() === code);
  if (idx !== -1) {
    invites[idx].usedCount = Math.max(0, Number(invites[idx].usedCount || 0) - 1);
    await writeInvites(env, invites).catch(() => {});
  }
}

/* ---------------- Login Rate Limit ---------------- */
export async function checkLoginRateLimit(env, identifiers) {
  if (!env || !env.DB || !Array.isArray(identifiers) || identifiers.length === 0) {
    return { limited: false, retryAfter: 0 };
  }
  const now = Math.floor(Date.now() / 1000);
  try {
    const placeholders = identifiers.map(() => "?").join(", ");
    const res = await env.DB.prepare(
      `SELECT identifier, fail_count, window_start FROM login_attempts WHERE identifier IN (${placeholders})`
    )
      .bind(...identifiers.map((x) => x.id))
      .all();
    const map = new Map();
    for (const row of res.results || []) {
      map.set(row.identifier, row);
    }
    let maxRetry = 0;
    for (const entry of identifiers) {
      const row = map.get(entry.id);
      if (!row) continue;
      const winStart = Number(row.window_start) || 0;
      const failCount = Number(row.fail_count) || 0;
      const elapsed = now - winStart;
      if (elapsed >= 0 && elapsed < LOGIN_RATE_WINDOW_SECONDS && failCount >= entry.max) {
        const retry = Math.max(1, LOGIN_RATE_WINDOW_SECONDS - elapsed);
        if (retry > maxRetry) maxRetry = retry;
      }
    }
    return maxRetry > 0 ? { limited: true, retryAfter: maxRetry } : { limited: false, retryAfter: 0 };
  } catch {
    return { limited: false, retryAfter: 0 };
  }
}

export async function recordLoginFailure(env, identifiers) {
  if (!env || !env.DB || !Array.isArray(identifiers) || identifiers.length === 0) return;
  const now = Math.floor(Date.now() / 1000);
  try {
    const stmts = identifiers.map((entry) =>
      env.DB.prepare(
        `INSERT INTO login_attempts (identifier, fail_count, window_start) VALUES (?, 1, ?)
         ON CONFLICT(identifier) DO UPDATE SET
           fail_count = CASE WHEN (? - login_attempts.window_start) >= ? THEN 1 ELSE login_attempts.fail_count + 1 END,
           window_start = CASE WHEN (? - login_attempts.window_start) >= ? THEN ? ELSE login_attempts.window_start END`
      ).bind(
        entry.id,
        now,
        now,
        LOGIN_RATE_WINDOW_SECONDS,
        now,
        LOGIN_RATE_WINDOW_SECONDS,
        now
      )
    );
    stmts.push(
      env.DB.prepare("DELETE FROM login_attempts WHERE window_start < ?").bind(now - LOGIN_RATE_WINDOW_SECONDS * 2)
    );
    await env.DB.batch(stmts);
  } catch {}
}

export async function clearLoginFailures(env, identifiers) {
  if (!env || !env.DB || !Array.isArray(identifiers) || identifiers.length === 0) return;
  try {
    const placeholders = identifiers.map(() => "?").join(", ");
    await env.DB.prepare(`DELETE FROM login_attempts WHERE identifier IN (${placeholders})`)
      .bind(...identifiers.map((x) => x.id))
      .run();
  } catch {}
}

/* ---------------- Users & Auth ---------------- */
function rowToUserRecord(row) {
  if (!row) return null;
  return {
    uid: row.uid,
    username: row.username,
    usernameLower: row.username_lower,
    role: row.role === "admin" ? "admin" : "user",
    salt: row.salt || "",
    passwordHash: row.password_hash || "",
    createdAt: row.created_at || "",
    disabled: Boolean(row.disabled),
    invitedByCode: row.invited_by_code || "",
  };
}

export async function readUsersIndex(env) {
  if (env && env.DB) {
    const res = await env.DB.prepare("SELECT username_lower FROM users ORDER BY created_at DESC").all();
    return (res.results || []).map((r) => r.username_lower);
  }
  if (!env || !env.ANIME_KV) return [];
  const raw = await env.ANIME_KV.get(AUTH_USERS_INDEX_KEY, "json");
  return Array.isArray(raw) ? raw : [];
}

export async function writeUsersIndex(env, list) {
  if (env && env.DB) return;
  await env.ANIME_KV.put(AUTH_USERS_INDEX_KEY, JSON.stringify(list));
}

export async function readUserByUsername(env, usernameLower) {
  const clean = String(usernameLower || "").trim().toLowerCase();
  if (!clean) return null;
  if (env && env.DB) {
    const row = await env.DB.prepare("SELECT * FROM users WHERE username_lower = ?").bind(clean).first();
    return rowToUserRecord(row);
  }
  if (!env || !env.ANIME_KV) return null;
  return env.ANIME_KV.get(`${AUTH_USER_PREFIX}${clean}`, "json");
}

export async function writeUserRecord(env, record) {
  const clean = String(record.usernameLower || record.username || "").trim().toLowerCase();
  if (env && env.DB) {
    await env.DB.prepare(
      "INSERT OR REPLACE INTO users (username_lower, uid, username, salt, password_hash, role, created_at, disabled, invited_by_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
      .bind(
        clean,
        record.uid,
        record.username,
        record.salt || "",
        record.passwordHash || "",
        record.role || "user",
        record.createdAt || "",
        record.disabled ? 1 : 0,
        record.invitedByCode || ""
      )
      .run();
    return;
  }
  await env.ANIME_KV.put(`${AUTH_USER_PREFIX}${clean}`, JSON.stringify(record));
  const usersIndex = await readUsersIndex(env);
  if (!usersIndex.includes(clean)) {
    usersIndex.unshift(clean);
    await writeUsersIndex(env, usersIndex);
  }
}

export async function readAllUsersWithCounts(env) {
  if (env && env.DB) {
    const res = await env.DB.prepare(
      "SELECT u.uid, u.username, u.created_at, u.disabled, u.invited_by_code, COALESCE(c.cnt, 0) AS item_count FROM users u LEFT JOIN (SELECT uid, COUNT(*) AS cnt FROM items GROUP BY uid) c ON c.uid = u.uid ORDER BY u.created_at DESC"
    ).all();
    return (res.results || []).map((r) => ({
      uid: r.uid,
      username: r.username,
      createdAt: r.created_at || "",
      disabled: Boolean(r.disabled),
      invitedByCode: r.invited_by_code || "",
      itemCount: Number(r.item_count) || 0,
    }));
  }
  const usersIndex = await readUsersIndex(env);
  const rows = await Promise.all(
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
  );
  return rows.filter(Boolean);
}

export async function deleteUserAndData(env, usernameLower, uid) {
  const clean = String(usernameLower || "").trim().toLowerCase();
  if (env && env.DB) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM users WHERE username_lower = ?").bind(clean),
      env.DB.prepare("DELETE FROM items WHERE uid = ?").bind(uid),
      env.DB.prepare("DELETE FROM watch_history WHERE uid = ?").bind(uid),
      env.DB.prepare("DELETE FROM play_progress WHERE uid = ?").bind(uid),
      env.DB.prepare("DELETE FROM user_integrations WHERE uid = ?").bind(uid),
    ]);
    await invalidateRankingCache(env);
    return;
  }
  await env.ANIME_KV.delete(`${AUTH_USER_PREFIX}${clean}`);
  await env.ANIME_KV.delete(`${USER_LIST_PREFIX}${uid}`);
  const usersIndex = await readUsersIndex(env);
  await writeUsersIndex(env, usersIndex.filter((u) => u !== clean));
  await invalidateRankingCache(env);
}

export async function getAuthenticatedUser(request, env) {
  const cookies = parseCookies(request);
  const session = await verifySessionToken(cookies[SESSION_COOKIE], env.ACCESS_PASSWORD);
  if (!session) return null;
  if (session.role === "admin") {
    const authCfg = await readAuthConfig(env);
    const sv = authCfg.adminSessionVersion || 0;
    if ((session.sv || 0) !== sv) {
      return null;
    }
    return { uid: "admin", username: "admin", role: "admin", sv };
  }
  if (!hasStorageBound(env)) return null;
  const record = await readUserByUsername(env, String(session.username || "").toLowerCase());
  if (!record || record.uid !== session.uid || record.disabled) {
    return null;
  }
  return { uid: record.uid, username: record.username, role: "user" };
}

/* ---------------- Items (D1 Primary / KV Fallback) ---------------- */
function rowToItem(row) {
  let tags = [];
  if (typeof row.tags === "string" && row.tags) {
    try {
      const parsed = JSON.parse(row.tags);
      if (Array.isArray(parsed)) tags = parsed;
    } catch {}
  } else if (Array.isArray(row.tags)) {
    tags = row.tags;
  }
  return {
    id: row.id,
    mediaType: row.media_type || "anime",
    title: row.title,
    status: row.status || "想看",
    watched: Number(row.watched) || 0,
    total: Number(row.total) || 0,
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
    tags,
    note: row.note || "",
    cover: row.cover || "",
    summary: row.summary || "",
    originalTitle: row.original_title || "",
    airDate: row.air_date || "",
    studio: row.studio || "",
    bgmId: row.bgm_id !== null && row.bgm_id !== undefined ? Number(row.bgm_id) : null,
    bgmScore: row.bgm_score !== null && row.bgm_score !== undefined ? Number(row.bgm_score) : null,
    bgmRank: row.bgm_rank !== null && row.bgm_rank !== undefined ? Number(row.bgm_rank) : null,
    doubanId: row.douban_id || "",
    doubanScore: row.douban_score !== null && row.douban_score !== undefined ? Number(row.douban_score) : null,
    imdbId: row.imdb_id || "",
    tmdbId: row.tmdb_id !== null && row.tmdb_id !== undefined ? Number(row.tmdb_id) : null,
    tmdbType: row.tmdb_type || "",
    tmdbScore: row.tmdb_score !== null && row.tmdb_score !== undefined ? Number(row.tmdb_score) : null,
    directors: row.directors || "",
    actors: row.actors || "",
    createdAt: row.created_at || "",
    updatedAt: row.updated_at || "",
  };
}

function prepareItemUpsert(db, uid, it) {
  return db
    .prepare(
      "INSERT OR REPLACE INTO items (uid, id, rev, media_type, title, status, watched, total, rating, tags, note, cover, summary, original_title, air_date, studio, directors, actors, bgm_id, bgm_score, bgm_rank, douban_id, douban_score, imdb_id, tmdb_id, tmdb_type, tmdb_score, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .bind(
      uid,
      it.id,
      it.updatedAt || "v1",
      it.mediaType || "anime",
      it.title,
      it.status || "想看",
      Number(it.watched) || 0,
      Number(it.total) || 0,
      it.rating !== null && it.rating !== undefined ? Number(it.rating) : null,
      JSON.stringify(Array.isArray(it.tags) ? it.tags : []),
      it.note || "",
      it.cover || "",
      it.summary || "",
      it.originalTitle || "",
      it.airDate || "",
      it.studio || "",
      it.directors || "",
      it.actors || "",
      it.bgmId !== null && it.bgmId !== undefined ? Number(it.bgmId) : null,
      it.bgmScore !== null && it.bgmScore !== undefined ? Number(it.bgmScore) : null,
      it.bgmRank !== null && it.bgmRank !== undefined ? Number(it.bgmRank) : null,
      it.doubanId || "",
      it.doubanScore !== null && it.doubanScore !== undefined ? Number(it.doubanScore) : null,
      it.imdbId || "",
      it.tmdbId !== null && it.tmdbId !== undefined ? Number(it.tmdbId) : null,
      it.tmdbType || "",
      it.tmdbScore !== null && it.tmdbScore !== undefined ? Number(it.tmdbScore) : null,
      it.createdAt || "",
      it.updatedAt || ""
    );
}

export async function readAnimeList(env, user = { uid: "admin", role: "admin" }) {
  if (env && env.DB) {
    const res = await env.DB.prepare(
      "SELECT * FROM items WHERE uid = ? ORDER BY updated_at DESC, rowid DESC"
    )
      .bind(user.uid)
      .all();
    const rows = res.results || [];
    if (rows.length > 0) return rows.map(rowToItem);
    if (user.role === "admin") {
      const flag = await env.DB.prepare("SELECT value FROM app_config WHERE key = ?")
        .bind("seeded_admin_v1")
        .first()
        .catch(() => null);
      if (!flag) {
        const seeded = SEED_ITEMS.map((item) => sanitizeItem(item));
        const stmts = [
          env.DB.prepare("INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)").bind("seeded_admin_v1", "1"),
          ...seeded.map((it) => prepareItemUpsert(env.DB, user.uid, it)),
        ];
        await env.DB.batch(stmts);
        return seeded;
      }
    }
    return [];
  }

  if (!env || !env.ANIME_KV) {
    throw new Error("未绑定 D1 或 ANIME_KV 存储");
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

export async function countAnimeItems(env, user = { uid: "admin", role: "admin" }) {
  if (env && env.DB) {
    const row = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM items WHERE uid = ?")
      .bind(user.uid)
      .first();
    return Number(row?.cnt || 0);
  }
  const items = await readAnimeList(env, user);
  return items.length;
}

export async function readAnimeItemById(env, user, itemId) {
  if (env && env.DB) {
    const row = await env.DB.prepare("SELECT * FROM items WHERE uid = ? AND id = ?")
      .bind(user.uid, itemId)
      .first();
    return row ? rowToItem(row) : null;
  }
  const items = await readAnimeList(env, user);
  return items.find((x) => x.id === itemId) || null;
}

export async function writeAnimeList(env, user, items) {
  if (env && env.DB) {
    const curRes = await env.DB.prepare("SELECT id FROM items WHERE uid = ?").bind(user.uid).all();
    const existingIds = (curRes.results || []).map((r) => r.id);
    const keepIds = new Set(items.map((x) => x.id));
    const deleteIds = existingIds.filter((id) => !keepIds.has(id));

    const stmts = [];
    for (const delId of deleteIds) {
      stmts.push(env.DB.prepare("DELETE FROM items WHERE uid = ? AND id = ?").bind(user.uid, delId));
    }
    for (const it of items) {
      stmts.push(prepareItemUpsert(env.DB, user.uid, it));
    }
    if (user.role === "admin") {
      stmts.push(env.DB.prepare("INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)").bind("seeded_admin_v1", "1"));
    }
    for (let i = 0; i < stmts.length; i += 80) {
      await env.DB.batch(stmts.slice(i, i + 80));
    }
    await invalidateRankingCache(env);
    return;
  }
  await env.ANIME_KV.put(getListStorageKey(user), JSON.stringify(items));
  await invalidateRankingCache(env);
}

export async function upsertAnimeItem(env, user, item) {
  if (env && env.DB) {
    await prepareItemUpsert(env.DB, user.uid, item).run();
    await invalidateRankingCache(env);
    return;
  }
  const items = await readAnimeList(env, user);
  const idx = items.findIndex((x) => x.id === item.id);
  if (idx !== -1) items[idx] = item;
  else items.unshift(item);
  await writeAnimeList(env, user, items);
}

export async function deleteAnimeItem(env, user, itemId) {
  if (env && env.DB) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM items WHERE uid = ? AND id = ?").bind(user.uid, itemId),
      env.DB.prepare("DELETE FROM watch_history WHERE uid = ? AND item_id = ?").bind(user.uid, itemId),
    ]);
    await invalidateRankingCache(env);
    return;
  }
  const items = await readAnimeList(env, user);
  const idx = items.findIndex((x) => x.id === itemId);
  if (idx !== -1) {
    items.splice(idx, 1);
    await writeAnimeList(env, user, items);
  }
  if (env.ANIME_KV) {
    await env.ANIME_KV.delete(watchHistoryKey(user.uid, itemId)).catch(() => {});
  }
}

/* ---------------- Watch History ---------------- */
export function watchHistoryKey(uid, itemId) {
  return WATCH_HISTORY_PREFIX + uid + ":" + itemId;
}

export function emptyRound() {
  return { roundNumber: 0, isCurrent: false, status: "", watchedEps: 0, totalEps: 0, startedOn: "", completedOn: "", rating: null, note: "", voided: false };
}

export function emptyHistoryShell() {
  return { version: 1, revision: 0, rounds: [], events: [] };
}

export async function readWatchHistory(env, uid, itemId) {
  if (!uid || !itemId) return emptyHistoryShell();
  if (env && env.DB) {
    try {
      const row = await env.DB.prepare("SELECT doc FROM watch_history WHERE uid = ? AND item_id = ?")
        .bind(uid, itemId)
        .first();
      if (row && row.doc) {
        const raw = JSON.parse(row.doc);
        if (raw && typeof raw === "object" && Array.isArray(raw.rounds)) {
          return { version: 1, revision: raw.revision || 0, rounds: raw.rounds || [], events: Array.isArray(raw.events) ? raw.events : [] };
        }
      }
    } catch {}
    return emptyHistoryShell();
  }
  if (!env || !env.ANIME_KV) return emptyHistoryShell();
  try {
    const raw = await env.ANIME_KV.get(watchHistoryKey(uid, itemId), "json");
    if (raw && typeof raw === "object" && Array.isArray(raw.rounds)) {
      return { version: 1, revision: raw.revision || 0, rounds: raw.rounds || [], events: Array.isArray(raw.events) ? raw.events : [] };
    }
  } catch {}
  return emptyHistoryShell();
}

export async function readAllWatchHistoriesForUser(env, uid, itemsFallback = []) {
  const map = new Map();
  if (env && env.DB) {
    const res = await env.DB.prepare("SELECT item_id, doc FROM watch_history WHERE uid = ?").bind(uid).all();
    for (const row of res.results || []) {
      try {
        const raw = JSON.parse(row.doc);
        if (raw && typeof raw === "object" && Array.isArray(raw.rounds)) {
          map.set(row.item_id, { version: 1, revision: raw.revision || 0, rounds: raw.rounds || [], events: Array.isArray(raw.events) ? raw.events : [] });
        }
      } catch {}
    }
    return map;
  }
  const scanItems = itemsFallback.slice(0, 45);
  for (let i = 0; i < scanItems.length; i += 8) {
    const batch = scanItems.slice(i, i + 8);
    const histories = await Promise.all(batch.map((item) => readWatchHistory(env, uid, item.id)));
    for (let j = 0; j < batch.length; j++) {
      if (histories[j].events.length || histories[j].rounds.length) {
        map.set(batch[j].id, histories[j]);
      }
    }
  }
  return map;
}

export async function writeWatchHistory(env, uid, itemId, history) {
  if (!uid || !itemId) return;
  if (history.rounds.length > WATCH_HISTORY_MAX_ROUNDS) history.rounds = history.rounds.slice(-WATCH_HISTORY_MAX_ROUNDS);
  if (history.events.length > WATCH_HISTORY_MAX_EVENTS) history.events = history.events.slice(-WATCH_HISTORY_MAX_EVENTS);
  history.revision = (history.revision || 0) + 1;
  const serialized = JSON.stringify(history);
  if (env && env.DB) {
    await env.DB.prepare(
      "INSERT OR REPLACE INTO watch_history (uid, item_id, revision, doc, updated_at) VALUES (?, ?, ?, ?, ?)"
    )
      .bind(uid, itemId, history.revision, serialized, new Date().toISOString())
      .run();
    return history;
  }
  if (!env || !env.ANIME_KV) return;
  await env.ANIME_KV.put(watchHistoryKey(uid, itemId), serialized);
  return history;
}

export function ensureBaselineRound(history, item) {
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

export async function recordTransitionEvent(env, uid, itemId, item, prevItem, occurredOn = "") {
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

export async function applyHistoryCommand(env, uid, itemId, item, command) {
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

export function buildAnnualReview(history, item, year) {
  const yearPrefix = String(year);
  const undoneVersions = new Set();
  for (const e of history.events) {
    if (e.action === "undo" && e.targetRevision) undoneVersions.add(e.targetRevision);
  }
  const activeEvents = history.events.filter((e) => e.action !== "undo" && !undoneVersions.has(e.version));
  const months = Array.from({ length: 12 }, (_, i) => ({ month: `${yearPrefix}-${String(i + 1).padStart(2, "0")}`, facts: 0, works: 0 }));
  const monthWorkSets = Array.from({ length: 12 }, () => new Set());
  const monthUnknown = { facts: 0, workSet: new Set() };
  let notes = 0, activityFacts = 0;
  const worksSet = new Set();
  for (const e of activeEvents) {
    const occ = e.occurredOn || "";
    if (!occ.startsWith(yearPrefix)) continue;
    activityFacts++;
    worksSet.add(item.id);
    if (e.action === "note" || e.action === "memory") notes++;
    const mMatch = /^(\d{4})-(\d{2})/.exec(occ);
    if (mMatch) {
      const mIdx = Number(mMatch[2]) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        months[mIdx].facts++;
        monthWorkSets[mIdx].add(item.id);
      }
    } else {
      monthUnknown.facts++;
      monthUnknown.workSet.add(item.id);
    }
  }
  for (let i = 0; i < 12; i++) months[i].works = monthWorkSets[i].size;
  const completedRounds = history.rounds.filter((r) => !r.voided && r.completedOn && r.completedOn.startsWith(yearPrefix)).length;
  const ratings = history.rounds.filter((r) => !r.voided && r.rating != null && r.completedOn && r.completedOn.startsWith(yearPrefix)).map((r) => r.rating);
  const avgRating = ratings.length > 0 ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null;
  if (!activityFacts && !completedRounds && !notes) return null;
  return {
    year: Number(year), months, monthUnknown: { facts: monthUnknown.facts, works: monthUnknown.workSet.size },
    summary: { activityFacts, notes, works: worksSet.size, completedRounds, avgRating, ratingCount: ratings.length },
  };
}

/* ---------------- Play Progress ---------------- */
export function getPlayProgressKey(user) {
  return `${PLAY_PROGRESS_PREFIX}${user.uid}`;
}

export async function readPlayProgress(env, user) {
  if (env && env.DB) {
    const res = await env.DB.prepare("SELECT key, record FROM play_progress WHERE uid = ?").bind(user.uid).all();
    const map = {};
    for (const row of res.results || []) {
      try {
        map[row.key] = JSON.parse(row.record);
      } catch {}
    }
    return map;
  }
  if (!env || !env.ANIME_KV) return {};
  const raw = await env.ANIME_KV.get(getPlayProgressKey(user), "json");
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

export async function writePlayProgress(env, user, map) {
  if (env && env.DB) {
    const stmts = [env.DB.prepare("DELETE FROM play_progress WHERE uid = ?").bind(user.uid)];
    for (const [k, rec] of Object.entries(map || {})) {
      stmts.push(
        env.DB.prepare("INSERT OR REPLACE INTO play_progress (uid, key, record, updated_at) VALUES (?, ?, ?, ?)")
          .bind(user.uid, k, JSON.stringify(rec), rec.updatedAt || "")
      );
    }
    for (let i = 0; i < stmts.length; i += 80) {
      await env.DB.batch(stmts.slice(i, i + 80));
    }
    return;
  }
  await env.ANIME_KV.put(getPlayProgressKey(user), JSON.stringify(map));
}

export async function upsertPlayProgressRecord(env, user, rec) {
  const mergeWithExisting = (existing) => {
    const prev = existing && typeof existing === "object" ? existing : {};
    const prevWatched = Array.isArray(prev.watchedEps) ? prev.watchedEps : [];
    const nextWatched = Array.isArray(rec.watchedEps) ? rec.watchedEps : [];
    const mergedWatched = Array.from(
      new Set(
        [...prevWatched, ...nextWatched]
          .map((v) => Math.round(Number(v)))
          .filter((v) => Number.isFinite(v) && v > 0 && v <= 9999)
      )
    )
      .sort((a, b) => a - b)
      .slice(0, 200);
    return {
      ...prev,
      ...rec,
      cover: rec.cover || prev.cover || "",
      sourceId: rec.sourceId || prev.sourceId || "",
      bgmId: rec.bgmId || prev.bgmId || null,
      tmdbId: rec.tmdbId || prev.tmdbId || null,
      tmdbType: rec.tmdbType || prev.tmdbType || "",
      total: rec.total > 0 ? rec.total : (Number(prev.total) || 0),
      watchedEps: mergedWatched,
      skipIntro: rec.skipIntro !== undefined ? rec.skipIntro : (Number(prev.skipIntro) || 0),
      skipOutro: rec.skipOutro !== undefined ? rec.skipOutro : (Number(prev.skipOutro) || 0),
      updatedAt: rec.updatedAt || new Date().toISOString(),
    };
  };

  if (env && env.DB) {
    let existing = null;
    try {
      const row = await env.DB.prepare("SELECT record FROM play_progress WHERE uid = ? AND key = ?")
        .bind(user.uid, rec.key)
        .first();
      if (row && row.record) existing = JSON.parse(row.record);
    } catch {}
    const merged = mergeWithExisting(existing);
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO play_progress (uid, key, record, updated_at) VALUES (?, ?, ?, ?)")
        .bind(user.uid, merged.key, JSON.stringify(merged), merged.updatedAt),
      env.DB.prepare(
        "DELETE FROM play_progress WHERE uid = ? AND key NOT IN (SELECT key FROM play_progress WHERE uid = ? ORDER BY updated_at DESC LIMIT ?)"
      ).bind(user.uid, user.uid, MAX_PLAY_PROGRESS),
    ]);
    return merged;
  }
  const map = await readPlayProgress(env, user);
  const merged = mergeWithExisting(map[rec.key]);
  map[merged.key] = merged;
  const keys = Object.keys(map);
  if (keys.length > MAX_PLAY_PROGRESS) {
    keys
      .sort((a, b) => String(map[a].updatedAt || "").localeCompare(String(map[b].updatedAt || "")))
      .slice(0, keys.length - MAX_PLAY_PROGRESS)
      .forEach((k) => delete map[k]);
  }
  await writePlayProgress(env, user, map);
  return merged;
}

export async function deletePlayProgressRecord(env, user, key) {
  const cleanKey = String(key || "").trim().slice(0, 160);
  if (!cleanKey) return false;
  if (env && env.DB) {
    await env.DB.prepare("DELETE FROM play_progress WHERE uid = ? AND key = ?")
      .bind(user.uid, cleanKey)
      .run();
    return true;
  }
  const map = await readPlayProgress(env, user);
  if (Object.prototype.hasOwnProperty.call(map, cleanKey)) {
    delete map[cleanKey];
    await writePlayProgress(env, user, map);
  }
  return true;
}

/* ---------------- User Integrations & Tokens ---------------- */
function rowToIntegrations(row) {
  if (!row) return null;
  let logs = [];
  try {
    const parsed = JSON.parse(row.webhook_logs || "[]");
    if (Array.isArray(parsed)) logs = parsed;
  } catch {}
  return {
    uid: row.uid,
    username: row.username || "",
    role: row.role === "admin" ? "admin" : "user",
    calendarToken: row.calendar_token,
    webhookToken: row.webhook_token,
    apiToken: row.api_token,
    autoAddUnknown: Boolean(row.auto_add_unknown),
    webhookLogs: logs,
  };
}

export async function getOrCreateUserIntegrations(env, user) {
  if (env && env.DB) {
    const row = await env.DB.prepare("SELECT * FROM user_integrations WHERE uid = ?").bind(user.uid).first();
    let cfg = rowToIntegrations(row);
    let dirty = false;
    if (!cfg) {
      cfg = {
        uid: user.uid,
        username: user.username,
        role: user.role,
        calendarToken: randomHexToken(16),
        webhookToken: randomHexToken(16),
        apiToken: randomHexToken(16),
        autoAddUnknown: false,
        webhookLogs: [],
      };
      dirty = true;
    } else {
      if (!cfg.calendarToken) { cfg.calendarToken = randomHexToken(16); dirty = true; }
      if (!cfg.webhookToken) { cfg.webhookToken = randomHexToken(16); dirty = true; }
      if (!cfg.apiToken) { cfg.apiToken = randomHexToken(16); dirty = true; }
    }
    if (dirty) {
      await saveUserIntegrations(env, user, cfg);
    }
    return cfg;
  }

  if (!env || !env.ANIME_KV) throw new Error("未绑定 D1 或 ANIME_KV 存储");
  const key = `${USER_INTEGRATIONS_PREFIX}${user.uid}`;
  let cfg = await env.ANIME_KV.get(key, "json");
  let dirty = false;
  if (!cfg || typeof cfg !== "object") {
    cfg = {
      uid: user.uid,
      username: user.username,
      role: user.role,
      calendarToken: randomHexToken(16),
      webhookToken: randomHexToken(16),
      apiToken: randomHexToken(16),
      autoAddUnknown: false,
      webhookLogs: [],
    };
    dirty = true;
  } else {
    if (!cfg.calendarToken) { cfg.calendarToken = randomHexToken(16); dirty = true; }
    if (!cfg.webhookToken) { cfg.webhookToken = randomHexToken(16); dirty = true; }
    if (!cfg.apiToken) { cfg.apiToken = randomHexToken(16); dirty = true; }
    if (!Array.isArray(cfg.webhookLogs)) { cfg.webhookLogs = []; dirty = true; }
    cfg.uid = user.uid;
    cfg.username = user.username;
    cfg.role = user.role;
  }
  if (dirty) {
    const ref = JSON.stringify({ uid: user.uid, username: user.username, role: user.role });
    await Promise.all([
      env.ANIME_KV.put(key, JSON.stringify(cfg)),
      env.ANIME_KV.put(`${TOKEN_CALENDAR_PREFIX}${cfg.calendarToken}`, ref),
      env.ANIME_KV.put(`${TOKEN_WEBHOOK_PREFIX}${cfg.webhookToken}`, ref),
      env.ANIME_KV.put(`token_api_v1:${cfg.apiToken}`, ref),
    ]);
  }
  return cfg;
}

export async function saveUserIntegrations(env, user, cfg) {
  if (env && env.DB) {
    await env.DB.prepare(
      "INSERT OR REPLACE INTO user_integrations (uid, username, role, calendar_token, webhook_token, api_token, auto_add_unknown, webhook_logs, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
      .bind(
        user.uid,
        user.username || cfg.username || "",
        user.role || cfg.role || "user",
        cfg.calendarToken,
        cfg.webhookToken,
        cfg.apiToken,
        cfg.autoAddUnknown ? 1 : 0,
        JSON.stringify(Array.isArray(cfg.webhookLogs) ? cfg.webhookLogs : []),
        new Date().toISOString()
      )
      .run();
    return;
  }
  await env.ANIME_KV.put(`${USER_INTEGRATIONS_PREFIX}${user.uid}`, JSON.stringify(cfg));
}

export async function rotateUserIntegrationToken(env, user, which) {
  const cfg = await getOrCreateUserIntegrations(env, user);
  const nextTok = randomHexToken(16);
  const field = which === "calendar" ? "calendarToken" : which === "api" ? "apiToken" : "webhookToken";
  const oldTok = cfg[field];
  cfg[field] = nextTok;
  if (env && env.DB) {
    await saveUserIntegrations(env, user, cfg);
    return cfg;
  }
  const prefix = which === "calendar" ? TOKEN_CALENDAR_PREFIX : which === "api" ? "token_api_v1:" : TOKEN_WEBHOOK_PREFIX;
  const ref = JSON.stringify({ uid: user.uid, username: user.username, role: user.role });
  await Promise.all([
    oldTok ? env.ANIME_KV.delete(`${prefix}${oldTok}`) : Promise.resolve(),
    env.ANIME_KV.put(`${prefix}${nextTok}`, ref),
    env.ANIME_KV.put(`${USER_INTEGRATIONS_PREFIX}${user.uid}`, JSON.stringify(cfg)),
  ]);
  return cfg;
}

export async function resolveUserByToken(env, kindOrPrefix, token, fieldNameOpt) {
  if (!token || !/^[a-f0-9]{16,64}$/i.test(token)) return null;
  const cleanToken = token.toLowerCase();
  let kind = kindOrPrefix;
  if (kindOrPrefix === TOKEN_CALENDAR_PREFIX) kind = "calendar";
  else if (kindOrPrefix === TOKEN_WEBHOOK_PREFIX) kind = "webhook";
  else if (kindOrPrefix === "token_api_v1:") kind = "api";

  if (env && env.DB) {
    const col = kind === "calendar" ? "calendar_token" : kind === "api" ? "api_token" : "webhook_token";
    const row = await env.DB.prepare(
      `SELECT i.*, u.disabled AS user_disabled FROM user_integrations i LEFT JOIN users u ON u.uid = i.uid WHERE i.${col} = ?`
    )
      .bind(cleanToken)
      .first();
    if (!row) return null;
    if (row.role !== "admin" && row.user_disabled) return null;
    const cfg = rowToIntegrations(row);
    return {
      user: { uid: cfg.uid, username: cfg.username || "admin", role: cfg.role },
      config: cfg,
    };
  }

  if (!env || !env.ANIME_KV) return null;
  const prefix = kind === "calendar" ? TOKEN_CALENDAR_PREFIX : kind === "api" ? "token_api_v1:" : TOKEN_WEBHOOK_PREFIX;
  const fieldName = fieldNameOpt || (kind === "calendar" ? "calendarToken" : kind === "api" ? "apiToken" : "webhookToken");
  const ref = await env.ANIME_KV.get(`${prefix}${cleanToken}`, "json");
  if (!ref || !ref.uid) return null;
  const cfg = await env.ANIME_KV.get(`${USER_INTEGRATIONS_PREFIX}${ref.uid}`, "json");
  if (!cfg || String(cfg[fieldName] || "").toLowerCase() !== cleanToken) return null;
  if (ref.role !== "admin") {
    const uRec = await env.ANIME_KV.get(`${AUTH_USER_PREFIX}${String(ref.username || "").toLowerCase()}`, "json");
    if (!uRec || uRec.disabled) return null;
  }
  return {
    user: { uid: ref.uid, username: ref.username, role: ref.role === "user" ? "user" : "admin" },
    config: cfg,
  };
}

/* ---------------- Community Rankings ---------------- */
export async function computeCommunityRankings(env, refresh = false) {
  if (!hasStorageBound(env)) {
    throw new Error("未绑定 D1 或 ANIME_KV 存储");
  }
  if (!refresh && env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(RANKING_CACHE_KEY, "json");
    if (cached && Array.isArray(cached.items)) {
      return cached;
    }
  }

  const userLists = [];
  if (env.DB) {
    const [uRes, iRes] = await Promise.all([
      env.DB.prepare("SELECT uid, username, disabled FROM users").all(),
      env.DB.prepare("SELECT * FROM items WHERE status IN ('在追', '想看')").all(),
    ]);
    const activeUsers = new Map([["admin", "admin"]]);
    for (const u of uRes.results || []) {
      if (!u.disabled && u.uid) activeUsers.set(u.uid, u.username || u.uid);
    }
    const grouped = new Map();
    for (const row of iRes.results || []) {
      if (!activeUsers.has(row.uid)) continue;
      let arr = grouped.get(row.uid);
      if (!arr) {
        arr = [];
        grouped.set(row.uid, arr);
      }
      arr.push(rowToItem(row));
    }
    for (const [uid, username] of activeUsers.entries()) {
      const items = grouped.get(uid) || [];
      if (uid === "admin" || items.length > 0) {
        userLists.push({ uid, username, items });
      }
    }
  } else {
    const [adminRaw, usersIndex] = await Promise.all([
      env.ANIME_KV.get(STORAGE_KEY, "json"),
      readUsersIndex(env),
    ]);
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
  }

  const activeUserCount = userLists.length;
  const groups = new Map();
  const titleKeyToGroupKey = new Map();

  for (const { uid, username, items } of userLists) {
    for (const item of items) {
      if (!item || (item.status !== "在追" && item.status !== "想看")) continue;
      const mediaType =
        item.mediaType === "movie" || item.mediaType === "tv" || item.mediaType === "short" ? item.mediaType : "anime";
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
  if (env.ANIME_KV) {
    await env.ANIME_KV.put(RANKING_CACHE_KEY, JSON.stringify(payload), { expirationTtl: 600 }).catch(() => {});
  }
  return payload;
}

/* ---------------- Per-User Cloud IPTV Sources ---------------- */
export function normalizeIptvSourcesPayload(raw) {
  const obj = raw && typeof raw === "object" ? raw : {};
  const listRaw = Array.isArray(obj.sources) ? obj.sources : [];
  const seenUrls = new Set();
  const seenIds = new Set();
  const sources = [];
  for (const item of listRaw) {
    if (!item || typeof item !== "object") continue;
    const url = typeof item.url === "string" ? item.url.trim().slice(0, 1000) : "";
    if (!url || (!/^https?:\/\//i.test(url))) continue;
    const urlKey = url.toLowerCase();
    if (seenUrls.has(urlKey)) continue;
    seenUrls.add(urlKey);
    let id = typeof item.id === "string" ? item.id.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) : "";
    if (!id || seenIds.has(id)) {
      id = randomHexToken(4);
    }
    seenIds.add(id);
    const name = sanitizeText(item.name || "自定义直播源", 40) || "自定义直播源";
    const userAgent = typeof item.userAgent === "string"
      ? item.userAgent.replace(/[\r\n]+/g, " ").trim().slice(0, 240)
      : "";
    const refererRaw = typeof item.referer === "string"
      ? item.referer.replace(/[\r\n]+/g, "").trim().slice(0, 500)
      : "";
    const referer = refererRaw && /^https?:\/\//i.test(refererRaw) ? refererRaw : "";
    const enabled = item.enabled !== false;
    const createdAt = typeof item.createdAt === "string" && item.createdAt ? item.createdAt.slice(0, 40) : new Date().toISOString();
    sources.push({ id, name, url, userAgent, referer, enabled, createdAt });
    if (sources.length >= 30) break;
  }
  let activeId = typeof obj.activeId === "string" ? obj.activeId.trim() : "";
  if (activeId === "__all__") {
    if (sources.length < 2) activeId = "";
  } else if (activeId && !sources.some((s) => s.id === activeId)) {
    activeId = "";
  }
  if (!activeId && sources.length > 0) {
    const firstEnabled = sources.find((s) => s.enabled);
    activeId = (firstEnabled || sources[0]).id;
  }
  const epgUrlRaw = typeof obj.epgUrl === "string" ? obj.epgUrl.trim().slice(0, 1000) : "";
  const epgUrl = epgUrlRaw && /^https?:\/\//i.test(epgUrlRaw) ? epgUrlRaw : "";

  const normalizeKwList = (arr, maxLen = 40, maxChars = 32) => {
    if (!Array.isArray(arr)) return [];
    const out = [];
    const seen = new Set();
    for (const rawItem of arr) {
      const s = sanitizeText(String(rawItem || ""), maxChars).trim();
      if (!s) continue;
      const k = s.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
      if (out.length >= maxLen) break;
    }
    return out;
  };

  const hideKeywords = normalizeKwList(obj.hideKeywords, 40, 32);
  const epgKeywords = normalizeKwList(obj.epgKeywords, 30, 32);
  const customGroups = [];
  if (Array.isArray(obj.customGroups)) {
    const seenGroups = new Set();
    for (const rawRule of obj.customGroups) {
      if (!rawRule || typeof rawRule !== "object") continue;
      const group = sanitizeText(String(rawRule.group || ""), 24).trim();
      if (!group) continue;
      const gk = group.toLowerCase();
      if (seenGroups.has(gk)) continue;
      const keywords = normalizeKwList(rawRule.keywords, 20, 32);
      if (keywords.length === 0) continue;
      seenGroups.add(gk);
      customGroups.push({ group, keywords });
      if (customGroups.length >= 20) break;
    }
  }

  return {
    sources,
    activeId,
    epgUrl,
    hideKeywords,
    customGroups,
    epgKeywords,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : "",
  };
}

export async function readUserIptvSources(env, uid) {
  const key = `iptv_sources:${uid || "admin"}`;
  if (env && env.DB) {
    try {
      const row = await env.DB.prepare("SELECT value FROM app_config WHERE key = ?").bind(key).first();
      if (row && row.value) {
        return normalizeIptvSourcesPayload(JSON.parse(row.value));
      }
    } catch {}
  }
  if (env && env.ANIME_KV) {
    try {
      const raw = await env.ANIME_KV.get(key, "json");
      if (raw && typeof raw === "object") {
        return normalizeIptvSourcesPayload(raw);
      }
    } catch {}
  }
  return normalizeIptvSourcesPayload(null);
}

export async function writeUserIptvSources(env, uid, payload) {
  const key = `iptv_sources:${uid || "admin"}`;
  const norm = normalizeIptvSourcesPayload({
    ...(payload && typeof payload === "object" ? payload : {}),
    updatedAt: new Date().toISOString(),
  });
  const val = JSON.stringify(norm);
  if (env && env.DB) {
    await env.DB.prepare("INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)")
      .bind(key, val)
      .run();
    return norm;
  }
  if (!env || !env.ANIME_KV) {
    throw new Error("未绑定 D1 或 ANIME_KV 存储，无法保存直播源");
  }
  await env.ANIME_KV.put(key, val);
  return norm;
}
