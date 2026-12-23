import {
  BGM_CALENDAR_RAW_CACHE_KEY,
  BGM_UA,
  DISCOVER_COLLECTIONS,
  DISCOVER_GENERIC_TAGS,
  DOUBAN_UA,
  GENRE_ZH_MAP,
  MAX_USER_ITEMS,
  PLAY_SEARCH_CACHE_KEY,
  PLAY_SEARCH_TTL_SECONDS,
  PLAY_SOURCES,
  POSTER_CACHE_CONTROL,
  POSTER_MAX_BYTES,
  RANKING_CACHE_KEY,
  SECURITY_HEADERS,
  SEED_BGM_MAP,
  TMDB_API_BASE,
  TMDB_BACKDROP_BASE,
  TMDB_GENRE_ZH,
  TMDB_IMG_BASE,
  TMDB_NEXT_EP_CACHE_PREFIX,
  VALID_MEDIA_TYPES,
  VALID_TMDB_MODES,
} from "./constants.js";
import {
  fnv1aHex,
  jsonResponse,
  normalizeSyncTitle,
  sanitizeCover,
  sanitizeInt,
  sanitizeItem,
  sanitizePositiveIntOrNull,
  sanitizeRating,
  sanitizeTags,
  sanitizeText,
  sha256Bytes,
  todayString,
} from "./sanitize.js";
import {
  getAuthenticatedUser,
  getMaxUserItems,
  readAnimeList,
  readAuthConfig,
  readMetaConfig,
  recordTransitionEvent,
  resolveEffectivePlaySources,
  saveUserIntegrations,
  writeAnimeList,
} from "./storage.js";

export function parseCnOrInt(raw) {
  const s = String(raw || "").trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return parseInt(s, 10) || 0;
  const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  if (s === "十") return 10;
  let total = 0;
  let cur = 0;
  for (const ch of s) {
    if (ch in digits) {
      cur = digits[ch];
    } else if (ch === "十") {
      total += (cur || 1) * 10;
      cur = 0;
    } else if (ch === "百") {
      total += (cur || 1) * 100;
      cur = 0;
    } else {
      return 0;
    }
  }
  return total + cur;
}

export function numberToCnSeason(n) {
  const num = Math.round(Number(n) || 0);
  if (num <= 0 || num >= 100) return String(num);
  const chars = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  if (num < 10) return chars[num];
  if (num === 10) return "十";
  if (num < 20) return "十" + chars[num % 10];
  return chars[Math.floor(num / 10)] + "十" + (num % 10 > 0 ? chars[num % 10] : "");
}

export function extractVodSeriesInfo(rawTitle) {
  let clean = String(rawTitle || "")
    .replace(/\u3000/g, " ")
    .replace(/[（(【\[][^）)】\]]*[）)】\]]/g, " ")
    .replace(/\s*(?:AI漫剧|Ai漫剧|ai漫剧|AI短剧|Ai短剧|漫剧|爽文短剧|短剧|动态漫|完整版|未删减|合全集|全集|合集)\s*$/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  let seasonNumber = 0;
  let seasonLabel = "";
  let isFinal = false;
  let base = clean;

  const finalRe = /(?:最终季|完结季|大结局篇|终章)$/i;
  const cnNumRe = /(?:第\s*([0-9]+|[零〇一二三四五六七八九十百两]+)\s*(?:季|部|部分|篇|期|辑|弹|章))\s*$/;
  const enSeasonRe = /(?:Part\s*\.?\s*(\d+)|Season\s*(\d+)|S(\d{1,2}))\s*$/i;

  const mFinal = finalRe.exec(base);
  const mCn = !mFinal ? cnNumRe.exec(base) : null;
  const mEn = !mFinal && !mCn ? enSeasonRe.exec(base) : null;

  if (mFinal) {
    seasonNumber = 9998;
    seasonLabel = "最终季";
    isFinal = true;
    base = base.slice(0, mFinal.index).trim();
  } else if (mCn) {
    const n = parseCnOrInt(mCn[1]);
    if (n > 0 && n < 500) {
      seasonNumber = n;
      seasonLabel = `第 ${n} 季`;
      base = base.slice(0, mCn.index).trim();
    }
  } else if (mEn) {
    const n = parseInt(mEn[1] || mEn[2] || mEn[3], 10) || 0;
    if (n > 0 && n < 500) {
      seasonNumber = n;
      seasonLabel = `第 ${n} 季`;
      base = base.slice(0, mEn.index).trim();
    }
  }

  // 再清除剥掉季数后裸露的分隔尾缀（如「之」「·」「-」）及残留「Ai漫剧」前缀
  base = base.replace(/[\s·\-_:：]+$/g, "").trim();
  const baseTitle = base || clean;
  const normBase = normalizeTitleForMatch(baseTitle);
  const zhiIdx = baseTitle.indexOf("之");
  const franchisePrefix = zhiIdx >= 4 ? baseTitle.slice(0, zhiIdx) : "";
  return {
    cleanTitle: clean,
    baseTitle,
    normBase,
    seasonNumber,
    seasonLabel,
    isFinal,
    franchisePrefix,
  };
}

export function normalizeTitleForMatch(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/[\s\u3000]/g, "")
    .replace(/[：:·・,，.。!！?？'"“”‘’《》()（）\[\]【】\-—–_/\\|~～]/g, "")
    .replace(/(国语|粤语|日语|英语|中字|高清|蓝光|完整版|未删减|ai漫剧|漫剧|短剧|第[一二三四五六七八九十\d]+(?:部分|季度|季|期|部))/g, "")
    .trim();
}

function isOrderedSubsequence(shorter, longer) {
  let i = 0;
  for (let j = 0; j < longer.length && i < shorter.length; j++) {
    if (shorter[i] === longer[j]) i++;
  }
  return i === shorter.length;
}

export function buildPlaySearchKeywords(rawKw) {
  const out = [];
  const seen = new Set();
  const add = (val) => {
    const s = String(val || "").replace(/\s+/g, " ").trim();
    if (!s) return;
    const key = s.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(s);
  };

  const info = extractVodSeriesInfo(rawKw);
  if (info.seasonNumber > 0 && info.seasonNumber < 500 && info.baseTitle) {
    const cn = numberToCnSeason(info.seasonNumber);
    add(info.baseTitle + "第" + cn + "季");
    add(info.baseTitle + " 第" + cn + "季");
    add(info.baseTitle + "第" + info.seasonNumber + "季");
    add(info.baseTitle);
    return out.slice(0, 4);
  }

  const base = String(rawKw || "")
    .replace(/\u3000/g, " ")
    .replace(/[！!？?~～]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  add(base);

  const cleaned = String(rawKw || "")
    .replace(/\u3000/g, " ")
    .replace(/[（(【\[][^）)】\]]*[）)】\]]/g, " ")
    .replace(/\s*第\s*[0-9一二三四五六七八九十百两]+\s*(?:部分|季度|季|期|部|篇|弹|章)\s*/g, " ")
    .replace(/\s*(?:Part\s*\.?\s*\d+|Season\s*\d+|Cour\s*\d+)\s*/gi, " ")
    .replace(/\s*(?:剧场版|电影版|TV版|特别篇|总集篇|OVA|OAD|AI漫剧|漫剧|短剧|完整版|未删减|全集|合集)\s*/gi, " ")
    .replace(/^[！!？?:：·\-—–_]+|[！!？?:：·\-—–_]+$/g, "")
    .replace(/\s+/g, "")
    .trim();
  add(cleaned);

  const prefixSource = String(rawKw || "").replace(/\u3000/g, " ").trim();
  const prefixMatch = prefixSource.split(/[:：—]|(?:\s+-\s+)|\s+/)[0] || "";
  const prefix = prefixMatch
    .replace(/[（(【\[][^）)】\]]*[）)】\]]/g, "")
    .replace(/[！!？?:：·\-—–_~～]+$/g, "")
    .trim();
  if (prefix.length >= 2) {
    add(prefix);
  }

  return out.slice(0, 3);
}

export function scoreTitleMatch(target, candidate) {
  const tInfo = extractVodSeriesInfo(target);
  const cInfo = extractVodSeriesInfo(candidate);
  const a = normalizeTitleForMatch(target);
  const b = normalizeTitleForMatch(candidate);
  if (!a || !b) return 0;
  let score = 0;
  if (a === b) score = 100;
  else if (b.startsWith(a) || a.startsWith(b)) {
    const shorter = Math.min(a.length, b.length);
    const longer = Math.max(a.length, b.length);
    score = 70 + Math.round((shorter / longer) * 25);
  } else if (b.includes(a)) {
    score = 55 + Math.round((a.length / b.length) * 20);
  } else if (a.includes(b) && b.length >= 2) {
    score = 52 + Math.round((b.length / a.length) * 20);
  } else if (a.length >= 3 && b.length >= 3) {
    const shorter = a.length <= b.length ? a : b;
    const longer = a.length <= b.length ? b : a;
    if (shorter.length / longer.length >= 0.55 && isOrderedSubsequence(shorter, longer)) {
      score = 45 + Math.round((shorter.length / longer.length) * 20);
    }
  }
  if (score > 0) {
    const tSeason = tInfo.seasonNumber || 0;
    const cSeason = cInfo.seasonNumber || 0;
    if (tSeason > 0 && cSeason > 0) {
      if (tSeason === cSeason) {
        score = Math.min(100, score + 10);
      } else {
        score = Math.max(1, score - 45);
      }
    } else if (tSeason === 0 && cSeason >= 2) {
      score = Math.max(1, score - 15);
    } else if (tSeason >= 2 && cSeason === 0) {
      score = Math.max(1, score - 25);
    }
  }
  return score;
}

