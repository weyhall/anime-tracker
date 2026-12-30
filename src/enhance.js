import { SECURITY_HEADERS } from "./constants.js";
import { fnv1aHex, randomHexToken, sanitizeCover, sanitizeText, validateExternalHttpUrl } from "./sanitize.js";

/* ---------------- 1. M3U8 Ad Cleaner ---------------- */

const AD_PATH_RE = /\/(ad|ads|advert|guanggao|preroll|midroll|popad|insert)\b|(?:^|[_/-])(advert|guanggao|preroll|midroll)(?:[_/.-]|$)/i;

function resolvePlaylistUrl(rawRef, baseUrl) {
  const s = String(rawRef || "").trim();
  if (!s) return s;
  try {
    return new URL(s, baseUrl).toString();
  } catch {
    return s;
  }
}

function rewriteTagUri(line, baseUrl) {
  return line.replace(/URI="([^"]+)"/gi, (_, uri) => `URI="${resolvePlaylistUrl(uri, baseUrl)}"`);
}

function getHostAndPrefix(absUrl) {
  try {
    const u = new URL(absUrl);
    const parts = u.pathname.split("/").filter(Boolean);
    const prefix = parts.length >= 2 ? parts.slice(0, 2).join("/") : (parts[0] || "");
    return `${u.host.toLowerCase()}/${prefix.toLowerCase()}`;
  } catch {
    return "";
  }
}

function getHost(absUrl) {
  try {
    return new URL(absUrl).host.toLowerCase();
  } catch {
    return "";
  }
}

export function cleanM3u8Playlist(rawText, baseUrl, origin) {
  const normalized = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const isMaster = lines.some((l) => l.trim().startsWith("#EXT-X-STREAM-INF"));

  if (isMaster) {
    const out = [];
    let expectVariantUrl = false;
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        out.push("");
        continue;
      }
      if (line.startsWith("#EXT-X-STREAM-INF")) {
        expectVariantUrl = true;
        out.push(line);
        continue;
      }
      if (line.startsWith("#")) {
        out.push(line.includes('URI="') ? rewriteTagUri(line, baseUrl) : line);
        continue;
      }
      const absUrl = resolvePlaylistUrl(line, baseUrl);
      if (expectVariantUrl && origin) {
        expectVariantUrl = false;
        out.push(`${origin}/api/play/m3u8-clean?url=${encodeURIComponent(absUrl)}`);
      } else {
        out.push(absUrl);
      }
    }
    return { text: out.join("\n"), removedSegments: 0, isMaster: true };
  }

  // Media playlist: parse header lines + discontinuity blocks of segments
  const headerLines = [];
  const blocks = [];
  let curBlock = { entries: [], duration: 0, hasKey: false, preTags: [] };
  let pendingTags = [];
  let pendingDuration = 0;
  let inSegments = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line === "#EXT-X-ENDLIST") {
      continue;
    }

    if (line === "#EXT-X-DISCONTINUITY") {
      if (curBlock.entries.length > 0) {
        blocks.push(curBlock);
        curBlock = { entries: [], duration: 0, hasKey: false, preTags: [] };
      }
      inSegments = true;
      continue;
    }

    if (line.startsWith("#EXTINF:")) {
      inSegments = true;
      const m = line.match(/^#EXTINF:([0-9.]+)/);
      pendingDuration = m ? Number(m[1]) || 0 : 0;
      pendingTags.push(line);
      continue;
    }

    if (line.startsWith("#")) {
      const processed = line.includes('URI="') ? rewriteTagUri(line, baseUrl) : line;
      if (!inSegments) {
        if (
          processed.startsWith("#EXT-X-KEY") ||
          processed.startsWith("#EXT-X-MAP") ||
          processed.startsWith("#EXT-X-BYTERANGE")
        ) {
          inSegments = true;
          pendingTags.push(processed);
          if (processed.startsWith("#EXT-X-KEY")) curBlock.hasKey = true;
        } else {
          headerLines.push(processed);
        }
      } else {
        pendingTags.push(processed);
        if (processed.startsWith("#EXT-X-KEY")) curBlock.hasKey = true;
      }
      continue;
    }

    // Segment URL
    inSegments = true;
    const absUrl = resolvePlaylistUrl(line, baseUrl);
    curBlock.entries.push({
      tags: pendingTags,
      url: absUrl,
      duration: pendingDuration,
      host: getHost(absUrl),
      hostPrefix: getHostAndPrefix(absUrl),
    });
    curBlock.duration += pendingDuration;
    pendingTags = [];
    pendingDuration = 0;
  }

  if (curBlock.entries.length > 0) {
    blocks.push(curBlock);
  }

  if (blocks.length === 0) {
    return { text: normalized, removedSegments: 0, isMaster: false };
  }

  // Compute dominant host+prefix and total duration
  const prefixDur = new Map();
  const hostDur = new Map();
  let totalDur = 0;
  for (const blk of blocks) {
    totalDur += blk.duration;
    for (const seg of blk.entries) {
      if (seg.hostPrefix) {
        prefixDur.set(seg.hostPrefix, (prefixDur.get(seg.hostPrefix) || 0) + seg.duration);
      }
      if (seg.host) {
        hostDur.set(seg.host, (hostDur.get(seg.host) || 0) + seg.duration);
      }
    }
  }

  let mainPrefix = "";
  let mainPrefixDur = -1;
  for (const [k, v] of prefixDur.entries()) {
    if (v > mainPrefixDur) {
      mainPrefixDur = v;
      mainPrefix = k;
    }
  }
  let mainHost = "";
  let mainHostDur = -1;
  for (const [k, v] of hostDur.entries()) {
    if (v > mainHostDur) {
      mainHostDur = v;
      mainHost = k;
    }
  }

  const keptBlocks = [];
  let removedSegments = 0;

  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    const isShort = blk.duration < 65 && (totalDur <= 0 || blk.duration / totalDur < 0.2);
    const hasAdKeyword = blk.entries.some((e) => AD_PATH_RE.test(e.url));
    const differsHost = mainHost && blk.entries.some((e) => e.host && e.host !== mainHost);
    const differsPrefix = mainPrefix && blk.entries.some((e) => e.hostPrefix && e.hostPrefix !== mainPrefix);
    const isMidRollSandwich =
      i > 0 &&
      i < blocks.length - 1 &&
      blk.duration >= 2 &&
      blk.duration <= 45 &&
      differsPrefix;

    const shouldDrop =
      blocks.length > 1 &&
      isShort &&
      (hasAdKeyword || differsHost || isMidRollSandwich);

    if (shouldDrop) {
      removedSegments += blk.entries.length;
    } else {
      keptBlocks.push(blk);
    }
  }

  // Never drop everything
  const finalBlocks = keptBlocks.length > 0 ? keptBlocks : blocks;
  if (keptBlocks.length === 0) removedSegments = 0;

  const out = [...headerLines];
  let prevHostPrefix = "";
  for (let bi = 0; bi < finalBlocks.length; bi++) {
    const blk = finalBlocks[bi];
    const firstPrefix = blk.entries[0]?.hostPrefix || "";
    if (bi > 0 && (blk.hasKey || (prevHostPrefix && firstPrefix && prevHostPrefix !== firstPrefix))) {
      out.push("#EXT-X-DISCONTINUITY");
    }
    for (const seg of blk.entries) {
      for (const t of seg.tags) out.push(t);
      out.push(seg.url);
    }
    prevHostPrefix = blk.entries[blk.entries.length - 1]?.hostPrefix || prevHostPrefix;
  }

  if (normalized.includes("#EXT-X-ENDLIST")) {
    out.push("#EXT-X-ENDLIST");
  }

  return { text: out.join("\n"), removedSegments, isMaster: false };
}

