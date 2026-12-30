export function renderHtml(bootstrap = null, assetVer = "", safeJsonForScript = (o) => JSON.stringify(o)) {
  const bootstrapScript = bootstrap ? safeJsonForScript(bootstrap) : "null";
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>云中TV</title>
  <link rel="manifest" href="/manifest.webmanifest" />
  <meta name="theme-color" content="#f4f7f8" media="(prefers-color-scheme: light)" />
  <meta name="theme-color" content="#0f1116" media="(prefers-color-scheme: dark)" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="云中TV" />
  <link rel="apple-touch-icon" sizes="192x192" href="/icons/icon-192.png?v=${assetVer}" />
  <link rel="icon" type="image/svg+xml" href="/icons/icon.svg?v=${assetVer}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@500;700&family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500;600;700&display=swap" />
  <script>(function(){try{var s=localStorage.getItem("anime_theme");document.documentElement.setAttribute("data-theme",(s==="dark"||s==="light")?s:"dark");var p=localStorage.getItem("anime_palette");var ok={aurora:1,cyber:1,sunset:1,sakura:1,ocean:1};document.documentElement.setAttribute("data-palette",ok[p]?p:"aurora");}catch(e){document.documentElement.setAttribute("data-theme","dark");document.documentElement.setAttribute("data-palette","aurora");}})();</script>
  <link rel="stylesheet" href="/assets/app.css?v=${assetVer}" />
</head>
<body>
  <div id="bootView" class="boot-wrap">
    <div class="login-badge boot-badge">
      <img class="brand-icon-img" src="/icons/icon-192.png?v=${assetVer}" alt="云中TV" />
    </div>
    <span>正在加载云中TV...</span>
  </div>

  <div id="appView" class="container hidden">
    <header class="topbar">
      <div class="brand">
        <div class="brand-logo">
          <img class="brand-icon-img" src="/icons/icon-192.png?v=${assetVer}" alt="云中TV" />
        </div>
        <div class="brand-text">
          <h1>云中TV</h1>
          <span id="summaryLine">云端实时同步</span>
        </div>
      </div>

      <div class="actions">
        <button type="button" id="openAuthBtn" class="primary hidden">登录 / 注册</button>

        <button type="button" id="userChip" class="user-chip hidden" title="账号信息">
          <span id="userChipAvatar" class="user-chip-avatar">A</span>
          <span id="userChipName" class="user-chip-name">admin</span>
          <span id="userChipRole" class="role-badge hidden">管理员</span>
        </button>

        <button id="addBtn" class="primary hidden">
          <svg class="ico" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span id="addBtnLabel">新增番剧</span>
        </button>

        <div id="viewSwitch" class="view-switch" role="group" aria-label="切换视图模式">
          <button type="button" class="view-switch-btn active" data-view="grid" title="详细卡片视图" aria-label="详细卡片视图">
            <svg class="ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/></svg>
          </button>
          <button type="button" class="view-switch-btn" data-view="poster" title="海报墙视图" aria-label="海报墙视图">
            <svg class="ico" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
          </button>
          <button type="button" class="view-switch-btn" data-view="compact" title="紧凑列表视图" aria-label="紧凑列表视图">
            <svg class="ico" viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
          </button>
        </div>

        <button id="calendarQuickBtn" type="button" class="icon-btn" title="追番放送日历" aria-label="追番放送日历">
          <svg class="ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        </button>

        <div id="paletteWrap" class="menu-wrap palette-wrap">
          <button id="paletteBtn" type="button" class="icon-btn palette-btn" title="切换多彩主题色板" aria-label="切换多彩主题色板">
            <span class="palette-btn-dot" aria-hidden="true"></span>
          </button>
          <div id="paletteMenu" class="dropdown-menu palette-menu hidden" role="menu" aria-label="主题色板">
            <div class="palette-menu-title">多彩主题色板</div>
            <button type="button" class="dropdown-item palette-option" data-palette="aurora">
              <span class="palette-swatches"><i style="background:#17cf97"></i><i style="background:#0bc5da"></i><i style="background:#8b5cf6"></i></span>
              <span>极光霓虹</span>
            </button>
            <button type="button" class="dropdown-item palette-option" data-palette="cyber">
              <span class="palette-swatches"><i style="background:#a855f7"></i><i style="background:#ec4899"></i><i style="background:#38bdf8"></i></span>
              <span>赛博电紫</span>
            </button>
            <button type="button" class="dropdown-item palette-option" data-palette="sunset">
              <span class="palette-swatches"><i style="background:#fb923c"></i><i style="background:#f43f5e"></i><i style="background:#facc15"></i></span>
              <span>落日橘粉</span>
            </button>
            <button type="button" class="dropdown-item palette-option" data-palette="sakura">
              <span class="palette-swatches"><i style="background:#f472b6"></i><i style="background:#c084fc"></i><i style="background:#38bdf8"></i></span>
              <span>樱花晴空</span>
            </button>
            <button type="button" class="dropdown-item palette-option" data-palette="ocean">
              <span class="palette-swatches"><i style="background:#06b6d4"></i><i style="background:#3b82f6"></i><i style="background:#fb7185"></i></span>
              <span>深海珊瑚</span>
            </button>
          </div>
        </div>

        <button id="themeBtn" class="icon-btn" title="切换深浅色主题" aria-label="切换主题">
          <svg id="themeIcon" class="ico" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </button>

        <div id="moreMenuWrap" class="menu-wrap hidden">
          <button id="moreMenuBtn" class="icon-btn" title="账号、导入导出与管理" aria-label="更多操作">
            <svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="12" r="1.5"/></svg>
          </button>
          <div id="moreMenu" class="dropdown-menu hidden">
            <div id="menuUserHeader" class="dropdown-user-header">
              <span id="menuUserName" class="dropdown-user-name">admin</span>
              <span id="menuUserRole" class="role-badge">管理员</span>
            </div>
            <div class="dropdown-sep"></div>
            <button type="button" id="adminPanelBtn" class="dropdown-item hidden">
              <svg class="ico" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              <span>管理后台（邀请码/用户）</span>
            </button>
            <button type="button" id="changePwBtn" class="dropdown-item hidden">
              <svg class="ico" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              <span>修改登录密码</span>
            </button>
            <button type="button" id="enrichAllBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>
              <span>补全封面与简介</span>
            </button>
            <button type="button" id="annualReviewBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M12 2v20M2 12h20"/></svg>
              <span>统计 · AI 画像 · 海报</span>
            </button>
            <button type="button" id="syncBgmBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 1-9 9m9-9a9 9 0 0 0-9-9m9 9H3m9 9a9 9 0 0 1-9-9m9 9c1.66 0 3-4.03 3-9s-1.34-9-3-9m0 18c-1.66 0-3-4.03-3-9s1.34-9 3-9"/></svg>
              <span>同步 Bangumi 收藏</span>
            </button>
            <button type="button" id="openCalendarBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              <span>放送日历 / .ics 订阅</span>
            </button>
            <button type="button" id="openWebhookBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2"/><path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06"/><path d="m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8"/></svg>
              <span>集成中心 (Webhook / MCP)</span>
            </button>
            <button type="button" id="bnsAccountBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
              <span>白鸟社动漫源</span>
              <span id="bnsMenuBadge" class="bns-menu-badge">未登录</span>
            </button>
            <button type="button" id="openPairPageBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="18" x2="12" y2="21"/></svg>
              <span>电视扫码配对</span>
            </button>
            <button type="button" id="smartImportBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>
              <span>智能导入（源 / EPG / 备份）</span>
            </button>
            <button type="button" id="installAppBtn" class="dropdown-item hidden">
              <svg class="ico" viewBox="0 0 24 24"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>
              <span>安装到桌面 App</span>
            </button>
            <div class="dropdown-sep"></div>
            <button type="button" id="exportMdBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              <span>导出 Markdown</span>
            </button>
            <button type="button" id="exportCsvBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>
              <span>导出 CSV 表格</span>
            </button>
            <button type="button" id="importCsvBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
              <span>导入 CSV 片单</span>
            </button>
            <button type="button" id="exportJsonBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              <span>导出 JSON 备份</span>
            </button>
            <button type="button" id="importJsonBtn" class="dropdown-item">
              <svg class="ico" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
              <span>导入 JSON 恢复</span>
            </button>
            <div class="dropdown-sep"></div>
            <button type="button" id="logoutBtn" class="dropdown-item danger">
              <svg class="ico" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
              <span>退出登录</span>
            </button>
          </div>
          <input id="importFileInput" type="file" accept="application/json" class="hidden" />
          <input id="importCsvInput" type="file" accept=".csv,text/csv" class="hidden" />
        </div>
      </div>
    </header>

    <nav class="channel-bar">
      <div id="channelTabs" class="channel-tabs">
        <button type="button" class="channel-tab active" data-channel="anime">动漫追番</button>
        <button type="button" class="channel-tab" data-channel="movie">最新电影</button>
        <button type="button" class="channel-tab" data-channel="tv">最新电视剧</button>
        <button type="button" class="channel-tab" data-channel="short">热门短剧</button>
        <button type="button" class="channel-tab" data-channel="iptv">IPTV 直播</button>
        <button type="button" class="channel-tab" data-channel="ranking">站内排行</button>
      </div>
      <div id="subViewTabs" class="subview-tabs">
        <button type="button" class="subview-tab" data-subview="discover" id="discoverSubTabLabel">最新动漫</button>
        <button type="button" class="subview-tab active" data-subview="mine" id="mineSubTabLabel">我的追番 (0)</button>
      </div>
    </nav>

    <!-- 继续观看（跨设备云端续播，含海报与进度条） -->
    <section id="continueWatchingSection" class="continue-section hidden" aria-label="继续观看">
      <div class="continue-head">
        <div class="continue-title-wrap">
          <h2>继续观看</h2>
          <span id="continueWatchingCount" class="continue-count"></span>
        </div>
      </div>
      <div id="continueWatchingRail" class="continue-rail"></div>
    </section>

    <!-- 最新动漫 / 电影 / 电视剧榜单视图 -->
    <div id="discoverView" class="hidden">
      <section id="discoverHero" class="sx-hero hidden" aria-label="精选推荐"></section>
      <div class="discover-toolbar">
        <div id="discoverCats" class="discover-cats"></div>
        <div class="discover-tools">
          <span id="discoverSourcePill" class="discover-source-pill hidden"></span>
          <div class="search-dd-wrap">
            <input id="discoverFilterInput" class="discover-search" type="search" placeholder="筛选榜单片名/导演 (/)" autocomplete="off" />
          </div>
          <button type="button" id="hideSavedBtn" class="filter-chip">隐藏已在清单</button>
          <button type="button" id="discoverRefreshBtn">
            <svg class="ico" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/></svg>
            <span>刷新最新</span>
          </button>
        </div>
      </div>
      <div id="discoverNotice" class="discover-notice hidden"></div>
      <div id="discoverGrid" class="discover-grid"></div>
      <div id="discoverMoreWrap" class="discover-more hidden">
        <button type="button" id="discoverMoreBtn">加载更多</button>
      </div>
    </div>

    <!-- 站内想看 / 在追排行视图 -->
    <div id="rankingView" class="hidden">
      <div class="ranking-toolbar">
        <div class="ranking-filters">
          <div id="rankStatusTabs" class="ranking-pill-group">
            <button type="button" class="filter-chip active" data-rank-mode="all">热追总榜</button>
            <button type="button" class="filter-chip" data-rank-mode="watching">在追排行</button>
            <button type="button" class="filter-chip" data-rank-mode="want">想看排行</button>
            <button type="button" class="filter-chip" data-rank-mode="rating">高分排行</button>
          </div>
          <div id="rankTypeTabs" class="ranking-pill-group">
            <button type="button" class="filter-chip active" data-rank-type="all">全部</button>
            <button type="button" class="filter-chip" data-rank-type="anime">动漫</button>
            <button type="button" class="filter-chip" data-rank-type="movie">电影</button>
            <button type="button" class="filter-chip" data-rank-type="tv">电视剧</button>
            <button type="button" class="filter-chip" data-rank-type="short">短剧</button>
          </div>
        </div>
        <div class="ranking-tools">
          <div class="search-dd-wrap">
            <input id="rankingFilterInput" class="ranking-search" type="search" placeholder="筛选片名、用户或短评 (/)" autocomplete="off" />
          </div>
          <button type="button" id="rankingRefreshBtn">
            <svg class="ico" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/></svg>
            <span>刷新排行</span>
          </button>
        </div>
      </div>
      <div id="rankingList" class="ranking-list"></div>
    </div>

    <!-- IPTV 电视直播视图（直播源按账号云端同步） -->
    <div id="iptvView" class="hidden">
      <div id="iptvGuestCta" class="guest-cta-card hidden">
        <div class="login-badge">
          <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="18" x2="12" y2="21"/></svg>
        </div>
        <div class="iptv-guest-pill">云端 IPTV 直播 · 账号同步</div>
        <h2>登录后同步您的专属直播源</h2>
        <p>在网页端添加或编辑 M3U / #genre# TXT 直播源后，登录同一账号的电视端（Android TV）会自动云端同步显示，多端共享无需电视打字输入。</p>
        <div class="guest-cta-actions">
          <button type="button" id="iptvGuestLoginBtn" class="primary">立即登录 / 注册</button>
        </div>
      </div>

      <div id="iptvMainWrap" class="hidden">
        <div class="iptv-src-card">
          <div class="iptv-src-head">
            <div class="iptv-src-title-wrap">
              <h3>云端同步直播源</h3>
              <span class="iptv-src-sub">在此添加或切换后，电视端（Apple TV / Android TV）与 iOS 打开 IPTV 直播将自动同步</span>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" id="iptvToggleXtreamBtn">Xtream 接入</button>
              <button type="button" id="iptvToggleRulesBtn">频道规则 / 追节目</button>
              <button type="button" id="iptvToggleHighlightsBtn">热播节目单</button>
              <button type="button" id="iptvRefreshBtn">刷新歌单</button>
            </div>
          </div>
          <form id="iptvXtreamForm" class="iptv-xtream-form hidden">
            <input id="iptvXtNameInput" type="text" placeholder="备注名称（可选，如：Xtream 源）" maxlength="40" />
            <input id="iptvXtServerInput" type="text" placeholder="服务器地址（如 http://example.com:8080）" />
            <input id="iptvXtUserInput" type="text" placeholder="用户名" />
            <input id="iptvXtPassInput" type="password" placeholder="密码" />
            <button type="submit" id="iptvXtSaveBtn" class="primary">生成并同步</button>
          </form>
          <div id="iptvRulesPanel" class="iptv-rules-panel hidden">
            <div class="iptv-rules-row">
              <label>屏蔽关键词（逗号分隔）<input id="iptvHideKwInput" type="text" placeholder="例：购物,测试,回放" /></label>
              <label>追节目 EPG 关键词（逗号分隔）<input id="iptvEpgKwInput" type="text" placeholder="例：欧冠,F1,新闻联播,纪录片" /></label>
            </div>
            <label>自定义分组规则（每行一条：<code>分组名=词1,词2</code>）
              <textarea id="iptvCustomGroupsInput" rows="2" placeholder="4K精选=4K,UHD,2160&#10;常看体育=CCTV-5,体育,五星"></textarea>
            </label>
            <div style="display:flex;justify-content:flex-end;gap:8px">
              <button type="button" id="iptvSaveRulesBtn" class="primary">保存并云端同步规则</button>
            </div>
          </div>
          <div id="iptvHighlightsPanel" class="iptv-highlights-panel hidden"></div>
          <form id="iptvAddSourceForm" class="iptv-add-form">
            <input id="iptvSrcNameInput" type="text" placeholder="名称（如：家庭直播源）" maxlength="40" />
            <input id="iptvSrcUrlInput" type="url" placeholder="粘贴 M3U / M3U8 / #genre# TXT 订阅链接（https://... 或 http://...）" maxlength="1000" required />
            <input id="iptvSrcUaInput" type="text" placeholder="自定义 User-Agent（可选，防盗链源按需填写）" maxlength="240" />
            <input id="iptvSrcRefererInput" type="url" placeholder="自定义 Referer（可选，如 https://www.yangshipin.cn/）" maxlength="500" />
            <button type="submit" id="iptvAddSrcBtn" class="primary">保存并云同步</button>
          </form>
          <form id="iptvEpgForm" class="iptv-epg-form">
            <input id="iptvEpgUrlInput" type="url" placeholder="XMLTV EPG 节目单链接（可选，如 https://.../epg.xml，跨端同步到 iOS / Apple TV）" maxlength="1000" />
            <button type="submit" id="iptvSaveEpgBtn">保存 EPG</button>
          </form>
          <div id="iptvSourcesList" class="iptv-src-pills"></div>
        </div>

        <div class="iptv-layout">
          <div class="iptv-stage-card">
            <div class="iptv-stage-head">
              <div class="iptv-now-info">
                <h3 id="iptvNowTitle">请先从右侧选择频道</h3>
                <span id="iptvNowGroup" class="iptv-now-group"></span>
                <div id="iptvEpgNowBar" class="iptv-epg-now hidden"></div>
              </div>
              <div class="iptv-stage-actions">
                <button type="button" id="iptvBackLiveBtn" class="hidden primary" title="退出回看并回到实时直播">回到直播</button>
                <button type="button" id="iptvCatchupBtn" class="hidden" title="7天回看 / 时移节目单">回看</button>
                <button type="button" id="iptvSubStyleBtn" title="切换字幕样式（标准 / 黄字黑边 / 大号高对比）">字幕样式</button>
                <button type="button" id="iptvAiTranslateBtn" title="使用 Cloudflare AI 翻译当前字幕或节目名称">AI 译词</button>
                <button type="button" id="iptvDiagBtn" class="hidden" title="流诊断信息面板">诊断</button>
                <button type="button" id="iptvFavChannelBtn" class="hidden" title="收藏/取消收藏当前频道">☆ 收藏</button>
                <button type="button" id="iptvReloadStreamBtn" class="hidden">重新加载</button>
                <button type="button" id="iptvCopyStreamBtn" class="hidden">复制流地址</button>
              </div>
            </div>
            <div class="iptv-video-box">
              <video id="iptvVideo" controls playsinline></video>
              <div id="iptvDiagPanel" class="stream-diag-panel hidden"></div>
              <div id="iptvSoftStatus" class="iptv-soft-status hidden"></div>
              <div id="iptvOverlay" class="iptv-overlay">点击右侧频道开始观看直播</div>
            </div>
            <div id="iptvLinesBar" class="iptv-lines-bar hidden"></div>
            <div id="iptvCatchupPanel" class="iptv-catchup-panel hidden"></div>
            <div id="iptvStreamHint" class="iptv-stream-hint">提示：网页端受浏览器混合内容策略限制，HTTPS 页面仅可直接播放 HTTPS 直播流；纯 HTTP 流添加后仍可正常同步到电视端流畅播放。</div>
          </div>

          <div class="iptv-sidebar-card">
            <div class="iptv-side-tools">
              <input id="iptvChannelSearchInput" type="search" placeholder="搜索频道名称或分组..." autocomplete="off" />
              <span id="iptvChannelCount" class="iptv-channel-count">0 个频道</span>
            </div>
            <div id="iptvGroupsBar" class="iptv-groups-bar"></div>
            <div id="iptvChannelList" class="iptv-channel-list"></div>
          </div>
        </div>
      </div>
    </div>

    <!-- 我的追番 / 影单 / 追剧清单视图 -->
    <div id="libraryView">
      <div id="guestLibraryCta" class="guest-cta-card hidden">
        <div class="login-badge">
          <img class="brand-icon-img" src="/icons/icon-192.png?v=${assetVer}" alt="云中TV" />
        </div>
        <h2>登录即可管理你的专属清单</h2>
        <p>保存追番进度、个人评分与短评，跨设备云端实时同步，每个账号数据完全独立。</p>
        <div class="guest-cta-actions">
          <button type="button" id="guestLoginBtn" class="primary">登录账号</button>
          <button type="button" id="guestRegisterBtn">注册账号</button>
        </div>
      </div>

      <div id="libraryInner">
        <section id="statsGrid" class="stats-grid"></section>

        <section class="toolbar">
          <div class="search-box">
            <svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input id="searchInput" class="search-input" type="search" placeholder="搜索片名、标签或短评（按 / 聚焦）" autocomplete="off" />
          </div>
          <select id="sortSelect" class="sort-select">
            <option value="updated">按最近更新</option>
            <option value="rating">按评分高→低</option>
            <option value="progress">按观看进度</option>
            <option value="title">按名称排序</option>
          </select>
          <button type="button" id="randomPickBtn" class="random-pick-btn" title="从想看列表中随机抽一部">
            <svg class="ico" viewBox="0 0 24 24"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>
            <span>今天看哪部</span>
          </button>
        </section>

        <section id="tagFilterBar" class="tag-filter-bar"></section>

        <main id="cardsGrid" class="cards-grid"></main>
      </div>
    </div>
  </div>

  <!-- 手机端底部悬浮导航栏 -->
  <nav id="mobileDock" class="mobile-dock hidden" aria-label="底部频道导航">
    <span id="mobileDockThumb" class="dock-thumb" aria-hidden="true"></span>
    <button type="button" class="dock-btn active" data-channel="anime">
      <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="15" rx="3"/><polyline points="17 2 12 7 7 2"/></svg>
      <span>动漫</span>
    </button>
    <button type="button" class="dock-btn" data-channel="movie">
      <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="18" rx="2"/><line x1="7" y1="3" x2="7" y2="21"/><line x1="17" y1="3" x2="17" y2="21"/><line x1="2" y1="9" x2="7" y2="9"/><line x1="2" y1="15" x2="7" y2="15"/><line x1="17" y1="9" x2="22" y2="9"/><line x1="17" y1="15" x2="22" y2="15"/></svg>
      <span>电影</span>
    </button>
    <button type="button" class="dock-btn" data-channel="tv">
      <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="18" x2="12" y2="21"/></svg>
      <span>剧集</span>
    </button>
    <button type="button" class="dock-btn" data-channel="short">
      <svg class="ico" viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="2.5"/><polygon points="10.5 9.5 15.5 12 10.5 14.5 10.5 9.5"/></svg>
      <span>短剧</span>
    </button>
    <button type="button" class="dock-btn" data-channel="iptv">
      <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="18" x2="12" y2="21"/></svg>
      <span>直播</span>
    </button>
    <button type="button" class="dock-btn" data-channel="ranking">
      <svg class="ico" viewBox="0 0 24 24"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>
      <span>排行</span>
    </button>
  </nav>

  <!-- 统一详情弹窗（支持个人清单卡片 & 发现榜单卡片） -->
  <div id="detailBackdrop" class="modal-backdrop hidden">
    <div id="detailModal" class="detail-modal">
      <div id="detailBanner" class="detail-banner">
        <img id="detailBannerImg" class="detail-banner-img hidden" alt="" referrerpolicy="no-referrer" />
        <div class="detail-banner-mask"></div>
        <button type="button" id="detailCloseTop" class="detail-close-btn" aria-label="关闭详情">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="detail-body">
        <div class="detail-top">
          <div id="detailPoster" class="detail-poster"></div>
          <div class="detail-main">
            <div class="detail-title-row">
              <h2 id="detailTitle" class="detail-title"></h2>
              <button type="button" id="detailCopyTitleBtn" class="ghost-btn detail-copy-btn" title="复制片名" aria-label="复制片名">
                <svg class="ico" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              </button>
              <button type="button" id="detailPushTvBtn" class="ghost-btn detail-copy-btn" title="推送到电视" aria-label="推送到电视">
                <svg class="ico" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="18" x2="12" y2="21"/></svg>
              </button>
            </div>
            <p id="detailOrig" class="detail-orig"></p>
            <p id="detailCredits" class="detail-credits hidden"></p>
            <div id="detailBadges" class="detail-badges"></div>
            <div id="detailQuickRating" class="quick-rating-bar hidden"></div>
            <div id="detailProgress" class="detail-progress"></div>
            <div id="detailTags" class="tags-row"></div>
          </div>
        </div>

        <!-- 内嵌播放区：选集 / 线路 / 续播记录 -->
        <div id="detailPlayer" class="dplayer hidden">
          <div id="dplayerStage" class="dplayer-stage">
            <video id="dplayerVideo" controls playsinline webkit-playsinline x-webkit-airplay="allow" preload="metadata"></video>
            <div id="dplayerDanmakuLayer" class="dplayer-danmaku-layer" aria-hidden="true"></div>
            <div id="dplayerOverlay" class="dplayer-overlay">
              <div class="dplayer-spinner"></div>
              <span id="dplayerOverlayText">正在搜索播放资源…</span>
              <div id="dplayerOverlayActions" class="dplayer-overlay-actions hidden"></div>
            </div>
            <div id="dplayerFsHead" class="dplayer-fs-head">
              <span id="dplayerFsTitle" class="dplayer-fs-title"></span>
              <span id="dplayerFsSub" class="dplayer-fs-sub"></span>
            </div>
            <div id="dplayerSeekHud" class="dplayer-seek-hud hidden" aria-hidden="true"></div>
            <div id="dplayerSpeedBadge" class="dplayer-speed-badge hidden" aria-hidden="true">⏩ 2.0x 快进中</div>
            <div id="dplayerStageToast" class="dplayer-stage-toast hidden" aria-hidden="true"></div>
            <div id="dplayerDiagPanel" class="stream-diag-panel hidden"></div>
            <button type="button" id="dplayerIntroSkipBtn" class="dplayer-intro-skip-btn hidden">跳过片头 →</button>
            <button type="button" id="dplayerFsBtn" class="dplayer-fs-btn" aria-label="全屏播放">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/>
                <path d="M8 21H5a2 2 0 0 1-2-2v-3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>
              </svg>
            </button>
          </div>

          <div class="dplayer-panel">
            <div id="dplayerResume" class="dplayer-resume hidden">
              <svg class="dplayer-resume-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>
              </svg>
              <span class="dplayer-resume-text">
                上次看到 <b id="dplayerResumeLabel">第 1 集</b>
                <span id="dplayerResumeTime" class="dplayer-resume-time"></span>
              </span>
              <div class="dplayer-resume-actions">
                <button type="button" id="dplayerResumeBtn" class="primary">继续播放</button>
                <button type="button" id="dplayerRestartBtn" class="ghost-btn">从头开始</button>
              </div>
            </div>
            <div id="dplayerToolbar" class="dplayer-toolbar">
              <div class="dplayer-tool-group">
                <button type="button" id="dplayerPrevBtn" class="dplayer-tool-btn" title="上一集">上一集</button>
                <button type="button" id="dplayerNextBtn" class="dplayer-tool-btn" title="下一集 (N)">下一集</button>
                <button type="button" id="dplayerBack10Btn" class="dplayer-tool-btn" title="快退 10 秒 (← / J)">↺ 10s</button>
                <button type="button" id="dplayerFwd10Btn" class="dplayer-tool-btn" title="快进 10 秒 (→ / L)">10s ↻</button>
                <div id="dplayerSpeedGroup" class="dplayer-speed-group" aria-label="播放倍速">
                  <button type="button" class="dplayer-speed-btn" data-rate="0.75">0.75x</button>
                  <button type="button" class="dplayer-speed-btn active" data-rate="1">1x</button>
                  <button type="button" class="dplayer-speed-btn" data-rate="1.25">1.25x</button>
                  <button type="button" class="dplayer-speed-btn" data-rate="1.5">1.5x</button>
                  <button type="button" class="dplayer-speed-btn" data-rate="2">2x</button>
                </div>
                <button type="button" id="dplayerPipBtn" class="dplayer-tool-btn hidden" title="画中画 (P)">画中画</button>
              </div>
              <div class="dplayer-tool-group">
                <button type="button" id="dplayerBnsLoginBtn" class="dplayer-tool-btn hidden" title="登录白鸟社账号以播放白鸟社动漫源">白鸟社登录</button>
                <a id="dplayerBnsWebLink" class="dplayer-tool-btn hidden" href="https://bainiaoshe.com/#/anime" target="_blank" rel="noopener noreferrer" title="在白鸟社网页版查看或播放">白鸟社 ↗</a>
                <button type="button" id="dplayerAdFilterBtn" class="dplayer-tool-btn active" title="优先本地极速净化 M3U8 广告切片，失败自动回退服务端">去广告</button>
                <button type="button" id="dplayerDanmakuBtn" class="dplayer-tool-btn" title="开启/关闭弹幕">弹幕</button>
                <button type="button" id="dplayerSkipBtn" class="dplayer-tool-btn" title="设置自动跳过片头/片尾">跳过片头/尾</button>
                <button type="button" id="dplayerDiagBtn" class="dplayer-tool-btn" title="查看播放流诊断信息与重连日志">诊断</button>
                <button type="button" id="dplayerRefreshSrcBtn" class="dplayer-tool-btn" title="重新搜索最新片源">刷新源</button>
                <button type="button" id="dplayerReverseBtn" class="dplayer-tool-btn" title="切换选集正序/倒序">倒序</button>
              </div>
            </div>
            <div id="dplayerSkipPanel" class="dplayer-skip-panel hidden">
              <div class="dplayer-skip-head">
                <span class="dplayer-skip-title">跳过片头 / 片尾</span>
                <div class="dplayer-skip-scope" role="group" aria-label="生效范围">
                  <button type="button" class="dplayer-skip-scope-btn active" data-scope="show">当前剧集</button>
                  <button type="button" class="dplayer-skip-scope-btn" data-scope="global">全局默认</button>
                </div>
                <button type="button" id="dplayerSkipResetBtn" class="dplayer-skip-reset hidden" title="清除当前剧集独立设置，恢复使用全局默认">恢复默认</button>
              </div>
              <div class="dplayer-skip-row">
                <label class="dplayer-skip-toggle">
                  <input type="checkbox" id="dplayerSkipIntroEnable" />
                  <span>自动跳过片头</span>
                </label>
                <div class="dplayer-skip-ctrl">
                  <input type="number" id="dplayerSkipIntroSec" min="0" max="600" step="5" value="90" aria-label="跳过片头秒数" />
                  <span class="dplayer-skip-unit">秒</span>
                  <button type="button" class="dplayer-skip-preset" data-target="intro" data-sec="60">60s</button>
                  <button type="button" class="dplayer-skip-preset" data-target="intro" data-sec="85">85s</button>
                  <button type="button" class="dplayer-skip-preset" data-target="intro" data-sec="90">90s</button>
                  <button type="button" id="dplayerSkipIntroHereBtn" class="dplayer-skip-here" title="将当前播放位置设为片头时长">设为当前时间</button>
                </div>
              </div>
              <div class="dplayer-skip-row">
                <label class="dplayer-skip-toggle">
                  <input type="checkbox" id="dplayerSkipOutroEnable" />
                  <span>自动跳过片尾</span>
                </label>
                <div class="dplayer-skip-ctrl">
                  <input type="number" id="dplayerSkipOutroSec" min="0" max="600" step="5" value="90" aria-label="跳过片尾秒数" />
                  <span class="dplayer-skip-unit">秒</span>
                  <button type="button" class="dplayer-skip-preset" data-target="outro" data-sec="60">60s</button>
                  <button type="button" class="dplayer-skip-preset" data-target="outro" data-sec="90">90s</button>
                  <button type="button" class="dplayer-skip-preset" data-target="outro" data-sec="120">120s</button>
                  <button type="button" id="dplayerSkipOutroHereBtn" class="dplayer-skip-here" title="将当前剩余时长设为片尾时长">设为剩余时间</button>
                </div>
              </div>
            </div>
            <div id="dplayerSeasonsRow" class="dplayer-row hidden">
              <span class="dplayer-label">
                季数
                <em id="dplayerSeasonCount" class="dplayer-label-sub"></em>
              </span>
              <div id="dplayerSeasons" class="dplayer-seasons"></div>
            </div>
            <div class="dplayer-row dplayer-sources-row">
              <div class="dplayer-sources-head">
                <span class="dplayer-label">
                  线路
                  <em id="dplayerSrcCount" class="dplayer-label-sub"></em>
                </span>
                <div class="dplayer-sources-head-actions">
                  <button type="button" id="dplayerKeywordBtn" class="dplayer-sources-toggle" title="用更简短的片名或别名重新搜源">换词搜源</button>
                  <button type="button" id="dplayerSourcesToggleBtn" class="dplayer-sources-toggle hidden">展开全部 ▾</button>
                </div>
              </div>
              <form id="dplayerCustomKwForm" class="dplayer-kw-form hidden">
                <input id="dplayerCustomKwInput" type="text" maxlength="100" placeholder="输入简化片名或别名重新搜源…" autocomplete="off" />
                <button type="submit" class="primary">搜源</button>
                <button type="button" id="dplayerCustomKwCancel" class="ghost-btn">取消</button>
              </form>
              <div id="dplayerSources" class="dplayer-sources"></div>
            </div>

            <div class="dplayer-row">
              <span class="dplayer-label">
                选集
                <em id="dplayerEpCount" class="dplayer-label-sub"></em>
              </span>
              <div class="dplayer-eps-wrap">
                <div id="dplayerEpChunks" class="dplayer-ep-chunks hidden"></div>
                <div id="dplayerEps" class="dplayer-eps"></div>
              </div>
            </div>

            <div id="dplayerEpSynopsis" class="dplayer-ep-synopsis hidden">
              <div id="dplayerEpSynopsisHead" class="dplayer-ep-synopsis-head"></div>
              <div id="dplayerEpSynopsisBody" class="dplayer-ep-synopsis-body"></div>
            </div>

            <div id="dplayerTip" class="dplayer-tip"></div>
          </div>
        </div>

        <div class="detail-section">
          <div class="detail-section-head">
            <h3>剧情简介</h3>
            <button type="button" id="detailEnrichBtn" class="ghost-btn">
              <svg class="ico" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
              <span>重新拉取简介/封面</span>
            </button>
          </div>
          <p id="detailSummary" class="detail-summary"></p>
        </div>

        <div id="detailNoteSection" class="detail-section">
          <div class="detail-section-head">
            <h3>我的短评 / 备注</h3>
            <button type="button" id="detailNoteEditBtn" class="ghost-btn">
              <svg class="ico" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              <span>编辑短评</span>
            </button>
          </div>
          <div id="detailNote" class="detail-note-box" title="点击编辑短评"></div>
          <div id="detailNoteEditor" class="detail-note-editor hidden">
            <textarea id="detailNoteInput" rows="3" placeholder="记录观感、推荐理由或进度备注..."></textarea>
            <div class="detail-note-actions">
              <span class="detail-note-hint">Ctrl+Enter 保存 · Esc 取消</span>
              <div style="display:flex;gap:8px;">
                <button type="button" id="detailNoteCancelBtn" class="ghost-btn">取消</button>
                <button type="button" id="detailNoteSaveBtn" class="primary">保存短评</button>
              </div>
            </div>
          </div>
        </div>

        <div id="detailHistorySection" class="detail-section hidden">
          <div class="detail-section-head">
            <h3>观看历程</h3>
            <div style="display:flex;gap:6px;">
              <button type="button" id="detailRewatchBtn" class="ghost-btn" style="font-size:12px;padding:4px 10px;">开始重看</button>
              <button type="button" id="detailMemoryBtn" class="ghost-btn" style="font-size:12px;padding:4px 10px;">补录往事</button>
            </div>
          </div>
          <div id="detailHistoryTimeline" class="history-timeline"></div>
        </div>

        <div id="detailSeriesSection" class="detail-section series-section hidden">
          <div class="detail-section-head">
            <h3>系列关系</h3>
          </div>
          <div id="detailSeriesBody"></div>
        </div>

        <div class="detail-footer">
          <a id="detailExtLink" class="ext-link hidden" target="_blank" rel="noopener noreferrer">查看外部条目 ↗</a>
          <div id="detailResumeHint" class="detail-resume-hint hidden">
            <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>
            </svg>
            <span id="detailResumeText"></span>
          </div>
          <div style="display:flex;gap:8px;margin-left:auto;flex-wrap:wrap;">
            <button type="button" id="detailPlayNowBtn" class="primary hidden">
              <svg class="ico" viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20" fill="currentColor" stroke="none"/></svg>
              <span>立即播放</span>
            </button>
            <button type="button" id="detailCollectWantBtn" class="primary hidden">+ 加入我的想看</button>
            <button type="button" id="detailCollectWatchBtn" class="hidden">+ 加入正在追</button>
            <button type="button" id="detailGoSavedBtn" class="hidden">✓ 已在我的清单 · 去查看</button>
            <button type="button" id="detailEditBtn">编辑条目</button>
            <button type="button" id="detailCloseBtn">关闭</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 新增 / 编辑弹窗 -->
  <div id="modalBackdrop" class="modal-backdrop hidden">
    <div class="modal">
      <div class="modal-header">
        <h2 id="modalTitle">新增条目</h2>
        <button type="button" id="closeModalX" class="ghost-btn" aria-label="关闭">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <form id="animeForm">
        <input id="itemId" type="hidden" />
        <input id="fBgmId" type="hidden" />
        <input id="fBgmScore" type="hidden" />
        <input id="fBgmRank" type="hidden" />
        <input id="fDoubanId" type="hidden" />
        <input id="fDoubanScore" type="hidden" />
        <input id="fTmdbId" type="hidden" />
        <input id="fTmdbType" type="hidden" />
        <input id="fTmdbScore" type="hidden" />
        <div class="form-grid">
          <div class="form-field full">
            <label for="fTitle">名称 *</label>
            <div class="title-search-row">
              <input id="fTitle" type="text" required placeholder="输入番名或影视片名" />
              <select id="metaSearchSource" title="搜索元数据来源" style="width:auto;flex:0 0 auto;">
                <option value="auto">自动</option>
                <option value="tmdb">TMDB</option>
                <option value="bgm">Bangumi</option>
              </select>
              <button type="button" id="bgmSearchBtn">搜索填充</button>
            </div>
            <div id="bgmResults" class="bgm-results hidden"></div>
          </div>
          <div class="form-field">
            <label for="fMediaType">分类频道</label>
            <select id="fMediaType">
              <option value="anime">动漫</option>
              <option value="movie">电影</option>
              <option value="tv">电视剧</option>
              <option value="short">短剧</option>
            </select>
          </div>
          <div class="form-field">
            <label for="fStatus">状态</label>
            <select id="fStatus">
              <option value="想看">想看</option>
              <option value="在追">在追</option>
              <option value="已看完">已看完</option>
              <option value="搁置">搁置</option>
            </select>
          </div>
          <div class="form-field">
            <label for="fWatched">已看集数</label>
            <input id="fWatched" type="number" min="0" max="9999" value="0" />
          </div>
          <div class="form-field">
            <label for="fTotal">总集数（电影填 1，待定填 0）</label>
            <input id="fTotal" type="number" min="0" max="9999" value="12" />
          </div>
          <div class="form-field">
            <label for="fRating">我的评分（1-10，可留空）</label>
            <input id="fRating" type="number" min="1" max="10" step="0.5" placeholder="例如：9" />
          </div>
          <div class="form-field">
            <label for="fAirDate">首播 / 上映日期</label>
            <input id="fAirDate" type="text" placeholder="2026-11-20" />
          </div>
          <div class="form-field full">
            <label for="fTags">风格标签（逗号分隔）</label>
            <input id="fTags" type="text" placeholder="校园日常, 恋爱喜剧" />
          </div>
          <div class="form-field">
            <label for="fStudio">动画制作 / 出品方</label>
            <input id="fStudio" type="text" placeholder="A-1 Pictures" />
          </div>
          <div class="form-field">
            <label for="fOrigTitle">原名</label>
            <input id="fOrigTitle" type="text" placeholder="日文 / 英文原名" />
          </div>
          <div class="form-field">
            <label for="fDirectors">导演（可选）</label>
            <input id="fDirectors" type="text" placeholder="导演姓名" />
          </div>
          <div class="form-field">
            <label for="fActors">主演（可选）</label>
            <input id="fActors" type="text" placeholder="主演1 / 主演2" />
          </div>
          <div class="form-field full">
            <label for="fCover">封面图 URL（可选）</label>
            <input id="fCover" type="url" placeholder="https://..." />
          </div>
          <div class="form-field full">
            <label for="fSummary">剧情简介（可选）</label>
            <textarea id="fSummary" rows="3" placeholder="剧情介绍..."></textarea>
          </div>
          <div class="form-field full">
            <label for="fNote">我的短评 / 备注</label>
            <textarea id="fNote" rows="2" placeholder="记录观感、推荐理由或观看进度备注..."></textarea>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" id="cancelModalBtn">取消</button>
          <button type="submit" id="saveModalBtn" class="primary">保存</button>
        </div>
      </form>
    </div>
  </div>

  <!-- 登录 / 注册弹窗 -->
  <div id="authBackdrop" class="modal-backdrop hidden">
    <div id="authModal" class="modal auth-modal">
      <div class="modal-header">
        <h2>账号登录与注册</h2>
        <button type="button" id="closeAuthX" class="ghost-btn" aria-label="关闭">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="auth-tabs" role="tablist">
        <button type="button" id="tabLoginBtn" class="auth-tab active" data-auth-tab="login">登录</button>
        <button type="button" id="tabRegisterBtn" class="auth-tab" data-auth-tab="register">注册账号</button>
      </div>

      <form id="loginForm" class="login-form">
        <div>
          <label class="field-label" for="loginUsername">用户名</label>
          <input id="loginUsername" type="text" placeholder="用户名（管理员填 admin）" autocomplete="username" />
        </div>
        <div>
          <label class="field-label" for="loginPassword">密码</label>
          <div class="pw-field">
            <input id="loginPassword" type="password" placeholder="请输入密码" autocomplete="current-password" required />
            <button type="button" id="pwToggleBtn" class="pw-toggle" title="显示/隐藏密码" aria-label="显示或隐藏密码">
              <svg class="ico" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
          </div>
        </div>
        <button type="submit" id="loginSubmitBtn" class="primary">登录进入</button>
        <div id="loginError" class="error-msg"></div>
      </form>

      <form id="registerForm" class="login-form hidden">
        <div id="regModeBanner" class="auth-hint"></div>
        <div id="regInviteWrap">
          <label class="field-label" for="regInviteCode">邀请码 *</label>
          <input id="regInviteCode" type="text" placeholder="请输入管理员提供的邀请码（如 TV-XXXX-XXXX）" autocomplete="off" />
        </div>
        <div>
          <label class="field-label" for="regUsername">用户名 *</label>
          <input id="regUsername" type="text" placeholder="2-24 位中英文、数字、_ 或 -" autocomplete="username" required />
        </div>
        <div>
          <label class="field-label" for="regPassword">密码 *</label>
          <input id="regPassword" type="password" placeholder="至少 6 位密码" autocomplete="new-password" required />
        </div>
        <div>
          <label class="field-label" for="regPasswordConfirm">确认密码 *</label>
          <input id="regPasswordConfirm" type="password" placeholder="再次输入密码" autocomplete="new-password" required />
        </div>
        <button type="submit" id="regSubmitBtn" class="primary">注册并进入</button>
        <div id="regError" class="error-msg"></div>
      </form>
    </div>
  </div>

  <!-- 管理员后台弹窗 -->
  <div id="adminBackdrop" class="modal-backdrop hidden">
    <div id="adminModal" class="modal admin-modal">
      <div class="modal-header">
        <h2>管理后台 · 站点配置与运维</h2>
        <div class="admin-head-actions">
          <button type="button" id="adminRefreshBtn" class="ghost-btn" title="刷新后台数据" aria-label="刷新后台数据">
            <svg class="ico" viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
          <button type="button" id="closeAdminX" class="ghost-btn" aria-label="关闭">
            <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>

      <div id="adminMainTabs" class="admin-main-tabs" role="tablist">
        <button type="button" class="admin-main-tab active" data-admin-tab="overview">概览与系统</button>
        <button type="button" class="admin-main-tab" data-admin-tab="sources">采集源与 TMDB</button>
        <button type="button" class="admin-main-tab" data-admin-tab="users">用户与邀请码</button>
        <button type="button" class="admin-main-tab" data-admin-tab="security">安全与密码</button>
      </div>

      <div id="adminPaneOverview" class="admin-main-pane">
        <div id="adminKpiGrid" class="admin-kpi-grid"></div>

        <div class="admin-section">
          <div class="admin-section-title">
            <span>注册权限模式</span>
            <span class="admin-section-sub">实时生效</span>
          </div>
          <div id="regModeSwitcher" class="mode-switcher">
            <button type="button" class="mode-pill" data-mode="invite">
              <span>仅邀请码注册</span>
              <small>需输入有效邀请码</small>
            </button>
            <button type="button" class="mode-pill" data-mode="open">
              <span>开放自由注册</span>
              <small>访客可直接注册</small>
            </button>
            <button type="button" class="mode-pill" data-mode="closed">
              <span>关闭注册</span>
              <small>暂停新账号加入</small>
            </button>
          </div>
        </div>

        <div class="admin-section">
          <div class="admin-section-title">
            <span>缓存与运维工具</span>
            <span id="adminCacheHint" class="admin-section-sub">可按模块刷新服务端 KV 缓存</span>
          </div>
          <div class="admin-cache-actions">
            <button type="button" id="adminClearPlayCacheBtn">清理搜源缓存</button>
            <button type="button" id="adminClearDiscoverCacheBtn">清理榜单与排行缓存</button>
            <button type="button" id="adminClearAllCacheBtn" class="primary">清理全部服务端缓存</button>
          </div>
        </div>
      </div>

      <div id="adminPaneSources" class="admin-main-pane hidden">
        <div class="admin-section">
          <div class="admin-section-title">
            <span>播放采集源与订阅</span>
            <div class="admin-src-head-actions">
              <span id="adminSourcesCount" class="admin-section-sub">0/0 启用</span>
              <button type="button" id="adminTestSourcesBtn">一键测速</button>
              <button type="button" id="adminTestDisableSourcesBtn" title="检测全部启用采集源并自动停用失效源">体检并停用失效源</button>
              <button type="button" id="adminResetSourcesBtn" title="恢复内置源默认开关状态（保留自定义源）">重置开关</button>
            </div>
          </div>
          <div id="adminSourcesTabs" class="admin-sources-tabs" role="tablist">
            <button type="button" class="admin-sources-tab active" data-src-tab="list">采集源列表</button>
            <button type="button" class="admin-sources-tab" data-src-tab="add">添加 / JSON导入</button>
            <button type="button" class="admin-sources-tab" data-src-tab="subs">订阅源同步</button>
          </div>
          <div id="adminSourcesPaneList">
            <div class="admin-filter-row">
              <input id="adminSourcesFilterInput" type="search" placeholder="筛选源名称 / Key / 接口域名..." autocomplete="off" />
              <select id="adminSourcesFilterMode" aria-label="采集源筛选">
                <option value="all">全部来源</option>
                <option value="enabled">仅看启用</option>
                <option value="custom">仅自定义</option>
              </select>
            </div>
            <div id="adminSourcesList" class="admin-list admin-sources-list"></div>
          </div>
          <div id="adminSourcesPaneAdd" class="hidden">
            <form id="adminAddSourceForm" class="admin-src-form">
              <input id="adminSrcNameInput" type="text" placeholder="名称（如：精选源）" maxlength="40" required />
              <input id="adminSrcApiInput" type="url" placeholder="MacCMS JSON 接口地址（https://.../api.php/provide/vod/）" maxlength="500" required />
              <label class="admin-src-check">
                <input id="adminSrcCdnCheck" type="checkbox" />
                <span>海内外双通</span>
              </label>
              <button type="submit" id="adminAddSourceBtn" class="primary">添加采集源</button>
            </form>
            <form id="adminImportSourcesForm" class="admin-src-import">
              <textarea id="adminImportJsonInput" rows="3" placeholder='支持粘贴 JSON 数组（兼容 KVideo 格式），例：[{"id":"my_src","name":"我的源","baseUrl":"https://example.com/api.php/provide/vod/"}]'></textarea>
              <div class="admin-src-import-foot">
                <span class="tmdb-config-hint" style="margin:0;">自动去重并跳过成人分组源；最多保留 50 条自定义源，搜索并发上限 30 条。</span>
                <button type="submit" id="adminImportSourcesBtn">批量导入 JSON</button>
              </div>
            </form>
          </div>
          <div id="adminSourcesPaneSubs" class="hidden">
            <form id="adminAddSubForm" class="admin-src-sub-form">
              <input id="adminSubNameInput" type="text" placeholder="订阅名称（如：每日更新源）" maxlength="40" required />
              <input id="adminSubUrlInput" type="url" placeholder="远程 JSON 订阅链接（https://...）" maxlength="500" required />
              <button type="submit" id="adminAddSubBtn" class="primary">添加并同步</button>
            </form>
            <div id="adminSubList" class="admin-list"></div>
          </div>
        </div>

        <div class="admin-section">
          <div class="admin-section-title">
            <span>元数据与 TMDB 接口</span>
            <span id="adminTmdbStatus" class="admin-section-sub">未配置</span>
          </div>
          <div id="tmdbModeSwitcher" class="mode-switcher">
            <button type="button" class="mode-pill" data-tmdb-mode="tmdb">
              <span>TMDB 优先</span>
              <small>三频道全走 TMDB</small>
            </button>
            <button type="button" class="mode-pill" data-tmdb-mode="hybrid">
              <span>混合模式</span>
              <small>影视用 TMDB / 动漫用 BGM</small>
            </button>
            <button type="button" class="mode-pill" data-tmdb-mode="bgm">
              <span>仅 Bangumi</span>
              <small>停用 TMDB 榜单与搜索</small>
            </button>
          </div>
          <form id="adminTmdbForm" class="tmdb-config-row">
            <input id="adminTmdbKeyInput" type="password" placeholder="粘贴 TMDB v3 API Key 或 v4 Read Access Token（留空保持不变）" autocomplete="off" />
            <button type="button" id="testTmdbBtn">测试连通</button>
            <button type="submit" id="saveTmdbBtn" class="primary">保存密钥</button>
            <button type="button" id="clearTmdbBtn" class="danger hidden">清除密钥</button>
          </form>
          <div class="tmdb-config-hint">自动识别 v3 API Key 与 v4 Bearer Token；若已在 Cloudflare 配置 Secret <code>TMDB_API_KEY</code>，则优先使用环境变量。</div>
        </div>
      </div>

      <div id="adminPaneUsers" class="admin-main-pane hidden">
        <div class="admin-section">
          <div class="admin-section-title">
            <span>邀请码管理</span>
            <div class="admin-src-head-actions">
              <span id="adminInviteCount" class="admin-section-sub">0 个</span>
              <button type="button" id="adminClearExhaustedInvitesBtn">清理已用完</button>
            </div>
          </div>
          <form id="createInviteForm" class="invite-create-row">
            <input id="inviteNoteInput" type="text" placeholder="备注（如：给朋友）" maxlength="60" />
            <select id="inviteMaxUsesSelect" title="可用次数">
              <option value="1">1 次</option>
              <option value="5">5 次</option>
              <option value="10">10 次</option>
              <option value="0">不限次</option>
            </select>
            <input id="inviteCustomCodeInput" type="text" placeholder="自定义码（留空自动生成）" maxlength="32" />
            <button type="submit" id="createInviteBtn" class="primary">生成邀请码</button>
          </form>
          <div id="adminInviteList" class="admin-list"></div>
        </div>

        <div class="admin-section">
          <div class="admin-section-title">
            <span>已注册用户</span>
            <span id="adminUserCount" class="admin-section-sub">0 人</span>
          </div>
          <form id="adminCreateUserForm" class="admin-create-user-form">
            <input id="adminCreateUsernameInput" type="text" placeholder="新建用户名（2-24位字母数字下划线）" maxlength="24" autocomplete="off" required />
            <input id="adminCreatePasswordInput" type="password" placeholder="初始密码（6-72位）" maxlength="72" autocomplete="new-password" required />
            <button type="submit" id="adminCreateUserBtn" class="primary">新建用户</button>
          </form>
          <div class="admin-filter-row">
            <input id="adminUserSearchInput" type="search" placeholder="按用户名或邀请码筛选..." autocomplete="off" />
            <select id="adminUserStatusFilter" aria-label="用户状态筛选">
              <option value="all">全部状态</option>
              <option value="active">正常</option>
              <option value="disabled">已禁用</option>
            </select>
          </div>
          <div id="adminUserList" class="admin-list"></div>
        </div>
      </div>

      <div id="adminPaneSecurity" class="admin-main-pane hidden">
        <div class="admin-section">
          <div class="admin-section-title">
            <span>管理员登录密码（admin）</span>
            <span id="adminPwModeBadge" class="admin-section-sub">当前：默认环境变量密码</span>
          </div>
          <form id="adminPasswordForm" class="admin-pw-form">
            <div>
              <label class="field-label" for="adminCurPwInput">当前密码</label>
              <input id="adminCurPwInput" type="password" autocomplete="current-password" placeholder="输入当前管理员密码" required />
            </div>
            <div>
              <label class="field-label" for="adminNewPwInput">新密码（6-72 位）</label>
              <input id="adminNewPwInput" type="password" autocomplete="new-password" minlength="6" maxlength="72" placeholder="输入新密码（建议包含字母与数字）" required />
            </div>
            <div>
              <label class="field-label" for="adminConfirmPwInput">确认新密码</label>
              <input id="adminConfirmPwInput" type="password" autocomplete="new-password" minlength="6" maxlength="72" placeholder="再次输入新密码" required />
            </div>
            <div class="admin-pw-foot">
              <label class="admin-src-check">
                <input id="adminShowPwCheck" type="checkbox" />
                <span>显示密码</span>
              </label>
              <span id="adminPwStrength" class="admin-pw-strength">强度：未填写</span>
            </div>
            <div id="adminPwError" class="login-error"></div>
            <div class="admin-cache-actions">
              <button type="submit" id="adminSavePwBtn" class="primary">更新管理员密码</button>
              <button type="button" id="adminResetDefaultPwBtn" class="danger hidden">恢复默认环境变量密码</button>
            </div>
          </form>
          <div class="admin-security-note">
            新密码经 PBKDF2-SHA256 独立加盐哈希后持久化保存；修改或重置后将立即轮换管理员会话版本（<code>sv</code>），其他已登录管理员设备会自动失效并需重新验证。若需兜底，仍可通过「恢复默认环境变量密码」切回 Cloudflare Secret（<code>ACCESS_PASSWORD</code>）。
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 登录用户（含管理员与普通用户）修改密码弹窗 -->
  <div id="changePwBackdrop" class="modal-backdrop hidden">
    <div class="modal auth-modal">
      <div class="modal-header">
        <h2>修改登录密码</h2>
        <button type="button" id="closeChangePwX" class="ghost-btn" aria-label="关闭">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <form id="changePwForm" class="login-form">
        <div>
          <label class="field-label" for="curPwInput">当前密码</label>
          <input id="curPwInput" type="password" autocomplete="current-password" required />
        </div>
        <div>
          <label class="field-label" for="newPwInput">新密码（至少 6 位）</label>
          <input id="newPwInput" type="password" autocomplete="new-password" required />
        </div>
        <div>
          <label class="field-label" for="newPwConfirmInput">确认新密码</label>
          <input id="newPwConfirmInput" type="password" autocomplete="new-password" required />
        </div>
        <div class="modal-actions">
          <button type="button" id="cancelChangePwBtn">取消</button>
          <button type="submit" id="saveChangePwBtn" class="primary">保存新密码</button>
        </div>
        <div id="changePwError" class="error-msg"></div>
      </form>
    </div>
  </div>

  <!-- 年度回顾 / 统计 / AI 口味画像弹窗 -->
  <div id="annualReviewBackdrop" class="modal-backdrop hidden">
    <div class="modal annual-review-modal">
      <div class="modal-header">
        <h2>统计 · AI 画像 · 年度海报</h2>
        <div style="display:flex;gap:8px;align-items:center;">
          <select id="annualReviewYear" class="review-year-picker"></select>
          <button type="button" id="closeAnnualReviewX" class="ghost-btn" aria-label="关闭">
            <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>
      <div id="reviewTabs" class="review-tabs">
        <button type="button" class="review-tab-btn active" data-review-tab="stats">数据统计</button>
        <button type="button" class="review-tab-btn" data-review-tab="ai">AI 口味画像</button>
        <button type="button" class="review-tab-btn" data-review-tab="collage">4×3 年度海报</button>
      </div>
      <div id="annualReviewBody" class="review-page"></div>
    </div>
  </div>

  <!-- 同步 Bangumi 收藏弹窗 -->
  <div id="bgmSyncBackdrop" class="modal-backdrop hidden">
    <div class="modal auth-modal">
      <div class="modal-header">
        <h2>同步 Bangumi 收藏</h2>
        <button type="button" id="closeBgmSyncX" class="ghost-btn" aria-label="关闭">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <form id="bgmSyncForm" class="login-form">
        <div>
          <label class="field-label" for="bgmSyncUserInput">Bangumi 用户名 ID</label>
          <input id="bgmSyncUserInput" type="text" placeholder="例如 sai（填 bgm.tv/user/<这里>）" required />
          <div class="sync-hint">公开收藏无需密码；填写个人主页 URL 中的用户名 ID，而非显示昵称。</div>
        </div>
        <div>
          <label class="field-label" for="bgmSyncTokenInput">Access Token（可选，不保存）</label>
          <input id="bgmSyncTokenInput" type="password" placeholder="仅用于同步仅自己可见的私密收藏" autocomplete="off" />
        </div>
        <div>
          <label class="field-label">同步范围</label>
          <div class="sync-check-row">
            <label><input id="bgmSyncAnimeChk" type="checkbox" checked /> 动画 (Anime)</label>
            <label><input id="bgmSyncRealChk" type="checkbox" checked /> 三次元影视 (Real)</label>
            <label><input id="bgmSyncDropChk" type="checkbox" /> 含已抛弃（归入搁置）</label>
          </div>
        </div>
        <div>
          <label class="field-label" for="bgmSyncModeSelect">冲突合并策略</label>
          <select id="bgmSyncModeSelect">
            <option value="merge">智能合并（补全缺失资料、进度取较大值）</option>
            <option value="overwrite">覆盖进度（以 Bangumi 的状态/集数/评分为准）</option>
          </select>
        </div>
        <div id="bgmSyncResult" class="sync-result-box hidden"></div>
        <div class="modal-actions">
          <button type="button" id="cancelBgmSyncBtn">关闭</button>
          <button type="submit" id="bgmSyncSubmitBtn" class="primary">开始同步</button>
        </div>
      </form>
    </div>
  </div>

  <!-- 追番放送日历弹窗 -->
  <div id="calendarBackdrop" class="modal-backdrop hidden">
    <div class="modal calendar-modal">
      <div class="modal-header">
        <h2>追番放送日历</h2>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <button type="button" id="calendarOnlyMineBtn" class="ghost-btn hidden">仅看我在追</button>
          <button type="button" id="copyIcsBtn" class="ghost-btn hidden">复制 .ics 订阅</button>
          <button type="button" id="closeCalendarX" class="ghost-btn" aria-label="关闭">
            <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>
      <div id="calendarDayTabs" class="cal-day-tabs"></div>
      <div id="calendarGrid" class="cal-grid"></div>
    </div>
  </div>

  <!-- 媒体服自动打卡与日历订阅配置弹窗 -->
  <div id="webhookBackdrop" class="modal-backdrop hidden">
    <div class="modal webhook-modal">
      <div class="modal-header">
        <h2>媒体服自动打卡 & 订阅</h2>
        <button type="button" id="closeWebhookX" class="ghost-btn" aria-label="关闭">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="wh-section">
        <label class="field-label">Emby Webhook URL（填进 Emby 控制台 → 通知 → Webhooks）</label>
        <div class="wh-url-row">
          <input id="whEmbyUrlInput" type="text" readonly />
          <button type="button" class="wh-copy-btn" data-copy-target="whEmbyUrlInput">复制</button>
        </div>
        <label class="field-label">Jellyfin Webhook URL（Webhook 插件 → Generic / JSON）</label>
        <div class="wh-url-row">
          <input id="whJellyfinUrlInput" type="text" readonly />
          <button type="button" class="wh-copy-btn" data-copy-target="whJellyfinUrlInput">复制</button>
        </div>
        <label class="field-label">Plex Webhook URL（Settings → Webhooks）</label>
        <div class="wh-url-row">
          <input id="whPlexUrlInput" type="text" readonly />
          <button type="button" class="wh-copy-btn" data-copy-target="whPlexUrlInput">复制</button>
        </div>
        <div class="sync-check-row" style="margin-top:4px;">
          <label><input id="webhookAutoAddChk" type="checkbox" /> 播放完未在片单中的影视时自动新增入库</label>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:2px;">
          <button type="button" id="testWebhookBtn" class="primary">测试 Webhook 连通</button>
          <button type="button" id="rotateWebhookBtn">重置 Webhook 密钥</button>
        </div>
      </div>
      <div class="wh-section">
        <label class="field-label">iCalendar (.ics) 追番日历订阅（苹果日历 / 滴答清单 / Google 日历）</label>
        <div class="wh-url-row">
          <input id="whIcsUrlInput" type="text" readonly />
          <button type="button" class="wh-copy-btn" data-copy-target="whIcsUrlInput">复制</button>
          <button type="button" id="rotateIcsBtn">重置</button>
        </div>
      </div>
      <div class="wh-section">
        <label class="field-label">REST API v1 & Streamable HTTP MCP Server 接入点</label>
        <div class="wh-url-row">
          <input id="whMcpUrlInput" type="text" readonly />
          <button type="button" class="wh-copy-btn" data-copy-target="whMcpUrlInput">复制</button>
        </div>
        <div class="wh-url-row">
          <input id="whApiTokenInput" type="text" readonly />
          <button type="button" class="wh-copy-btn" data-copy-target="whApiTokenInput">复制 Token</button>
          <button type="button" id="rotateApiTokenBtn">重置</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="whMcpSnippetBtn">复制 MCP 客户端配置 JSON</button>
        </div>
      </div>
      <div>
        <label class="field-label">最近打卡记录</label>
        <div id="webhookLogsList" class="wh-logs"></div>
      </div>
    </div>
  </div>

  <!-- 白鸟社动漫源登录与绑定弹窗（预留登录界面） -->
  <div id="bnsBackdrop" class="modal-backdrop hidden">
    <div id="bnsModal" class="modal bns-modal">
      <div class="modal-header">
        <h2>白鸟社动漫源 · 账号登录</h2>
        <button type="button" id="closeBnsX" class="ghost-btn" aria-label="关闭">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>

      <div id="bnsConnectedBox" class="bns-status-card hidden">
        <div class="bns-status-row">
          <div>
            <div class="bns-status-title">
              <span class="bns-online-dot"></span>
              <span id="bnsConnectedName">已连接白鸟社账号</span>
            </div>
            <div id="bnsConnectedMeta" class="bns-status-meta"></div>
          </div>
          <div class="bns-status-actions">
            <a class="dplayer-tool-btn" href="https://bainiaoshe.com/#/anime" target="_blank" rel="noopener noreferrer">打开白鸟社 ↗</a>
            <button type="button" id="bnsLogoutBtn" class="ghost-btn danger">退出登录</button>
          </div>
        </div>
      </div>

      <div class="auth-tabs" role="tablist">
        <button type="button" id="bnsTabPassword" class="auth-tab active" data-bns-tab="password">账号密码登录</button>
        <button type="button" id="bnsTabManual" class="auth-tab" data-bns-tab="manual">Token / Cookie 绑定</button>
      </div>

      <form id="bnsLoginForm" class="login-form">
        <div>
          <label class="field-label" for="bnsAccountInput">白鸟社邮箱或账号 *</label>
          <input id="bnsAccountInput" type="text" placeholder="请输入白鸟社注册邮箱或账号" autocomplete="username" required />
        </div>
        <div>
          <label class="field-label" for="bnsPasswordInput">登录密码 *</label>
          <input id="bnsPasswordInput" type="password" placeholder="请输入白鸟社登录密码" autocomplete="current-password" required />
        </div>
        <div id="bnsEmailCodeWrap" class="hidden">
          <label class="field-label" for="bnsEmailCodeInput">邮箱验证码（新设备验证）</label>
          <input id="bnsEmailCodeInput" type="text" placeholder="请输入邮箱收到的验证码" autocomplete="one-time-code" />
        </div>
        <div id="bnsSliderBox" class="bns-slider-box">
          <div class="bns-slider-head">
            <span>安全验证：请向右拖动滑块完成拼图</span>
            <button type="button" id="bnsRefreshCaptchaBtn" class="ghost-btn" style="padding:2px 8px;font-size:12px;">换一张</button>
          </div>
          <div id="bnsPuzzleStage" class="bns-puzzle-stage">
            <img id="bnsPuzzleBg" class="bns-puzzle-bg hidden" alt="拼图背景" />
            <img id="bnsPuzzlePiece" class="bns-puzzle-piece hidden" alt="滑块拼图" />
            <div id="bnsPuzzleLoading" class="bns-puzzle-loading">正在加载拼图…</div>
          </div>
          <div id="bnsSliderTrack" class="bns-slider-track">
            <div id="bnsSliderFill" class="bns-slider-fill"></div>
            <span id="bnsSliderHint" class="bns-slider-hint">向右拖动滑块拼合</span>
            <button type="button" id="bnsSliderThumb" class="bns-slider-thumb" aria-label="拖动拼图滑块">⇥</button>
          </div>
        </div>
        <button type="submit" id="bnsLoginSubmitBtn" class="primary">登录并绑定白鸟社</button>
        <div id="bnsLoginError" class="error-msg"></div>
      </form>

      <form id="bnsManualForm" class="login-form hidden">
        <div class="auth-hint">若已在浏览器登录白鸟社，也可直接填入从请求头或 Cookie 中获取的凭据（仅服务端加密隔离保存于你个人账号名下）。</div>
        <div>
          <label class="field-label" for="bnsTokenInput">Bearer Token（Authorization 去掉 Bearer）</label>
          <textarea id="bnsTokenInput" rows="2" placeholder="可选：粘贴白鸟社 Bearer Token"></textarea>
        </div>
        <div>
          <label class="field-label" for="bnsCookieInput">Cookie（可选，至少填写 Token 或 Cookie 之一）</label>
          <textarea id="bnsCookieInput" rows="2" placeholder="可选：粘贴 Cookie 字符串"></textarea>
        </div>
        <div>
          <label class="field-label" for="bnsLabelInput">备注昵称（可选）</label>
          <input id="bnsLabelInput" type="text" placeholder="如：白鸟社主号" />
        </div>
        <button type="submit" id="bnsManualSubmitBtn" class="primary">保存白鸟社凭据</button>
        <div id="bnsManualError" class="error-msg"></div>
      </form>

      <div class="bns-modal-foot">
        <span>播放源指向白鸟社动漫站，需有效登录态方可解析流媒体。</span>
        <a class="ext-link" href="https://bainiaoshe.com/#/anime" target="_blank" rel="noopener noreferrer">前往白鸟社动漫站 ↗</a>
      </div>
    </div>
  </div>

  <div id="smartImportBackdrop" class="modal-backdrop hidden">
    <div class="modal" style="max-width:520px">
      <div class="modal-head">
        <h3>智能导入中心</h3>
        <button type="button" id="closeSmartImportX" class="icon-btn" aria-label="关闭">
          <svg class="ico" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="auth-hint" style="margin-bottom:10px">自动识别 <b>IPTV 直播源（M3U / TXT 链接）</b>、<b>XMLTV EPG 节目单链接</b> 或 <b>云中TV 片单备份 JSON</b>，一键导入到对应位置。</div>
      <div style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;align-items:center;gap:8px">
          <span style="font-size:12px;color:var(--muted)">识别类型：</span>
          <span id="smartImportBadge" class="smart-import-badge">等待输入</span>
        </div>
        <input id="smartImportNameInput" type="text" placeholder="可选名称（用于直播源备注，如：家里光纤源）" />
        <textarea id="smartImportInput" rows="5" placeholder="粘贴 M3U/TXT 直播源链接、EPG XML 链接，或 JSON 备份内容..."></textarea>
        <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap">
          <label class="secondary-btn" style="cursor:pointer;padding:7px 14px;font-size:13px">
            选择本地文件
            <input id="smartImportFile" type="file" accept=".json,.m3u,.m3u8,.txt,.xml" class="hidden" />
          </label>
          <button type="button" id="smartImportSubmitBtn" class="primary">一键识别并导入</button>
        </div>
        <div id="smartImportError" class="error-msg"></div>
      </div>
    </div>
  </div>

  <button type="button" id="backToTopBtn" class="back-top-btn" title="回到顶部" aria-label="回到顶部">
    <svg class="ico" viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/></svg>
  </button>

  <div id="toast" class="toast hidden"></div>

  <script>window.__BOOTSTRAP__ = ${bootstrapScript};</script>
  <script defer src="/assets/app.js?v=${assetVer}"></script>
</body>
</html>`;
}
