import { scoreTitleMatch } from "./core.js";
import { sanitizeText } from "./sanitize.js";

const BNS_ORIGIN = "https://bainiaoshe.com";
const BNS_USER_PREFIX = "user_bainiaoshe_v1:";
const BNS_SEARCH_CACHE_PREFIX = "cache_bns_anime_search_v1:";
const BNS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function bnsUserKey(user) {
  const id = user?.uid || user?.username || "";
  return id ? `${BNS_USER_PREFIX}${id}` : "";
}

function bnsHeaders(extra = {}) {
  return {
    "User-Agent": BNS_UA,
    Accept: "application/json, text/plain, */*",
    Origin: BNS_ORIGIN,
    Referer: `${BNS_ORIGIN}/`,
    ...extra,
  };
}

function extractCookieHeader(headers) {
  if (!headers) return "";
  let rawList = [];
  if (typeof headers.getSetCookie === "function") {
    rawList = headers.getSetCookie() || [];
  } else {
    const combined = headers.get("set-cookie");
    if (combined) rawList = combined.split(/,(?=[^;,=\s]+=)/g);
  }
  const pairs = [];
  const seen = new Set();
  for (const item of rawList) {
    const first = String(item || "").split(";")[0].trim();
    const eqIdx = first.indexOf("=");
    if (eqIdx <= 0) continue;
    const name = first.slice(0, eqIdx).trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    pairs.push(first);
  }
  return pairs.join("; ");
}

export function toPublicBnsStatus(session) {
  const connected = Boolean(session && (session.token || session.cookie));
  return {
    connected,
    nickname: connected ? sanitizeText(session.nickname || "白鸟社读者", 60) : "",
    email: connected ? sanitizeText(session.email || "", 80) : "",
    mode: connected ? String(session.mode || "password") : "",
    updatedAt: connected ? Number(session.updatedAt || 0) : 0,
  };
}

export async function readBainiaosheSession(env, user) {
  const key = bnsUserKey(user);
  if (!key || !env?.ANIME_KV) return null;
  const data = await env.ANIME_KV.get(key, "json").catch(() => null);
  if (!data || (!data.token && !data.cookie)) return null;
  return data;
}

export async function saveBainiaosheSession(env, user, session) {
  const key = bnsUserKey(user);
  if (!key || !env?.ANIME_KV) {
    throw new Error("未配置持久化存储");
  }
  const payload = {
    token: String(session?.token || "").trim(),
    cookie: String(session?.cookie || "").trim(),
    nickname: sanitizeText(session?.nickname || "白鸟社读者", 60),
    email: sanitizeText(session?.email || "", 80),
    mode: String(session?.mode || "password"),
    updatedAt: Date.now(),
  };
  await env.ANIME_KV.put(key, JSON.stringify(payload), { expirationTtl: 2592000 });
  return toPublicBnsStatus(payload);
}

export async function clearBainiaosheSession(env, user) {
  const key = bnsUserKey(user);
  if (key && env?.ANIME_KV) {
    await env.ANIME_KV.delete(key).catch(() => {});
  }
  return toPublicBnsStatus(null);
}

export async function fetchBainiaosheCaptcha() {
  const res = await fetch(`${BNS_ORIGIN}/api/auth?action=captcha`, {
    headers: bnsHeaders(),
    signal: AbortSignal.timeout(9000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) {
    throw new Error(data?.message || `获取白鸟社滑块验证码失败 (${res.status})`);
  }
  return {
    success: true,
    captchaId: String(data.captchaId || ""),
    bgImg: String(data.bgImg || ""),
    pieceImg: String(data.pieceImg || ""),
    width: Number(data.width || 280),
    height: Number(data.height || 150),
    puzzleSize: Number(data.puzzleSize || 45),
  };
}

export async function verifyBainiaosheSlider({ captchaId, slideX, trajectory }) {
  const res = await fetch(`${BNS_ORIGIN}/api/auth`, {
    method: "POST",
    headers: bnsHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      action: "verify-slider",
      captchaId: String(captchaId || ""),
      slideX: Math.round(Number(slideX) || 0),
      trajectory: Array.isArray(trajectory) ? trajectory.slice(0, 300) : [],
    }),
    signal: AbortSignal.timeout(9000),
  });
  const data = await res.json().catch(() => ({}));
  return {
    ok: Boolean(res.ok && data?.verifiedTicket),
    verifiedTicket: String(data?.verifiedTicket || ""),
    message: sanitizeText(data?.message || (res.ok ? "" : "拼图校验未通过，请重试"), 160),
  };
}

