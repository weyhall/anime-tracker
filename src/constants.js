export const STORAGE_KEY = "anime_list_v1";
export const SESSION_COOKIE = "anime_session";
export const SESSION_TTL_SECONDS = 2592000;
export const AUTH_CONFIG_KEY = "auth_config_v1";
export const META_CONFIG_KEY = "meta_config_v1";
export const PLAY_SOURCES_CONFIG_KEY = "play_sources_config_v1";
export const AUTH_INVITES_KEY = "auth_invites_v1";
export const AUTH_USERS_INDEX_KEY = "auth_users_index_v1";
export const AUTH_USER_PREFIX = "auth_user_v1:";
export const USER_LIST_PREFIX = "user_list_v1:";
export const PLAY_PROGRESS_PREFIX = "play_progress_v1:";
export const MAX_PLAY_PROGRESS = 300;
export const RANKING_CACHE_KEY = "cache_community_ranking_v2";
export const MAX_USER_ITEMS = 500;
export const USER_INTEGRATIONS_PREFIX = "user_integrations_v1:";
export const TOKEN_CALENDAR_PREFIX = "token_calendar_v1:";
export const TOKEN_WEBHOOK_PREFIX = "token_webhook_v1:";
export const BGM_CALENDAR_RAW_CACHE_KEY = "cache_bgm_calendar_raw_v1";
export const TMDB_NEXT_EP_CACHE_PREFIX = "cache_tmdb_next_ep_v2:";
export const VALID_REG_MODES = ["invite", "open", "closed"];
export const VALID_TMDB_MODES = ["tmdb", "hybrid", "bgm"];
export const TMDB_API_BASE = "https://api.themoviedb.org/3";
export const TMDB_IMG_BASE = "https://image.tmdb.org/t/p/w500";
export const TMDB_BACKDROP_BASE = "https://image.tmdb.org/t/p/w1280";
export const POSTER_MAX_BYTES = 5 * 1024 * 1024;
export const POSTER_CACHE_CONTROL = "public, max-age=2592000, immutable";
export const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "system",
  "guest",
  "anonymous",
  "null",
  "undefined",
  "owner",
]);
export const VALID_STATUSES = ["在追", "想看", "已看完", "搁置"];
export const VALID_MEDIA_TYPES = ["anime", "movie", "tv", "short"];
export const BGM_UA = "anime-tracker/1.0 (https://tv.1007.us.ci)";
export const DOUBAN_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

