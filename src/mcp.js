import { VALID_MEDIA_TYPES, VALID_STATUSES } from "./constants.js";
import {
  jsonResponse,
  sanitizeInt,
  sanitizeItem,
  sanitizeRating,
  sanitizeTags,
  sanitizeText,
} from "./sanitize.js";
import {
  countAnimeItems,
  getMaxUserItems,
  readAllWatchHistoriesForUser,
  readAnimeList,
  recordTransitionEvent,
  resolveUserByToken,
  upsertAnimeItem,
} from "./storage.js";
import {
  buildUserBroadcastCalendar,
  parseJsonBody,
  resolveTmdbRuntime,
  searchBgm,
  searchTmdb,
} from "./core.js";
import { computeDetailedStats } from "./stats-ai.js";

export async function authenticateApiToken(request, env, pathToken = "") {
  const auth = request.headers.get("Authorization") || "";
  const m = /^Bearer\s+([a-f0-9]{16,64})$/i.exec(auth.trim());
  const tok = (m ? m[1] : pathToken || "").trim();
  if (!tok) return null;
  return resolveUserByToken(env, "api", tok);
}

export async function handleRestV1(request, url, env, user) {
  const { pathname } = url;
  const method = request.method.toUpperCase();

  if (pathname === "/api/v1/items" && method === "GET") {
    const mediaType = (url.searchParams.get("mediaType") || "").trim();
    const status = (url.searchParams.get("status") || "").trim();
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const limit = sanitizeInt(url.searchParams.get("limit"), 100, 1, 500);
    let items = await readAnimeList(env, user);
    if (VALID_MEDIA_TYPES.includes(mediaType)) {
      items = items.filter((x) => (x.mediaType || "anime") === mediaType);
    }
    if (VALID_STATUSES.includes(status)) {
      items = items.filter((x) => x.status === status);
    }
    if (q) {
      items = items.filter(
        (x) =>
          String(x.title || "").toLowerCase().includes(q) ||
          String(x.originalTitle || "").toLowerCase().includes(q) ||
          String(x.note || "").toLowerCase().includes(q)
      );
    }
    return jsonResponse({
      items: items.slice(0, limit),
      total: items.length,
      storage: env.DB ? "d1" : "kv",
    });
  }

  if (pathname === "/api/v1/items" && method === "POST") {
    const body = await parseJsonBody(request);
    if (!body) return jsonResponse({ error: "无效的 JSON 请求体" }, 400);
    const maxItems = getMaxUserItems(env);
    const curCount = await countAnimeItems(env, user);
    if (curCount >= maxItems) {
      return jsonResponse({ error: `单账号最多保存 ${maxItems} 条记录` }, 400);
    }
    try {
      const item = sanitizeItem(body);
      await upsertAnimeItem(env, user, item);
      return jsonResponse({ item }, 201);
    } catch (err) {
      return jsonResponse({ error: err.message }, 400);
    }
  }

  if (pathname === "/api/v1/stats" && method === "GET") {
    const yearParam = (url.searchParams.get("year") || "").trim();
    const year = /^\d{4}$/.test(yearParam) ? Number(yearParam) : new Date().getFullYear();
    const items = await readAnimeList(env, user);
    const histMap = await readAllWatchHistoriesForUser(env, user.uid, items);
    return jsonResponse({ year, ...computeDetailedStats(items, histMap, year) });
  }

  if (pathname === "/api/v1/calendar" && method === "GET") {
    const data = await buildUserBroadcastCalendar(env, user);
    return jsonResponse(data);
  }

  return jsonResponse({ error: "Not Found" }, 404);
}