export function parsePlayEpisodes(vodPlayUrl) {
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
      const isDirectVideo =
        /\.(m3u8|mp4|m4v|mov|flv|ts)(\?|#|$)/i.test(url) ||
        (/\/m3u8(\/|\?|$)/i.test(url) && !/\.(html?|php|aspx?)(\?|#|$)/i.test(url));
      if (!isDirectVideo) continue;
      episodes.push({ label: label || "第" + (episodes.length + 1) + "集", url });
    }
    if (episodes.length > 0) groups.push(episodes);
  }
  const m3u8Groups = groups.filter((eps) => eps.some((ep) => /\.m3u8(\?|$)/i.test(ep.url)));
  return m3u8Groups.length > 0 ? m3u8Groups : groups;
}

export function comparePlayResults(a, b) {
  const scoreDiff = (b.score || 0) - (a.score || 0);
  if (Math.abs(scoreDiff) > 5) return scoreDiff;
  const cdnDiff = (b.globalCdn ? 1 : 0) - (a.globalCdn ? 1 : 0);
  if (cdnDiff !== 0) return cdnDiff;
  if (scoreDiff !== 0) return scoreDiff;
  const epDiff = (b.epCount || 0) - (a.epCount || 0);
  if (epDiff !== 0) return epDiff;
  return (a.latency || 99999) - (b.latency || 99999);
}

export async function searchOnePlaySource(source, keyword, scoreKeyword = keyword) {
  const sep = source.api.includes("?") ? "&" : "?";
  const target =
    source.api + sep + "ac=videolist&wd=" + encodeURIComponent(keyword) + "&pg=1";
  const startedAt = Date.now();
  let res;
  try {
    res = await fetch(target, {
      headers: {
        "User-Agent": DOUBAN_UA,
        Accept: "application/json, text/plain, */*",
      },
      signal: AbortSignal.timeout(6500),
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
  const latency = Math.max(1, Date.now() - startedAt);
  const list = Array.isArray(data?.list) ? data.list : [];
  const matchKw = String(scoreKeyword || keyword || "").trim() || keyword;
  const reqSeason = extractVodSeriesInfo(matchKw).seasonNumber || 0;
  let out = [];
  for (const row of list) {
    const title = String(row.vod_name || "").trim();
    if (!title) continue;
    const groups = parsePlayEpisodes(row.vod_play_url);
    if (groups.length === 0) continue;
    const epCount = groups.reduce((acc, g) => acc + g.length, 0);
    let score = scoreTitleMatch(matchKw, title);
    if (score <= 0) continue;
    const noiseRe = /(电影解说|解说|预告|花絮|特辑)/i;
    if (noiseRe.test(title) && !noiseRe.test(matchKw)) {
      score = Math.max(1, score - 35);
    }
    const rowSeason = extractVodSeriesInfo(title).seasonNumber || 0;
    out.push({
      source: source.key,
      sourceName: source.name,
      globalCdn: Boolean(source.globalCdn),
      latency,
      title,
      year: String(row.vod_year || "").trim(),
      area: String(row.vod_area || "").trim(),
      seasonNumber: rowSeason,
      score, // 标题相似度，用于排序（不对外暴露为评分）
      epCount,
      remarks: String(row.vod_remarks || "").trim(),
      typeName: String(row.type_name || "").trim(),
      updatedAt: String(row.vod_time || "").trim(),
      groups,
    });
  }
  if (reqSeason > 0) {
    const exact = out.filter((r) => r.seasonNumber === reqSeason);
    if (exact.length > 0) {
      out = exact;
    } else {
      out = out.filter((r) => r.seasonNumber === 0 || r.seasonNumber === reqSeason);
    }
  }
  out.sort((a, b) => b.score - a.score || b.epCount - a.epCount);
  return out.slice(0, 2);
}

export async function testPlaySourceHealth(source) {
  if (!source || !source.api) {
    return { key: source?.key || "", name: source?.name || "", ok: false, latency: 0, status: 0, count: 0, error: "缺少接口地址" };
  }
  const sep = source.api.includes("?") ? "&" : "?";
  const target = source.api + sep + "ac=list&pg=1";
  const t0 = Date.now();
  try {
    const res = await fetch(target, {
      headers: {
        "User-Agent": DOUBAN_UA,
        Accept: "application/json, text/plain, */*",
      },
      signal: AbortSignal.timeout(5500),
    });
    const latency = Math.max(1, Date.now() - t0);
    if (!res.ok) {
      return { key: source.key, name: source.name, ok: false, latency, status: res.status, count: 0, error: "HTTP " + res.status };
    }
    const data = await res.json().catch(() => null);
    const list = Array.isArray(data?.list) ? data.list : null;
    if (!list) {
      return { key: source.key, name: source.name, ok: false, latency, status: res.status, count: 0, error: "非有效 MacCMS JSON" };
    }
    return { key: source.key, name: source.name, ok: true, latency, status: res.status, count: list.length };
  } catch (err) {
    const latency = Math.max(1, Date.now() - t0);
    return {
      key: source.key,
      name: source.name,
      ok: false,
      latency,
      status: 0,
      count: 0,
      error: err?.name === "TimeoutError" ? "请求超时" : (err?.message || "连接失败"),
    };
  }
}

export async function searchPlaySources(env, keyword, refresh = false, ctx = null) {
  const kw = String(keyword || "").trim();
  if (!kw) return { keyword: "", results: [], errors: [] };
  const { version, sources } = await resolveEffectivePlaySources(env);
  const cacheKey = PLAY_SEARCH_CACHE_KEY + (version ? "cfg" + version + ":" : "") + kw.toLowerCase();
  if (!refresh && env?.ANIME_KV) {
    try {
      const cached = await env.ANIME_KV.get(cacheKey, "json");
      if (cached && Array.isArray(cached.results)) return cached;
    } catch {
      // 缓存读失败不影响主流程
    }
  }

  const active = sources.filter((s) => s.enabled && s.searchable !== false).slice(0, 30);
  const candidates = buildPlaySearchKeywords(kw);
  const searchTerms = candidates.length > 0 ? candidates : [kw];
  let results = [];
  let errors = [];
  for (let i = 0; i < searchTerms.length; i++) {
    const term = searchTerms[i];
    if (i > 0 && results.length > 0) break;
    const settled = await Promise.all(
      active.map((s) =>
        searchOnePlaySource(s, term, kw).catch(() => [])
      )
    );
    const termResults = [];
    const termErrors = [];
    settled.forEach((list, idx) => {
      if (list.length === 0) termErrors.push(active[idx].name);
      else termResults.push(...list);
    });
    if (termResults.length > 0) {
      results = termResults;
      errors = termErrors;
      break;
    }
    if (i === 0) errors = termErrors;
  }
  // 跨源优先高匹配度；分差 <= 5 时优先海内外双通源，再按总集数降序、延迟升序
  results.sort(comparePlayResults);
  const payload = {
    keyword: kw,
    results: results.slice(0, 36),
    errors,
    fetchedAt: Date.now(),
  };
  if (env?.ANIME_KV && payload.results.length > 0) {
    const putOp = env.ANIME_KV.put(cacheKey, JSON.stringify(payload), {
      expirationTtl: PLAY_SEARCH_TTL_SECONDS,
    }).catch(() => {});
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(putOp);
    else await putOp;
  }
  return payload;
}

export function createPlaySearchStream({
  env,
  ctx = null,
  kw,
  refresh = false,
  wantBns = false,
  searchBnsFn = null,
  readBnsSessionFn = null,
}) {
  const keyword = String(kw || "").trim();
  const encoder = new TextEncoder();
  const hasBnsTask = Boolean(wantBns && typeof searchBnsFn === "function");
  let closed = false;

  return new ReadableStream({
    async start(controller) {
      const send = (payload) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode("data: " + JSON.stringify(payload) + "\n\n"));
        } catch {
          closed = true;
        }
      };
      const finish = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // ignore close errors on aborted streams
        }
      };

      const { version, sources } = await resolveEffectivePlaySources(env);
      const active = sources.filter((s) => s.enabled && s.searchable !== false).slice(0, 30);
      const totalSources = active.length + (hasBnsTask ? 1 : 0);
      const cacheKey = PLAY_SEARCH_CACHE_KEY + (version ? "cfg" + version + ":" : "") + keyword.toLowerCase();

      try {
        let cached = null;
        if (!refresh && env?.ANIME_KV) {
          try {
            const hit = await env.ANIME_KV.get(cacheKey, "json");
            if (hit && Array.isArray(hit.results)) cached = hit;
          } catch {
            cached = null;
          }
        }

        if (cached) {
          send({ type: "start", totalSources, cached: true });
          send({
            type: "batch",
            source: "cache",
            cached: true,
            results: cached.results,
            completedSources: active.length,
            totalSources,
          });
          let bnsConnected;
          if (hasBnsTask) {
            const t0 = Date.now();
            const [bnsRes, bnsSession] = await Promise.all([
              searchBnsFn().catch(() => []),
              typeof readBnsSessionFn === "function" ? readBnsSessionFn().catch(() => null) : Promise.resolve(null),
            ]);
            const latency = Math.max(1, Date.now() - t0);
            bnsConnected = Boolean(bnsSession && (bnsSession.token || bnsSession.cookie));
            const bnsList = (Array.isArray(bnsRes) ? bnsRes : []).map((r) => ({ ...r, latency }));
            send({
              type: "bns",
              results: bnsList,
              bnsConnected,
              latency,
              completedSources: totalSources,
              totalSources,
            });
          }
          send({
            type: "complete",
            totalSources,
            completedSources: totalSources,
            errors: Array.isArray(cached.errors) ? cached.errors : [],
            bnsConnected,
            cached: true,
          });
          finish();
          return;
        }

        send({ type: "start", totalSources, cached: false });

        let completedSources = 0;
        const allVodResults = [];
        const errors = [];
        let bnsConnected;

        const reqInfo = extractVodSeriesInfo(keyword);
        const isSeasonSearch = reqInfo.seasonNumber > 0 && reqInfo.seasonNumber < 500 && Boolean(reqInfo.baseTitle);
        const compactSeasonKw = isSeasonSearch
          ? reqInfo.baseTitle + "第" + numberToCnSeason(reqInfo.seasonNumber) + "季"
          : keyword;

        const vodTasks = active.map(async (source) => {
          const t0 = Date.now();
          let list = await searchOnePlaySource(source, compactSeasonKw, keyword).catch(() => []);
          if (list.length === 0 && isSeasonSearch) {
            list = await searchOnePlaySource(source, reqInfo.baseTitle, keyword).catch(() => []);
          }
          const latency = Math.max(1, Date.now() - t0);
          completedSources++;
          if (list.length > 0) {
            allVodResults.push(...list);
            send({
              type: "batch",
              source: source.key,
              sourceName: source.name,
              latency,
              results: list,
              completedSources,
              totalSources,
            });
          } else {
            errors.push(source.name);
            send({
              type: "progress",
              source: source.key,
              sourceName: source.name,
              latency,
              failed: true,
              completedSources,
              totalSources,
            });
          }
        });

        const tasks = [...vodTasks];
        if (hasBnsTask) {
          tasks.push(
            (async () => {
              const t0 = Date.now();
              const [bnsRes, bnsSession] = await Promise.all([
                searchBnsFn().catch(() => []),
                typeof readBnsSessionFn === "function" ? readBnsSessionFn().catch(() => null) : Promise.resolve(null),
              ]);
              const latency = Math.max(1, Date.now() - t0);
              bnsConnected = Boolean(bnsSession && (bnsSession.token || bnsSession.cookie));
              const bnsList = (Array.isArray(bnsRes) ? bnsRes : []).map((r) => ({ ...r, latency }));
              completedSources++;
              send({
                type: "bns",
                results: bnsList,
                bnsConnected,
                latency,
                completedSources,
                totalSources,
              });
            })()
          );
        }

        const workPromise = Promise.all(tasks).then(async () => {
          if (allVodResults.length === 0) {
            const fallbackTerms = buildPlaySearchKeywords(keyword).filter(
              (t) => t.toLowerCase() !== keyword.toLowerCase()
            );
            for (const fbTerm of fallbackTerms) {
              if (closed || allVodResults.length > 0) break;
              await Promise.all(
                active.map(async (source) => {
                  const t0 = Date.now();
                  const list = await searchOnePlaySource(source, fbTerm).catch(() => []);
                  const latency = Math.max(1, Date.now() - t0);
                  if (list.length > 0) {
                    allVodResults.push(...list);
                    send({
                      type: "batch",
                      source: source.key,
                      sourceName: source.name,
                      latency,
                      results: list,
                      completedSources,
                      totalSources,
                    });
                  }
                })
              );
            }
          }
          allVodResults.sort(comparePlayResults);
          if (env?.ANIME_KV && allVodResults.length > 0) {
            const payload = {
              keyword,
              results: allVodResults.slice(0, 36),
              errors,
              fetchedAt: Date.now(),
            };
            await env.ANIME_KV.put(cacheKey, JSON.stringify(payload), {
              expirationTtl: PLAY_SEARCH_TTL_SECONDS,
            }).catch(() => {});
          }
        });

        if (ctx && typeof ctx.waitUntil === "function") {
          ctx.waitUntil(workPromise);
        }

        await workPromise;
        send({
          type: "complete",
          totalSources,
          completedSources,
          errors,
          bnsConnected,
          cached: false,
        });
      } catch (err) {
        send({ type: "error", message: err?.message || "流式搜源失败" });
      } finally {
        finish();
      }
    },
    cancel() {
      closed = true;
    },
  });
}