/* ---------------- 2. DanDanPlay Danmaku Aggregator ---------------- */

function simplifyAnimeKeyword(kw) {
  return String(kw || "")
    .replace(/\s*(第[0-9一二三四五六七八九十]+季|Season\s*\d+|S\d+|Part\s*\d+|Ⅱ|Ⅲ|Ⅳ|2|3|4)\s*$/i, "")
    .replace(/[：:·・!！?？]/g, " ")
    .trim();
}

function extractEpNumber(label) {
  const m = String(label || "").match(/(\d+)/);
  return m ? Number(m[1]) || 0 : 0;
}

function colorIntToHex(colorInt) {
  const n = Number(colorInt);
  if (!Number.isFinite(n) || n < 0) return "#FFFFFF";
  return "#" + (Math.round(n) & 0xffffff).toString(16).padStart(6, "0").toUpperCase();
}

export async function fetchDanmakuForMedia(env, kw, epNum = 0, epLabel = "") {
  const cleanKw = sanitizeText(kw || "", 120);
  if (!cleanKw) return { matchedAnime: "", matchedEpisode: "", episodeId: 0, comments: [] };

  const targetEp = epNum > 0 ? Math.round(epNum) : extractEpNumber(epLabel) || 1;
  const cacheKey = `danmaku_v1:${fnv1aHex(`${cleanKw.toLowerCase()}|${targetEp}`)}`;
  if (env?.ANIME_KV) {
    try {
      const hit = await env.ANIME_KV.get(cacheKey, "json");
      if (hit && Array.isArray(hit.comments)) return hit;
    } catch {}
  }

  const headers = {
    Accept: "application/json",
    "User-Agent": "YunzhongTV/2.0 (AnimeTracker)",
  };

  async function searchEpisodes(term) {
    const u = `https://api.dandanplay.net/api/v2/search/episodes?anime=${encodeURIComponent(term)}`;
    const res = await fetch(u, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    return Array.isArray(data?.animes) ? data.animes : [];
  }

  let animes = [];
  try {
    animes = await searchEpisodes(cleanKw);
    if (animes.length === 0) {
      const simpler = simplifyAnimeKeyword(cleanKw);
      if (simpler && simpler !== cleanKw) {
        animes = await searchEpisodes(simpler);
      }
    }
  } catch {
    return { matchedAnime: "", matchedEpisode: "", episodeId: 0, comments: [] };
  }

  if (animes.length === 0) {
    const empty = { matchedAnime: "", matchedEpisode: "", episodeId: 0, comments: [] };
    if (env?.ANIME_KV) {
      await env.ANIME_KV.put(cacheKey, JSON.stringify(empty), { expirationTtl: 3600 }).catch(() => {});
    }
    return empty;
  }

  // Pick best matching anime
  const normKw = cleanKw.toLowerCase().replace(/\s+/g, "");
  let bestAnime = animes[0];
  let bestScore = -1;
  for (const a of animes) {
    const t = String(a?.animeTitle || "").toLowerCase().replace(/\s+/g, "");
    let score = 0;
    if (t === normKw) score = 100;
    else if (t.startsWith(normKw) || normKw.startsWith(t)) score = 70;
    else if (t.includes(normKw) || normKw.includes(t)) score = 50;
    if (a?.type === "tvseries") score += 5;
    if (score > bestScore) {
      bestScore = score;
      bestAnime = a;
    }
  }

  const eps = Array.isArray(bestAnime?.episodes) ? bestAnime.episodes : [];
  let matchedEp = eps.find((e) => extractEpNumber(e?.episodeTitle) === targetEp);
  if (!matchedEp && eps[targetEp - 1]) {
    matchedEp = eps[targetEp - 1];
  }
  if (!matchedEp && eps[0]) {
    matchedEp = eps[0];
  }

  const episodeId = Number(matchedEp?.episodeId) || 0;
  if (!episodeId) {
    return { matchedAnime: bestAnime?.animeTitle || "", matchedEpisode: "", episodeId: 0, comments: [] };
  }

  let rawComments = [];
  try {
    const cRes = await fetch(
      `https://api.dandanplay.net/api/v2/comment/${episodeId}?withRelated=true&chConvert=1`,
      { headers, signal: AbortSignal.timeout(9000) }
    );
    if (cRes.ok) {
      const cJson = await cRes.json().catch(() => null);
      if (Array.isArray(cJson?.comments)) rawComments = cJson.comments;
    }
  } catch {
    return { matchedAnime: bestAnime?.animeTitle || "", matchedEpisode: matchedEp?.episodeTitle || "", episodeId, comments: [] };
  }

  // Parse compactly & cap at 1500 evenly sampled comments
  const parsed = [];
  for (const rc of rawComments) {
    const text = String(rc?.m || "").trim().slice(0, 80);
    const pParts = String(rc?.p || "").split(",");
    if (!text || pParts.length < 3) continue;
    const t = Math.max(0, Math.round((Number(pParts[0]) || 0) * 10) / 10);
    const mode = Number(pParts[1]) === 4 ? 4 : Number(pParts[1]) === 5 ? 5 : 1;
    const c = colorIntToHex(pParts[2]);
    parsed.push({ t, m: mode, c, s: text });
  }
  parsed.sort((a, b) => a.t - b.t);

  const MAX_COMMENTS = 1500;
  let finalComments = parsed;
  if (parsed.length > MAX_COMMENTS) {
    finalComments = [];
    const step = parsed.length / MAX_COMMENTS;
    for (let i = 0; i < MAX_COMMENTS; i++) {
      finalComments.push(parsed[Math.floor(i * step)]);
    }
  }

  const payload = {
    matchedAnime: sanitizeText(bestAnime?.animeTitle || "", 120),
    matchedEpisode: sanitizeText(matchedEp?.episodeTitle || "", 120),
    episodeId,
    comments: finalComments,
  };

  if (env?.ANIME_KV) {
    await env.ANIME_KV.put(cacheKey, JSON.stringify(payload), { expirationTtl: 21600 }).catch(() => {});
  }
  return payload;
}

/* ---------------- 3. XMLTV EPG Parser ---------------- */

export function normalizeEpgChannelKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[\s\-_·・()（）\[\]【】+]+/g, "")
    .replace(/hd$/i, "")
    .trim();
}

