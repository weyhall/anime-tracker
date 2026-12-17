import { fnv1aHex, normalizeSyncTitle, sanitizeCover, sanitizeText } from "./sanitize.js";
import { TMDB_IMG_BASE } from "./constants.js";
import { normalizeTmdbListItem, resolveTmdbRuntime, searchBgm, searchTmdb, tmdbFetch } from "./core.js";

export function computeDetailedStats(items, histMap = null, year = null) {
  const list = Array.isArray(items) ? items : [];
  const targetYear = year ? Number(year) : null;
  let watching = 0;
  let completed = 0;
  let planned = 0;
  let onHold = 0;
  let animeCount = 0;
  let movieCount = 0;
  let tvCount = 0;
  let shortCount = 0;
  let animeEps = 0;
  let tvEps = 0;
  let shortEps = 0;
  let completedMovies = 0;
  let totalEpisodes = 0;
  let ratingSum = 0;
  let ratedCount = 0;
  const ratingBuckets = Array.from({ length: 10 }, (_, i) => ({ score: i + 1, count: 0 }));
  const tagCounts = new Map();
  let mainstreamKnown = 0;
  let mainstreamHigh = 0;
  let recentKnown = 0;
  let recentCount = 0;
  const curYear = new Date().getFullYear();

  for (const it of list) {
    if (!it) continue;
    const mt = it.mediaType === "movie" || it.mediaType === "tv" || it.mediaType === "short" ? it.mediaType : "anime";
    if (mt === "movie") movieCount++;
    else if (mt === "tv") tvCount++;
    else if (mt === "short") shortCount++;
    else animeCount++;

    if (it.status === "在追") watching++;
    else if (it.status === "已看完") completed++;
    else if (it.status === "搁置") onHold++;
    else planned++;

    const ep = Number(it.watched) || 0;
    totalEpisodes += ep;
    if (mt === "movie") {
      if (it.status === "已看完" || ep > 0) completedMovies++;
    } else if (mt === "tv") {
      tvEps += ep;
    } else if (mt === "short") {
      shortEps += ep;
    } else {
      animeEps += ep;
    }

    const r = Number(it.rating);
    if (Number.isFinite(r) && r > 0) {
      ratingSum += r;
      ratedCount++;
      const bucketIdx = Math.min(9, Math.max(0, Math.round(r) - 1));
      ratingBuckets[bucketIdx].count++;
    }

    for (const t of Array.isArray(it.tags) ? it.tags : []) {
      const clean = String(t || "").trim();
      if (!clean) continue;
      tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
    }

    const rank = Number(it.bgmRank);
    const pubScore = Number(it.tmdbScore || it.bgmScore);
    if ((Number.isFinite(rank) && rank > 0) || (Number.isFinite(pubScore) && pubScore > 0)) {
      mainstreamKnown++;
      if ((rank > 0 && rank <= 1200) || pubScore >= 7.5) mainstreamHigh++;
    }

    const ym = /^(\d{4})/.exec(String(it.airDate || ""));
    if (ym) {
      recentKnown++;
      if (Number(ym[1]) >= curYear - 3) recentCount++;
    }
  }

  const estimatedHours = Math.round(((animeEps * 24 + tvEps * 45 + shortEps * 2 + completedMovies * 110) / 60) * 10) / 10;
  const avgRating = ratedCount > 0 ? Math.round((ratingSum / ratedCount) * 10) / 10 : null;
  const topTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
    .slice(0, 12)
    .map(([tag, count]) => ({ tag, count }));

  const rewatched = [];
  if (histMap && typeof histMap.get === "function") {
    for (const it of list) {
      const h = histMap.get(it.id);
      if (!h || !Array.isArray(h.rounds)) continue;
      const validRounds = h.rounds.filter((r) => !r.voided).length;
      if (validRounds > 1) {
        rewatched.push({ id: it.id, title: it.title, cover: it.cover || "", rounds: validRounds });
      }
    }
    rewatched.sort((a, b) => b.rounds - a.rounds);
  }

  const mainstreamScore = mainstreamKnown > 0 ? Math.round((mainstreamHigh / mainstreamKnown) * 100) : 50;
  const recencyScore = recentKnown > 0 ? Math.round((recentCount / recentKnown) * 100) : 50;
  let quadrantLabel = "多元杂食派";
  if (mainstreamScore >= 60 && recencyScore >= 55) quadrantLabel = "热播新番追逐者";
  else if (mainstreamScore >= 60 && recencyScore < 45) quadrantLabel = "殿堂经典收藏家";
  else if (mainstreamScore < 45 && recencyScore < 45) quadrantLabel = "冷门老番考古党";
  else if (mainstreamScore < 45 && recencyScore >= 55) quadrantLabel = "新锐小众探索者";

  // Build 4x3 (up to 12) poster grid, favoring items updated/completed in targetYear + high ratings
  const yearPrefix = targetYear ? String(targetYear) : "";
  const posterGrid12 = list
    .filter((it) => it && it.cover)
    .map((it) => {
      const inYear = yearPrefix
        ? String(it.updatedAt || "").startsWith(yearPrefix) || String(it.airDate || "").startsWith(yearPrefix)
        : false;
      const doneBoost = it.status === "已看完" ? 20 : it.status === "在追" ? 10 : 0;
      const score = (inYear ? 100 : 0) + doneBoost + (Number(it.rating) || 0) * 3 + Math.min(10, (Number(it.watched) || 0) * 0.2);
      return { it, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map(({ it }) => ({
      id: it.id,
      title: it.title,
      mediaType: it.mediaType || "anime",
      rating: it.rating ?? null,
      status: it.status,
      cover: it.cover,
      airDate: it.airDate || "",
    }));

  return {
    overview: {
      totalWorks: list.length,
      watching,
      completed,
      planned,
      onHold,
      totalEpisodes,
      estimatedHours,
      avgRating,
      ratedCount,
    },
    byMediaType: { anime: animeCount, movie: movieCount, tv: tvCount, short: shortCount },
    ratingHistogram: ratingBuckets,
    topTags,
    rewatched: rewatched.slice(0, 6),
    quadrant: {
      mainstreamScore,
      recencyScore,
      label: quadrantLabel,
    },
    posterGrid12,
  };
}

const PORTRAIT_NOISE_TAGS = new Set([
  "TV", "WEB", "OVA", "OAD", "剧场版", "日本", "中国", "美国", "国产",
  "原创", "漫画改", "轻小说改", "小说改", "游戏改", "动画", "电影", "电视剧",
  "系列", "完结", "连载",
]);

const TMDB_GENRE_MAP = {
  "科幻": { tv: 10765, movie: 878 },
  "奇幻": { tv: 10765, movie: 14 },
  "玄幻": { tv: 10765, movie: 14 },
  "悬疑": { tv: 9648, movie: 9648 },
  "推理": { tv: 9648, movie: 9648 },
  "喜剧": { tv: 35, movie: 35 },
  "搞笑": { tv: 35, movie: 35 },
  "日常": { tv: 35, movie: 35 },
  "恋爱": { tv: 10749, movie: 10749 },
  "爱情": { tv: 10749, movie: 10749 },
  "动作": { tv: 10759, movie: 28 },
  "战斗": { tv: 10759, movie: 28 },
  "冒险": { tv: 10759, movie: 12 },
  "剧情": { tv: 18, movie: 18 },
  "治愈": { tv: 18, movie: 18 },
  "犯罪": { tv: 80, movie: 80 },
  "惊悚": { tv: 53, movie: 53 },
  "历史": { tv: 36, movie: 36 },
  "校园": { tv: 18, movie: 18 },
  "后宫": { tv: 35, movie: 35 },
};

function getMeaningfulPortraitTags(stats) {
  const raw = (stats?.topTags || []).map((x) => String(x?.tag || "").trim()).filter(Boolean);
  const clean = raw.filter((t) => !PORTRAIT_NOISE_TAGS.has(t.toUpperCase()) && !PORTRAIT_NOISE_TAGS.has(t));
  return clean.length > 0 ? clean : raw;
}

export function buildFallbackPortrait(items, stats) {
  const ov = stats.overview;
  const tags = getMeaningfulPortraitTags(stats).slice(0, 4);
  const topRated = (items || [])
    .filter((x) => Number(x.rating) > 0)
    .sort((a, b) => Number(b.rating) - Number(a.rating))
    .slice(0, 3)
    .map((x) => `《${x.title}》`);
  const dominantType =
    stats.byMediaType.anime >= stats.byMediaType.movie && stats.byMediaType.anime >= stats.byMediaType.tv
      ? "动画主力派"
      : stats.byMediaType.movie >= stats.byMediaType.tv
        ? "光影电影派"
        : "连续剧长线党";
  const highlights = [
    `累计片单 ${ov.totalWorks} 部、已看 ${ov.totalEpisodes} 集（估算投入 ${ov.estimatedHours} 小时）`,
    tags.length ? `高频核心标签：${tags.join(" / ")}` : "标签偏好均衡，涉猎题材多元",
    topRated.length ? `最受偏爱的高分代表作：${topRated.join("、")}` : `已看完 ${ov.completed} 部作品，完成度稳步提升`,
  ];
  return {
    personaTitle: `${stats.quadrant.label} · ${dominantType}`,
    personaBadge: ov.avgRating ? `均分 ${ov.avgRating} ★` : `${ov.completed} 部已完结`,
    summary:
      `你的观影重心偏向「${stats.quadrant.label}」，在片单中以${dominantType === "动画主力派" ? "动漫番剧" : dominantType === "光影电影派" ? "电影长片" : "电视连续剧"}为主导。` +
      (tags.length ? `从 ${tags.slice(0, 3).join("、")} 等高频标签可以看出你注重作品氛围与叙事完整性。` : "") +
      (ov.avgRating ? `个人打分均值为 ${ov.avgRating} 分，属于审美标准清晰、精选细看的观众类型。` : ""),
    highlights,
    recommendations: [],
    quadrant: stats.quadrant,
    source: "local",
  };
}

function toRecommendationEntry(base, reason, fallbackMediaType = "anime") {
  if (!base || !base.title) return null;
  const tmdbId = Number(base.tmdbId) || 0;
  const bgmId = Number(base.bgmId) || 0;
  if (!tmdbId && !bgmId) return null;
  const mt = base.mediaType === "movie" || base.mediaType === "tv" || base.mediaType === "short" || base.mediaType === "anime"
    ? base.mediaType
    : fallbackMediaType;
  const tmdbType = tmdbId ? (base.tmdbType === "movie" ? "movie" : "tv") : "";
  const source = tmdbId ? "tmdb" : "bgm";
  const sourceId = tmdbId ? `tmdb:${tmdbType}:${tmdbId}` : String(bgmId);
  const rawScore = Number(base.score ?? base.tmdbScore ?? base.bgmScore);
  const score = Number.isFinite(rawScore) && rawScore > 0 ? Math.round(rawScore * 10) / 10 : null;
  return {
    source,
    sourceId,
    tmdbId: tmdbId || null,
    tmdbType,
    bgmId: bgmId || null,
    mediaType: mt,
    title: sanitizeText(base.title, 80),
    originalTitle: sanitizeText(base.originalTitle || "", 120),
    cover: sanitizeCover(base.cover || ""),
    score,
    airDate: sanitizeText(base.airDate || "", 30),
    reason: sanitizeText(reason || "", 120),
    query: sanitizeText(base.title, 80),
  };
}

async function buildRealMediaRecommendations(env, items, stats, aiPicks = []) {
  const list = Array.isArray(items) ? items : [];
  const ownedTmdbIds = new Set();
  const ownedBgmIds = new Set();
  const ownedTitles = new Set();
  for (const it of list) {
    if (!it) continue;
    if (it.tmdbId) ownedTmdbIds.add(Number(it.tmdbId));
    if (it.bgmId) ownedBgmIds.add(Number(it.bgmId));
    const n1 = normalizeSyncTitle(it.title);
    if (n1) ownedTitles.add(n1);
    const n2 = normalizeSyncTitle(it.originalTitle);
    if (n2) ownedTitles.add(n2);
  }

  const isOwnedOrPlaceholder = (cand) => {
    const title = String(cand?.title || "").trim();
    if (!title || /检索|精选佳作/.test(title)) return true;
    if (cand.tmdbId && ownedTmdbIds.has(Number(cand.tmdbId))) return true;
    if (cand.bgmId && ownedBgmIds.has(Number(cand.bgmId))) return true;
    const nt = normalizeSyncTitle(title);
    if (nt && ownedTitles.has(nt)) return true;
    const no = normalizeSyncTitle(cand.originalTitle);
    if (no && ownedTitles.has(no)) return true;
    return false;
  };

  const picked = [];
  const seenKeys = new Set();
  const pushRec = (rec) => {
    if (!rec || picked.length >= 6) return false;
    if (isOwnedOrPlaceholder(rec)) return false;
    const normTitle = normalizeSyncTitle(rec.title);
    const key = rec.sourceId || normTitle;
    if (!key || seenKeys.has(key) || (normTitle && seenKeys.has(`t:${normTitle}`))) return false;
    seenKeys.add(key);
    if (normTitle) seenKeys.add(`t:${normTitle}`);
    picked.push(rec);
    return true;
  };

  const rt = await resolveTmdbRuntime(env);

  // Stage A: Resolve real IDs & covers for any Workers AI named picks
  const cleanAiPicks = (Array.isArray(aiPicks) ? aiPicks : [])
    .filter((r) => r && r.title && !/检索|精选佳作/.test(String(r.title)))
    .slice(0, 6);
  if (cleanAiPicks.length > 0) {
    const resolvedAi = await Promise.all(
      cleanAiPicks.map(async (r) => {
        const mt = r.mediaType === "movie" || r.mediaType === "tv" || r.mediaType === "short" ? r.mediaType : "anime";
        const q = String(r.title || r.query || "").trim();
        if (!q) return null;
        try {
          if (rt.configured) {
            const tRes = await searchTmdb(env, q, 3, mt).catch(() => []);
            const hit = (Array.isArray(tRes) ? tRes : []).find((x) => !isOwnedOrPlaceholder(x));
            if (hit) return toRecommendationEntry(hit, r.reason || `AI 根据你的观影偏好推荐`, mt);
          }
          const bRes = await searchBgm(q, 3, mt).catch(() => []);
          const bHit = (Array.isArray(bRes) ? bRes : []).find((x) => !isOwnedOrPlaceholder(x));
          if (bHit) return toRecommendationEntry(bHit, r.reason || `AI 根据你的观影偏好推荐`, mt);
        } catch {}
        return null;
      })
    );
    for (const rec of resolvedAi) {
      pushRec(rec);
    }
  }

  // Stage B: TMDB Seed /recommendations (precise anime + movie/tv mix)
  if (picked.length < 6 && rt.configured && list.length > 0) {
    const scored = list
      .filter((x) => x && x.title)
      .map((x) => ({
        item: x,
        score:
          (Number(x.rating) || 0) * 10 +
          (x.status === "已看完" ? 5 : x.status === "在追" ? 4 : 0) +
          Math.min(5, (Number(x.watched) || 0) * 0.05),
      }))
      .sort((a, b) => b.score - a.score)
      .map((x) => x.item);

    const animeSeed = scored.find((x) => (x.mediaType || "anime") === "anime");
    const screenSeed = scored.find((x) => x.mediaType === "movie" || x.mediaType === "tv");
    const seeds = [];
    if (animeSeed) seeds.push(animeSeed);
    if (screenSeed && screenSeed.id !== animeSeed?.id) seeds.push(screenSeed);
    for (const cand of scored) {
      if (seeds.length >= 3) break;
      if (!seeds.some((s) => s.id === cand.id)) seeds.push(cand);
    }

    const seedLists = await Promise.all(
      seeds.map(async (seed) => {
        try {
          let tid = Number(seed.tmdbId) || 0;
          let tkind = seed.tmdbType === "movie" ? "movie" : seed.mediaType === "movie" ? "movie" : "tv";
          if (!tid) {
            const hits = await searchTmdb(env, seed.title, 2, seed.mediaType || "anime").catch(() => []);
            const m = hits && hits[0];
            if (m && m.tmdbId) {
              tid = Number(m.tmdbId);
              tkind = m.tmdbType === "movie" ? "movie" : "tv";
            }
          }
          if (!tid) return [];
          const json = await tmdbFetch(env, `/${tkind}/${tid}/recommendations`, { language: "zh-CN", page: 1 }).catch(() => null);
          const rawList = Array.isArray(json?.results) ? json.results : [];
          const filtered = rawList.filter((r) => r && r.poster_path && Number(r.vote_average || 0) >= 6.5);
          const pool = filtered.length >= 2 ? filtered : rawList.filter((r) => r && r.poster_path);
          return pool.slice(0, 6).map((raw) => {
            const gids = Array.isArray(raw.genre_ids) ? raw.genre_ids : [];
            const rowKind = raw.media_type === "movie" ? "movie" : raw.media_type === "tv" ? "tv" : tkind;
            const inferredMt = gids.includes(16) && (rowKind === "tv" || seed.mediaType === "anime")
              ? "anime"
              : rowKind === "movie"
                ? "movie"
                : "tv";
            const norm = normalizeTmdbListItem(raw, inferredMt, rowKind);
            const mtLabel = inferredMt === "movie" ? "高分电影" : inferredMt === "tv" ? "热门剧集" : "口碑番剧";
            return toRecommendationEntry(norm, `喜欢《${seed.title}》的你会喜欢这部${mtLabel}`, inferredMt);
          }).filter(Boolean);
        } catch {
          return [];
        }
      })
    );

    const maxLen = Math.max(0, ...seedLists.map((l) => l.length));
    for (let i = 0; i < maxLen && picked.length < 6; i++) {
      for (const bucket of seedLists) {
        if (bucket[i]) pushRec(bucket[i]);
        if (picked.length >= 6) break;
      }
    }
  }

  // Stage C: Genre / Tag Discover backfill (ensures rich anime + movie mix)
  if (picked.length < 6) {
    const cleanTags = getMeaningfulPortraitTags(stats).slice(0, 2);
    const primaryTag = cleanTags[0] || "";
    const mappedGenre = TMDB_GENRE_MAP[primaryTag] || null;
    if (rt.configured) {
      const tvGenreParam = mappedGenre && mappedGenre.tv !== 16 ? `16,${mappedGenre.tv}` : "16";
      const mvParams = {
        language: "zh-CN",
        sort_by: "popularity.desc",
        "vote_average.gte": "7.4",
        "vote_count.gte": "300",
        include_adult: "false",
        page: "1",
      };
      if (mappedGenre?.movie) mvParams.with_genres = String(mappedGenre.movie);

      const [animeDisc, movieDisc] = await Promise.all([
        tmdbFetch(env, "/discover/tv", {
          language: "zh-CN",
          with_genres: tvGenreParam,
          sort_by: "popularity.desc",
          "vote_average.gte": "7.5",
          "vote_count.gte": "100",
          page: "1",
        }).catch(() => ({ results: [] })),
        tmdbFetch(env, "/discover/movie", mvParams).catch(() => ({ results: [] })),
      ]);

      const aList = (Array.isArray(animeDisc?.results) ? animeDisc.results : [])
        .slice(0, 8)
        .map((r) => {
          const norm = normalizeTmdbListItem(r, "anime", "tv");
          if (!norm) return null;
          const reason = primaryTag
            ? `契合你的「${primaryTag}」偏好${norm.score ? ` · TMDB ★ ${norm.score}` : ""}`
            : `结合你的品味精选高分番剧${norm.score ? ` · TMDB ★ ${norm.score}` : ""}`;
          return toRecommendationEntry(norm, reason, "anime");
        })
        .filter(Boolean);

      const mList = (Array.isArray(movieDisc?.results) ? movieDisc.results : [])
        .slice(0, 8)
        .map((r) => {
          const norm = normalizeTmdbListItem(r, "movie", "movie");
          if (!norm) return null;
          const reason = primaryTag
            ? `契合你的「${primaryTag}」偏好${norm.score ? ` · TMDB ★ ${norm.score}` : ""}`
            : `结合你的品味精选高分电影${norm.score ? ` · TMDB ★ ${norm.score}` : ""}`;
          return toRecommendationEntry(norm, reason, "movie");
        })
        .filter(Boolean);

      const maxLen = Math.max(aList.length, mList.length);
      for (let i = 0; i < maxLen && picked.length < 6; i++) {
        if (aList[i]) pushRec(aList[i]);
        if (mList[i]) pushRec(mList[i]);
      }
    } else {
      const kw = primaryTag || "高分";
      const [bgmAnime, bgmMovie] = await Promise.all([
        searchBgm(kw, 6, "anime").catch(() => []),
        searchBgm(kw, 6, "movie").catch(() => []),
      ]);
      const maxLen = Math.max(bgmAnime.length, bgmMovie.length);
      for (let i = 0; i < maxLen && picked.length < 6; i++) {
        if (bgmAnime[i]) {
          pushRec(toRecommendationEntry(bgmAnime[i], primaryTag ? `契合你的「${primaryTag}」偏好` : "口碑番剧推荐", "anime"));
        }
        if (bgmMovie[i]) {
          pushRec(toRecommendationEntry(bgmMovie[i], primaryTag ? `契合你的「${primaryTag}」偏好` : "口碑影视推荐", "movie"));
        }
      }
    }
  }

  return picked.slice(0, 6);
}

export async function generateAiTastePortrait(env, user, items, stats, force = false, ctx = null) {
  const sig = fnv1aHex(
    `${user.uid}:${items.length}:${stats.overview.totalEpisodes}:${stats.overview.avgRating || 0}:${(stats.topTags || []).slice(0, 5).map((x) => x.tag).join(",")}`
  );
  const cacheKey = `cache_ai_portrait_v2:${sig}`;
  if (!force && env && env.ANIME_KV) {
    try {
      const cached = await env.ANIME_KV.get(cacheKey, "json");
      if (
        cached &&
        cached.personaTitle &&
        cached.summary &&
        Array.isArray(cached.recommendations) &&
        cached.recommendations.some((r) => r && (r.tmdbId || r.bgmId))
      ) {
        return cached;
      }
    } catch {}
  }

  const fallback = buildFallbackPortrait(items, stats);
  let portrait = fallback;
  let aiRawRecs = [];

  if (env && env.AI && Array.isArray(items) && items.length >= 2) {
    const topItems = items
      .slice()
      .sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || (Number(b.watched) || 0) - (Number(a.watched) || 0))
      .slice(0, 14)
      .map((x) => `${x.title}(${x.mediaType || "anime"},${x.status}${x.rating ? ",评分" + x.rating : ""})`)
      .join("；");
    const meaningfulTags = getMeaningfulPortraitTags(stats).slice(0, 8);
    const topTagsStr = meaningfulTags.join("、") || (stats.topTags || []).slice(0, 6).map((x) => x.tag).join("、") || "无";
    const prompt = [
      "你是一名懂动漫和影视的资深影评人。请根据以下用户片单统计数据，用简体中文输出严格合法的 JSON（不要 markdown 代码块，不要额外解释）：",
      `数据概览：总作品 ${stats.overview.totalWorks}（动漫 ${stats.byMediaType.anime} / 电影 ${stats.byMediaType.movie} / 剧集 ${stats.byMediaType.tv}），已看 ${stats.overview.totalEpisodes} 集，约 ${stats.overview.estimatedHours} 小时，评分均分 ${stats.overview.avgRating || "暂无"}，四象限定位「${stats.quadrant.label}」。`,
      `高频标签：${topTagsStr}`,
      `已看代表条目（推荐时请避开这些已有片名）：${topItems}`,
      'JSON 字段要求：{"personaTitle":"4-10字趣味称号","personaBadge":"简短标签如 10字内","summary":"90-140字风格精准的口味点评","highlights":["亮点1","亮点2","亮点3"],"recommendations":[{"title":"真实存在的动漫番剧/电影/电视剧中文片名(不要写检索/推荐语)","mediaType":"anime|movie|tv","reason":"一句话推荐理由(22字内)"}]}（recommendations 请给 5-6 部既有动漫又有影视的真实具体片名）。',
    ].join("\n");

    try {
      const out = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
        messages: [
          { role: "system", content: "You output valid compact JSON only." },
          { role: "user", content: prompt },
        ],
        max_tokens: 750,
      });
      const rawText = String(out?.response || out?.result?.response || "").trim();
      const cleaned = rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
      const jsonMatch = /\{[\s\S]*\}/.exec(cleaned);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed && typeof parsed.summary === "string" && parsed.summary.trim()) {
          aiRawRecs = Array.isArray(parsed.recommendations) ? parsed.recommendations : [];
          portrait = {
            personaTitle: sanitizeText(parsed.personaTitle || fallback.personaTitle, 40),
            personaBadge: sanitizeText(parsed.personaBadge || fallback.personaBadge, 30),
            summary: sanitizeText(parsed.summary, 400),
            highlights: Array.isArray(parsed.highlights) && parsed.highlights.length > 0
              ? parsed.highlights.slice(0, 4).map((x) => sanitizeText(x, 120)).filter(Boolean)
              : fallback.highlights,
            recommendations: [],
            quadrant: stats.quadrant,
            source: "workers-ai",
          };
        }
      }
    } catch {}
  }

  portrait.recommendations = await buildRealMediaRecommendations(env, items, stats, aiRawRecs);
  if (env && env.ANIME_KV && portrait.recommendations.length > 0) {
    const putOp = env.ANIME_KV.put(cacheKey, JSON.stringify(portrait), { expirationTtl: 86400 }).catch(() => {});
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(putOp);
    else await putOp;
  }
  return portrait;
}
