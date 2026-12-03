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
- **Bangumi + Cinemeta 多源容错**：优先请求 Bangumi API（`POST /v0/search/subjects`、官方 `GET /v0/subjects` 目录回退及 `/calendar`），并在异常时自动切换 Cinemeta 兜底。
- **Workers AI 自动翻译**：绑定 `AI`（`@cf/meta/m2m100-1.2b`）将英文/日文外语简介自动译为中文（支持 MyMemory 回退与 KV 30 天缓存）。
- **图片反盗链代理**：内置 `/api/img` 安全图片代理（仅放行 `lain.bgm.tv` 与 `img*.doubanio.com`）。

### 3. 个人追番片单管理
- 支持 **在追 / 想看 / 已看完 / 搁置** 四种状态筛选与一键切换。
- 支持集数进度追踪（`已看集数 / 总集数`）、1-10 分个人评分、自定义标签与个人短评。
- 支持 Bangumi 关键词搜索新增、单条/批量一键元数据补全，以及片单 JSON 导入与导出（单账号最多保存 500 条记录）。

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

### 7. 元数据多级回退链（需登录）
- **Bangumi 未收录时自动补齐**：当 Bangumi 搜索/详情返回空结果时，自动按 **TMDB → TheTVDB → 豆瓣** 顺序尝试匹配，仅填补空白字段，不影响原有 Bangumi 匹配结果。
- **用户自行配置 API Key**：管理员可在设置中填写 TMDB / TheTVDB API Key（存储于 KV，不回传明文），豆瓣搜索无需认证。未配置 Key 的源自动跳过。
- **片源匹配纠错**：详情页播放器下方新增折叠面板，展示当前基准作品对照卡（标题/类型/期望集数），支持切换 TMDB / TheTVDB / 豆瓣 / Bangumi 多来源搜索，选中候选后可对比字段差异并手动确认后写回。
- **元数据导出**：纠错面板支持导出 JSON 与 Markdown 两种格式。

### 8. 观看历程与年度回顾（需登录）
- **自动记录**：PATCH 更新状态/进度/集数时自动追加 transition 事件到观看历程（`watch_history_v1:<uid>:<itemId>`）。
- **手动操作**：支持「开始重看」（完结后开新轮次）、「随记」（即时笔记）、「补录往事」（指定历史日期补录）。
- **年度回顾**：按实际月份归属统计 12 个月观看分布，展示观看作品数、完成轮次、观看记录、随记/补录、评分均分等汇总卡片。

### 9. 结案报告图片导出（需登录）
- 标记为「已看完」后，详情页底部出现「结案报告」按钮。
- 点击后用 Canvas 2D 绘制 600×800 结案报告图片（渐变背景 + 封面 + 标题 + 状态 + 评分 + 标签 + 短评），支持下载。

### 10. 快捷筛选与待看计划（需登录）
- **快捷筛选**：筛选条件可保存到 `localStorage`（`saved_filters_v1`），支持一键应用与删除。
- **待看计划**：为「想看」条目附加优先级（0-99）、计划日期与备注，独立存储于 KV（`watch_plan_v1:<uid>:<itemId>`）。

### 11. 系列关系与声优浏览（需登录）
- **系列关系**：从 Bangumi `relatedSubjects` 构建前作/续作/外传/衍生/其他分组，点击可跳转到对应条目详情。
- **声优与制作浏览**：从全站片单反向索引导演/声优/制作公司，点击可筛选并展示关联作品。

### 12. 极速加载与多端适配
- **首屏 SSR 数据水合**：`GET /` 直接注入 `window.__BOOTSTRAP__` 初始数据，消除首屏接口请求瀑布。
- **多级缓存架构**：Cloudflare Edge Cache (`caches.default`) + KV 缓存 + 客户端内存缓存，配合图片 `preconnect` 与首屏海报高优先级渐进加载。
- **响应式与主题切换**：内置浅色 / 深色双主题；移动端（`<= 760px`）自动切换为底部悬浮 Dock 导航栏，适配安全区域并自动避让弹窗。
- **移动端单列横向卡**：`<= 760px` 时发现页与个人片单海报墙都由多列竖排改为**单列横向大卡**（左海报 120×180 + 右信息区），卡片高度从约 392px 压到 182px，一屏能多看 1 倍条目；封面按 `aspect-ratio: 2/3` 定高，配合 `min-height: 180px` 保证不裁切不拉伸（比例恒为 0.667）；分值 / 状态徽章同步收窄到 10.5px 贴合小封面。`> 760px` 仍为 3/6 列竖排，完全不受影响。
- **简介按收藏态显隐**：发现页卡片的剧情简介只在**未收藏**时渲染。已收藏的条目只留标题 + 「✓ 已在清单」按钮，信息密度更高、不再被重复文案占掉两行；因为 `saved` 在渲染时就已经算好，这里只是条件挂载节点，不做二次请求、也不影响卡片高度（同一行内高度仍严格一致）。
- **视觉细节**：海报卡片错峰入场（`posterIn`，最多延后 12 张）、悬停上浮 6px 并加一圈柔光描边、标题转主色、分值徽章带描边与投影；频道 / 子视图标签改成带边框的分段控件，hover 有底色反馈；筛选 chip 上浮 1px 并带选中投影；品牌 logo 叠一层柔光避免纯色渐变「发平」。全部动效受 `prefers-reduced-motion` 约束。