export function parseXmltvTimestamp(raw) {
  const m = String(raw || "").trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?/);
  if (!m) return 0;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const min = Number(m[5]);
  const sec = Number(m[6]);
  let utcMs = Date.UTC(year, month, day, hour, min, sec);
  if (m[7]) {
    const sign = m[7] === "+" ? 1 : -1;
    const offMin = Number(m[8]) * 60 + Number(m[9]);
    utcMs -= sign * offMin * 60 * 1000;
  } else {
    // Default CST (+08:00) for Chinese XMLTV without offset
    utcMs -= 8 * 3600 * 1000;
  }
  return Math.floor(utcMs / 1000);
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export function parseXmltvEpg(xmlText, nowSec = Math.floor(Date.now() / 1000)) {
  const text = String(xmlText || "");
  const windowStart = nowSec - 7 * 86400;
  const windowEnd = nowSec + 24 * 3600;

  // Map channel id -> Set of normalized keys
  const idToKeys = new Map();
  const chRe = /<channel\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/channel>/gi;
  let cm;
  while ((cm = chRe.exec(text)) !== null) {
    const id = cm[1].trim();
    const inner = cm[2];
    const keys = new Set();
    const idNorm = normalizeEpgChannelKey(id);
    if (idNorm) keys.add(idNorm);
    const dnRe = /<display-name\b[^>]*>([\s\S]*?)<\/display-name>/gi;
    let dm;
    while ((dm = dnRe.exec(inner)) !== null) {
      const k = normalizeEpgChannelKey(decodeXmlEntities(dm[1]));
      if (k) keys.add(k);
    }
    if (keys.size > 0) idToKeys.set(id, Array.from(keys));
  }

  const channels = {};
  const progRe = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/gi;
  let pm;
  let channelCount = 0;
  while ((pm = progRe.exec(text)) !== null) {
    const attrs = pm[1];
    const inner = pm[2];
    const startM = attrs.match(/\bstart="([^"]+)"/i);
    const stopM = attrs.match(/\bstop="([^"]+)"/i);
    const chM = attrs.match(/\bchannel="([^"]+)"/i);
    if (!startM || !chM) continue;
    const start = parseXmltvTimestamp(startM[1]);
    const end = stopM ? parseXmltvTimestamp(stopM[1]) : start + 3600;
    if (!start || end < windowStart || start > windowEnd) continue;

    const titleM = inner.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    if (!titleM) continue;
    const title = decodeXmlEntities(titleM[1]).trim().slice(0, 80);
    if (!title) continue;

    const chId = chM[1].trim();
    const targetKeys = idToKeys.get(chId) || [normalizeEpgChannelKey(chId)].filter(Boolean);
    const prog = { start, end, title };
    for (const k of targetKeys) {
      if (!channels[k]) {
        if (channelCount >= 600) continue;
        channels[k] = [];
        channelCount++;
      }
      if (channels[k].length < 160) {
        channels[k].push(prog);
      }
    }
  }

  for (const k of Object.keys(channels)) {
    channels[k].sort((a, b) => a.start - b.start);
  }

  return { updatedAt: new Date(nowSec * 1000).toISOString(), channels };
}

