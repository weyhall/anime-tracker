import {
  BGM_UA,
  DISCOVER_COLLECTIONS,
  DOUBAN_UA,
  LOGIN_RATE_MAX_IP_FAILS,
  LOGIN_RATE_MAX_USER_FAILS,
  PLAY_SOURCES,
  SECURITY_HEADERS,
  TOKEN_CALENDAR_PREFIX,
  TOKEN_WEBHOOK_PREFIX,
  VALID_MEDIA_TYPES,
  VALID_REG_MODES,
  VALID_TMDB_MODES,
} from "./constants.js";
import {
  buildSessionCookie,
  createSessionToken,
  fnv1aHex,
  generateInviteCode,
  hashUserPassword,
  jsonResponse,
  maskSecretKey,
  normalizeSyncTitle,
  parseSourcesJsonImport,
  randomHexToken,
  sanitizeInt,
  sanitizeItem,
  sanitizePlaySourceInput,
  sanitizePositiveIntOrNull,
  sanitizeProgressRecord,
  sanitizeText,
  toBase64Url,
  todayString,
  validateExternalHttpUrl,
  validatePassword,
  validateUsername,
  verifyPassword,
  verifyUserPassword,
} from "./sanitize.js";
import {
  applyHistoryCommand,
  buildAnnualReview,
  checkLoginRateLimit,
  clearLoginFailures,
  computeCommunityRankings,
  clearDiscoverAndRankingCaches,
  consumeInviteAtomic,
  countAnimeItems,
  deleteAnimeItem,
  deletePlayProgressRecord,
  deleteUserAndData,
  getAuthenticatedUser,
  getMaxUserItems,
  getOrCreateUserIntegrations,
  hasStorageBound,
  invalidateRankingCache,
  readAllUsersWithCounts,
  readAllWatchHistoriesForUser,
  readAnimeItemById,
  readAnimeList,
  readAuthConfig,
  readInvites,
  readMetaConfig,
  readPlayProgress,
  readPlaySourcesConfig,
  readTotalItemsCount,
  readUserByUsername,
  readUserIptvSources,
  readWatchHistory,
  recordLoginFailure,
  recordTransitionEvent,
  releaseInviteAtomic,
  resolveEffectivePlaySources,
  resolveUserByToken,
  rotateUserIntegrationToken,
  saveUserIntegrations,
  upsertAnimeItem,
  upsertPlayProgressRecord,
  writeAnimeList,
  writeAuthConfig,
  writeInvites,
  writeMetaConfig,
  writePlaySourcesConfig,
  writeUserIptvSources,
  writeUserRecord,
} from "./storage.js";
import {
  applyWebhookCheckin,
  buildIcsCalendar,
  buildInitialBootstrap,
  buildUserBroadcastCalendar,
  ensureChineseSummary,
  extractVodSeriesInfo,
  fetchBangumiUserCollections,
  fetchBgmDiscoverDetail,
  fetchBgmDiscoverList,
  fetchCinemetaDetail,
  fetchShortDramaDiscoverList,
  fetchTmdbDetail,
  fetchTmdbDiscoverList,
  fetchTmdbSeries,
  fetchVodDiscoverDetail,
  fetchVodSeries,
  handlePosterProxy,
  mapBangumiCollectionToItem,
  mergeBgmMetadata,
  mergeSyncedItems,
  parseJsonBody,
  parseMediaWebhookPayload,
  resolveItemMeta,
  resolveTmdbRuntime,
  safeJsonForScript,
  searchBgm,
  searchPlaySources,
  createPlaySearchStream,
  searchShortDramas,
  searchTmdb,
  testPlaySourceHealth,
  tmdbFetch,
} from "./core.js";
import {
  cleanM3u8Playlist,
  confirmDevicePairCode,
  consumeTvPushPayload,
  createDevicePairCode,
  fetchAndParseEpg,
  fetchDanmakuForMedia,
  fetchTheIntroDbSkipTimes,
  getWatchStatsSummary,
  pollDevicePairCode,
  recordWatchStatsPing,
  renderMobilePairHtml,
  saveTvPushPayload,
  translateSubtitleText,
} from "./enhance.js";
import { buildServiceWorkerJs } from "./pwa.js";
import { renderHtml } from "./client/html.js";
import { computeDetailedStats, generateAiTastePortrait } from "./stats-ai.js";
import { authenticateApiToken, handleMcpRequest, handleRestV1 } from "./mcp.js";
import {
  clearBainiaosheSession,
  fetchBainiaosheCaptcha,
  loginBainiaosheWithPassword,
  readBainiaosheSession,
  resolveBainiaosheEpisode,
  saveManualBainiaosheSession,
  searchBainiaosheAnime,
  toPublicBnsStatus,
  verifyBainiaosheSlider,
} from "./bainiaoshe.js";

const ASSET_VER = "20261230-1";
const DUMMY_PBKDF2_SALT = "AAAAAAAAAAAAAAAAAAAAAA";
const DUMMY_PBKDF2_HASH = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

async function verifyAdminPassword(env, pwd, authCfg) {
  if (authCfg && authCfg.adminPasswordHash && authCfg.adminPasswordSalt) {
    return verifyUserPassword(pwd, authCfg.adminPasswordSalt, authCfg.adminPasswordHash);
  }
  return verifyPassword(pwd, env.ACCESS_PASSWORD);
}

async function updateAdminPassword(request, env, body) {
  if (!hasStorageBound(env)) {
    return jsonResponse({ error: "未绑定 D1 或 ANIME_KV 存储，无法修改管理员密码" }, 500);
  }
  if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
  const pCheck = validatePassword(body.newPassword);
  if (!pCheck.ok) return jsonResponse({ error: pCheck.error }, 400);
  const authCfg = await readAuthConfig(env);
  const curOk = await verifyAdminPassword(env, String(body.currentPassword || ""), authCfg);
  if (!curOk) {
    return jsonResponse({ error: "当前密码不正确" }, 401);
  }
  const { salt, hash } = await hashUserPassword(pCheck.password);
  const nextSv = (authCfg.adminSessionVersion || 0) + 1;
  const updatedAt = new Date().toISOString();
  await writeAuthConfig(env, {
    adminPasswordSalt: salt,
    adminPasswordHash: hash,
    adminPasswordUpdatedAt: updatedAt,
    adminSessionVersion: nextSv,
  });
  const token = await createSessionToken(env.ACCESS_PASSWORD, {
    uid: "admin",
    username: "admin",
    role: "admin",
    sv: nextSv,
  });
  return jsonResponse(
    {
      ok: true,
      adminAuth: {
        usingCustomPassword: true,
        updatedAt,
        sessionVersion: nextSv,
      },
    },
    200,
    { "Set-Cookie": buildSessionCookie(token, request) }
  );
}

function getEdgeCache() {
  return typeof caches !== "undefined" ? caches.default : null;
}

function jsonEdgeResponse(bodyStr, cacheHeader, cacheStatus) {
  return new Response(bodyStr, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheHeader,
      "X-Edge-Cache": cacheStatus,
    },
  });
}

async function putEdgeCache(ctx, edgeCache, edgeKey, bodyStr, cacheHeader, extraHeaders = {}) {
  if (!edgeCache) return;
  const toStore = new Response(bodyStr, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheHeader,
      ...extraHeaders,
    },
  });
  const op = edgeCache.put(edgeKey, toStore).catch(() => {});
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(op);
  else await op;
}