---

## 技术架构与目录结构

全项目采用单文件 Worker 架构，无需打包工具与第三方运行时依赖：

```text
anime-tracker/
├── _worker.js            # Cloudflare Worker 主程序（API 路由、SSR HTML/CSS/JS、鉴权、缓存与榜单聚合）
├── wrangler.example.toml # Wrangler 部署配置模板（已脱敏，部署前复制为 wrangler.toml）
├── .gitignore            # 忽略本地 wrangler.toml、.wrangler/ 及环境变量文件
└── README.md             # 项目与看板介绍
```

### Cloudflare 资源绑定
| 绑定名 | 类型 | 是否必选 | 用途 |
| --- | --- | --- | --- |
| `ANIME_KV` | KV Namespace | 必选 | 存储用户账号、邀请码、个人片单、榜单/详情/翻译缓存与站内排行缓存 |
| `ACCESS_PASSWORD` | Worker Secret | 必选 | 管理员 `admin` 登录密码，同时作为会话 Cookie 的 HMAC 签名密钥 |
| `AI` | Workers AI | 可选 | 使用 `@cf/meta/m2m100-1.2b` 自动将外文简介翻译为中文 |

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
```
将命令行返回的 `id` 填入 `wrangler.toml` 中的 `YOUR_KV_NAMESPACE_ID`。如需绑定自定义域名，可取消注释 `wrangler.toml` 中的 `[[routes]]` 配置。

### 4. 配置管理员密码 Secret 并部署
```bash
wrangler secret put ACCESS_PASSWORD
wrangler deploy
```
部署完成后，访问分配的 `*.workers.dev` 域名（或已绑定的自定义域名），点击右上角登录图标输入用户名 `admin` 与刚设置的 `ACCESS_PASSWORD` 即可进入管理后台。

---

## 主要 API 路由

### 公开浏览与账号认证
| 方法与路径 | 说明 |
| --- | --- |
| `GET /` | 返回 SSR 水合后的完整看板页面 |
| `GET /api/health` | 返回 KV、AI 绑定状态与当前注册模式 |
| `GET /api/me` | 获取当前登录态与系统注册模式 |
| `POST /api/login` | 登录（支持 `admin` 或普通用户名）并下发会话 Cookie |
| `POST /api/register` | 新用户注册（按后台配置校验开放/邀请码/关闭模式） |
| `POST /api/logout` | 退出登录并清除会话 Cookie |
| `GET /api/discover/list` | 获取指定频道与子榜单列表（Edge Cache + KV 缓存） |
| `GET /api/discover/detail` | 获取 Bangumi / Cinemeta 条目详情（自动翻译中文简介） |
| `GET /api/img` | 受信海报图片反盗链代理 |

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
| `POST /api/anime/:id/enrich` | 从 Bangumi 拉取并补全单条元数据 |
| `POST /api/anime/enrich-all` | 批量补全片单内缺失的动漫元数据 |
| `POST /api/anime/import` | 导入片单 JSON 数据 |
| `GET /api/bgm/search` | 搜索 Bangumi 条目并返回中文简介 |
| `POST /api/anime/:id/enrich` | 从 Bangumi（及回退链）拉取并补全单条元数据 |
| `GET /api/anime/:id/history` | 获取观看历程（轮次 + 事件时间线） |
| `POST /api/anime/:id/history` | 手动操作观看历程（start-rewatch / note / memory / undo） |
| `GET /api/anime/:id/plan` | 获取待看计划（优先级 / 计划日期 / 备注） |
| `POST /api/anime/:id/plan` | 保存待看计划 |
| `GET /api/watch-review` | 获取年度回顾统计（`?year=YYYY`） |
| `GET /api/play/correct` | 片源匹配纠错（多来源搜索 + 基准对照） |
| `GET /api/meta/search` | 元数据搜索（`?kw=&source=&kind=`，source: bgm/tmdb/tvdb/douban） |
| `GET /api/meta/sources` | 获取元数据源配置状态 |
| `PUT /api/meta/sources` | 管理员设置元数据源 API Key 与启用开关 |
| `GET /api/series` | 获取系列关系（`?bgmId=N`） |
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

---

## 安全与隐私说明

- **配置脱敏**：真实 `wrangler.toml`（含个人 KV Namespace ID 与域名路由）以及 `.wrangler/` 已加入 `.gitignore`，仓库仅提供 `wrangler.example.toml` 模板。
- **凭据隔离**：管理员密码与会话密钥通过 Cloudflare Worker Secret（`ACCESS_PASSWORD`）注入，不存在于源码仓库中。
- **排行数据隔离**：`/api/rankings` 仅对外聚合公开片单字段（标题、状态、集数进度、评分、短评与用户名），不读取也不返回任何密码哈希、盐值或邀请码信息。
- **访问边界**：站内排行、个人片单与在线播放均要求登录态。排行接口对游客直接返回 `401`，SSR `window.__BOOTSTRAP__` 也不再向游客下发排行快照；前端在游客进入这些区域时只渲染登录引导页，不请求也不展示任何受限数据。
- **播放源说明**：播放资源来自第三方公开采集站，站点仅提供索引与播放能力，不存储、不转存任何视频文件。