const SHORT_DRAMA_SPECS = {
  short_live: {
    primary: { sourceKey: "lzzy", typeId: 46 },
    fallbacks: [{ sourceKey: "bfzy", typeId: 58 }, { sourceKey: "ryzy", typeId: 46 }],
  },
  short_comic: {
    primary: { sourceKey: "wjzy", typeId: 63 },
    fallbacks: [{ sourceKey: "lzzy", typeId: 52 }, { sourceKey: "bfzy", typeId: 68 }],
  },
  short_ai: {
    primary: { sourceKey: "bfzy", typeId: 68 },
    fallbacks: [{ sourceKey: "lzzy", typeId: 52 }],
  },
  short_all: {
    primary: { sourceKey: "bfzy", typeId: 58 },
    fallbacks: [{ sourceKey: "ryzy", typeId: 46 }, { sourceKey: "lzzy", typeId: 46 }],
  },
  short_rev: {
    primary: { sourceKey: "bfzy", typeId: 62 },
    fallbacks: [{ sourceKey: "ryzy", typeId: 46 }],
  },
  short_ancient: {
    primary: { sourceKey: "bfzy", typeId: 66 },
    fallbacks: [{ sourceKey: "lzzy", typeId: 46 }],
  },
  short_time: {
    primary: { sourceKey: "bfzy", typeId: 60 },
    fallbacks: [{ sourceKey: "ryzy", typeId: 46 }],
  },
  short_urban: {
    primary: { sourceKey: "bfzy", typeId: 65 },
    fallbacks: [{ sourceKey: "lzzy", typeId: 46 }],
  },
};