const MCP_TOOLS = [
  {
    name: "list_items",
    description: "列出并筛选用户个人片单中的动漫、电影或剧集条目。",
    inputSchema: {
      type: "object",
      properties: {
        mediaType: { type: "string", enum: ["anime", "movie", "tv"], description: "频道类型" },
        status: { type: "string", enum: ["在追", "想看", "已看完", "搁置"], description: "追番状态" },
        search: { type: "string", description: "标题/备注关键词" },
        limit: { type: "integer", description: "最多返回条数 (1-100，默认 30)" },
      },
    },
  },
  {
    name: "get_stats",
    description: "获取用户的观影/追番详细统计概览、评分分布、高频标签与四象限口味数据。",
    inputSchema: {
      type: "object",
      properties: {
        year: { type: "integer", description: "统计年份，默认当年" },
      },
    },
  },
  {
    name: "get_calendar",
    description: "获取当季每日追番放送时间表与用户的在追/TMDB下集更新安排。",
    inputSchema: {
      type: "object",
      properties: {
        onlyMine: { type: "boolean", description: "是否只返回用户在片单中的条目" },
      },
    },
  },
  {
    name: "add_item",
    description: "向用户片单添加一部新的动漫、电影或剧集。",
    inputSchema: {
      type: "object",
      required: ["title"],
      properties: {
        title: { type: "string" },
        mediaType: { type: "string", enum: ["anime", "movie", "tv"] },
        status: { type: "string", enum: ["在追", "想看", "已看完", "搁置"] },
        watched: { type: "integer" },
        total: { type: "integer" },
        rating: { type: "number" },
        note: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
      },
    },
  },
  {
    name: "update_progress",
    description: "更新片单中已有条目的观看集数、状态、评分或短评（支持按 id 或 title 模糊匹配）。",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        watched: { type: "integer" },
        status: { type: "string", enum: ["在追", "想看", "已看完", "搁置"] },
        rating: { type: "number" },
        note: { type: "string" },
      },
    },
  },
  {
    name: "search_media",
    description: "从 TMDB / Bangumi 搜索动漫、电影或电视剧元数据。",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: { type: "string" },
        mediaType: { type: "string", enum: ["anime", "movie", "tv"] },
      },
    },
  },
];

async function executeMcpTool(name, args, env, user) {
  const a = args && typeof args === "object" ? args : {};
  if (name === "list_items") {
    let items = await readAnimeList(env, user);
    if (VALID_MEDIA_TYPES.includes(a.mediaType)) {
      items = items.filter((x) => (x.mediaType || "anime") === a.mediaType);
    }
    if (VALID_STATUSES.includes(a.status)) {
      items = items.filter((x) => x.status === a.status);
    }
    const q = String(a.search || "").trim().toLowerCase();
    if (q) {
      items = items.filter(
        (x) =>
          String(x.title || "").toLowerCase().includes(q) ||
          String(x.originalTitle || "").toLowerCase().includes(q) ||
          String(x.note || "").toLowerCase().includes(q)
      );
    }
    const limit = sanitizeInt(a.limit, 30, 1, 100);
    return {
      total: items.length,
      items: items.slice(0, limit).map((x) => ({
        id: x.id,
        title: x.title,
        mediaType: x.mediaType,
        status: x.status,
        watched: x.watched,
        total: x.total,
        rating: x.rating,
        tags: x.tags,
        note: x.note,
      })),
    };
  }

  if (name === "get_stats") {
    const year = sanitizeInt(a.year, new Date().getFullYear(), 2000, 2100);
    const items = await readAnimeList(env, user);
    const histMap = await readAllWatchHistoriesForUser(env, user.uid, items);
    const stats = computeDetailedStats(items, histMap, year);
    return { year, ...stats };
  }

  if (name === "get_calendar") {
    const data = await buildUserBroadcastCalendar(env, user);
    if (a.onlyMine) {
      return {
        ...data,
        weekdays: (data.weekdays || []).map((d) => ({
          ...d,
          items: (d.items || []).filter((it) => it.inMyList),
        })),
      };
    }
    return data;
  }

  if (name === "add_item") {
    const maxItems = getMaxUserItems(env);
    const items = await readAnimeList(env, user);
    if (items.length >= maxItems) throw new Error(`已达单账号条目上限 (${maxItems})`);
    const item = sanitizeItem(a);
    await upsertAnimeItem(env, user, item);
    return { added: true, item };
  }

  if (name === "update_progress") {
    const items = await readAnimeList(env, user);
    let idx = a.id ? items.findIndex((x) => x.id === String(a.id)) : -1;
    if (idx === -1 && a.title) {
      const target = String(a.title).trim().toLowerCase();
      idx = items.findIndex((x) => String(x.title || "").trim().toLowerCase() === target);
      if (idx === -1) {
        idx = items.findIndex((x) => String(x.title || "").toLowerCase().includes(target));
      }
    }
    if (idx === -1) throw new Error("未在片单中找到匹配条目");
    const prev = items[idx];
    const patch = {};
    if (a.watched !== undefined) patch.watched = sanitizeInt(a.watched, prev.watched, 0, 9999);
    if (a.status !== undefined && VALID_STATUSES.includes(a.status)) patch.status = a.status;
    if (a.rating !== undefined) patch.rating = sanitizeRating(a.rating, 1);
    if (a.note !== undefined) patch.note = sanitizeText(a.note, 500);
    if (a.tags !== undefined) patch.tags = sanitizeTags(a.tags);
    const updated = sanitizeItem(patch, prev);
    await upsertAnimeItem(env, user, updated);
    if (prev.status !== updated.status || prev.watched !== updated.watched || prev.total !== updated.total) {
      await recordTransitionEvent(env, user.uid, updated.id, updated, prev).catch(() => {});
    }
    return { updated: true, item: updated };
  }

  if (name === "search_media") {
    const query = sanitizeText(a.query || "", 80);
    if (!query) throw new Error("缺少搜索关键词");
    const mt = VALID_MEDIA_TYPES.includes(a.mediaType) ? a.mediaType : "anime";
    const rt = await resolveTmdbRuntime(env);
    if (rt.useTmdbFor(mt)) {
      const res = await searchTmdb(env, query, 6, mt).catch(() => []);
      if (res.length > 0) return { provider: "tmdb", results: res };
    }
    const bgmRes = await searchBgm(query, 6, mt);
    return { provider: "bgm", results: bgmRes };
  }

  throw new Error(`未知工具：${name}`);
}