export async function fetchAndParseEpg(env, epgUrl) {
  const urlCheck = validateExternalHttpUrl(epgUrl);
  if (!urlCheck.ok) {
    throw new Error(urlCheck.error || "无效的 EPG 地址");
  }
  const cacheKey = `epg_v2:${fnv1aHex(urlCheck.url)}`;
  if (env?.ANIME_KV) {
    try {
      const hit = await env.ANIME_KV.get(cacheKey, "json");
      if (hit && hit.channels) return hit;
    } catch {}
  }

  const res = await fetch(urlCheck.url, {
    headers: { "User-Agent": "YunzhongTV/2.0", Accept: "application/xml, text/xml, application/gzip, */*" },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`EPG 请求失败 (${res.status})`);
  }

  const buf = await res.arrayBuffer();
  if (buf.byteLength > 16 * 1024 * 1024) {
    throw new Error("EPG 文件超过 16MB 限制");
  }
  const bytes = new Uint8Array(buf);
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  const isGzip =
    urlCheck.url.toLowerCase().endsWith(".gz") ||
    ct.includes("gzip") ||
    (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b);

  let xmlText = "";
  if (isGzip) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    xmlText = await new Response(stream).text();
  } else {
    xmlText = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  }
  if (xmlText.length > 24 * 1024 * 1024) {
    xmlText = xmlText.slice(0, 24 * 1024 * 1024);
  }

  const parsed = parseXmltvEpg(xmlText);
  if (env?.ANIME_KV) {
    const serialized = JSON.stringify(parsed);
    if (serialized.length < 4 * 1024 * 1024) {
      await env.ANIME_KV.put(cacheKey, serialized, { expirationTtl: 1800 }).catch(() => {});
    }
  }
  return parsed;
}

/* ---------------- 3b. TheIntroDB + AniSkip Precise Skip Times ---------------- */

const INTRODB_SEGMENT_LABELS = {
  recap: "前情提要",
  intro: "片头",
  credits: "片尾",
  preview: "预告",
};

const ANISKIP_TYPE_MAP = {
  op: { type: "intro", label: "片头" },
  ed: { type: "credits", label: "片尾" },
  recap: { type: "recap", label: "前情提要" },
};

export function stripSeasonSuffixForLookup(rawTitle) {
  let s = String(rawTitle || "").trim();
  if (!s) return "";
  s = s
    .replace(/\s*(?:第[一二三四五六七八九十百\d]+[季部期篇]|Season\s*\d+|S\d{1,2}|\d+(?:st|nd|rd|th)\s+Season|Part\s*\d+|Cour\s*\d+)(?:\s*[-–—~～].*)?$/i, "")
    .trim();
  return s || String(rawTitle || "").trim();
}

async function resolveTmdbIdWithCache(env, { title, originalTitle, mediaType, resolveTmdbId }) {
  if (typeof resolveTmdbId !== "function") return 0;
  const kind = String(mediaType || "").toLowerCase() === "movie" ? "movie" : "tv";
  const candidates = [];
  const t1 = stripSeasonSuffixForLookup(title);
  const t2 = stripSeasonSuffixForLookup(originalTitle);
  if (t1) candidates.push(t1);
  if (t2 && t2.toLowerCase() !== t1.toLowerCase()) candidates.push(t2);
  if (candidates.length === 0) return 0;

  for (const q of candidates) {
    const cacheKey = `tmdb_resolve_v1:${kind}:${fnv1aHex(q.toLowerCase())}`;
    if (env?.ANIME_KV) {
      try {
        const hit = await env.ANIME_KV.get(cacheKey, "json");
        if (hit && typeof hit.id === "number") {
          if (hit.id > 0) return hit.id;
          continue;
        }
      } catch {}
    }
    try {
      const id = Number(await resolveTmdbId(q, kind)) || 0;
      if (env?.ANIME_KV) {
        await env.ANIME_KV.put(cacheKey, JSON.stringify({ id: id > 0 ? Math.round(id) : 0 }), {
          expirationTtl: id > 0 ? 7 * 86400 : 6 * 3600,
        }).catch(() => {});
      }
      if (id > 0) return Math.round(id);
    } catch {}
  }
  return 0;
}