async function handleRequest(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    if (
      (method === "GET" || method === "HEAD") &&
      (pathname.startsWith("/assets/") ||
        pathname.startsWith("/icons/") ||
        pathname === "/favicon.ico" ||
        pathname === "/manifest.webmanifest")
    ) {
      if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
        return env.ASSETS.fetch(request);
      }
      return new Response("Not Found", { status: 404, headers: SECURITY_HEADERS });
    }

    if ((method === "GET" || method === "HEAD") && pathname === "/sw.js") {
      return new Response(method === "HEAD" ? null : buildServiceWorkerJs(ASSET_VER), {
        status: 200,
        headers: {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "no-cache",
          "Service-Worker-Allowed": "/",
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
      return new Response(renderHtml(bootstrap, ASSET_VER, safeJsonForScript), {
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
        storage: env.DB ? "d1" : "kv",
        bound: hasStorageBound(env),
        d1Bound: Boolean(env.DB),
        kvBound: Boolean(env.ANIME_KV),
        maxItems: getMaxUserItems(env),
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

      const clientIp = (request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "unknown")
        .split(",")[0]
        .trim()
        .slice(0, 64);
      const loginId = (uname || "admin").toLowerCase();
      const rateIds = [
        { id: `${loginId}::${clientIp}`, max: LOGIN_RATE_MAX_USER_FAILS },
        { id: `ip::${clientIp}`, max: LOGIN_RATE_MAX_IP_FAILS },
      ];
      const rl = await checkLoginRateLimit(env, rateIds);
      if (rl.limited) {
        return jsonResponse(
          { error: "登录尝试过于频繁，请稍后再试" },
          429,
          { "Retry-After": String(rl.retryAfter) }
        );
      }

      if (!uname || uname.toLowerCase() === "admin") {
        const authCfg = await readAuthConfig(env);
        if (!(await verifyAdminPassword(env, pwd, authCfg))) {
          await recordLoginFailure(env, rateIds);
          return jsonResponse({ error: "用户名或密码错误" }, 401);
        }
        await clearLoginFailures(env, rateIds);
        const user = { uid: "admin", username: "admin", role: "admin" };
        const token = await createSessionToken(env.ACCESS_PASSWORD, {
          ...user,
          sv: authCfg.adminSessionVersion || 0,
        });
        return jsonResponse(
          { ok: true, user },
          200,
          { "Set-Cookie": buildSessionCookie(token, request) }
        );
      }

      if (!hasStorageBound(env)) {
        return jsonResponse({ error: "未绑定 D1 或 ANIME_KV 存储" }, 500);
      }
      const record = await readUserByUsername(env, uname);
      if (!record) {
        await verifyUserPassword(pwd, DUMMY_PBKDF2_SALT, DUMMY_PBKDF2_HASH);
        await recordLoginFailure(env, rateIds);
        return jsonResponse({ error: "用户名或密码错误" }, 401);
      }
      const pwdOk = await verifyUserPassword(pwd, record.salt, record.passwordHash);
      if (!pwdOk) {
        await recordLoginFailure(env, rateIds);
        return jsonResponse({ error: "用户名或密码错误" }, 401);
      }
      if (record.disabled) {
        return jsonResponse({ error: "该账号已被管理员禁用" }, 403);
      }
      await clearLoginFailures(env, rateIds);
      const user = { uid: record.uid, username: record.username, role: "user" };
      const token = await createSessionToken(env.ACCESS_PASSWORD, user);
      return jsonResponse(
        { ok: true, user },
        200,
        { "Set-Cookie": buildSessionCookie(token, request) }
      );
    }

    if (pathname === "/api/register" && method === "POST") {
      if (!hasStorageBound(env)) {
        return jsonResponse({ error: "未绑定 D1 或 ANIME_KV 存储" }, 500);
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

      const existing = await readUserByUsername(env, uCheck.usernameLower);
      if (existing) {
        return jsonResponse({ error: "该用户名已被注册" }, 409);
      }

      const nowIso = new Date().toISOString();
      let matchedCode = "";
      let inviteCodeInput = "";
      if (authCfg.registrationMode === "invite") {
        inviteCodeInput = String(body.inviteCode || "").trim().toUpperCase();
        if (!inviteCodeInput) {
          return jsonResponse({ error: "当前仅限邀请码注册，请填写邀请码" }, 400);
        }
        const consumed = await consumeInviteAtomic(env, inviteCodeInput, nowIso);
        if (!consumed.ok) {
          return jsonResponse({ error: "邀请码无效、已失效或已达到使用上限" }, 400);
        }
        matchedCode = consumed.code;
      }

      const uid = "u_" + toBase64Url(crypto.getRandomValues(new Uint8Array(9)));
      const { salt, hash } = await hashUserPassword(pCheck.password);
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
      try {
        await writeUserRecord(env, userRecord);
      } catch (err) {
        if (matchedCode) {
          await releaseInviteAtomic(env, matchedCode);
        }
        throw err;
      }

      const user = { uid, username: uCheck.username, role: "user" };
      const token = await createSessionToken(env.ACCESS_PASSWORD, user);
      return jsonResponse(
        { ok: true, user },
        201,
        { "Set-Cookie": buildSessionCookie(token, request) }
      );
    }

    if (pathname === "/pair" && method === "GET") {
      const pairUser = await getAuthenticatedUser(request, env);
      return renderMobilePairHtml(url.searchParams.get("code") || "", pairUser);
    }

    if (pathname === "/api/auth/device-code" && method === "POST") {
      try {
        const pair = await createDevicePairCode(env, url.origin);
        return jsonResponse(pair, 200, {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          Pragma: "no-cache",
        });
      } catch (err) {
        return jsonResponse({ error: err?.message || "生成配对码失败" }, 500);
      }
    }

    if (pathname === "/api/auth/device-poll" && method === "GET") {
      const token = (url.searchParams.get("token") || "").trim();
      const poll = await pollDevicePairCode(env, token);
      if (poll.status === "approved" && poll.user) {
        const sessionSecret = env.ACCESS_PASSWORD;
        if (!sessionSecret) {
          return jsonResponse({ error: "服务器未配置 ACCESS_PASSWORD" }, 500);
        }
        let sessionSv = 0;
        if (poll.user.role === "admin") {
          const authCfg = await readAuthConfig(env);
          const curSv = authCfg.adminSessionVersion || 0;
          if (Math.max(0, Number(poll.user.sv) || 0) !== curSv) {
            return jsonResponse({ status: "expired" }, 200, {
              "Cache-Control": "no-store, no-cache, must-revalidate",
              Pragma: "no-cache",
            });
          }
          sessionSv = curSv;
        }
        const sessionToken = await createSessionToken(sessionSecret, {
          uid: poll.user.uid,
          username: poll.user.username,
          role: poll.user.role,
          sv: sessionSv,
        });
        return jsonResponse(
          { status: "approved", user: { uid: poll.user.uid, username: poll.user.username, role: poll.user.role } },
          200,
          {
            "Set-Cookie": buildSessionCookie(sessionToken, request),
            "Cache-Control": "no-store, no-cache, must-revalidate",
            Pragma: "no-cache",
          }
        );
      }
      return jsonResponse({ status: poll.status || "pending" }, 200, {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        Pragma: "no-cache",
      });
    }

    if (pathname === "/api/logout" && method === "POST") {
      return jsonResponse(
        { ok: true },
        200,
        { "Set-Cookie": buildSessionCookie("", request, 0) }
      );
    }

    const calMatch = /^\/api\/calendar\/([a-f0-9]{16,64})\.ics$/i.exec(pathname);
    if (calMatch && (method === "GET" || method === "HEAD")) {
      const resolved = await resolveUserByToken(env, TOKEN_CALENDAR_PREFIX, calMatch[1], "calendarToken");
      if (!resolved) {
        return jsonResponse({ error: "无效或已失效的日历订阅链接" }, 401);
      }
      if (method === "HEAD") {
        return new Response(null, {
          status: 200,
          headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-cache", ...SECURITY_HEADERS },
        });
      }
      const calData = await buildUserBroadcastCalendar(env, resolved.user);
      const ics = buildIcsCalendar(calData);
      return new Response(ics, {
        status: 200,
        headers: {
          "Content-Type": "text/calendar; charset=utf-8",
          "Content-Disposition": 'inline; filename="anime-tracker.ics"',
          "Cache-Control": "private, max-age=1800",
          ...SECURITY_HEADERS,
        },
      });
    }

    const whMatch = /^\/api\/webhooks\/(emby|jellyfin|plex|generic)\/([a-f0-9]{16,64})$/i.exec(pathname);
    if (whMatch && method === "POST") {
      const resolved = await resolveUserByToken(env, TOKEN_WEBHOOK_PREFIX, whMatch[2], "webhookToken");
      if (!resolved) {
        return jsonResponse({ error: "无效或已失效的 Webhook Token" }, 401);
      }
      let payloadObj = null;
      const ct = (request.headers.get("content-type") || "").toLowerCase();
      try {
        if (ct.includes("multipart/form-data") || ct.includes("application/x-www-form-urlencoded")) {
          const fd = await request.formData();
          const rawField = fd.get("payload") || fd.get("data");
          payloadObj = typeof rawField === "string" ? JSON.parse(rawField) : Object.fromEntries(fd.entries());
        } else {
          payloadObj = await parseJsonBody(request);
        }
      } catch {
        payloadObj = null;
      }
      if (!payloadObj) {
        return jsonResponse({ error: "无法解析 Webhook 请求体" }, 400);
      }
      try {
        const parsed = parseMediaWebhookPayload(whMatch[1], payloadObj);
        if (parsed.isTest) {
          return jsonResponse({ ok: true, test: true, message: `${parsed.provider} Webhook 连通测试通过` });
        }
        if (parsed.ignored) {
          return jsonResponse({ ok: true, ignored: true, reason: parsed.reason });
        }
        const res = await applyWebhookCheckin(env, resolved.user, resolved.config, parsed);
        return jsonResponse(res);
      } catch (err) {
        return jsonResponse({ error: err.message || "Webhook 处理失败" }, 400);
      }
    }

    const mcpMatch = /^\/mcp(?:\/([a-f0-9]{16,64}))?$/i.exec(pathname);
    if (mcpMatch) {
      if (method === "OPTIONS") {
        return new Response(null, { status: 204, headers: { Allow: "POST, OPTIONS", ...SECURITY_HEADERS } });
      }
      if (method === "GET" && url.searchParams.get("info") !== "1") {
        return jsonResponse(
          { error: "Method Not Allowed: SSE stream is not offered; use POST for JSON-RPC" },
          405,
          { Allow: "POST, OPTIONS" }
        );
      }
      const resolved = await authenticateApiToken(request, env, mcpMatch[1] || "");
      if (!resolved) {
        return jsonResponse({ error: "未授权的 MCP 访问：请在 Authorization: Bearer 或路径中提供有效 API Token" }, 401);
      }
      return handleMcpRequest(request, env, resolved.user);
    }

    if (pathname.startsWith("/api/v1/")) {
      let resolved = await authenticateApiToken(request, env);
      let apiUser = resolved ? resolved.user : null;
      if (!apiUser) {
        apiUser = await getAuthenticatedUser(request, env);
      }
      if (!apiUser) {
        return jsonResponse({ error: "未授权，请提供 Bearer API Token 或登录会话" }, 401);
      }
      return handleRestV1(request, url, env, apiUser);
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
        if (kw.length > 100) return jsonResponse({ error: "关键词过长" }, 400);
        const refresh = url.searchParams.get("refresh") === "1";
        const includeBns = url.searchParams.get("includeBns") === "1";
        const mediaType = (url.searchParams.get("mediaType") || "").trim().toLowerCase();
        const wantBns = includeBns && (!mediaType || mediaType === "anime");
        try {
          if (!wantBns) {
            const data = await searchPlaySources(env, kw, refresh, ctx);
            return jsonResponse(data, 200, {
              "Cache-Control": "private, max-age=120",
            });
          }
          const [baseData, bnsResults, bnsSession] = await Promise.all([
            searchPlaySources(env, kw, refresh, ctx),
            searchBainiaosheAnime(env, kw, refresh).catch(() => []),
            readBainiaosheSession(env, user).catch(() => null),
          ]);
          const bnsConnected = Boolean(bnsSession && (bnsSession.token || bnsSession.cookie));
          const list = Array.isArray(bnsResults) ? bnsResults : [];
          const baseList = Array.isArray(baseData?.results) ? baseData.results : [];
          const merged = bnsConnected ? [...list, ...baseList] : [...baseList, ...list];
          return jsonResponse(
            {
              ...baseData,
              results: merged.slice(0, 40),
              bnsConnected,
            },
            200,
            {
              "Cache-Control": "no-store",
            }
          );
        } catch (err) {
          return jsonResponse({ error: err.message }, 502);
        }
      }

      if (pathname === "/api/play/search-stream" && method === "GET") {
        if (!user) {
          return jsonResponse({ error: "请先登录或注册后再使用播放功能" }, 401);
        }
        const kw = (url.searchParams.get("kw") || "").trim();
        if (!kw) return jsonResponse({ error: "缺少搜索关键词" }, 400);
        if (kw.length > 100) return jsonResponse({ error: "关键词过长" }, 400);
        const refresh = url.searchParams.get("refresh") === "1";
        const includeBns = url.searchParams.get("includeBns") === "1";
        const mediaType = (url.searchParams.get("mediaType") || "").trim().toLowerCase();
        const wantBns = includeBns && (!mediaType || mediaType === "anime");
        const stream = createPlaySearchStream({
          env,
          ctx,
          kw,
          refresh,
          wantBns,
          searchBnsFn: () => searchBainiaosheAnime(env, kw, refresh),
          readBnsSessionFn: () => readBainiaosheSession(env, user),
        });
        return new Response(stream, {
          status: 200,
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-store",
            Connection: "keep-alive",
            "X-Accel-Buffering": "no",
          },
        });
      }

      if (pathname.startsWith("/api/bainiaoshe/")) {
        if (!user) {
          return jsonResponse({ error: "请先登录或注册后再使用白鸟社源" }, 401);
        }
        if (pathname === "/api/bainiaoshe/status" && method === "GET") {
          const session = await readBainiaosheSession(env, user).catch(() => null);
          return jsonResponse(toPublicBnsStatus(session), 200, { "Cache-Control": "no-store" });
        }
        if (pathname === "/api/bainiaoshe/captcha" && method === "GET") {
          try {
            const cap = await fetchBainiaosheCaptcha();
            return jsonResponse(cap, 200, { "Cache-Control": "no-store" });
          } catch (err) {
            return jsonResponse({ error: err.message || "获取验证码失败" }, 502);
          }
        }
        if (pathname === "/api/bainiaoshe/verify-slider" && method === "POST") {
          const body = await parseJsonBody(request);
          if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
          try {
            const res = await verifyBainiaosheSlider({
              captchaId: body.captchaId,
              slideX: body.slideX,
              trajectory: body.trajectory,
            });
            return jsonResponse(res, res.ok ? 200 : 400, { "Cache-Control": "no-store" });
          } catch (err) {
            return jsonResponse({ error: err.message || "拼图验证失败" }, 502);
          }
        }
        if (pathname === "/api/bainiaoshe/login" && method === "POST") {
          const body = await parseJsonBody(request);
          if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
          try {
            if (body.mode === "manual") {
              const status = await saveManualBainiaosheSession(env, user, {
                token: body.token,
                cookie: body.cookie,
                label: body.label,
              });
              return jsonResponse({ ok: true, status }, 200, { "Cache-Control": "no-store" });
            }
            const res = await loginBainiaosheWithPassword(env, user, {
              account: body.account,
              password: body.password,
              captchaTicket: body.captchaTicket,
              emailVerifyCode: body.emailVerifyCode,
              deviceId: body.deviceId,
            });
            return jsonResponse(res, res.ok ? 200 : 400, { "Cache-Control": "no-store" });
          } catch (err) {
            return jsonResponse({ error: err.message || "白鸟社登录失败" }, 400);
          }
        }
        if (pathname === "/api/bainiaoshe/logout" && method === "POST") {
          const status = await clearBainiaosheSession(env, user);
          return jsonResponse({ ok: true, status }, 200, { "Cache-Control": "no-store" });
        }
        if (pathname === "/api/bainiaoshe/resolve" && method === "POST") {
          const body = await parseJsonBody(request);
          if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
          const workId = String(body.workId || "").trim();
          if (!workId) return jsonResponse({ error: "缺少作品 ID" }, 400);
          try {
            const out = await resolveBainiaosheEpisode(env, user, {
              workId,
              workTitle: body.workTitle || "",
              epName: body.epName || "",
              epIndex: body.epIndex || 0,
            });
            const code = out.ok ? 200 : out.loginRequired ? 401 : 502;
            return jsonResponse(out, code, { "Cache-Control": "no-store" });
          } catch (err) {
            return jsonResponse({ ok: false, message: err.message || "白鸟社解析失败" }, 502);
          }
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
        const isShort = colMeta.mediaType === "short";
        const useTmdb = !isShort && rt.useTmdbFor(colMeta.mediaType);
        const srcTag = isShort ? "vod" : useTmdb ? "tmdb" : "bgm";
        const edgeCache = getEdgeCache();
        const edgeKey = new Request(
          `${url.origin}/__edge_cache__/discover/list?collection=${encodeURIComponent(collection)}&start=${start}&count=${count}&src=${srcTag}&v=2`
        );
        if (!refresh && edgeCache) {
          const edgeHit = await edgeCache.match(edgeKey).catch(() => null);
          if (edgeHit) return edgeHit;
        }
        try {
          let data = null;
          if (isShort) {
            data = await fetchShortDramaDiscoverList(env, collection, colMeta, start, count, refresh);
          } else if (useTmdb) {
            try {
              data = await fetchTmdbDiscoverList(env, collection, colMeta, start, count, refresh);
            } catch {
              data = null;
            }
          }
          if (!data && !isShort) {
            data = await fetchBgmDiscoverList(env, collection, start, count, refresh);
          }
          const bodyStr = JSON.stringify(data);
          const hasItems = Array.isArray(data?.items) && data.items.length > 0;
          const cacheHeader = hasItems
            ? "public, max-age=180, stale-while-revalidate=600"
            : "no-store";
          if (hasItems) {
            await putEdgeCache(ctx, edgeCache, edgeKey, bodyStr, cacheHeader, { "X-Edge-Cache": "HIT" });
          }
          return jsonEdgeResponse(bodyStr, cacheHeader, "MISS");
        } catch (err) {
          return jsonResponse({ error: err.message }, 502);
        }
      }

      if (pathname === "/api/discover/detail" && method === "GET") {
        const kind = (url.searchParams.get("kind") || "").trim();
        const id = (url.searchParams.get("id") || "").trim();
        if (!VALID_MEDIA_TYPES.includes(kind) || !/^(\d+|tt\d+|tmdb:(?:movie|tv):\d+|vod:[a-z0-9]+:\d+)$/i.test(id)) {
          return jsonResponse({ error: "无效的影视参数" }, 400);
        }
        const edgeCache = getEdgeCache();
        const edgeKey = new Request(
          `${url.origin}/__edge_cache__/discover/detail?v=2&kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}`
        );
        if (edgeCache) {
          const edgeHit = await edgeCache.match(edgeKey).catch(() => null);
          if (edgeHit) return edgeHit;
        }
        try {
          const tmdbMatch = /^tmdb:(movie|tv):(\d+)$/i.exec(id);
          const vodMatch = /^vod:([a-z0-9]+):(\d+)$/i.exec(id);
          const detail = tmdbMatch
            ? await fetchTmdbDetail(env, kind, tmdbMatch[1].toLowerCase(), Number(tmdbMatch[2]))
            : vodMatch
              ? await fetchVodDiscoverDetail(env, kind, vodMatch[1].toLowerCase(), Number(vodMatch[2]))
              : /^tt\d+$/i.test(id)
                ? await fetchCinemetaDetail(env, kind, id)
                : await fetchBgmDiscoverDetail(env, kind, id);
          const bodyStr = JSON.stringify(detail);
          const cacheHeader = "public, max-age=600, stale-while-revalidate=3600";
          if (detail && detail.title) {
            await putEdgeCache(ctx, edgeCache, edgeKey, bodyStr, cacheHeader, { "X-Edge-Cache": "HIT" });
          }
          return jsonEdgeResponse(bodyStr, cacheHeader, "MISS");
        } catch (err) {
          return jsonResponse({ error: err.message }, 502);
        }
      }

      if (pathname === "/api/episodes" && method === "GET") {
        const bgmId = sanitizePositiveIntOrNull(url.searchParams.get("bgmId"));
        if (!bgmId) return jsonResponse({ error: "缺少 Bangumi ID" }, 400);
        const targetSort = sanitizePositiveIntOrNull(url.searchParams.get("sort"));
        const edgeCache = getEdgeCache();
        const edgeKey = new Request(
          `${url.origin}/__edge_cache__/episodes?v=3&bgmId=${bgmId}&sort=${targetSort || "all"}`
        );
        if (edgeCache) {
          const edgeHit = await edgeCache.match(edgeKey).catch(() => null);
          if (edgeHit) return edgeHit;
        }
        try {
          const res = await fetch(
            `https://api.bgm.tv/v0/episodes?subject_id=${bgmId}&type=0&limit=200&offset=0`,
            {
              headers: { Accept: "application/json", "User-Agent": BGM_UA },
              signal: AbortSignal.timeout(9000),
            }
          );
          if (!res.ok) throw new Error(`Bangumi 分集获取失败 (${res.status})`);
          const raw = await res.json();
          const episodes = (Array.isArray(raw?.data) ? raw.data : [])
            .map((x) => {
              const sort = sanitizeInt(x.sort || 0, 0, 0, 9999);
              const ep = sanitizeInt(x.ep || 0, 0, 0, 9999);
              return {
                sort,
                ep,
                name: sanitizeText(x.name || "", 200),
                nameCn: sanitizeText(x.name_cn || "", 200),
                desc: sanitizeText(x.desc || "", 3000),
                airDate: sanitizeText(x.airdate || "", 40),
                duration: sanitizeText(x.duration || "", 40),
              };
            })
            .filter((x) => x.sort > 0);

          let bodyObj;
          if (targetSort) {
            const hit =
              episodes.find((x) => x.sort === targetSort) ||
              episodes.find((x) => x.ep === targetSort) ||
              null;
            if (hit && hit.desc) {
              hit.desc = await ensureChineseSummary(env, hit.desc);
            }
            bodyObj = { bgmId, episode: hit };
          } else {
            bodyObj = { bgmId, episodes };
          }

          const bodyStr = JSON.stringify(bodyObj);
          const cacheHeader = "public, max-age=21600, stale-while-revalidate=86400";
          const hasCacheData = targetSort ? Boolean(bodyObj.episode) : episodes.length > 0;
          if (hasCacheData) {
            await putEdgeCache(ctx, edgeCache, edgeKey, bodyStr, cacheHeader, { "X-Edge-Cache": "HIT" });
          }
          return jsonEdgeResponse(bodyStr, cacheHeader, "MISS");
        } catch (err) {
          return jsonResponse({ error: err.message }, 502);
        }
      }

      if (pathname === "/api/series" && method === "GET") {
        const bgmId = sanitizePositiveIntOrNull(url.searchParams.get("bgmId"));
        const tmdbId = sanitizePositiveIntOrNull(url.searchParams.get("tmdbId"));
        const rawTmdbType = (url.searchParams.get("tmdbType") || "tv").trim().toLowerCase();
        const tmdbType = rawTmdbType === "movie" ? "movie" : "tv";
        const mediaType = (url.searchParams.get("mediaType") || "").trim().toLowerCase();
        const sourceId = sanitizeText(url.searchParams.get("sourceId") || "", 80);
        const subjectTitle = sanitizeText(url.searchParams.get("title") || "", 120);
        if (!bgmId && !tmdbId && !(mediaType === "short" && subjectTitle)) {
          return jsonResponse({ error: "缺少 Bangumi 或 TMDB ID" }, 400);
        }
        const edgeCache = getEdgeCache();
        const seriesCacheHeader = "public, max-age=1800, stale-while-revalidate=7200";

        if (!bgmId && !tmdbId && mediaType === "short") {
          const curInfo = extractVodSeriesInfo(subjectTitle);
          const markCurrentVod = (payload) => {
            if (!payload || !payload.groups) return payload;
            const targetSeason = curInfo.seasonNumber || 0;
            const markItem = (x) => ({
              ...x,
              isCurrent: Boolean(
                (sourceId && x.sourceId === sourceId) ||
                (targetSeason > 0 && curInfo.normBase && x.seasonNumber === targetSeason &&
                  extractVodSeriesInfo(x.title).normBase === curInfo.normBase)
              ),
            });
            const groups = {};
            for (const k of Object.keys(payload.groups)) {
              groups[k] = (payload.groups[k] || []).map(markItem);
            }
            return {
              ...payload,
              subjectTitle,
              groups,
              relations: (payload.relations || []).map(markItem),
            };
          };
          const seriesHash = fnv1aHex(curInfo.normBase || curInfo.baseTitle || subjectTitle);
          const edgeKey = new Request(`${url.origin}/__edge_cache__/series?v=vod1&h=${seriesHash}`);
          if (edgeCache) {
            const edgeHit = await edgeCache.match(edgeKey).catch(() => null);
            if (edgeHit) {
              const cachedPayload = await edgeHit.json().catch(() => null);
              if (cachedPayload) {
                return jsonResponse(markCurrentVod(cachedPayload), 200, {
                  "Cache-Control": seriesCacheHeader,
                  "X-Edge-Cache": "HIT",
                });
              }
            }
          }
          const kvCacheKey = `cache_vod_series_v1_${seriesHash}`;
          if (env.ANIME_KV) {
            const kvCached = await env.ANIME_KV.get(kvCacheKey, "json").catch(() => null);
            if (kvCached && typeof kvCached === "object" && Array.isArray(kvCached.relations)) {
              await putEdgeCache(ctx, edgeCache, edgeKey, JSON.stringify(kvCached), seriesCacheHeader);
              return jsonResponse(markCurrentVod(kvCached), 200, {
                "Cache-Control": seriesCacheHeader,
                "X-Edge-Cache": "KV-HIT",
              });
            }
          }
          try {
            const cacheablePayload = await fetchVodSeries(env, subjectTitle);
            if (env.ANIME_KV && cacheablePayload.hasRelations) {
              const kvWrite = env.ANIME_KV.put(kvCacheKey, JSON.stringify(cacheablePayload), { expirationTtl: 21600 }).catch(() => {});
              if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(kvWrite);
              else await kvWrite;
            }
            if (cacheablePayload.hasRelations) {
              await putEdgeCache(ctx, edgeCache, edgeKey, JSON.stringify(cacheablePayload), seriesCacheHeader);
            }
            return jsonResponse(markCurrentVod(cacheablePayload), 200, {
              "Cache-Control": seriesCacheHeader,
              "X-Edge-Cache": "MISS",
            });
          } catch (err) {
            return jsonResponse({ error: err?.message || "短剧系列聚合失败" }, 502);
          }
        }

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
                  { "Cache-Control": seriesCacheHeader, "X-Edge-Cache": "HIT" }
                );
              }
            }
          }
          const kvCacheKey = `cache_tmdb_series_v1_${tmdbType}_${tmdbId}`;
          if (env.ANIME_KV) {
            const kvCached = await env.ANIME_KV.get(kvCacheKey, "json").catch(() => null);
            if (kvCached && typeof kvCached === "object" && Array.isArray(kvCached.relations)) {
              await putEdgeCache(ctx, edgeCache, edgeKey, JSON.stringify(kvCached), seriesCacheHeader);
              return jsonResponse(
                { ...kvCached, subjectTitle: subjectTitle || kvCached.subjectTitle || "" },
                200,
                { "Cache-Control": seriesCacheHeader, "X-Edge-Cache": "KV-HIT" }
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
            await putEdgeCache(ctx, edgeCache, edgeKey, JSON.stringify(cacheablePayload), seriesCacheHeader);
            return jsonResponse(
              { ...cacheablePayload, subjectTitle: subjectTitle || cacheablePayload.subjectTitle || "" },
              200,
              { "Cache-Control": seriesCacheHeader, "X-Edge-Cache": "MISS" }
            );
          } catch (err) {
            const msg = err?.name === "TimeoutError" || /timeout|aborted/i.test(String(err?.message || ""))
              ? "TMDB 响应超时，请稍后重试"
              : (err?.message || "TMDB 请求失败");
            return jsonResponse({ error: msg }, 502);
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
                { "Cache-Control": seriesCacheHeader, "X-Edge-Cache": "HIT" }
              );
            }
          }
        }
        const kvCacheKey = `cache_bgm_series_v1_${bgmId}`;
        if (env.ANIME_KV) {
          const kvCached = await env.ANIME_KV.get(kvCacheKey, "json").catch(() => null);
          if (kvCached && typeof kvCached === "object" && Array.isArray(kvCached.relations)) {
            await putEdgeCache(ctx, edgeCache, edgeKey, JSON.stringify(kvCached), seriesCacheHeader);
            return jsonResponse(
              { ...kvCached, subjectTitle },
              200,
              { "Cache-Control": seriesCacheHeader, "X-Edge-Cache": "KV-HIT" }
            );
          }
        }
        try {
          // Bangumi 的关联条目接口（/subjects/{id} 的 relatedSubjects 已废弃且恒为空）
          let res = null;
          let lastFetchErr = null;
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const r = await fetch(`https://api.bgm.tv/v0/subjects/${bgmId}/subjects`, {
                headers: { Accept: "application/json", "User-Agent": BGM_UA },
                signal: AbortSignal.timeout(7000),
              });
              res = r;
              if (r.ok || (r.status < 500 && r.status !== 429)) break;
            } catch (e) {
              lastFetchErr = e;
            }
          }
          if (!res) throw lastFetchErr || new Error("Bangumi 请求失败");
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
                  signal: AbortSignal.timeout(5000),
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

          // 优先为动画/三次元或核心前后传补充详情，总详情子请求限制在 12 条以内并受总耗时预算控制
          const coreRels = new Set(["前传", "续集", "番外篇", "衍生"]);
          const detailTargets = [...all]
            .sort((a, b) => {
              const ap = (a.subjectType === TYPE_ANIME || a.subjectType === 6 ? 2 : 0) + (coreRels.has(a.relation) ? 1 : 0);
              const bp = (b.subjectType === TYPE_ANIME || b.subjectType === 6 ? 2 : 0) + (coreRels.has(b.relation) ? 1 : 0);
              return bp - ap;
            })
            .slice(0, 12);
          const enrichStart = Date.now();
          for (let i = 0; i < detailTargets.length; i += 6) {
            if (Date.now() - enrichStart > 6500) break;
            const batch = detailTargets.slice(i, i + 6);
            await Promise.all(
              batch.map(async (r) => {
                try {
                  const rRes = await fetch(`https://api.bgm.tv/v0/subjects/${r.id}`, {
                    headers: { Accept: "application/json", "User-Agent": BGM_UA },
                    signal: AbortSignal.timeout(4500),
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
          await putEdgeCache(ctx, edgeCache, edgeKey, JSON.stringify(cacheablePayload), seriesCacheHeader);
          return jsonResponse(
            { ...cacheablePayload, subjectTitle },
            200,
            { "Cache-Control": seriesCacheHeader, "X-Edge-Cache": "MISS" }
          );
        } catch (err) {
          const msg = err?.name === "TimeoutError" || /timeout|aborted/i.test(String(err?.message || ""))
            ? "Bangumi 响应超时，请稍后重试"
            : (err?.message || "Bangumi 请求失败");
          return jsonResponse({ error: msg }, 502);
        }
      }

      if (pathname === "/api/calendar" && method === "GET") {
        try {
          const data = await buildUserBroadcastCalendar(env, user);
          let calendarUrl = "";
          if (user) {
            const cfg = await getOrCreateUserIntegrations(env, user);
            calendarUrl = `${url.origin}/api/calendar/${cfg.calendarToken}.ics`;
          }
          return jsonResponse(
            { ...data, calendarUrl },
            200,
            user ? { "Cache-Control": "no-store" } : { "Cache-Control": "public, max-age=1800" }
          );
        } catch (err) {
          return jsonResponse({ error: err.message || "放送日历获取失败" }, 502);
        }
      }

      if (!user) {
        return jsonResponse({ error: "未授权，请先登录" }, 401);
      }

      if (pathname === "/api/auth/device-confirm" && method === "POST") {
        const body = await parseJsonBody(request);
        if (!body || !body.code) return jsonResponse({ error: "缺少配对码" }, 400);
        const res = await confirmDevicePairCode(env, body.code, user);
        if (!res.ok) return jsonResponse({ error: res.error || "授权失败" }, 400);
        return jsonResponse({ ok: true });
      }

      if (pathname === "/api/play/m3u8-clean" && method === "GET") {
        const targetRaw = (url.searchParams.get("url") || "").trim();
        const urlCheck = validateExternalHttpUrl(targetRaw);
        if (!urlCheck.ok) return jsonResponse({ error: urlCheck.error }, 400);
        try {
          const res = await fetch(urlCheck.url, {
            headers: {
              "User-Agent": "Mozilla/5.0 (AppleTV; CPU tvOS 27_0 like Mac OS X) YunzhongTV/2.0",
              Accept: "application/vnd.apple.mpegurl, audio/mpegurl, text/plain, */*",
            },
            signal: AbortSignal.timeout(6500),
          });
          if (!res.ok) return jsonResponse({ error: `上游播放列表异常 (${res.status})` }, 502);
          const rawText = await res.text();
          if (rawText.length > 4 * 1024 * 1024) return jsonResponse({ error: "播放列表过大" }, 413);
          const cleaned = cleanM3u8Playlist(rawText, res.url || urlCheck.url, url.origin);
          return new Response(cleaned.text, {
            status: 200,
            headers: {
              "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
              "Cache-Control": "private, max-age=120",
              "X-Ad-Segments-Removed": String(cleaned.removedSegments || 0),
              "Access-Control-Expose-Headers": "X-Ad-Segments-Removed",
              ...SECURITY_HEADERS,
            },
          });
        } catch (err) {
          return jsonResponse({ error: err?.message || "获取播放列表失败" }, 502);
        }
      }

      if (pathname === "/api/danmaku" && method === "GET") {
        const kw = (url.searchParams.get("kw") || "").trim();
        if (!kw) return jsonResponse({ error: "缺少关键词 kw" }, 400);
        const epNum = sanitizeInt(url.searchParams.get("ep"), 0, 0, 9999);
        const epLabel = sanitizeText(url.searchParams.get("epLabel") || "", 40);
        try {
          const data = await fetchDanmakuForMedia(env, kw, epNum, epLabel);
          return jsonResponse(data, 200, { "Cache-Control": "private, max-age=1800" });
        } catch (err) {
          return jsonResponse({ error: err?.message || "弹幕获取失败", comments: [] }, 502);
        }
      }

      if (pathname === "/api/tv/push" && method === "POST") {
        const body = await parseJsonBody(request);
        if (!body || (!body.title && !body.iptvUrl)) {
          return jsonResponse({ error: "缺少推送内容" }, 400);
        }
        try {
          const payload = await saveTvPushPayload(env, user.uid, body);
          return jsonResponse({ ok: true, push: payload });
        } catch (err) {
          return jsonResponse({ error: err?.message || "推送失败" }, 500);
        }
      }

      if (pathname === "/api/tv/push" && method === "GET") {
        const sinceId = (url.searchParams.get("sinceId") || "").trim();
        const push = await consumeTvPushPayload(env, user.uid, sinceId);
        return jsonResponse({ push: push || null }, 200, {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          Pragma: "no-cache",
        });
      }

      if (pathname === "/api/watch-stats" && method === "GET") {
        const dateParam = (url.searchParams.get("date") || "").trim();
        const data = await getWatchStatsSummary(env, user.uid, dateParam);
        return jsonResponse(data, 200, { "Cache-Control": "no-store" });
      }

      if (pathname === "/api/watch-stats/ping" && method === "POST") {
        const body = (await parseJsonBody(request)) || {};
        const data = await recordWatchStatsPing(env, user.uid, {
          deltaSec: body.deltaSec,
          mediaType: body.mediaType,
          date: body.date,
        });
        return jsonResponse(data, 200, { "Cache-Control": "no-store" });
      }

      if (pathname === "/api/skip-times" && method === "GET") {
        const tmdbId = (url.searchParams.get("tmdbId") || "").trim();
        const title = (url.searchParams.get("title") || "").trim();
        const originalTitle = (url.searchParams.get("originalTitle") || "").trim();
        const mediaType = (url.searchParams.get("tmdbType") || url.searchParams.get("mediaType") || "tv").trim();
        const season = (url.searchParams.get("season") || "1").trim();
        const episode = (url.searchParams.get("episode") || "1").trim();
        const data = await fetchTheIntroDbSkipTimes(env, {
          tmdbId,
          title,
          originalTitle,
          mediaType,
          season,
          episode,
          resolveTmdbId: async (q, type) => {
            const list = await searchTmdb(env, q, 5, type);
            return Number(list?.[0]?.tmdbId || list?.[0]?.id || 0);
          },
        });
        return jsonResponse(data, 200, { "Cache-Control": "private, max-age=3600" });
      }

      if (pathname === "/api/iptv/epg" && method === "GET") {
        let epgUrl = (url.searchParams.get("url") || "").trim();
        if (!epgUrl) {
          const saved = await readUserIptvSources(env, user.uid);
          epgUrl = saved.epgUrl || "";
        }
        if (!epgUrl) return jsonResponse({ updatedAt: "", channels: {} });
        try {
          const parsed = await fetchAndParseEpg(env, epgUrl);
          return jsonResponse(parsed, 200, { "Cache-Control": "private, max-age=600" });
        } catch (err) {
          return jsonResponse({ error: err?.message || "EPG 获取失败", channels: {} }, 502);
        }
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
        const body = await parseJsonBody(request);
        if (user.role === "admin") {
          return updateAdminPassword(request, env, body);
        }
        if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
        const pCheck = validatePassword(body.newPassword);
        if (!pCheck.ok) return jsonResponse({ error: pCheck.error }, 400);
        const record = await readUserByUsername(env, user.username);
        if (!record) return jsonResponse({ error: "账号不存在" }, 404);
        const curOk = await verifyUserPassword(String(body.currentPassword || ""), record.salt, record.passwordHash);
        if (!curOk) return jsonResponse({ error: "原密码不正确" }, 401);
        const { salt, hash } = await hashUserPassword(pCheck.password);
        record.salt = salt;
        record.passwordHash = hash;
        await writeUserRecord(env, record);
        return jsonResponse({ ok: true });
      }

      if (pathname === "/api/integrations" && method === "GET") {
        const cfg = await getOrCreateUserIntegrations(env, user);
        return jsonResponse({
          calendarToken: cfg.calendarToken,
          webhookToken: cfg.webhookToken,
          apiToken: cfg.apiToken,
          autoAddUnknown: Boolean(cfg.autoAddUnknown),
          webhookLogs: cfg.webhookLogs || [],
          origin: url.origin,
        });
      }

      if (pathname === "/api/integrations" && method === "PATCH") {
        const body = await parseJsonBody(request);
        if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
        const cfg = await getOrCreateUserIntegrations(env, user);
        if (body.autoAddUnknown !== undefined) {
          cfg.autoAddUnknown = Boolean(body.autoAddUnknown);
          await saveUserIntegrations(env, user, cfg);
        }
        return jsonResponse({
          calendarToken: cfg.calendarToken,
          webhookToken: cfg.webhookToken,
          apiToken: cfg.apiToken,
          autoAddUnknown: Boolean(cfg.autoAddUnknown),
          webhookLogs: cfg.webhookLogs || [],
          origin: url.origin,
        });
      }

      if (pathname === "/api/integrations/rotate" && method === "POST") {
        const body = (await parseJsonBody(request)) || {};
        const which = body.target === "calendar" ? "calendar" : body.target === "api" ? "api" : "webhook";
        const cfg = await rotateUserIntegrationToken(env, user, which);
        return jsonResponse({
          calendarToken: cfg.calendarToken,
          webhookToken: cfg.webhookToken,
          apiToken: cfg.apiToken,
          autoAddUnknown: Boolean(cfg.autoAddUnknown),
          webhookLogs: cfg.webhookLogs || [],
          origin: url.origin,
        });
      }

      if (pathname === "/api/iptv/sources" && method === "GET") {
        const data = await readUserIptvSources(env, user.uid);
        return jsonResponse(data);
      }

      if (pathname === "/api/iptv/sources" && method === "POST") {
        const body = await parseJsonBody(request);
        if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
        const urlCheck = validateExternalHttpUrl(body.url);
        if (!urlCheck.ok) return jsonResponse({ error: urlCheck.error }, 400);
        const name = sanitizeText(body.name || "自定义直播源", 40) || "自定义直播源";
        const hasUa = typeof body.userAgent === "string";
        const cleanUa = hasUa ? body.userAgent.replace(/[\r\n]+/g, " ").trim().slice(0, 240) : "";
        const hasRef = typeof body.referer === "string";
        let cleanRef = "";
        if (hasRef) {
          const refRaw = body.referer.replace(/[\r\n]+/g, "").trim().slice(0, 500);
          if (refRaw) {
            const refCheck = validateExternalHttpUrl(refRaw);
            if (!refCheck.ok) return jsonResponse({ error: `无效的 Referer 地址：${refCheck.error}` }, 400);
            cleanRef = refCheck.url;
          }
        }
        const cur = await readUserIptvSources(env, user.uid);
        const nextList = [...cur.sources];
        const reqId = typeof body.id === "string" ? body.id.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) : "";
        const enabled = body.enabled !== false;
        let savedSource = null;
        if (reqId) {
          const idx = nextList.findIndex((s) => s.id === reqId);
          if (idx >= 0) {
            nextList[idx] = {
              ...nextList[idx],
              name,
              url: urlCheck.url,
              userAgent: hasUa ? cleanUa : (nextList[idx].userAgent || ""),
              referer: hasRef ? cleanRef : (nextList[idx].referer || ""),
              enabled,
            };
            savedSource = nextList[idx];
          }
        }
        if (!savedSource) {
          const dupIdx = nextList.findIndex((s) => s.url.toLowerCase() === urlCheck.url.toLowerCase());
          if (dupIdx >= 0) {
            nextList[dupIdx] = {
              ...nextList[dupIdx],
              name,
              url: urlCheck.url,
              userAgent: hasUa ? cleanUa : (nextList[dupIdx].userAgent || ""),
              referer: hasRef ? cleanRef : (nextList[dupIdx].referer || ""),
              enabled,
            };
            savedSource = nextList[dupIdx];
          } else {
            savedSource = {
              id: reqId || randomHexToken(4),
              name,
              url: urlCheck.url,
              userAgent: cleanUa,
              referer: cleanRef,
              enabled,
              createdAt: new Date().toISOString(),
            };
            nextList.push(savedSource);
          }
        }
        let nextEpgUrl = cur.epgUrl || "";
        if (typeof body.epgUrl === "string") {
          const trimmedEpg = body.epgUrl.trim();
          if (trimmedEpg) {
            const epgCheck = validateExternalHttpUrl(trimmedEpg);
            if (!epgCheck.ok) return jsonResponse({ error: `无效的 EPG 地址：${epgCheck.error}` }, 400);
            nextEpgUrl = epgCheck.url;
          } else {
            nextEpgUrl = "";
          }
        }
        const saved = await writeUserIptvSources(env, user.uid, {
          sources: nextList,
          activeId: savedSource.id,
          epgUrl: nextEpgUrl,
          hideKeywords: cur.hideKeywords || [],
          customGroups: cur.customGroups || [],
          epgKeywords: cur.epgKeywords || [],
        });
        return jsonResponse({ ok: true, source: savedSource, ...saved }, 201);
      }

      if (pathname === "/api/ai/translate-subtitle" && method === "POST") {
        const body = (await parseJsonBody(request)) || {};
        const result = await translateSubtitleText(env, {
          text: body.text,
          targetLang: body.targetLang,
          sourceLang: body.sourceLang,
        });
        return jsonResponse(result, result.ok ? 200 : 502);
      }

      if (pathname === "/api/iptv/sources" && method === "PUT") {
        const body = await parseJsonBody(request);
        if (
          !body ||
          (
            !Array.isArray(body.sources) &&
            typeof body.epgUrl !== "string" &&
            !Array.isArray(body.hideKeywords) &&
            !Array.isArray(body.customGroups) &&
            !Array.isArray(body.epgKeywords)
          )
        ) {
          return jsonResponse({ error: "无效的直播源列表" }, 400);
        }
        const cur = await readUserIptvSources(env, user.uid);
        let merged = cur.sources;
        if (Array.isArray(body.sources)) {
          const validated = [];
          for (const item of body.sources.slice(0, 30)) {
            if (!item || typeof item !== "object") continue;
            const urlCheck = validateExternalHttpUrl(item.url);
            if (!urlCheck.ok) {
              return jsonResponse({ error: `无效的直播源地址 (${String(item.url || "")})：${urlCheck.error}` }, 400);
            }
            const itemUa = typeof item.userAgent === "string"
              ? item.userAgent.replace(/[\r\n]+/g, " ").trim().slice(0, 240)
              : "";
            const itemRefRaw = typeof item.referer === "string"
              ? item.referer.replace(/[\r\n]+/g, "").trim().slice(0, 500)
              : "";
            const itemRef = itemRefRaw && /^https?:\/\//i.test(itemRefRaw) ? itemRefRaw : "";
            validated.push({
              id: typeof item.id === "string" ? item.id.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) : "",
              name: sanitizeText(item.name || "自定义直播源", 40) || "自定义直播源",
              url: urlCheck.url,
              userAgent: itemUa,
              referer: itemRef,
              enabled: item.enabled !== false,
              createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
            });
          }
          merged = validated;
          if (body.merge === true) {
            const seen = new Set(cur.sources.map((s) => s.url.toLowerCase()));
            merged = [...cur.sources];
            for (const s of validated) {
              if (!seen.has(s.url.toLowerCase())) {
                seen.add(s.url.toLowerCase());
                merged.push(s);
              }
            }
          }
        }
        const activeId = typeof body.activeId === "string" && body.activeId.trim()
          ? body.activeId.trim()
          : (cur.activeId || "");
        let nextEpgUrl = cur.epgUrl || "";
        if (typeof body.epgUrl === "string") {
          const trimmedEpg = body.epgUrl.trim();
          if (trimmedEpg) {
            const epgCheck = validateExternalHttpUrl(trimmedEpg);
            if (!epgCheck.ok) return jsonResponse({ error: `无效的 EPG 地址：${epgCheck.error}` }, 400);
            nextEpgUrl = epgCheck.url;
          } else {
            nextEpgUrl = "";
          }
        }
        const saved = await writeUserIptvSources(env, user.uid, {
          sources: merged,
          activeId,
          epgUrl: nextEpgUrl,
          hideKeywords: Array.isArray(body.hideKeywords) ? body.hideKeywords : (cur.hideKeywords || []),
          customGroups: Array.isArray(body.customGroups) ? body.customGroups : (cur.customGroups || []),
          epgKeywords: Array.isArray(body.epgKeywords) ? body.epgKeywords : (cur.epgKeywords || []),
        });
        return jsonResponse({ ok: true, ...saved });
      }

      if (pathname.startsWith("/api/iptv/sources/")) {
        const srcId = decodeURIComponent(pathname.slice("/api/iptv/sources/".length)).trim();
        if (!srcId || srcId.includes("/")) return jsonResponse({ error: "Not Found" }, 404);
        const cur = await readUserIptvSources(env, user.uid);
        const idx = cur.sources.findIndex((s) => s.id === srcId);
        if (idx < 0) return jsonResponse({ error: "未找到该直播源" }, 404);

        if (method === "PATCH") {
          const body = (await parseJsonBody(request)) || {};
          const nextList = [...cur.sources];
          const prev = nextList[idx];
          let nextUrl = prev.url;
          if (typeof body.url === "string" && body.url.trim()) {
            const urlCheck = validateExternalHttpUrl(body.url);
            if (!urlCheck.ok) return jsonResponse({ error: urlCheck.error }, 400);
            nextUrl = urlCheck.url;
          }
          const nextUa = typeof body.userAgent === "string"
            ? body.userAgent.replace(/[\r\n]+/g, " ").trim().slice(0, 240)
            : (prev.userAgent || "");
          let nextRef = prev.referer || "";
          if (typeof body.referer === "string") {
            const refRaw = body.referer.replace(/[\r\n]+/g, "").trim().slice(0, 500);
            if (refRaw) {
              const refCheck = validateExternalHttpUrl(refRaw);
              if (!refCheck.ok) return jsonResponse({ error: `无效的 Referer 地址：${refCheck.error}` }, 400);
              nextRef = refCheck.url;
            } else {
              nextRef = "";
            }
          }
          nextList[idx] = {
            ...prev,
            name: typeof body.name === "string" && body.name.trim() ? sanitizeText(body.name, 40) : prev.name,
            url: nextUrl,
            userAgent: nextUa,
            referer: nextRef,
            enabled: typeof body.enabled === "boolean" ? body.enabled : prev.enabled,
          };
          const activeId = body.setActive ? srcId : cur.activeId;
          const saved = await writeUserIptvSources(env, user.uid, { sources: nextList, activeId });
          return jsonResponse({ ok: true, ...saved });
        }

        if (method === "DELETE") {
          const nextList = cur.sources.filter((s) => s.id !== srcId);
          const nextActive = cur.activeId === srcId ? (nextList[0]?.id || "") : cur.activeId;
          const saved = await writeUserIptvSources(env, user.uid, { sources: nextList, activeId: nextActive });
          return jsonResponse({ ok: true, ...saved });
        }
      }

      if (pathname === "/api/iptv/proxy" && method === "GET") {
        const targetRaw = (url.searchParams.get("url") || "").trim();
        const urlCheck = validateExternalHttpUrl(targetRaw);
        if (!urlCheck.ok) {
          return jsonResponse({ error: urlCheck.error }, 400);
        }
        const rawUa = (url.searchParams.get("ua") || "").replace(/[\r\n]+/g, " ").trim().slice(0, 240);
        const rawRef = (url.searchParams.get("referer") || "").replace(/[\r\n]+/g, "").trim().slice(0, 500);
        const reqHeaders = {
          "User-Agent": rawUa || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/plain, application/vnd.apple.mpegurl, audio/x-mpegurl, */*",
        };
        if (rawRef && /^https?:\/\//i.test(rawRef)) {
          const refCheck = validateExternalHttpUrl(rawRef);
          if (refCheck.ok) {
            reqHeaders.Referer = refCheck.url;
          }
        }
        try {
          const res = await fetch(urlCheck.url, {
            headers: reqHeaders,
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) {
            return jsonResponse({ error: `上游直播源响应异常 (${res.status})` }, 502);
          }
          const cl = Number(res.headers.get("content-length") || 0);
          if (cl > 8 * 1024 * 1024) {
            return jsonResponse({ error: "直播源歌单超过 8MB 限制" }, 413);
          }
          const text = await res.text();
          if (text.length > 8 * 1024 * 1024) {
            return jsonResponse({ error: "直播源歌单超过 8MB 限制" }, 413);
          }
          return new Response(text, {
            status: 200,
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "private, max-age=120",
              ...SECURITY_HEADERS,
            },
          });
        } catch (err) {
          return jsonResponse({ error: err?.message || "获取直播源失败" }, 502);
        }
      }

      if (pathname.startsWith("/api/admin/")) {
        if (user.role !== "admin") {
          return jsonResponse({ error: "仅管理员可执行此操作" }, 403);
        }

        if (pathname === "/api/admin/overview" && method === "GET") {
          const [authCfg, invites, users, metaCfg, rt, playSources, totalItems] = await Promise.all([
            readAuthConfig(env),
            readInvites(env),
            readAllUsersWithCounts(env),
            readMetaConfig(env),
            resolveTmdbRuntime(env),
            resolveEffectivePlaySources(env),
            readTotalItemsCount(env),
          ]);
          const computedTotalItems =
            totalItems || users.reduce((s, u) => s + Number(u.itemCount || 0), 0);
          return jsonResponse({
            registrationMode: authCfg.registrationMode,
            adminAuth: {
              usingCustomPassword: Boolean(authCfg.adminPasswordHash && authCfg.adminPasswordSalt),
              updatedAt: authCfg.adminPasswordUpdatedAt || "",
              sessionVersion: authCfg.adminSessionVersion || 0,
            },
            system: {
              storage: env.DB ? "D1" : env.ANIME_KV ? "KV" : "none",
              kvBound: Boolean(env.ANIME_KV),
              r2Bound: Boolean(env.POSTER_R2),
              aiBound: Boolean(env.AI),
              totalItems: computedTotalItems,
              playSourcesVersion: playSources.version || 1,
              assetVer: ASSET_VER,
            },
            invites,
            users,
            tmdb: {
              configured: rt.configured,
              keySource: rt.keySource,
              mode: rt.mode,
              keyMask: maskSecretKey(rt.apiKey),
              hasKvKey: Boolean(metaCfg.tmdbApiKey),
            },
            playSources,
          });
        }

        if (pathname === "/api/admin/sources" && method === "GET") {
          return jsonResponse(await resolveEffectivePlaySources(env));
        }

        if (pathname === "/api/admin/sources/toggle" && method === "PATCH") {
          const body = await parseJsonBody(request);
          const key = typeof body?.key === "string" ? body.key.trim().toLowerCase() : "";
          if (!key) return jsonResponse({ error: "缺少源 key" }, 400);
          const cfg = await readPlaySourcesConfig(env);
          const builtin = PLAY_SOURCES.find((s) => s.key === key);
          if (builtin) {
            const prev = cfg.overrides[key] || {};
            cfg.overrides[key] = {
              enabled: typeof body.enabled === "boolean" ? body.enabled : (typeof prev.enabled === "boolean" ? prev.enabled : Boolean(builtin.enabled)),
              globalCdn: typeof body.globalCdn === "boolean" ? body.globalCdn : (typeof prev.globalCdn === "boolean" ? prev.globalCdn : Boolean(builtin.globalCdn)),
            };
          } else {
            const idx = (cfg.customSources || []).findIndex((s) => s.key === key);
            if (idx < 0) return jsonResponse({ error: "未找到该采集源" }, 404);
            const cur = cfg.customSources[idx];
            cfg.customSources[idx] = {
              ...cur,
              enabled: typeof body.enabled === "boolean" ? body.enabled : cur.enabled !== false,
              globalCdn: typeof body.globalCdn === "boolean" ? body.globalCdn : Boolean(cur.globalCdn),
            };
          }
          cfg.version = (Number(cfg.version) || 0) + 1;
          await writePlaySourcesConfig(env, cfg);
          return jsonResponse({ ok: true, ...(await resolveEffectivePlaySources(env)) });
        }

        if (pathname === "/api/admin/sources" && method === "POST") {
          const body = await parseJsonBody(request);
          if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
          const parsed = sanitizePlaySourceInput(body, { allowAdult: true });
          if (!parsed.ok) return jsonResponse({ error: parsed.error || "源配置无效" }, 400);
          const builtinKeys = new Set(PLAY_SOURCES.map((s) => s.key));
          if (builtinKeys.has(parsed.source.key)) {
            return jsonResponse({ error: "源 key 与内置源冲突，请更换 key" }, 400);
          }
          const cfg = await readPlaySourcesConfig(env);
          const custom = [...(cfg.customSources || [])];
          const existingIdx = custom.findIndex((s) => s.key === parsed.source.key);
          const entry = { ...parsed.source, sourceOrigin: "manual" };
          if (existingIdx >= 0) {
            custom[existingIdx] = entry;
          } else {
            if (custom.length >= 50) return jsonResponse({ error: "自定义采集源最多保留 50 条" }, 400);
            custom.push(entry);
          }
          cfg.customSources = custom;
          cfg.version = (Number(cfg.version) || 0) + 1;
          await writePlaySourcesConfig(env, cfg);
          return jsonResponse({ ok: true, ...(await resolveEffectivePlaySources(env)) });
        }

        if (pathname === "/api/admin/sources/import" && method === "POST") {
          const body = await parseJsonBody(request);
          if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
          const parsed = parseSourcesJsonImport(body.jsonText !== undefined ? body.jsonText : body.sources);
          if (!parsed.ok) return jsonResponse({ error: parsed.error || "导入格式无效" }, 400);
          const cfg = await readPlaySourcesConfig(env);
          const builtinKeys = new Set(PLAY_SOURCES.map((s) => s.key));
          const custom = [...(cfg.customSources || [])];
          let imported = 0;
          let skipped = parsed.skipped || 0;
          for (const src of parsed.sources) {
            if (builtinKeys.has(src.key)) {
              skipped++;
              continue;
            }
            const normApi = src.api.replace(/\/+$/, "").toLowerCase();
            const dupIdx = custom.findIndex(
              (c) => c.key === src.key || String(c.api || "").replace(/\/+$/, "").toLowerCase() === normApi
            );
            const entry = { ...src, sourceOrigin: "import" };
            if (dupIdx >= 0) {
              custom[dupIdx] = { ...custom[dupIdx], ...entry, key: custom[dupIdx].key };
              imported++;
            } else if (custom.length < 50) {
              custom.push(entry);
              imported++;
            } else {
              skipped++;
            }
          }
          cfg.customSources = custom;
          cfg.version = (Number(cfg.version) || 0) + 1;
          await writePlaySourcesConfig(env, cfg);
          return jsonResponse({
            ok: true,
            imported,
            skipped,
            skippedAdult: parsed.skippedAdult || 0,
            ...(await resolveEffectivePlaySources(env)),
          });
        }

        const fetchAndParseSubscription = async (subUrl) => {
          const check = validateExternalHttpUrl(subUrl);
          if (!check.ok) throw new Error(check.error);
          const res = await fetch(check.url, {
            headers: { "User-Agent": DOUBAN_UA, Accept: "application/json, text/plain, */*" },
            signal: AbortSignal.timeout(8000),
          });
          if (!res.ok) throw new Error("订阅地址返回 HTTP " + res.status);
          const text = await res.text();
          if (text.length > 512 * 1024) throw new Error("订阅文件超过 512KB 限制");
          const parsed = parseSourcesJsonImport(text);
          if (!parsed.ok) throw new Error(parsed.error);
          return { cleanUrl: check.url, parsed };
        };

        const mergeSubscriptionIntoConfig = (cfg, subId, parsed) => {
          const builtinKeys = new Set(PLAY_SOURCES.map((s) => s.key));
          const custom = [...(cfg.customSources || [])];
          let imported = 0;
          let skipped = parsed.skipped || 0;
          for (const src of parsed.sources) {
            if (builtinKeys.has(src.key)) {
              skipped++;
              continue;
            }
            const normApi = src.api.replace(/\/+$/, "").toLowerCase();
            const dupIdx = custom.findIndex(
              (c) => c.key === src.key || String(c.api || "").replace(/\/+$/, "").toLowerCase() === normApi
            );
            const entry = { ...src, sourceOrigin: "sub:" + subId };
            if (dupIdx >= 0) {
              custom[dupIdx] = { ...custom[dupIdx], ...entry, key: custom[dupIdx].key };
              imported++;
            } else if (custom.length < 50) {
              custom.push(entry);
              imported++;
            } else {
              skipped++;
            }
          }
          cfg.customSources = custom;
          return { imported, skipped };
        };

        if (pathname === "/api/admin/sources/subscriptions" && method === "POST") {
          const body = await parseJsonBody(request);
          const subUrl = typeof body?.url === "string" ? body.url.trim() : "";
          const name = sanitizeText(body?.name || "", 40) || "订阅源";
          const cfg = await readPlaySourcesConfig(env);
          if ((cfg.subscriptions || []).length >= 10) {
            return jsonResponse({ error: "最多支持 10 个订阅链接" }, 400);
          }
          let fetched;
          try {
            fetched = await fetchAndParseSubscription(subUrl);
          } catch (err) {
            return jsonResponse({ error: err.message || "拉取订阅失败" }, 400);
          }
          const subId = "sub_" + randomHexToken(6);
          const merged = mergeSubscriptionIntoConfig(cfg, subId, fetched.parsed);
          cfg.subscriptions = [
            ...(cfg.subscriptions || []),
            {
              id: subId,
              name,
              url: fetched.cleanUrl,
              lastSyncedAt: new Date().toISOString(),
              lastCount: merged.imported,
            },
          ];
          cfg.version = (Number(cfg.version) || 0) + 1;
          await writePlaySourcesConfig(env, cfg);
          return jsonResponse({
            ok: true,
            imported: merged.imported,
            skipped: merged.skipped,
            skippedAdult: fetched.parsed.skippedAdult || 0,
            ...(await resolveEffectivePlaySources(env)),
          });
        }

        if (pathname.startsWith("/api/admin/sources/subscriptions/") && pathname.endsWith("/sync") && method === "POST") {
          const subId = decodeURIComponent(
            pathname.slice("/api/admin/sources/subscriptions/".length, -"/sync".length)
          ).trim();
          const cfg = await readPlaySourcesConfig(env);
          const subIdx = (cfg.subscriptions || []).findIndex((s) => s.id === subId);
          if (subIdx < 0) return jsonResponse({ error: "未找到该订阅" }, 404);
          let fetched;
          try {
            fetched = await fetchAndParseSubscription(cfg.subscriptions[subIdx].url);
          } catch (err) {
            return jsonResponse({ error: err.message || "同步订阅失败" }, 502);
          }
          const merged = mergeSubscriptionIntoConfig(cfg, subId, fetched.parsed);
          cfg.subscriptions[subIdx] = {
            ...cfg.subscriptions[subIdx],
            lastSyncedAt: new Date().toISOString(),
            lastCount: merged.imported,
          };
          cfg.version = (Number(cfg.version) || 0) + 1;
          await writePlaySourcesConfig(env, cfg);
          return jsonResponse({
            ok: true,
            imported: merged.imported,
            skipped: merged.skipped,
            ...(await resolveEffectivePlaySources(env)),
          });
        }

        if (pathname.startsWith("/api/admin/sources/subscriptions/") && method === "DELETE") {
          const subId = decodeURIComponent(pathname.slice("/api/admin/sources/subscriptions/".length)).trim();
          if (!subId || subId.includes("/")) return jsonResponse({ error: "Not Found" }, 404);
          const cfg = await readPlaySourcesConfig(env);
          const nextSubs = (cfg.subscriptions || []).filter((s) => s.id !== subId);
          if (nextSubs.length === (cfg.subscriptions || []).length) {
            return jsonResponse({ error: "未找到该订阅" }, 404);
          }
          cfg.subscriptions = nextSubs;
          if (url.searchParams.get("removeSources") === "1") {
            cfg.customSources = (cfg.customSources || []).filter((s) => s.sourceOrigin !== "sub:" + subId);
          }
          cfg.version = (Number(cfg.version) || 0) + 1;
          await writePlaySourcesConfig(env, cfg);
          return jsonResponse({ ok: true, ...(await resolveEffectivePlaySources(env)) });
        }

        if (pathname === "/api/admin/sources/test" && method === "POST") {
          const body = (await parseJsonBody(request)) || {};
          const { sources } = await resolveEffectivePlaySources(env);
          const targetKey = typeof body.key === "string" ? body.key.trim().toLowerCase() : "";
          const targets = targetKey
            ? sources.filter((s) => s.key === targetKey)
            : sources.filter((s) => s.enabled && s.searchable !== false).slice(0, 24);
          if (targets.length === 0) return jsonResponse({ error: "未找到待测速采集源" }, 404);
          const results = await Promise.all(targets.map((s) => testPlaySourceHealth(s)));
          const healthyList = results.filter((r) => r && r.ok);
          const failedList = results.filter((r) => !r || !r.ok);
          const avgLatencyMs = healthyList.length > 0
            ? Math.round(healthyList.reduce((acc, r) => acc + (Number(r.latency) || 0), 0) / healthyList.length)
            : 0;
          let disabledCount = 0;
          if (body.autoDisableFailed === true && failedList.length > 0) {
            const cfg = await readPlaySourcesConfig(env);
            cfg.overrides = cfg.overrides && typeof cfg.overrides === "object" ? cfg.overrides : {};
            for (const fr of failedList) {
              if (!fr?.key) continue;
              const prevOv = cfg.overrides[fr.key] && typeof cfg.overrides[fr.key] === "object" ? cfg.overrides[fr.key] : {};
              cfg.overrides[fr.key] = { ...prevOv, enabled: false };
              disabledCount++;
            }
            if (disabledCount > 0) {
              cfg.version = (Number(cfg.version) || 0) + 1;
              await writePlaySourcesConfig(env, cfg);
            }
          }
          return jsonResponse({
            ok: true,
            results,
            summary: {
              total: results.length,
              healthy: healthyList.length,
              failed: failedList.length,
              avgLatencyMs,
              disabledCount,
            },
          });
        }

        if (pathname === "/api/admin/sources/reset" && method === "POST") {
          const body = (await parseJsonBody(request)) || {};
          const cfg = await readPlaySourcesConfig(env);
          cfg.overrides = {};
          if (body.clearCustom === true) {
            cfg.customSources = [];
            cfg.subscriptions = [];
          }
          cfg.version = (Number(cfg.version) || 0) + 1;
          await writePlaySourcesConfig(env, cfg);
          return jsonResponse({ ok: true, ...(await resolveEffectivePlaySources(env)) });
        }

        if (pathname.startsWith("/api/admin/sources/") && method === "DELETE") {
          const key = decodeURIComponent(pathname.slice("/api/admin/sources/".length)).trim().toLowerCase();
          if (!key || key.includes("/")) return jsonResponse({ error: "Not Found" }, 404);
          if (PLAY_SOURCES.some((s) => s.key === key)) {
            return jsonResponse({ error: "内置源不支持删除，请点击停用" }, 400);
          }
          const cfg = await readPlaySourcesConfig(env);
          const next = (cfg.customSources || []).filter((s) => s.key !== key);
          if (next.length === (cfg.customSources || []).length) {
            return jsonResponse({ error: "未找到该自定义源" }, 404);
          }
          cfg.customSources = next;
          cfg.version = (Number(cfg.version) || 0) + 1;
          await writePlaySourcesConfig(env, cfg);
          return jsonResponse({ ok: true, ...(await resolveEffectivePlaySources(env)) });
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

        if (pathname === "/api/admin/password" && method === "POST") {
          const body = await parseJsonBody(request);
          return updateAdminPassword(request, env, body);
        }

        if (pathname === "/api/admin/password" && method === "DELETE") {
          if (!hasStorageBound(env)) {
            return jsonResponse({ error: "未绑定 D1 或 ANIME_KV 存储" }, 500);
          }
          const body = await parseJsonBody(request);
          if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
          const authCfg = await readAuthConfig(env);
          const curOk = await verifyAdminPassword(env, String(body.currentPassword || ""), authCfg);
          if (!curOk) {
            return jsonResponse({ error: "当前密码不正确" }, 401);
          }
          const nextSv = (authCfg.adminSessionVersion || 0) + 1;
          await writeAuthConfig(env, {
            adminPasswordSalt: "",
            adminPasswordHash: "",
            adminPasswordUpdatedAt: "",
            adminSessionVersion: nextSv,
          });
          const token = await createSessionToken(env.ACCESS_PASSWORD, {
            uid: "admin",
            username: "admin",
            role: "admin",
            sv: nextSv,
          });
          return jsonResponse(
            {
              ok: true,
              adminAuth: {
                usingCustomPassword: false,
                updatedAt: "",
                sessionVersion: nextSv,
              },
            },
            200,
            { "Set-Cookie": buildSessionCookie(token, request) }
          );
        }

        if (pathname === "/api/admin/cache/clear" && method === "POST") {
          const body = (await parseJsonBody(request)) || {};
          const target = ["play", "discover", "all"].includes(body.target) ? body.target : "all";
          let playSourcesVersion = null;
          let clearedKeys = 0;
          if (target === "play" || target === "all") {
            const cfg = await readPlaySourcesConfig(env);
            cfg.version = (Number(cfg.version) || 1) + 1;
            const saved = await writePlaySourcesConfig(env, cfg);
            playSourcesVersion = saved.version;
          }
          if (target === "discover" || target === "all") {
            clearedKeys = await clearDiscoverAndRankingCaches(env);
          }
          return jsonResponse({ ok: true, target, playSourcesVersion, clearedKeys });
        }

        if (pathname === "/api/admin/invites" && method === "DELETE") {
          if (url.searchParams.get("exhausted") !== "1") {
            return jsonResponse({ error: "请指定清理参数 exhausted=1" }, 400);
          }
          const invites = await readInvites(env);
          const next = invites.filter((inv) => {
            const max = Number(inv.maxUses || 0);
            const used = Number(inv.usedCount || 0);
            return !(max > 0 && used >= max);
          });
          const removed = invites.length - next.length;
          if (removed > 0) {
            await writeInvites(env, next);
          }
          return jsonResponse({ ok: true, removed, invites: next });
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

        if (pathname === "/api/admin/users" && method === "POST") {
          if (!hasStorageBound(env)) {
            return jsonResponse({ error: "未绑定 D1 或 ANIME_KV 存储" }, 500);
          }
          const body = await parseJsonBody(request);
          if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
          const uCheck = validateUsername(body.username);
          if (!uCheck.ok) return jsonResponse({ error: uCheck.error }, 400);
          const pCheck = validatePassword(body.password);
          if (!pCheck.ok) return jsonResponse({ error: pCheck.error }, 400);
          const existing = await readUserByUsername(env, uCheck.usernameLower);
          if (existing) return jsonResponse({ error: "该用户名已被注册" }, 409);

          const nowIso = new Date().toISOString();
          const uid = "u_" + toBase64Url(crypto.getRandomValues(new Uint8Array(9)));
          const { salt, hash } = await hashUserPassword(pCheck.password);
          const userRecord = {
            uid,
            username: uCheck.username,
            usernameLower: uCheck.usernameLower,
            role: "user",
            salt,
            passwordHash: hash,
            createdAt: nowIso,
            disabled: false,
            invitedByCode: "ADMIN",
          };
          await writeUserRecord(env, userRecord);
          await invalidateRankingCache(env);
          return jsonResponse(
            {
              ok: true,
              user: {
                uid,
                username: uCheck.username,
                disabled: false,
                createdAt: nowIso,
                invitedByCode: "ADMIN",
                itemCount: 0,
              },
            },
            201
          );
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
          const rec = await readUserByUsername(env, unameLower);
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
            await writeUserRecord(env, rec);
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
            await deleteUserAndData(env, unameLower, rec.uid);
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
          if (mt === "short") {
            const results = await searchShortDramas(env, q, 10);
            return jsonResponse({
              results,
              provider: "vod",
              tmdbConfigured: rt.configured,
            });
          }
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
          const entries = Object.values(map || {});
          if (entries.some((r) => r && !r.cover)) {
            const items = await readAnimeList(env, user).catch(() => []);
            if (Array.isArray(items) && items.length > 0) {
              const byId = new Map();
              const byBgm = new Map();
              const byTmdb = new Map();
              const byTitle = new Map();
              for (const it of items) {
                if (!it) continue;
                if (it.id) byId.set(String(it.id), it);
                if (it.bgmId) byBgm.set(Number(it.bgmId), it);
                if (it.tmdbId) byTmdb.set(Number(it.tmdbId), it);
                const nt = normalizeSyncTitle(it.title || "");
                if (nt && (!byTitle.has(nt) || (!byTitle.get(nt).cover && it.cover))) {
                  byTitle.set(nt, it);
                }
              }
              for (const rec of entries) {
                if (!rec || rec.cover) continue;
                const hit =
                  (rec.key && byId.get(String(rec.key))) ||
                  (rec.sourceId && byId.get(String(rec.sourceId))) ||
                  (rec.bgmId && byBgm.get(Number(rec.bgmId))) ||
                  (rec.tmdbId && byTmdb.get(Number(rec.tmdbId))) ||
                  byTitle.get(normalizeSyncTitle(rec.title || "")) ||
                  byTitle.get(normalizeSyncTitle(rec.sourceTitle || ""));
                if (hit) {
                  if (hit.cover) rec.cover = hit.cover;
                  if (!rec.bgmId && hit.bgmId) rec.bgmId = hit.bgmId;
                  if (!rec.tmdbId && hit.tmdbId) {
                    rec.tmdbId = hit.tmdbId;
                    if (!rec.tmdbType && hit.tmdbType) rec.tmdbType = hit.tmdbType;
                  }
                  if ((!rec.total || rec.total <= 0) && hit.total > 0) rec.total = hit.total;
                }
              }
            }
          }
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
          const saved = await upsertPlayProgressRecord(env, user, rec);
          return jsonResponse({ ok: true, record: saved || rec }, 200, { "Cache-Control": "no-store" });
        } catch (err) {
          return jsonResponse({ error: err.message }, 500);
        }
      }

      if (pathname === "/api/play/progress" && method === "DELETE") {
        let key = (url.searchParams.get("key") || "").trim();
        if (!key) {
          const body = await parseJsonBody(request).catch(() => null);
          key = String(body?.key || "").trim();
        }
        if (!key) return jsonResponse({ error: "缺少必填参数 key" }, 400);
        try {
          await deletePlayProgressRecord(env, user, key);
          return jsonResponse({ ok: true, key }, 200, { "Cache-Control": "no-store" });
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
          const maxItems = getMaxUserItems(env);
          const curCount = await countAnimeItems(env, user);
          if (curCount >= maxItems) {
            return jsonResponse({ error: `单账号最多保存 ${maxItems} 条记录` }, 400);
          }
          const item = sanitizeItem(body);
          if (item.summary) {
            item.summary = await ensureChineseSummary(env, item.summary);
          }
          await upsertAnimeItem(env, user, item);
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
        const maxItems = getMaxUserItems(env);
        const mode = body.mode === "merge" || body.mode === "overwrite" ? body.mode : "replace";
        if (mode === "replace" && body.items.length > maxItems) {
          return jsonResponse({ error: `单账号最多导入 ${maxItems} 条记录` }, 400);
        }
        try {
          if (mode !== "replace") {
            const existing = await readAnimeList(env, user);
            const merged = mergeSyncedItems(existing, body.items, mode, maxItems);
            await writeAnimeList(env, user, merged.items);
            return jsonResponse({ items: merged.items, summary: merged.stats });
          }
          const sanitized = body.items.map((x) => sanitizeItem(x));
          await writeAnimeList(env, user, sanitized);
          return jsonResponse({ items: sanitized });
        } catch (err) {
          return jsonResponse({ error: err.message }, 400);
        }
      }

      if (pathname === "/api/anime/sync-bangumi" && method === "POST") {
        const body = await parseJsonBody(request);
        if (!body || typeof body.username !== "string" || !body.username.trim()) {
          return jsonResponse({ error: "请填写 Bangumi 用户名 ID" }, 400);
        }
        const syncMode = body.mode === "overwrite" ? "overwrite" : "merge";
        try {
          const remote = await fetchBangumiUserCollections(body.username, {
            token: body.token,
            subjectTypes: body.subjectTypes,
            maxRequests: 12,
          });
          const drafts = remote.entries
            .map((entry) => mapBangumiCollectionToItem(entry, Boolean(body.includeDropped)))
            .filter(Boolean);
          const maxItems = getMaxUserItems(env);
          const existing = await readAnimeList(env, user);
          const merged = mergeSyncedItems(existing, drafts, syncMode, maxItems);
          await writeAnimeList(env, user, merged.items);
          return jsonResponse({
            items: merged.items,
            summary: {
              username: body.username.trim(),
              fetched: remote.fetched,
              totalRemote: remote.totalRemote,
              truncated: remote.truncated,
              ...merged.stats,
            },
          });
        } catch (err) {
          return jsonResponse({ error: err.message || "Bangumi 同步失败" }, 400);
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
        const histMap = await readAllWatchHistoriesForUser(env, user.uid, items);
        {
          for (const item of items) {
            const history = histMap.get(item.id);
            if (!history || (!history.events.length && !history.rounds.length)) continue;
            const review = buildAnnualReview(history, item, yearNum);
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

      if (pathname === "/api/stats" && method === "GET") {
        const yearParam = (url.searchParams.get("year") || "").trim();
        const year = /^\d{4}$/.test(yearParam) ? Number(yearParam) : new Date().getFullYear();
        const items = await readAnimeList(env, user);
        const histMap = await readAllWatchHistoriesForUser(env, user.uid, items);
        return jsonResponse({ year, ...computeDetailedStats(items, histMap, year) });
      }

      if (pathname === "/api/ai/portrait" && method === "POST") {
        const body = (await parseJsonBody(request)) || {};
        const year = /^\d{4}$/.test(String(body.year || "")) ? Number(body.year) : new Date().getFullYear();
        const items = await readAnimeList(env, user);
        const histMap = await readAllWatchHistoriesForUser(env, user.uid, items);
        const stats = computeDetailedStats(items, histMap, year);
        const portrait = await generateAiTastePortrait(env, user, items, stats, Boolean(body.force), ctx);
        return jsonResponse({ portrait, stats: stats.overview });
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

        const targetItem = await readAnimeItemById(env, user, id);
        if (!targetItem) {
          return jsonResponse({ error: "未找到该条目记录" }, 404);
        }

        if (isEnrich && method === "POST") {
          const body = (await parseJsonBody(request)) || {};
          try {
            const rt = await resolveTmdbRuntime(env);
            const explicitTmdb = body.tmdbId ? { tmdbId: body.tmdbId, tmdbType: body.tmdbType } : null;
            const meta = await resolveItemMeta(env, rt, targetItem, body.bgmId, explicitTmdb);
            if (!meta) {
              return jsonResponse({ error: "未匹配到元数据条目" }, 404);
            }
            const merged = mergeBgmMetadata(targetItem, meta, Boolean(body.force));
            if (merged.summary) {
              merged.summary = await ensureChineseSummary(env, merged.summary);
            }
            await upsertAnimeItem(env, user, merged);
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
            const result = await applyHistoryCommand(env, user.uid, id, targetItem, body);
            if (body.action === "start-rewatch") {
              const nextItem = {
                ...targetItem,
                status: "在追",
                watched: 0,
                updatedAt: todayString(),
              };
              await upsertAnimeItem(env, user, nextItem);
              return jsonResponse({ ...result, item: nextItem });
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
            const prev = targetItem;
            const updated = sanitizeItem(body, prev);
            if (body.summary !== undefined && updated.summary) {
              updated.summary = await ensureChineseSummary(env, updated.summary);
            }
            await upsertAnimeItem(env, user, updated);
            if (prev.status !== updated.status || prev.watched !== updated.watched || prev.total !== updated.total) {
              try { await recordTransitionEvent(env, user.uid, id, updated, prev); } catch {}
            }
            return jsonResponse({ item: updated });
          } catch (err) {
            return jsonResponse({ error: err.message }, 400);
          }
        }

        if (!isAnimeSub && method === "DELETE") {
          await deleteAnimeItem(env, user, id);
          return jsonResponse({ ok: true });
        }
      }

      return jsonResponse({ error: "Not Found" }, 404);
    }

    return new Response("Not Found", { status: 404 });
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handleRequest(request, env, ctx);
    } catch (err) {
      let path = "/";
      try {
        path = new URL(request.url).pathname;
      } catch {}
      console.error(
        JSON.stringify({
          level: "error",
          event: "unhandled_exception",
          method: request.method,
          path,
          error: err instanceof Error ? err.message : String(err),
        })
      );
      return jsonResponse({ error: "服务内部错误" }, 500);
    }
  },
};