export async function loginBainiaosheWithPassword(
  env,
  user,
  { account, password, captchaTicket, emailVerifyCode = "", deviceId = "" }
) {
  const rawAcc = String(account || "").trim();
  const payload = {
    action: "login",
    password: String(password || ""),
    captchaTicket: String(captchaTicket || ""),
    deviceId: String(deviceId || "yunzhongtv-web"),
    cookieOnly: false,
  };
  if (rawAcc.includes("@")) payload.email = rawAcc;
  else payload.account = rawAcc;
  if (emailVerifyCode) payload.emailVerifyCode = String(emailVerifyCode).trim();

  const res = await fetch(`${BNS_ORIGIN}/api/auth`, {
    method: "POST",
    headers: bnsHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => ({}));
  const cookieHeader = extractCookieHeader(res.headers);
  const token = String(data?.token || "").trim();

  if (data?.requireNewIpVerification) {
    return {
      ok: false,
      requireNewIpVerification: true,
      message: sanitizeText(data?.message || "新设备首次登录需验证邮箱验证码", 200),
    };
  }
  if (!res.ok || !data?.success || (!token && !cookieHeader)) {
    return {
      ok: false,
      message: sanitizeText(data?.message || `白鸟社登录失败 (${res.status})`, 200),
    };
  }
  const status = await saveBainiaosheSession(env, user, {
    token,
    cookie: cookieHeader,
    nickname: data?.user?.nickname || rawAcc || "白鸟社读者",
    email: data?.user?.email || (rawAcc.includes("@") ? rawAcc : ""),
    mode: "password",
  });
  return { ok: true, status };
}

export async function saveManualBainiaosheSession(env, user, { token = "", cookie = "", label = "" }) {
  const cleanToken = String(token || "").replace(/^Bearer\s+/i, "").trim();
  const cleanCookie = String(cookie || "").trim();
  if (!cleanToken && !cleanCookie) {
    throw new Error("请至少填写 Bearer Token 或 Cookie");
  }
  if (cleanToken.length > 4096 || cleanCookie.length > 4096) {
    throw new Error("凭据长度超出限制");
  }
  return saveBainiaosheSession(env, user, {
    token: cleanToken,
    cookie: cleanCookie,
    nickname: sanitizeText(label || "白鸟社账号(已绑定)", 60),
    email: "",
    mode: "manual",
  });
}

export async function searchBainiaosheAnime(env, keyword, refresh = false) {
  const kw = String(keyword || "").trim();
  if (!kw) return [];
  const cacheKey = BNS_SEARCH_CACHE_PREFIX + kw.toLowerCase();
  if (!refresh && env?.ANIME_KV) {
    const cached = await env.ANIME_KV.get(cacheKey, "json").catch(() => null);
    if (cached && Array.isArray(cached.results)) {
      return cached.results;
    }
  }

  let searchData;
  try {
    const res = await fetch(
      `${BNS_ORIGIN}/api/media-catalog?action=search&channel=anime&q=${encodeURIComponent(kw)}`,
      {
        headers: bnsHeaders(),
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!res.ok) return [];
    searchData = await res.json();
  } catch {
    return [];
  }

  const list = Array.isArray(searchData?.list) ? searchData.list : [];
  const scored = list
    .filter((x) => x && x.id && x.title && (x.mediaType === "anime" || String(x.id).startsWith("JMS_ANM_")))
    .map((x) => ({
      raw: x,
      score: scoreTitleMatch(kw, x.title),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (Number(b.raw.popular) || 0) - (Number(a.raw.popular) || 0))
    .slice(0, 2);

  if (scored.length === 0) return [];

  const detailed = await Promise.all(
    scored.map(async ({ raw, score }) => {
      const workId = String(raw.id);
      let eps = [];
      let detailItem = raw;
      try {
        const dRes = await fetch(
          `${BNS_ORIGIN}/api/media-catalog?action=detail&id=${encodeURIComponent(workId)}&channel=anime`,
          {
            headers: bnsHeaders(),
            signal: AbortSignal.timeout(6500),
          }
        );
        if (dRes.ok) {
          const dJson = await dRes.json();
          if (dJson?.data) {
            detailItem = dJson.data;
            eps = Array.isArray(dJson.data.episodes) ? dJson.data.episodes : [];
          }
        }
      } catch {
      }
      if (eps.length === 0) {
        const count = Math.max(1, Math.min(200, Number(detailItem.totalEpisodes || 0)));
        if (detailItem.totalEpisodes > 0) {
          eps = Array.from({ length: count }, (_, idx) => ({ name: `第${String(idx + 1).padStart(2, "0")}集` }));
        }
      }
      if (eps.length === 0) return null;

      const group = eps.map((ep, idx) => {
        const epName = sanitizeText(ep?.name || `第${idx + 1}集`, 60);
        return {
          label: epName,
          epName,
          url: `bns://${workId}/${idx}`,
        };
      });

      return {
        source: "bainiaoshe",
        sourceName: "白鸟社",
        globalCdn: true,
        requiresBnsLogin: true,
        bainiaosheWorkId: workId,
        bainiaosheUrl: `${BNS_ORIGIN}/#/anime`,
        title: sanitizeText(detailItem.title || raw.title || kw, 120),
        year: detailItem.year ? String(detailItem.year) : "",
        area: "",
        score,
        epCount: group.length,
        remarks: sanitizeText(detailItem.status || "", 40),
        typeName: "白鸟社动漫",
        updatedAt: sanitizeText(detailItem.dateUpdated || "", 40),
        groups: [group],
      };
    })
  );

  const results = detailed.filter(Boolean);
  if (env?.ANIME_KV && results.length > 0) {
    await env.ANIME_KV.put(cacheKey, JSON.stringify({ fetchedAt: Date.now(), results }), {
      expirationTtl: 7200,
    }).catch(() => {});
  }
  return results;
}

export async function resolveBainiaosheEpisode(env, user, { workId, workTitle = "", epName = "", epIndex = 0 }) {
  const session = await readBainiaosheSession(env, user);
  if (!session) {
    return {
      ok: false,
      loginRequired: true,
      message: "播放白鸟社源需先登录白鸟社账号",
    };
  }
  const extraHeaders = { "Content-Type": "application/json" };
  if (session.token) extraHeaders.Authorization = `Bearer ${session.token}`;
  if (session.cookie) extraHeaders.Cookie = session.cookie;

  let res;
  try {
    res = await fetch(`${BNS_ORIGIN}/api/media-source`, {
      method: "POST",
      headers: bnsHeaders(extraHeaders),
      body: JSON.stringify({
        action: "online",
        kind: "anime",
        count: 1,
        workId: String(workId || ""),
        workTitle: String(workTitle || ""),
        epName: String(epName || ""),
        epIndex: Math.max(0, Number(epIndex) || 0),
      }),
      signal: AbortSignal.timeout(9000),
    });
  } catch {
    return {
      ok: false,
      message: "连接白鸟社视频接口超时，请稍后再试",
    };
  }

  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || data?.code === "LOGIN_REQUIRED") {
    return {
      ok: false,
      loginRequired: true,
      message: "白鸟社登录已过期，请重新登录白鸟社账号",
    };
  }
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      message: sanitizeText(data?.message || `白鸟社解析失败 (${res.status})`, 200),
    };
  }
  const episode = data?.episode || {};
  const video = String(episode.video || "").trim();
  const backups = Array.isArray(episode.backups)
    ? episode.backups.map((x) => String(x || "").trim()).filter(Boolean)
    : [];
  if (!video && backups.length === 0) {
    return {
      ok: false,
      message: "白鸟社暂未返回该集可用播放地址",
    };
  }
  return {
    ok: true,
    video: video || backups[0],
    backups: video ? backups : backups.slice(1),
  };
}