export const DISCOVER_COLLECTIONS = {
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
  short_live: { mediaType: "short", label: "真人剧" },
  short_comic: { mediaType: "short", label: "漫剧" },
  short_ai: { mediaType: "short", label: "AI剧" },
  short_all: { mediaType: "short", label: "短剧大全" },
  short_rev: { mediaType: "short", label: "反转爽文" },
  short_ancient: { mediaType: "short", label: "古装仙侠" },
  short_time: { mediaType: "short", label: "穿越年代" },
  short_urban: { mediaType: "short", label: "都市脑洞" },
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
export const PLAY_SOURCES = [
  // 海内外双通高速 CDN 优先（代理/海外环境也能稳定 200 + CORS *）
  { key: "mdzy", name: "魔都动漫", api: "https://www.mdzyapi.com/api.php/provide/vod/", enabled: true, globalCdn: true },
  { key: "hnzy", name: "红牛资源", api: "https://www.hongniuzy2.com/api.php/provide/vod/", enabled: true, globalCdn: true },
  { key: "jyzy", name: "金鹰资源", api: "https://jyzyapi.com/provide/vod/from/jinyingm3u8/at/json/", enabled: true, globalCdn: true },
  { key: "ikzy", name: "爱坤资源", api: "https://ikunzyapi.com/api.php/provide/vod/", enabled: true, globalCdn: true },
  { key: "360zy", name: "360资源", api: "https://360zy.com/api.php/provide/vod/", enabled: true, globalCdn: true },
  { key: "ryzy", name: "如意资源", api: "https://cj.rycjapi.com/api.php/provide/vod/", enabled: true, globalCdn: true },
  { key: "tpzy", name: "淘片资源", api: "https://taopianapi.com/cjapi/mc10/vod/json/m3u8.html", enabled: true, globalCdn: true },
  // 国内直连高速源
  { key: "bfzy", name: "暴风资源", api: "https://bfzyapi.com/api.php/provide/vod/", enabled: true },
  // 飞飞(api.ffzyapi.com/from/ffm3u8/at/json) / 非凡资源(cj.ffzyapi.com) / 非凡影视new(api.ffzyapi.com) 同源镜像，合并为单条直出 ffm3u8 JSON 避免重复片源
  { key: "ffzy", name: "非凡资源", api: "https://api.ffzyapi.com/api.php/provide/vod/from/ffm3u8/at/json/", enabled: true },
  { key: "dytt", name: "电影天堂", api: "https://caiji.dyttzyapi.com/api.php/provide/vod/", enabled: true },
  // 量子资源使用 lzm3u8 JSON 入口（原 XML 入口改为 /at/json/）
  { key: "lzzy", name: "量子资源", api: "https://cj.lziapi.com/api.php/provide/vod/from/lzm3u8/at/json/", enabled: true },
  { key: "jszy", name: "极速资源", api: "https://jszyapi.com/api.php/provide/vod/from/jsm3u8/at/json/", enabled: true },
  { key: "hhzy", name: "豪华资源", api: "https://hhzyapi.com/api.php/provide/vod/from/hhm3u8/at/json/", enabled: true },
  { key: "gszy", name: "光速资源", api: "https://api.guangsuapi.com/api.php/provide/vod/from/gsm3u8/", enabled: true },
  { key: "yzzy", name: "优质资源", api: "https://api.1080zyku.com/inc/apijson.php", enabled: true },
  { key: "uku", name: "U酷资源", api: "https://api.ukuapi88.com/api.php/provide/vod/", enabled: true },
  // 无尽资源 wd 搜索已失效（返回 0 命中），仅保留供短剧「漫剧」分类目录使用
  { key: "wjzy", name: "无尽资源", api: "https://api.wujinapi.net/api.php/provide/vod/", enabled: true, searchable: false },
  // 实测天涯资源接口返回「暂不支持搜索」
  { key: "tyys", name: "天涯资源", api: "https://tyyszy.com/api.php/provide/vod/", enabled: false },
  // 实测最大资源忽略 wd 搜索参数，始终返回最新 20 条无关片单
  { key: "zuid", name: "最大资源", api: "https://api.zuidapi.com/api.php/provide/vod/", enabled: false },
];
// 源开关变更时递增，作为缓存命名空间的一部分，避免旧缓存继续返回已下线源的地址
export const PLAY_SOURCES_VERSION = "v5";
export const PLAY_SEARCH_CACHE_KEY = "cache_play_search_" + PLAY_SOURCES_VERSION + "_s2:";
export const PLAY_SEARCH_TTL_SECONDS = 21600; // 6 小时


export const SEED_ITEMS = [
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

export const SEED_BGM_MAP = new Map(SEED_ITEMS.map((x) => [x.id, x.bgmId]));

export const encoder = new TextEncoder();

export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
};
export const LOGIN_RATE_WINDOW_SECONDS = 900;
export const LOGIN_RATE_MAX_USER_FAILS = 5;
export const LOGIN_RATE_MAX_IP_FAILS = 15;


export const TMDB_GENRE_ZH = {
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


export const DISCOVER_GENERIC_TAGS = new Set(["电影", "电视剧", "日本", "美国", "欧美", "中国", "华语", "韩国"]);


export const GENRE_ZH_MAP = {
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


export const WATCH_HISTORY_PREFIX = "watch_history_v1:";

export const WATCH_HISTORY_MAX_ROUNDS = 1000;

export const WATCH_HISTORY_MAX_EVENTS = 10000;

export const D1_MAX_USER_ITEMS = 5000;
