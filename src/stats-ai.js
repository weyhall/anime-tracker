import { fnv1aHex, sanitizeText } from "./sanitize.js";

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
  let animeEps = 0;
  let tvEps = 0;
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
    const mt = it.mediaType === "movie" || it.mediaType === "tv" ? it.mediaType : "anime";
    if (mt === "movie") movieCount++;
    else if (mt === "tv") tvCount++;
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

  const estimatedHours = Math.round(((animeEps * 24 + tvEps * 45 + completedMovies * 110) / 60) * 10) / 10;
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
    byMediaType: { anime: animeCount, movie: movieCount, tv: tvCount },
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

export function buildFallbackPortrait(items, stats) {
  const ov = stats.overview;
  const tags = (stats.topTags || []).slice(0, 4).map((x) => x.tag);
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
  const recommendations = tags.slice(0, 3).map((t) => ({
    title: `${t} 精选佳作检索`,
    reason: `根据你的高频标签「${t}」匹配探索`,
    query: t,
  }));
  return {
    personaTitle: `${stats.quadrant.label} · ${dominantType}`,
    personaBadge: ov.avgRating ? `均分 ${ov.avgRating} ★` : `${ov.completed} 部已完结`,
    summary:
      `你的观影重心偏向「${stats.quadrant.label}」，在片单中以${dominantType === "动画主力派" ? "动漫番剧" : dominantType === "光影电影派" ? "电影长片" : "电视连续剧"}为主导。` +
      (tags.length ? `从 ${tags.slice(0, 3).join("、")} 等高频标签可以看出你注重作品氛围与叙事完整性。` : "") +
      (ov.avgRating ? `个人打分均值为 ${ov.avgRating} 分，属于审美标准清晰、精选细看的观众类型。` : ""),
    highlights,
    recommendations,
    quadrant: stats.quadrant,
    source: "local",
  };
}

export async function generateAiTastePortrait(env, user, items, stats, force = false) {
  const sig = fnv1aHex(
    `${user.uid}:${items.length}:${stats.overview.totalEpisodes}:${stats.overview.avgRating || 0}:${(stats.topTags || []).slice(0, 5).map((x) => x.tag).join(",")}`
  );
  const cacheKey = `cache_ai_portrait_v1:${sig}`;
  if (!force && env && env.ANIME_KV) {
    try {
      const cached = await env.ANIME_KV.get(cacheKey, "json");
      if (cached && cached.personaTitle && cached.summary) {
        return cached;
      }
    } catch {}
  }

  const fallback = buildFallbackPortrait(items, stats);
  if (!env || !env.AI || !Array.isArray(items) || items.length < 2) {
    return fallback;
  }

  const topItems = items
    .slice()
    .sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || (Number(b.watched) || 0) - (Number(a.watched) || 0))
    .slice(0, 14)
    .map((x) => `${x.title}(${x.mediaType || "anime"},${x.status}${x.rating ? ",评分" + x.rating : ""})`)
    .join("；");
  const topTagsStr = (stats.topTags || []).slice(0, 8).map((x) => `${x.tag}(${x.count})`).join("、") || "无";
  const prompt = [
    "你是一名懂动漫和影视的资深影评人。请根据以下用户片单统计数据，用简体中文输出严格合法的 JSON（不要 markdown 代码块，不要额外解释）：",
    `数据概览：总作品 ${stats.overview.totalWorks}（动漫 ${stats.byMediaType.anime} / 电影 ${stats.byMediaType.movie} / 剧集 ${stats.byMediaType.tv}），已看 ${stats.overview.totalEpisodes} 集，约 ${stats.overview.estimatedHours} 小时，评分均分 ${stats.overview.avgRating || "暂无"}，四象限定位「${stats.quadrant.label}」。`,
    `高频标签：${topTagsStr}`,
    `代表条目：${topItems}`,
    'JSON 字段要求：{"personaTitle":"4-10字趣味称号","personaBadge":"简短标签如 10字内","summary":"90-140字风格精准的口味点评","highlights":["亮点1","亮点2","亮点3"],"recommendations":[{"title":"推荐片名","reason":"一句话推荐理由(25字内)","query":"搜索关键词"}]}（recommendations 给 3 条）。',
  ].join("\n");

  try {
    const out = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
      messages: [
        { role: "system", content: "You output valid compact JSON only." },
        { role: "user", content: prompt },
      ],
      max_tokens: 550,
    });
    const rawText = String(out?.response || out?.result?.response || "").trim();
    const cleaned = rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const jsonMatch = /\{[\s\S]*\}/.exec(cleaned);
    if (!jsonMatch) return fallback;
    const parsed = JSON.parse(jsonMatch[0]);
    if (!parsed || typeof parsed.summary !== "string" || !parsed.summary.trim()) return fallback;
    const portrait = {
      personaTitle: sanitizeText(parsed.personaTitle || fallback.personaTitle, 40),
      personaBadge: sanitizeText(parsed.personaBadge || fallback.personaBadge, 30),
      summary: sanitizeText(parsed.summary, 400),
      highlights: Array.isArray(parsed.highlights) && parsed.highlights.length > 0
        ? parsed.highlights.slice(0, 4).map((x) => sanitizeText(x, 120)).filter(Boolean)
        : fallback.highlights,
      recommendations: Array.isArray(parsed.recommendations) && parsed.recommendations.length > 0
        ? parsed.recommendations.slice(0, 4).map((r) => ({
            title: sanitizeText(r?.title || "", 60),
            reason: sanitizeText(r?.reason || "", 120),
            query: sanitizeText(r?.query || r?.title || "", 60),
          })).filter((r) => r.title)
        : fallback.recommendations,
      quadrant: stats.quadrant,
      source: "workers-ai",
    };
    if (env.ANIME_KV) {
      await env.ANIME_KV.put(cacheKey, JSON.stringify(portrait), { expirationTtl: 86400 }).catch(() => {});
    }
    return portrait;
  } catch {
    return fallback;
  }
}