export async function handleMcpRequest(request, env, user) {
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { Allow: "POST, OPTIONS" } });
  }
  if (method === "DELETE") {
    return new Response(null, { status: 204 });
  }
  if (method === "GET") {
    if (new URL(request.url).searchParams.get("info") === "1") {
      return jsonResponse({
        name: "anime-tracker",
        protocol: "mcp-streamable-http",
        version: "3.0.0",
        user: user.username,
        tools: MCP_TOOLS.map((t) => t.name),
      });
    }
    return jsonResponse(
      { error: "Method Not Allowed: SSE stream is not offered; use POST for JSON-RPC" },
      405,
      { Allow: "POST, OPTIONS" }
    );
  }
  if (method !== "POST") {
    return jsonResponse({ error: "Method Not Allowed" }, 405, { Allow: "POST, OPTIONS" });
  }
  const msg = await parseJsonBody(request);
  if (!msg || typeof msg !== "object") {
    return jsonResponse({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }
  const id = msg.id !== undefined ? msg.id : null;
  const rpcMethod = String(msg.method || "");

  if (rpcMethod === "notifications/initialized") {
    return new Response(null, { status: 202 });
  }
  if (rpcMethod === "ping") {
    return jsonResponse({ jsonrpc: "2.0", id, result: {} });
  }
  if (rpcMethod === "initialize") {
    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "anime-tracker", version: "3.0.0" },
      },
    });
  }
  if (rpcMethod === "tools/list") {
    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: { tools: MCP_TOOLS },
    });
  }
  if (rpcMethod === "tools/call") {
    const toolName = String(msg.params?.name || "");
    const args = msg.params?.arguments || {};
    try {
      const result = await executeMcpTool(toolName, args, env, user);
      return jsonResponse({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        },
      });
    } catch (err) {
      return jsonResponse({
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: err.message || "Tool execution failed" }],
        },
      });
    }
  }
  return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${rpcMethod}` } }, 400);
}