function normalizeTextForMatch(s) {
  return String(s || "").toLowerCase().replace(/[\s\-_:：·•、。，,！？!?"'「」『』（）()]+/g, "");
}

async function resolveMalIdWithCache(env, title, originalTitle) {
  const candidates = [];
  const orig = stripSeasonSuffixForLookup(originalTitle);
  const zh = stripSeasonSuffixForLookup(title);
  if (orig) candidates.push(orig);
  if (zh && zh.toLowerCase() !== orig.toLowerCase()) candidates.push(zh);
  if (candidates.length === 0) return 0;

  for (const q of candidates) {
    const cacheKey = `mal_resolve_v1:${fnv1aHex(q.toLowerCase())}`;
    if (env?.ANIME_KV) {
      try {
        const hit = await env.ANIME_KV.get(cacheKey, "json");
        if (hit && typeof hit.malId === "number") {
          if (hit.malId > 0) return hit.malId;
          continue;
        }
      } catch {}
    }
    try {
      const res = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(q)}&limit=5`, {
        headers: { Accept: "application/json", "User-Agent": "YunzhongTV/2.0" },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;
      const json = await res.json();
      const list = Array.isArray(json?.data) ? json.data : [];
      const normQ = normalizeTextForMatch(q);
      let picked = 0;
      for (const item of list) {
        const malId = parseInt(item?.mal_id, 10);
        if (!Number.isFinite(malId) || malId <= 0) continue;
        const names = [
          item?.title,
          item?.title_japanese,
          item?.title_english,
          ...(Array.isArray(item?.title_synonyms) ? item.title_synonyms : []),
        ].filter(Boolean);
        if (names.some((n) => normalizeTextForMatch(n) === normQ)) {
          picked = malId;
          break;
        }
      }
      if (!picked && list.length > 0) {
        const firstId = parseInt(list[0]?.mal_id, 10);
        if (Number.isFinite(firstId) && firstId > 0) picked = firstId;
      }
      if (env?.ANIME_KV) {
        await env.ANIME_KV.put(cacheKey, JSON.stringify({ malId: picked }), {
          expirationTtl: picked > 0 ? 7 * 86400 : 6 * 3600,
        }).catch(() => {});
      }
      if (picked > 0) return picked;
    } catch {}
  }
  return 0;
}

async function fetchAniSkipSegments(env, { title, originalTitle, episode, tmdbId, season }) {
  const e = Math.max(1, parseInt(episode, 10) || 1);
  const malId = await resolveMalIdWithCache(env, title, originalTitle);
  if (!malId) return { found: false, source: "aniskip", tmdbId, malId: 0, season, episode: e, segments: [] };

  const cacheKey = `aniskip_v1:${malId}:${e}`;
  if (env?.ANIME_KV) {
    try {
      const hit = await env.ANIME_KV.get(cacheKey, "json");
      if (hit && Array.isArray(hit.segments)) return hit;
    } catch {}
  }

  const url = `https://api.aniskip.com/v2/skip-times/${malId}/${e}?types=op&types=ed&types=recap&episodeLength=0`;
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "YunzhongTV/2.0" },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) {
      const miss = { found: false, source: "aniskip", tmdbId, malId, season, episode: e, segments: [] };
      if (env?.ANIME_KV) {
        await env.ANIME_KV.put(cacheKey, JSON.stringify(miss), { expirationTtl: 3600 }).catch(() => {});
      }
      return miss;
    }
    const data = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    const segments = [];
    for (const item of results) {
      const mapped = ANISKIP_TYPE_MAP[String(item?.skipType || "").toLowerCase()];
      if (!mapped) continue;
      const startSecRaw = Number(item?.interval?.startTime);
      const endSecRaw = Number(item?.interval?.endTime);
      if (!Number.isFinite(startSecRaw) || startSecRaw < 0) continue;
      const startSec = Number(startSecRaw.toFixed(3));
      const endSec = Number.isFinite(endSecRaw) && endSecRaw > startSec ? Number(endSecRaw.toFixed(3)) : null;
      segments.push({ type: mapped.type, label: mapped.label, startSec, endSec });
    }
    segments.sort((a, b) => a.startSec - b.startSec);
    const payload = {
      found: segments.length > 0,
      source: "aniskip",
      tmdbId,
      malId,
      season,
      episode: e,
      segments,
    };
    if (env?.ANIME_KV) {
      await env.ANIME_KV.put(cacheKey, JSON.stringify(payload), {
        expirationTtl: segments.length > 0 ? 86400 : 3600,
      }).catch(() => {});
    }
    return payload;
  } catch {
    return { found: false, source: "aniskip", tmdbId, malId, season, episode: e, segments: [] };
  }
}

export async function fetchTheIntroDbSkipTimes(
  env,
  { tmdbId, title = "", originalTitle = "", mediaType, season, episode, resolveTmdbId } = {}
) {
  const isMovie = String(mediaType || "").toLowerCase() === "movie";
  const s = isMovie ? 0 : Math.max(0, parseInt(season, 10) || 1);
  const e = isMovie ? 0 : Math.max(1, parseInt(episode, 10) || 1);
  const cleanTitle = String(title || "").trim();
  const cleanOrig = String(originalTitle || "").trim();

  let idNum = parseInt(tmdbId, 10);
  if (!Number.isFinite(idNum) || idNum <= 0) {
    idNum = 0;
  }
  if (idNum <= 0 && (cleanTitle || cleanOrig) && typeof resolveTmdbId === "function") {
    idNum = await resolveTmdbIdWithCache(env, {
      title: cleanTitle,
      originalTitle: cleanOrig,
      mediaType: isMovie ? "movie" : "tv",
      resolveTmdbId,
    });
  }

  let introDbResult = { found: false, source: "theintrodb", tmdbId: idNum, season: s, episode: e, segments: [] };

  if (idNum > 0) {
    const cacheKey = `introdb_v2:${idNum}:${isMovie ? "movie" : "tv"}:${s}:${e}`;
    let cacheHit = null;
    if (env?.ANIME_KV) {
      try {
        const hit = await env.ANIME_KV.get(cacheKey, "json");
        if (hit && Array.isArray(hit.segments)) cacheHit = hit;
      } catch {}
    }

    if (cacheHit) {
      introDbResult = cacheHit;
    } else {
      const query = isMovie ? `tmdb_id=${idNum}` : `tmdb_id=${idNum}&season=${s}&episode=${e}`;
      const apiUrl = `https://api.theintrodb.org/v4/media?${query}`;
      try {
        const res = await fetch(apiUrl, {
          headers: { Accept: "application/json", "User-Agent": "YunzhongTV/2.0" },
          signal: AbortSignal.timeout(5000),
        });
        if (res.status === 404) {
          const miss = { found: false, source: "theintrodb", tmdbId: idNum, season: s, episode: e, segments: [] };
          if (env?.ANIME_KV) {
            await env.ANIME_KV.put(cacheKey, JSON.stringify(miss), { expirationTtl: 3600 }).catch(() => {});
          }
          introDbResult = miss;
        } else if (res.ok) {
          const data = await res.json();
          const segments = [];
          for (const type of ["recap", "intro", "credits", "preview"]) {
            const arr = Array.isArray(data?.[type]) ? data[type] : [];
            for (const item of arr) {
              const hasStart = item?.start_ms != null && Number.isFinite(Number(item.start_ms));
              const hasEnd = item?.end_ms != null && Number.isFinite(Number(item.end_ms));
              if (!hasStart && !hasEnd) continue;
              const startMs = hasStart ? Number(item.start_ms) : 0;
              if (!Number.isFinite(startMs) || startMs < 0) continue;
              const startSec = Number((startMs / 1000).toFixed(3));
              const endSec = hasEnd && Number(item.end_ms) > startMs
                ? Number((Number(item.end_ms) / 1000).toFixed(3))
                : null;
              if (!hasStart && endSec == null) continue;
              segments.push({
                type,
                label: INTRODB_SEGMENT_LABELS[type] || type,
                startSec,
                endSec,
              });
            }
          }
          segments.sort((a, b) => a.startSec - b.startSec);
          const payload = {
            found: segments.length > 0,
            source: "theintrodb",
            tmdbId: idNum,
            season: s,
            episode: e,
            segments,
          };
          if (env?.ANIME_KV) {
            await env.ANIME_KV.put(cacheKey, JSON.stringify(payload), {
              expirationTtl: segments.length > 0 ? 86400 : 3600,
            }).catch(() => {});
          }
          introDbResult = payload;
        }
      } catch {}
    }
  }

  if (introDbResult.segments.length > 0) {
    return introDbResult;
  }

  // AniSkip fallback for anime/TV when TheIntroDB has no segments
  if (!isMovie && (cleanTitle || cleanOrig)) {
    const aniSkip = await fetchAniSkipSegments(env, {
      title: cleanTitle,
      originalTitle: cleanOrig,
      episode: e,
      tmdbId: idNum,
      season: s,
    });
    if (aniSkip.segments.length > 0) {
      return aniSkip;
    }
  }

  return introDbResult;
}