function stripHtmlTags(raw) {
  return String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeVodDiscoverItem(row, sourceKey, mediaType = "short") {
  if (!row || !row.vod_id || !row.vod_name) return null;
  const groups = parsePlayEpisodes(row.vod_play_url);
  const eps = groups.length > 0 ? Math.max(...groups.map((g) => g.length)) : 1;
  const rawTags = [
    row.type_name,
    row.vod_remarks,
    ...String(row.vod_class || "").split(/[,，/\s]+/),
  ];
  const tags = [];
  const seenTag = new Set();
  for (const t of rawTags) {
    const clean = sanitizeText(t || "", 24);
    if (!clean || seenTag.has(clean)) continue;
    seenTag.add(clean);
    tags.push(clean);
    if (tags.length >= 4) break;
  }
  let cleanSummary = stripHtmlTags(row.vod_content || row.vod_blurb || "");
  if (cleanSummary === "暂无剧情介绍") cleanSummary = "";
  const rawYear = String(row.vod_year || "").trim();
  const airDate = sanitizeText(
    rawYear && rawYear !== "0" ? rawYear : String(row.vod_time || "").slice(0, 10),
    30
  );
  return {
    source: "vod",
    sourceId: `vod:${sourceKey}:${row.vod_id}`,
    mediaType,
    title: sanitizeText(row.vod_name || "", 120),
    originalTitle: sanitizeText(row.vod_sub || "", 150),
    cover: sanitizeCover(String(row.vod_pic || "").replace(/^http:\/\//i, "https://")),
    airDate,
    score: sanitizeRating(row.vod_score, 0),
    eps,
    episodesCount: eps,
    tags,
    genres: tags,
    studio: sanitizeText(row.vod_area || row.type_name || "", 80),
    directors: sanitizeText(row.vod_director || "", 120),
    actors: sanitizeText(row.vod_actor || "", 160),
    summary: sanitizeText(cleanSummary, 1200),
    remarks: sanitizeText(row.vod_remarks || "", 40),
  };
}

export async function fetchShortDramaDiscoverList(env, collection, meta, start = 0, count = 18, refresh = false) {
  const spec = SHORT_DRAMA_SPECS[collection] || SHORT_DRAMA_SPECS.short_live;
  const cacheKey = `cache_short_list_v1_${collection}_${start}_${count}`;
  let staleEntry = null;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json").catch(() => null);
    const cachedPayload = cached && cached.data && typeof cached.data === "object" ? cached.data : cached;
    if (cachedPayload && Array.isArray(cachedPayload.items) && cachedPayload.items.length > 0) {
      if (!refresh && Date.now() - Number(cached?.fetchedAt || 0) < 1800 * 1000) {
        return cachedPayload;
      }
      staleEntry = cachedPayload;
    }
  }

  const pageSize = 20;
  const firstPage = Math.floor(start / pageSize) + 1;
  const lastPage = Math.floor((start + Math.max(1, count) - 1) / pageSize) + 1;
  const pageNums = [];
  for (let p = firstPage; p <= lastPage; p++) pageNums.push(p);

  const candidates = [spec.primary, ...(spec.fallbacks || [])];
  let lastErr = null;
  for (const cand of candidates) {
    const src = PLAY_SOURCES.find((s) => s.key === cand.sourceKey && s.enabled);
    if (!src) continue;
    try {
      const responses = await Promise.all(
        pageNums.map(async (pg) => {
          const apiUrl = `${src.api}?ac=videolist&t=${cand.typeId}&pg=${pg}`;
          const res = await fetch(apiUrl, {
            headers: {
              "User-Agent": DOUBAN_UA,
              Accept: "application/json, text/plain, */*",
            },
            signal: AbortSignal.timeout(7000),
          });
          if (!res.ok) throw new Error(`短剧采集站返回 ${res.status}`);
          return res.json();
        })
      );
      const combined = [];
      const seenIds = new Set();
      let totalResults = 0;
      for (const r of responses) {
        if (Number(r?.total || 0) > totalResults) totalResults = Number(r.total);
        for (const raw of Array.isArray(r?.list) ? r.list : []) {
          const item = normalizeVodDiscoverItem(raw, src.key, meta?.mediaType || "short");
          if (!item || seenIds.has(item.sourceId)) continue;
          seenIds.add(item.sourceId);
          combined.push(item);
        }
      }
      const offsetInFirst = start - (firstPage - 1) * pageSize;
      const items = combined.slice(offsetInFirst, offsetInFirst + count);
      if (items.length > 0) {
        const payload = {
          collection,
          label: meta?.label || "短剧大全",
          mediaType: "short",
          source: "vod",
          start,
          count,
          total: totalResults || items.length,
          items,
        };
        if (env.ANIME_KV) {
          await env.ANIME_KV.put(
            cacheKey,
            JSON.stringify({ fetchedAt: Date.now(), data: payload }),
            { expirationTtl: 86400 }
          ).catch(() => {});
        }
        return payload;
      }
    } catch (err) {
      lastErr = err;
    }
  }

  if (staleEntry && Array.isArray(staleEntry.items) && staleEntry.items.length > 0) {
    return {
      ...staleEntry,
      stale: true,
      sourceNote: "采集源临时波动，当前展示历史缓存",
    };
  }
  throw lastErr || new Error("短剧列表加载失败");
}

export async function fetchVodDiscoverDetail(env, kind, sourceKey, vodId) {
  if (!VALID_MEDIA_TYPES.includes(kind)) {
    throw new Error("无效的影视类型");
  }
  const src = PLAY_SOURCES.find((s) => s.key === sourceKey);
  const id = sanitizePositiveIntOrNull(vodId);
  if (!src || !id) {
    throw new Error("无效的短剧源或条目 ID");
  }
  const cacheKey = `cache_vod_detail_v1_${sourceKey}_${id}`;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json").catch(() => null);
    if (cached && cached.sourceId) {
      return { ...cached, mediaType: kind };
    }
  }
  const res = await fetch(`${src.api}?ac=detail&ids=${id}`, {
    headers: {
      "User-Agent": DOUBAN_UA,
      Accept: "application/json, text/plain, */*",
    },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    throw new Error(`短剧详情请求失败 (${res.status})`);
  }
  const json = await res.json();
  const row = Array.isArray(json?.list) ? json.list[0] : null;
  const detail = normalizeVodDiscoverItem(row, sourceKey, kind);
  if (!detail) {
    throw new Error("未找到短剧详情");
  }
  if (env.ANIME_KV) {
    await env.ANIME_KV.put(cacheKey, JSON.stringify(detail), { expirationTtl: 86400 }).catch(() => {});
  }
  return detail;
}

export async function searchShortDramas(env, keyword, limit = 12) {
  const kw = String(keyword || "").trim();
  if (!kw) return [];
  const searchSources = PLAY_SOURCES.filter((s) => s.enabled && (s.key === "bfzy" || s.key === "lzzy" || s.key === "wjzy"));
  const settled = await Promise.all(
    searchSources.map(async (src) => {
      try {
        const res = await fetch(`${src.api}?ac=videolist&wd=${encodeURIComponent(kw)}&pg=1`, {
          headers: {
            "User-Agent": DOUBAN_UA,
            Accept: "application/json, text/plain, */*",
          },
          signal: AbortSignal.timeout(6500),
        });
        if (!res.ok) return [];
        const json = await res.json();
        return (Array.isArray(json?.list) ? json.list : []).map((row) => ({
          row,
          sourceKey: src.key,
          typeName: String(row?.type_name || ""),
        }));
      } catch {
        return [];
      }
    })
  );
  const allRows = settled.flat();
  const shortTypeRe = /(短剧|爽文|仙侠|都市|穿越|言情|总裁|民国|漫剧|脑洞)/i;
  const preferred = allRows.filter((x) => shortTypeRe.test(x.typeName));
  const pool = preferred.length > 0 ? preferred : allRows;
  const out = [];
  const seenTitles = new Set();
  for (const entry of pool) {
    const item = normalizeVodDiscoverItem(entry.row, entry.sourceKey, "short");
    if (!item || !item.title) continue;
    const norm = normalizeTitleForMatch(item.title) || item.title;
    if (seenTitles.has(norm)) continue;
    seenTitles.add(norm);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

const VOD_SERIES_SOURCE_KEYS = ["hnzy", "bfzy", "lzzy", "mdzy", "ryzy"];

export async function fetchVodSeries(env, rawTitle) {
  const targetInfo = extractVodSeriesInfo(rawTitle);
  const baseTitle = targetInfo.baseTitle || targetInfo.cleanTitle || String(rawTitle || "").trim();
  const normBase = targetInfo.normBase;
  if (!baseTitle || !normBase) {
    return {
      source: "vod",
      baseTitle: "",
      relations: [],
      groups: {},
      groupOrder: [],
      hasRelations: false,
      seasonCount: 0,
    };
  }

  const queryTerm =
    targetInfo.franchisePrefix && targetInfo.franchisePrefix.length >= 4 && baseTitle.length > 10
      ? targetInfo.franchisePrefix
      : baseTitle;
  const priorityMap = new Map(VOD_SERIES_SOURCE_KEYS.map((k, idx) => [k, VOD_SERIES_SOURCE_KEYS.length - idx]));
  const sources = VOD_SERIES_SOURCE_KEYS
    .map((k) => PLAY_SOURCES.find((s) => s.key === k && s.enabled))
    .filter(Boolean);

  const fetchVodPage = async (src, wd, pg) => {
    const sep = src.api.includes("?") ? "&" : "?";
    const url = `${src.api}${sep}ac=videolist&wd=${encodeURIComponent(wd)}&pg=${pg}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": DOUBAN_UA,
        Accept: "application/json, text/plain, */*",
      },
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return { list: [], pagecount: 1 };
    const data = await res.json();
    return {
      list: Array.isArray(data?.list) ? data.list : [],
      pagecount: Number(data?.pagecount || 1),
    };
  };

  const settled = await Promise.all(
    sources.map(async (src) => {
      try {
        const p1 = await fetchVodPage(src, queryTerm, 1);
        const rows = [...p1.list];
        if ((src.key === "hnzy" || src.key === "bfzy") && p1.pagecount >= 2 && p1.list.length >= 20) {
          const p2 = await fetchVodPage(src, queryTerm, 2).catch(() => ({ list: [] }));
          if (Array.isArray(p2.list)) rows.push(...p2.list);
        }
        return rows.map((row) => ({ src, row }));
      } catch {
        return [];
      }
    })
  );

  const seasonMap = new Map();
  const collectionList = [];
  const collectionSeen = new Set();
  const spinoffMap = new Map();

  const pickBetter = (prev, next) => {
    if (!prev) return next;
    const prevScore = (prev.cover ? 10 : 0) + (prev.eps || 0) + (priorityMap.get(prev.sourceKey) || 0) * 3;
    const nextScore = (next.cover ? 10 : 0) + (next.eps || 0) + (priorityMap.get(next.sourceKey) || 0) * 3;
    return nextScore > prevScore ? next : prev;
  };

  for (const bucket of settled) {
    for (const { src, row } of bucket) {
      const vodName = sanitizeText(row?.vod_name || "", 140);
      if (!vodName) continue;
      const item = normalizeVodDiscoverItem(row, src.key, "short");
      if (!item || !item.title) continue;
      const candInfo = extractVodSeriesInfo(vodName);
      const isMainSeries = candInfo.normBase && candInfo.normBase === normBase;
      const isFranchiseMatch =
        !isMainSeries &&
        targetInfo.franchisePrefix &&
        candInfo.cleanTitle.startsWith(targetInfo.franchisePrefix) &&
        /(第|季|篇|部|完结|最终)/.test(candInfo.cleanTitle);

      if (!isMainSeries && !isFranchiseMatch) continue;

      const entry = {
        source: "vod",
        id: item.sourceId,
        sourceId: item.sourceId,
        sourceKey: src.key,
        sourceName: src.name,
        title: candInfo.cleanTitle || item.title,
        originalTitle: item.remarks || (candInfo.cleanTitle !== item.title ? item.title : ""),
        cover: item.cover || "",
        score: item.score || null,
        airDate: item.airDate || "",
        eps: item.eps || 0,
        remarks: item.remarks || "",
        summary: item.summary || "",
        tags: item.tags || [],
        studio: item.studio || "",
        directors: item.directors || "",
        actors: item.actors || "",
        seasonNumber: candInfo.seasonNumber,
        seasonLabel: candInfo.seasonLabel || "",
        isFinal: candInfo.isFinal,
        subjectType: 6,
      };

      if (isMainSeries) {
        if (candInfo.seasonNumber > 0) {
          const sKey = `s:${candInfo.seasonNumber}`;
          seasonMap.set(sKey, pickBetter(seasonMap.get(sKey), entry));
        } else {
          const cKey = `c:${src.key}:${item.title}`;
          if (!collectionSeen.has(cKey)) {
            collectionSeen.add(cKey);
            collectionList.push(entry);
          }
        }
      } else if (isFranchiseMatch) {
        const spKey = candInfo.normBase + "#" + (candInfo.seasonNumber || candInfo.cleanTitle);
        spinoffMap.set(spKey, pickBetter(spinoffMap.get(spKey), entry));
      }
    }
  }

  const seasons = [...seasonMap.values()].sort((a, b) => a.seasonNumber - b.seasonNumber);
  // 若无明确「第1季」，且有同名无季数主条目伴随后续季（第2季起），将其视作第1季置顶
  const hasSeason1 = seasons.some((x) => x.seasonNumber === 1);
  let remainingCollections = collectionList;
  if (!hasSeason1 && seasons.length > 0 && collectionList.length > 0) {
    const firstCol = collectionList.reduce((best, cur) => pickBetter(best, cur), null);
    if (firstCol) {
      seasons.unshift({
        ...firstCol,
        seasonNumber: 1,
        seasonLabel: firstCol.remarks ? `第 1 季` : "第 1 季 / 初始篇",
      });
      remainingCollections = collectionList.filter((x) => x.sourceId !== firstCol.sourceId);
    }
  }

  const spinoffs = [...spinoffMap.values()]
    .sort((a, b) => {
      const baseCmp = String(a.title || "").localeCompare(String(b.title || ""), "zh-CN");
      if (a.seasonNumber && b.seasonNumber) {
        const an = extractVodSeriesInfo(a.title).normBase;
        const bn = extractVodSeriesInfo(b.title).normBase;
        if (an === bn) return a.seasonNumber - b.seasonNumber;
      }
      return baseCmp;
    })
    .slice(0, 15);

  const groups = {};
  if (seasons.length > 0) groups["分季列表"] = seasons;
  if (remainingCollections.length > 0) groups["系列合集"] = remainingCollections.slice(0, 4);
  if (spinoffs.length > 0) groups["同系列衍生"] = spinoffs;

  const groupOrder = ["分季列表", "系列合集", "同系列衍生"].filter((k) => groups[k] && groups[k].length);
  const relations = [...seasons, ...(groups["系列合集"] || []), ...spinoffs];
  return {
    source: "vod",
    baseTitle,
    normBase,
    relations,
    groups,
    groupOrder,
    hasRelations: relations.length > 0,
    seasonCount: seasons.length,
  };
}


export function extractInfoboxField(infobox, keys, maxItems = 2, maxLen = 100) {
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

export function normalizeBgmSubject(subj) {
  if (!subj || !subj.id) return null;
  const rawScore = subj.rating?.score;
  const rawRank = subj.rating?.rank;
  const subjectType = Number(subj.type) || 0;
  const studioKeys =
    subjectType === 1
      ? ["出版社", "连载杂志", "出品"]
      : subjectType === 3
        ? ["厂牌", "发售商", "制作"]
        : subjectType === 4
          ? ["开发", "发行", "制作"]
          : ["动画制作", "制作", "出品"];
  const author =
    subjectType === 1
      ? extractInfoboxField(subj.infobox, ["作者", "原作", "作画"], 3, 120)
      : subjectType === 3
        ? extractInfoboxField(subj.infobox, ["艺术家", "歌手", "作曲", "编曲"], 3, 120)
        : subjectType === 4
          ? extractInfoboxField(subj.infobox, ["开发", "原作"], 3, 120)
          : "";
  return {
    bgmId: Number(subj.id),
    subjectType,
    title: sanitizeText(subj.name_cn || subj.name || "", 120),
    originalTitle: sanitizeText(subj.name || "", 150),
    cover: sanitizeCover(subj.images?.common || subj.images?.medium || subj.images?.large || ""),
    airDate: sanitizeText(subj.date || "", 30),
    eps: sanitizeInt(subj.eps || subj.total_episodes || 0, 0, 0, 9999),
    volumes: sanitizeInt(subj.volumes || 0, 0, 0, 9999),
    bgmScore:
      typeof rawScore === "number" && rawScore > 0
        ? Math.round(rawScore * 10) / 10
        : null,
    bgmRank: typeof rawRank === "number" && rawRank > 0 ? rawRank : null,
    studio: extractInfoboxField(subj.infobox, studioKeys, 2, 100),
    author,
    directors: extractInfoboxField(subj.infobox, ["导演", "监督"], 3, 120),
    actors: extractInfoboxField(subj.infobox, ["主演", "演员"], 5, 200),
    summary: sanitizeText(subj.summary || "", 2000),
    metaTags: Array.isArray(subj.meta_tags)
      ? subj.meta_tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
      : [],
    platform: sanitizeText(subj.platform || "", 30),
  };
}

export async function searchBgm(keyword, limit = 6, mediaType = "anime") {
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

export async function fetchBgmById(bgmId) {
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

export function mergeBgmMetadata(existing, meta, force = false) {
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


export function mapTmdbGenres(genreIds, genreObjs) {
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

export async function tmdbFetch(env, path, params = {}, overrideKey = null) {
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

export function normalizeTmdbListItem(raw, mediaType, tmdbKind) {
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
  const backdrop = raw.backdrop_path ? sanitizeCover(`${TMDB_BACKDROP_BASE}${raw.backdrop_path}`) : "";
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
    backdrop,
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

export function buildTmdbDiscoverSpec(collection) {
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

export async function fetchTmdbDiscoverList(env, collection, meta, start = 0, count = 18, refresh = false) {
  const spec = buildTmdbDiscoverSpec(collection);
  if (!meta || !spec) {
    throw new Error("不支持的 TMDB 榜单类型");
  }
  const cacheKey = `cache_tmdb_discover_v2_${collection}_${start}_${count}`;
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

export async function fetchTmdbDetail(env, kind, tmdbKind, tmdbId) {
  if (!VALID_MEDIA_TYPES.includes(kind)) {
    throw new Error("无效的影视类型");
  }
  const id = sanitizePositiveIntOrNull(tmdbId);
  const normKind = tmdbKind === "movie" ? "movie" : "tv";
  if (!id) {
    throw new Error("无效的 TMDB 条目 ID");
  }
  const cacheKey = `cache_tmdb_detail_v2_${normKind}_${id}`;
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
  const backdrop = d.backdrop_path ? sanitizeCover(`${TMDB_BACKDROP_BASE}${d.backdrop_path}`) : "";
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
    backdrop,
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

export async function searchTmdb(env, keyword, limit = 6, mediaType = "anime") {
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

export async function fetchTmdbSeries(env, tmdbKind, tmdbId) {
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

export async function resolveItemMeta(env, rt, item, explicitBgmId = null, explicitTmdb = null) {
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


export function getDiscoverDateBounds() {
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

export function buildBgmDiscoverBody(collection) {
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

export function normalizeBgmDiscoverItem(subj, mediaType) {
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


export function mapGenresToZh(genres) {
  if (!Array.isArray(genres)) return [];
  return genres
    .map((g) => {
      const k = String(g || "").trim();
      return GENRE_ZH_MAP[k] || k;
    })
    .filter(Boolean)
    .slice(0, 4);
}

export async function fetchAnimeCalendarFallback(env, collection, meta, start = 0, count = 18) {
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

export async function fetchCinemetaDiscoverFallback(env, collection, meta, start = 0, count = 18) {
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

export async function fetchCinemetaDetail(env, kind, imdbId) {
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

export function bgmSubjectHeat(subj) {
  const col = subj?.collection || {};
  const wish = Number(col.wish || 0);
  const collect = Number(col.collect || 0);
  const doing = Number(col.doing || 0);
  const onHold = Number(col.on_hold || 0);
  const votes = Number(subj?.rating?.total || 0);
  const hasCover = subj?.images?.common || subj?.images?.large ? 5 : 0;
  return collect * 1.2 + doing * 2.2 + wish * 0.7 + onHold * 0.5 + votes * 1.5 + hasCover;
}

export function hasAnyTag(subj, wantedList) {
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

export async function fetchBgmSubjectsCatalog(env, collection, meta, start = 0, count = 18, refresh = false) {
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

export async function fetchBgmDiscoverList(env, collection, start = 0, count = 18, refresh = false) {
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

export function detectNonChineseLang(text) {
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

export function splitTranslateChunks(text, maxLen = 600) {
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

export async function sha256Hex(text) {
  const bytes = await sha256Bytes(text);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export async function translateChunkToChinese(env, text, sourceLang) {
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

export async function ensureChineseSummary(env, summary) {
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

export async function fetchBgmDiscoverDetail(env, kind, id) {
  if (!VALID_MEDIA_TYPES.includes(kind)) {
    throw new Error("无效的影视类型");
  }
  const bgmId = sanitizePositiveIntOrNull(id);
  if (!bgmId) {
    throw new Error("无效的条目 ID");
  }
  const cacheKey = `cache_bgm_detail_v3_${bgmId}`;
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
  const isNonVideo = norm.subjectType === 1 || norm.subjectType === 3 || norm.subjectType === 4;
  const detail = {
    bgmId: norm.bgmId,
    subjectType: norm.subjectType,
    volumes: norm.volumes,
    platform: norm.platform,
    mediaType: kind,
    title: norm.title,
    originalTitle: norm.originalTitle,
    cover: norm.cover,
    airDate: norm.airDate,
    score: norm.bgmScore,
    rank: norm.bgmRank,
    genres: (filteredTags.length > 0 ? filteredTags : norm.metaTags).slice(0, 6),
    episodesCount: isNonVideo ? norm.eps : kind === "movie" ? norm.eps || 1 : norm.eps,
    studio: norm.studio,
    author: norm.author,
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


export async function resolveTmdbRuntime(env) {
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


export async function parseJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export async function buildInitialBootstrap(request, env) {
  if (!env.ACCESS_PASSWORD) return null;
  const [user, authCfg, rt] = await Promise.all([
    getAuthenticatedUser(request, env),
    readAuthConfig(env),
    resolveTmdbRuntime(env),
  ]);

  if (user) {
    const [items, cachedRanking] = await Promise.all([
      readAnimeList(env, user),
      env.ANIME_KV ? env.ANIME_KV.get(RANKING_CACHE_KEY, "json").catch(() => null) : Promise.resolve(null),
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

export async function handlePosterProxy(request, url, env, ctx) {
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

  if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === "*")) {
    return new Response(null, {
      status: 304,
      headers: {
        "Cache-Control": POSTER_CACHE_CONTROL,
        ETag: etag,
        "X-Poster-Cache": "ETAG-304",
        ...SECURITY_HEADERS,
      },
    });
  }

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
      if (isHead) {
        edgeHit.body?.cancel?.().catch(() => {});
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
        let responseBody = r2Obj.body;
        if (edgeCache && r2Obj.body && typeof r2Obj.body.tee === "function") {
          const [cacheBranch, respBranch] = r2Obj.body.tee();
          responseBody = respBranch;
          await scheduleWrite(
            edgeCache.put(
              edgeKey,
              new Response(cacheBranch, {
                status: 200,
                headers: {
                  "Content-Type": ct,
                  ...(typeof r2Obj.size === "number" ? { "Content-Length": String(r2Obj.size) } : {}),
                  "Cache-Control": POSTER_CACHE_CONTROL,
                  ETag: etag,
                  "X-Poster-Cache": "EDGE-HIT",
                },
              })
            )
          );
        }
        return new Response(responseBody, {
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

export function mapBangumiCollectionToItem(entry, includeDropped = false) {
  if (!entry || typeof entry !== "object") return null;
  const statusMap = {
    1: "想看",
    2: "已看完",
    3: "在追",
    4: "搁置",
    5: includeDropped ? "搁置" : null,
  };
  const status = statusMap[Number(entry.type)];
  if (!status) return null;
  const subj = entry.subject && typeof entry.subject === "object" ? entry.subject : {};
  const subjectId = sanitizePositiveIntOrNull(entry.subject_id || subj.id);
  const st = Number(entry.subject_type || subj.type || 2);
  let mediaType = "anime";
  if (st === 6) {
    const subjTags = Array.isArray(subj.tags) ? subj.tags : [];
    const looksLikeMovie =
      Number(subj.eps) === 1 &&
      subjTags.some((t) => /电影|剧场版|movie/i.test(String(t?.name || "")));
    mediaType = looksLikeMovie ? "movie" : "tv";
  } else if (st !== 2) {
    return null;
  }
  const nameCn = String(subj.name_cn || "").trim();
  const nameOrig = String(subj.name || "").trim();
  const title = nameCn || nameOrig || (subjectId ? `Bangumi #${subjectId}` : "");
  if (!title) return null;
  const originalTitle = nameOrig && nameOrig !== title ? nameOrig : "";
  const total =
    Number(subj.eps) > 0
      ? Number(subj.eps)
      : mediaType === "movie"
        ? 1
        : 0;
  let watched = Math.max(0, Number.parseInt(entry.ep_status, 10) || 0);
  if (status === "已看完" && watched === 0 && total > 0) {
    watched = total;
  }
  if (total > 0 && watched > total) watched = total;
  const rawRate = Number(entry.rate);
  const rating = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : null;
  const images = subj.images && typeof subj.images === "object" ? subj.images : {};
  const cover = images.large || images.common || images.medium || images.small || "";
  const tagSet = new Set();
  if (Array.isArray(entry.tags)) {
    for (const t of entry.tags) {
      const s = String(t || "").trim();
      if (s) tagSet.add(s);
    }
  }
  if (Number(entry.type) === 5) tagSet.add("抛弃");
  return {
    title,
    originalTitle,
    mediaType,
    status,
    watched,
    total,
    rating,
    tags: [...tagSet].slice(0, 10),
    note: String(entry.comment || "").trim(),
    cover,
    summary: String(subj.short_summary || "").trim(),
    airDate: String(subj.date || "").trim(),
    bgmId: subjectId,
    bgmScore: Number(subj.score) > 0 ? Number(subj.score) : null,
    bgmRank: sanitizePositiveIntOrNull(subj.rank),
  };
}

export function mergeSyncedItems(existingItems, incomingDrafts, mode = "merge", maxItems = MAX_USER_ITEMS) {
  const result = Array.isArray(existingItems) ? existingItems.map((x) => ({ ...x })) : [];
  const byBgmId = new Map();
  const byTmdbKey = new Map();
  const byTitleKey = new Map();

  const indexRow = (item, idx) => {
    if (item.bgmId) byBgmId.set(Number(item.bgmId), idx);
    if (item.tmdbId) byTmdbKey.set(`${item.mediaType || "anime"}:${Number(item.tmdbId)}`, idx);
    const norm = normalizeSyncTitle(item.title);
    if (norm) byTitleKey.set(`${item.mediaType || "anime"}:${norm}`, idx);
    const normOrig = normalizeSyncTitle(item.originalTitle);
    if (normOrig) byTitleKey.set(`${item.mediaType || "anime"}:${normOrig}`, idx);
  };
  result.forEach(indexRow);

  const statusRank = { "想看": 1, "搁置": 2, "在追": 3, "已看完": 4 };
  const addedItems = [];
  let added = 0;
  let updated = 0;
  let skipped = 0;
  let skippedLimit = 0;
  const seenIncoming = new Set();

  for (const rawDraft of Array.isArray(incomingDrafts) ? incomingDrafts : []) {
    if (!rawDraft || !rawDraft.title) continue;
    let draft;
    try {
      draft = sanitizeItem(rawDraft);
    } catch {
      skipped++;
      continue;
    }
    const dedupKey = draft.bgmId
      ? `bgm:${draft.bgmId}`
      : draft.tmdbId
        ? `tmdb:${draft.mediaType}:${draft.tmdbId}`
        : `title:${draft.mediaType}:${normalizeSyncTitle(draft.title)}`;
    if (seenIncoming.has(dedupKey)) {
      skipped++;
      continue;
    }
    seenIncoming.add(dedupKey);

    let matchIdx = -1;
    if (draft.bgmId && byBgmId.has(Number(draft.bgmId))) {
      matchIdx = byBgmId.get(Number(draft.bgmId));
    } else if (draft.tmdbId && byTmdbKey.has(`${draft.mediaType}:${Number(draft.tmdbId)}`)) {
      matchIdx = byTmdbKey.get(`${draft.mediaType}:${Number(draft.tmdbId)}`);
    } else {
      const k1 = `${draft.mediaType}:${normalizeSyncTitle(draft.title)}`;
      const k2 = draft.originalTitle ? `${draft.mediaType}:${normalizeSyncTitle(draft.originalTitle)}` : "";
      if (byTitleKey.has(k1)) matchIdx = byTitleKey.get(k1);
      else if (k2 && byTitleKey.has(k2)) matchIdx = byTitleKey.get(k2);
    }

    if (matchIdx !== -1) {
      const cur = result[matchIdx];
      let changed = false;
      const patch = { ...cur };

      const fillIfEmpty = (field, val) => {
        if ((patch[field] === undefined || patch[field] === null || patch[field] === "") && val !== undefined && val !== null && val !== "") {
          patch[field] = val;
          changed = true;
        }
      };
      fillIfEmpty("bgmId", draft.bgmId);
      fillIfEmpty("tmdbId", draft.tmdbId);
      fillIfEmpty("tmdbType", draft.tmdbType);
      fillIfEmpty("imdbId", draft.imdbId);
      fillIfEmpty("cover", draft.cover);
      fillIfEmpty("summary", draft.summary);
      fillIfEmpty("airDate", draft.airDate);
      fillIfEmpty("originalTitle", draft.originalTitle);
      fillIfEmpty("studio", draft.studio);
      fillIfEmpty("directors", draft.directors);
      fillIfEmpty("actors", draft.actors);
      if (patch.bgmScore == null && draft.bgmScore != null) { patch.bgmScore = draft.bgmScore; changed = true; }
      if (patch.bgmRank == null && draft.bgmRank != null) { patch.bgmRank = draft.bgmRank; changed = true; }
      if (patch.tmdbScore == null && draft.tmdbScore != null) { patch.tmdbScore = draft.tmdbScore; changed = true; }

      const mergedTags = [...new Set([...(Array.isArray(cur.tags) ? cur.tags : []), ...(draft.tags || [])])].slice(0, 12);
      if (mergedTags.length !== (Array.isArray(cur.tags) ? cur.tags.length : 0)) {
        patch.tags = mergedTags;
        changed = true;
      }

      if (mode === "overwrite") {
        if (patch.status !== draft.status) { patch.status = draft.status; changed = true; }
        if (draft.total > 0 && patch.total !== draft.total) { patch.total = draft.total; changed = true; }
        if (patch.watched !== draft.watched) { patch.watched = draft.watched; changed = true; }
        if (draft.rating !== null && patch.rating !== draft.rating) { patch.rating = draft.rating; changed = true; }
        if (draft.note && patch.note !== draft.note) { patch.note = draft.note; changed = true; }
      } else {
        if ((patch.total || 0) === 0 && draft.total > 0) { patch.total = draft.total; changed = true; }
        const nextWatched = Math.max(Number(patch.watched) || 0, Number(draft.watched) || 0);
        const clampedWatched = patch.total > 0 ? Math.min(patch.total, nextWatched) : nextWatched;
        if (clampedWatched !== (Number(patch.watched) || 0)) { patch.watched = clampedWatched; changed = true; }
        if ((statusRank[draft.status] || 0) > (statusRank[patch.status] || 0)) {
          patch.status = draft.status;
          changed = true;
        }
        if (patch.rating == null && draft.rating != null) { patch.rating = draft.rating; changed = true; }
        if (!patch.note && draft.note) { patch.note = draft.note; changed = true; }
      }

      if (changed) {
        result[matchIdx] = sanitizeItem(patch, cur);
        indexRow(result[matchIdx], matchIdx);
        updated++;
      } else {
        skipped++;
      }
      continue;
    }

    if (result.length + addedItems.length >= maxItems) {
      skippedLimit++;
      continue;
    }
    addedItems.push(draft);
    added++;
  }

  return {
    items: [...addedItems, ...result],
    stats: { added, updated, skipped, skippedLimit },
  };
}

export async function fetchBangumiUserCollections(username, opts = {}) {
  const cleanUser = String(username || "").trim();
  if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(cleanUser)) {
    throw new Error("用户名格式无效，请填写 Bangumi 主页链接中的用户名 ID（如 sai）");
  }
  const requestedTypes = Array.isArray(opts.subjectTypes) ? opts.subjectTypes : [2, 6];
  const types = [...new Set(requestedTypes.map((n) => Number(n)).filter((n) => n === 2 || n === 6))];
  if (types.length === 0) types.push(2);
  const maxRequests = Math.max(1, Math.min(20, Number(opts.maxRequests) || 12));
  const limit = 50;
  const headers = {
    "User-Agent": BGM_UA,
    Accept: "application/json",
  };
  const token = typeof opts.token === "string" ? opts.token.trim() : "";
  if (token) headers.Authorization = `Bearer ${token}`;

  const entries = [];
  let reqCount = 0;
  let totalRemote = 0;
  let truncated = false;

  for (const st of types) {
    let offset = 0;
    let typeTotal = null;
    while (true) {
      if (reqCount >= maxRequests) {
        truncated = true;
        break;
      }
      reqCount++;
      const apiUrl = `https://api.bgm.tv/v0/users/${encodeURIComponent(cleanUser)}/collections?subject_type=${st}&limit=${limit}&offset=${offset}`;
      const res = await fetch(apiUrl, { headers, signal: AbortSignal.timeout(10000) });
      if (res.status === 404) {
        throw new Error("未找到该 Bangumi 用户，请检查主页链接中的用户名 ID（非显示昵称）");
      }
      if (res.status === 401 || res.status === 403) {
        throw new Error("Bangumi 访问被拒绝或 Token 无效");
      }
      if (res.status === 429) {
        throw new Error("Bangumi API 请求过于频繁，请稍后再试");
      }
      if (!res.ok) {
        throw new Error(`Bangumi 接口返回 HTTP ${res.status}`);
      }
      const data = await res.json();
      const rows = Array.isArray(data?.data) ? data.data : [];
      if (typeTotal === null) {
        typeTotal = Number(data?.total) || rows.length;
        totalRemote += typeTotal;
      }
      entries.push(...rows);
      offset += rows.length;
      if (rows.length < limit || offset >= typeTotal) break;
    }
    if (truncated) break;
  }

  return {
    entries,
    fetched: entries.length,
    totalRemote: totalRemote || entries.length,
    truncated,
  };
}


export async function fetchBgmCalendarRaw(env) {
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(BGM_CALENDAR_RAW_CACHE_KEY, "json").catch(() => null);
    if (Array.isArray(cached) && cached.length === 7) return cached;
  }
  const res = await fetch("https://api.bgm.tv/calendar", {
    headers: { Accept: "application/json", "User-Agent": BGM_UA },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Bangumi 放送表请求失败 (${res.status})`);
  const days = await res.json();
  const labels = { 1: "周一", 2: "周二", 3: "周三", 4: "周四", 5: "周五", 6: "周六", 7: "周日" };
  const byId = new Map();
  for (const d of Array.isArray(days) ? days : []) {
    const wd = Number(d?.weekday?.id);
    if (wd < 1 || wd > 7) continue;
    const items = (Array.isArray(d.items) ? d.items : []).map((it) => {
      const rawImg = it.images?.common || it.images?.large || it.images?.medium || "";
      return {
        bgmId: Number(it.id),
        title: sanitizeText(it.name_cn || it.name || "", 120),
        originalTitle: sanitizeText(it.name || "", 150),
        cover: sanitizeCover(rawImg.replace(/^http:\/\//i, "https://")),
        score: typeof it.rating?.score === "number" && it.rating.score > 0 ? Math.round(it.rating.score * 10) / 10 : null,
        rank: typeof it.rating?.rank === "number" && it.rating.rank > 0 ? it.rating.rank : null,
        airDate: sanitizeText(it.air_date || "", 30),
        summary: sanitizeText(it.summary || "", 400),
      };
    }).filter((x) => x.bgmId && x.title);
    byId.set(wd, { weekday: wd, label: labels[wd], items });
  }
  const normalized = [];
  for (let w = 1; w <= 7; w++) {
    normalized.push(byId.get(w) || { weekday: w, label: labels[w], items: [] });
  }
  if (env.ANIME_KV) {
    await env.ANIME_KV.put(BGM_CALENDAR_RAW_CACHE_KEY, JSON.stringify(normalized), { expirationTtl: 21600 }).catch(() => {});
  }
  return normalized;
}

function weekdayFromYmd(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ""));
  if (!m) return 0;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const wd = dt.getUTCDay();
  return wd === 0 ? 7 : wd;
}

export async function fetchTmdbNextEpisode(env, rt, tmdbId) {
  if (!rt?.configured || !tmdbId) return null;
  const cacheKey = `${TMDB_NEXT_EP_CACHE_PREFIX}${tmdbId}`;
  if (env.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json").catch(() => null);
    if (cached && typeof cached === "object") return cached.empty ? null : cached;
  }
  try {
    const d = await tmdbFetch(env, `/tv/${tmdbId}`, { language: "zh-CN" });
    const next = d?.next_episode_to_air;
    const last = d?.last_episode_to_air;
    const inProduction = Boolean(
      d?.in_production ||
      d?.status === "Returning Series" ||
      d?.status === "In Production"
    );
    if ((!next || !next.air_date) && !inProduction) {
      if (env.ANIME_KV) {
        await env.ANIME_KV.put(cacheKey, JSON.stringify({ empty: true }), { expirationTtl: 21600 }).catch(() => {});
      }
      return null;
    }
    const weekday =
      weekdayFromYmd(next?.air_date) ||
      weekdayFromYmd(last?.air_date) ||
      weekdayFromYmd(d?.first_air_date);
    const val = {
      hasUpcoming: Boolean(next && next.air_date),
      inProduction,
      tmdbStatus: sanitizeText(d?.status || "", 40),
      weekday,
      nextAirDate: next?.air_date ? String(next.air_date).slice(0, 10) : "",
      nextSeason: next ? Number(next.season_number) || 1 : 0,
      nextEpisode: next ? Number(next.episode_number) || 1 : 0,
      nextName: next ? sanitizeText(next.name || "", 120) : "",
      lastAirDate: last?.air_date ? String(last.air_date).slice(0, 10) : "",
      lastSeason: last ? Number(last.season_number) || 1 : 0,
      lastEpisode: last ? Number(last.episode_number) || 1 : 0,
    };
    if (env.ANIME_KV) {
      await env.ANIME_KV.put(cacheKey, JSON.stringify(val), { expirationTtl: 21600 }).catch(() => {});
    }
    return val;
  } catch {
    return null;
  }
}

export async function buildUserBroadcastCalendar(env, user = null) {
  const rawDays = await fetchBgmCalendarRaw(env);
  const nowSh = new Date(Date.now() + 8 * 3600 * 1000);
  const todayWeekday = ((nowSh.getUTCDay() + 6) % 7) + 1;
  if (!user) {
    return { todayWeekday, weekdays: rawDays, upcomingTmdb: [], myWatchingCount: 0 };
  }
  const myItems = await readAnimeList(env, user);
  const byBgmId = new Map();
  const byTitle = new Map();
  for (const it of myItems) {
    if (it.bgmId) byBgmId.set(Number(it.bgmId), it);
    const n1 = normalizeSyncTitle(it.title);
    if (n1) byTitle.set(n1, it);
    const n2 = normalizeSyncTitle(it.originalTitle);
    if (n2) byTitle.set(n2, it);
  }
  const weekdays = rawDays.map((d) => ({
    ...d,
    items: (d.items || []).map((it) => {
      const m = byBgmId.get(it.bgmId) || byTitle.get(normalizeSyncTitle(it.title)) || (it.originalTitle ? byTitle.get(normalizeSyncTitle(it.originalTitle)) : null);
      return m
        ? { ...it, inMyList: true, myItemId: m.id, myStatus: m.status, myWatched: Number(m.watched) || 0, myTotal: Number(m.total) || 0 }
        : { ...it, inMyList: false };
    }),
  }));

  const rt = await resolveTmdbRuntime(env);
  const tmdbCandidates = myItems.filter((x) => x.status === "在追" && x.mediaType !== "movie" && x.tmdbId).slice(0, 12);
  const tmdbRes = await Promise.all(
    tmdbCandidates.map(async (x) => {
      const info = await fetchTmdbNextEpisode(env, rt, x.tmdbId);
      if (!info) return null;
      return { item: x, info };
    })
  );
  const upcomingTmdb = [];
  for (const entry of tmdbRes) {
    if (!entry) continue;
    const { item: x, info } = entry;
    if (info.hasUpcoming) {
      upcomingTmdb.push({
        itemId: x.id,
        tmdbId: x.tmdbId,
        title: x.title,
        mediaType: x.mediaType,
        cover: x.cover || "",
        watched: Number(x.watched) || 0,
        total: Number(x.total) || 0,
        nextAirDate: info.nextAirDate,
        nextSeason: info.nextSeason,
        nextEpisode: info.nextEpisode,
        nextName: info.nextName,
      });
    }
    const wd = info.weekday || weekdayFromYmd(x.airDate);
    if (wd >= 1 && wd <= 7 && weekdays[wd - 1]) {
      const dayBucket = weekdays[wd - 1];
      const normXTitle = normalizeSyncTitle(x.title);
      const alreadyInDay = dayBucket.items.some(
        (existing) => existing.myItemId === x.id || (normXTitle && normalizeSyncTitle(existing.title) === normXTitle)
      );
      if (!alreadyInDay) {
        const epTag = info.hasUpcoming
          ? `S${String(info.nextSeason || 1).padStart(2, "0")}E${String(info.nextEpisode || 1).padStart(2, "0")}`
          : "";
        const scheduleText = info.hasUpcoming
          ? `下集 ${info.nextAirDate} · ${epTag}`
          : info.lastAirDate
            ? `连载中 · 最近 ${info.lastAirDate}`
            : `连载中 · 每${dayBucket.label}更新`;
        dayBucket.items.unshift({
          source: "tmdb",
          bgmId: null,
          tmdbId: x.tmdbId,
          mediaType: x.mediaType || "anime",
          title: x.title,
          originalTitle: x.originalTitle || "",
          cover: x.cover || "",
          score: x.tmdbScore || x.bgmScore || null,
          rank: null,
          airDate: info.nextAirDate || info.lastAirDate || x.airDate || "",
          scheduleText,
          hasUpcoming: info.hasUpcoming,
          inMyList: true,
          myItemId: x.id,
          myStatus: x.status,
          myWatched: Number(x.watched) || 0,
          myTotal: Number(x.total) || 0,
        });
      }
    }
  }
  for (const day of weekdays) {
    day.items.sort((a, b) => {
      const aMine = a.inMyList ? (a.myStatus === "在追" ? 2 : 1) : 0;
      const bMine = b.inMyList ? (b.myStatus === "在追" ? 2 : 1) : 0;
      return bMine - aMine;
    });
  }
  upcomingTmdb.sort((a, b) => a.nextAirDate.localeCompare(b.nextAirDate));
  return {
    todayWeekday,
    weekdays,
    upcomingTmdb,
    myWatchingCount: myItems.filter((x) => x.status === "在追").length,
  };
}

export function escapeIcsText(str) {
  return String(str || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function buildIcsCalendar(calendarData, opts = {}) {
  const byDayCode = { 1: "MO", 2: "TU", 3: "WE", 4: "TH", 5: "FR", 6: "SA", 7: "SU" };
  const nowMs = typeof opts.nowMs === "number" ? opts.nowMs : Date.now();
  const nowSh = new Date(nowMs + 8 * 3600 * 1000);
  const todayW = ((nowSh.getUTCDay() + 6) % 7) + 1;
  const stamp = new Date(nowMs).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//anime-tracker//Broadcast Calendar//ZH",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:" + escapeIcsText(opts.calName || "云中TV 追番放送日历"),
    "X-WR-TIMEZONE:Asia/Shanghai",
  ];
  const seenUid = new Set();
  for (const day of Array.isArray(calendarData?.weekdays) ? calendarData.weekdays : []) {
    const wd = Number(day.weekday);
    const delta = (wd - todayW + 7) % 7;
    const dt = new Date(nowSh.getTime() + delta * 86400000);
    const ymd = dt.toISOString().slice(0, 10).replace(/-/g, "");
    for (const item of day.items || []) {
      if (!item.inMyList || (item.myStatus !== "在追" && item.myStatus !== "想看")) continue;
      if (item.source === "tmdb" && item.hasUpcoming) continue;
      const uid = item.source === "tmdb"
        ? `tmdb-weekly-${item.tmdbId}@anime-tracker`
        : `bgm-${item.bgmId}@anime-tracker`;
      if (seenUid.has(uid)) continue;
      seenUid.add(uid);
      const prog = item.myTotal > 0 ? `当前进度 ${item.myWatched}/${item.myTotal}` : `当前已看 ${item.myWatched} 集`;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${ymd}`,
        `RRULE:FREQ=WEEKLY;BYDAY=${byDayCode[wd] || "MO"};COUNT=12`,
        `SUMMARY:${escapeIcsText("📺 " + item.title + " 更新")}`,
        `DESCRIPTION:${escapeIcsText(`${item.myStatus} · ${prog}（${day.label}放送）`)}`,
        "END:VEVENT"
      );
    }
  }
  for (const t of Array.isArray(calendarData?.upcomingTmdb) ? calendarData.upcomingTmdb : []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(t.nextAirDate || ""))) continue;
    const ep = `S${String(t.nextSeason || 1).padStart(2, "0")}E${String(t.nextEpisode || 1).padStart(2, "0")}`;
    const uid = `tmdb-${t.tmdbId}-${ep}@anime-tracker`;
    if (seenUid.has(uid)) continue;
    seenUid.add(uid);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${t.nextAirDate.replace(/-/g, "")}`,
      `SUMMARY:${escapeIcsText("📺 " + t.title + " " + ep + " 更新")}`,
      `DESCRIPTION:${escapeIcsText(t.nextName || "TMDB 剧集新集上线")}`,
      "END:VEVENT"
    );
  }
  lines.push("END:VCALENDAR", "");
  return lines.join("\r\n");
}

export function parseMediaWebhookPayload(provider, data) {
  if (!data || typeof data !== "object") throw new Error("Webhook Payload 须为 JSON 对象");
  const p = String(provider || "generic").toLowerCase();
  if (p === "emby") {
    const ev = String(data.Event || data.NotificationType || "").toLowerCase();
    if (ev === "system.notificationtest" || ev === "test") return { isTest: true, provider: "emby" };
    const isStop = ev === "playback.stop" && Boolean(data.PlaybackInfo?.PlayedToCompletion);
    const isMarked = ev === "item.markplayed" || ev === "playback.scrobble";
    if (!isStop && !isMarked) return { ignored: true, provider: "emby", reason: `忽略事件 ${ev || "unknown"}` };
    const item = data.Item || {};
    const typeRaw = String(item.Type || "").toLowerCase();
    const pids = item.ProviderIds || {};
    return {
      provider: "emby",
      mediaType: typeRaw === "movie" ? "movie" : "tv",
      title: sanitizeText(item.Name || data.Title || "", 120),
      seriesTitle: sanitizeText(item.SeriesName || "", 120),
      episode: sanitizePositiveIntOrNull(item.IndexNumber) || 0,
      season: sanitizePositiveIntOrNull(item.ParentIndexNumber) || 0,
      tmdbId: sanitizePositiveIntOrNull(pids.Tmdb || pids.tmdb),
      imdbId: /^tt\d+$/i.test(String(pids.Imdb || pids.imdb || "")) ? String(pids.Imdb || pids.imdb) : "",
    };
  }
  if (p === "jellyfin") {
    const ev = String(data.NotificationType || data.Event || "").toLowerCase();
    if (ev === "test") return { isTest: true, provider: "jellyfin" };
    const completed = Boolean(data.PlayedToCompletion || data.Played);
    const okEv = (ev === "playbackstop" && completed) || (ev === "userdatasaved" && Boolean(data.Played)) || ev === "itemmarkedplayed";
    if (!okEv) return { ignored: true, provider: "jellyfin", reason: `忽略事件 ${ev || "unknown"}` };
    const typeRaw = String(data.ItemType || data.MediaType || "").toLowerCase();
    return {
      provider: "jellyfin",
      mediaType: typeRaw === "movie" ? "movie" : "tv",
      title: sanitizeText(data.Name || data.ItemName || "", 120),
      seriesTitle: sanitizeText(data.SeriesName || "", 120),
      episode: sanitizePositiveIntOrNull(data.EpisodeNumber || data.IndexNumber) || 0,
      season: sanitizePositiveIntOrNull(data.SeasonNumber || data.ParentIndexNumber) || 0,
      tmdbId: sanitizePositiveIntOrNull(data.SeriesProvider_tmdb || data.Provider_tmdb),
      imdbId: /^tt\d+$/i.test(String(data.Provider_imdb || "")) ? String(data.Provider_imdb) : "",
    };
  }
  if (p === "plex") {
    const ev = String(data.event || "").toLowerCase();
    if (ev === "test") return { isTest: true, provider: "plex" };
    if (ev !== "media.scrobble") return { ignored: true, provider: "plex", reason: `忽略事件 ${ev || "unknown"}` };
    const meta = data.Metadata || {};
    const typeRaw = String(meta.type || "").toLowerCase();
    let tmdbId = null;
    let imdbId = "";
    for (const g of Array.isArray(meta.Guid) ? meta.Guid : []) {
      const gid = String(g?.id || "");
      const tm = /^tmdb:\/\/(\d+)/i.exec(gid);
      if (tm && !tmdbId) tmdbId = Number(tm[1]);
      const im = /^imdb:\/\/(tt\d+)/i.exec(gid);
      if (im && !imdbId) imdbId = im[1];
    }
    return {
      provider: "plex",
      mediaType: typeRaw === "movie" ? "movie" : "tv",
      title: sanitizeText(meta.title || "", 120),
      seriesTitle: sanitizeText(meta.grandparentTitle || "", 120),
      episode: sanitizePositiveIntOrNull(meta.index) || 0,
      season: sanitizePositiveIntOrNull(meta.parentIndex) || 0,
      tmdbId,
      imdbId,
    };
  }
  const ev = String(data.event || "").toLowerCase();
  if (ev === "test") return { isTest: true, provider: "generic" };
  return {
    provider: "generic",
    mediaType: VALID_MEDIA_TYPES.includes(data.mediaType) ? data.mediaType : "tv",
    title: sanitizeText(data.title || data.name || "", 120),
    seriesTitle: sanitizeText(data.seriesTitle || "", 120),
    episode: sanitizePositiveIntOrNull(data.episode) || 0,
    season: sanitizePositiveIntOrNull(data.season) || 0,
    tmdbId: sanitizePositiveIntOrNull(data.tmdbId),
    imdbId: /^tt\d+$/i.test(String(data.imdbId || "")) ? String(data.imdbId) : "",
  };
}

export async function applyWebhookCheckin(env, user, config, parsed) {
  const searchTitle = parsed.seriesTitle || parsed.title;
  if (!searchTitle && !parsed.tmdbId && !parsed.imdbId) {
    return { ok: true, matched: false, action: "缺少可匹配的片名或 ID，已跳过" };
  }
  const items = await readAnimeList(env, user);
  const normSearch = normalizeSyncTitle(searchTitle);
  const idx = items.findIndex((x) => {
    if (parsed.tmdbId && Number(x.tmdbId) === Number(parsed.tmdbId)) return true;
    if (parsed.imdbId && x.imdbId && x.imdbId.toLowerCase() === parsed.imdbId.toLowerCase()) return true;
    if (normSearch) {
      if (normalizeSyncTitle(x.title) === normSearch) return true;
      if (x.originalTitle && normalizeSyncTitle(x.originalTitle) === normSearch) return true;
    }
    return false;
  });

  let action = "未在片单中找到";
  let matched = false;
  if (idx !== -1) {
    matched = true;
    const cur = items[idx];
    const prev = { ...cur };
    let nextWatched = Number(cur.watched) || 0;
    let nextTotal = Number(cur.total) || 0;
    let nextStatus = cur.status;
    if (cur.mediaType === "movie" || parsed.mediaType === "movie") {
      nextTotal = Math.max(1, nextTotal || 1);
      nextWatched = nextTotal;
      nextStatus = "已看完";
    } else {
      nextWatched = parsed.episode > 0 ? Math.max(nextWatched, parsed.episode) : nextWatched + 1;
      if (nextTotal > 0 && nextWatched > nextTotal) nextWatched = nextTotal;
      nextStatus = nextTotal > 0 && nextWatched >= nextTotal ? "已看完" : "在追";
    }
    const updated = sanitizeItem({ ...cur, watched: nextWatched, total: nextTotal, status: nextStatus }, cur);
    items[idx] = updated;
    await writeAnimeList(env, user, items);
    await recordTransitionEvent(env, user.uid, updated.id, updated, prev).catch(() => {});
    action = `更新进度 ${updated.watched}${updated.total ? "/" + updated.total : ""} (${updated.status})`;
  } else if (config.autoAddUnknown && items.length < getMaxUserItems(env) && searchTitle) {
    const newItem = sanitizeItem({
      title: searchTitle,
      mediaType: parsed.mediaType === "movie" ? "movie" : "tv",
      status: parsed.mediaType === "movie" ? "已看完" : "在追",
      watched: parsed.mediaType === "movie" ? 1 : (parsed.episode || 1),
      total: parsed.mediaType === "movie" ? 1 : 0,
      tmdbId: parsed.tmdbId || null,
      imdbId: parsed.imdbId || "",
    });
    items.unshift(newItem);
    await writeAnimeList(env, user, items);
    await recordTransitionEvent(env, user.uid, newItem.id, newItem, { status: "", watched: 0, total: 0 }).catch(() => {});
    matched = true;
    action = `自动新增并记录第 ${newItem.watched} 集`;
  }

  const nextLogs = [
    {
      at: new Date().toISOString(),
      provider: parsed.provider,
      title: searchTitle || ("TMDB#" + parsed.tmdbId),
      episode: parsed.episode || 0,
      matched,
      action,
    },
    ...(Array.isArray(config.webhookLogs) ? config.webhookLogs : []),
  ].slice(0, 20);
  config.webhookLogs = nextLogs;
  await saveUserIntegrations(env, user, config);
  return { ok: true, matched, action, title: searchTitle };
}

