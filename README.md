# 影视追番看板 (anime-tracker)

基于 **Cloudflare Workers + Cloudflare KV + Workers AI** 构建的单文件、零构建、零外部 npm 依赖的多用户**动漫 / 电影 / 剧集**追番与站内排行看板。

> 在线演示：[https://tv.1007.us.ci](https://tv.1007.us.ci)（访客可直接浏览三频道发现榜单；**在线播放、站内排行与个人片单仅限登录 / 注册用户**使用）

---

## 核心功能

### 1. 三频道 · 15 个发现榜单
- **动漫追番**：当季新番、年度热门、高分口碑、喜剧推荐、剧场版
- **最新电影**：最新热映、近期热门、高分佳作、欧美大片、日本电影
- **最新电视剧**：综合热播、欧美剧、国产剧、日剧、韩剧
- 点击海报卡片即可展开详情弹窗，查看评分、制作/演职信息、中文简介并一键加入个人片单。

### 2. 多级容错数据源与自动中文翻译
- **TMDB + Bangumi + Cinemeta 多源协同与容错**：支持接入 TMDB v3 接口（自动识别 v3 API Key 与 v4 Read Access Token），可在管理后台切换 **TMDB 优先 / 混合模式（影视用 TMDB，动漫用 Bangumi）/ 仅 Bangumi**；未配置密钥或上游异常时无缝回退到 Bangumi 与 Cinemeta。
- **Workers AI 自动翻译**：绑定 `AI`（`@cf/meta/m2m100-1.2b`）将英文/日文外语简介自动译为中文（支持 MyMemory 回退与 KV 30 天缓存）。
- **R2 三级海报缓存**：`/api/img` 统一代理并缓存 **TMDB + Bangumi + 豆瓣** 海报（仅放行 `lain.bgm.tv`、`img*.doubanio.com` 与 `image.tmdb.org`），构成 `浏览器 immutable 30 天 -> Cloudflare Edge Cache -> R2 对象存储 (POSTER_R2) -> 上游回源` 三级缓存链路；未绑定 `POSTER_R2` 时自动降级为 Edge Cache。

### 3. 个人追番片单管理
- 支持 **在追 / 想看 / 已看完 / 搁置** 四种状态筛选与一键切换。
- 支持集数进度追踪（`已看集数 / 总集数`）、1-10 分个人评分、自定义标签与个人短评。
- 支持 Bangumi 关键词搜索新增、单条/批量一键元数据补全，以及 **Bangumi 用户名一键同步收藏**（智能合并或覆盖进度，可选 Token 读取私密收藏，不保存凭证）。
- 支持 **Markdown / CSV / JSON** 导出，以及 **CSV（兼容本看板导出、Yamtrack 与豆瓣字段）合并导入** 与 JSON 备份恢复（单账号最多保存 500 条记录）。
- **追番放送日历与 `.ics` 订阅**：结合 Bangumi 周放送表与 TMDB `next_episode_to_air` 展示每日新番与剧集更新时间表，登录用户可生成个人专属 iCalendar（`.ics`）订阅链接。
- **媒体服 Webhook 自动打卡**：内置 Emby / Jellyfin / Plex Webhook 接收端点，播放完成自动按 TMDB ID / IMDb ID / 剧名匹配并推进集数与观看历程（可选自动新增入库）。
- **深度统计、AI 口味画像与 4×3 年度海报**：整合评分直方图、高频标签、估算观影时长、四象限口味定位与 Workers AI（Llama 3.1）品味分析，支持前端 Canvas 直接生成并下载 4×3 高清年度海报图鉴。
- **REST API v1 & MCP Server 开放接口**：提供个人 Bearer `apiToken`、`GET/POST /api/v1/*` 标准化接口，以及轻量 Streamable HTTP MCP 端点（`/mcp`），支持 AI 助手直接查询片单、读取统计/日历与记录追番进度。

### 4. 多用户账号与管理员后台
- **安全认证**：普通用户采用 `PBKDF2-SHA256`（10 万次迭代 + 随机盐）加密存储密码；会话使用 `HMAC-SHA256` 签名的 `HttpOnly` Cookie（30 天有效期）。
- **注册模式可控**：内置管理员（`admin`，使用 `ACCESS_PASSWORD` Secret 登录）可在后台切换 **邀请码注册 / 开放注册 / 关闭注册**。
- **邀请与用户管理**：支持生成带使用上限与备注的邀请码、复制 `/?invite=CODE` 直达注册链接，以及禁用账号、重置用户密码和删除用户。

### 5. 站内热门排行（需登录）
- 实时聚合全站启用用户的追番数据，按 **在追人数 + 想看人数** 计算综合热度。
- 支持按频道筛选（全部 / 动漫 / 电影 / 剧集）与多维排序（综合热度 / 在追人数 / 想看人数 / 站内评分）。
- 展示 Top 3 领奖台徽章、站内均分及各用户的追番状态、进度、评分与短评。
- **仅登录用户可见**：`/api/rankings` 对游客返回 401，SSR 水合也不下发排行数据；游客进入该频道只会看到登录引导页。

### 6. 在线播放（需登录）
- **海报悬浮播放按钮**：鼠标悬停在任意海报上即出现播放键（触屏设备常显），点击先打开该条目的详情弹窗，再自动开始搜索并播放；个人片单网格中的缩略图也有同款小按钮。
- **详情弹窗内嵌播放器**：点击海报进入详情弹窗，播放器就嵌在弹窗内（简介上方），不再弹出单独的全屏浮层，全场只有一份播放器 DOM。全屏通过 Fullscreen API 作用在播放舞台元素上，退出全屏后自然回到弹窗内。
- **多源聚合搜索**：并行请求魔都资源 / 360 资源两个 MacCMS 采集站（百度资源因 m3u8 域名不放行 CORS 已下线），按标题归一化打分排序（精确 > 前缀 > 包含），KV 缓存 6 小时。缓存键带 `PLAY_SOURCES_VERSION`，改源开关后旧缓存自动失效；客户端另有一层「脏缓存识别」，命中已下线源的键名或 URL 域名即作废重搜。
- **线路与选集双面板**：
  - 线路标签显示可用片源，切换线路时**保持当前集数**（先按标签精确匹配，再按集数序号对齐，`第1集` ↔ `第01集` 视为同一集）。
  - 选集网格按 `auto-fill` 自适应列数，已看过的集打绿色标记；「已看」用集数序号作为稳定标识，换线路后依然保留。
- **播放记录与续播（双通道）**：
  - 本地 `localStorage` 记录秒级进度（`anime_play_progress_v1`，上限 120 条），同设备续播零延迟。
  - 登录用户的进度同步到 KV（`play_progress_v1:<uid>`，上限 300 条，超出按更新时间淘汰最旧记录），换设备也能接着看。
  - 合并策略按 `updatedAt` 取更新的一份，标题改名后用标题回退匹配。
  - 续播在三个位置可见：详情页底部按钮文案在「开始播放 / 继续播放」间切换、底部「上次看到 第03集 · 0:03」胶囊提示、播放器内的存量进度条（继续播放 / 从头开始）。
- **HLS 播放器**：按需注入 `hls.js`，原生支持 `application/vnd.apple.mpegurl` 的浏览器走原生播放；16:9 播放舞台、加载遮罩带骨架与错误态、全屏时顶部叠加标题与集数。
- **失败自动切源**：当前线路 manifest / 分片加载失败时自动跳到下一个片源（跳过的线路不再重试），全部失败才提示无可用资源；单集播完自动进入下一集。

```js
// 采集站注册表（_worker.js 顶部），可自行增删
// 改 enabled 开关后，建议同时把 PLAY_SOURCES_VERSION 递增，让旧搜索缓存自动失效
const PLAY_SOURCES = [
  { key: "modu",  name: "魔都资源", api: "https://caiji.moduapi.cc/api.php/provide/vod/",        enabled: true },
  // 百度资源的 m3u8 域名 b3.bdzybf22.com 不返回 CORS 头，浏览器端必被拦截，故关闭
  { key: "bdzy",  name: "百度资源", api: "https://api.apibdzy.com/api.php/provide/vod/",        enabled: false },
  { key: "360zy", name: "360资源",  api: "https://www.360zy.com/api.php/provide/vod/",           enabled: true },
  { key: "ffzy",  name: "非凡资源", api: "https://ffzy5.tv/api.php/provide/vod/",               enabled: false },
  { key: "bfzy",  name: "暴风资源", api: "https://bfzyapi.com/api.php/provide/vod/",            enabled: false },
];
```

### 7. 极速加载、PWA 与多端适配
- **PWA 桌面安装支持**：提供 `/manifest.webmanifest`、192/512 PNG 应用图标与 `/sw.js` 离线兜底缓存，手机/桌面浏览器可直接「添加到主屏幕」作为独立 App 运行。
- **首屏 SSR 数据水合**：`GET /` 直接注入 `window.__BOOTSTRAP__` 初始数据，消除首屏接口请求瀑布。
- **多级缓存架构**：Cloudflare Edge Cache (`caches.default`) + KV 缓存 + 客户端内存缓存，配合图片 `preconnect` 与首屏海报高优先级渐进加载。
- **响应式与主题切换**：内置浅色 / 深色双主题；移动端（`<= 760px`）自动切换为底部悬浮**毛玻璃胶囊 Dock**（支持点击或**横向滑动手指切换频道**），适配安全区域并自动避让弹窗。
- **移动端双列海报展示**：`<= 760px` 时发现页与个人片单海报墙保持 **2 列 2:3 竖排海报网格**，紧凑展示标题、年份、评分与收藏按钮，兼顾同屏密度与完整海报观感。`> 760px` 仍为自适应多列网格，完全不受影响。
- **简介按收藏态显隐**：发现页卡片的剧情简介只在**未收藏**时渲染。已收藏的条目只留标题 + 「✓ 已在清单」按钮，信息密度更高、不再被重复文案占掉两行；因为 `saved` 在渲染时就已经算好，这里只是条件挂载节点，不做二次请求、也不影响卡片高度（同一行内高度仍严格一致）。
- **视觉细节**：海报卡片错峰入场（`posterIn`，最多延后 12 张）、悬停上浮 6px 并加一圈柔光描边、标题转主色、分值徽章带描边与投影；频道 / 子视图标签改成带边框的分段控件，hover 有底色反馈；筛选 chip 上浮 1px 并带选中投影；品牌 logo 叠一层柔光避免纯色渐变「发平」。全部动效受 `prefers-reduced-motion` 约束。

---

## 技术架构与目录结构

全项目采用模块化源码结构（由 Wrangler 内置 esbuild 打包部署，依然零构建步骤、零第三方运行时依赖）：

```text
anime-tracker/
├── _worker.js            # Worker 入口（导出 src/index.js）
├── src/
│   ├── index.js          # HTTP 路由分发（UI / REST / Webhook / .ics / MCP）
│   ├── storage.js        # Cloudflare D1 主存储（5000 条/人）+ KV 自动回退
│   ├── core.js           # TMDB/Bangumi/Cinemeta、R2 海报代理、播放搜索、日历与 Webhook
│   ├── stats-ai.js       # 深度统计引擎与 Workers AI 口味画像
│   ├── mcp.js            # REST API v1 与 Streamable HTTP MCP Server
│   ├── pwa.js            # PWA Manifest、PNG 图标与 Service Worker
│   ├── sanitize.js       # 数据清洗、密码哈希与 Token 鉴权
│   ├── constants.js      # 常量与默认片源注册表
│   └── client/           # SSR HTML、主题样式与前端脚本
├── wrangler.example.toml # Wrangler 部署配置模板（含可选 D1/R2 注释）
├── .gitignore            # 忽略本地 wrangler.toml、.wrangler/ 及环境变量文件
└── README.md             # 项目与看板介绍
```

### Cloudflare 资源绑定
| 绑定名 | 类型 | 是否必选 | 用途 |
| --- | --- | --- | --- |
| `DB` | D1 Database | 强烈推荐 | 主关系型存储（用户、片单、观看历程、播放进度、集成 Token，突破 KV 500 条限制至 5000 条） |
| `ANIME_KV` | KV Namespace | 必选 | 热缓存（榜单、翻译、播放搜索、日历）及未绑定 D1 时的回退存储 |
| `ACCESS_PASSWORD` | Worker Secret | 必选 | 管理员 `admin` 登录密码，同时作为会话 Cookie 的 HMAC 签名密钥 |
| `TMDB_API_KEY` | Worker Secret | 可选 | TMDB v3 API Key 或 v4 Read Access Token（优先级高于管理后台保存的密钥） |
| `POSTER_R2` | R2 Bucket | 可选 | 持久化缓存 TMDB / Bangumi / 豆瓣海报图片（30 天强缓存 + 边缘回源兜底） |
| `AI` | Workers AI | 可选 | 自动将外文简介翻译为中文（`@cf/meta/m2m100-1.2b`）与 AI 口味画像（`@cf/meta/llama-3.1-8b-instruct`） |

---

## 快速部署指南

### 1. 准备环境
确保本地已安装 Node.js 与 Wrangler CLI，并已登录 Cloudflare 账号：

```bash
npm install -g wrangler
wrangler login
```

### 2. 克隆仓库并创建配置
```bash
git clone https://github.com/weyhall/anime-tracker.git
cd anime-tracker
cp wrangler.example.toml wrangler.toml
```

### 3. 创建 KV 命名空间并填入 ID
```bash
wrangler kv namespace create ANIME_KV
# 可选：创建 R2 海报缓存桶，并取消注释 wrangler.toml 中的 [[r2_buckets]]
wrangler r2 bucket create anime-tracker-posters
```
将命令行返回的 `id` 填入 `wrangler.toml` 中的 `YOUR_KV_NAMESPACE_ID`。如需绑定自定义域名，可取消注释 `wrangler.toml` 中的 `[[routes]]` 配置。

### 4. 配置管理员密码 Secret 并部署
```bash
wrangler secret put ACCESS_PASSWORD
# 可选：配置 TMDB 密钥（也可部署后用 admin 登录后台图形化填写并测试连通性）
wrangler secret put TMDB_API_KEY
wrangler deploy
```
部署完成后，访问分配的 `*.workers.dev` 域名（或已绑定的自定义域名），点击右上角登录图标输入用户名 `admin` 与刚设置的 `ACCESS_PASSWORD` 即可进入管理后台。

---

## 主要 API 路由

### 公开浏览与账号认证
| 方法与路径 | 说明 |
| --- | --- |
| `GET /` | 返回 SSR 水合后的完整看板页面 |
| `GET /api/health` | 返回 KV、R2、AI、TMDB 绑定与当前注册模式状态 |
| `GET /api/me` | 获取当前登录态与系统注册模式 |
| `POST /api/login` | 登录（支持 `admin` 或普通用户名）并下发会话 Cookie |
| `POST /api/register` | 新用户注册（按后台配置校验开放/邀请码/关闭模式） |
| `POST /api/logout` | 退出登录并清除会话 Cookie |
| `GET /api/discover/list` | 获取指定频道与子榜单列表（Edge Cache + KV 缓存） |
| `GET /api/discover/detail` | 获取 TMDB / Bangumi / Cinemeta 条目详情（自动翻译中文简介） |
| `GET /api/series` | 获取 Bangumi 系列关联或 TMDB 电影合集/剧集分季 |
| `GET /api/img` | 受信海报图片反盗链代理与 R2 三级缓存（支持 `GET`/`HEAD`、`ETag` 304） |
| `GET /manifest.webmanifest` | PWA 应用清单（图标、独立窗口模式与主题色） |
| `GET /api/calendar` | 获取 Bangumi 当季周放送日历（登录用户附带在追进度、TMDB 下集预报与个人 `.ics` 订阅地址） |
| `GET /api/calendar/:token.ics` | 按个人 Token 导出标准 iCalendar (`.ics`) 追番订阅日程 |
| `POST /api/webhooks/:provider/:token` | 接收 Emby / Jellyfin / Plex / Generic 播放完成 Webhook 并自动打卡推进进度 |
| `GET /sw.js` | PWA Service Worker（静态资源缓存与导航离线兜底） |

### 受限功能（需登录，游客返回 `401`）
| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/rankings` | 获取全站「站内排行」聚合榜单（含他人追番数据，不公开缓存） |
| `GET /api/play/search` | 聚合搜索播放资源（`kw` 关键词，`refresh=1` 强制刷新缓存） |
| `GET /api/play/progress` | 获取当前用户的播放记录表（`items` 为 `key -> 记录` 的映射） |
| `PUT /api/play/progress` | 上报单条播放进度（`key` / `title` 必填，按 `key` 覆盖，超限 LRU 淘汰） |

### 个人片单与元数据（需登录）
| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/anime` | 获取当前用户的个人片单列表 |
| `POST /api/anime` | 新增片单条目 |
| `PATCH /api/anime/:id` | 更新条目状态、进度、评分、标签或短评 |
| `DELETE /api/anime/:id` | 删除指定条目 |
| `POST /api/anime/:id/enrich` | 从 TMDB 或 Bangumi 拉取并补全单条元数据 |
| `POST /api/anime/enrich-all` | 批量补全片单内缺失的封面与简介等元数据 |
| `POST /api/anime/import` | 导入片单 JSON/CSV 数据（支持 `mode=replace\|merge\|overwrite`） |
| `POST /api/anime/sync-bangumi` | 按 Bangumi 用户名一键拉取并合并公开/私密收藏（不保存 Token） |
| `GET /api/stats` | 获取个人深度观影统计（时长、评分直方图、标签、四象限、4×3 海报清单） |
| `POST /api/ai/portrait` | 基于 Workers AI 生成个人口味画像与推荐 |
| `GET/PATCH /api/integrations` | 读取或更新个人 Webhook、日历订阅与 API/MCP Token 配置 |
| `POST /api/integrations/rotate` | 重置个人 `.ics`、Webhook 或 API/MCP Token |
| `GET/POST /api/v1/*` | 开放 REST API v1（支持 `Authorization: Bearer <apiToken>`） |
| `GET/POST /mcp` | Streamable HTTP MCP Server 接入点（支持片单、统计、日历、进度更新工具） |
| `GET /api/bgm/search` | 搜索 TMDB / Bangumi 条目并返回中文简介（支持 `source=auto\|tmdb\|bgm`） |
| `POST /api/account/password` | 普通用户修改个人登录密码 |

### 管理员后台（需 `admin` 角色）
| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/admin/overview` | 获取注册模式、邀请码列表与用户统计概览 |
| `PATCH /api/admin/settings` | 切换注册模式（`invite` / `open` / `closed`） |
| `POST /api/admin/invites` | 生成随机或自定义邀请码 |
| `DELETE /api/admin/invites/:code` | 删除指定邀请码 |
| `PATCH /api/admin/users/:username` | 启用/禁用用户或重置用户密码 |
| `DELETE /api/admin/users/:username` | 删除用户及其个人片单并刷新排行缓存 |
| `PATCH /api/admin/tmdb` | 配置或清除后台 TMDB 密钥，切换元数据源模式（`tmdb` / `hybrid` / `bgm`） |
| `POST /api/admin/tmdb/test` | 测试 TMDB 密钥连通性并识别密钥类型 |

---

## 安全与隐私说明

- **配置脱敏**：真实 `wrangler.toml`（含个人 KV Namespace ID 与域名路由）以及 `.wrangler/` 已加入 `.gitignore`，仓库仅提供 `wrangler.example.toml` 模板。
- **凭据隔离**：管理员密码与会话密钥通过 Cloudflare Worker Secret（`ACCESS_PASSWORD`）注入，不存在于源码仓库中。
- **排行数据隔离**：`/api/rankings` 仅对外聚合公开片单字段（标题、状态、集数进度、评分、短评与用户名），不读取也不返回任何密码哈希、盐值或邀请码信息。
- **访问边界**：站内排行、个人片单与在线播放均要求登录态。排行接口对游客直接返回 `401`，SSR `window.__BOOTSTRAP__` 也不再向游客下发排行快照；前端在游客进入这些区域时只渲染登录引导页，不请求也不展示任何受限数据。
- **播放源说明**：播放资源来自第三方公开采集站，站点仅提供索引与播放能力，不存储、不转存任何视频文件。

---

## Android 4.3 TV 版客户端（`android-tv/`）

针对 Android 4.3+（API 18，ARM 32-bit `armeabi-v7a`）老式电视与机顶盒的原生 TV 客户端：

- **绕过系统老化内核限制**：原生渲染网格海报墙（非 WebView 套壳），内置 **OkHttp 3.12 LTS + BouncyCastle TLS 1.2 + 现代 CA 根证书包**，可正常连接 Cloudflare HTTPS；
- **原生 TV 遥控器界面（非 WebView 套壳）**：横屏适配方向键焦点高亮、确定键打开/播放、上/下键唤出选集侧边栏、左/右键快退/快进；支持**热门番剧 / 最新电影 / 热播剧集全部分类芯片与多页加载（最多 300 部）**；
- **内置自定义 IPTV 直播**：支持自行添加 M3U / M3U8 或中文 `#genre#` TXT 直播源，自动合并多线路、按分组/收藏筛选；内置「自动 / 系统内核 / Exo软解 / Exo硬解」多解码切换，避免老机顶盒硬件解码绿屏；播放时支持遥控器上下换台、左右切换备用线路与自动故障切换；
- **HLS 原生播放与续播同步**：集成兼容 API 18 的 ExoPlayer 2.18.7（`TextureView` 渲染防绿屏），支持 `.m3u8` / `.ts` 播放与云端续播进度同步；
- **云端自动打包（按版本号保留归档）**：通过 GitHub Actions（[`.github/workflows/build-android-tv.yml`](.github/workflows/build-android-tv.yml)）自动测试、v1+v2 签名并按 `tv-v<版本号>` 标签发布至 Releases（保留历史版本不覆盖删除）。