/* ---------------- 4. TV Device Pairing & Push-to-TV ---------------- */

const PAIR_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generatePairCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let s = "";
  for (let i = 0; i < 6; i++) {
    if (i === 3) s += "-";
    s += PAIR_CHARS[bytes[i] % PAIR_CHARS.length];
  }
  return s;
}

async function kvPutShort(env, key, valueObj, ttlSec) {
  const raw = JSON.stringify(valueObj);
  // Prefer strongly consistent D1 over KV so QR pairing & TV push never hit KV's 60s edge read cache.
  if (env?.DB) {
    await env.DB.prepare("INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)")
      .bind(key, raw)
      .run();
    return;
  }
  if (env?.ANIME_KV) {
    await env.ANIME_KV.put(key, raw, { expirationTtl: ttlSec });
    return;
  }
  throw new Error("未绑定存储服务");
}

async function kvGetShort(env, key) {
  if (env?.DB) {
    const row = await env.DB.prepare("SELECT value FROM app_config WHERE key = ?").bind(key).first();
    if (!row?.value) return null;
    try {
      const val = JSON.parse(row.value);
      if (val?.exp && Date.now() > val.exp) {
        await env.DB.prepare("DELETE FROM app_config WHERE key = ?").bind(key).run().catch(() => {});
        return null;
      }
      return val;
    } catch {
      return null;
    }
  }
  if (env?.ANIME_KV) {
    const val = await env.ANIME_KV.get(key, "json");
    if (val && typeof val === "object") {
      if (val.exp && Date.now() > val.exp) return null;
      return val;
    }
    return null;
  }
  return null;
}

async function kvDelShort(env, key) {
  if (env?.DB) {
    await env.DB.prepare("DELETE FROM app_config WHERE key = ?").bind(key).run().catch(() => {});
    return;
  }
  if (env?.ANIME_KV) {
    await env.ANIME_KV.delete(key).catch(() => {});
  }
}

export async function createDevicePairCode(env, origin) {
  const code = generatePairCode();
  const token = randomHexToken(20);
  const expiresIn = 300;
  const exp = Date.now() + expiresIn * 1000;
  const normCode = code.replace(/-/g, "");
  await kvPutShort(env, `tv_pair_code:${normCode}`, { token, status: "pending", exp }, expiresIn);
  await kvPutShort(env, `tv_pair_tok:${token}`, { code, status: "pending", exp }, expiresIn);
  return {
    code,
    token,
    pairUrl: `${origin}/pair?code=${encodeURIComponent(code)}`,
    expiresIn,
  };
}

export async function confirmDevicePairCode(env, rawCode, user) {
  const normCode = String(rawCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (normCode.length !== 6) {
    return { ok: false, error: "配对码格式不正确（应为 6 位）" };
  }
  const codeRec = await kvGetShort(env, `tv_pair_code:${normCode}`);
  if (!codeRec || !codeRec.token) {
    return { ok: false, error: "配对码已过期或不存在，请在电视端重新生成" };
  }
  const userPayload = {
    uid: user.uid,
    username: user.username,
    role: user.role,
    sv: Math.max(0, Number(user.sv) || 0),
  };
  await kvPutShort(
    env,
    `tv_pair_tok:${codeRec.token}`,
    { code: normCode, status: "approved", user: userPayload, exp: Date.now() + 120 * 1000 },
    120
  );
  await kvDelShort(env, `tv_pair_code:${normCode}`);
  return { ok: true };
}

export async function pollDevicePairCode(env, token) {
  const cleanTok = String(token || "").trim();
  if (!cleanTok || cleanTok.length < 16) {
    return { status: "expired" };
  }
  const rec = await kvGetShort(env, `tv_pair_tok:${cleanTok}`);
  if (!rec) return { status: "expired" };
  if (rec.status === "approved" && rec.user) {
    await kvDelShort(env, `tv_pair_tok:${cleanTok}`);
    return { status: "approved", user: rec.user };
  }
  return { status: "pending" };
}

export async function saveTvPushPayload(env, uid, rawBody) {
  const type = rawBody?.type === "iptv" ? "iptv" : "media";
  const id = randomHexToken(8);
  const payload = {
    id,
    type,
    title: sanitizeText(rawBody?.title || "", 120),
    mediaType: sanitizeText(rawBody?.mediaType || "anime", 20),
    sourceId: sanitizeText(rawBody?.sourceId || "", 80),
    bgmId: Number(rawBody?.bgmId) > 0 ? Math.round(Number(rawBody.bgmId)) : 0,
    tmdbId: Number(rawBody?.tmdbId) > 0 ? Math.round(Number(rawBody.tmdbId)) : 0,
    tmdbType: rawBody?.tmdbType === "movie" ? "movie" : rawBody?.tmdbType === "tv" ? "tv" : "",
    cover: sanitizeCover(rawBody?.cover || ""),
    iptvUrl: type === "iptv" ? sanitizeText(rawBody?.iptvUrl || "", 500) : "",
    iptvName: type === "iptv" ? sanitizeText(rawBody?.iptvName || "手机推送直播源", 40) : "",
    createdAt: Date.now(),
    exp: Date.now() + 180 * 1000,
  };
  await kvPutShort(env, `tv_push:${uid}`, payload, 180);
  return payload;
}

export async function consumeTvPushPayload(env, uid, sinceId = "") {
  const rec = await kvGetShort(env, `tv_push:${uid}`);
  if (!rec || !rec.id) return null;
  if (sinceId && rec.id === sinceId) return null;
  return rec;
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderMobilePairHtml(rawCode, user) {
  const code = escapeHtml(String(rawCode || "").toUpperCase().slice(0, 10));
  const loggedInName = user ? escapeHtml(user.username || "") : "";
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1" />
<title>云中TV · 电视端扫码登录</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;
    background:linear-gradient(145deg,#0d1117,#111827,#0b0f14);color:#f1f5f9;
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
  .card{width:100%;max-width:400px;background:rgba(22,27,37,.92);border:1px solid rgba(255,255,255,.12);
    border-radius:22px;padding:28px;box-shadow:0 20px 60px rgba(0,0,0,.45)}
  h1{margin:0 0 8px;font-size:22px}
  .sub{margin:0 0 20px;color:#94a3b8;font-size:14px}
  .code{font-size:30px;font-weight:800;letter-spacing:4px;text-align:center;color:#17cf97;
    background:rgba(23,207,151,.12);border:1px solid rgba(23,207,151,.35);border-radius:14px;padding:12px;margin-bottom:20px}
  input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.14);
    background:rgba(15,23,42,.8);color:#fff;font-size:15px;margin-bottom:12px}
  button{width:100%;padding:13px;border:none;border-radius:999px;font-size:16px;font-weight:700;cursor:pointer;
    background:linear-gradient(135deg,#17cf97,#0bc5da);color:#041510}
  button:disabled{opacity:.6}
  .msg{margin-top:14px;font-size:14px;text-align:center;min-height:20px}
  .ok{color:#17cf97}.err{color:#f25c66}
</style>
</head>
<body>
<div class="card">
  <h1>云中TV · 电视扫码登录</h1>
  <p class="sub">${user ? `当前账号：<b>${loggedInName}</b>，点击确认即可在电视上登录` : "登录后将自动授权电视端登录当前账号"}</p>
  <input id="codeInput" value="${code}" placeholder="输入电视端 6 位配对码" style="text-align:center;font-size:22px;font-weight:700;letter-spacing:3px;color:#17cf97" />
  ${user ? "" : `
  <input id="userInput" placeholder="用户名（admin 或注册账号）" autocomplete="username" />
  <input id="pwdInput" type="password" placeholder="登录密码" autocomplete="current-password" />
  `}
  <button id="submitBtn">${user ? "确认授权电视登录" : "登录并授权电视"}</button>
  <div id="msg" class="msg"></div>
</div>
<script>
const isLoggedIn = ${user ? "true" : "false"};
const btn = document.getElementById("submitBtn");
const msg = document.getElementById("msg");
btn.addEventListener("click", async () => {
  const code = document.getElementById("codeInput").value.trim();
  if (!code) { msg.className = "msg err"; msg.textContent = "请输入配对码"; return; }
  btn.disabled = true; msg.className = "msg"; msg.textContent = "处理中…";
  try {
    if (!isLoggedIn) {
      const username = document.getElementById("userInput").value.trim();
      const password = document.getElementById("pwdInput").value;
      const lr = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const ld = await lr.json().catch(() => ({}));
      if (!lr.ok) throw new Error(ld.error || "登录失败");
    }
    const cr = await fetch("/api/auth/device-confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const cd = await cr.json().catch(() => ({}));
    if (!cr.ok) throw new Error(cd.error || "授权失败");
    msg.className = "msg ok";
    msg.textContent = "授权成功！请查看电视屏幕，已自动登录。";
    btn.textContent = "已授权";
  } catch (e) {
    msg.className = "msg err";
    msg.textContent = e.message || "操作失败";
    btn.disabled = false;
  }
});
</script>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      ...SECURITY_HEADERS,
    },
  });
}

/* ---------------- 5. Daily Watch Duration Statistics ---------------- */

const WATCH_MEDIA_TYPES = new Set(["anime", "movie", "tv", "short", "live"]);

function formatYmdUtcOffset(ms = Date.now(), offsetHours = 8) {
  const d = new Date(ms + offsetHours * 3600 * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function normalizeDateKey(raw) {
  const s = String(raw || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return formatYmdUtcOffset(Date.now(), 8);
}

function shiftDateKey(ymd, deltaDays) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function summarizeWatchStats(bucketsMap, todayStr = "") {
  const today = normalizeDateKey(todayStr);
  const buckets = bucketsMap && typeof bucketsMap === "object" ? bucketsMap : {};
  const byType = { anime: 0, movie: 0, tv: 0, short: 0, live: 0 };
  let totalSeconds = 0;

  for (const [, raw] of Object.entries(buckets)) {
    if (!raw || typeof raw !== "object") continue;
    const sec = Math.max(0, Math.round(Number(raw.seconds) || 0));
    totalSeconds += sec;
    for (const k of WATCH_MEDIA_TYPES) {
      byType[k] += Math.max(0, Math.round(Number(raw[k]) || 0));
    }
  }

  const last7Days = [];
  let weekSeconds = 0;
  for (let i = -6; i <= 0; i++) {
    const dk = shiftDateKey(today, i);
    const b = buckets[dk];
    const sec = b ? Math.max(0, Math.round(Number(b.seconds) || 0)) : 0;
    weekSeconds += sec;
    last7Days.push({
      date: dk,
      label: dk.slice(5),
      seconds: sec,
    });
  }

  const todaySeconds = buckets[today] ? Math.max(0, Math.round(Number(buckets[today].seconds) || 0)) : 0;

  let streakDays = 0;
  let cursor = todaySeconds >= 30 ? today : shiftDateKey(today, -1);
  for (let i = 0; i < 90; i++) {
    const b = buckets[cursor];
    if (b && Number(b.seconds) >= 30) {
      streakDays++;
      cursor = shiftDateKey(cursor, -1);
    } else {
      break;
    }
  }

  return {
    today,
    todaySeconds,
    weekSeconds,
    totalSeconds,
    streakDays,
    byType,
    last7Days,
  };
}

export async function recordWatchStatsPing(env, uid, { deltaSec, mediaType, date } = {}) {
  const clamped = Math.max(5, Math.min(600, Math.round(Number(deltaSec) || 0)));
  const mtRaw = String(mediaType || "anime").toLowerCase();
  const mt = WATCH_MEDIA_TYPES.has(mtRaw) ? mtRaw : "anime";
  const dk = normalizeDateKey(date);
  const key = `watch_daily:${uid}`;
  const existing = (await kvGetShort(env, key)) || {};
  const map = existing && typeof existing.days === "object" && existing.days ? { ...existing.days } : {};

  const cur = map[dk] && typeof map[dk] === "object"
    ? { ...map[dk] }
    : { seconds: 0, anime: 0, movie: 0, tv: 0, short: 0, live: 0 };
  cur.seconds = (Number(cur.seconds) || 0) + clamped;
  cur[mt] = (Number(cur[mt]) || 0) + clamped;
  map[dk] = cur;

  const cutoff = shiftDateKey(dk, -90);
  for (const k of Object.keys(map)) {
    if (k < cutoff) delete map[k];
  }

  await kvPutShort(env, key, { days: map, updatedAt: Date.now() }, 90 * 86400);
  return summarizeWatchStats(map, dk);
}

export async function getWatchStatsSummary(env, uid, todayStr = "") {
  const key = `watch_daily:${uid}`;
  const existing = await kvGetShort(env, key);
  const map = existing && typeof existing.days === "object" && existing.days ? existing.days : {};
  return summarizeWatchStats(map, todayStr);
}

/* ---------------- 6. Xtream Codes, Channel Rules & AI Subtitle Translate ---------------- */

export function buildXtreamUrls(server, username, password) {
  let base = String(server || "").trim();
  const user = String(username || "").trim();
  const pass = String(password || "").trim();
  if (!base || !user || !pass) return null;
  if (!/^https?:\/\//i.test(base)) base = `http://${base}`;
  base = base.replace(/\/+$/, "");
  try {
    const parsed = new URL(base);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const originPath = base.replace(/\/(player_api|get|xmltv)\.php.*$/i, "");
    const u = encodeURIComponent(user);
    const p = encodeURIComponent(pass);
    return {
      playlistUrl: `${originPath}/get.php?username=${u}&password=${p}&type=m3u_plus&output=ts`,
      epgUrl: `${originPath}/xmltv.php?username=${u}&password=${p}`,
    };
  } catch {
    return null;
  }
}

export function applyIptvChannelRules(channels, { hideKeywords = [], customGroups = [] } = {}) {
  const list = Array.isArray(channels) ? channels : [];
  const hides = (Array.isArray(hideKeywords) ? hideKeywords : [])
    .map((k) => String(k || "").trim().toLowerCase())
    .filter(Boolean);
  const groups = (Array.isArray(customGroups) ? customGroups : [])
    .filter((r) => r && r.group && Array.isArray(r.keywords))
    .map((r) => ({
      group: String(r.group).trim(),
      keywords: r.keywords.map((k) => String(k || "").trim().toLowerCase()).filter(Boolean),
    }))
    .filter((r) => r.group && r.keywords.length > 0);

  if (hides.length === 0 && groups.length === 0) return list;
  const out = [];
  for (const ch of list) {
    if (!ch) continue;
    const hay = `${ch.name || ""} ${ch.group || ""}`.toLowerCase();
    if (hides.some((k) => hay.includes(k))) continue;
    let mappedGroup = ch.group || "未分组";
    for (const rule of groups) {
      if (rule.keywords.some((k) => hay.includes(k))) {
        mappedGroup = rule.group;
        break;
      }
    }
    out.push(mappedGroup === ch.group ? ch : { ...ch, group: mappedGroup });
  }
  return out;
}

export async function translateSubtitleText(env, { text, targetLang = "zh", sourceLang = "" } = {}) {
  const cleanText = String(text || "").trim().slice(0, 500);
  if (!cleanText) {
    return { ok: false, error: "缺少待翻译字幕文本" };
  }
  const target = /^[a-z]{2}(-[A-Z]{2})?$/.test(String(targetLang || "").trim())
    ? String(targetLang).trim().toLowerCase().slice(0, 2)
    : "zh";
  const source = /^[a-z]{2}$/.test(String(sourceLang || "").trim().toLowerCase())
    ? String(sourceLang).trim().toLowerCase()
    : "en";
  if (!env?.AI || typeof env.AI.run !== "function") {
    return { ok: false, error: "当前 Worker 未绑定 Cloudflare Workers AI" };
  }
  try {
    const res = await env.AI.run("@cf/meta/m2m100-1.2b", {
      text: cleanText,
      source_lang: source,
      target_lang: target,
    });
    const translated = String(res?.translated_text || "").trim();
    if (!translated) {
      return { ok: false, error: "AI 未返回翻译结果" };
    }
    return { ok: true, sourceText: cleanText, translatedText: translated, targetLang: target };
  } catch (err) {
    return { ok: false, error: err?.message || "AI 翻译失败" };
  }
}
