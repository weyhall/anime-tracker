    const STATUS_ORDER = ["全部", "在追", "想看", "已看完", "搁置"];
    const VALID_VIEW_MODES = ["grid", "poster", "compact"];
    const CARD_PALETTES = [
      "linear-gradient(135deg, #6366f1 0%, #38bdf8 100%)",
      "linear-gradient(135deg, #ec4899 0%, #fb923c 100%)",
      "linear-gradient(135deg, #10b981 0%, #2dd4bf 100%)",
      "linear-gradient(135deg, #f59e0b 0%, #fb7185 100%)",
      "linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%)",
      "linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%)"
    ];
    const CHANNEL_CATS = {
      anime: [
        { key: "anime_season", label: "当季新番" },
        { key: "anime_hot", label: "年度热门" },
        { key: "anime_rank", label: "高分口碑" },
        { key: "anime_comedy", label: "喜剧推荐" },
        { key: "anime_movie", label: "剧场版" }
      ],
      movie: [
        { key: "movie_latest", label: "最新热映" },
        { key: "movie_recent", label: "近期热门" },
        { key: "movie_score", label: "高分佳作" },
        { key: "movie_us", label: "欧美大片" },
        { key: "movie_jp", label: "日本电影" }
      ],
      tv: [
        { key: "tv_hot", label: "综合热播" },
        { key: "tv_us", label: "欧美剧" },
        { key: "tv_domestic", label: "国产剧" },
        { key: "tv_jp", label: "日剧" },
        { key: "tv_kr", label: "韩剧" }
      ],
      short: [
        { key: "short_live", label: "真人剧" },
        { key: "short_comic", label: "漫剧" },
        { key: "short_ai", label: "AI剧" }
      ]
    };
    const MEDIA_TYPE_META = {
      anime: { label: "动漫", shortLabel: "番剧", icon: "📺" },
      movie: { label: "电影", shortLabel: "电影", icon: "🎬" },
      tv: { label: "电视剧", shortLabel: "剧集", icon: "🎞️" },
      short: { label: "短剧", shortLabel: "短剧", icon: "📱" }
    };
    function getMediaTypeMeta(mt) {
      return MEDIA_TYPE_META[mt] || MEDIA_TYPE_META.anime;
    }
    function setBoundedCache(map, key, val, maxSize = 60) {
      if (map.has(key)) map.delete(key);
      map.set(key, val);
      while (map.size > maxSize) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
      }
    }

    let allItems = [];
    let currentUser = null;
    let registrationMode = "invite";
    let adminOverviewData = null;
    let adminSourcesState = { version: 0, sources: [], subscriptions: [], updatedAt: "" };
    const adminSourceHealthMap = new Map();
    let adminSourcesActiveTab = "list";
    let adminMainTab = "overview";
    let adminSourcesFilterKw = "";
    let adminSourcesFilterMode = "all";
    let adminUserSearchKw = "";
    let adminUserStatusFilter = "all";
    let activeAuthTab = "login";
    let activeChannel = "anime";
    let activeSubView = "discover";
    let activeDiscoverCol = { anime: "anime_season", movie: "movie_latest", tv: "tv_hot", short: "short_live" };
    let discoverState = {
      anime: { items: [], total: 0, start: 0, loading: false, error: "", col: "", source: "", sourceNote: "", reqSeq: 0, abortCtrl: null },
      movie: { items: [], total: 0, start: 0, loading: false, error: "", col: "", source: "", sourceNote: "", reqSeq: 0, abortCtrl: null },
      tv: { items: [], total: 0, start: 0, loading: false, error: "", col: "", source: "", sourceNote: "", reqSeq: 0, abortCtrl: null },
      short: { items: [], total: 0, start: 0, loading: false, error: "", col: "", source: "", sourceNote: "", reqSeq: 0, abortCtrl: null }
    };
    let rankingState = { items: [], activeUserCount: 0, totalTitles: 0, loading: false, loaded: false, error: "" };
    const discoverCache = new Map();
    const detailCache = new Map();
    let rankingDirtyBypass = false;
    let detailReqSeq = 0;
    let detailSeriesSeq = 0;
    let detailSeasonsList = [];
    let activeSeasonNumber = null;
    let activeRankMode = "all";
    let activeRankType = "all";
    let activeStatus = "全部";
    let activeTag = "";
    let hideSavedInDiscover = false;
    let savedView = "";
    try { savedView = localStorage.getItem("anime_view") || ""; } catch {}
    let viewMode = VALID_VIEW_MODES.includes(savedView) ? savedView : "grid";
    let activeDetailMode = null; // "saved" | "discover"
    let activeDetailId = null;
    let activeDiscoverDetail = null;
    let isEditingDetailNote = false;
    const pendingItemIds = new Set();
    let lastDeletedItem = null;

    const bootView = document.getElementById("bootView");
    const appView = document.getElementById("appView");
    const openAuthBtn = document.getElementById("openAuthBtn");
    const userChip = document.getElementById("userChip");
    const addBtn = document.getElementById("addBtn");
    const moreMenuWrap = document.getElementById("moreMenuWrap");
    const authBackdrop = document.getElementById("authBackdrop");
    const adminBackdrop = document.getElementById("adminBackdrop");
    const changePwBackdrop = document.getElementById("changePwBackdrop");
    const loginForm = document.getElementById("loginForm");
    const loginUsername = document.getElementById("loginUsername");
    const loginPassword = document.getElementById("loginPassword");
    const loginError = document.getElementById("loginError");
    const registerForm = document.getElementById("registerForm");
    const regModeBanner = document.getElementById("regModeBanner");
    const regInviteWrap = document.getElementById("regInviteWrap");
    const regInviteCode = document.getElementById("regInviteCode");
    const regUsername = document.getElementById("regUsername");
    const regPassword = document.getElementById("regPassword");
    const regPasswordConfirm = document.getElementById("regPasswordConfirm");
    const regError = document.getElementById("regError");
    const changePwForm = document.getElementById("changePwForm");
    const changePwError = document.getElementById("changePwError");
    const summaryLine = document.getElementById("summaryLine");
    const addBtnLabel = document.getElementById("addBtnLabel");
    const viewSwitch = document.getElementById("viewSwitch");
    const subViewTabs = document.getElementById("subViewTabs");
    const mineSubTabLabel = document.getElementById("mineSubTabLabel");
    const discoverView = document.getElementById("discoverView");
    const rankingView = document.getElementById("rankingView");
    const iptvView = document.getElementById("iptvView");
    const rankingFilterInput = document.getElementById("rankingFilterInput");
    const rankingList = document.getElementById("rankingList");
    const rankingRefreshBtn = document.getElementById("rankingRefreshBtn");
    const libraryView = document.getElementById("libraryView");
    const discoverCats = document.getElementById("discoverCats");
    const discoverFilterInput = document.getElementById("discoverFilterInput");
    const hideSavedBtn = document.getElementById("hideSavedBtn");
    const discoverNotice = document.getElementById("discoverNotice");
    const discoverGrid = document.getElementById("discoverGrid");
    const discoverMoreWrap = document.getElementById("discoverMoreWrap");
    const discoverMoreBtn = document.getElementById("discoverMoreBtn");
    const statsGrid = document.getElementById("statsGrid");
    const tagFilterBar = document.getElementById("tagFilterBar");
    const cardsGrid = document.getElementById("cardsGrid");
    const searchInput = document.getElementById("searchInput");
    const sortSelect = document.getElementById("sortSelect");
    const randomPickBtn = document.getElementById("randomPickBtn");
    const detailBackdrop = document.getElementById("detailBackdrop");
    const modalBackdrop = document.getElementById("modalBackdrop");
    const annualReviewBackdrop = document.getElementById("annualReviewBackdrop");
    const bgmSyncBackdrop = document.getElementById("bgmSyncBackdrop");
    const calendarBackdrop = document.getElementById("calendarBackdrop");
    const webhookBackdrop = document.getElementById("webhookBackdrop");
    const animeForm = document.getElementById("animeForm");
    const bgmResultsEl = document.getElementById("bgmResults");
    const moreMenu = document.getElementById("moreMenu");
    const toastEl = document.getElementById("toast");
    const backToTopBtn = document.getElementById("backToTopBtn");

    function pickGradient(title) {
      let hash = 0;
      for (let i = 0; i < title.length; i++) {
        hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
      }
      return CARD_PALETTES[hash % CARD_PALETTES.length];
    }

    function escapeHtml(str) {
      return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function debounce(fn, wait = 120) {
      let timer = null;
      return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), wait);
      };
    }

    function buildEmptyState(iconPaths, text, actions = []) {
      const box = document.createElement("div");
      box.className = "empty-state";
      const icWrap = document.createElement("div");
      icWrap.className = "empty-state-icon";
      icWrap.appendChild(createSvgIcon(iconPaths));
      const p = document.createElement("p");
      p.className = "empty-state-text";
      p.textContent = text;
      box.append(icWrap, p);
      if (actions.length > 0) {
        const actRow = document.createElement("div");
        actRow.className = "empty-state-actions";
        for (const a of actions) {
          const btn = document.createElement("button");
          btn.type = "button";
          if (a.primary) btn.className = "primary";
          btn.textContent = a.label;
          btn.addEventListener("click", a.onClick);
          actRow.appendChild(btn);
        }
        box.appendChild(actRow);
      }
      return box;
    }

    function createSvgIcon(paths) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "ico");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.innerHTML = paths;
      return svg;
    }

    function isSafeHttpUrl(u) {
      return typeof u === "string" && /^https?:\/\/\S+$/i.test(u);
    }

    function toDisplayCover(u) {
      if (!isSafeHttpUrl(u)) return "";
      if (/^https?:\/\/(img\d+\.doubanio\.com|lain\.bgm\.tv|image\.tmdb\.org)\//i.test(u)) {
        return "/api/img?u=" + encodeURIComponent(u);
      }
      return u;
    }

    function attachSmoothImg(img, src, alt, eager = false, onErr = null) {
      img.classList.add("img-fade");
      img.decoding = "async";
      img.loading = eager ? "eager" : "lazy";
      if (eager) img.fetchPriority = "high";
      img.referrerPolicy = "no-referrer";
      img.alt = alt || "";
      img.addEventListener("load", () => img.classList.add("loaded"));
      if (typeof onErr === "function") {
        img.addEventListener("error", onErr);
      }
      img.src = src;
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add("loaded");
      }
    }

    function getItemMediaType(item) {
      return item.mediaType === "movie" || item.mediaType === "tv" || item.mediaType === "short" ? item.mediaType : "anime";
    }

    function isMovieSingleItem(item) {
      return getItemMediaType(item) === "movie" && Number(item.total || 0) <= 1;
    }

    function isItemDone(item) {
      const total = Number(item.total || 0);
      const watched = Number(item.watched || 0);
      return item.status === "已看完" || (total > 0 && watched >= total);
    }

    function findSavedMatch(bgmId, title, mediaType, tmdbId = null) {
      return allItems.find((x) => {
        if (bgmId && x.bgmId && Number(x.bgmId) === Number(bgmId)) return true;
        if (tmdbId && x.tmdbId && Number(x.tmdbId) === Number(tmdbId)) return true;
        return getItemMediaType(x) === mediaType && x.title === title;
      }) || null;
    }

    function buildSavedLookup() {
      const byBgmId = new Map();
      const byTmdbId = new Map();
      const byTitleKey = new Map();
      for (const x of allItems) {
        if (x.bgmId) {
          const k = Number(x.bgmId);
          if (!byBgmId.has(k)) byBgmId.set(k, x);
        }
        if (x.tmdbId) {
          const k = Number(x.tmdbId);
          if (!byTmdbId.has(k)) byTmdbId.set(k, x);
        }
        const tk = getItemMediaType(x) + "\0" + (x.title || "");
        if (!byTitleKey.has(tk)) byTitleKey.set(tk, x);
      }
      return {
        match(bgmId, title, mediaType, tmdbId = null) {
          if (bgmId) {
            const hit = byBgmId.get(Number(bgmId));
            if (hit) return hit;
          }
          if (tmdbId) {
            const hit = byTmdbId.get(Number(tmdbId));
            if (hit) return hit;
          }
          return byTitleKey.get((mediaType || "anime") + "\0" + (title || "")) || null;
        },
      };
    }

    function syncBodyScrollLock() {
      const bnsBd = document.getElementById("bnsBackdrop");
      const anyOpen =
        !detailBackdrop.classList.contains("hidden") ||
        !modalBackdrop.classList.contains("hidden") ||
        !authBackdrop.classList.contains("hidden") ||
        !adminBackdrop.classList.contains("hidden") ||
        !changePwBackdrop.classList.contains("hidden") ||
        (bnsBd && !bnsBd.classList.contains("hidden")) ||
        (annualReviewBackdrop && !annualReviewBackdrop.classList.contains("hidden")) ||
        (bgmSyncBackdrop && !bgmSyncBackdrop.classList.contains("hidden")) ||
        (calendarBackdrop && !calendarBackdrop.classList.contains("hidden")) ||
        (webhookBackdrop && !webhookBackdrop.classList.contains("hidden"));
      document.body.classList.toggle("modal-open", anyOpen);
    }

    function updateThemeIcon() {
      const dark = document.documentElement.getAttribute("data-theme") === "dark";
      const icon = document.getElementById("themeIcon");
      icon.innerHTML = dark
        ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
        : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
    }

    function updateViewButtons() {
      viewSwitch.querySelectorAll(".view-switch-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.view === viewMode);
      });
      cardsGrid.classList.toggle("compact", viewMode === "compact");
      cardsGrid.classList.toggle("poster-wall", viewMode === "poster");
    }

    const VALID_PALETTES = ["aurora", "cyber", "sunset", "sakura", "ocean"];
    const PALETTE_LABELS = {
      aurora: "极光霓虹",
      cyber: "赛博电紫",
      sunset: "落日橘粉",
      sakura: "樱花晴空",
      ocean: "深海珊瑚",
    };

    function applyPalette(palette, persist = false) {
      const next = VALID_PALETTES.includes(palette) ? palette : "aurora";
      document.documentElement.setAttribute("data-palette", next);
      document.querySelectorAll("#paletteMenu .palette-option").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.palette === next);
      });
      if (persist) {
        try { localStorage.setItem("anime_palette", next); } catch {}
        showToast("已切换主题色板：" + (PALETTE_LABELS[next] || next), { level: "success", duration: 1800 });
      }
    }

    function initTheme() {
      let stored = null;
      let storedPalette = null;
      try {
        stored = localStorage.getItem("anime_theme");
        storedPalette = localStorage.getItem("anime_palette");
      } catch {}
      const saved = stored === "dark" || stored === "light" ? stored : "dark";
      document.documentElement.setAttribute("data-theme", saved);
      applyPalette(storedPalette || "aurora", false);
      updateThemeIcon();
      updateViewButtons();
    }

    function toggleTheme() {
      const cur = document.documentElement.getAttribute("data-theme") || "dark";
      const next = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("anime_theme", next); } catch {}
      updateThemeIcon();
    }

    let toastTimer = null;
    function showToast(msg, actionLabelOrOpts = "", onAction = null, duration = 2600) {
      let opts = {};
      if (actionLabelOrOpts && typeof actionLabelOrOpts === "object") {
        opts = actionLabelOrOpts;
      } else {
        opts = { actionLabel: actionLabelOrOpts, onAction, duration };
      }
      const level = opts.level || "";
      const effDuration = Number(opts.duration) > 0 ? Number(opts.duration) : 2600;
      toastEl.className = "toast" + (level ? " toast-" + level : "");
      toastEl.innerHTML = "";
      if (level) {
        const dot = document.createElement("span");
        dot.className = "toast-dot";
        toastEl.appendChild(dot);
      }
      const txt = document.createElement("span");
      txt.className = "toast-text";
      txt.textContent = msg;
      toastEl.appendChild(txt);
      if (opts.actionLabel && typeof opts.onAction === "function") {
        const actBtn = document.createElement("button");
        actBtn.type = "button";
        actBtn.className = "toast-undo-btn";
        actBtn.textContent = opts.actionLabel;
        actBtn.addEventListener("click", () => {
          clearTimeout(toastTimer);
          toastEl.classList.add("hidden");
          opts.onAction();
        });
        toastEl.appendChild(actBtn);
      }
      toastEl.classList.remove("hidden");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.add("hidden"), effDuration);
    }

    function createPermitGate(maxConcurrent = 6) {
      let active = 0;
      const queue = [];
      return async function run(fn) {
        if (active >= maxConcurrent) {
          await new Promise((resolve) => queue.push(resolve));
        }
        active++;
        try {
          return await fn();
        } finally {
          active--;
          const next = queue.shift();
          if (next) next();
        }
      };
    }

    function createCoalescer(fn, minIntervalMs = 120) {
      let timer = null;
      let latestArgs = null;
      return (...args) => {
        latestArgs = args;
        if (timer != null) return;
        timer = setTimeout(() => {
          const toRun = latestArgs;
          latestArgs = null;
          timer = null;
          try { fn(...toRun); } catch {}
        }, minIntervalMs);
      };
    }

    async function api(path, options = {}) {
      const res = await fetch(path, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          ...(options.headers || {}),
        },
      });
      if (
        res.status === 401 &&
        path !== "/api/login" &&
        path !== "/api/register" &&
        path !== "/api/account/password"
      ) {
        currentUser = null;
        allItems = [];
        syncAuthUI();
        render();
        openAuthModal("login");
        throw new Error("未登录或会话已过期");
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "请求失败 (" + res.status + ")");
      }
      return data;
    }

    function syncAuthUI() {
      const loggedIn = Boolean(currentUser);
      const isAdmin = loggedIn && currentUser.role === "admin";
      openAuthBtn.classList.toggle("hidden", loggedIn);
      userChip.classList.toggle("hidden", !loggedIn);
      addBtn.classList.toggle("hidden", !loggedIn);
      moreMenuWrap.classList.toggle("hidden", !loggedIn);
      document.getElementById("discoverRefreshBtn").classList.toggle("hidden", !loggedIn);
      hideSavedBtn.classList.toggle("hidden", !loggedIn);
      document.getElementById("adminPanelBtn").classList.toggle("hidden", !isAdmin);
      document.getElementById("changePwBtn").classList.toggle("hidden", !loggedIn);

      if (loggedIn) {
        const uname = currentUser.username || "user";
        document.getElementById("userChipAvatar").textContent = uname.slice(0, 1).toUpperCase();
        document.getElementById("userChipName").textContent = uname;
        document.getElementById("userChipRole").classList.toggle("hidden", !isAdmin);
        document.getElementById("menuUserName").textContent = uname;
        const mRole = document.getElementById("menuUserRole");
        mRole.textContent = isAdmin ? "管理员" : "普通用户";
      }

      const submitBtn = document.getElementById("regSubmitBtn");
      regModeBanner.classList.remove("warn");
      if (registrationMode === "closed") {
        regModeBanner.textContent = "管理员当前已关闭新用户注册，已有账号请直接登录。";
        regModeBanner.classList.add("warn");
        regInviteWrap.classList.add("hidden");
        regInviteCode.required = false;
        submitBtn.disabled = true;
      } else if (registrationMode === "invite") {
        regModeBanner.textContent = "当前开启邀请制注册，请向管理员获取邀请码后注册。";
        regInviteWrap.classList.remove("hidden");
        regInviteCode.required = true;
        submitBtn.disabled = false;
      } else {
        regModeBanner.textContent = "当前开放自由注册，创建账号后即可保存你的个人清单。";
        regInviteWrap.classList.add("hidden");
        regInviteCode.required = false;
        submitBtn.disabled = false;
      }
      if (typeof syncBnsUI === "function") syncBnsUI();
    }

    function switchAuthTab(tab) {
      activeAuthTab = tab === "register" ? "register" : "login";
      const isReg = activeAuthTab === "register";
      document.getElementById("tabLoginBtn").classList.toggle("active", !isReg);
      document.getElementById("tabRegisterBtn").classList.toggle("active", isReg);
      loginForm.classList.toggle("hidden", isReg);
      registerForm.classList.toggle("hidden", !isReg);
      loginError.textContent = "";
      regError.textContent = "";
    }

    function openAuthModal(tab = "login", prefillInvite = "") {
      syncAuthUI();
      switchAuthTab(tab);
      if (prefillInvite) {
        regInviteCode.value = String(prefillInvite).trim().toUpperCase();
      }
      authBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      if (activeAuthTab === "register") {
        if (registrationMode === "invite" && !regInviteCode.value) regInviteCode.focus();
        else regUsername.focus();
      } else {
        loginUsername.focus();
      }
    }

    function closeAuthModal() {
      authBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    function showApp() {
      bootView.classList.add("hidden");
      appView.classList.remove("hidden");
      document.getElementById("mobileDock").classList.remove("hidden");
      requestAnimationFrame(() => syncMobileDockThumb());
    }

    async function loadList() {
      const data = await api("/api/anime");
      allItems = Array.isArray(data.items) ? data.items : [];
      showApp();
      render();
      if (allItems.some((x) => getItemMediaType(x) === "anime" && (!x.cover || !x.summary))) {
        enrichMissingInBackground();
      }
    }

    let enrichingBg = false;
    let enrichSeq = 0;
    const ENRICH_META_FIELDS = [
      "cover", "summary", "studio", "airDate", "directors", "actors",
      "bgmId", "bgmScore", "bgmRank", "tmdbId", "tmdbType", "tmdbScore", "imdbId", "originalTitle"
    ];
    async function enrichMissingInBackground() {
      if (enrichingBg) return;
      enrichingBg = true;
      const mySeq = ++enrichSeq;
      const startUid = currentUser?.uid || "";
      try {
        const data = await api("/api/anime/enrich-all", {
          method: "POST",
          body: JSON.stringify({ force: false }),
        });
        if (mySeq !== enrichSeq || (currentUser?.uid || "") !== startUid) return;
        if (Array.isArray(data.items) && data.updated > 0) {
          const enrichedById = new Map(data.items.map((x) => [x.id, x]));
          let changed = false;
          for (let i = 0; i < allItems.length; i++) {
            const cur = allItems[i];
            if (!cur || pendingItemIds.has(cur.id)) continue;
            const fresh = enrichedById.get(cur.id);
            if (!fresh) continue;
            const merged = { ...cur };
            let itemChanged = false;
            for (const f of ENRICH_META_FIELDS) {
              if (fresh[f] !== undefined && fresh[f] !== cur[f]) {
                merged[f] = fresh[f];
                itemChanged = true;
              }
            }
            if (itemChanged) {
              allItems[i] = merged;
              changed = true;
            }
          }
          if (changed) {
            markRankingsDirty();
            render();
            if (activeDetailMode === "saved" && activeDetailId && !isEditingDetailNote) {
              const cur = allItems.find((x) => x.id === activeDetailId);
              if (cur) renderSavedDetail(cur);
            }
          }
        }
      } catch {
      } finally {
        enrichingBg = false;
      }
    }

    function getChannelItems() {
      return allItems.filter((x) => getItemMediaType(x) === activeChannel);
    }

    function syncMobileDockThumb(targetBtn = null) {
      const dock = document.getElementById("mobileDock");
      const thumb = document.getElementById("mobileDockThumb");
      if (!dock || !thumb || dock.offsetWidth === 0) return;
      const btn = targetBtn || dock.querySelector(".dock-btn.active");
      if (!btn) return;
      thumb.style.width = btn.offsetWidth + "px";
      thumb.style.transform = "translateX(" + btn.offsetLeft + "px)";
      dock.classList.add("thumb-ready");
    }

    function renderNavigation() {
      document.querySelectorAll("#channelTabs .channel-tab").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.channel === activeChannel);
      });
      document.querySelectorAll("#mobileDock .dock-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.channel === activeChannel);
      });
      requestAnimationFrame(() => syncMobileDockThumb());

      const isRanking = activeChannel === "ranking";
      const isIptv = activeChannel === "iptv";
      document.documentElement.setAttribute("data-channel", activeChannel);
      if (!isIptv) stopWebIptvPlayer();
      subViewTabs.classList.toggle("hidden", isRanking || isIptv);
      document.querySelector(".channel-bar").classList.toggle("mobile-hidden", isRanking || isIptv);

      const channelForItems = isRanking || isIptv ? "anime" : activeChannel;
      const channelCount = allItems.filter((x) => getItemMediaType(x) === channelForItems).length;
      const minePrefix = channelForItems === "movie" ? "我的影单" : channelForItems === "tv" ? "我的追剧" : channelForItems === "short" ? "我的短剧" : "我的追番";
      document.getElementById("discoverSubTabLabel").textContent = channelForItems === "anime" ? "最新动漫" : channelForItems === "short" ? "热门短剧" : "最新热门";
      mineSubTabLabel.textContent = currentUser ? minePrefix + " (" + channelCount + ")" : minePrefix;
      addBtnLabel.textContent = channelForItems === "movie" ? "新增电影" : channelForItems === "tv" ? "新增剧集" : channelForItems === "short" ? "新增短剧" : "新增番剧";

      document.querySelectorAll("#subViewTabs .subview-tab").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.subview === activeSubView);
      });

      const showDiscover = !isRanking && !isIptv && activeSubView === "discover";
      const showLibrary = !isRanking && !isIptv && activeSubView === "mine";
      if (!showDiscover) clearDiscoverHeroTimer();
      rankingView.classList.toggle("hidden", !isRanking);
      if (iptvView) {
        iptvView.classList.toggle("hidden", !isIptv);
        document.getElementById("iptvGuestCta")?.classList.toggle("hidden", !isIptv || Boolean(currentUser));
        document.getElementById("iptvMainWrap")?.classList.toggle("hidden", !isIptv || !currentUser);
      }
      discoverView.classList.toggle("hidden", !showDiscover);
      libraryView.classList.toggle("hidden", !showLibrary);
      // 游客看不到排行数据，隐藏上方的排序/筛选工具条，只留登录引导
      const rankToolbar = document.querySelector(".ranking-toolbar");
      if (rankToolbar) rankToolbar.classList.toggle("hidden", !currentUser);
      viewSwitch.classList.toggle("hidden", !showLibrary || !currentUser);
    }

    function getDiscoverKey(item) {
      return item?.sourceId || (item?.bgmId ? String(item.bgmId) : item?.imdbId || "");
    }

    function getFilteredRankedItems() {
      const q = rankingFilterInput ? rankingFilterInput.value.trim().toLowerCase() : "";
      const list = (rankingState.items || []).filter((item) => {
        if (activeRankType !== "all" && item.mediaType !== activeRankType) return false;
        if (activeRankMode === "watching" && Number(item.watchingCount || 0) <= 0) return false;
        if (activeRankMode === "want" && Number(item.wantCount || 0) <= 0) return false;
        if (activeRankMode === "rating" && !(Number(item.avgUserRating || 0) > 0)) return false;
        if (Number(item.totalCount || 0) <= 0) return false;
        if (!q) return true;
        const userText = (item.entries || [])
          .map((u) => (u.username || "") + " " + (u.note || ""))
          .join(" ");
        const hay = [
          item.title,
          item.originalTitle || "",
          item.studio || "",
          item.directors || "",
          ...(item.tags || []),
          userText,
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
      list.sort((a, b) => {
        if (activeRankMode === "watching") {
          const d = Number(b.watchingCount || 0) - Number(a.watchingCount || 0);
          if (d !== 0) return d;
        } else if (activeRankMode === "want") {
          const d = Number(b.wantCount || 0) - Number(a.wantCount || 0);
          if (d !== 0) return d;
        } else if (activeRankMode === "rating") {
          const rd = Number(b.avgUserRating || 0) - Number(a.avgUserRating || 0);
          if (rd !== 0) return rd;
          const rc = Number(b.ratingCount || 0) - Number(a.ratingCount || 0);
          if (rc !== 0) return rc;
          const td = Number(b.totalCount || 0) - Number(a.totalCount || 0);
          if (td !== 0) return td;
        } else {
          const td = Number(b.totalCount || 0) - Number(a.totalCount || 0);
          if (td !== 0) return td;
          const wd = Number(b.watchingCount || 0) - Number(a.watchingCount || 0);
          if (wd !== 0) return wd;
        }
        return Number(b.score || 0) - Number(a.score || 0);
      });
      return list;
    }

    function markRankingsDirty() {
      rankingState.loaded = false;
      rankingDirtyBypass = true;
      if (activeChannel === "ranking") {
        loadRankings(false);
      }
    }

    async function loadRankings(refresh = false, silent = false) {
      if (!currentUser) {
        // 游客不请求排行接口，直接渲染登录引导
        rankingState.loaded = false;
        rankingState.items = [];
        if (!silent && activeChannel === "ranking") {
          renderSummary();
          renderRankingPanel();
        }
        return;
      }
      if (rankingState.loading) return;
      rankingState.loading = true;
      if (!silent) {
        rankingState.error = "";
        if (activeChannel === "ranking") {
          renderRankingPanel();
        }
      }
      const bypass = Boolean(refresh || rankingDirtyBypass);
      rankingDirtyBypass = false;
      try {
        const data = await api(
          "/api/rankings?refresh=" + (refresh ? "1" : "0"),
          bypass ? { cache: "no-store" } : {}
        );
        rankingState.items = Array.isArray(data.items) ? data.items : [];
        rankingState.activeUserCount = Number(data.activeUserCount || 0);
        rankingState.totalTitles = Number(data.totalTitles || rankingState.items.length);
        rankingState.loaded = true;
      } catch (err) {
        if (!silent) {
          rankingState.error = err.message || "加载排行失败";
        }
      } finally {
        rankingState.loading = false;
        if (activeChannel === "ranking") {
          renderSummary();
          renderRankingPanel();
        }
      }
    }

    function renderRankingPanel() {
      document.querySelectorAll("#rankStatusTabs .filter-chip").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.rankMode === activeRankMode);
      });
      document.querySelectorAll("#rankTypeTabs .filter-chip").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.rankType === activeRankType);
      });

      rankingList.innerHTML = "";

      // 游客：不展示任何排行数据，只给登录引导
      if (!currentUser) {
        const gate = document.createElement("div");
        gate.className = "login-gate";
        gate.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
          '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>' +
          '<h3>站内排行仅限登录用户查看</h3>' +
          '<p>登录后可查看全站追番热度、在追人数与站内评分排行。</p>';
        const actions = document.createElement("div");
        actions.className = "login-gate-actions";
        const loginBtn = document.createElement("button");
        loginBtn.type = "button";
        loginBtn.className = "primary";
        loginBtn.textContent = "登录";
        loginBtn.addEventListener("click", () => openAuthModal("login"));
        const regBtn = document.createElement("button");
        regBtn.type = "button";
        regBtn.textContent = "注册新账号";
        regBtn.addEventListener("click", () => openAuthModal("register"));
        actions.append(loginBtn, regBtn);
        gate.appendChild(actions);
        rankingList.appendChild(gate);
        return;
      }

      if (rankingState.loading && rankingState.items.length === 0) {
        for (let i = 0; i < 5; i++) {
          const sk = document.createElement("div");
          sk.className = "ranking-row";
          const b1 = document.createElement("div");
          b1.className = "rank-medal sk-shimmer";
          const b2 = document.createElement("div");
          b2.className = "rank-thumb sk-shimmer";
          const info = document.createElement("div");
          info.className = "rank-info";
          const l1 = document.createElement("div");
          l1.className = "sk-line sk-shimmer";
          const l2 = document.createElement("div");
          l2.className = "sk-line short sk-shimmer";
          info.append(l1, l2);
          sk.append(b1, b2, info);
          rankingList.appendChild(sk);
        }
        return;
      }

      if (rankingState.error && rankingState.items.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "加载失败：" + rankingState.error;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "primary";
        retry.style.marginLeft = "10px";
        retry.textContent = "重试";
        retry.addEventListener("click", () => loadRankings(true));
        empty.appendChild(retry);
        rankingList.appendChild(empty);
        return;
      }

      const list = getFilteredRankedItems();
      if (list.length === 0) {
        const hasFilter = Boolean(
          (rankingFilterInput && rankingFilterInput.value.trim()) ||
          activeRankMode !== "all" ||
          activeRankType !== "all"
        );
        const actions = hasFilter
          ? [
              {
                label: "重置筛选条件",
                primary: true,
                onClick: () => {
                  activeRankMode = "all";
                  activeRankType = "all";
                  if (rankingFilterInput) rankingFilterInput.value = "";
                  renderSummary();
                  renderRankingPanel();
                },
              },
            ]
          : [];
        rankingList.appendChild(
          buildEmptyState(
            '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/>',
            hasFilter ? "当前筛选条件下暂无上榜作品，换个关键词或维度试试。" : "暂无排行作品，快去添加「在追」或「想看」吧。",
            actions
          )
        );
        return;
      }

      const typeLabelMap = { anime: "动漫", movie: "电影", tv: "电视剧", short: "短剧" };
      const savedLookup = currentUser ? buildSavedLookup() : null;
      const frag = document.createDocumentFragment();
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const saved = savedLookup ? savedLookup.match(item.bgmId, item.title, item.mediaType, item.tmdbId) : null;
        const gradient = pickGradient(item.title || "");

        const row = document.createElement("article");
        row.className = "ranking-row" + (i < 3 ? " top-" + (i + 1) : "");
        row.addEventListener("click", () => {
          if (saved) openDetail(saved.id);
          else openDiscoverDetail(item);
        });

        const medal = document.createElement("div");
        medal.className = "rank-medal" + (i < 3 ? " rank-" + (i + 1) : "");
        medal.textContent = String(i + 1);

        const thumb = document.createElement("div");
        thumb.className = "rank-thumb";
        fillPosterElement(thumb, item, gradient, i < 6);

        const info = document.createElement("div");
        info.className = "rank-info";

        const titleRow = document.createElement("div");
        titleRow.className = "rank-title-row";
        const titleEl = document.createElement("h3");
        titleEl.className = "rank-title";
        titleEl.textContent = item.title;
        const tPill = document.createElement("span");
        tPill.className = "rank-type-pill";
        tPill.textContent = typeLabelMap[item.mediaType] || "动漫";
        titleRow.append(titleEl, tPill);
        if (item.avgUserRating) {
          const rPill = document.createElement("span");
          rPill.className = "rank-user-rating-pill";
          rPill.textContent = "站内 ★ " + item.avgUserRating;
          titleRow.appendChild(rPill);
        }

        const metaEl = document.createElement("div");
        metaEl.className = "rank-meta";
        const parts = [];
        if (item.airDate) parts.push(item.airDate);
        if (item.score) parts.push((item.tmdbId ? "TMDB ★ " : "BGM ★ ") + item.score);
        if (item.studio) parts.push(item.studio);
        else if (item.directors) parts.push(item.directors);
        if (Array.isArray(item.tags) && item.tags.length > 0) parts.push(item.tags.slice(0, 3).join(" / "));
        metaEl.textContent = parts.join(" · ") || "点击查看简介与详情";

        info.append(titleRow, metaEl);

        const rawEntries = Array.isArray(item.entries) ? item.entries : [];
        const visibleEntries = rawEntries.filter((u) => {
          if (activeRankMode === "watching") return u.status === "在追";
          if (activeRankMode === "want") return u.status === "想看";
          return true;
        });
        if (visibleEntries.length > 0) {
          const usersBlock = document.createElement("div");
          usersBlock.className = "rank-users-block";
          const limit = 4;
          const buildUserRow = (u) => {
            const uRow = document.createElement("div");
            uRow.className = "rank-user-item";

            const av = document.createElement("span");
            av.className = "rank-user-avatar";
            av.style.background = pickGradient(u.username || "");
            av.textContent = (u.username || "?").slice(0, 1).toUpperCase();

            const uname = document.createElement("span");
            uname.className = "rank-user-name";
            uname.textContent = u.username || "匿名用户";

            const st = document.createElement("span");
            st.className = "rank-user-status " + (u.status === "在追" ? "watching" : "want");
            st.textContent = u.status;

            uRow.append(av, uname, st);

            if (u.status === "在追" && u.watched > 0 && item.mediaType !== "movie") {
              const prog = document.createElement("span");
              prog.className = "rank-user-prog";
              prog.textContent = u.total > 0 ? "看到 " + u.watched + "/" + u.total + " 集" : "看到第 " + u.watched + " 集";
              uRow.appendChild(prog);
            }
            if (u.rating) {
              const sc = document.createElement("span");
              sc.className = "rank-user-score";
              sc.textContent = "★ " + u.rating;
              uRow.appendChild(sc);
            }
            if (u.note) {
              const nt = document.createElement("span");
              nt.className = "rank-user-note";
              nt.textContent = "“" + u.note + "”";
              uRow.appendChild(nt);
            }
            return uRow;
          };

          for (const u of visibleEntries.slice(0, limit)) {
            usersBlock.appendChild(buildUserRow(u));
          }
          if (visibleEntries.length > limit) {
            const moreBtn = document.createElement("button");
            moreBtn.type = "button";
            moreBtn.className = "rank-users-more";
            moreBtn.textContent = "展开其余 " + (visibleEntries.length - limit) + " 位用户的评价";
            moreBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              moreBtn.remove();
              for (const u of visibleEntries.slice(limit)) {
                usersBlock.appendChild(buildUserRow(u));
              }
            });
            usersBlock.appendChild(moreBtn);
          }
          info.appendChild(usersBlock);
        }

        const side = document.createElement("div");
        side.className = "rank-side";

        const counts = document.createElement("div");
        counts.className = "rank-counts";
        if (item.watchingCount > 0) {
          const wp = document.createElement("span");
          wp.className = "count-pill watching";
          wp.textContent = item.watchingCount + " 人在追";
          counts.appendChild(wp);
        }
        if (item.wantCount > 0) {
          const wtp = document.createElement("span");
          wtp.className = "count-pill want";
          wtp.textContent = item.wantCount + " 人想看";
          counts.appendChild(wtp);
        }
        const tot = document.createElement("span");
        tot.className = "rank-total-count";
        tot.textContent = "共 " + item.totalCount + " 人";
        counts.appendChild(tot);

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "rank-collect-btn" + (saved ? " saved" : "");
        btn.textContent = saved ? "✓ 已在清单" : "+ 加入想看";
        btn.addEventListener("click", async (e) => {
          e.stopPropagation();
          if (!currentUser) {
            showToast("请先登录或注册后再收藏到个人清单");
            openAuthModal("login");
            return;
          }
          if (saved) {
            openDetail(saved.id);
            return;
          }
          btn.disabled = true;
          btn.textContent = "加入中...";
          try {
            await quickCollectDiscoverItem(item, "想看");
          } finally {
            btn.disabled = false;
          }
        });

        side.append(counts, btn);
        row.append(medal, thumb, info, side);
        frag.appendChild(row);
      }
      rankingList.replaceChildren(frag);
    }

    function renderSummary() {
      if (activeChannel === "iptv") {
        if (!currentUser) {
          summaryLine.textContent = "IPTV 直播 · 登录后添加直播源并跨端同步到电视";
          return;
        }
        const activeSrc = webIptvState.sources.find((s) => s.id === webIptvState.activeId) || webIptvState.sources[0];
        summaryLine.textContent =
          "IPTV 直播" +
          (activeSrc ? " · " + activeSrc.name : "") +
          " · 共 " +
          webIptvState.channels.length +
          " 个频道 · 直播源与电视端云同步";
        return;
      }
      if (activeChannel === "ranking") {
        if (!currentUser) {
          summaryLine.textContent = "站内热追排行 · 登录后可查看全站追番热度与在追人数";
          return;
        }
        const shownCount = getFilteredRankedItems().length;
        summaryLine.textContent =
          "站内热追排行 · 统计 " +
          rankingState.activeUserCount +
          " 位用户 · 共 " +
          shownCount +
          " 部作品上榜";
        return;
      }
      if (activeSubView === "discover") {
        const st = discoverState[activeChannel];
        const cat = (CHANNEL_CATS[activeChannel] || []).find((c) => c.key === activeDiscoverCol[activeChannel]);
        const label = cat ? cat.label : "最新热门";
        const chName = activeChannel === "movie" ? "电影频道" : activeChannel === "tv" ? "电视剧频道" : activeChannel === "short" ? "短剧频道" : "动漫频道";
        summaryLine.textContent =
          chName +
          " · " +
          label +
          (st.total ? " · 共 " + st.total + " 部" : "") +
          " · 点击海报看简介与收藏";
        return;
      }
      if (!currentUser) {
        summaryLine.textContent = "访客浏览模式 · 登录后即可管理个人追番清单";
        return;
      }
      const list = getChannelItems();
      if (activeChannel === "movie") {
        const doneCount = list.filter((item) => isItemDone(item)).length;
        summaryLine.textContent = "共 " + list.length + " 部电影 · 已看完 " + doneCount + " 部 · 云端实时保存";
        return;
      }
      let totalWatched = 0;
      for (const item of list) {
        totalWatched += Number(item.watched || 0);
      }
      const unitLabel = activeChannel === "tv" ? "部剧集" : activeChannel === "short" ? "部短剧" : "部番剧";
      summaryLine.textContent = "共 " + list.length + " " + unitLabel + " · 累计已看 " + totalWatched + " 集 · 云端实时保存";
    }

    async function loadDiscover(channel, append = false, refresh = false, silent = false) {
      const col = activeDiscoverCol[channel];
      const st = discoverState[channel];
      if (!st || !col) return;
      if (append && st.loading) return;
      if (!append && !refresh) {
        const cached = discoverCache.get(col);
        if (cached && Date.now() - cached.fetchedAt < 300000 && cached.items.length > 0) {
          st.col = col;
          st.items = cached.items.slice();
          st.total = cached.total;
          st.source = cached.source || "";
          st.sourceNote = cached.sourceNote || "";
          st.error = "";
          if (!silent && activeChannel === channel && activeSubView === "discover") {
            renderSummary();
            renderDiscoverPanel();
          }
          return;
        }
      }
      if (!append && st.abortCtrl) {
        st.abortCtrl.abort();
        st.abortCtrl = null;
      }
      const ctrl = new AbortController();
      st.abortCtrl = ctrl;
      const mySeq = ++st.reqSeq;
      const nextStart = append ? st.items.length : 0;
      st.loading = true;
      if (!silent) {
        st.error = "";
        if (!append && st.col !== col) {
          st.items = [];
          st.total = 0;
          st.source = "";
          st.sourceNote = "";
        }
        st.col = col;
        if (activeChannel === channel && activeSubView === "discover") {
          renderDiscoverPanel();
        }
      }

      try {
        const data = await api(
          "/api/discover/list?collection=" +
            encodeURIComponent(col) +
            "&start=" +
            nextStart +
            "&count=18&refresh=" +
            (refresh ? "1" : "0"),
          { signal: ctrl.signal }
        );
        if (mySeq !== st.reqSeq) return;
        const incoming = Array.isArray(data.items) ? data.items : [];
        if (append) {
          const seen = new Set(st.items.map((x) => getDiscoverKey(x)));
          for (const x of incoming) {
            const k = getDiscoverKey(x);
            if (!seen.has(k)) st.items.push(x);
          }
        } else {
          st.items = incoming;
        }
        st.col = col;
        st.total = Number(data.total || st.items.length);
        st.source = data.source || (st.items[0] && st.items[0].source) || "";
        st.sourceNote = data.sourceNote || "";
        st.error = "";
        if (st.items.length > 0) {
          setBoundedCache(discoverCache, col, {
            items: st.items.slice(),
            total: st.total,
            source: st.source,
            sourceNote: st.sourceNote,
            fetchedAt: Date.now(),
          }, 30);
        }
      } catch (err) {
        if (err && err.name === "AbortError") return;
        if (mySeq === st.reqSeq && !silent) {
          st.error = err.message || "加载榜单失败";
        }
      } finally {
        if (mySeq === st.reqSeq) {
          st.abortCtrl = null;
          st.loading = false;
          if (activeChannel === channel && activeSubView === "discover") {
            renderSummary();
            renderDiscoverPanel();
          }
        }
      }
    }

    function createSkeletonCard() {
      const sk = document.createElement("div");
      sk.className = "skeleton-card";
      const cov = document.createElement("div");
      cov.className = "sk-cover sk-shimmer";
      const bd = document.createElement("div");
      bd.className = "sk-body";
      const l1 = document.createElement("div");
      l1.className = "sk-line sk-shimmer";
      const l2 = document.createElement("div");
      l2.className = "sk-line short sk-shimmer";
      const b = document.createElement("div");
      b.className = "sk-btn sk-shimmer";
      bd.append(l1, l2, b);
      sk.append(cov, bd);
      return sk;
    }

    let heroItems = [];
    let heroIndex = 0;
    let heroTimer = null;
    let heroPaused = false;
    let heroEventsBound = false;

    function clearDiscoverHeroTimer() {
      if (heroTimer) {
        clearInterval(heroTimer);
        heroTimer = null;
      }
    }

    function paintDiscoverHeroSlide(heroEl, catLabel, srcLabel) {
      if (!heroEl || heroItems.length === 0) return;
      if (heroIndex >= heroItems.length || heroIndex < 0) heroIndex = 0;
      const { item, saved } = heroItems[heroIndex];
      const coverUrl = toDisplayCover(item.cover);
      const backdropUrl = isSafeHttpUrl(item.backdrop) ? toDisplayCover(item.backdrop) : "";
      const hasBackdrop = Boolean(backdropUrl);
      heroEl.classList.toggle("is-landscape", hasBackdrop);

      heroEl.innerHTML = "";
      const bgWrap = document.createElement("div");
      bgWrap.className = "sx-hero-backdrop";
      const bgImg = document.createElement("img");
      bgImg.src = hasBackdrop ? backdropUrl : coverUrl;
      bgImg.alt = item.title || "";
      bgImg.decoding = "async";
      bgImg.loading = "eager";
      bgImg.fetchPriority = "high";
      bgImg.referrerPolicy = "no-referrer";
      bgWrap.appendChild(bgImg);

      const overlay = document.createElement("div");
      overlay.className = "sx-hero-overlay";

      const inner = document.createElement("div");
      inner.className = "sx-hero-inner";

      const content = document.createElement("div");
      content.className = "sx-hero-content";

      const badges = document.createElement("div");
      badges.className = "sx-hero-badges";
      const mainBadge = document.createElement("span");
      mainBadge.className = "sx-hero-badge";
      mainBadge.textContent = catLabel || "精选推荐";
      badges.appendChild(mainBadge);
      if (srcLabel) {
        const subBadge = document.createElement("span");
        subBadge.className = "sx-hero-subbadge";
        subBadge.textContent = srcLabel;
        badges.appendChild(subBadge);
      }
      if (saved) {
        const stBadge = document.createElement("span");
        stBadge.className = "sx-hero-subbadge";
        stBadge.textContent = "已在清单 · " + saved.status;
        badges.appendChild(stBadge);
      }

      const h2 = document.createElement("h2");
      h2.className = "sx-hero-title";
      h2.textContent = item.title || "";

      const meta = document.createElement("div");
      meta.className = "sx-hero-meta";
      const metaParts = [];
      if (item.score) {
        const star = document.createElement("span");
        star.className = "sx-star";
        star.textContent = "★ " + item.score;
        meta.appendChild(star);
      }
      if (item.airDate && /^\d{4}/.test(item.airDate)) metaParts.push(item.airDate.slice(0, 4));
      if (item.studio) metaParts.push(item.studio);
      else if (item.directors) metaParts.push(item.directors);
      if (Array.isArray(item.tags) && item.tags.length > 0) metaParts.push(item.tags.slice(0, 3).join(" / "));
      if (metaParts.length > 0) {
        const txt = document.createElement("span");
        txt.textContent = (item.score ? " · " : "") + metaParts.join(" · ");
        meta.appendChild(txt);
      }

      const desc = document.createElement("p");
      desc.className = "sx-hero-desc";
      desc.textContent = item.summary || item.subtitle || "点击查看详细剧情与在线播放源。";

      const actions = document.createElement("div");
      actions.className = "sx-hero-actions";

      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "sx-hero-cta-play";
      playBtn.textContent = "▶ 立即播放";
      playBtn.addEventListener("click", () => playFromDiscoverCard(item));

      const detailBtn = document.createElement("button");
      detailBtn.type = "button";
      detailBtn.className = "sx-hero-cta-secondary";
      detailBtn.textContent = "查看详情";
      detailBtn.addEventListener("click", () => openDiscoverDetail(item));

      const listBtn = document.createElement("button");
      listBtn.type = "button";
      listBtn.className = "sx-hero-cta-secondary" + (saved ? " saved" : "");
      listBtn.textContent = saved ? "✓ 已在清单" : "+ 加入想看";
      listBtn.addEventListener("click", async () => {
        if (!currentUser) {
          showToast("请先登录或注册后再收藏到个人清单");
          openAuthModal("login");
          return;
        }
        if (saved) {
          openDetail(saved.id);
          return;
        }
        listBtn.disabled = true;
        listBtn.textContent = "加入中...";
        try {
          await quickCollectDiscoverItem(item, "想看");
        } finally {
          listBtn.disabled = false;
        }
      });

      actions.append(playBtn, detailBtn, listBtn);
      content.append(badges, h2, meta, desc, actions);

      if (heroItems.length > 1) {
        const indicators = document.createElement("div");
        indicators.className = "sx-hero-indicators";
        heroItems.forEach((entry, idx) => {
          const dot = document.createElement("button");
          dot.type = "button";
          dot.className = "sx-hero-dot" + (idx === heroIndex ? " active" : "");
          dot.setAttribute("aria-label", "切换到推荐 " + (idx + 1) + ": " + (entry.item.title || ""));
          dot.addEventListener("click", () => {
            heroIndex = idx;
            paintDiscoverHeroSlide(heroEl, catLabel, srcLabel);
            restartDiscoverHeroTimer(heroEl, catLabel, srcLabel);
          });
          indicators.appendChild(dot);
        });
        const counter = document.createElement("span");
        counter.className = "sx-hero-count";
        counter.textContent = (heroIndex + 1) + " / " + heroItems.length;
        indicators.appendChild(counter);
        content.appendChild(indicators);
      }

      function buildPosterWrap() {
        const posterWrap = document.createElement("div");
        posterWrap.className = "sx-hero-poster";
        posterWrap.addEventListener("click", () => openDiscoverDetail(item));
        const posterImg = document.createElement("img");
        posterImg.src = coverUrl;
        posterImg.alt = item.title || "";
        posterImg.referrerPolicy = "no-referrer";
        posterWrap.appendChild(posterImg);
        return posterWrap;
      }

      inner.append(content);
      if (!hasBackdrop && coverUrl) {
        inner.append(buildPosterWrap());
      } else if (hasBackdrop) {
        bgImg.addEventListener("error", () => {
          heroEl.classList.remove("is-landscape");
          if (coverUrl) {
            bgImg.src = coverUrl;
            if (!inner.querySelector(".sx-hero-poster")) {
              inner.append(buildPosterWrap());
            }
          }
        }, { once: true });
      }
      heroEl.append(bgWrap, overlay, inner);

      if (heroItems.length > 1) {
        const nextItem = heroItems[(heroIndex + 1) % heroItems.length]?.item;
        const nextRaw = nextItem && isSafeHttpUrl(nextItem.backdrop)
          ? nextItem.backdrop
          : (nextItem && isSafeHttpUrl(nextItem.cover) ? nextItem.cover : "");
        const nextUrl = nextRaw ? toDisplayCover(nextRaw) : "";
        if (nextUrl) {
          const preloader = new Image();
          preloader.referrerPolicy = "no-referrer";
          preloader.src = nextUrl;
        }
      }
    }

    function restartDiscoverHeroTimer(heroEl, catLabel, srcLabel) {
      clearDiscoverHeroTimer();
      if (heroItems.length <= 1) return;
      heroTimer = setInterval(() => {
        if (heroPaused || discoverView.classList.contains("hidden") || document.visibilityState === "hidden") return;
        heroIndex = (heroIndex + 1) % heroItems.length;
        paintDiscoverHeroSlide(heroEl, catLabel, srcLabel);
      }, 8000);
    }

    function renderDiscoverHero(visibleEntries, catLabel, srcLabel, hasSearchFilter) {
      const heroEl = document.getElementById("discoverHero");
      if (!heroEl) return;
      if (hasSearchFilter || !Array.isArray(visibleEntries) || visibleEntries.length === 0) {
        clearDiscoverHeroTimer();
        heroItems = [];
        heroEl.classList.add("hidden");
        heroEl.innerHTML = "";
        return;
      }
      const featured = visibleEntries
        .filter((x) => x && x.item && (isSafeHttpUrl(x.item.backdrop) || isSafeHttpUrl(x.item.cover)))
        .slice(0, 5);
      if (featured.length === 0) {
        clearDiscoverHeroTimer();
        heroItems = [];
        heroEl.classList.add("hidden");
        heroEl.innerHTML = "";
        return;
      }
      if (!heroEventsBound) {
        heroEventsBound = true;
        heroEl.addEventListener("mouseenter", () => {
          heroPaused = true;
          heroEl.classList.add("is-paused");
        });
        heroEl.addEventListener("mouseleave", () => {
          heroPaused = false;
          heroEl.classList.remove("is-paused");
        });
      }
      const prevKey = heroItems[heroIndex]?.item ? getDiscoverKey(heroItems[heroIndex].item) : "";
      heroItems = featured;
      const matchedIdx = prevKey ? featured.findIndex((x) => getDiscoverKey(x.item) === prevKey) : -1;
      heroIndex = matchedIdx !== -1 ? matchedIdx : 0;
      heroEl.classList.remove("hidden");
      paintDiscoverHeroSlide(heroEl, catLabel, srcLabel);
      restartDiscoverHeroTimer(heroEl, catLabel, srcLabel);
    }

    function renderDiscoverPanel() {
      if (!CHANNEL_CATS[activeChannel]) return;
      const cats = CHANNEL_CATS[activeChannel] || [];
      const curCol = activeDiscoverCol[activeChannel];
      const st = discoverState[activeChannel];

      discoverCats.innerHTML = "";
      const catsFrag = document.createDocumentFragment();
      for (const c of cats) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "filter-chip" + (c.key === curCol ? " active" : "");
        btn.textContent = c.label;
        btn.addEventListener("click", () => {
          activeDiscoverCol[activeChannel] = c.key;
          loadDiscover(activeChannel, false, false);
        });
        catsFrag.appendChild(btn);
      }
      discoverCats.replaceChildren(catsFrag);

      const curCatLabel = (cats.find((c) => c.key === curCol) || {}).label || "精选推荐";
      const src = st.source || (st.items[0] && st.items[0].source) || "";
      const srcLabel = src === "tmdb" ? "TMDB" : src === "cinemeta" ? "Cinemeta" : src === "bgm" ? "Bangumi" : src === "vod" ? "采集直连" : "";
      const srcPill = document.getElementById("discoverSourcePill");
      if (srcPill) {
        srcPill.className = "discover-source-pill" + (srcLabel ? " src-" + src : " hidden");
        srcPill.textContent = srcLabel;
      }

      hideSavedBtn.classList.toggle("active", hideSavedInDiscover);
      if (st.sourceNote) {
        discoverNotice.textContent = st.sourceNote;
        discoverNotice.classList.remove("hidden");
      } else {
        discoverNotice.textContent = "";
        discoverNotice.classList.add("hidden");
      }

      discoverGrid.innerHTML = "";
      if (st.loading && st.items.length === 0) {
        renderDiscoverHero([], curCatLabel, srcLabel, false);
        const skFrag = document.createDocumentFragment();
        for (let i = 0; i < 6; i++) {
          skFrag.appendChild(createSkeletonCard());
        }
        discoverGrid.replaceChildren(skFrag);
        discoverMoreWrap.classList.add("hidden");
        return;
      }

      if (st.error && st.items.length === 0) {
        renderDiscoverHero([], curCatLabel, srcLabel, false);
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "加载失败：" + st.error;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "primary";
        retry.style.marginLeft = "10px";
        retry.textContent = "重试";
        retry.addEventListener("click", () => loadDiscover(activeChannel, false, true));
        empty.appendChild(retry);
        discoverGrid.appendChild(empty);
        discoverMoreWrap.classList.add("hidden");
        return;
      }

      const savedLookup = buildSavedLookup();
      const dKw = discoverFilterInput.value.trim().toLowerCase();
      const visibleEntries = [];
      for (const item of st.items) {
        const saved = savedLookup.match(item.bgmId, item.title, item.mediaType, item.tmdbId);
        if (hideSavedInDiscover && saved) continue;
        if (dKw) {
          const hay = [
            item.title,
            item.originalTitle || "",
            item.studio || "",
            item.directors || "",
            item.actors || "",
            ...(item.tags || []),
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(dKw)) continue;
        }
        visibleEntries.push({ item, saved });
      }

      if (visibleEntries.length === 0) {
        renderDiscoverHero([], curCatLabel, srcLabel, Boolean(dKw));
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = st.items.length === 0 ? "该分类暂无数据" : "当前筛选条件下暂无匹配条目";
        discoverGrid.appendChild(empty);
        const hasMoreEmpty = st.items.length < st.total;
        discoverMoreWrap.classList.toggle("hidden", !hasMoreEmpty);
        discoverMoreBtn.disabled = st.loading;
        discoverMoreBtn.textContent = st.loading ? "加载中..." : "加载更多 (" + st.items.length + " / " + st.total + ")";
        return;
      }

      renderDiscoverHero(visibleEntries, curCatLabel, srcLabel, Boolean(dKw));

      const gridFrag = document.createDocumentFragment();
      for (let dIdx = 0; dIdx < visibleEntries.length; dIdx++) {
        const { item, saved } = visibleEntries[dIdx];
        const card = document.createElement("article");
        card.className = "poster-card";
        card.addEventListener("click", () => openDiscoverDetail(item));

        const coverBox = document.createElement("div");
        coverBox.className = "poster-card-cover";
        fillPosterElement(coverBox, item, pickGradient(item.title || ""), dIdx < 6);

        if (item.score) {
          const sp = document.createElement("span");
          sp.className = "score-pill";
          sp.textContent = "★ " + item.score;
          coverBox.appendChild(sp);
        }
        if (item.airDate && /^\d{4}/.test(item.airDate)) {
          const yp = document.createElement("span");
          yp.className = "poster-year-pill";
          yp.textContent = item.airDate.slice(0, 4);
          coverBox.appendChild(yp);
        }
        // 海报悬浮播放按钮：先打开详情，再在详情内开始播放
        const playBtn = playPosterButton();
        playBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          playFromDiscoverCard(item);
        });
        coverBox.appendChild(playBtn);

        if (saved) {
          const sv = document.createElement("span");
          sv.className = "saved-pill st-" + saved.status;
          sv.textContent = saved.status;
          coverBox.appendChild(sv);
        }

        const body = document.createElement("div");
        body.className = "poster-card-body";

        const titleEl = document.createElement("h3");
        titleEl.className = "poster-card-title";
        titleEl.textContent = item.title;

        // 简介只在「未收藏」时展示：已收藏的条目信息密度更高，
        // 省掉两行简介能让标题与按钮更聚焦，也避免大段重复文案。
        let subEl = null;
        if (!saved) {
          subEl = document.createElement("p");
          subEl.className = "poster-card-sub";
          subEl.textContent = item.subtitle || item.summary || "点击查看剧情简介";
        }

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "poster-card-btn" + (saved ? " saved" : "");
        btn.textContent = saved ? "✓ 已在清单 · 查看" : "+ 加入想看";
        btn.addEventListener("click", async (e) => {
          e.stopPropagation();
          if (!currentUser) {
            showToast("请先登录或注册后再收藏到个人清单");
            openAuthModal("login");
            return;
          }
          if (saved) {
            openDetail(saved.id);
            return;
          }
          btn.disabled = true;
          btn.textContent = "加入中...";
          try {
            await quickCollectDiscoverItem(item, "想看");
          } finally {
            btn.disabled = false;
          }
        });

        if (subEl) body.append(titleEl, subEl, btn);
        else body.append(titleEl, btn);
        card.append(coverBox, body);
        gridFrag.appendChild(card);
      }
      discoverGrid.replaceChildren(gridFrag);

      const hasMore = st.items.length < st.total;
      discoverMoreWrap.classList.toggle("hidden", !hasMore);
      discoverMoreBtn.disabled = st.loading;
      discoverMoreBtn.textContent = st.loading ? "加载中..." : "加载更多 (" + st.items.length + " / " + st.total + ")";
    }

    async function quickCollectDiscoverItem(discoverItem, status = "想看", preloadedDetail = null) {
      let detail = preloadedDetail;
      const discoverId = getDiscoverKey(discoverItem);
      if (
        !detail &&
        discoverId &&
        (!discoverItem.summary ||
          !discoverItem.directors ||
          discoverItem.source === "cinemeta" ||
          discoverItem.source === "tmdb")
      ) {
        try {
          detail = await api(
            "/api/discover/detail?kind=" +
              encodeURIComponent(discoverItem.mediaType) +
              "&id=" +
              encodeURIComponent(discoverId)
          );
        } catch {
          detail = null;
        }
      }
      const totalEps =
        detail?.episodesCount ||
        discoverItem.eps ||
        (discoverItem.mediaType === "movie" ? 1 : 0);
      const effSource = detail?.source || discoverItem.source || "";
      const isNonBgm = effSource === "cinemeta" || effSource === "tmdb";
      const payload = {
        mediaType: discoverItem.mediaType,
        title: detail?.title || discoverItem.title,
        originalTitle: detail?.originalTitle || discoverItem.originalTitle || "",
        status,
        watched: status === "已看完" ? totalEps : 0,
        total: totalEps,
        tags: (detail?.genres?.length ? detail.genres : discoverItem.tags) || [],
        cover: detail?.cover || discoverItem.cover || "",
        airDate: detail?.airDate || discoverItem.airDate || "",
        studio: detail?.studio || discoverItem.studio || "",
        directors: detail?.directors || discoverItem.directors || "",
        actors: detail?.actors || discoverItem.actors || "",
        summary: detail?.summary || discoverItem.summary || "",
        bgmId: isNonBgm ? null : discoverItem.bgmId || null,
        bgmScore: isNonBgm ? null : detail?.score ?? discoverItem.score ?? null,
        bgmRank: isNonBgm ? null : detail?.rank ?? discoverItem.rank ?? null,
        tmdbId: effSource === "tmdb" ? (detail?.tmdbId || discoverItem.tmdbId || null) : null,
        tmdbType: effSource === "tmdb" ? (detail?.tmdbType || discoverItem.tmdbType || "") : "",
        tmdbScore: effSource === "tmdb" ? (detail?.score ?? discoverItem.tmdbScore ?? discoverItem.score ?? null) : null,
        imdbId: detail?.imdbId || discoverItem.imdbId || "",
        note: "",
      };
      const res = await api("/api/anime", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      allItems.unshift(res.item);
      markRankingsDirty();
      render();
      showToast("已将《" + res.item.title + "》加入「" + status + "」");
      return res.item;
    }

    function renderStats() {
      const list = getChannelItems();
      const counts = { 全部: list.length, 在追: 0, 想看: 0, 已看完: 0, 搁置: 0 };
      for (const item of list) {
        if (counts[item.status] !== undefined) counts[item.status]++;
      }
      const frag = document.createDocumentFragment();
      for (const st of STATUS_ORDER) {
        const btn = document.createElement("button");
        btn.className = "stat-card" + (activeStatus === st ? " active" : "");
        btn.type = "button";
        btn.dataset.status = st;

        const head = document.createElement("span");
        head.className = "stat-head";
        const dot = document.createElement("span");
        dot.className = "stat-dot dot-" + st;
        const label = document.createElement("span");
        label.textContent = st;
        head.append(dot, label);

        const val = document.createElement("span");
        val.className = "stat-value";
        val.textContent = String(counts[st] || 0);

        btn.append(head, val);
        btn.addEventListener("click", () => {
          activeStatus = st;
          renderLibrary();
        });
        frag.appendChild(btn);
      }
      statsGrid.replaceChildren(frag);
    }

    function renderTagFilterBar(filteredCount = null, totalCount = null) {
      const list = getChannelItems();
      const freq = new Map();
      for (const item of list) {
        for (const t of item.tags || []) {
          freq.set(t, (freq.get(t) || 0) + 1);
        }
      }
      const topTags = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
        .slice(0, 10)
        .map(([tag]) => tag);

      const isFiltered = activeStatus !== "全部" || activeTag !== "" || searchInput.value.trim() !== "";

      if (topTags.length === 0 && !isFiltered) {
        tagFilterBar.innerHTML = "";
        return;
      }

      const frag = document.createDocumentFragment();
      if (topTags.length > 0) {
        const allChip = document.createElement("button");
        allChip.type = "button";
        allChip.className = "filter-chip" + (activeTag === "" ? " active" : "");
        allChip.textContent = "全部风格";
        allChip.addEventListener("click", () => {
          activeTag = "";
          renderLibrary();
        });
        frag.appendChild(allChip);

        for (const t of topTags) {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = "filter-chip" + (activeTag === t ? " active" : "");
          chip.textContent = t;
          chip.addEventListener("click", () => {
            activeTag = activeTag === t ? "" : t;
            renderLibrary();
          });
          frag.appendChild(chip);
        }
      }

      if (isFiltered) {
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "filter-reset-btn";
        resetBtn.textContent = "重置筛选";
        resetBtn.addEventListener("click", () => {
          activeStatus = "全部";
          activeTag = "";
          searchInput.value = "";
          renderLibrary();
        });
        frag.appendChild(resetBtn);

        if (filteredCount !== null && totalCount !== null) {
          const cnt = document.createElement("span");
          cnt.className = "filter-count-pill";
          cnt.textContent = "显示 " + filteredCount + " / " + totalCount + " 部";
          frag.appendChild(cnt);
        }
      }
      tagFilterBar.replaceChildren(frag);
    }

    function getFilteredItems() {
      const kw = searchInput.value.trim().toLowerCase();
      const sortBy = sortSelect.value;
      const list = getChannelItems().filter((item) => {
        if (activeStatus !== "全部" && item.status !== activeStatus) return false;
        if (activeTag && !(item.tags || []).includes(activeTag)) return false;
        if (!kw) return true;
        const hay = [
          item.title,
          item.originalTitle || "",
          item.studio || "",
          item.directors || "",
          item.actors || "",
          item.note || "",
          ...(item.tags || []),
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(kw);
      });

      list.sort((a, b) => {
        if (sortBy === "rating") {
          return (b.rating || b.doubanScore || b.tmdbScore || b.bgmScore || 0) - (a.rating || a.doubanScore || a.tmdbScore || a.bgmScore || 0) || (b.updatedAt || "").localeCompare(a.updatedAt || "");
        }
        if (sortBy === "progress") {
          const pa = a.total > 0 ? a.watched / a.total : 0;
          const pb = b.total > 0 ? b.watched / b.total : 0;
          return pb - pa || (b.updatedAt || "").localeCompare(a.updatedAt || "");
        }
        if (sortBy === "title") {
          return (a.title || "").localeCompare(b.title || "", "zh-CN");
        }
        return (b.updatedAt || "").localeCompare(a.updatedAt || "") || (a.title || "").localeCompare(b.title || "", "zh-CN");
      });
      return list;
    }

    async function patchItem(id, payload, { skipRender = false } = {}) {
      const data = await api("/api/anime/" + encodeURIComponent(id), {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const idx = allItems.findIndex((x) => x.id === id);
      if (idx !== -1) allItems[idx] = data.item;
      markRankingsDirty();
      if (!skipRender) {
        render();
        if (activeDetailMode === "saved" && activeDetailId === id) {
          renderSavedDetail(data.item);
        }
      }
      return data.item;
    }

    async function toggleMovieWatched(item, btnEl = null) {
      if (pendingItemIds.has(item.id)) return;
      pendingItemIds.add(item.id);
      if (btnEl) btnEl.disabled = true;
      const idx = allItems.findIndex((x) => x.id === item.id);
      const prevSnapshot = idx !== -1 ? { ...allItems[idx] } : null;
      try {
        const done = isItemDone(item);
        const targetTotal = Number(item.total || 0) > 0 ? Number(item.total) : 1;
        const nextWatched = done ? 0 : targetTotal;
        const nextStatus = done ? "想看" : "已看完";
        if (idx !== -1) {
          allItems[idx] = { ...allItems[idx], watched: nextWatched, status: nextStatus };
          render();
          if (activeDetailMode === "saved" && activeDetailId === item.id) {
            renderSavedDetail(allItems[idx]);
          }
        }
        await patchItem(item.id, { watched: nextWatched, status: nextStatus }, { skipRender: idx !== -1 });
        showToast(done ? "已将《" + item.title + "》标为未观看" : "已看完《" + item.title + "》");
      } catch (err) {
        if (idx !== -1 && prevSnapshot) {
          allItems[idx] = prevSnapshot;
          render();
          if (activeDetailMode === "saved" && activeDetailId === item.id) {
            renderSavedDetail(prevSnapshot);
          }
        }
        throw err;
      } finally {
        pendingItemIds.delete(item.id);
        if (btnEl) btnEl.disabled = false;
      }
    }

    async function stepEpisode(item, delta, btnEl = null) {
      if (pendingItemIds.has(item.id)) return;
      pendingItemIds.add(item.id);
      if (btnEl) btnEl.disabled = true;
      const idx = allItems.findIndex((x) => x.id === item.id);
      const prevSnapshot = idx !== -1 ? { ...allItems[idx] } : null;
      try {
        let nextWatched = Math.max(0, (item.watched || 0) + delta);
        if (item.total > 0 && nextWatched > item.total) nextWatched = item.total;
        let nextStatus = item.status;
        if (delta > 0 && item.status === "想看" && nextWatched > 0) {
          nextStatus = "在追";
        }
        if (item.total > 0 && nextWatched >= item.total) {
          nextStatus = "已看完";
        }
        if (idx !== -1) {
          allItems[idx] = { ...allItems[idx], watched: nextWatched, status: nextStatus };
          render();
          if (activeDetailMode === "saved" && activeDetailId === item.id) {
            renderSavedDetail(allItems[idx]);
          }
        }
        await patchItem(item.id, { watched: nextWatched, status: nextStatus }, { skipRender: idx !== -1 });
        showToast("已更新进度：" + item.title + " (" + nextWatched + "/" + (item.total || "?") + ")");
      } catch (err) {
        if (idx !== -1 && prevSnapshot) {
          allItems[idx] = prevSnapshot;
          render();
          if (activeDetailMode === "saved" && activeDetailId === item.id) {
            renderSavedDetail(prevSnapshot);
          }
        }
        throw err;
      } finally {
        pendingItemIds.delete(item.id);
        if (btnEl) btnEl.disabled = false;
      }
    }

    function fillPosterElement(el, item, gradient, eager = false) {
      el.innerHTML = "";
      el.style.background = gradient;
      const fallbackChar = (item.title || "?").trim().charAt(0).toUpperCase();
      const makeFallback = () => {
        const fb = document.createElement("span");
        fb.className = "poster-fallback";
        fb.textContent = fallbackChar;
        return fb;
      };
      const displayUrl = toDisplayCover(item.cover);
      if (displayUrl) {
        const img = document.createElement("img");
        attachSmoothImg(img, displayUrl, item.title, eager, () => {
          img.remove();
          if (!el.querySelector(".poster-fallback")) {
            el.prepend(makeFallback());
          }
        });
        el.appendChild(img);
      } else {
        el.appendChild(makeFallback());
      }
    }

    function buildSubMetaText(item) {
      const parts = [];
      if (item.airDate) parts.push(item.airDate.slice(0, 10));
      if (item.studio) parts.push(item.studio);
      else if (item.directors) parts.push("导演 " + item.directors);
      if (item.doubanScore) parts.push("豆瓣 " + item.doubanScore);
      else if (item.tmdbScore) parts.push("TMDB " + item.tmdbScore);
      else if (item.bgmScore) parts.push("BGM " + item.bgmScore);
      return parts.join(" · ");
    }

    function buildProgressBlock(item) {
      const progressBox = document.createElement("div");
      progressBox.className = "progress-box";

      const progressRow = document.createElement("div");
      progressRow.className = "progress-row";

      if (isMovieSingleItem(item)) {
        const done = isItemDone(item);
        const progressLabel = document.createElement("span");
        progressLabel.className = "progress-text";
        if (done) {
          const s = document.createElement("strong");
          s.textContent = "已观看";
          progressLabel.append(s);
        } else {
          progressLabel.textContent = "未观看";
        }

        const epControls = document.createElement("div");
        epControls.className = "ep-controls";
        const toggleBtn = document.createElement("button");
        toggleBtn.className = "ep-btn" + (done ? "" : " primary");
        toggleBtn.type = "button";
        toggleBtn.textContent = done ? "取消已看" : "标记已看";
        toggleBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleMovieWatched(item, toggleBtn).catch((err) => showToast(err.message));
        });
        epControls.appendChild(toggleBtn);
        progressRow.append(progressLabel, epControls);

        const track = document.createElement("div");
        track.className = "bar-track";
        const fill = document.createElement("div");
        fill.className = "bar-fill" + (done ? " done" : "");
        fill.style.width = (done ? 100 : 0) + "%";
        track.appendChild(fill);
        progressBox.append(progressRow, track);
        return progressBox;
      }

      const pct = item.total > 0 ? Math.min(100, Math.round((item.watched / item.total) * 100)) : 0;
      const progressLabel = document.createElement("span");
      progressLabel.className = "progress-text";
      if (item.total > 0) {
        const s = document.createElement("strong");
        s.textContent = item.watched + " / " + item.total;
        progressLabel.append("已看 ", s, " 集 (" + pct + "%)");
      } else {
        const s = document.createElement("strong");
        s.textContent = String(item.watched);
        progressLabel.append("已看 ", s, " 集 · 总集数待定");
      }

      const epControls = document.createElement("div");
      epControls.className = "ep-controls";

      const minusBtn = document.createElement("button");
      minusBtn.className = "ep-btn";
      minusBtn.type = "button";
      minusBtn.textContent = "-1";
      minusBtn.disabled = (item.watched || 0) <= 0;
      minusBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        stepEpisode(item, -1, minusBtn).catch((err) => showToast(err.message));
      });

      const plusBtn = document.createElement("button");
      plusBtn.className = "ep-btn primary";
      plusBtn.type = "button";
      plusBtn.textContent = "+1 集";
      plusBtn.disabled = item.total > 0 && item.watched >= item.total;
      plusBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        stepEpisode(item, 1, plusBtn).catch((err) => showToast(err.message));
      });

      epControls.append(minusBtn, plusBtn);
      progressRow.append(progressLabel, epControls);

      const track = document.createElement("div");
      track.className = "bar-track";
      const fill = document.createElement("div");
      fill.className = "bar-fill" + (item.status === "已看完" || pct === 100 ? " done" : "");
      fill.style.width = (item.total > 0 ? pct : item.watched > 0 ? 15 : 0) + "%";
      track.appendChild(fill);
      progressBox.append(progressRow, track);
      return progressBox;
    }

    function buildStatusSelect(item) {
      const wrap = document.createElement("span");
      wrap.className = "status-select-wrap status-" + item.status;

      const statusSel = document.createElement("select");
      statusSel.className = "status-select";
      for (const st of ["在追", "想看", "已看完", "搁置"]) {
        const opt = document.createElement("option");
        opt.value = st;
        opt.textContent = st;
        if (item.status === st) opt.selected = true;
        statusSel.appendChild(opt);
      }
      statusSel.addEventListener("click", (e) => e.stopPropagation());
      statusSel.addEventListener("change", async (e) => {
        e.stopPropagation();
        try {
          await patchItem(item.id, { status: statusSel.value });
          showToast("状态已改为「" + statusSel.value + "」");
        } catch (err) {
          showToast(err.message);
          render();
        }
      });

      const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      chevron.setAttribute("class", "status-chevron");
      chevron.setAttribute("viewBox", "0 0 12 12");
      chevron.innerHTML = '<path d="M3 4.5l3 3 3-3"/>';

      wrap.append(statusSel, chevron);
      return wrap;
    }

    function createPosterWallCard(item) {
      const gradient = pickGradient(item.title || "");
      const card = document.createElement("article");
      card.className = "poster-wall-card";
      card.addEventListener("click", () => openDetail(item.id));

      const coverBox = document.createElement("div");
      coverBox.className = "poster-wall-cover";
      fillPosterElement(coverBox, item, gradient);

      const scrim = document.createElement("div");
      scrim.className = "poster-wall-scrim";
      coverBox.appendChild(scrim);

      const displayScore = item.rating ?? item.doubanScore ?? item.tmdbScore ?? item.bgmScore;
      if (displayScore !== null && displayScore !== undefined) {
        const sp = document.createElement("span");
        sp.className = "score-pill";
        sp.textContent = "★ " + displayScore;
        coverBox.appendChild(sp);
      }

      const stPill = document.createElement("span");
      stPill.className = "poster-status-pill st-" + item.status;
      stPill.textContent = item.status;
      coverBox.appendChild(stPill);

      // 海报悬浮播放按钮：先打开详情，再在详情内开始播放
      const playBtn = playPosterButton();
      playBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        openDetail(item.id);
        requestAnimationFrame(() => {
          startPlayByTitle(item.title, {
            key: item.id,
            mediaType: getItemMediaType(item),
            cover: item.cover || "",
            bgmId: item.bgmId || null,
            tmdbId: item.tmdbId || null,
            tmdbType: item.tmdbType || "",
            sourceId: item.sourceId || "",
            total: Number(item.total) || 0,
            originalTitle: item.originalTitle || "",
          });
        });
      });
      coverBox.appendChild(playBtn);

      const done = isItemDone(item);
      const isMovie = isMovieSingleItem(item);
      const qBtn = document.createElement("button");
      qBtn.type = "button";
      qBtn.className = "poster-quick-btn" + (done ? " done" : "");
      if (isMovie) {
        qBtn.textContent = done ? "✓ 已看" : "✓ 标为已看";
        qBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleMovieWatched(item, qBtn).catch((err) => showToast(err.message));
        });
      } else if (!done) {
        qBtn.textContent = "+1 集";
        qBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          stepEpisode(item, 1, qBtn).catch((err) => showToast(err.message));
        });
      } else {
        qBtn.textContent = "✓ 已完结";
        qBtn.disabled = true;
      }
      coverBox.appendChild(qBtn);

      const pct = isMovie
        ? (done ? 100 : 0)
        : (item.total > 0 ? Math.min(100, Math.round((item.watched / item.total) * 100)) : (item.watched > 0 ? 15 : 0));
      const progTrack = document.createElement("div");
      progTrack.className = "poster-wall-progress";
      const progFill = document.createElement("div");
      progFill.className = "poster-wall-progress-fill" + (done || pct === 100 ? " done" : "");
      progFill.style.width = pct + "%";
      progTrack.appendChild(progFill);
      coverBox.appendChild(progTrack);

      const info = document.createElement("div");
      info.className = "poster-wall-info";
      const titleEl = document.createElement("h3");
      titleEl.className = "poster-wall-title";
      titleEl.textContent = item.title;

      const metaEl = document.createElement("div");
      metaEl.className = "poster-wall-meta";
      if (isMovie) {
        metaEl.textContent = [done ? "已观看" : "未观看", item.airDate ? item.airDate.slice(0, 4) : ""].filter(Boolean).join(" · ");
      } else {
        metaEl.textContent = (item.total > 0 ? item.watched + " / " + item.total + " 集" : "已看 " + item.watched + " 集") +
          (item.studio ? " · " + item.studio : "");
      }

      info.append(titleEl, metaEl);
      card.append(coverBox, info);
      return card;
    }

    async function softDeleteItem(item) {
      if (pendingItemIds.has(item.id)) return;
      pendingItemIds.add(item.id);
      try {
        await api("/api/anime/" + encodeURIComponent(item.id), { method: "DELETE" });
        allItems = allItems.filter((x) => x.id !== item.id);
        lastDeletedItem = item;
        const restoreTarget = { ...item };
        let undone = false;
        if (activeDetailId === item.id) closeDetail();
        markRankingsDirty();
        render();
        showToast("已删除《" + item.title + "》", "撤销", async () => {
          if (undone) return;
          undone = true;
          if (lastDeletedItem && lastDeletedItem.id === restoreTarget.id) {
            lastDeletedItem = null;
          }
          try {
            const res = await api("/api/anime", {
              method: "POST",
              body: JSON.stringify(restoreTarget),
            });
            if (!allItems.some((x) => x.id === res.item.id)) {
              allItems.unshift(res.item);
            }
            markRankingsDirty();
            render();
            showToast("已恢复《" + res.item.title + "》");
          } catch (err) {
            undone = false;
            showToast("恢复失败：" + err.message);
          }
        }, 5500);
      } catch (err) {
        showToast(err.message);
      } finally {
        pendingItemIds.delete(item.id);
      }
    }

    function renderCards(items = getFilteredItems()) {
      updateViewButtons();
      cardsGrid.innerHTML = "";
      if (items.length === 0) {
        const hasChannelItems = getChannelItems().length > 0;
        const hasFilter = hasChannelItems && (activeStatus !== "全部" || activeTag || searchInput.value.trim());
        const msg = hasFilter
          ? "当前筛选条件下没有匹配的作品，试试清空筛选条件。"
          : activeChannel === "anime"
            ? "你的追番清单还是空的，去「最新动漫」挑几部或点右上角新增吧。"
            : "当前清单还没有收藏，可以切到「最新热门」一键加入或点右上角新增。";
        const acts = hasFilter
          ? [
              {
                label: "清空筛选条件",
                primary: true,
                onClick: () => {
                  activeStatus = "全部";
                  activeTag = "";
                  searchInput.value = "";
                  renderLibrary();
                },
              },
            ]
          : [
              {
                label: activeChannel === "anime" ? "逛逛最新动漫" : "去最新热门发现",
                primary: true,
                onClick: () => {
                  activeSubView = "discover";
                  syncUrlHash();
                  render();
                  const st = discoverState[activeChannel];
                  if (st && st.items.length === 0 && !st.loading) {
                    loadDiscover(activeChannel, false, false);
                  }
                },
              },
            ];
        cardsGrid.appendChild(
          buildEmptyState(
            '<rect x="2" y="7" width="20" height="15" rx="3"/><polyline points="17 2 12 7 7 2"/>',
            msg,
            acts
          )
        );
        return;
      }

      if (viewMode === "poster") {
        const wallFrag = document.createDocumentFragment();
        for (const item of items) {
          wallFrag.appendChild(createPosterWallCard(item));
        }
        cardsGrid.replaceChildren(wallFrag);
        return;
      }

      const cardsFrag = document.createDocumentFragment();
      for (const item of items) {
        const gradient = pickGradient(item.title || "");
        const card = document.createElement("article");
        card.className = "anime-card";
        card.addEventListener("click", () => openDetail(item.id));

        const accentBar = document.createElement("div");
        accentBar.className = "card-accent-bar status-bar-" + item.status;

        const body = document.createElement("div");
        body.className = "card-body";

        const head = document.createElement("div");
        head.className = "card-head";

        const identity = document.createElement("div");
        identity.className = "card-identity";
        const thumb = document.createElement("div");
        thumb.className = "poster-thumb";
        fillPosterElement(thumb, item, gradient);

        // 缩略图悬浮播放角标：打开详情并开始播放
        const thumbPlay = playPosterButton("mini");
        thumbPlay.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          openDetail(item.id);
          requestAnimationFrame(() => {
            startPlayByTitle(item.title, {
              key: item.id,
              mediaType: getItemMediaType(item),
              cover: item.cover || "",
              bgmId: item.bgmId || null,
              tmdbId: item.tmdbId || null,
              tmdbType: item.tmdbType || "",
              sourceId: item.sourceId || "",
              total: Number(item.total) || 0,
              originalTitle: item.originalTitle || "",
            });
          });
        });
        thumb.appendChild(thumbPlay);

        const titleWrap = document.createElement("div");
        titleWrap.className = "card-title-wrap";
        const titleEl = document.createElement("h3");
        titleEl.className = "card-title";
        titleEl.textContent = item.title;
        titleWrap.appendChild(titleEl);

        const subText = buildSubMetaText(item);
        if (subText) {
          const subEl = document.createElement("div");
          subEl.className = "card-sub-meta";
          subEl.textContent = subText;
          titleWrap.appendChild(subEl);
        }
        identity.append(thumb, titleWrap);

        head.append(identity, buildStatusSelect(item));

        const progressBox = buildProgressBlock(item);

        const tagsRow = document.createElement("div");
        tagsRow.className = "tags-row";
        if (item.rating !== null && item.rating !== undefined) {
          const rBadge = document.createElement("span");
          rBadge.className = "rating-badge";
          const star = createSvgIcon('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>');
          star.style.width = "12px";
          star.style.height = "12px";
          star.style.fill = "currentColor";
          rBadge.append(star, String(item.rating));
          tagsRow.appendChild(rBadge);
        }
        for (const t of item.tags || []) {
          const tagEl = document.createElement("button");
          tagEl.type = "button";
          tagEl.className = "tag" + (activeTag === t ? " active" : "");
          tagEl.textContent = t;
          tagEl.addEventListener("click", (e) => {
            e.stopPropagation();
            activeTag = activeTag === t ? "" : t;
            renderLibrary();
          });
          tagsRow.appendChild(tagEl);
        }

        const noteEl = document.createElement("p");
        noteEl.className = "card-note" + (item.note ? "" : " empty");
        noteEl.textContent = item.note || (item.summary ? item.summary : "点击卡片查看简介与封面详情");

        const foot = document.createElement("div");
        foot.className = "card-foot";
        const dateEl = document.createElement("span");
        dateEl.className = "date-label";
        const calIcon = createSvgIcon('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>');
        calIcon.style.width = "13px";
        calIcon.style.height = "13px";
        dateEl.append(calIcon, item.updatedAt || "-");

        const footBtns = document.createElement("div");
        footBtns.className = "foot-btns";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "ghost-btn";
        editBtn.append(createSvgIcon('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>'), "编辑");
        editBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openModal(item);
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "ghost-btn danger";
        delBtn.append(createSvgIcon('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>'), "删除");
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          softDeleteItem(item);
        });

        footBtns.append(editBtn, delBtn);
        foot.append(dateEl, footBtns);

        body.append(head, progressBox, tagsRow, noteEl, foot);
        card.append(accentBar, body);
        cardsFrag.appendChild(card);
      }
      cardsGrid.replaceChildren(cardsFrag);
    }

    function renderLibrary(skipSummary = false) {
      if (!skipSummary) renderSummary();
      const guestCta = document.getElementById("guestLibraryCta");
      const libInner = document.getElementById("libraryInner");
      if (!currentUser) {
        guestCta.classList.remove("hidden");
        libInner.classList.add("hidden");
        return;
      }
      guestCta.classList.add("hidden");
      libInner.classList.remove("hidden");
      const channelTotal = getChannelItems().length;
      const filtered = getFilteredItems();
      renderStats();
      renderTagFilterBar(filtered.length, channelTotal);
      renderCards(filtered);
    }

    function render() {
      renderNavigation();
      renderSummary();
      renderContinueWatching();
      if (activeChannel === "ranking") {
        renderRankingPanel();
      } else if (activeChannel === "iptv") {
        // IPTV view managed by loadWebIptvSources
      } else if (activeSubView === "discover") {
        renderDiscoverPanel();
      } else {
        renderLibrary(true);
      }
    }

    function setDetailNoteEditMode(editing, item = null) {
      isEditingDetailNote = editing;
      const noteBox = document.getElementById("detailNote");
      const editor = document.getElementById("detailNoteEditor");
      const editBtn = document.getElementById("detailNoteEditBtn");
      const input = document.getElementById("detailNoteInput");
      if (editing) {
        if (item) input.value = item.note || "";
        noteBox.classList.add("hidden");
        editBtn.classList.add("hidden");
        editor.classList.remove("hidden");
        input.focus();
      } else {
        editor.classList.add("hidden");
        noteBox.classList.remove("hidden");
        editBtn.classList.remove("hidden");
      }
    }

    function renderQuickRatingBar(item) {
      const bar = document.getElementById("detailQuickRating");
      bar.innerHTML = "";
      bar.classList.remove("hidden");
      const label = document.createElement("span");
      label.className = "quick-rating-label";
      label.textContent = "我的评分";
      bar.appendChild(label);

      const curScore = item.rating !== null && item.rating !== undefined ? Number(item.rating) : null;
      for (let n = 1; n <= 10; n++) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "rate-pill" + (curScore !== null && Math.round(curScore) === n ? " active" : "");
        b.textContent = String(n);
        b.addEventListener("click", async () => {
          if (pendingItemIds.has(item.id)) return;
          pendingItemIds.add(item.id);
          bar.querySelectorAll("button").forEach((el) => { el.disabled = true; });
          try {
            await patchItem(item.id, { rating: n });
            showToast("已评分 ★ " + n);
          } catch (err) {
            showToast(err.message);
          } finally {
            pendingItemIds.delete(item.id);
            bar.querySelectorAll("button").forEach((el) => { el.disabled = false; });
          }
        });
        bar.appendChild(b);
      }

      if (curScore !== null) {
        const clr = document.createElement("button");
        clr.type = "button";
        clr.className = "ghost-btn rate-clear";
        clr.textContent = "清除";
        clr.addEventListener("click", async () => {
          if (pendingItemIds.has(item.id)) return;
          pendingItemIds.add(item.id);
          bar.querySelectorAll("button").forEach((el) => { el.disabled = true; });
          try {
            await patchItem(item.id, { rating: null });
            showToast("已清除评分");
          } catch (err) {
            showToast(err.message);
          } finally {
            pendingItemIds.delete(item.id);
            bar.querySelectorAll("button").forEach((el) => { el.disabled = false; });
          }
        });
        bar.appendChild(clr);
      }
    }

    // 每次打开详情先清空「观看历程 / 系列关系」，避免残留上一条内容
    function resetDetailSidePanels() {
      detailHistorySeq++;
      detailSeriesSeq++;
      const hs = document.getElementById("detailHistorySection");
      const ht = document.getElementById("detailHistoryTimeline");
      if (hs) hs.classList.add("hidden");
      if (ht) ht.innerHTML = "";
      const ss = document.getElementById("detailSeriesSection");
      const sb = document.getElementById("detailSeriesBody");
      if (ss) ss.classList.add("hidden");
      if (sb) sb.innerHTML = "";
    }

    function renderSavedDetail(item) {
      const gradient = pickGradient(item.title || "");
      const banner = document.getElementById("detailBanner");
      const bannerImg = document.getElementById("detailBannerImg");
      const displayCover = toDisplayCover(item.cover);
      banner.style.background = gradient;
      if (displayCover) {
        bannerImg.src = displayCover;
        bannerImg.classList.remove("hidden");
      } else {
        bannerImg.removeAttribute("src");
        bannerImg.classList.add("hidden");
      }

      fillPosterElement(document.getElementById("detailPoster"), item, gradient);
      document.getElementById("detailTitle").textContent = item.title;

      const origEl = document.getElementById("detailOrig");
      origEl.textContent = item.originalTitle || "";
      origEl.classList.toggle("hidden", !item.originalTitle);

      const creditsEl = document.getElementById("detailCredits");
      const credits = [item.directors ? "导演：" + item.directors : "", item.actors ? "主演：" + item.actors : ""].filter(Boolean).join(" · ");
      creditsEl.textContent = credits;
      creditsEl.classList.toggle("hidden", !credits);

      const badges = document.getElementById("detailBadges");
      badges.innerHTML = "";
      badges.appendChild(buildStatusSelect(item));

      if (item.airDate) {
        const b = document.createElement("span");
        b.className = "meta-pill";
        b.textContent = (getItemMediaType(item) === "movie" ? "上映 " : "首播 ") + item.airDate;
        badges.appendChild(b);
      }
      if (item.studio) {
        const b = document.createElement("span");
        b.className = "meta-pill";
        b.textContent = item.studio;
        badges.appendChild(b);
      }
      if (item.doubanScore) {
        const b = document.createElement("span");
        b.className = "meta-pill douban";
        b.textContent = "豆瓣 ★ " + item.doubanScore;
        badges.appendChild(b);
      }
      if (item.tmdbScore) {
        const b = document.createElement("span");
        b.className = "meta-pill tmdb";
        b.textContent = "TMDB ★ " + item.tmdbScore;
        badges.appendChild(b);
      }
      if (item.bgmScore) {
        const b = document.createElement("span");
        b.className = "meta-pill bgm";
        b.textContent = "BGM ★ " + item.bgmScore + (item.bgmRank ? " (#" + item.bgmRank + ")" : "");
        badges.appendChild(b);
      }
      if (item.rating !== null && item.rating !== undefined) {
        const b = document.createElement("span");
        b.className = "rating-badge";
        b.textContent = "我的评分 ★ " + item.rating;
        badges.appendChild(b);
      }

      renderQuickRatingBar(item);

      const progWrap = document.getElementById("detailProgress");
      progWrap.innerHTML = "";
      progWrap.classList.remove("hidden");
      progWrap.appendChild(buildProgressBlock(item));

      const tagsWrap = document.getElementById("detailTags");
      tagsWrap.innerHTML = "";
      for (const t of item.tags || []) {
        const tagEl = document.createElement("button");
        tagEl.type = "button";
        tagEl.className = "tag" + (activeTag === t ? " active" : "");
        tagEl.textContent = t;
        tagEl.addEventListener("click", () => {
          activeChannel = getItemMediaType(item);
          activeSubView = "mine";
          activeTag = t;
          closeDetail();
          render();
        });
        tagsWrap.appendChild(tagEl);
      }

      const summaryEl = document.getElementById("detailSummary");
      if (item.summary) {
        summaryEl.textContent = item.summary;
        summaryEl.classList.remove("empty");
      } else {
        summaryEl.textContent = "暂无剧情简介。";
        summaryEl.classList.add("empty");
      }

      document.getElementById("detailNoteSection").classList.remove("hidden");
      const noteEl = document.getElementById("detailNote");
      noteEl.textContent = item.note || "暂无短评（点击此处快速记录）";
      noteEl.classList.toggle("empty", !item.note);
      setDetailNoteEditMode(false, item);

      document.getElementById("detailEnrichBtn").classList.remove("hidden");
      document.getElementById("detailPlayNowBtn").classList.remove("hidden");
      refreshDetailPlayBtn(item.id, item.title);
      document.getElementById("detailCollectWantBtn").classList.add("hidden");
      document.getElementById("detailCollectWatchBtn").classList.add("hidden");
      document.getElementById("detailGoSavedBtn").classList.add("hidden");
      document.getElementById("detailEditBtn").classList.remove("hidden");

      const extLink = document.getElementById("detailExtLink");
      if (item.tmdbId) {
        const tKind = item.tmdbType || (getItemMediaType(item) === "movie" ? "movie" : "tv");
        extLink.href = "https://www.themoviedb.org/" + encodeURIComponent(tKind) + "/" + encodeURIComponent(String(item.tmdbId));
        extLink.textContent = "在 TMDB 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else if (item.imdbId) {
        extLink.href = "https://www.imdb.com/title/" + encodeURIComponent(item.imdbId) + "/";
        extLink.textContent = "在 IMDb 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else if (item.doubanId) {
        extLink.href = "https://movie.douban.com/subject/" + encodeURIComponent(item.doubanId) + "/";
        extLink.textContent = "在豆瓣查看条目 ↗";
        extLink.classList.remove("hidden");
      } else if (item.bgmId) {
        extLink.href = "https://bgm.tv/subject/" + encodeURIComponent(String(item.bgmId));
        extLink.textContent = "在 Bangumi 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else {
        extLink.removeAttribute("href");
        extLink.classList.add("hidden");
      }
    }

    function renderDiscoverDetail(baseItem, detail = null, loading = false) {
      const merged = detail ? { ...baseItem, ...detail } : baseItem;
      const gradient = pickGradient(merged.title || "");
      const banner = document.getElementById("detailBanner");
      const bannerImg = document.getElementById("detailBannerImg");
      const displayCover = toDisplayCover(merged.cover);
      banner.style.background = gradient;
      if (displayCover) {
        bannerImg.src = displayCover;
        bannerImg.classList.remove("hidden");
      } else {
        bannerImg.removeAttribute("src");
        bannerImg.classList.add("hidden");
      }

      fillPosterElement(document.getElementById("detailPoster"), merged, gradient);
      document.getElementById("detailTitle").textContent = merged.title;

      const origEl = document.getElementById("detailOrig");
      origEl.textContent = merged.originalTitle || (detail ? "" : merged.subtitle || "");
      origEl.classList.toggle("hidden", !origEl.textContent);

      const bgmSubjType = Number((detail && detail.subjectType) || baseItem.subjectType) || 0;
      const isBook = bgmSubjType === 1;
      const isMusic = bgmSubjType === 3;
      const isGame = bgmSubjType === 4;
      const isNonVideo = isBook || isMusic || isGame;

      const creditsEl = document.getElementById("detailCredits");
      const credits = isNonVideo
        ? (merged.author ? (isBook ? "作者：" : isMusic ? "艺术家：" : "开发：") + merged.author : "")
        : [
            merged.directors ? "导演：" + merged.directors : "",
            merged.actors ? "主演：" + merged.actors : "",
          ]
            .filter(Boolean)
            .join(" · ");
      creditsEl.textContent = credits;
      creditsEl.classList.toggle("hidden", !credits);

      const badges = document.getElementById("detailBadges");
      badges.innerHTML = "";

      const typePill = document.createElement("span");
      typePill.className = "meta-pill";
      const nonVideoLabels = { 1: "📖 书籍", 3: "🎵 音乐", 4: "🎮 游戏" };
      if (nonVideoLabels[bgmSubjType]) {
        const plat = merged.platform && !["书籍", "音乐", "游戏"].includes(merged.platform) ? " · " + merged.platform : "";
        typePill.textContent = nonVideoLabels[bgmSubjType] + plat;
      } else {
        typePill.textContent = getMediaTypeMeta(merged.mediaType).label;
      }
      badges.appendChild(typePill);

      if (merged.airDate) {
        const b = document.createElement("span");
        b.className = "meta-pill";
        const datePrefix = isBook
          ? "出版 "
          : isMusic || isGame
            ? "发售 "
            : merged.mediaType === "movie"
              ? "上映 "
              : "首播 ";
        b.textContent = datePrefix + merged.airDate;
        badges.appendChild(b);
      }
      if (isBook) {
        if (merged.volumes > 0) {
          const b = document.createElement("span");
          b.className = "meta-pill";
          b.textContent = "共 " + merged.volumes + " 卷";
          badges.appendChild(b);
        }
      } else if (isMusic) {
        if (merged.episodesCount || merged.eps) {
          const b = document.createElement("span");
          b.className = "meta-pill";
          b.textContent = "共 " + (merged.episodesCount || merged.eps) + " 首";
          badges.appendChild(b);
        }
      } else if (!isGame && (merged.episodesCount || merged.eps) && merged.mediaType !== "movie") {
        const b = document.createElement("span");
        b.className = "meta-pill";
        b.textContent = "共 " + (merged.episodesCount || merged.eps) + " 集";
        badges.appendChild(b);
      }
      if (merged.studio) {
        const b = document.createElement("span");
        b.className = "meta-pill";
        b.textContent = merged.studio;
        badges.appendChild(b);
      }
      if (merged.score) {
        const b = document.createElement("span");
        const pillCls = merged.source === "tmdb" ? "tmdb" : merged.source === "cinemeta" ? "douban" : "bgm";
        const scorePrefix = merged.source === "tmdb" ? "TMDB ★ " : merged.source === "cinemeta" ? "IMDb ★ " : "BGM ★ ";
        b.className = "meta-pill " + pillCls;
        b.textContent =
          scorePrefix +
          merged.score +
          (merged.rank ? " (#" + merged.rank + ")" : "");
        badges.appendChild(b);
      }

      document.getElementById("detailQuickRating").classList.add("hidden");
      document.getElementById("detailProgress").classList.add("hidden");
      document.getElementById("detailNoteSection").classList.add("hidden");
      document.getElementById("detailEnrichBtn").classList.add("hidden");
      const playNowBtn = document.getElementById("detailPlayNowBtn");
      if (isNonVideo) {
        playNowBtn.classList.add("hidden");
      } else {
        playNowBtn.classList.remove("hidden");
        refreshDetailPlayBtn(getDiscoverKey(merged) || merged.title, merged.title);
      }
      document.getElementById("detailEditBtn").classList.add("hidden");

      const tagsWrap = document.getElementById("detailTags");
      tagsWrap.innerHTML = "";
      for (const t of (merged.genres && merged.genres.length ? merged.genres : merged.tags) || []) {
        const tagEl = document.createElement("span");
        tagEl.className = "tag";
        tagEl.textContent = t;
        tagsWrap.appendChild(tagEl);
      }

      const summaryEl = document.getElementById("detailSummary");
      const waitingChinese = loading && merged.source === "cinemeta" && !/[\u4e00-\u9fa5]/.test(merged.summary || "");
      if (merged.summary && !waitingChinese) {
        summaryEl.textContent = merged.summary;
        summaryEl.classList.remove("empty");
      } else {
        summaryEl.textContent = loading
          ? isNonVideo
            ? "正在加载条目简介..."
            : "正在加载中文剧情简介与演职员信息..."
          : isNonVideo
            ? "暂无简介"
            : "暂无剧情简介";
        summaryEl.classList.add("empty");
      }

      if (isNonVideo) {
        document.getElementById("detailCollectWantBtn").classList.add("hidden");
        document.getElementById("detailCollectWatchBtn").classList.add("hidden");
        document.getElementById("detailGoSavedBtn").classList.add("hidden");
      } else {
        const saved = findSavedMatch(merged.bgmId, merged.title, merged.mediaType, merged.tmdbId);
        document.getElementById("detailCollectWantBtn").classList.toggle("hidden", Boolean(saved));
        document.getElementById("detailCollectWatchBtn").classList.toggle("hidden", Boolean(saved) || merged.mediaType === "movie");
        const goBtn = document.getElementById("detailGoSavedBtn");
        goBtn.classList.toggle("hidden", !saved);
        if (saved) {
          goBtn.textContent = "✓ 已在清单（" + saved.status + "）· 去查看";
        }
      }

      const extLink = document.getElementById("detailExtLink");
      if (merged.url && isSafeHttpUrl(merged.url)) {
        extLink.href = merged.url;
        extLink.textContent =
          merged.source === "tmdb"
            ? "在 TMDB 查看条目 ↗"
            : merged.source === "cinemeta"
              ? "在 IMDb 查看条目 ↗"
              : "在 Bangumi 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else if (merged.tmdbId) {
        const tKind = merged.tmdbType || (merged.mediaType === "movie" ? "movie" : "tv");
        extLink.href = "https://www.themoviedb.org/" + encodeURIComponent(tKind) + "/" + encodeURIComponent(String(merged.tmdbId));
        extLink.textContent = "在 TMDB 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else if (merged.bgmId) {
        extLink.href = "https://bgm.tv/subject/" + encodeURIComponent(String(merged.bgmId));
        extLink.textContent = "在 Bangumi 查看条目 ↗";
        extLink.classList.remove("hidden");
      } else {
        extLink.removeAttribute("href");
        extLink.classList.add("hidden");
      }
    }

    async function enrichOne(id, force = false) {
      const data = await api("/api/anime/" + encodeURIComponent(id) + "/enrich", {
        method: "POST",
        body: JSON.stringify({ force }),
      });
      const idx = allItems.findIndex((x) => x.id === id);
      if (idx !== -1) allItems[idx] = data.item;
      markRankingsDirty();
      render();
      if (activeDetailMode === "saved" && activeDetailId === id) {
        renderSavedDetail(data.item);
      }
      return data.item;
    }

    // ======================================================================
    // 播放模块：第三方采集站搜索 + hls.js 播放
    // ======================================================================
    const playSearchInflight = new Map(); // kw -> Promise
    const playSearchCache = new Map(); // kw -> payload
    let hlsLoaderPromise = null;

    function loadHlsLib() {
      if (window.Hls) return Promise.resolve(window.Hls);
      if (hlsLoaderPromise) return hlsLoaderPromise;
      hlsLoaderPromise = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/hls.js@1.7.5/dist/hls.min.js";
        s.integrity = "sha384-OYXwUsBNRex9vwWB4Qxhv5BJQXmysScivKT6Q/AC3xiCOcczxtUcVMrTZ4DbM7M2";
        s.crossOrigin = "anonymous";
        s.async = true;
        s.onload = () => {
          if (window.Hls) resolve(window.Hls);
          else {
            hlsLoaderPromise = null;
            reject(new Error("hls.js 加载失败"));
          }
        };
        s.onerror = () => {
          hlsLoaderPromise = null;
          reject(new Error("hls.js 加载失败，请检查网络"));
        };
        document.head.appendChild(s);
      });
      return hlsLoaderPromise;
    }

    function playPosterButton(extraClass = "") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "poster-play-btn" + (extraClass ? " " + extraClass : "");
      btn.setAttribute("aria-label", "播放");
      btn.title = "播放";
      btn.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.54.84l10.28-6.86a1 1 0 0 0 0-1.68L9.54 4.3A1 1 0 0 0 8 5.14z"/></svg>';
      return btn;
    }

    function comparePlayResultsClient(a, b, bnsConnected) {
      const aBns = a?.source === "bainiaoshe";
      const bBns = b?.source === "bainiaoshe";
      if (aBns !== bBns) {
        if (bnsConnected === true) return aBns ? -1 : 1;
        return aBns ? 1 : -1;
      }
      const scoreDiff = (b.score || 0) - (a.score || 0);
      if (Math.abs(scoreDiff) > 5) return scoreDiff;
      const cdnDiff = (b.globalCdn ? 1 : 0) - (a.globalCdn ? 1 : 0);
      if (cdnDiff !== 0) return cdnDiff;
      if (scoreDiff !== 0) return scoreDiff;
      const epDiff = (b.epCount || 0) - (a.epCount || 0);
      if (epDiff !== 0) return epDiff;
      return (a.latency || 99999) - (b.latency || 99999);
    }

    async function searchPlayStream(keyword, { refresh = false, mediaType = "", signal, onEvent } = {}) {
      const kw = String(keyword || "").trim();
      if (!kw) return { keyword: "", results: [], errors: [] };
      const mt = String(mediaType || "").trim().toLowerCase();
      const includeBns = !mt || mt === "anime";
      const qs =
        "/api/play/search-stream?kw=" +
        encodeURIComponent(kw) +
        (mt ? "&mediaType=" + encodeURIComponent(mt) : "") +
        (includeBns ? "&includeBns=1" : "") +
        (refresh ? "&refresh=1" : "");
      const res = await fetch(qs, {
        signal,
        headers: { Accept: "text/event-stream" },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "搜索片源失败 (" + res.status + ")");
      }
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (!res.body || typeof res.body.getReader !== "function" || !ct.includes("text/event-stream")) {
        const fallback = await searchPlay(kw, refresh, mt);
        onEvent?.({ type: "start", totalSources: 1, cached: false });
        onEvent?.({
          type: "batch",
          source: "fallback",
          results: Array.isArray(fallback.results) ? fallback.results : [],
          completedSources: 1,
          totalSources: 1,
        });
        onEvent?.({
          type: "complete",
          errors: Array.isArray(fallback.errors) ? fallback.errors : [],
          bnsConnected: fallback.bnsConnected,
          completedSources: 1,
          totalSources: 1,
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let gotComplete = false;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const raw = line.slice(5).trim();
            if (!raw) continue;
            try {
              const msg = JSON.parse(raw);
              if (msg?.type === "complete") gotComplete = true;
              onEvent?.(msg);
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
        const tail = decoder.decode();
        if (tail) buffer += tail;
        if (buffer.trim().startsWith("data:")) {
          const raw = buffer.trim().slice(5).trim();
          if (raw) {
            try {
              const msg = JSON.parse(raw);
              if (msg?.type === "complete") gotComplete = true;
              onEvent?.(msg);
            } catch {}
          }
        }
        if (!gotComplete) {
          onEvent?.({ type: "complete", errors: [] });
        }
      } finally {
        try { reader.releaseLock(); } catch {}
      }
    }

    async function searchPlay(keyword, refresh = false, mediaType = "") {
      const kw = String(keyword || "").trim();
      if (!kw) return { keyword: "", results: [], errors: [] };
      const mt = String(mediaType || "").trim().toLowerCase();
      const includeBns = !mt || mt === "anime";
      const cacheKey = (mt || "any") + ":" + kw.toLowerCase();
      if (!refresh && playSearchCache.has(cacheKey)) return playSearchCache.get(cacheKey);
      if (playSearchInflight.has(cacheKey)) return playSearchInflight.get(cacheKey);
      const qs =
        "/api/play/search?kw=" +
        encodeURIComponent(kw) +
        (mt ? "&mediaType=" + encodeURIComponent(mt) : "") +
        (includeBns ? "&includeBns=1" : "") +
        (refresh ? "&refresh=1" : "");
      const p = api(qs)
        .then((data) => {
          const payload = { results: [], errors: [], ...data };
          setBoundedCache(playSearchCache, cacheKey, payload, 40);
          return payload;
        })
        .finally(() => playSearchInflight.delete(cacheKey));
      playSearchInflight.set(cacheKey, p);
      return p;
    }

    function shortPlaySearchKeyword(title) {
      return String(title || "")
        .replace(/[（(【\[][^）)】\]]*[）)】\]]/g, " ")
        .replace(/\s*(?:AI漫剧|Ai漫剧|ai漫剧|AI短剧|Ai短剧|漫剧|爽文短剧|短剧|完整版|未删减|合全集|全集|合集)\s*$/gi, "")
        .replace(/\s+/g, " ")
        .trim();
    }

    // 从标题里剥掉「第X季」「剧场版」等噪音，用于提高采集站命中率
    // 注意：本文件整体是一个模板字符串，正则里的反斜杠必须写成双份。
    function playSearchKeyword(title) {
      return String(title || "")
        .replace(/[（(【\[][^）)】\]]*[）)】\]]/g, " ")
        .replace(/\s*第\s*[0-9一二三四五六七八九十百]+\s*(?:部分|季度|季|期|部|篇|弹|章)\s*/g, " ")
        .replace(/\s*(?:Part\s*\.?\s*\d+|Season\s*\d+|Cour\s*\d+)\s*/gi, " ")
        .replace(/\s*(剧场版|电影版|TV版|特别篇|总集篇|OVA|OAD)\s*/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    /* ================= 播放核心（详情内嵌播放器） ================= */

    // 源开关一变就换命名空间，旧缓存自然失效（与后端 PLAY_SOURCES_VERSION 保持同值）
    const PLAY_CACHE_VERSION = "v6";
    const PLAY_CACHE_PREFIX = "anime_play_cache_" + PLAY_CACHE_VERSION + ":";
    const PLAY_PROGRESS_LS = "anime_play_progress_v1";
    const PLAY_SEEN_PREFIX = "anime_ep_seen_v1:";
    const PLAY_RATE_LS = "anime_play_rate_v1";
    const PLAY_SKIP_LS = "anime_play_skip_v1";
    const PLAY_ACTIVE_TAB_LS = "anime_play_active_tab_v1";
    const PLAY_TAB_ID = "tab_" + Math.random().toString(36).slice(2) + "_" + Date.now();
    const VALID_PLAY_RATES = [0.75, 1, 1.25, 1.5, 2];

    function readSavedPlayRate() {
      try {
        const n = Number(localStorage.getItem(PLAY_RATE_LS));
        return VALID_PLAY_RATES.includes(n) ? n : 1;
      } catch {
        return 1;
      }
    }

    let playSession = null; // { key, title, mediaType, results, srcIndex, epIndex, eps }
    let hlsInstance = null;
    let onPlayFatal = null; // 致命错误的兜底回调（自动切源 / 连播）
    let playSearchSeq = 0; // 防止旧请求覆盖新会话
    let playSearchAbortCtrl = null; // 中止进行中的 SSE 搜源
    let playUrlSeq = 0; // 防止异步 loadHlsLib() 后旧播放覆盖当前播放
    let pendingSeekHandler = null;
    let playBroadcastCh = null;
    let crossTabListenersBound = false;
    let playStallTimer = null;
    let stageToastTimer = null;
    let skipEditScope = "show"; // "show" | "global"
    let epListReversed = false;
    let epChunkIndex = 0;
    const EP_CHUNK_SIZE = 50;
    let sourcesExpanded = false;
    let episodeSynopsisSeq = 0;
    const episodeSynopsisCache = new Map();
    const episodeDescZhCache = new Map();
    let currentPlayRate = readSavedPlayRate();
    let progressSaveTimer = null;
    let remoteProgressSyncTimer = null;

    function pauseForOtherTab() {
      clearPlayStallTimer();
      const video = document.getElementById("dplayerVideo");
      if (video && !video.paused) {
        try { video.pause(); } catch {}
        const tip = document.getElementById("dplayerTip");
        if (tip) {
          tip.textContent = "已在其他标签页开始播放，当前页面已自动暂停";
          tip.classList.remove("error");
        }
      }
    }

    function ensurePlayBroadcastChannel() {
      if (playBroadcastCh || typeof BroadcastChannel !== "function") return playBroadcastCh;
      try {
        playBroadcastCh = new BroadcastChannel("anime_tracker_play_v1");
        playBroadcastCh.onmessage = (ev) => {
          const msg = ev && ev.data;
          if (msg && msg.type === "play" && msg.tabId !== PLAY_TAB_ID) {
            pauseForOtherTab();
          }
        };
      } catch {}
      return playBroadcastCh;
    }

    function bindCrossTabPlayLock() {
      if (crossTabListenersBound) return;
      crossTabListenersBound = true;
      ensurePlayBroadcastChannel();
      window.addEventListener("storage", (ev) => {
        if (ev.key === PLAY_ACTIVE_TAB_LS && ev.newValue && !String(ev.newValue).startsWith(PLAY_TAB_ID + ":")) {
          pauseForOtherTab();
        }
        if (ev.key === PLAY_PROGRESS_LS) {
          localProgressCache = null;
        }
      });
      window.addEventListener("pagehide", () => {
        flushLocalProgress();
        if (playSession) teardownPlayer();
      });
    }

    function notifyOtherTabsPlaying() {
      bindCrossTabPlayLock();
      const ch = ensurePlayBroadcastChannel();
      if (ch) {
        try { ch.postMessage({ type: "play", tabId: PLAY_TAB_ID, ts: Date.now() }); } catch {}
      }
      try { localStorage.setItem(PLAY_ACTIVE_TAB_LS, PLAY_TAB_ID + ":" + Date.now()); } catch {}
    }

    function applyPlayRate(rate) {
      const next = VALID_PLAY_RATES.includes(Number(rate)) ? Number(rate) : 1;
      currentPlayRate = next;
      try { localStorage.setItem(PLAY_RATE_LS, String(next)); } catch {}
      const video = document.getElementById("dplayerVideo");
      if (video) {
        try { video.playbackRate = next; } catch {}
      }
      document.querySelectorAll("#dplayerSpeedGroup .dplayer-speed-btn").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.rate) === next);
      });
    }

    /* ---------- 本地进度（含秒级断点） ---------- */

    let localProgressCache = null;
    let localProgressDirty = false;
    let localProgressFlushTimer = null;

    function readLocalProgress() {
      if (localProgressCache !== null) return localProgressCache;
      try {
        const raw = JSON.parse(localStorage.getItem(PLAY_PROGRESS_LS) || "{}");
        localProgressCache = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
      } catch {
        localProgressCache = {};
      }
      return localProgressCache;
    }

    function flushLocalProgress() {
      if (localProgressFlushTimer) {
        clearTimeout(localProgressFlushTimer);
        localProgressFlushTimer = null;
      }
      if (!localProgressDirty || !localProgressCache) return;
      try {
        localStorage.setItem(PLAY_PROGRESS_LS, JSON.stringify(localProgressCache));
      } catch {}
      localProgressDirty = false;
    }

    function writeLocalProgress(map, immediate = false) {
      localProgressCache = map;
      localProgressDirty = true;
      if (immediate) {
        flushLocalProgress();
      } else if (!localProgressFlushTimer) {
        localProgressFlushTimer = setTimeout(flushLocalProgress, 3000);
      }
    }

    function getLocalProgress(key) {
      if (!key) return null;
      const rec = readLocalProgress()[key];
      return rec && typeof rec === "object" ? rec : null;
    }

    function saveLocalProgress(patch) {
      if (!playSession || !playSession.key) return;
      const map = readLocalProgress();
      const prev = map[playSession.key] || {};
      map[playSession.key] = { ...prev, ...patch, title: playSession.title, updatedAt: Date.now() };
      // 只保留最近 120 条，防 localStorage 膨胀
      const keys = Object.keys(map);
      if (keys.length > 120) {
        keys
          .sort((a, b) => Number(map[b].updatedAt || 0) - Number(map[a].updatedAt || 0))
          .slice(120)
          .forEach((k) => delete map[k]);
      }
      writeLocalProgress(map);
    }

    // 服务端只存精简记录（用于跨设备「上次看到第几集」）
    // opts.position / opts.duration 可显式覆盖（切集瞬间 video 还停留在上一集的秒数）
    function pushProgressToServer(opts = {}) {
      if (!currentUser || !playSession || !playSession.key) return;
      const cur = playSession.results[playSession.srcIndex];
      const ep = playSession.eps[playSession.epIndex];
      if (!cur || !ep) return;
      const video = document.getElementById("dplayerVideo");
      const position = typeof opts.position === "number"
        ? opts.position
        : video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const duration = typeof opts.duration === "number"
        ? opts.duration
        : video && Number.isFinite(video.duration) ? video.duration : 0;
      const matchedItem =
        Array.isArray(allItems)
          ? allItems.find((it) => it && (it.id === playSession.key || (playSession.bgmId && Number(it.bgmId) === Number(playSession.bgmId)) || (playSession.tmdbId && Number(it.tmdbId) === Number(playSession.tmdbId))))
          : null;
      const seenSet = readSeenEps(playSession.key);
      const watchedEps = Array.from(
        new Set(
          [...seenSet]
            .map((k) => (/^e(\d+)$/.exec(String(k)) ? Number(RegExp.$1) : 0))
            .concat([epOrder(ep.label) || 0])
            .filter((n) => Number.isFinite(n) && n > 0 && n <= 9999)
        )
      )
        .sort((a, b) => a - b)
        .slice(0, 200);
      const skipEff = getEffectiveSkipConfig(playSession.key, playSession.mediaType);
      const payload = {
        key: playSession.key,
        title: playSession.title,
        mediaType: playSession.mediaType || "anime",
        cover: playSession.cover || matchedItem?.cover || "",
        bgmId: Number(playSession.bgmId || matchedItem?.bgmId) || null,
        tmdbId: Number(playSession.tmdbId || matchedItem?.tmdbId) || null,
        tmdbType: playSession.tmdbType || matchedItem?.tmdbType || "",
        sourceId: playSession.sourceId || matchedItem?.sourceId || "",
        total: Number(playSession.total || matchedItem?.total) || 0,
        source: cur.source,
        sourceName: cur.sourceName,
        sourceTitle: cur.title,
        epIndex: playSession.epIndex,
        epLabel: ep.label,
        position: position,
        duration: duration,
        watchedEps,
      };
      if (skipEff.isCustom) {
        payload.skipIntro = skipEff.autoSkipIntro ? sanitizeSkipSec(skipEff.introSec, 0) : 0;
        payload.skipOutro = skipEff.autoSkipOutro ? sanitizeSkipSec(skipEff.outroSec, 0) : 0;
      }
      clearTimeout(remoteProgressSyncTimer);
      const fire = () => {
        api("/api/play/progress", { method: "PUT", body: JSON.stringify(payload) })
          .then((data) => {
            if (data && data.record) {
              remoteProgressCache[payload.key] = data.record;
              if (typeof renderContinueWatching === "function") renderContinueWatching();
            }
          })
          .catch(() => {});
      };
      // 逻辑动作（切集 / 关闭）立即同步，播放中拖动则节流
      if (opts.immediate) fire();
      else remoteProgressSyncTimer = setTimeout(fire, 4000);
    }

    let remoteProgressCache = {}; // key -> record（当前会话内的服务端记录镜像）
    let remoteProgressLoaded = false;
    let remoteProgressPromise = null;

    function mergeRemoteProgressMetadata(itemsMap) {
      if (!itemsMap || typeof itemsMap !== "object") return;
      const skipStore = readSkipStore();
      let skipDirty = false;
      for (const [k, rec] of Object.entries(itemsMap)) {
        if (!rec || typeof rec !== "object") continue;
        // 合并服务端已看集数到本地标记
        if (Array.isArray(rec.watchedEps) && rec.watchedEps.length > 0) {
          const seen = readSeenEps(k);
          let changed = false;
          for (const n of rec.watchedEps) {
            const num = Math.round(Number(n));
            if (num > 0 && num <= 9999) {
              const sk = "e" + num;
              if (!seen.has(sk)) {
                seen.add(sk);
                changed = true;
              }
            }
          }
          if (changed) {
            try {
              localStorage.setItem(PLAY_SEEN_PREFIX + k, JSON.stringify([...seen].slice(-400)));
            } catch {}
          }
        }
        // 本地尚无独立片头片尾覆盖时，继承云端记录
        const rIntro = Number(rec.skipIntro) || 0;
        const rOutro = Number(rec.skipOutro) || 0;
        if ((rIntro > 0 || rOutro > 0) && !skipStore.perShow[k]) {
          skipStore.perShow[k] = {
            autoSkipIntro: rIntro > 0,
            introSec: rIntro > 0 ? sanitizeSkipSec(rIntro, 90) : skipStore.global.introSec,
            autoSkipOutro: rOutro > 0,
            outroSec: rOutro > 0 ? sanitizeSkipSec(rOutro, 90) : skipStore.global.outroSec,
          };
          skipDirty = true;
        }
      }
      if (skipDirty) writeSkipStore(skipStore);
    }

    async function loadRemoteProgress(force = false) {
      if (!currentUser) {
        remoteProgressCache = {};
        remoteProgressLoaded = false;
        return {};
      }
      if (!force && remoteProgressLoaded) return remoteProgressCache;
      if (!force && remoteProgressPromise) return remoteProgressPromise;
      remoteProgressPromise = (async () => {
        try {
          const data = await api("/api/play/progress");
          remoteProgressCache = data && data.items ? data.items : {};
          remoteProgressLoaded = true;
          mergeRemoteProgressMetadata(remoteProgressCache);
        } catch {
          remoteProgressCache = {};
          remoteProgressLoaded = false;
        } finally {
          remoteProgressPromise = null;
        }
        return remoteProgressCache;
      })();
      return remoteProgressPromise;
    }

    function normalizeContinueTitle(t) {
      return String(t || "")
        .toLowerCase()
        .replace(/[\s\-_:：·・!！?？.,，。'"“”‘’()（）\[\]【】]/g, "");
    }

    const CONTINUE_COVER_CACHE_LS = "anime_continue_cover_cache_v1";
    const continueCoverTried = new Set();
    let continueCoverCacheMem = null;

    function readContinueCoverCache() {
      if (continueCoverCacheMem) return continueCoverCacheMem;
      try {
        const raw = JSON.parse(localStorage.getItem(CONTINUE_COVER_CACHE_LS) || "{}");
        continueCoverCacheMem = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
      } catch {
        continueCoverCacheMem = {};
      }
      return continueCoverCacheMem;
    }

    function saveContinueCoverCacheEntry(recKey, normTitle, coverUrl) {
      if (!coverUrl || !isSafeHttpUrl(coverUrl)) return;
      const cache = readContinueCoverCache();
      if (recKey) cache["k:" + recKey] = coverUrl;
      if (normTitle) cache["t:" + normTitle] = coverUrl;
      const keys = Object.keys(cache);
      if (keys.length > 200) {
        keys.slice(0, keys.length - 200).forEach((k) => delete cache[k]);
      }
      try {
        localStorage.setItem(CONTINUE_COVER_CACHE_LS, JSON.stringify(cache));
      } catch {}
    }

    function enrichContinueCover(rec) {
      if (rec.cover && isSafeHttpUrl(rec.cover)) return rec.cover;
      const nt = normalizeContinueTitle(rec.title || "");
      const nst = normalizeContinueTitle(rec.sourceTitle || "");
      const findInList = (list) => {
        if (!Array.isArray(list)) return "";
        for (const it of list) {
          if (!it || !it.cover || !isSafeHttpUrl(it.cover)) continue;
          if (rec.key && (String(it.id || "") === String(rec.key) || String(it.sourceId || "") === String(rec.key))) return it.cover;
          if (rec.bgmId && Number(it.bgmId) === Number(rec.bgmId)) return it.cover;
          if (rec.tmdbId && Number(it.tmdbId) === Number(rec.tmdbId)) return it.cover;
          const itTitle = normalizeContinueTitle(it.title || "");
          if (itTitle && ((nt && itTitle === nt) || (nst && itTitle === nst))) return it.cover;
        }
        return "";
      };
      const hitSaved = findInList(allItems);
      if (hitSaved) return hitSaved;
      for (const cached of discoverCache.values()) {
        const hitDisc = findInList(cached?.items);
        if (hitDisc) return hitDisc;
      }
      const coverCache = readContinueCoverCache();
      if (rec.key && coverCache["k:" + rec.key] && isSafeHttpUrl(coverCache["k:" + rec.key])) {
        return coverCache["k:" + rec.key];
      }
      if (nt && coverCache["t:" + nt] && isSafeHttpUrl(coverCache["t:" + nt])) {
        return coverCache["t:" + nt];
      }
      return "";
    }

    async function lookupCoverForContinueEntry(rec) {
      const mt = rec.mediaType || "anime";
      if (rec.bgmId) {
        try {
          const det = await api(
            "/api/discover/detail?kind=" + encodeURIComponent(mt) + "&id=" + encodeURIComponent(String(rec.bgmId))
          );
          if (det && det.cover && isSafeHttpUrl(det.cover)) {
            return { cover: det.cover, bgmId: Number(rec.bgmId) };
          }
        } catch {}
      } else if (rec.tmdbId) {
        try {
          const tType = rec.tmdbType === "movie" ? "movie" : "tv";
          const det = await api(
            "/api/discover/detail?kind=" + encodeURIComponent(mt || tType) + "&id=" + encodeURIComponent("tmdb:" + tType + ":" + rec.tmdbId)
          );
          if (det && det.cover && isSafeHttpUrl(det.cover)) {
            return { cover: det.cover, tmdbId: Number(rec.tmdbId), tmdbType: tType };
          }
        } catch {}
      }
      const queries = [];
      const rawTitle = String(rec.title || "").trim();
      const shortKw = playSearchKeyword(rawTitle);
      if (rawTitle) queries.push(rawTitle);
      if (shortKw && shortKw !== rawTitle) queries.push(shortKw);
      for (const q of queries) {
        try {
          const res = await api(
            "/api/meta/search?q=" + encodeURIComponent(q) + "&mediaType=" + encodeURIComponent(mt) + "&source=auto"
          );
          const list = Array.isArray(res?.results) ? res.results : [];
          const hit = list.find((r) => r && r.cover && isSafeHttpUrl(r.cover));
          if (hit) {
            return {
              cover: hit.cover,
              bgmId: Number(hit.bgmId) || null,
              tmdbId: Number(hit.tmdbId) || null,
              tmdbType: hit.tmdbType === "movie" || hit.tmdbType === "tv" ? hit.tmdbType : "",
            };
          }
        } catch {}
      }
      return null;
    }

    let continueHydrateRunning = false;
    async function hydrateMissingContinueCovers(entries) {
      if (!currentUser || continueHydrateRunning || !Array.isArray(entries)) return;
      const targets = entries
        .filter((r) => r && r.key && !r.cover && !continueCoverTried.has(r.key))
        .slice(0, 6);
      if (targets.length === 0) return;
      continueHydrateRunning = true;
      targets.forEach((r) => continueCoverTried.add(r.key));
      let updatedAny = false;
      try {
        await Promise.all(
          targets.map(async (rec) => {
            const hit = await lookupCoverForContinueEntry(rec);
            if (!hit || !hit.cover) return;
            const nt = normalizeContinueTitle(rec.title || "");
            saveContinueCoverCacheEntry(rec.key, nt, hit.cover);
            const remotePrev = remoteProgressCache[rec.key];
            if (remotePrev && typeof remotePrev === "object") {
              remotePrev.cover = hit.cover;
              if (!remotePrev.bgmId && hit.bgmId) remotePrev.bgmId = hit.bgmId;
              if (!remotePrev.tmdbId && hit.tmdbId) {
                remotePrev.tmdbId = hit.tmdbId;
                if (!remotePrev.tmdbType && hit.tmdbType) remotePrev.tmdbType = hit.tmdbType;
              }
            }
            const localMap = readLocalProgress();
            const localPrev = localMap[rec.key];
            if (localPrev && typeof localPrev === "object") {
              localPrev.cover = hit.cover;
              if (!localPrev.bgmId && hit.bgmId) localPrev.bgmId = hit.bgmId;
              if (!localPrev.tmdbId && hit.tmdbId) {
                localPrev.tmdbId = hit.tmdbId;
                if (!localPrev.tmdbType && hit.tmdbType) localPrev.tmdbType = hit.tmdbType;
              }
              writeLocalProgress(localMap);
            }
            updatedAny = true;
            // 回写云端进度并完整保留原有字段，使 Web / iOS / tvOS 三端共享海报
            const base = remotePrev && typeof remotePrev === "object" ? { ...rec, ...remotePrev } : { ...rec };
            const payload = {
              key: rec.key,
              title: base.title || rec.title,
              mediaType: base.mediaType || rec.mediaType || "anime",
              cover: hit.cover,
              source: base.source || "",
              sourceName: base.sourceName || "",
              sourceTitle: base.sourceTitle || "",
              sourceId: base.sourceId || "",
              epIndex: Number(base.epIndex) || 0,
              epLabel: base.epLabel || "",
              position: Number(base.position) || 0,
              duration: Number(base.duration) || 0,
              total: Number(base.total) || 0,
              bgmId: Number(base.bgmId || hit.bgmId) || null,
              tmdbId: Number(base.tmdbId || hit.tmdbId) || null,
              tmdbType: base.tmdbType || hit.tmdbType || "",
              watchedEps: Array.isArray(base.watchedEps) ? base.watchedEps : [],
            };
            api("/api/play/progress", { method: "PUT", body: JSON.stringify(payload) })
              .then((res) => {
                if (res && res.record) remoteProgressCache[rec.key] = res.record;
              })
              .catch(() => {});
          })
        );
      } finally {
        continueHydrateRunning = false;
      }
      if (updatedAny) {
        renderContinueWatching();
      }
    }

    function getContinueWatchingEntries() {
      const merged = new Map();
      const ingest = (key, rec, isLocal) => {
        if (!rec || typeof rec !== "object" || !rec.title) return;
        const k = String(key || rec.key || "").trim();
        if (!k) return;
        const ts = isLocal
          ? Number(rec.updatedAt || 0)
          : (typeof rec.updatedAt === "number" ? rec.updatedAt : Date.parse(rec.updatedAt || "") || 0);
        const entry = { ...rec, key: k, _ts: ts };
        const prev = merged.get(k);
        if (!prev || ts >= prev._ts) {
          merged.set(k, {
            ...(prev || {}),
            ...entry,
            cover: entry.cover || prev?.cover || "",
            bgmId: entry.bgmId || prev?.bgmId || null,
            tmdbId: entry.tmdbId || prev?.tmdbId || null,
            tmdbType: entry.tmdbType || prev?.tmdbType || "",
            sourceId: entry.sourceId || prev?.sourceId || "",
            total: Number(entry.total || prev?.total) || 0,
            _ts: Math.max(ts, prev?._ts || 0),
          });
        } else if (!prev.cover && entry.cover) {
          prev.cover = entry.cover;
        }
      };
      Object.entries(remoteProgressCache || {}).forEach(([k, r]) => ingest(k, r, false));
      Object.entries(readLocalProgress() || {}).forEach(([k, r]) => ingest(k, r, true));

      const dedup = [];
      const seenTitles = new Set();
      Array.from(merged.values())
        .sort((a, b) => (b._ts || 0) - (a._ts || 0))
        .forEach((rec) => {
          const nt = normalizeContinueTitle(rec.title);
          if (nt && seenTitles.has(nt)) return;
          if (nt) seenTitles.add(nt);
          rec.cover = enrichContinueCover(rec);
          dedup.push(rec);
        });
      return dedup.slice(0, 15);
    }

    async function removeContinueWatchingEntry(key) {
      if (!key) return;
      const localMap = readLocalProgress();
      if (Object.prototype.hasOwnProperty.call(localMap, key)) {
        delete localMap[key];
        writeLocalProgress(localMap, true);
      }
      if (Object.prototype.hasOwnProperty.call(remoteProgressCache, key)) {
        delete remoteProgressCache[key];
      }
      renderContinueWatching();
      if (currentUser) {
        api("/api/play/progress?key=" + encodeURIComponent(key), { method: "DELETE" }).catch(() => {});
      }
    }

    function renderContinueWatching() {
      const section = document.getElementById("continueWatchingSection");
      const rail = document.getElementById("continueWatchingRail");
      const countEl = document.getElementById("continueWatchingCount");
      if (!section || !rail) return;
      const hideInChannel = activeChannel === "ranking" || activeChannel === "iptv";
      if (!currentUser || hideInChannel) {
        section.classList.add("hidden");
        return;
      }
      const list = getContinueWatchingEntries();
      if (list.length === 0) {
        section.classList.add("hidden");
        rail.innerHTML = "";
        return;
      }
      section.classList.remove("hidden");
      if (countEl) countEl.textContent = list.length + " 部";
      const frag = document.createDocumentFragment();
      for (const rec of list) {
        const card = document.createElement("div");
        card.className = "continue-card";
        card.title = rec.title + (rec.epLabel ? " · " + rec.epLabel : "");

        const poster = document.createElement("div");
        poster.className = "continue-poster";
        poster.style.background = pickGradient(rec.title || "");
        const coverSrc = rec.cover ? toDisplayCover(rec.cover) : "";
        if (coverSrc) {
          const img = document.createElement("img");
          img.src = coverSrc;
          img.alt = rec.title || "";
          img.loading = "lazy";
          img.referrerPolicy = "no-referrer";
          img.addEventListener("error", () => img.remove());
          poster.appendChild(img);
        } else {
          const fallback = document.createElement("span");
          fallback.className = "continue-poster-fallback";
          fallback.textContent = rec.title || "继续观看";
          poster.appendChild(fallback);
        }

        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "continue-remove-btn";
        rmBtn.title = "移除续播记录";
        rmBtn.setAttribute("aria-label", "移除续播记录");
        rmBtn.textContent = "×";
        rmBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          removeContinueWatchingEntry(rec.key);
        });
        poster.appendChild(rmBtn);

        const pos = Number(rec.position) || 0;
        const dur = Number(rec.duration) || 0;
        const epBadge = document.createElement("span");
        epBadge.className = "continue-ep-badge";
        epBadge.textContent = rec.epLabel || "继续观看";
        poster.appendChild(epBadge);

        if (dur > 10 && pos > 0) {
          const pct = Math.min(100, Math.max(4, Math.round((pos / dur) * 100)));
          const track = document.createElement("div");
          track.className = "continue-progress-track";
          const fill = document.createElement("div");
          fill.className = "continue-progress-fill";
          fill.style.width = pct + "%";
          track.appendChild(fill);
          poster.appendChild(track);
        }

        const titleEl = document.createElement("div");
        titleEl.className = "continue-title";
        titleEl.textContent = rec.title;

        const metaEl = document.createElement("div");
        metaEl.className = "continue-meta";
        metaEl.textContent = [
          pos > 3 ? "看到 " + formatDuration(pos) : "",
          rec.sourceName || "",
        ].filter(Boolean).join(" · ") || "点击继续播放";

        card.append(poster, titleEl, metaEl);
        card.addEventListener("click", () => {
          const saved = allItems.find(
            (it) =>
              it &&
              (it.id === rec.key ||
                (rec.bgmId && Number(it.bgmId) === Number(rec.bgmId)) ||
                (rec.tmdbId && Number(it.tmdbId) === Number(rec.tmdbId)) ||
                normalizeContinueTitle(it.title) === normalizeContinueTitle(rec.title))
          );
          if (saved) {
            openDetail(saved.id);
            requestAnimationFrame(() => {
              startPlayByTitle(saved.title, {
                key: saved.id,
                mediaType: getItemMediaType(saved),
                cover: saved.cover || rec.cover || "",
                bgmId: saved.bgmId || rec.bgmId || null,
                tmdbId: saved.tmdbId || rec.tmdbId || null,
                tmdbType: saved.tmdbType || rec.tmdbType || "",
                sourceId: saved.sourceId || rec.sourceId || "",
                total: Number(saved.total || rec.total) || 0,
                originalTitle: saved.originalTitle || "",
              });
            });
          } else {
            const discItem = {
              source: rec.tmdbId ? "tmdb" : rec.bgmId ? "bgm" : "custom",
              sourceId: rec.sourceId || (rec.tmdbId ? "tmdb:" + (rec.tmdbType === "movie" ? "movie" : "tv") + ":" + rec.tmdbId : rec.bgmId ? String(rec.bgmId) : ""),
              mediaType: rec.mediaType || "anime",
              title: rec.title,
              cover: rec.cover || "",
              bgmId: rec.bgmId || undefined,
              tmdbId: rec.tmdbId || undefined,
              tmdbType: rec.tmdbType || undefined,
            };
            openDiscoverDetail(discItem);
            requestAnimationFrame(() => {
              startPlayByTitle(rec.title, {
                key: rec.key,
                mediaType: rec.mediaType || "anime",
                cover: rec.cover || "",
                bgmId: rec.bgmId || null,
                tmdbId: rec.tmdbId || null,
                tmdbType: rec.tmdbType || "",
                sourceId: rec.sourceId || "",
                total: Number(rec.total) || 0,
              });
            });
          }
        });
        frag.appendChild(card);
      }
      rail.replaceChildren(frag);
      hydrateMissingContinueCovers(list);
    }

    /** 合并本地（有秒数）与服务端（跨设备）记录 */
    function resolveProgress(key, title) {
      const local = getLocalProgress(key);
      const remote = remoteProgressCache[key];
      if (local && remote) {
        return Number(local.updatedAt || 0) > Date.parse(remote.updatedAt || 0) ? local : { ...remote, updatedAt: Date.parse(remote.updatedAt || 0) || 0 };
      }
      if (local) return local;
      if (remote) return { ...remote, updatedAt: Date.parse(remote.updatedAt || 0) || 0 };
      // 退化为按标题匹配（列表里改过标题时仍能续上）
      const hit = Object.values({ ...remoteProgressCache, ...readLocalProgress() }).find(
        (r) => r && r.title && title && r.title === title
      );
      return hit || null;
    }

    /* ---------- 已看集数标记 ---------- */

    function readSeenEps(key) {
      if (!key) return new Set();
      try {
        const raw = JSON.parse(localStorage.getItem(PLAY_SEEN_PREFIX + key) || "[]");
        return new Set(Array.isArray(raw) ? raw.map(String) : []);
      } catch {
        return new Set();
      }
    }

    function markSeenEp(key, fingerprint) {
      if (!key || !fingerprint) return;
      const seen = readSeenEps(key);
      if (seen.has(fingerprint)) return;
      seen.add(fingerprint);
      try {
        localStorage.setItem(PLAY_SEEN_PREFIX + key, JSON.stringify([...seen].slice(-400)));
      } catch {}
    }

    /* ---------- 搜索缓存（sessionStorage，刷新后仍可秒开） ---------- */

    // 已下线片源：source 键名 + URL 域名，命中任一即视为脏缓存丢弃
    const DEAD_SOURCE_KEYS = ["bdzy", "modu", "360zy", "tyys", "zuid"];
    const DEAD_SOURCE_HOSTS = ["bdzybf22.com"];

    function cacheEntryIsStale(obj) {
      const results = (obj && obj.results) || [];
      return results.some((r) => {
        if (DEAD_SOURCE_KEYS.includes(String(r.source || ""))) return true;
        let urls = [];
        try { urls = flattenEps(r).map((e) => String(e.url || "")); } catch { return false; }
        return urls.some((u) => DEAD_SOURCE_HOSTS.some((h) => u.includes(h)));
      });
    }

    function readSearchCache(kw) {
      try {
        const raw = sessionStorage.getItem(PLAY_CACHE_PREFIX + kw.toLowerCase());
        if (!raw) return null;
        const obj = JSON.parse(raw);
        if (!obj || !Array.isArray(obj.results)) return null;
        if (Date.now() - Number(obj.ts || 0) > 30 * 60 * 1000) return null;
        // 老版本缓存里可能还留着已下线片源，直接作废重新搜
        if (cacheEntryIsStale(obj)) return null;
        return obj;
      } catch {
        return null;
      }
    }

    function writeSearchCache(kw, payload) {
      try {
        sessionStorage.setItem(
          PLAY_CACHE_PREFIX + kw.toLowerCase(),
          JSON.stringify({ ts: Date.now(), results: payload.results || [], errors: payload.errors || [] })
        );
      } catch {}
    }

    /* ---------- 工具 ---------- */

    function flattenEps(source) {
      const groups = Array.isArray(source?.groups) ? source.groups : [];
      if (groups.length === 0) return [];
      const nonEmpty = [];
      for (let gi = 0; gi < groups.length; gi++) {
        const eps = Array.isArray(groups[gi]) ? groups[gi].filter((ep) => ep && ep.url) : [];
        if (eps.length === 0) continue;
        const hasM3u8 = eps.some((ep) => /\.m3u8(\?|$)/i.test(String(ep.url || "")));
        nonEmpty.push({ gi, eps, hasM3u8 });
      }
      if (nonEmpty.length === 0) return [];
      const m3u8Groups = nonEmpty.filter((g) => g.hasM3u8);
      const candidates = m3u8Groups.length > 0 ? m3u8Groups : nonEmpty;
      let best = candidates[0];
      for (let i = 1; i < candidates.length; i++) {
        if (candidates[i].eps.length > best.eps.length) {
          best = candidates[i];
        }
      }
      return best.eps.map((ep) => ({ ...ep, group: best.gi }));
    }

    function epFingerprint(source, ep) {
      return (source?.source || "") + "|" + (ep?.url || "");
    }

    /** 已看的稳定标识：优先用集数序号，退化为下标（跨线路可复用） */
    function seenKeyOf(ep, idx) {
      const n = epOrder(ep?.label);
      return n > 0 ? "e" + n : "i" + idx;
    }

    /** 从「第12集 / 12 / EP12 / 第十二集」里抽出集数序号，用于跨线路对齐 */
    function epOrder(label) {
      const s = String(label || "");
      const m = s.match(/[0-9]+/);
      if (m) return parseInt(m[0], 10);
      // 中文数字兜底
      const cn = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
      const cm = s.match(/第([一二三四五六七八九十]+)[集话期]/);
      if (cm) {
        const t = cm[1];
        if (t.length === 1) return cn[t] || 0;
        if (t.length === 2 && t[0] === "十") return 10 + (cn[t[1]] || 0);
        if (t.length === 2 && t[1] === "十") return (cn[t[0]] || 0) * 10;
        if (t.length === 3 && t[1] === "十") return (cn[t[0]] || 0) * 10 + (cn[t[2]] || 0);
      }
      return 0;
    }

    function formatDuration(sec) {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const ss = s % 60;
      const pad = (n) => String(n).padStart(2, "0");
      return h > 0 ? h + ":" + pad(m) + ":" + pad(ss) : m + ":" + pad(ss);
    }

    function clearPlayStallTimer() {
      if (playStallTimer) {
        clearTimeout(playStallTimer);
        playStallTimer = null;
      }
    }

    function destroyPlayer() {
      playUrlSeq++;
      clearPlayStallTimer();
      clearDanmakuLayer();
      onPlayFatal = null;
      if (hlsInstance) {
        try { hlsInstance.destroy(); } catch {}
        hlsInstance = null;
      }
      const v = document.getElementById("dplayerVideo");
      if (v) {
        if (pendingSeekHandler) {
          try { v.removeEventListener("loadedmetadata", pendingSeekHandler); } catch {}
          pendingSeekHandler = null;
        }
        try { v.pause(); } catch {}
        v.removeAttribute("src");
        v.load();
      } else {
        pendingSeekHandler = null;
      }
    }

    function setOverlay(text, isError = false, showSpinner = true, actions = null) {
      const ov = document.getElementById("dplayerOverlay");
      const spinner = ov.querySelector(".dplayer-spinner");
      document.getElementById("dplayerOverlayText").textContent = text;
      const actBox = document.getElementById("dplayerOverlayActions");
      if (actBox) {
        actBox.innerHTML = "";
        if (Array.isArray(actions) && actions.length > 0) {
          for (const act of actions) {
            if (act.href) {
              const a = document.createElement("a");
              a.href = act.href;
              a.target = "_blank";
              a.rel = "noopener noreferrer";
              a.className = act.primary ? "primary" : "dplayer-tool-btn";
              a.textContent = act.label || "打开链接";
              actBox.appendChild(a);
            } else if (typeof act.onClick === "function") {
              const b = document.createElement("button");
              b.type = "button";
              b.className = act.primary ? "primary" : "dplayer-tool-btn";
              b.textContent = act.label || "操作";
              b.addEventListener("click", act.onClick);
              actBox.appendChild(b);
            }
          }
          actBox.classList.remove("hidden");
        } else {
          actBox.classList.add("hidden");
        }
      }
      ov.classList.toggle("is-error", Boolean(isError));
      ov.classList.remove("hidden");
      if (spinner) spinner.style.display = showSpinner && !isError ? "" : "none";
    }

    function hideOverlay() {
      document.getElementById("dplayerOverlay").classList.add("hidden");
    }

    function setFsHead(title, sub) {
      document.getElementById("dplayerFsTitle").textContent = title || "";
      document.getElementById("dplayerFsSub").textContent = sub || "";
    }

    function showStageToast(text, durationMs = 1500) {
      const el = document.getElementById("dplayerStageToast");
      if (!el || !text) return;
      el.textContent = String(text);
      el.classList.remove("hidden");
      if (stageToastTimer) clearTimeout(stageToastTimer);
      stageToastTimer = setTimeout(() => {
        el.classList.add("hidden");
        stageToastTimer = null;
      }, Math.max(400, Number(durationMs) || 1500));
    }

    /* ---------- 跳过片头 / 片尾配置与检测 ---------- */

    const DEFAULT_SKIP_GLOBAL = {
      autoSkipIntro: false,
      introSec: 90,
      autoSkipOutro: false,
      outroSec: 90,
    };

    function sanitizeSkipSec(val, fallback = 90) {
      const n = Math.round(Number(val));
      if (!Number.isFinite(n) || n < 0) return fallback;
      return Math.min(600, n);
    }

    function readSkipStore() {
      try {
        const raw = JSON.parse(localStorage.getItem(PLAY_SKIP_LS) || "{}");
        const g = raw && typeof raw.global === "object" && raw.global ? raw.global : {};
        const perShow = raw && typeof raw.perShow === "object" && raw.perShow ? raw.perShow : {};
        return {
          global: {
            autoSkipIntro: Boolean(g.autoSkipIntro),
            introSec: sanitizeSkipSec(g.introSec, DEFAULT_SKIP_GLOBAL.introSec),
            autoSkipOutro: Boolean(g.autoSkipOutro),
            outroSec: sanitizeSkipSec(g.outroSec, DEFAULT_SKIP_GLOBAL.outroSec),
          },
          perShow,
        };
      } catch {
        return { global: { ...DEFAULT_SKIP_GLOBAL }, perShow: {} };
      }
    }

    function writeSkipStore(store) {
      try {
        const keys = Object.keys(store.perShow || {});
        if (keys.length > 120) {
          const trimmed = {};
          keys.slice(-100).forEach((k) => { trimmed[k] = store.perShow[k]; });
          store.perShow = trimmed;
        }
        localStorage.setItem(PLAY_SKIP_LS, JSON.stringify(store));
      } catch {}
    }

    function getEffectiveSkipConfig(showKey, mediaType = "") {
      const store = readSkipStore();
      const custom = showKey && store.perShow ? store.perShow[showKey] : null;
      const isCustom = Boolean(custom && typeof custom === "object");
      const base = isCustom ? custom : store.global;
      const introSec = sanitizeSkipSec(base.introSec, store.global.introSec);
      const outroSec = sanitizeSkipSec(base.outroSec, store.global.outroSec);
      // 短剧每集常仅 1~3 分钟：除非当前剧集单独保存过设置，否则不应用全局 90s 自动跳过
      const isShortDefault = mediaType === "short" && !isCustom;
      return {
        autoSkipIntro: isShortDefault ? false : Boolean(base.autoSkipIntro) && introSec > 0,
        introSec,
        autoSkipOutro: isShortDefault ? false : Boolean(base.autoSkipOutro) && outroSec > 0,
        outroSec,
        isCustom,
        global: store.global,
      };
    }

    function saveSkipConfig(scope, showKey, partial) {
      const store = readSkipStore();
      const targetKey = scope === "show" && showKey ? "show" : "global";
      const prev =
        targetKey === "show"
          ? (store.perShow[showKey] || { ...store.global })
          : store.global;
      const next = {
        autoSkipIntro: typeof partial.autoSkipIntro === "boolean" ? partial.autoSkipIntro : Boolean(prev.autoSkipIntro),
        introSec: partial.introSec !== undefined ? sanitizeSkipSec(partial.introSec, prev.introSec) : sanitizeSkipSec(prev.introSec, 90),
        autoSkipOutro: typeof partial.autoSkipOutro === "boolean" ? partial.autoSkipOutro : Boolean(prev.autoSkipOutro),
        outroSec: partial.outroSec !== undefined ? sanitizeSkipSec(partial.outroSec, prev.outroSec) : sanitizeSkipSec(prev.outroSec, 90),
      };
      if (targetKey === "show") store.perShow[showKey] = next;
      else store.global = next;
      writeSkipStore(store);
      syncSkipUI();
      if (targetKey === "show" && playSession && playSession.key === showKey && currentUser) {
        pushProgressToServer({ immediate: true });
      }
    }

    function clearShowSkipConfig(showKey) {
      if (!showKey) return;
      const store = readSkipStore();
      if (store.perShow && Object.prototype.hasOwnProperty.call(store.perShow, showKey)) {
        delete store.perShow[showKey];
        writeSkipStore(store);
      }
      syncSkipUI();
      if (playSession && playSession.key === showKey && currentUser) {
        pushProgressToServer({ immediate: true });
      }
    }

    function syncSkipUI() {
      const btn = document.getElementById("dplayerSkipBtn");
      const panel = document.getElementById("dplayerSkipPanel");
      if (!btn || !panel) return;
      const showKey = playSession ? playSession.key : "";
      const mediaType = playSession ? playSession.mediaType : "";
      const eff = getEffectiveSkipConfig(showKey, mediaType);
      const activeScope = showKey ? skipEditScope : "global";

      const parts = [];
      if (eff.autoSkipIntro) parts.push("头" + eff.introSec + "s");
      if (eff.autoSkipOutro) parts.push("尾" + eff.outroSec + "s");
      btn.classList.toggle("active", parts.length > 0);
      btn.textContent = parts.length > 0 ? "跳过 " + parts.join("/") : "跳过片头/尾";

      panel.querySelectorAll(".dplayer-skip-scope-btn").forEach((b) => {
        const sc = b.dataset.scope;
        b.disabled = sc === "show" && !showKey;
        b.classList.toggle("active", sc === activeScope);
      });
      const resetBtn = document.getElementById("dplayerSkipResetBtn");
      if (resetBtn) resetBtn.classList.toggle("hidden", !showKey || !eff.isCustom);

      const store = readSkipStore();
      const editing = activeScope === "show" && showKey ? (store.perShow[showKey] || eff) : store.global;
      const introCb = document.getElementById("dplayerSkipIntroEnable");
      const introInput = document.getElementById("dplayerSkipIntroSec");
      const outroCb = document.getElementById("dplayerSkipOutroEnable");
      const outroInput = document.getElementById("dplayerSkipOutroSec");
      if (introCb) introCb.checked = Boolean(editing.autoSkipIntro);
      if (introInput) introInput.value = String(sanitizeSkipSec(editing.introSec, 90));
      if (outroCb) outroCb.checked = Boolean(editing.autoSkipOutro);
      if (outroInput) outroInput.value = String(sanitizeSkipSec(editing.outroSec, 90));
    }

    const vodDiagState = { open: false, logs: [], timer: null, stallSince: 0 };
    const iptvDiagState = { open: false, logs: [], timer: null, stallSince: 0, reconnects: 0, retryTimer: null };

    function pushDiagLog(state, msg) {
      const d = new Date();
      const ts = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
      state.logs.unshift("[" + ts + "] " + msg);
      if (state.logs.length > 10) state.logs.length = 10;
    }

    function getVideoBufferedAhead(video) {
      if (!video || !video.buffered || video.buffered.length === 0) return 0;
      const t = Number(video.currentTime) || 0;
      for (let i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= t + 0.5 && video.buffered.end(i) >= t) {
          return Math.max(0, video.buffered.end(i) - t);
        }
      }
      return Math.max(0, video.buffered.end(video.buffered.length - 1) - t);
    }

    function renderStreamDiagPanel(panelId, state, rows) {
      const panel = document.getElementById(panelId);
      if (!panel) return;
      if (!state.open) {
        panel.classList.add("hidden");
        return;
      }
      panel.classList.remove("hidden");
      const kvHtml = rows
        .map(([k, v]) => '<div class="stream-diag-k">' + escapeHtml(k) + '</div><div>' + escapeHtml(String(v || "-")) + '</div>')
        .join("");
      const logHtml = state.logs.map((l) => '<div>' + escapeHtml(l) + '</div>').join("");
      panel.innerHTML =
        '<div class="stream-diag-head"><span>流诊断信息</span><div class="stream-diag-actions">' +
        '<button type="button" data-diag-act="copy">复制日志</button>' +
        '<button type="button" data-diag-act="close">关闭</button></div></div>' +
        '<div class="stream-diag-kv">' + kvHtml + '</div>' +
        (logHtml ? '<div class="stream-diag-logs">' + logHtml + '</div>' : "");
      panel.querySelector('[data-diag-act="copy"]')?.addEventListener("click", () => {
        const plain = rows.map(([k, v]) => k + ": " + (v || "-")).join("\n") + (state.logs.length ? "\n---\n" + state.logs.join("\n") : "");
        copyText(plain, "已复制流诊断日志");
      });
      panel.querySelector('[data-diag-act="close"]')?.addEventListener("click", () => {
        state.open = false;
        panel.classList.add("hidden");
      });
    }

    function updateVodDiagPanel() {
      if (!vodDiagState.open) return;
      const v = document.getElementById("dplayerVideo");
      const cur = playSession ? playSession.results[playSession.srcIndex] : null;
      const ep = playSession ? playSession.eps[playSession.epIndex] : null;
      const resText = v && v.videoWidth > 0 ? v.videoWidth + "×" + v.videoHeight : "未知";
      const segs = playSession && Array.isArray(playSession.skipSegments) ? playSession.skipSegments : [];
      renderStreamDiagPanel("dplayerDiagPanel", vodDiagState, [
        ["线路", cur ? cur.sourceName : "-"],
        ["引擎", hlsInstance ? "HLS.js" : "原生 HTML5"],
        ["分辨率", resText],
        ["缓冲", getVideoBufferedAhead(v).toFixed(1) + "s"],
        ["IntroDB", segs.length > 0 ? segs.map((s) => s.label + " " + Math.round(s.startSec) + "s").join(", ") : "无数据"],
        ["地址", ep ? ep.url : "-"],
      ]);
    }

    function getActiveSkipSegment(video) {
      if (!playSession || !video || !Array.isArray(playSession.skipSegments)) return null;
      const t = Number(video.currentTime) || 0;
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      for (const seg of playSession.skipSegments) {
        if (!seg || !Number.isFinite(seg.startSec)) continue;
        const end = seg.endSec != null && Number.isFinite(seg.endSec) ? seg.endSec : dur > seg.startSec ? dur : seg.startSec + 180;
        if (t >= seg.startSec && t < end - 0.5) return seg;
      }
      return null;
    }

    function updateSkipSegmentButton(video) {
      const btn = document.getElementById("dplayerIntroSkipBtn");
      if (!btn) return;
      const seg = getActiveSkipSegment(video);
      if (!seg) {
        btn.classList.add("hidden");
        btn.dataset.segType = "";
        return;
      }
      btn.textContent = "跳过" + (seg.label || "片头") + " →";
      btn.dataset.segType = seg.type || "";
      btn.dataset.segEnd = seg.endSec != null ? String(seg.endSec) : "";
      btn.classList.remove("hidden");
    }

    async function loadSkipTimesForSession(flatIdx) {
      if (!playSession) return;
      playSession.skipSegments = [];
      updateSkipSegmentButton(null);
      const tmdbId = Number(playSession.tmdbId) || 0;
      const title = String(playSession.title || "").trim();
      const originalTitle = String(playSession.originalTitle || "").trim();
      if (!currentUser || (tmdbId <= 0 && !title && !originalTitle)) return;
      const cur = playSession.results[playSession.srcIndex];
      const ep = playSession.eps[flatIdx];
      if (!ep) return;
      const isMovie = playSession.mediaType === "movie" || playSession.tmdbType === "movie";
      const season = isMovie
        ? 0
        : (activeSeasonNumber || extractSeasonNumberFromTitle(cur?.title || playSession.title) || 1);
      const epNum = isMovie ? 0 : (epOrder(ep.label) || (flatIdx + 1));
      const snapKey = playSession.key + "|" + flatIdx;
      try {
        const qs =
          "tmdbId=" + encodeURIComponent(String(tmdbId)) +
          "&tmdbType=" + encodeURIComponent(isMovie ? "movie" : "tv") +
          "&season=" + encodeURIComponent(String(season)) +
          "&episode=" + encodeURIComponent(String(epNum)) +
          (title ? "&title=" + encodeURIComponent(title) : "") +
          (originalTitle ? "&originalTitle=" + encodeURIComponent(originalTitle) : "");
        const res = await api("/api/skip-times?" + qs);
        if (!playSession || playSession.key + "|" + playSession.epIndex !== snapKey) return;
        playSession.skipSegments = Array.isArray(res?.segments) ? res.segments : [];
        if (playSession.skipSegments.length > 0) {
          const srcLabel = res?.source === "aniskip" ? "AniSkip" : "TheIntroDB";
          pushDiagLog(vodDiagState, srcLabel + " 命中 " + playSession.skipSegments.length + " 段");
          updateVodDiagPanel();
        }
        updateSkipSegmentButton(document.getElementById("dplayerVideo"));
      } catch {}
    }

    function maybeAutoSkipIntro(video) {
      if (!playSession || !video || video.readyState < 2) return;
      const epSkip = playSession.epSkip || (playSession.epSkip = { introDone: false, outroDone: false, startAt: 0 });
      if (epSkip.introDone) return;
      const cfg = getEffectiveSkipConfig(playSession.key, playSession.mediaType);
      if (!cfg.autoSkipIntro) return;
      const dbIntro = Array.isArray(playSession.skipSegments)
        ? playSession.skipSegments.find((s) => s.type === "intro" && Number.isFinite(s.endSec) && s.endSec > s.startSec)
        : null;
      if (dbIntro) {
        if (video.currentTime >= dbIntro.startSec && video.currentTime < dbIntro.endSec - 1) {
          epSkip.introDone = true;
          try {
            video.currentTime = dbIntro.endSec;
            pushDiagLog(vodDiagState, "TheIntroDB 精准跳过片头 → " + Math.round(dbIntro.endSec) + "s");
            showStageToast("TheIntroDB 已精准跳过片头", 2200);
          } catch {}
        }
        return;
      }
      if (cfg.introSec <= 0) return;
      if (!Number.isFinite(video.duration) || video.duration <= cfg.introSec + 30) return;
      if ((epSkip.startAt || 0) >= cfg.introSec) {
        epSkip.introDone = true;
        return;
      }
      if (video.currentTime < cfg.introSec - 1) {
        epSkip.introDone = true;
        try {
          video.currentTime = cfg.introSec;
          showStageToast("已自动跳过片头 (" + formatDuration(cfg.introSec) + ")", 2200);
        } catch {}
      }
    }

    /* ---------- HEVC / H.265 检测 ---------- */

    function browserSupportsHevcMse() {
      if (typeof MediaSource === "undefined" || typeof MediaSource.isTypeSupported !== "function") {
        return false;
      }
      return (
        MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L93.B0"') ||
        MediaSource.isTypeSupported('video/mp4; codecs="hev1.1.6.L93.B0"')
      );
    }

    /* ---------- 增强开关：M3U8 去广告 & 弹幕 ---------- */
    const AD_FILTER_KEY = "anime_ad_filter_v1";
    const DANMAKU_KEY = "anime_danmaku_v1";
    let adFilterEnabled = localStorage.getItem(AD_FILTER_KEY) !== "0";
    let danmakuEnabled = localStorage.getItem(DANMAKU_KEY) === "1";
    let danmakuPool = [];
    let danmakuCursor = 0;
    let danmakuTimer = null;
    let danmakuLoadedKey = "";

    function syncEnhancedPlayerButtons() {
      document.getElementById("dplayerAdFilterBtn")?.classList.toggle("active", adFilterEnabled);
      document.getElementById("dplayerDanmakuBtn")?.classList.toggle("active", danmakuEnabled);
    }

    function clearDanmakuLayer() {
      if (danmakuTimer) {
        clearInterval(danmakuTimer);
        danmakuTimer = null;
      }
      const layer = document.getElementById("dplayerDanmakuLayer");
      if (layer) layer.innerHTML = "";
    }

    function spawnDanmakuItem(comment) {
      const layer = document.getElementById("dplayerDanmakuLayer");
      const video = document.getElementById("dplayerVideo");
      if (!layer || !video) return;
      const el = document.createElement("span");
      el.className = "dplayer-danmaku-item " + (comment.m === 4 || comment.m === 5 ? "fixed" : "scroll");
      el.textContent = comment.s || "";
      if (comment.c) el.style.color = comment.c;
      const laneCount = 9;
      const lane = Math.floor(Math.random() * laneCount);
      if (comment.m === 4) {
        el.style.bottom = (10 + (lane % 3) * 28) + "px";
        el.style.animationDuration = "4.2s";
      } else if (comment.m === 5) {
        el.style.top = (10 + (lane % 3) * 28) + "px";
        el.style.animationDuration = "4.2s";
      } else {
        el.style.top = (8 + lane * 30) + "px";
        const speedMult = Math.max(0.5, Number(video.playbackRate) || 1);
        const dur = (7.5 + Math.random() * 2.5) / speedMult;
        el.style.animationDuration = dur.toFixed(2) + "s";
      }
      el.addEventListener("animationend", () => el.remove(), { once: true });
      layer.appendChild(el);
      if (layer.children.length > 60) {
        layer.firstElementChild?.remove();
      }
    }

    function startDanmakuTick() {
      if (danmakuTimer) clearInterval(danmakuTimer);
      if (!danmakuEnabled) return;
      danmakuTimer = setInterval(() => {
        const video = document.getElementById("dplayerVideo");
        const layer = document.getElementById("dplayerDanmakuLayer");
        if (!video || !layer || !danmakuEnabled) return;
        const paused = video.paused || video.ended;
        for (const child of layer.children) {
          child.style.animationPlayState = paused ? "paused" : "running";
        }
        if (paused || !danmakuPool.length) return;
        const now = Number(video.currentTime) || 0;
        if (danmakuCursor > 0 && danmakuPool[danmakuCursor - 1] && danmakuPool[danmakuCursor - 1].t > now + 2) {
          danmakuCursor = danmakuPool.findIndex((c) => c.t >= now - 0.5);
          if (danmakuCursor < 0) danmakuCursor = danmakuPool.length;
        }
        let spawned = 0;
        while (danmakuCursor < danmakuPool.length && danmakuPool[danmakuCursor].t <= now + 0.3) {
          const item = danmakuPool[danmakuCursor++];
          if (now - item.t <= 1.2 && spawned < 6) {
            spawnDanmakuItem(item);
            spawned++;
          }
        }
      }, 250);
    }

    async function loadDanmakuForSession() {
      clearDanmakuLayer();
      danmakuPool = [];
      danmakuCursor = 0;
      if (!danmakuEnabled || !currentUser || !playSession) return;
      const ep = playSession.eps?.[playSession.epIndex];
      const epLabel = ep?.label || "";
      const key = `${playSession.title}|${playSession.epIndex + 1}|${epLabel}`;
      danmakuLoadedKey = key;
      try {
        const qs = new URLSearchParams({
          kw: playSession.title || "",
          ep: String(playSession.epIndex + 1),
          epLabel,
        });
        const data = await api("/api/danmaku?" + qs.toString());
        if (danmakuLoadedKey !== key || !danmakuEnabled) return;
        danmakuPool = Array.isArray(data?.comments) ? data.comments : [];
        const video = document.getElementById("dplayerVideo");
        const now = Number(video?.currentTime) || 0;
        danmakuCursor = danmakuPool.findIndex((c) => c.t >= now);
        if (danmakuCursor < 0) danmakuCursor = danmakuPool.length;
        if (danmakuPool.length > 0) {
          showStageToast("已加载 " + danmakuPool.length + " 条弹幕", 2200);
        }
        startDanmakuTick();
      } catch {
        danmakuPool = [];
      }
    }

    function warnHevcIfNeeded(reason) {
      if (!playSession || playSession.epHevcWarned) return;
      playSession.epHevcWarned = true;
      const tip = document.getElementById("dplayerTip");
      if (tip) {
        tip.textContent =
          reason === "manifest"
            ? "检测到该线路为 HEVC/H.265 编码，当前浏览器可能仅出声无画面，建议切换其他线路。"
            : "当前线路画面异常（无视频轨或可能为 H.265 编码），如黑屏建议切换其他线路。";
        tip.classList.add("error");
      }
      showStageToast("检测到 H.265 编码，如黑屏请切换线路", 4000);
    }

    /* ---------- 底层播放 ---------- */

    const CLIENT_AD_PATH_RE = /\/(ad|ads|advert|guanggao|preroll|midroll|popad|insert)\b|(?:^|[_/-])(advert|guanggao|preroll|midroll)(?:[_/.-]|$)/i;

    function resolveClientPlaylistUrl(rawRef, baseUrl) {
      const s = String(rawRef || "").trim();
      if (!s || !baseUrl) return s;
      try {
        return new URL(s, baseUrl).toString();
      } catch {
        return s;
      }
    }

    function rewriteClientTagUri(line, baseUrl) {
      return line.replace(/URI="([^"]+)"/gi, (_, uri) => 'URI="' + resolveClientPlaylistUrl(uri, baseUrl) + '"');
    }

    function cleanM3u8TextClient(rawText, baseUrl) {
      const normalized = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      if (!normalized.includes("#EXTINF:")) {
        return { text: normalized, removedSegments: 0 };
      }
      const lines = normalized.split("\n");
      const headerLines = [];
      const blocks = [];
      let curBlock = { entries: [], duration: 0, hasKey: false };
      let pendingTags = [];
      let pendingDuration = 0;
      let inSegments = false;
      let discCount = 0;

      const parseHostAndPrefix = (absUrl) => {
        try {
          const u = new URL(absUrl);
          const parts = u.pathname.split("/").filter(Boolean);
          const prefix = parts.length >= 2 ? parts.slice(0, 2).join("/") : (parts[0] || "");
          return { host: u.host.toLowerCase(), hostPrefix: u.host.toLowerCase() + "/" + prefix.toLowerCase() };
        } catch {
          return { host: "", hostPrefix: "" };
        }
      };

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line === "#EXT-X-ENDLIST") continue;
        if (line === "#EXT-X-DISCONTINUITY") {
          discCount++;
          if (curBlock.entries.length > 0) {
            blocks.push(curBlock);
            curBlock = { entries: [], duration: 0, hasKey: false };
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
          const processed = line.includes('URI="') ? rewriteClientTagUri(line, baseUrl) : line;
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
        inSegments = true;
        const absUrl = resolveClientPlaylistUrl(line, baseUrl);
        const { host, hostPrefix } = parseHostAndPrefix(absUrl);
        curBlock.entries.push({ tags: pendingTags, url: absUrl, duration: pendingDuration, host, hostPrefix });
        curBlock.duration += pendingDuration;
        pendingTags = [];
        pendingDuration = 0;
      }
      if (curBlock.entries.length > 0) blocks.push(curBlock);
      if (blocks.length === 0) return { text: normalized, removedSegments: 0 };

      const prefixDur = new Map();
      const hostDur = new Map();
      let totalDur = 0;
      for (const blk of blocks) {
        totalDur += blk.duration;
        for (const seg of blk.entries) {
          if (seg.hostPrefix) prefixDur.set(seg.hostPrefix, (prefixDur.get(seg.hostPrefix) || 0) + seg.duration);
          if (seg.host) hostDur.set(seg.host, (hostDur.get(seg.host) || 0) + seg.duration);
        }
      }
      let mainPrefix = "";
      let mainPrefixDur = -1;
      for (const [k, v] of prefixDur.entries()) {
        if (v > mainPrefixDur) { mainPrefixDur = v; mainPrefix = k; }
      }
      let mainHost = "";
      let mainHostDur = -1;
      for (const [k, v] of hostDur.entries()) {
        if (v > mainHostDur) { mainHostDur = v; mainHost = k; }
      }

      const keptBlocks = [];
      let removedSegments = 0;
      for (let i = 0; i < blocks.length; i++) {
        const blk = blocks[i];
        const isShort = blk.duration < 65 && (totalDur <= 0 || blk.duration / totalDur < 0.2);
        const hasAdKeyword = blk.entries.some((e) => CLIENT_AD_PATH_RE.test(e.url));
        const differsHost = mainHost && blk.entries.some((e) => e.host && e.host !== mainHost);
        const differsPrefix = mainPrefix && blk.entries.some((e) => e.hostPrefix && e.hostPrefix !== mainPrefix);
        const isMidRollSandwich = i > 0 && i < blocks.length - 1 && blk.duration >= 2 && blk.duration <= 45 && differsPrefix;
        const shouldDrop = blocks.length > 1 && isShort && (hasAdKeyword || differsHost || isMidRollSandwich);
        if (shouldDrop) removedSegments += blk.entries.length;
        else keptBlocks.push(blk);
      }

      // 未检测到广告切片时，若为多断点伪 VOD，仅剥离冗余 #EXT-X-DISCONTINUITY 避免播放器卡顿
      if (removedSegments === 0) {
        const isVod = normalized.includes("#EXT-X-ENDLIST") || normalized.includes("#EXT-X-PLAYLIST-TYPE:VOD");
        if (isVod && discCount >= 10) {
          return { text: normalized.replace(/^#EXT-X-DISCONTINUITY[ \t]*(?:\r?\n|$)/gm, ""), removedSegments: 0 };
        }
        return { text: normalized, removedSegments: 0 };
      }

      const finalBlocks = keptBlocks.length > 0 ? keptBlocks : blocks;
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
      if (normalized.includes("#EXT-X-ENDLIST")) out.push("#EXT-X-ENDLIST");
      return { text: out.join("\n"), removedSegments };
    }

    function createCleanPlaylistLoader(Hls, opts = {}) {
      const BaseLoader = Hls.DefaultConfig.loader;
      const enableAdClean = Boolean(opts.enableAdClean);
      const onAdsRemoved = typeof opts.onAdsRemoved === "function" ? opts.onAdsRemoved : null;
      return class CleanPlaylistLoader extends BaseLoader {
        load(context, config, callbacks) {
          const origSuccess = callbacks.onSuccess;
          const wrappedCallbacks = {
            ...callbacks,
            onSuccess: (response, stats, ctx, networkDetails) => {
              if (response && typeof response.data === "string") {
                const baseUrl = response.url || ctx?.url || context?.url || "";
                if (enableAdClean && response.data.includes("#EXTINF:")) {
                  try {
                    const cleaned = cleanM3u8TextClient(response.data, baseUrl);
                    response.data = cleaned.text;
                    if (cleaned.removedSegments > 0 && onAdsRemoved) {
                      onAdsRemoved(cleaned.removedSegments);
                    }
                  } catch {}
                } else if (response.data.includes("#EXT-X-DISCONTINUITY")) {
                  const isVod =
                    response.data.includes("#EXT-X-ENDLIST") ||
                    response.data.includes("#EXT-X-PLAYLIST-TYPE:VOD");
                  const discMatches = response.data.match(/^#EXT-X-DISCONTINUITY[ \t]*(?:\r?\n|$)/gm);
                  if (isVod && discMatches && discMatches.length >= 10) {
                    response.data = response.data.replace(/^#EXT-X-DISCONTINUITY[ \t]*(?:\r?\n|$)/gm, "");
                  }
                }
              }
              origSuccess(response, stats, ctx, networkDetails);
            },
          };
          super.load(context, config, wrappedCallbacks);
        }
      };
    }

    async function playUrl(url, title, subLabel, fatalHandler = null, startAt = 0, playOpts = {}) {
      const video = document.getElementById("dplayerVideo");
      const tip = document.getElementById("dplayerTip");
      tip.textContent = "";
      tip.classList.remove("error");
      setFsHead(title, subLabel);
      setOverlay("正在加载视频…", false, true);

      destroyPlayer();
      if (playSession) {
        playSession.epHevcWarned = false;
        playSession.epAdNotified = false;
      }
      const mySeq = ++playUrlSeq;
      notifyOtherTabsPlaying();
      const isM3u8 = /\.m3u8(\?|$)/i.test(url);
      const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const forceServerClean = Boolean(playOpts.forceServerClean);
      const canServerClean =
        isM3u8 &&
        adFilterEnabled &&
        Boolean(currentUser) &&
        !url.includes("/api/play/m3u8-clean") &&
        /^https?:\/\//i.test(url);

      // 非 iOS 原生 HLS 优先直连 CDN 并在浏览器本地极速净化 M3U8，消除 Worker 雙跳延迟
      const useServerProxy = canServerClean && (isIOS || forceServerClean);
      const effectiveUrl = useServerProxy
        ? location.origin + "/api/play/m3u8-clean?url=" + encodeURIComponent(url)
        : url;

      const wrappedFatalHandler = (detail) => {
        if (mySeq !== playUrlSeq) return;
        if (useServerProxy && !forceServerClean) {
          // iOS 原生 HLS：服务端净化失败则回退直连原始 URL
          playUrl(url, title, subLabel, fatalHandler, Number(video.currentTime) || startAt, { forceRaw: true });
          return;
        }
        if (!useServerProxy && canServerClean && !forceServerClean && !playOpts.forceRaw && /manifest|timeout|network/i.test(String(detail || ""))) {
          // 直连 CDN 遇 CORS/网络受限时自动回退服务端净化一次
          playUrl(url, title, subLabel, fatalHandler, Number(video.currentTime) || startAt, { forceServerClean: true });
          return;
        }
        if (typeof fatalHandler === "function") fatalHandler(detail);
      };
      onPlayFatal = wrappedFatalHandler;
      syncEnhancedPlayerButtons();
      const seekTo = Number(startAt) || 0;

      const attachSeek = () => {
        pendingSeekHandler = null;
        if (mySeq !== playUrlSeq) return;
        if (seekTo > 3 && Math.abs((video.currentTime || 0) - seekTo) > 2) {
          try { video.currentTime = seekTo; } catch {}
        }
        try { video.playbackRate = currentPlayRate; } catch {}
      };

      pendingSeekHandler = attachSeek;
      video.addEventListener("loadedmetadata", attachSeek, { once: true });

      playStallTimer = setTimeout(() => {
        if (mySeq !== playUrlSeq) return;
        if (video.readyState < 2 && typeof onPlayFatal === "function") {
          const fn = onPlayFatal;
          onPlayFatal = null;
          fn("起播超时");
        }
      }, useServerProxy ? 5500 : 7500);

      if (isM3u8 && isIOS && video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = effectiveUrl;
      } else if (isM3u8) {
        try {
          const Hls = await loadHlsLib();
          if (mySeq !== playUrlSeq) return;
          if (Hls.isSupported()) {
            let mediaRecovered = false;
            hlsInstance = new Hls({
              enableWorker: true,
              lowLatencyMode: false,
              startFragPrefetch: true,
              startPosition: seekTo > 3 ? seekTo : -1,
              maxAudioFramesDrift: 4,
              pLoader: createCleanPlaylistLoader(Hls, {
                enableAdClean: adFilterEnabled && !useServerProxy,
                onAdsRemoved: (count) => {
                  if (playSession && !playSession.epAdNotified && count > 0) {
                    playSession.epAdNotified = true;
                    showStageToast("已本地净化 " + count + " 个广告片段", 2000);
                  }
                },
              }),
              maxBufferLength: 15,
              maxMaxBufferLength: 30,
              backBufferLength: 15,
              manifestLoadingTimeOut: 5500,
              manifestLoadingMaxRetry: 0,
              levelLoadingTimeOut: 6000,
              levelLoadingMaxRetry: 1,
              fragLoadingTimeOut: 8500,
              fragLoadingMaxRetry: 2,
            });
            hlsInstance.loadSource(effectiveUrl);
            hlsInstance.attachMedia(video);
            hlsInstance.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
              if (mySeq !== playUrlSeq) return;
              setOverlay("正在缓冲…", false, true);
              const levels = data?.levels || hlsInstance?.levels || [];
              const hasHevc = Array.isArray(levels) && levels.some((lv) => {
                const codec = String(lv?.videoCodec || lv?.codecs || lv?.attrs?.CODECS || "");
                return /(hev1|hvc1|h265|hevc)/i.test(codec);
              });
              if (hasHevc && !browserSupportsHevcMse()) {
                warnHevcIfNeeded("manifest");
              }
            });
            hlsInstance.on(Hls.Events.ERROR, (_evt, data) => {
              if (mySeq !== playUrlSeq) return;
              if (!data?.fatal) return;
              if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecovered && hlsInstance) {
                mediaRecovered = true;
                try { hlsInstance.recoverMediaError(); } catch {}
                return;
              }
              clearPlayStallTimer();
              const detail = data.details || "无法加载";
              const isNetErr = /manifest|level|frag|timeout|network/i.test(detail);
              if (isNetErr && typeof onPlayFatal === "function") {
                const fn = onPlayFatal;
                onPlayFatal = null;
                fn(detail);
              } else {
                setOverlay("该线路播放失败（" + detail + "）", true, false);
                tip.textContent = "可以换一个线路或剧集再试。";
                tip.classList.add("error");
              }
            });
          } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
            video.src = effectiveUrl; // Safari 原生 HLS
          } else {
            clearPlayStallTimer();
            setOverlay("当前浏览器不支持 HLS 播放", true, false);
            return;
          }
        } catch (err) {
          if (mySeq !== playUrlSeq) return;
          clearPlayStallTimer();
          setOverlay(err.message, true, false);
          return;
        }
      } else {
        video.src = url;
      }

      if (mySeq !== playUrlSeq) return;
      try {
        await video.play();
      } catch {
        // 自动播放被拦截时保留遮罩以外的控件，用户点一下即播
      }
    }

    /* ---------- 渲染：线路 / 剧集 / 续播条 ---------- */

    function renderSourceTabs() {
      const box = document.getElementById("dplayerSources");
      const countEl = document.getElementById("dplayerSrcCount");
      const toggleBtn = document.getElementById("dplayerSourcesToggleBtn");
      box.innerHTML = "";
      if (!playSession) {
        if (countEl) countEl.textContent = "";
        if (toggleBtn) toggleBtn.classList.add("hidden");
        box.classList.remove("expanded");
        return;
      }
      if (countEl) {
        const sp = playSession.searching ? playSession.streamProgress : null;
        if (sp && sp.total > 0) {
          countEl.textContent = "已找到 " + playSession.results.length + " 条 · 搜源中 " + sp.done + "/" + sp.total;
          countEl.classList.add("is-streaming");
        } else {
          countEl.classList.remove("is-streaming");
          countEl.textContent = playSession.results.length ? "共 " + playSession.results.length + " 条" : "";
        }
      }
      if (toggleBtn) {
        const showToggle = playSession.results.length > 6;
        toggleBtn.classList.toggle("hidden", !showToggle);
        toggleBtn.textContent = sourcesExpanded ? "收起 ▴" : "展开全部 ▾";
        toggleBtn.classList.toggle("active", sourcesExpanded);
      }
      box.classList.toggle("expanded", Boolean(sourcesExpanded));
      const nameCounts = new Map();
      playSession.results.forEach((r) => {
        nameCounts.set(r.sourceName, (nameCounts.get(r.sourceName) || 0) + 1);
      });
      playSession.results.forEach((r, i) => {
        const count = flattenEps(r).length;
        const isActive = i === playSession.srcIndex;
        const isFailed = !!(playSession.triedSources && playSession.triedSources.has(i) && !isActive);
        const isBns = r.source === "bainiaoshe";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className =
          "dplayer-source" +
          (isActive ? " active" : "") +
          (isFailed ? " failed" : "") +
          (isBns ? " is-bns" : "");
        btn.textContent = r.sourceName;
        const badge = document.createElement("span");
        badge.className =
          "dplayer-source-badge" + (isBns && bnsStatus.connected ? " ok" : "");
        const dup = (nameCounts.get(r.sourceName) || 0) > 1;
        if (isBns) {
          badge.textContent =
            (dup && r.year ? r.year + " · " : "") +
            count +
            "集 · " +
            (bnsStatus.connected ? "已登录" : "需登录");
        } else {
          const rSeason = extractSeasonNumberFromTitle(r.title);
          const dupTag = dup ? (rSeason > 0 ? "第" + rSeason + "季 · " : (r.year ? r.year + " · " : "")) : "";
          badge.textContent = dupTag + count + "集";
        }
        btn.appendChild(badge);
        const lat = Number(r.latency);
        let latText = "";
        if (Number.isFinite(lat) && lat > 0) {
          latText = lat < 1000 ? Math.round(lat) + "ms" : (lat / 1000).toFixed(1) + "s";
          const latEl = document.createElement("span");
          latEl.className = "dplayer-latency " + (lat < 600 ? "is-fast" : lat < 1500 ? "is-mid" : "is-slow");
          latEl.textContent = latText;
          btn.appendChild(latEl);
        }
        btn.title =
          r.title +
          (r.remarks ? " · " + r.remarks : "") +
          " · " +
          count +
          " 集" +
          (latText ? " · 响应 " + latText : "") +
          (isBns ? (bnsStatus.connected ? "（白鸟社账号已连接）" : "（需登录白鸟社账号播放）") : "") +
          (isFailed ? "（线路异常）" : "");
        btn.addEventListener("click", () => switchSource(i));
        box.appendChild(btn);
      });
      const activeTab = box.querySelector(".dplayer-source.active");
      if (activeTab && typeof activeTab.scrollIntoView === "function") {
        try { activeTab.scrollIntoView({ block: "nearest" }); } catch {}
      }
    }

    /* ---------- 单集剧情简介（Bangumi） ---------- */
    function setSynopsisEmpty(text) {
      const panel = document.getElementById("dplayerEpSynopsis");
      const head = document.getElementById("dplayerEpSynopsisHead");
      const body = document.getElementById("dplayerEpSynopsisBody");
      if (!panel || !head || !body) return;
      head.textContent = "";
      body.textContent = text || "";
      panel.classList.add("hidden");
    }

    function matchSynopsis(eps, label, fallbackIdx) {
      if (!Array.isArray(eps) || eps.length === 0) return null;
      const n = epOrder(label) || 0;
      if (n > 0) {
        const bySort = eps.find((x) => x.sort === n);
        if (bySort) return bySort;
        const byEp = eps.find((x) => x.ep === n);
        if (byEp) return byEp;
      }
      return eps.find((x) => x.sort === fallbackIdx + 1) || null;
    }

    function needsEpisodeZhTranslate(text) {
      if (!text || typeof text !== "string") return false;
      const kana = (text.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
      const hangul = (text.match(/[\uac00-\ud7af]/g) || []).length;
      const latin = (text.match(/[A-Za-z]/g) || []).length;
      const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
      if (kana >= 3 && kana / Math.max(1, cjk + kana) >= 0.08) return true;
      if (hangul >= 4 && hangul > cjk) return true;
      return latin >= 20 && (cjk < 8 || latin > cjk * 3);
    }

    async function ensureEpisodeDescChinese(bgmId, hit) {
      if (!bgmId || !hit || !hit.sort || !hit.desc) return;
      const cacheKey = bgmId + ":" + hit.sort;
      if (episodeDescZhCache.has(cacheKey)) return;
      if (!needsEpisodeZhTranslate(hit.desc)) {
        setBoundedCache(episodeDescZhCache, cacheKey, hit.desc, 120);
        return;
      }
      try {
        const data = await api("/api/episodes?bgmId=" + bgmId + "&sort=" + hit.sort);
        const zh = data?.episode?.desc;
        if (zh) {
          hit.desc = zh;
          setBoundedCache(episodeDescZhCache, cacheKey, zh, 120);
          if (playSession && playSession.bgmId === bgmId) {
            const curEp = playSession.eps[playSession.epIndex];
            const list = episodeSynopsisCache.get(bgmId);
            const curHit = matchSynopsis(list, curEp && curEp.label, playSession.epIndex);
            if (curHit && curHit.sort === hit.sort) {
              const body = document.getElementById("dplayerEpSynopsisBody");
              if (body) body.textContent = zh;
            }
          }
        }
      } catch {
      }
    }

    function renderEpisodeSynopsis() {
      const panel = document.getElementById("dplayerEpSynopsis");
      const head = document.getElementById("dplayerEpSynopsisHead");
      const body = document.getElementById("dplayerEpSynopsisBody");
      if (!panel || !head || !body) return;
      if (!playSession || !playSession.bgmId) {
        setSynopsisEmpty("");
        return;
      }
      const list = episodeSynopsisCache.get(playSession.bgmId);
      if (!list) {
        setSynopsisEmpty("正在加载分集简介…");
        panel.classList.remove("hidden");
        return;
      }
      const ep = playSession.eps[playSession.epIndex];
      const hit = matchSynopsis(list, ep && ep.label, playSession.epIndex);
      if (!hit) {
        head.textContent = "";
        body.textContent = "该集暂无剧情简介";
        panel.classList.remove("hidden");
        return;
      }
      head.innerHTML = "";
      const noEl = document.createElement("span");
      noEl.className = "ep-no";
      noEl.textContent = "第 " + (hit.sort || hit.ep || "?") + " 集";
      head.appendChild(noEl);
      const name = hit.nameCn || hit.name || "";
      if (name) {
        const nameEl = document.createElement("span");
        nameEl.textContent = name;
        head.appendChild(nameEl);
      }
      const meta = [hit.airDate, hit.duration].filter(Boolean).join(" · ");
      if (meta) {
        const metaEl = document.createElement("span");
        metaEl.className = "ep-meta";
        metaEl.textContent = meta;
        head.appendChild(metaEl);
      }
      const cacheKey = playSession.bgmId + ":" + hit.sort;
      body.textContent = episodeDescZhCache.get(cacheKey) || hit.desc || "该集暂无剧情简介";
      panel.classList.remove("hidden");
      ensureEpisodeDescChinese(playSession.bgmId, hit);
    }

    async function loadEpisodeSynopsis(bgmId) {
      const seq = ++episodeSynopsisSeq;
      const id = Number(bgmId) || 0;
      if (!id) {
        setSynopsisEmpty("");
        return;
      }
      if (episodeSynopsisCache.has(id)) {
        if (seq === episodeSynopsisSeq) renderEpisodeSynopsis();
        return;
      }
      try {
        const data = await api("/api/episodes?bgmId=" + id);
        const list = Array.isArray(data && data.episodes) ? data.episodes : [];
        setBoundedCache(episodeSynopsisCache, id, list, 40);
        if (seq === episodeSynopsisSeq && playSession && playSession.bgmId === id) {
          renderEpisodeSynopsis();
        }
      } catch {
        setBoundedCache(episodeSynopsisCache, id, [], 40);
        if (seq === episodeSynopsisSeq && playSession && playSession.bgmId === id) {
          renderEpisodeSynopsis();
        }
      }
    }

    function renderEpisodeGrid() {
      const box = document.getElementById("dplayerEps");
      const chunksEl = document.getElementById("dplayerEpChunks");
      const countEl = document.getElementById("dplayerEpCount");
      box.innerHTML = "";
      if (chunksEl) chunksEl.innerHTML = "";
      if (!playSession) {
        if (chunksEl) chunksEl.classList.add("hidden");
        return;
      }
      const cur = playSession.results[playSession.srcIndex];
      playSession.eps = flattenEps(cur);
      const totalEps = playSession.eps.length;
      if (countEl) countEl.textContent = totalEps ? "共 " + totalEps + " 集" : "";
      const seen = readSeenEps(playSession.key);

      let sliceStart = 0;
      let sliceEnd = totalEps;
      if (totalEps > EP_CHUNK_SIZE) {
        const chunkCount = Math.ceil(totalEps / EP_CHUNK_SIZE);
        if (epChunkIndex < 0 || epChunkIndex >= chunkCount) {
          epChunkIndex = Math.min(chunkCount - 1, Math.max(0, Math.floor((playSession.epIndex || 0) / EP_CHUNK_SIZE)));
        }
        sliceStart = epChunkIndex * EP_CHUNK_SIZE;
        sliceEnd = Math.min(totalEps, sliceStart + EP_CHUNK_SIZE);
        if (chunksEl) {
          chunksEl.classList.remove("hidden");
          for (let ci = 0; ci < chunkCount; ci++) {
            const cStart = ci * EP_CHUNK_SIZE + 1;
            const cEnd = Math.min(totalEps, (ci + 1) * EP_CHUNK_SIZE);
            const cBtn = document.createElement("button");
            cBtn.type = "button";
            cBtn.className = "dplayer-ep-chunk-btn" + (ci === epChunkIndex ? " active" : "");
            cBtn.textContent = cStart + "-" + cEnd;
            cBtn.addEventListener("click", () => {
              epChunkIndex = ci;
              renderEpisodeGrid();
            });
            chunksEl.appendChild(cBtn);
          }
        }
      } else {
        epChunkIndex = 0;
        if (chunksEl) chunksEl.classList.add("hidden");
      }

      const indices = [];
      if (epListReversed) {
        for (let idx = sliceEnd - 1; idx >= sliceStart; idx--) indices.push(idx);
      } else {
        for (let idx = sliceStart; idx < sliceEnd; idx++) indices.push(idx);
      }

      indices.forEach((idx) => {
        const ep = playSession.eps[idx];
        const btn = document.createElement("button");
        btn.type = "button";
        const isActive = idx === playSession.epIndex;
        const isSeen = seen.has(seenKeyOf(ep, idx));
        btn.className = "dplayer-ep" + (isActive ? " active" : "") + (isSeen && !isActive ? " seen" : "");
        btn.textContent = ep.label || "第 " + (idx + 1) + " 集";
        btn.title = (ep.label || "") + (isSeen ? "（已看过）" : "");
        btn.addEventListener("click", () => pickEpisode(idx));
        box.appendChild(btn);
      });

      const prevBtn = document.getElementById("dplayerPrevBtn");
      const nextBtn = document.getElementById("dplayerNextBtn");
      const revBtn = document.getElementById("dplayerReverseBtn");
      if (prevBtn) prevBtn.disabled = playSession.epIndex <= 0;
      if (nextBtn) nextBtn.disabled = playSession.epIndex >= totalEps - 1;
      if (revBtn) {
        revBtn.textContent = epListReversed ? "正序" : "倒序";
        revBtn.classList.toggle("active", epListReversed);
      }

      // 让当前集滚动到可视区
      const active = box.querySelector(".dplayer-ep.active");
      if (active && typeof active.scrollIntoView === "function") {
        try { active.scrollIntoView({ block: "nearest" }); } catch {}
      }
    }

    function renderResumeBar() {
      const bar = document.getElementById("dplayerResume");
      if (!playSession) {
        bar.classList.add("hidden");
        return;
      }
      const rec = resolveProgress(playSession.key, playSession.title);
      if (!rec || !rec.epLabel) {
        bar.classList.add("hidden");
        return;
      }
      // 只有当「上次记录」与当前正在播放的集数不同，才提示续播
      const curEp = playSession.eps[playSession.epIndex];
      const sameEp =
        curEp && rec.epLabel && (curEp.label === rec.epLabel || epOrder(curEp.label) === epOrder(rec.epLabel));
      // 已经在播这一集时，续播条没有意义（进度条本身就是续播）；切集后才提示
      if (sameEp) {
        bar.classList.add("hidden");
        return;
      }
      document.getElementById("dplayerResumeLabel").textContent = rec.epLabel;
      const tEl = document.getElementById("dplayerResumeTime");
      const pos = Number(rec.position || 0);
      tEl.textContent = pos > 3 ? "（" + formatDuration(pos) + "）" : "";
      bar.classList.remove("hidden");
      bar.dataset.resumeIndex = String(Number(rec.epIndex) || 0);
      bar.dataset.resumePosition = String(pos);
      bar.dataset.resumeSource = rec.source || "";
    }

    /* ---------- 会话控制 ---------- */

    function switchSource(idx, opts = {}) {
      if (!playSession) return;
      if (idx < 0 || idx >= playSession.results.length) return;
      // 记住切换前的集数标签与播放秒数，尽量在新线路里无缝接续同一集
      const prevEp = playSession.eps[playSession.epIndex];
      const prevLabel = opts.keepEpisode === false ? "" : prevEp?.label || "";
      const prevIndex = playSession.epIndex;
      const video = document.getElementById("dplayerVideo");
      const curPos = video && Number.isFinite(video.currentTime) && video.currentTime > 3 ? video.currentTime : 0;
      playSession.srcIndex = idx;
      playSession.triedSources = new Set(playSession.triedSources || []);
      renderSourceTabs();

      // 先刷新集数（renderEpisodeGrid 会重建 playSession.eps）
      playSession.epIndex = 0;
      renderEpisodeGrid();

      let startEp = 0;
      let matchedSameEp = false;
      if (prevLabel) {
        // 先按标签精确匹配，再按集数序号对齐（「第1集」↔「第01集」）
        let hit = playSession.eps.findIndex((e) => e.label === prevLabel);
        if (hit < 0) {
          const n = epOrder(prevLabel);
          if (n > 0) hit = playSession.eps.findIndex((e) => epOrder(e.label) === n);
        }
        if (hit >= 0) {
          matchedSameEp = true;
        } else {
          hit = Math.min(prevIndex, playSession.eps.length - 1);
        }
        startEp = Math.max(0, hit);
      }
      if (typeof opts.epIndex === "number") startEp = opts.epIndex;
      startEp = Math.min(Math.max(0, startEp), playSession.eps.length - 1);
      const startAt = typeof opts.startAt === "number" ? opts.startAt : matchedSameEp ? curPos : 0;
      pickEpisode(startEp, { startAt });
    }

    async function pickEpisode(flatIdx, opts = {}) {
      if (!playSession) return;
      const cur = playSession.results[playSession.srcIndex];
      const ep = playSession.eps[flatIdx];
      if (!ep) return;
      playSession.epIndex = flatIdx;
      playSession.epScrobbled = false;
      epChunkIndex = Math.floor(flatIdx / EP_CHUNK_SIZE);
      // 选集即视为已观看过（不依赖视频是否成功出画面）
      markSeenEp(playSession.key, seenKeyOf(ep, flatIdx));

      const sub = cur.sourceName + " · " + ep.label;
      const startAt = Number(opts.startAt) || 0;
      const skipCfg = getEffectiveSkipConfig(playSession.key, playSession.mediaType);
      playSession.epSkip = {
        introDone: startAt >= 5 && (!skipCfg.autoSkipIntro || startAt >= skipCfg.introSec),
        outroDone: false,
        startAt,
      };
      // 先落盘再渲染：续播条与底部按钮都读这份记录，顺序反了会显示上一集
      saveLocalProgress({
        epIndex: flatIdx,
        epLabel: ep.label,
        source: cur.source,
        sourceName: cur.sourceName,
        position: startAt,
        duration: 0,
      });
      // 切集属于逻辑动作，立即把「看到第几集」同步到服务端（跨设备生效）。
      // 必须显式传 position，否则会把上一集残留的 currentTime 写到新集上。
      pushProgressToServer({ immediate: true, position: startAt, duration: 0 });

      renderEpisodeGrid();
      renderEpisodeSynopsis();
      renderResumeBar();
      refreshDetailPlayBtn(playSession.key, playSession.title);
      loadDanmakuForSession();
      loadSkipTimesForSession(flatIdx);

      const fallbackSwitch = (detail) => {
        const tried = playSession.triedSources || (playSession.triedSources = new Set());
        tried.add(playSession.srcIndex);
        const total = playSession.results.length;
        if (tried.size >= total) {
          setOverlay("所有片源都无法播放", true, false, [
            { label: "换词搜源", primary: true, onClick: () => openCustomKeywordBar(playSession?.customKeyword || playSession?.title || "") },
            {
              label: "刷新重试",
              onClick: () =>
                playSession &&
                startPlayByTitle(playSession.title, {
                  key: playSession.key,
                  mediaType: playSession.mediaType,
                  cover: playSession.cover,
                  bgmId: playSession.bgmId,
                  tmdbId: playSession.tmdbId,
                  tmdbType: playSession.tmdbType,
                  sourceId: playSession.sourceId,
                  total: playSession.total,
                  originalTitle: playSession.originalTitle,
                  forceRefresh: true,
                }),
            },
          ]);
          const tip = document.getElementById("dplayerTip");
          tip.textContent = "该片暂时没有可用的播放资源（" + detail + "），可尝试「换词搜源」或稍后再试。";
          tip.classList.add("error");
          return;
        }
        let next = -1;
        for (let i = 1; i <= total; i++) {
          const cand = (playSession.srcIndex + i) % total;
          if (!tried.has(cand)) { next = cand; break; }
        }
        const tip = document.getElementById("dplayerTip");
        tip.textContent = cur.sourceName + " 线路不可用，正在自动切换到下一个片源…";
        setOverlay("线路不可用，正在切换片源…", false, true);
        switchSource(next < 0 ? 0 : next);
      };

      const rawUrl = String(ep.url || "");
      const isBns = cur.source === "bainiaoshe" || rawUrl.startsWith("bns://");
      if (isBns) {
        destroyPlayer();
        const bnsTitle = playSession.title;
        setFsHead(bnsTitle, sub);
        setOverlay("正在解析白鸟社视频流…", false, true);
        const m = /^bns:\/\/([^/]+)\/(\d+)/i.exec(rawUrl);
        const workId = cur.bainiaosheWorkId || (m && m[1]) || "";
        const epIdxForBns = m ? Number(m[2]) : flatIdx;
        let resolved = null;
        let resErr = "";
        try {
          const r = await fetch("/api/bainiaoshe/resolve", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              workId,
              workTitle: cur.title || bnsTitle,
              epName: ep.epName || ep.label || "",
              epIndex: epIdxForBns,
            }),
          });
          resolved = await r.json().catch(() => ({}));
          if (!r.ok && !resolved.loginRequired) {
            resErr = resolved.message || "解析失败";
          }
        } catch (err) {
          resErr = err.message || "网络异常";
        }
        if (!playSession || playSession.epIndex !== flatIdx || playSession.results[playSession.srcIndex] !== cur) {
          return;
        }
        if (!resolved || !resolved.ok) {
          const needLogin = Boolean(resolved && resolved.loginRequired);
          const msg = (resolved && resolved.message) || resErr || "白鸟社解析失败";
          const tip = document.getElementById("dplayerTip");
          if (tip) {
            tip.textContent = msg;
            tip.classList.add("error");
          }
          if (needLogin) {
            bnsStatus = { connected: false, nickname: "", email: "", mode: "", updatedAt: 0 };
            syncBnsUI();
            renderSourceTabs();
            const actions = [
              {
                label: "登录白鸟社账号",
                primary: true,
                onClick: () =>
                  openBnsModal(() => {
                    if (playSession) pickEpisode(playSession.epIndex, { startAt });
                  }),
              },
              {
                label: "前往白鸟社 ↗",
                href: "https://bainiaoshe.com/#/search?q=" + encodeURIComponent(bnsTitle || "") + "&type=anime",
              },
            ];
            if (playSession.results.length > 1) {
              actions.push({
                label: "切换其他线路",
                onClick: () => fallbackSwitch("白鸟社未登录"),
              });
            }
            setOverlay(msg, true, false, actions);
            return;
          }
          fallbackSwitch(msg);
          return;
        }
        const candidates = [resolved.video, ...(resolved.backups || [])].filter(Boolean);
        const tryPlayCandidate = (cIdx) => {
          const candUrl = candidates[cIdx];
          if (!candUrl) {
            fallbackSwitch("白鸟社线路均加载失败");
            return;
          }
          playUrl(candUrl, bnsTitle, sub, (detail) => {
            if (cIdx + 1 < candidates.length) {
              tryPlayCandidate(cIdx + 1);
            } else {
              fallbackSwitch(detail);
            }
          }, startAt);
        };
        tryPlayCandidate(0);
        return;
      }

      playUrl(ep.url, playSession.title, sub, fallbackSwitch, startAt);
    }

    /** 连播下一集 */
    function playNextEpisode() {
      if (!playSession) return false;
      const next = playSession.epIndex + 1;
      if (next >= playSession.eps.length) return false;
      const tip = document.getElementById("dplayerTip");
      tip.textContent = "正在连播下一集…";
      pickEpisode(next);
      return true;
    }

    /**
     * 统一拦截：播放 / 排行 / 片单均仅限登录用户
     * @returns {boolean} true 表示已拦截（需要登录）
     */
    function requireLogin(actionHint = "该功能") {
      if (currentUser) return false;
      showToast("请先登录或注册后再" + actionHint);
      openAuthModal("login");
      return true;
    }

    /** 让「立即播放」按钮与底部续播提示反映观看记录 */
    function refreshDetailPlayBtn(key, title) {
      const btn = document.getElementById("detailPlayNowBtn");
      const hint = document.getElementById("detailResumeHint");
      const hintText = document.getElementById("detailResumeText");
      if (!btn) return;
      const label = btn.querySelector("span");
      const rec = resolveProgress(key, title);
      const has = rec && (rec.epLabel || Number(rec.position) > 3);
      // 播放器已展开且正在播这一集时，按钮与胶囊都是冗余信息，收起提示
      const playerOpen = !document.getElementById("detailPlayer").classList.contains("hidden");
      const curEp = playSession && playSession.key === key ? playSession.eps[playSession.epIndex] : null;
      const playingThisEp =
        !!(playerOpen && curEp && rec && rec.epLabel &&
          (curEp.label === rec.epLabel || epOrder(curEp.label) === epOrder(rec.epLabel)));
      if (has) {
        const pos = Number(rec.position) || 0;
        const where = rec.epLabel || "上次进度";
        if (label) label.textContent = "继续播放";
        btn.title = "从上次的进度继续观看";
        if (hint && hintText) {
          hintText.textContent = "上次看到 " + where + (pos > 3 ? " · " + formatDuration(pos) : "");
          hint.classList.toggle("hidden", playingThisEp);
        }
      } else {
        if (label) label.textContent = "开始播放";
        btn.title = "搜索片源并开始播放";
        if (hint) hint.classList.add("hidden");
      }
    }

    /** 发现榜单卡片：打开详情后立即开始播放 */
    async function playFromDiscoverCard(item) {
      if (requireLogin("使用播放功能")) return;
      await openDiscoverDetail(item);
      const meta = {
        title: item.title,
        key: getDiscoverKey(item) || item.title,
        mediaType: item.mediaType || "anime",
        cover: item.cover || "",
        bgmId: item.bgmId || null,
        tmdbId: item.tmdbId || null,
        tmdbType: item.tmdbType || "",
        sourceId: item.sourceId || "",
        total: Number(item.eps || item.total) || 0,
        originalTitle: item.originalTitle || "",
      };
      startPlayByTitle(meta.title, meta);
    }

    function openDetailPlayer() {
      const el = document.getElementById("detailPlayer");
      el.classList.remove("hidden");
      // 滚动到播放区，避免用户看不到
      requestAnimationFrame(() => {
        try { el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch {}
      });
    }

    function hideDetailPlayer() {
      document.getElementById("detailPlayer").classList.add("hidden");
    }

    /** 关闭播放区：停止播放并落盘进度 */
    function teardownPlayer() {
      const prevKey = playSession ? playSession.key : "";
      const prevTitle = playSession ? playSession.title : "";
      if (playSearchAbortCtrl) {
        try { playSearchAbortCtrl.abort(); } catch {}
        playSearchAbortCtrl = null;
      }
      if (stageToastTimer) {
        clearTimeout(stageToastTimer);
        stageToastTimer = null;
      }
      document.getElementById("dplayerStageToast")?.classList.add("hidden");
      document.getElementById("dplayerSeekHud")?.classList.add("hidden");
      document.getElementById("dplayerSpeedBadge")?.classList.add("hidden");
      document.getElementById("dplayerSkipPanel")?.classList.add("hidden");
      document.getElementById("dplayerCustomKwForm")?.classList.add("hidden");
      document.getElementById("dplayerIntroSkipBtn")?.classList.add("hidden");
      document.getElementById("dplayerDiagPanel")?.classList.add("hidden");
      vodDiagState.open = false;
      if (vodDiagState.timer) { clearInterval(vodDiagState.timer); vodDiagState.timer = null; }
      if (playSession) pushProgressToServer({ immediate: true });
      flushLocalProgress();
      clearTimeout(progressSaveTimer);
      document.exitFullscreen?.().catch(() => {});
      destroyPlayer();
      hlsInstance = null;
      onPlayFatal = null;
      playSession = null;
      skipEditScope = "show";
      sourcesExpanded = false;
      epChunkIndex = 0;
      remoteProgressSyncTimer = null;
      syncSkipUI();
      const box = document.getElementById("dplayerEps");
      if (box) box.innerHTML = "";
      const chunksEl = document.getElementById("dplayerEpChunks");
      if (chunksEl) { chunksEl.innerHTML = ""; chunksEl.classList.add("hidden"); }
      const src = document.getElementById("dplayerSources");
      if (src) {
        src.innerHTML = "";
        src.classList.remove("expanded");
      }
      const srcCnt = document.getElementById("dplayerSrcCount");
      if (srcCnt) {
        srcCnt.textContent = "";
        srcCnt.classList.remove("is-streaming");
      }
      const srcToggle = document.getElementById("dplayerSourcesToggleBtn");
      if (srcToggle) srcToggle.classList.add("hidden");
      setSynopsisEmpty("");
      const resume = document.getElementById("dplayerResume");
      if (resume) resume.classList.add("hidden");
      const tip = document.getElementById("dplayerTip");
      if (tip) { tip.textContent = ""; tip.classList.remove("error"); }
      hideOverlay();
      // 关闭后详情页的按钮/胶囊及继续观看架要反映刚存下的记录
      if (prevKey) refreshDetailPlayBtn(prevKey, prevTitle);
      if (typeof renderContinueWatching === "function") renderContinueWatching();
    }

    /** 播放器视频事件绑定（只绑一次） */
    let playerEventsBound = false;
    function bindPlayerEvents() {
      if (playerEventsBound) return;
      playerEventsBound = true;
      bindCrossTabPlayLock();
      const video = document.getElementById("dplayerVideo");

      const onReady = () => {
        clearPlayStallTimer();
        hideOverlay();
        try { video.playbackRate = currentPlayRate; } catch {}
        // 记录本次已看
        if (playSession) {
          const ep = playSession.eps[playSession.epIndex];
          if (ep) markSeenEp(playSession.key, seenKeyOf(ep, playSession.epIndex));
          renderEpisodeGrid();
          // 起播瞬间的 currentTime 可能还是上一集残留的秒数，只写集标识与时长
          saveLocalProgress({
            duration: Number.isFinite(video.duration) ? video.duration : 0,
          });
          maybeAutoSkipIntro(video);
        }
      };
      video.addEventListener("loadeddata", onReady);

      // 真正出画面就撤掉遮罩（playing / timeupdate 双保险，避免 waiting 卡住遮罩）
      const dismissOverlay = () => {
        if (video.readyState >= 2) {
          clearPlayStallTimer();
          hideOverlay();
        }
      };
      video.addEventListener("play", () => {
        notifyOtherTabsPlaying();
        try { video.playbackRate = currentPlayRate; } catch {}
      });
      video.addEventListener("playing", () => {
        dismissOverlay();
        maybeAutoSkipIntro(video);
      });
      video.addEventListener("canplay", dismissOverlay);
      video.addEventListener("timeupdate", () => {
        if (video.currentTime > 0.15) dismissOverlay();
        if (!playSession) return;
        maybeAutoSkipIntro(video);
        updateSkipSegmentButton(video);
        updateVodDiagPanel();
        if (
          !playSession.epHevcWarned &&
          !video.paused &&
          video.readyState >= 2 &&
          video.currentTime > 1.8 &&
          video.videoWidth === 0
        ) {
          warnHevcIfNeeded("no-video-track");
        }
        const cfg = getEffectiveSkipConfig(playSession.key, playSession.mediaType);
        const epSkip = playSession.epSkip || (playSession.epSkip = { introDone: false, outroDone: false, startAt: 0 });
        const dbCredits = Array.isArray(playSession.skipSegments)
          ? playSession.skipSegments.find((s) => s.type === "credits" && Number.isFinite(s.startSec))
          : null;
        if (
          cfg.autoSkipOutro &&
          !epSkip.outroDone &&
          !video.paused &&
          Number.isFinite(video.duration) &&
          video.currentTime > 30
        ) {
          const hitCredits = dbCredits && video.currentTime >= dbCredits.startSec;
          const hitFixed = !dbCredits && cfg.outroSec > 0 && video.duration > cfg.outroSec + 60 && video.duration - video.currentTime <= cfg.outroSec;
          if (hitCredits || hitFixed) {
            epSkip.outroDone = true;
            if (playSession.epIndex + 1 < playSession.eps.length) {
              saveLocalProgress({ position: 0, duration: 0 });
              pushProgressToServer({ immediate: true, position: 0, duration: 0 });
              showStageToast(hitCredits ? "TheIntroDB 已精准跳过片尾，切至下一集" : "已跳过片尾，即将播放下一集", 2000);
              playNextEpisode();
            } else {
              showStageToast("已到达最后一集片尾", 2000);
            }
          }
        }
      });
      video.addEventListener("waiting", () => {
        // 只在确实还没出画面时提示缓冲
        if (video.readyState < 2) setOverlay("正在缓冲…", false, true);
      });

      // 移动端双击左右半区快进/快退（支持连击累加）+ 长按 2.0x 快进（单击绝不误触发）
      let touchStartX = 0;
      let touchStartY = 0;
      let touchMoved = false;
      let lastTapTime = 0;
      let lastTapSide = null;
      let comboSide = null;
      let comboTotal = 0;
      let comboTimer = null;
      let longPressTimer = null;
      let longPressActive = false;

      const cancelLongPress = () => {
        if (longPressTimer) {
          clearTimeout(longPressTimer);
          longPressTimer = null;
        }
        if (longPressActive) {
          longPressActive = false;
          try { video.playbackRate = currentPlayRate; } catch {}
          document.getElementById("dplayerSpeedBadge")?.classList.add("hidden");
        }
      };

      const applySeekCombo = (dir, stepSec = 10) => {
        const absStep = Math.max(1, Math.abs(Number(stepSec) || 10));
        const delta = dir === "left" ? -absStep : absStep;
        const curTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
        const nextRaw = Math.max(0, curTime + delta);
        const nextTime = Number.isFinite(video.duration) && video.duration > 0 ? Math.min(video.duration, nextRaw) : nextRaw;
        try { video.currentTime = nextTime; } catch {}
        comboTotal = (comboSide === dir ? comboTotal : 0) + absStep;
        comboSide = dir;
        const hud = document.getElementById("dplayerSeekHud");
        if (hud) {
          hud.classList.remove("hidden", "is-left", "is-right");
          hud.classList.add(dir === "left" ? "is-left" : "is-right");
          hud.textContent = dir === "left" ? "« " + comboTotal + " 秒" : comboTotal + " 秒 »";
          void hud.offsetWidth;
        }
        if (comboTimer) clearTimeout(comboTimer);
        comboTimer = setTimeout(() => {
          document.getElementById("dplayerSeekHud")?.classList.add("hidden");
          comboSide = null;
          comboTotal = 0;
          comboTimer = null;
        }, 750);
      };

      window.__dplayerSeekByDelta = (deltaSec) => {
        if (!playSession || !video) return;
        const dir = Number(deltaSec) < 0 ? "left" : "right";
        applySeekCombo(dir, Math.abs(Number(deltaSec) || 10));
      };

      video.addEventListener("touchstart", (e) => {
        if (!e.touches || e.touches.length !== 1) {
          cancelLongPress();
          return;
        }
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchMoved = false;
        const rect = video.getBoundingClientRect();
        const y = touchStartY - rect.top;
        // 避开底部原生控制条区域（下 22%）
        if (playSession && rect.height > 0 && y <= rect.height * 0.78 && !video.paused) {
          if (longPressTimer) clearTimeout(longPressTimer);
          longPressTimer = setTimeout(() => {
            longPressTimer = null;
            if (!touchMoved && playSession && !video.paused) {
              longPressActive = true;
              try { video.playbackRate = 2.0; } catch {}
              document.getElementById("dplayerSpeedBadge")?.classList.remove("hidden");
            }
          }, 450);
        }
      }, { passive: true });

      video.addEventListener("touchmove", (e) => {
        if (!e.touches || e.touches.length !== 1) {
          cancelLongPress();
          return;
        }
        const dx = e.touches[0].clientX - touchStartX;
        const dy = e.touches[0].clientY - touchStartY;
        if (Math.hypot(dx, dy) > 15) {
          touchMoved = true;
          cancelLongPress();
        }
      }, { passive: true });

      video.addEventListener("touchcancel", () => {
        cancelLongPress();
      }, { passive: true });

      video.addEventListener("touchend", (e) => {
        if (longPressActive) {
          e.preventDefault();
          cancelLongPress();
          return;
        }
        cancelLongPress();
        if (!playSession || touchMoved || !e.changedTouches || e.changedTouches.length !== 1) return;
        if (!Number.isFinite(video.duration) || video.duration <= 0) return;
        const touch = e.changedTouches[0];
        const rect = video.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = touch.clientX - rect.left;
        const y = touch.clientY - rect.top;
        // 避开底部原生控制条区域（下 22%）及中央区域（38%~62%）
        if (y > rect.height * 0.78) return;
        if (x >= rect.width * 0.38 && x <= rect.width * 0.62) return;
        const side = x < rect.width * 0.38 ? "left" : "right";
        const now = Date.now();
        if (comboSide && comboSide === side) {
          e.preventDefault();
          applySeekCombo(side, 10);
          return;
        }
        if (now - lastTapTime < 320 && lastTapSide === side) {
          e.preventDefault();
          lastTapTime = 0;
          lastTapSide = null;
          comboTotal = 0;
          applySeekCombo(side, 10);
          return;
        }
        lastTapTime = now;
        lastTapSide = side;
      });

      // 移动端全屏自动横屏锁定，退出全屏自动解锁
      const onFullscreenChange = () => {
        const stage = document.getElementById("dplayerStage");
        const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
        const isMobile = window.innerWidth <= 960 || Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
        if (fsEl && stage && fsEl === stage) {
          if (isMobile && screen.orientation && typeof screen.orientation.lock === "function") {
            screen.orientation.lock("landscape").catch(() => {});
          }
        } else if (!fsEl && screen.orientation && typeof screen.orientation.unlock === "function") {
          try { screen.orientation.unlock(); } catch {}
        }
      };
      document.addEventListener("fullscreenchange", onFullscreenChange);
      document.addEventListener("webkitfullscreenchange", onFullscreenChange);

      let lastLocalPosSaveMs = 0;
      video.addEventListener("timeupdate", () => {
        if (!playSession || !video.duration) return;
        // 播放进度达到 85% 自动打卡并更新追番集数/状态
        if (
          currentUser &&
          !playSession.epScrobbled &&
          !video.paused &&
          Number.isFinite(video.duration) &&
          video.duration > 60 &&
          video.currentTime / video.duration >= 0.85
        ) {
          playSession.epScrobbled = true;
          const saved = Array.isArray(allItems)
            ? allItems.find(
                (it) =>
                  it &&
                  (it.id === playSession.key ||
                    (playSession.bgmId && Number(it.bgmId) === Number(playSession.bgmId)) ||
                    (playSession.tmdbId && Number(it.tmdbId) === Number(playSession.tmdbId)) ||
                    normalizeContinueTitle(it.title) === normalizeContinueTitle(playSession.title))
              )
            : null;
          if (saved) {
            const ep = playSession.eps[playSession.epIndex];
            const isMovie = isMovieSingleItem(saved);
            const targetEp = isMovie ? 1 : (epOrder(ep?.label) || playSession.epIndex + 1);
            if (targetEp > (Number(saved.watched) || 0)) {
              const patch = { watched: targetEp };
              if (saved.status === "想看") patch.status = "在追";
              if ((Number(saved.total) || 0) > 0 && targetEp >= Number(saved.total)) {
                patch.status = "已看完";
              }
              api("/api/anime/" + encodeURIComponent(saved.id), {
                method: "PATCH",
                body: JSON.stringify(patch),
              })
                .then((res) => {
                  const updated = res && res.item ? res.item : { ...saved, ...patch };
                  const idx = allItems.findIndex((x) => x.id === saved.id);
                  if (idx >= 0) allItems[idx] = updated;
                  if (activeDetailMode === "saved" && activeDetailId === saved.id) {
                    renderSavedDetail(updated);
                  }
                  if (activeSubView === "mine" && activeChannel !== "ranking" && activeChannel !== "iptv") {
                    renderLibrary(true);
                  }
                  showStageToast(
                    isMovie ? "已自动打卡：标为已观看" : "已自动打卡：看到第 " + targetEp + " 集",
                    2400
                  );
                })
                .catch(() => {});
            }
          }
        }
        const now = Date.now();
        if (now - lastLocalPosSaveMs < 3000) return;
        lastLocalPosSaveMs = now;
        saveLocalProgress({
          position: video.currentTime || 0,
          duration: Number.isFinite(video.duration) ? video.duration : 0,
        });
      });

      video.addEventListener("pause", () => {
        if (playSession) pushProgressToServer({ immediate: false });
      });

      video.addEventListener("ended", () => {
        if (!playSession) return;
        saveLocalProgress({ position: 0, duration: 0 });
        pushProgressToServer({ immediate: true });
        if (!playNextEpisode()) {
          const tip = document.getElementById("dplayerTip");
          tip.textContent = "已播放完整部剧集。";
          setOverlay("播放完毕", false, false);
        }
      });

      video.addEventListener("error", () => {
        if (!playSession) return;
        clearPlayStallTimer();
        if (typeof onPlayFatal === "function") {
          const fn = onPlayFatal;
          onPlayFatal = null;
          fn("媒体加载失败");
          return;
        }
        const tip = document.getElementById("dplayerTip");
        tip.textContent = "视频加载失败，请换一个线路或剧集。";
        tip.classList.add("error");
        setOverlay("视频加载失败", true, false);
      });

      const pipBtn = document.getElementById("dplayerPipBtn");
      if (pipBtn) {
        const pipSupported = Boolean(
          (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === "function") ||
          typeof video.webkitSetPresentationMode === "function"
        );
        pipBtn.classList.toggle("hidden", !pipSupported);
      }
      applyPlayRate(currentPlayRate);

      // 每 30 秒把进度回写服务端（跨设备；隐藏标签页暂停回写）
      setInterval(() => {
        if (!playSession || document.visibilityState === "hidden") return;
        if (document.getElementById("dplayerVideo")?.paused) return;
        pushProgressToServer({ immediate: true });
      }, 30000);
    }

    let lastPlayLaunchMeta = null;

    function buildPlaySearchCandidates(title, opts = {}) {
      const out = [];
      const seen = new Set();
      const push = (val) => {
        const s = String(val || "").trim().slice(0, 100);
        const norm = s.toLowerCase();
        if (s.length >= 2 && !seen.has(norm)) {
          seen.add(norm);
          out.push(s);
        }
      };
      const isShort = opts.mediaType === "short";
      if (opts.customKeyword) push(opts.customKeyword);
      const baseKw = playSearchKeyword(title) || title;
      const primaryKw = (isShort ? shortPlaySearchKeyword(title) : baseKw) || baseKw;
      push(primaryKw);
      if (isShort && baseKw && baseKw !== primaryKw) push(baseKw);

      // 剥离标点
      const noPunct = String(primaryKw || "").replace(/[！!？?：:·・~～,，.。/\\|]+/g, " ").replace(/\s+/g, " ").trim();
      push(noPunct);

      // 剥离副标题（冒号/破折号后）
      const subSplit = String(primaryKw || "").split(/\s*(?:：|:| - |——|—)\s*/);
      if (subSplit.length > 1 && subSplit[0].trim().length >= 2) {
        push(subSplit[0].trim());
      }

      // 去除空格
      if (/\s/.test(noPunct)) {
        push(noPunct.replace(/\s+/g, ""));
      }

      // 原名备选
      if (opts.originalTitle) {
        push(playSearchKeyword(opts.originalTitle) || opts.originalTitle);
      }

      // 过长标题取前 6 个字符兜底
      if (noPunct.length >= 8) {
        push(noPunct.slice(0, 6).trim());
      }
      return out;
    }

    function openCustomKeywordBar(prefill = "") {
      const form = document.getElementById("dplayerCustomKwForm");
      const input = document.getElementById("dplayerCustomKwInput");
      if (!form || !input) return;
      form.classList.remove("hidden");
      input.value = prefill || lastPlayLaunchMeta?.customKeyword || playSession?.title || lastPlayLaunchMeta?.title || "";
      setTimeout(() => {
        try { input.focus(); input.select(); } catch {}
      }, 30);
    }

    /**
     * 统一入口：打开详情内嵌播放器
     * @param {string} title 片名
     * @param {object} opts { key, mediaType, cover, bgmId, tmdbId, tmdbType, sourceId, total, originalTitle, customKeyword, preferSource, epIndex, startAt, skipResume }
     */
    function numberToCnSeason(n) {
      const num = Math.round(Number(n) || 0);
      if (num <= 0 || num >= 100) return String(num);
      const chars = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
      if (num < 10) return chars[num];
      if (num === 10) return "十";
      if (num < 20) return "十" + chars[num % 10];
      return chars[Math.floor(num / 10)] + "十" + (num % 10 > 0 ? chars[num % 10] : "");
    }

    function extractSeasonNumberFromTitle(raw) {
      const s = String(raw || "");
      const mCn = /第\s*([0-9]+|[零〇一二三四五六七八九十百两]+)\s*(?:季|部|部分)/.exec(s);
      if (mCn) {
        const token = mCn[1];
        if (/^\d+$/.test(token)) return parseInt(token, 10) || 0;
        const map = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
        let total = 0, cur = 0;
        for (const ch of token) {
          if (ch in map) cur = map[ch];
          else if (ch === "十") { total += (cur || 1) * 10; cur = 0; }
          else if (ch === "百") { total += (cur || 1) * 100; cur = 0; }
          else return 0;
        }
        return total + cur;
      }
      const mEn = /(?:Season\s*(\d+)|S(\d{1,2})\b)/i.exec(s);
      if (mEn) return parseInt(mEn[1] || mEn[2], 10) || 0;
      return 0;
    }

    function stripSeasonSuffixForSearch(raw) {
      return String(raw || "")
        .replace(/[（(【\[][^）)】\]]*[）)】\]]/g, " ")
        .replace(/\s*第\s*[0-9一二三四五六七八九十百两]+\s*(?:部分|季度|季|期|部|篇|弹|章)\s*/g, " ")
        .replace(/\s*(?:Part\s*\.?\s*\d+|Season\s*\d+|Cour\s*\d+|S\d{1,2})\s*/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    function buildSeasonSearchKeyword(baseTitle, seasonObj) {
      const base = stripSeasonSuffixForSearch(baseTitle) || String(baseTitle || "").trim();
      const sn = Number(seasonObj?.seasonNumber || 0);
      if (sn === 0) return base + " 特别篇";
      return base + " 第" + numberToCnSeason(sn) + "季";
    }

    function renderPlayerSeasonsBar() {
      const row = document.getElementById("dplayerSeasonsRow");
      const box = document.getElementById("dplayerSeasons");
      const cntEl = document.getElementById("dplayerSeasonCount");
      if (!row || !box) return;
      if (!Array.isArray(detailSeasonsList) || detailSeasonsList.length <= 1) {
        row.classList.add("hidden");
        box.innerHTML = "";
        if (cntEl) cntEl.textContent = "";
        return;
      }
      row.classList.remove("hidden");
      if (cntEl) cntEl.textContent = "共 " + detailSeasonsList.length + " 季";
      box.innerHTML = "";
      for (const s of detailSeasonsList) {
        const sn = Number(s.seasonNumber || 0);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "dplayer-season-btn" + (activeSeasonNumber === sn ? " active" : "");
        const label = sn === 0 ? (s.title || "特别篇") : ("第 " + sn + " 季");
        btn.textContent = label;
        if (Number(s.eps) > 0) {
          const epSpan = document.createElement("span");
          epSpan.className = "season-eps";
          epSpan.textContent = Number(s.eps) + "集";
          btn.appendChild(epSpan);
        }
        btn.addEventListener("click", () => selectAndPlaySeason(s));
        box.appendChild(btn);
      }
    }

    function selectAndPlaySeason(seasonObj) {
      if (!seasonObj) return;
      const meta = lastPlayLaunchMeta || currentDetailPlayMeta();
      if (!meta || !meta.title) return;
      const sn = Number(seasonObj.seasonNumber || 0);
      activeSeasonNumber = sn;
      renderPlayerSeasonsBar();
      const kw = buildSeasonSearchKeyword(meta.title, seasonObj);
      startPlayByTitle(meta.title, {
        key: meta.key,
        mediaType: meta.mediaType,
        cover: meta.cover || "",
        bgmId: meta.bgmId || null,
        tmdbId: meta.tmdbId || null,
        tmdbType: meta.tmdbType || "",
        sourceId: meta.sourceId || "",
        total: Number(seasonObj.eps) || meta.total || 0,
        originalTitle: meta.originalTitle || "",
        customKeyword: kw,
        seasonNumber: sn,
        skipResume: true,
      });
    }

    async function startPlayByTitle(title, opts = {}) {
      if (requireLogin("使用播放功能")) return;
      const key = opts.key || title || "";
      const mt = opts.mediaType || "anime";
      let effectiveCustomKw = opts.customKeyword || "";
      if (opts.seasonNumber !== undefined && opts.seasonNumber !== null) {
        activeSeasonNumber = Number(opts.seasonNumber);
      } else if (Array.isArray(detailSeasonsList) && detailSeasonsList.length > 1 && !effectiveCustomKw) {
        let picked = null;
        const savedRec = typeof getLocalProgress === "function" ? getLocalProgress(key) : null;
        const recSeason = extractSeasonNumberFromTitle(savedRec?.sourceTitle || "");
        if (recSeason > 0) {
          picked = detailSeasonsList.find((x) => Number(x.seasonNumber) === recSeason) || null;
        }
        if (!picked) {
          picked = detailSeasonsList.find((x) => Number(x.seasonNumber) === 1) || detailSeasonsList[0];
        }
        if (picked) {
          activeSeasonNumber = Number(picked.seasonNumber || 0);
          effectiveCustomKw = buildSeasonSearchKeyword(title, picked);
        }
      }
      const candidates = buildPlaySearchCandidates(title, { ...opts, customKeyword: effectiveCustomKw, mediaType: mt });
      const kw = candidates[0] || String(title || "").trim();
      if (!kw) {
        showToast("片名为空，无法搜索播放资源");
        return;
      }
      lastPlayLaunchMeta = {
        title,
        key,
        mediaType: mt,
        cover: opts.cover || "",
        bgmId: Number(opts.bgmId) || null,
        tmdbId: Number(opts.tmdbId) || null,
        tmdbType: opts.tmdbType || "",
        sourceId: opts.sourceId || "",
        total: Number(opts.total) || 0,
        originalTitle: opts.originalTitle || "",
        customKeyword: effectiveCustomKw,
      };
      renderPlayerSeasonsBar();

      const isAnime = mt === "anime";
      const bnsLoginBtn = document.getElementById("dplayerBnsLoginBtn");
      const bnsWebLink = document.getElementById("dplayerBnsWebLink");
      if (bnsLoginBtn) bnsLoginBtn.classList.toggle("hidden", !isAnime);
      if (bnsWebLink) {
        bnsWebLink.classList.toggle("hidden", !isAnime);
        bnsWebLink.href = "https://bainiaoshe.com/#/search?q=" + encodeURIComponent(title || kw) + "&type=anime";
      }

      openDetailPlayer();
      bindPlayerEvents();
      if (playSearchAbortCtrl) {
        try { playSearchAbortCtrl.abort(); } catch {}
        playSearchAbortCtrl = null;
      }
      if (playSession) {
        destroyPlayer();
        playSession = null;
      }
      epListReversed = false;
      epChunkIndex = 0;
      sourcesExpanded = false;
      skipEditScope = "show";
      document.getElementById("dplayerSkipPanel")?.classList.add("hidden");
      document.getElementById("dplayerCustomKwForm")?.classList.add("hidden");
      document.getElementById("dplayerIntroSkipBtn")?.classList.add("hidden");
      document.getElementById("dplayerDiagPanel")?.classList.add("hidden");
      vodDiagState.open = false;
      if (vodDiagState.timer) { clearInterval(vodDiagState.timer); vodDiagState.timer = null; }
      syncSkipUI();

      const tip = document.getElementById("dplayerTip");
      const epsBox = document.getElementById("dplayerEps");
      const chunksBox = document.getElementById("dplayerEpChunks");
      const srcBox = document.getElementById("dplayerSources");
      epsBox.innerHTML = "";
      if (chunksBox) { chunksBox.innerHTML = ""; chunksBox.classList.add("hidden"); }
      srcBox.innerHTML = "";
      srcBox.classList.remove("expanded");
      const srcCnt = document.getElementById("dplayerSrcCount");
      if (srcCnt) {
        srcCnt.textContent = "";
        srcCnt.classList.remove("is-streaming");
      }
      document.getElementById("dplayerSourcesToggleBtn")?.classList.add("hidden");
      tip.textContent = "";
      tip.classList.remove("error");
      document.getElementById("dplayerEpCount").textContent = "";
      setSynopsisEmpty("");
      document.getElementById("dplayerResume").classList.add("hidden");
      const activeSeasonLabel =
        activeSeasonNumber !== null && Array.isArray(detailSeasonsList) && detailSeasonsList.length > 1
          ? (activeSeasonNumber === 0 ? " · 特别篇" : " · 第 " + activeSeasonNumber + " 季")
          : "";
      setFsHead(title + activeSeasonLabel, "正在搜索播放资源…");
      setOverlay("正在搜索播放资源…", false, true);

      const seq = ++playSearchSeq;
      const cacheScopeKey = mt + ":" + kw;
      const remoteProgPromise =
        !opts.skipResume && currentUser && !remoteProgressLoaded
          ? loadRemoteProgress().catch(() => {})
          : Promise.resolve();

      const buildEmptyActions = () => [
        { label: "换词搜源", primary: true, onClick: () => openCustomKeywordBar(kw) },
        {
          label: "刷新重试",
          onClick: () => startPlayByTitle(title, { ...opts, forceRefresh: true }),
        },
      ];

      // 已缓存则秒开；手动点「刷新源」或「换词搜源」时强制绕过缓存
      const cachedData = opts.forceRefresh || opts.customKeyword ? null : readSearchCache(cacheScopeKey);
      if (cachedData) {
        if (typeof cachedData.bnsConnected === "boolean") {
          bnsStatus.connected = cachedData.bnsConnected;
          syncBnsUI();
        }
        const results = (cachedData.results || []).filter((r) => flattenEps(r).length > 0);
        if (results.length === 0) {
          setOverlay("没有找到可用片源", true, false, buildEmptyActions());
          tip.textContent =
            "没有找到《" + title + "》的播放资源。" +
            (cachedData.errors && cachedData.errors.length ? "（" + cachedData.errors.join("、") + " 暂时不可用）" : "") +
            " 可以点击「换词搜源」输入更短的片名或别名。";
          tip.classList.add("error");
          return;
        }
        playSession = {
          key,
          title,
          mediaType: mt,
          cover: opts.cover || "",
          bgmId: Number(opts.bgmId) || null,
          tmdbId: Number(opts.tmdbId) || null,
          tmdbType: opts.tmdbType || "",
          sourceId: opts.sourceId || "",
          total: Number(opts.total) || 0,
          originalTitle: opts.originalTitle || "",
          customKeyword: opts.customKeyword || "",
          results,
          srcIndex: 0,
          epIndex: 0,
          eps: [],
          triedSources: new Set(),
          searching: false,
          streamProgress: null,
          epScrobbled: false,
        };
        syncSkipUI();
        renderSourceTabs();
        renderEpisodeGrid();
        loadEpisodeSynopsis(playSession.bgmId);

        await remoteProgPromise;
        if (seq !== playSearchSeq) return;
        const rec = opts.skipResume ? null : resolveProgress(key, title);
        let startSrc = 0;
        if (opts.preferSource) {
          const found = results.findIndex((r) => r.source + "|" + r.title === opts.preferSource);
          if (found >= 0) startSrc = found;
        } else if (rec && rec.source) {
          const found = results.findIndex((r) => r.source === rec.source);
          if (found >= 0) startSrc = found;
        }
        playSession.srcIndex = startSrc;
        renderSourceTabs();

        const startEp = typeof opts.epIndex === "number" ? opts.epIndex : rec ? Number(rec.epIndex) || 0 : 0;
        const savedPos =
          rec && Number(rec.position) > 5 && (!Number(rec.duration) || Number(rec.position) < Number(rec.duration) - 15)
            ? Number(rec.position)
            : 0;
        const startAt =
          typeof opts.startAt === "number"
            ? Math.max(0, opts.startAt)
            : opts.skipResume
              ? 0
              : savedPos;

        epChunkIndex = Math.floor(Math.max(0, startEp) / EP_CHUNK_SIZE);
        renderEpisodeGrid();
        const safeEp = Math.min(Math.max(0, startEp), playSession.eps.length - 1);
        pickEpisode(safeEp, { startAt });
        renderResumeBar();
        refreshDetailPlayBtn(key, title);
        return;
      }

      // 实时流式并发搜源：首批命中即可开播，后续线路动态合入并保留测速延迟
      const abortCtrl = new AbortController();
      playSearchAbortCtrl = abortCtrl;
      const streamMap = new Map();
      let streamErrors = [];
      let bnsConnectedFlag;
      let totalSources = 0;
      let completedSources = 0;
      let streamDone = false;
      let playbackStarted = false;
      let earlyStartTimer = null;

      const getSortedValidResults = () => {
        const arr = [...streamMap.values()].filter((r) => flattenEps(r).length > 0);
        arr.sort((a, b) => comparePlayResultsClient(a, b, bnsConnectedFlag));
        return arr;
      };

      const mergeIncomingResults = () => {
        if (!playSession || seq !== playSearchSeq) return;
        const activeObj = playSession.results[playSession.srcIndex];
        const failedObjs = new Set(
          [...(playSession.triedSources || [])].map((idx) => playSession.results[idx]).filter(Boolean)
        );
        const nextResults = getSortedValidResults();
        playSession.results = nextResults;
        if (activeObj) {
          const newIdx = nextResults.indexOf(activeObj);
          playSession.srcIndex = newIdx >= 0 ? newIdx : 0;
        } else {
          playSession.srcIndex = 0;
        }
        const nextTried = new Set();
        failedObjs.forEach((obj) => {
          const idx = nextResults.indexOf(obj);
          if (idx >= 0) nextTried.add(idx);
        });
        playSession.triedSources = nextTried;
        playSession.searching = !streamDone;
        playSession.streamProgress = !streamDone && totalSources > 0 ? { done: completedSources, total: totalSources } : null;
        renderSourceTabs();
      };

      const beginPlaybackFromCurrentResults = async () => {
        if (playbackStarted || seq !== playSearchSeq) return;
        const initialResults = getSortedValidResults();
        if (initialResults.length === 0) return;
        playbackStarted = true;
        if (earlyStartTimer) {
          clearTimeout(earlyStartTimer);
          earlyStartTimer = null;
        }

        await remoteProgPromise;
        if (seq !== playSearchSeq) return;

        // await 期间可能有更多更快/更匹配线路到达，再取一次最新排序列表
        const results = getSortedValidResults();
        if (results.length === 0) return;

        const rec = opts.skipResume ? null : resolveProgress(key, title);
        let startSrc = 0;
        if (opts.preferSource) {
          const found = results.findIndex((r) => r.source + "|" + r.title === opts.preferSource);
          if (found >= 0) startSrc = found;
        } else if (rec && rec.source) {
          const found = results.findIndex((r) => r.source === rec.source);
          if (found >= 0) startSrc = found;
        }

        playSession = {
          key,
          title,
          mediaType: mt,
          cover: opts.cover || "",
          bgmId: Number(opts.bgmId) || null,
          tmdbId: Number(opts.tmdbId) || null,
          tmdbType: opts.tmdbType || "",
          sourceId: opts.sourceId || "",
          total: Number(opts.total) || 0,
          originalTitle: opts.originalTitle || "",
          customKeyword: opts.customKeyword || "",
          results,
          srcIndex: startSrc,
          epIndex: 0,
          eps: [],
          triedSources: new Set(),
          searching: !streamDone,
          streamProgress: !streamDone && totalSources > 0 ? { done: completedSources, total: totalSources } : null,
          epScrobbled: false,
        };
        syncSkipUI();
        renderSourceTabs();
        renderEpisodeGrid();
        loadEpisodeSynopsis(playSession.bgmId);

        const startEp = typeof opts.epIndex === "number" ? opts.epIndex : rec ? Number(rec.epIndex) || 0 : 0;
        const savedPos =
          rec && Number(rec.position) > 5 && (!Number(rec.duration) || Number(rec.position) < Number(rec.duration) - 15)
            ? Number(rec.position)
            : 0;
        const startAt =
          typeof opts.startAt === "number"
            ? Math.max(0, opts.startAt)
            : opts.skipResume
              ? 0
              : savedPos;

        const safeEp = Math.min(Math.max(0, startEp), playSession.eps.length - 1);
        pickEpisode(safeEp, { startAt });
        renderResumeBar();
        refreshDetailPlayBtn(key, title);
      };

      const maybeScheduleEarlyStart = () => {
        if (playbackStarted || seq !== playSearchSeq) return;
        const results = getSortedValidResults();
        if (results.length === 0) return;
        const rec = opts.skipResume ? null : resolveProgress(key, title);
        const preferredMatched = Boolean(
          (opts.preferSource && results.some((r) => r.source + "|" + r.title === opts.preferSource)) ||
          (!opts.preferSource && rec?.source && results.some((r) => r.source === rec.source))
        );
        if (preferredMatched) {
          if (earlyStartTimer) {
            clearTimeout(earlyStartTimer);
            earlyStartTimer = null;
          }
          beginPlaybackFromCurrentResults();
          return;
        }
        const hasStrongHit = results.length >= 2 || results.some((r) => (r.score || 0) >= 85 || r.globalCdn);
        if (hasStrongHit && !earlyStartTimer) {
          earlyStartTimer = setTimeout(() => {
            earlyStartTimer = null;
            if (!playbackStarted && seq === playSearchSeq) {
              beginPlaybackFromCurrentResults();
            }
          }, 280);
        }
      };

      try {
        await searchPlayStream(kw, {
          refresh: Boolean(opts.forceRefresh),
          mediaType: mt,
          signal: abortCtrl.signal,
          onEvent: (msg) => {
            if (seq !== playSearchSeq || !msg) return;
            if (msg.type === "start") {
              totalSources = Number(msg.totalSources) || 0;
              if (srcCnt && totalSources > 0) {
                srcCnt.textContent = "搜源中 0/" + totalSources;
                srcCnt.classList.add("is-streaming");
              }
            } else if (msg.type === "batch" || msg.type === "bns") {
              if (typeof msg.completedSources === "number") completedSources = msg.completedSources;
              if (typeof msg.totalSources === "number") totalSources = msg.totalSources;
              if (msg.type === "bns" && typeof msg.bnsConnected === "boolean") {
                bnsConnectedFlag = msg.bnsConnected;
                bnsStatus.connected = msg.bnsConnected;
                syncBnsUI();
              }
              const list = Array.isArray(msg.results) ? msg.results : [];
              for (const item of list) {
                if (!item || !item.source || flattenEps(item).length === 0) continue;
                const dkey = item.source + "|" + item.title;
                if (!streamMap.has(dkey)) streamMap.set(dkey, item);
              }
              if (!playbackStarted) {
                const count = getSortedValidResults().length;
                if (count > 0) {
                  setOverlay(
                    "已找到 " + count + " 条线路，正在测速 (" + completedSources + "/" + (totalSources || "?") + ")…",
                    false,
                    true
                  );
                }
                if (srcCnt && totalSources > 0) {
                  srcCnt.textContent = "已找到 " + count + " 条 · 搜源中 " + completedSources + "/" + totalSources;
                  srcCnt.classList.add("is-streaming");
                }
                maybeScheduleEarlyStart();
              } else {
                mergeIncomingResults();
              }
            } else if (msg.type === "progress") {
              if (typeof msg.completedSources === "number") completedSources = msg.completedSources;
              if (typeof msg.totalSources === "number") totalSources = msg.totalSources;
              if (playbackStarted && playSession) {
                playSession.streamProgress = { done: completedSources, total: totalSources };
                const cntEl = document.getElementById("dplayerSrcCount");
                if (cntEl && totalSources > 0) {
                  cntEl.textContent =
                    "已找到 " + playSession.results.length + " 条 · 搜源中 " + completedSources + "/" + totalSources;
                  cntEl.classList.add("is-streaming");
                }
              } else if (srcCnt && totalSources > 0) {
                const count = getSortedValidResults().length;
                srcCnt.textContent =
                  (count > 0 ? "已找到 " + count + " 条 · " : "") + "搜源中 " + completedSources + "/" + totalSources;
                srcCnt.classList.add("is-streaming");
              }
            } else if (msg.type === "complete") {
              streamDone = true;
              if (Array.isArray(msg.errors)) streamErrors = msg.errors;
              if (typeof msg.bnsConnected === "boolean") {
                bnsConnectedFlag = msg.bnsConnected;
                bnsStatus.connected = msg.bnsConnected;
                syncBnsUI();
              }
              if (playbackStarted) mergeIncomingResults();
            } else if (msg.type === "error") {
              throw new Error(msg.message || "流式搜源异常");
            }
          },
        });
      } catch (err) {
        if (earlyStartTimer) {
          clearTimeout(earlyStartTimer);
          earlyStartTimer = null;
        }
        if (err?.name === "AbortError" || seq !== playSearchSeq) return;
        // 流式搜源异常时不立即放弃，继续走 JSON 多级回退搜源
      } finally {
        if (playSearchAbortCtrl === abortCtrl) playSearchAbortCtrl = null;
      }

      if (seq !== playSearchSeq) return;
      if (earlyStartTimer) {
        clearTimeout(earlyStartTimer);
        earlyStartTimer = null;
      }
      streamDone = true;

      let finalResults = getSortedValidResults();
      if (!playbackStarted && finalResults.length === 0) {
        // 多级关键词自动回退（JSON 接口，最多再试 3 个简化词）
        const fallbackTerms = candidates.slice(1, 4);
        for (const cand of fallbackTerms) {
          if (seq !== playSearchSeq) return;
          setOverlay("正在尝试简化片名搜源「" + cand + "」…", false, true);
          try {
            const fallbackData = await searchPlay(cand, Boolean(opts.forceRefresh), mt);
            if (seq !== playSearchSeq) return;
            if (fallbackData && Array.isArray(fallbackData.results) && fallbackData.results.length > 0) {
              fallbackData.results.forEach((item) => {
                if (item && item.source && flattenEps(item).length > 0) {
                  streamMap.set(item.source + "|" + item.title, item);
                }
              });
              streamErrors = Array.isArray(fallbackData.errors) ? fallbackData.errors : streamErrors;
              finalResults = getSortedValidResults();
              if (finalResults.length > 0) break;
            }
          } catch {}
        }
      }

      if (finalResults.length > 0 && !opts.customKeyword) {
        writeSearchCache(cacheScopeKey, {
          keyword: kw,
          results: finalResults.slice(0, 40),
          errors: streamErrors,
          bnsConnected: bnsConnectedFlag,
          fetchedAt: Date.now(),
        });
      }

      if (!playbackStarted) {
        if (finalResults.length === 0) {
          if (srcCnt) {
            srcCnt.textContent = "";
            srcCnt.classList.remove("is-streaming");
          }
          setOverlay("没有找到可用片源", true, false, buildEmptyActions());
          tip.textContent =
            "没有找到《" + title + "》的播放资源。" +
            (streamErrors.length ? "（" + streamErrors.join("、") + " 暂时不可用）" : "") +
            " 可以点击「换词搜源」输入更短的片名或别名。";
          tip.classList.add("error");
          return;
        }
        await beginPlaybackFromCurrentResults();
      }
      if (playSession && seq === playSearchSeq) {
        playSession.searching = false;
        playSession.streamProgress = null;
        renderSourceTabs();
      }
    }

    function openDetail(id) {
      const item = allItems.find((x) => x.id === id);
      if (!item) return;
      activeDetailMode = "saved";
      activeDetailId = id;
      activeDiscoverDetail = null;
      detailSeasonsList = [];
      activeSeasonNumber = null;
      renderPlayerSeasonsBar();
      teardownPlayer();
      hideDetailPlayer();
      renderSavedDetail(item);
      detailBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      // 观看历程 + 系列关系（我的片单详情同样支持）
      resetDetailSidePanels();
      loadDetailHistory(item.id);
      if (item.bgmId) {
        loadSeriesRelations({ bgmId: item.bgmId, title: item.title });
      } else if (item.tmdbId) {
        loadSeriesRelations({
          tmdbId: item.tmdbId,
          tmdbType: item.tmdbType || (getItemMediaType(item) === "movie" ? "movie" : "tv"),
          title: item.title,
        });
      } else if (getItemMediaType(item) === "short" && item.title) {
        loadSeriesRelations({
          mediaType: "short",
          sourceId: item.sourceId || "",
          title: item.title,
        });
      }
      // 远程记录返回后刷新按钮文案（跨设备打开详情时第一次读不到服务端数据）
      loadRemoteProgress().then(() => {
        if (activeDetailMode === "saved" && activeDetailId === id) {
          refreshDetailPlayBtn(item.id, item.title);
        }
      }).catch(() => {});
      if ((getItemMediaType(item) === "anime" || item.tmdbId) && (!item.cover || !item.summary)) {
        enrichOne(id, false).catch(() => {});
      }
    }

    async function openDiscoverDetail(item) {
      const key = getDiscoverKey(item);
      const mySeq = ++detailReqSeq;
      activeDetailMode = "discover";
      activeDetailId = null;
      activeDiscoverDetail = { base: item, detail: null };
      detailSeasonsList = [];
      activeSeasonNumber = null;
      renderPlayerSeasonsBar();
      teardownPlayer();
      hideDetailPlayer();

      const isNonVideo = [1, 3, 4].includes(Number(item.subjectType) || 0);

      // 发现详情同样要显示续播状态：远程记录回来后刷新按钮文案
      const syncBtn = () => {
        if (mySeq === detailReqSeq && activeDetailMode === "discover" && getDiscoverKey(activeDiscoverDetail?.base) === key) {
          refreshDetailPlayBtn(key || item.title, item.title);
        }
      };
      if (!isNonVideo) {
        loadRemoteProgress().then(syncBtn).catch(() => {});
      }

      // 观看历程（仅当已登录且已在个人清单时加载） + 系列关系（公开元数据，无论走缓存还是网络分支都要加载）
      resetDetailSidePanels();
      const savedForHistory = !isNonVideo && currentUser ? findSavedMatch(item.bgmId, item.title, item.mediaType, item.tmdbId) : null;
      if (savedForHistory) {
        loadDetailHistory(savedForHistory.id);
      }
      if (item.bgmId) {
        loadSeriesRelations({ bgmId: item.bgmId, title: item.title });
      } else if (item.tmdbId) {
        loadSeriesRelations({
          tmdbId: item.tmdbId,
          tmdbType: item.tmdbType || (item.mediaType === "movie" ? "movie" : "tv"),
          title: item.title,
        });
      } else if ((item.mediaType === "short" || item.source === "vod") && item.title) {
        loadSeriesRelations({
          mediaType: "short",
          sourceId: item.sourceId || "",
          title: item.title,
        });
      }

      if (!key) {
        renderDiscoverDetail(item, null, false);
        detailBackdrop.classList.remove("hidden");
        syncBodyScrollLock();
        return;
      }
      const cacheId = item.mediaType + ":" + key;
      const cachedDetail = detailCache.get(cacheId);
      if (cachedDetail) {
        activeDiscoverDetail.detail = cachedDetail;
        renderDiscoverDetail(item, cachedDetail, false);
        detailBackdrop.classList.remove("hidden");
        syncBodyScrollLock();
        syncBtn();
        return;
      }
      renderDiscoverDetail(item, null, true);
      detailBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      syncBtn();

      try {
        const detail = await api(
          "/api/discover/detail?kind=" +
            encodeURIComponent(item.mediaType) +
            "&id=" +
            encodeURIComponent(key)
        );
        if (detail && detail.title) {
          setBoundedCache(detailCache, cacheId, detail, 80);
        }
        if (mySeq === detailReqSeq && activeDetailMode === "discover" && getDiscoverKey(activeDiscoverDetail?.base) === key) {
          activeDiscoverDetail.detail = detail;
          renderDiscoverDetail(item, detail, false);
        }
      } catch {
        if (mySeq === detailReqSeq && activeDetailMode === "discover" && getDiscoverKey(activeDiscoverDetail?.base) === key) {
          renderDiscoverDetail(item, null, false);
        }
      }
    }

    function closeDetail() {
      isEditingDetailNote = false;
      activeDetailMode = null;
      activeDetailId = null;
      activeDiscoverDetail = null;
      // 关闭详情即结束播放会话，并落盘进度
      teardownPlayer();
      hideDetailPlayer();
      detailBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    function openModal(item = null) {
      const fallbackChannel = activeChannel === "movie" || activeChannel === "tv" || activeChannel === "short" ? activeChannel : "anime";
      const defaultType = item ? getItemMediaType(item) : fallbackChannel;
      const defaultTotal = item ? item.total ?? 12 : defaultType === "movie" ? 1 : 12;
      document.getElementById("modalTitle").textContent = item ? "编辑条目" : "新增条目";
      document.getElementById("itemId").value = item ? item.id : "";
      document.getElementById("fMediaType").value = defaultType;
      document.getElementById("fBgmId").value = item && item.bgmId ? String(item.bgmId) : "";
      document.getElementById("fBgmScore").value = item && item.bgmScore ? String(item.bgmScore) : "";
      document.getElementById("fBgmRank").value = item && item.bgmRank ? String(item.bgmRank) : "";
      document.getElementById("fDoubanId").value = item && item.doubanId ? item.doubanId : "";
      document.getElementById("fDoubanScore").value = item && item.doubanScore ? String(item.doubanScore) : "";
      document.getElementById("fTmdbId").value = item && item.tmdbId ? String(item.tmdbId) : "";
      document.getElementById("fTmdbType").value = item && item.tmdbType ? item.tmdbType : "";
      document.getElementById("fTmdbScore").value = item && item.tmdbScore ? String(item.tmdbScore) : "";
      document.getElementById("fTitle").value = item ? item.title : "";
      document.getElementById("fStatus").value = item ? item.status : "想看";
      document.getElementById("fRating").value = item && item.rating !== null ? String(item.rating) : "";
      document.getElementById("fWatched").value = item ? String(item.watched ?? 0) : "0";
      document.getElementById("fTotal").value = String(defaultTotal);
      document.getElementById("fTags").value = item ? (item.tags || []).join(", ") : "";
      document.getElementById("fAirDate").value = item ? item.airDate || "" : "";
      document.getElementById("fStudio").value = item ? item.studio || "" : "";
      document.getElementById("fOrigTitle").value = item ? item.originalTitle || "" : "";
      document.getElementById("fDirectors").value = item ? item.directors || "" : "";
      document.getElementById("fActors").value = item ? item.actors || "" : "";
      document.getElementById("fCover").value = item ? item.cover || "" : "";
      document.getElementById("fSummary").value = item ? item.summary || "" : "";
      document.getElementById("fNote").value = item ? item.note || "" : "";
      bgmResultsEl.innerHTML = "";
      bgmResultsEl.classList.add("hidden");
      modalBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      document.getElementById("fTitle").focus();
    }

    function closeModal() {
      modalBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    function downloadFile(filename, content, mime) {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }

    function exportMarkdown() {
      const channels = [
        { key: "anime", label: "动漫追番" },
        { key: "movie", label: "电影清单" },
        { key: "tv", label: "电视剧清单" },
        { key: "short", label: "短剧清单" },
      ];
      const groups = ["在追", "想看", "已看完", "搁置"];
      const lines = ["# 云中TV 进度导出（" + new Date().toISOString().slice(0, 10) + "）", ""];
      for (const ch of channels) {
        const chItems = allItems.filter((x) => getItemMediaType(x) === ch.key);
        if (chItems.length === 0) continue;
        lines.push("## " + ch.label + " (" + chItems.length + ")", "");
        for (const g of groups) {
          const sub = chItems.filter((x) => x.status === g);
          if (sub.length === 0) continue;
          lines.push("### " + g + " (" + sub.length + ")");
          for (const x of sub) {
            const mark = g === "已看完" ? "x" : " ";
            const prog = x.total > 0 ? x.watched + "/" + x.total : x.watched + "/?";
            const rate = x.rating ? " ★" + x.rating : "";
            const note = x.note ? " — " + x.note : "";
            lines.push("- [" + mark + "] **" + x.title + "**（" + prog + rate + "）" + note);
          }
          lines.push("");
        }
      }
      downloadFile("云中TV进度清单.md", lines.join("\n"), "text/markdown;charset=utf-8");
      showToast("已导出 Markdown");
    }

    function csvCell(v) {
      let s = v === null || v === undefined ? "" : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }

    function exportCsv() {
      const headers = [
        "title", "originalTitle", "mediaType", "status", "watched", "total",
        "rating", "tags", "note", "airDate", "bgmId", "tmdbId", "imdbId", "cover"
      ];
      const rows = [headers.join(",")];
      for (const x of allItems) {
        rows.push([
          x.title || "",
          x.originalTitle || "",
          getItemMediaType(x),
          x.status || "想看",
          x.watched ?? 0,
          x.total ?? 0,
          x.rating ?? "",
          Array.isArray(x.tags) ? x.tags.join("|") : "",
          x.note || "",
          x.airDate || "",
          x.bgmId ?? "",
          x.tmdbId ?? "",
          x.imdbId || "",
          x.cover || "",
        ].map(csvCell).join(","));
      }
      downloadFile("anime-tracker-export.csv", "\uFEFF" + rows.join("\r\n"), "text/csv;charset=utf-8");
      showToast("已导出 CSV 表格（" + allItems.length + " 条）");
    }

    function parseCsvText(text) {
      const clean = String(text || "").replace(/^\uFEFF/, "");
      const rows = [];
      let row = [];
      let field = "";
      let inQuotes = false;
      for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        if (inQuotes) {
          if (ch === '"') {
            if (clean[i + 1] === '"') {
              field += '"';
              i++;
            } else {
              inQuotes = false;
            }
          } else {
            field += ch;
          }
        } else if (ch === '"') {
          inQuotes = true;
        } else if (ch === ",") {
          row.push(field);
          field = "";
        } else if (ch === "\r") {
          if (clean[i + 1] === "\n") i++;
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
        } else if (ch === "\n") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
        } else {
          field += ch;
        }
      }
      if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
      }
      return rows.filter((r) => r.some((c) => String(c || "").trim() !== ""));
    }

    function normalizeCsvStatus(raw) {
      const s = String(raw || "").trim().toLowerCase();
      if (!s) return "想看";
      if (s === "在追" || s === "在看" || s === "watching" || s === "in progress" || s === "in_progress" || s === "current") return "在追";
      if (s === "已看完" || s === "看过" || s === "completed" || s === "finished" || s === "watched") return "已看完";
      if (s === "搁置" || s === "暂停" || s === "on hold" || s === "on_hold" || s === "paused" || s === "dropped") return "搁置";
      if (s === "想看" || s === "planned" || s === "plan to watch" || s === "plan_to_watch" || s === "wishlist") return "想看";
      return "想看";
    }

    function normalizeCsvMediaType(raw) {
      const s = String(raw || "").trim().toLowerCase();
      if (s === "movie" || s === "电影" || s === "film") return "movie";
      if (s === "tv" || s === "series" || s === "show" || s === "剧集" || s === "电视剧") return "tv";
      if (s === "anime" || s === "动漫" || s === "动画" || s === "番剧") return "anime";
      if (s && /book|manga|comic|game|music|podcast|图书|书|漫画|游戏|音乐|播客/.test(s)) return "";
      return "anime";
    }

    function mapCsvRowsToItems(rows) {
      if (!Array.isArray(rows) || rows.length < 2) return [];
      const headers = rows[0].map((h) => String(h || "").trim().toLowerCase());
      const col = (...names) => {
        for (const n of names) {
          const idx = headers.indexOf(n.toLowerCase());
          if (idx !== -1) return idx;
        }
        return -1;
      };
      const idxTitle = col("title", "name", "标题", "名称", "片名");
      if (idxTitle === -1) throw new Error("CSV 缺少 title / 标题 列");
      const idxOrig = col("originaltitle", "original_title", "原名");
      const idxType = col("mediatype", "media_type", "type", "类型", "频道");
      const idxStatus = col("status", "state", "状态", "观看状态");
      const idxWatched = col("watched", "progress", "episodes_watched", "ep_status", "已看", "进度");
      const idxTotal = col("total", "episodes", "total_episodes", "总集数");
      const idxRating = col("rating", "score", "我的评分", "评分");
      const idxTags = col("tags", "标签");
      const idxNote = col("note", "notes", "comment", "短评", "个人评论", "备注");
      const idxDate = col("airdate", "air_date", "release_date", "日期", "上映日期");
      const idxBgmId = col("bgmid", "bgm_id", "bangumi_id");
      const idxTmdbId = col("tmdbid", "tmdb_id");
      const idxImdbId = col("imdbid", "imdb_id");
      const idxCover = col("cover", "poster", "image", "封面");

      const out = [];
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const title = String(r[idxTitle] || "").trim();
        if (!title) continue;
        const mediaType = idxType !== -1 ? normalizeCsvMediaType(r[idxType]) : "anime";
        if (!mediaType) continue;
        const rawTags = idxTags !== -1 ? String(r[idxTags] || "") : "";
        const tags = rawTags ? rawTags.split(/[|｜,，、]/).map((t) => t.trim()).filter(Boolean) : [];
        const ratingNum = idxRating !== -1 ? Number(r[idxRating]) : NaN;
        const bgmNum = idxBgmId !== -1 ? parseInt(r[idxBgmId], 10) : NaN;
        const tmdbNum = idxTmdbId !== -1 ? parseInt(r[idxTmdbId], 10) : NaN;
        out.push({
          title,
          originalTitle: idxOrig !== -1 ? String(r[idxOrig] || "").trim() : "",
          mediaType,
          status: idxStatus !== -1 ? normalizeCsvStatus(r[idxStatus]) : "想看",
          watched: idxWatched !== -1 ? (parseInt(r[idxWatched], 10) || 0) : 0,
          total: idxTotal !== -1 ? (parseInt(r[idxTotal], 10) || (mediaType === "movie" ? 1 : 0)) : (mediaType === "movie" ? 1 : 0),
          rating: Number.isFinite(ratingNum) && ratingNum > 0 ? ratingNum : null,
          tags,
          note: idxNote !== -1 ? String(r[idxNote] || "").trim() : "",
          airDate: idxDate !== -1 ? String(r[idxDate] || "").trim() : "",
          bgmId: Number.isFinite(bgmNum) && bgmNum > 0 ? bgmNum : null,
          tmdbId: Number.isFinite(tmdbNum) && tmdbNum > 0 ? tmdbNum : null,
          imdbId: idxImdbId !== -1 ? String(r[idxImdbId] || "").trim() : "",
          cover: idxCover !== -1 ? String(r[idxCover] || "").trim() : "",
        });
      }
      return out;
    }

    async function handleAuthSuccess(user) {
      currentUser = user;
      syncAuthUI();
      closeAuthModal();
      const u = new URL(window.location.href);
      if (u.searchParams.has("invite")) {
        u.searchParams.delete("invite");
        window.history.replaceState({}, "", u.pathname + (u.search || "") + (u.hash || ""));
      }
      await loadList();
      syncUrlHash();
      if (activeDetailMode === "discover" && activeDiscoverDetail?.base) {
        renderDiscoverDetail(activeDiscoverDetail.base, activeDiscoverDetail.detail, false);
      }
      // 登录态下才允许拉排行；之前游客阶段已把缓存清空，这里补一次
      if (!rankingState.loaded) {
        loadRankings(false);
      }
      if (activeChannel === "iptv") {
        loadWebIptvSources(false);
      }
    }

    document.getElementById("pwToggleBtn").addEventListener("click", () => {
      loginPassword.type = loginPassword.type === "password" ? "text" : "password";
    });
    openAuthBtn.addEventListener("click", () => openAuthModal("login"));
    document.getElementById("guestLoginBtn").addEventListener("click", () => openAuthModal("login"));
    document.getElementById("guestRegisterBtn").addEventListener("click", () => openAuthModal("register"));
    document.getElementById("tabLoginBtn").addEventListener("click", () => switchAuthTab("login"));
    document.getElementById("tabRegisterBtn").addEventListener("click", () => switchAuthTab("register"));
    document.getElementById("closeAuthX").addEventListener("click", closeAuthModal);
    authBackdrop.addEventListener("click", (e) => {
      if (e.target === authBackdrop) closeAuthModal();
    });

    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      loginError.textContent = "";
      const btn = document.getElementById("loginSubmitBtn");
      btn.disabled = true;
      btn.textContent = "登录中...";
      try {
        const data = await api("/api/login", {
          method: "POST",
          body: JSON.stringify({
            username: loginUsername.value.trim(),
            password: loginPassword.value,
          }),
        });
        loginPassword.value = "";
        await handleAuthSuccess(data.user);
        showToast("欢迎回来，" + (data.user?.username || "admin"));
      } catch (err) {
        loginError.textContent = err.message;
      } finally {
        btn.disabled = false;
        btn.textContent = "登录进入";
      }
    });

    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      regError.textContent = "";
      if (registrationMode === "closed") {
        regError.textContent = "当前已关闭新用户注册";
        return;
      }
      const uname = regUsername.value.trim();
      const pwd = regPassword.value;
      const pwd2 = regPasswordConfirm.value;
      if (pwd !== pwd2) {
        regError.textContent = "两次输入的密码不一致";
        return;
      }
      const btn = document.getElementById("regSubmitBtn");
      btn.disabled = true;
      btn.textContent = "注册中...";
      try {
        const data = await api("/api/register", {
          method: "POST",
          body: JSON.stringify({
            username: uname,
            password: pwd,
            inviteCode: regInviteCode.value.trim(),
          }),
        });
        regPassword.value = "";
        regPasswordConfirm.value = "";
        regInviteCode.value = "";
        activeSubView = "mine";
        await handleAuthSuccess(data.user);
        showToast("注册成功！欢迎加入，" + (data.user?.username || uname));
      } catch (err) {
        regError.textContent = err.message;
      } finally {
        btn.disabled = false;
        btn.textContent = "注册并进入";
      }
    });

    function parseHashRoute() {
      const raw = String(window.location.hash || "").replace(/^#/, "").trim().toLowerCase();
      if (!raw) return null;
      if (raw === "ranking") return { channel: "ranking", subView: "discover" };
      if (raw === "iptv") return { channel: "iptv", subView: "discover" };
      const [ch, sv] = raw.split("/");
      if (ch === "anime" || ch === "movie" || ch === "tv" || ch === "short") {
        const subView = sv === "mine" ? "mine" : sv === "discover" ? "discover" : null;
        return { channel: ch, subView };
      }
      return null;
    }

    function syncUrlHash() {
      const nextHash =
        activeChannel === "ranking"
          ? "#ranking"
          : activeChannel === "iptv"
            ? "#iptv"
            : "#" + activeChannel + (activeSubView === "mine" && currentUser ? "/mine" : "");
      if (window.location.hash !== nextHash) {
        try {
          window.history.replaceState(
            null,
            "",
            window.location.pathname + window.location.search + nextHash
          );
        } catch {}
      }
    }

    function switchChannel(next, skipHashSync = false) {
      if (!next || next === activeChannel) return;
      // 站内排行：游客也可进入，但只看到登录引导页（数据由服务端拦截，不会下发）
      activeChannel = next;
      activeStatus = "全部";
      activeTag = "";
      if (next === "ranking") {
        if (!skipHashSync) syncUrlHash();
        render();
        if (!rankingState.loaded && !rankingState.loading) {
          loadRankings(false);
        }
        return;
      }
      if (next === "iptv") {
        if (!skipHashSync) syncUrlHash();
        render();
        if (currentUser && !webIptvState.loaded && !webIptvState.loading) {
          loadWebIptvSources(false);
        }
        return;
      }
      activeSubView = !currentUser ? "discover" : (next === "anime" ? "mine" : "discover");
      if (!skipHashSync) syncUrlHash();
      render();
      if (activeSubView === "discover") {
        const st = discoverState[next];
        if (st.items.length === 0 && !st.loading) {
          loadDiscover(next, false, false);
        }
      }
    }

    let lastDockDragAt = 0;
    document.querySelectorAll("#channelTabs .channel-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchChannel(btn.dataset.channel));
    });
    document.querySelectorAll("#mobileDock .dock-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (Date.now() - lastDockDragAt < 250) return;
        switchChannel(btn.dataset.channel);
      });
    });

    (function initMobileDockSwipe() {
      const dock = document.getElementById("mobileDock");
      const thumb = document.getElementById("mobileDockThumb");
      if (!dock || !thumb) return;
      let drag = null;

      function resolveBtnIndex(clientX, btns) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < btns.length; i++) {
          const r = btns[i].getBoundingClientRect();
          const cx = r.left + r.width / 2;
          const d = Math.abs(clientX - cx);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        return bestIdx;
      }

      dock.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        const btns = Array.from(dock.querySelectorAll(".dock-btn"));
        if (btns.length === 0) return;
        const activeIdx = Math.max(0, btns.findIndex((b) => b.classList.contains("active")));
        drag = {
          pointerId: e.pointerId,
          startX: e.clientX,
          moved: false,
          captured: false,
          targetIdx: activeIdx,
          rect: dock.getBoundingClientRect(),
          btns,
        };
      });

      dock.addEventListener("pointermove", (e) => {
        if (!drag || e.pointerId !== drag.pointerId) return;
        if (!drag.moved) {
          if (Math.abs(e.clientX - drag.startX) < 6) return;
          drag.moved = true;
          dock.classList.add("dragging");
          try {
            dock.setPointerCapture(e.pointerId);
            drag.captured = true;
          } catch {}
        }
        const btns = drag.btns;
        const btnW = btns[0].offsetWidth;
        const minX = btns[0].offsetLeft;
        const maxX = btns[btns.length - 1].offsetLeft;
        const rawX = e.clientX - drag.rect.left - btnW / 2;
        const x = Math.max(minX, Math.min(maxX, rawX));
        thumb.style.width = btnW + "px";
        thumb.style.transform = "translateX(" + x.toFixed(1) + "px) scale(1.03)";

        const nextIdx = resolveBtnIndex(e.clientX, btns);
        if (nextIdx !== drag.targetIdx) {
          drag.targetIdx = nextIdx;
          if (navigator.vibrate) {
            try { navigator.vibrate(8); } catch {}
          }
        }
        for (let i = 0; i < btns.length; i++) {
          btns[i].classList.toggle("drag-target", i === drag.targetIdx);
        }
      });

      function finishDrag(e) {
        if (!drag || e.pointerId !== drag.pointerId) return;
        const cur = drag;
        drag = null;
        if (cur.captured) {
          try { dock.releasePointerCapture(e.pointerId); } catch {}
        }
        dock.classList.remove("dragging");
        cur.btns.forEach((b) => b.classList.remove("drag-target"));
        if (!cur.moved) return;
        lastDockDragAt = Date.now();
        const targetBtn = cur.btns[cur.targetIdx];
        if (targetBtn && targetBtn.dataset.channel && targetBtn.dataset.channel !== activeChannel) {
          switchChannel(targetBtn.dataset.channel);
        } else {
          syncMobileDockThumb();
        }
      }

      dock.addEventListener("pointerup", finishDrag);
      dock.addEventListener("pointercancel", finishDrag);
      window.addEventListener("resize", debounce(() => syncMobileDockThumb(), 100));
    })();
    document.querySelectorAll("#channelTabs .channel-tab").forEach((btn) => {
      btn.addEventListener("mouseenter", () => {
        const ch = btn.dataset.channel;
        if (!ch || ch === activeChannel) return;
        if (ch === "ranking") {
          if (currentUser && !rankingState.loaded && !rankingState.loading) {
            loadRankings(false, true);
          }
          return;
        }
        if (CHANNEL_CATS[ch]) {
          const st = discoverState[ch];
          const col = activeDiscoverCol[ch];
          const cached = discoverCache.get(col);
          if ((!cached || Date.now() - cached.fetchedAt >= 300000) && st && st.items.length === 0 && !st.loading) {
            loadDiscover(ch, false, false, true);
          }
        }
      });
    });

    document.querySelectorAll("#rankStatusTabs .filter-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextMode = btn.dataset.rankMode;
        if (!nextMode || nextMode === activeRankMode) return;
        activeRankMode = nextMode;
        renderSummary();
        renderRankingPanel();
      });
    });
    document.querySelectorAll("#rankTypeTabs .filter-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextType = btn.dataset.rankType;
        if (!nextType || nextType === activeRankType) return;
        activeRankType = nextType;
        renderSummary();
        renderRankingPanel();
      });
    });
    if (rankingFilterInput) {
      rankingFilterInput.addEventListener("input", debounce(() => {
        renderSummary();
        renderRankingPanel();
      }, 120));
    }
    rankingRefreshBtn.addEventListener("click", () => loadRankings(true));

    document.querySelectorAll("#subViewTabs .subview-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.subview;
        if (!next || next === activeSubView) return;
        // 个人片单：游客可切换，但只渲染登录引导卡（数据由服务端拦截）
        activeSubView = next;
        activeStatus = "全部";
        activeTag = "";
        syncUrlHash();
        render();
        if (next === "discover" && CHANNEL_CATS[activeChannel]) {
          const st = discoverState[activeChannel];
          if (st.items.length === 0 && !st.loading) {
            loadDiscover(activeChannel, false, false);
          }
        }
      });
    });

    discoverFilterInput.addEventListener("input", debounce(renderDiscoverPanel, 120));
    hideSavedBtn.addEventListener("click", () => {
      hideSavedInDiscover = !hideSavedInDiscover;
      renderDiscoverPanel();
    });

    document.getElementById("discoverRefreshBtn").addEventListener("click", () => {
      if (CHANNEL_CATS[activeChannel]) {
        loadDiscover(activeChannel, false, true);
      }
    });
    discoverMoreBtn.addEventListener("click", () => {
      if (CHANNEL_CATS[activeChannel]) {
        loadDiscover(activeChannel, true, false);
      }
    });

    randomPickBtn.addEventListener("click", () => {
      const filtered = getFilteredItems();
      const wantPool = filtered.filter((x) => x.status === "想看");
      const pool = wantPool.length > 0 ? wantPool : filtered;
      if (pool.length === 0) {
        showToast("当前列表为空，换个筛选条件试试");
        return;
      }
      const picked = pool[Math.floor(Math.random() * pool.length)];
      openDetail(picked.id);
      showToast("今天就看：《" + picked.title + "》！");
    });

    document.getElementById("bgmSearchBtn").addEventListener("click", async () => {
      const q = document.getElementById("fTitle").value.trim();
      if (!q) {
        showToast("请先输入名称关键词");
        return;
      }
      const btn = document.getElementById("bgmSearchBtn");
      const srcSel = document.getElementById("metaSearchSource");
      const srcMode = srcSel ? srcSel.value : "auto";
      btn.disabled = true;
      btn.textContent = "搜索中...";
      try {
        const mt = document.getElementById("fMediaType").value || "anime";
        const data = await api(
          "/api/bgm/search?q=" +
            encodeURIComponent(q) +
            "&mediaType=" +
            encodeURIComponent(mt) +
            "&source=" +
            encodeURIComponent(srcMode)
        );
        const results = data.results || [];
        bgmResultsEl.innerHTML = "";
        if (results.length === 0) {
          showToast("未找到匹配的元数据条目");
          bgmResultsEl.classList.add("hidden");
          return;
        }
        for (const r of results) {
          const isTmdb = r.source === "tmdb";
          const isVod = r.source === "vod";
          const row = document.createElement("button");
          row.type = "button";
          row.className = "bgm-item";
          const thumbSrc = toDisplayCover(r.cover);
          if (thumbSrc) {
            const img = document.createElement("img");
            img.className = "bgm-item-img";
            img.src = thumbSrc;
            img.alt = r.title;
            img.referrerPolicy = "no-referrer";
            row.appendChild(img);
          }
          const info = document.createElement("div");
          info.className = "bgm-item-info";
          const t = document.createElement("div");
          t.className = "bgm-item-title";
          const srcTag = document.createElement("span");
          srcTag.className = "meta-src-tag " + (isTmdb ? "tmdb" : isVod ? "vod" : "bgm");
          srcTag.textContent = isTmdb ? "TMDB" : isVod ? "短剧" : "BGM";
          t.append(srcTag, document.createTextNode(r.title));
          const s = document.createElement("div");
          s.className = "bgm-item-sub";
          const rScore = isTmdb ? r.tmdbScore ?? r.score : r.bgmScore;
          const tagHint = Array.isArray(r.tags) && r.tags.length ? r.tags.slice(0, 2).join("/") : "";
          s.textContent =
            [r.airDate, r.studio || tagHint, r.eps ? r.eps + "集" : "", rScore ? "★" + rScore : ""]
              .filter(Boolean)
              .join(" · ") || r.originalTitle;
          info.append(t, s);
          row.appendChild(info);
          row.addEventListener("click", async () => {
            const isCreate = !document.getElementById("itemId").value.trim();
            if (isCreate && r.title) document.getElementById("fTitle").value = r.title;
            if (isCreate && r.eps > 0) document.getElementById("fTotal").value = String(r.eps);
            const rTags = (r.metaTags && r.metaTags.length ? r.metaTags : r.tags) || [];
            if (isCreate && !document.getElementById("fTags").value.trim() && rTags.length) {
              document.getElementById("fTags").value = rTags.slice(0, 4).join(", ");
            }
            if (isTmdb) {
              document.getElementById("fBgmId").value = "";
              document.getElementById("fBgmScore").value = "";
              document.getElementById("fBgmRank").value = "";
              document.getElementById("fTmdbId").value = r.tmdbId ? String(r.tmdbId) : "";
              document.getElementById("fTmdbType").value = r.tmdbType || "";
              document.getElementById("fTmdbScore").value = rScore ? String(rScore) : "";
            } else {
              document.getElementById("fTmdbId").value = "";
              document.getElementById("fTmdbType").value = "";
              document.getElementById("fTmdbScore").value = "";
              document.getElementById("fBgmId").value = r.bgmId ? String(r.bgmId) : "";
              document.getElementById("fBgmScore").value = r.bgmScore ? String(r.bgmScore) : "";
              document.getElementById("fBgmRank").value = r.bgmRank ? String(r.bgmRank) : "";
            }
            document.getElementById("fOrigTitle").value = r.originalTitle || "";
            document.getElementById("fAirDate").value = r.airDate || "";
            document.getElementById("fStudio").value = r.studio || "";
            document.getElementById("fDirectors").value = r.directors || "";
            document.getElementById("fActors").value = r.actors || "";
            document.getElementById("fCover").value = r.cover || "";
            document.getElementById("fSummary").value = r.summary || "";
            bgmResultsEl.classList.add("hidden");
            showToast("已填充《" + r.title + "》资料");

            if (isTmdb && r.tmdbId) {
              try {
                const detail = await api(
                  "/api/discover/detail?kind=" +
                    encodeURIComponent(mt) +
                    "&id=" +
                    encodeURIComponent("tmdb:" + (r.tmdbType || "tv") + ":" + r.tmdbId)
                );
                if (
                  detail &&
                  !modalBackdrop.classList.contains("hidden") &&
                  document.getElementById("fTmdbId").value === String(r.tmdbId)
                ) {
                  if (isCreate && detail.episodesCount > 0) {
                    document.getElementById("fTotal").value = String(detail.episodesCount);
                  }
                  if (detail.studio) document.getElementById("fStudio").value = detail.studio;
                  if (detail.directors) document.getElementById("fDirectors").value = detail.directors;
                  if (detail.actors) document.getElementById("fActors").value = detail.actors;
                  if (detail.summary) document.getElementById("fSummary").value = detail.summary;
                  if (detail.score) document.getElementById("fTmdbScore").value = String(detail.score);
                }
              } catch {
              }
            }
          });
          bgmResultsEl.appendChild(row);
        }
        bgmResultsEl.classList.remove("hidden");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "搜索填充";
      }
    });

    animeForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById("saveModalBtn");
      if (saveBtn.disabled) return;
      saveBtn.disabled = true;
      saveBtn.textContent = "保存中...";

      const id = document.getElementById("itemId").value.trim();
      const ratingRaw = document.getElementById("fRating").value.trim();
      const bgmIdRaw = document.getElementById("fBgmId").value.trim();
      const bgmScoreRaw = document.getElementById("fBgmScore").value.trim();
      const bgmRankRaw = document.getElementById("fBgmRank").value.trim();
      const doubanScoreRaw = document.getElementById("fDoubanScore").value.trim();
      const tmdbIdRaw = document.getElementById("fTmdbId").value.trim();
      const tmdbScoreRaw = document.getElementById("fTmdbScore").value.trim();
      const payload = {
        mediaType: document.getElementById("fMediaType").value,
        title: document.getElementById("fTitle").value.trim(),
        status: document.getElementById("fStatus").value,
        rating: ratingRaw === "" ? null : Number(ratingRaw),
        watched: Number(document.getElementById("fWatched").value || 0),
        total: Number(document.getElementById("fTotal").value || 0),
        tags: document.getElementById("fTags").value,
        airDate: document.getElementById("fAirDate").value.trim(),
        studio: document.getElementById("fStudio").value.trim(),
        originalTitle: document.getElementById("fOrigTitle").value.trim(),
        directors: document.getElementById("fDirectors").value.trim(),
        actors: document.getElementById("fActors").value.trim(),
        cover: document.getElementById("fCover").value.trim(),
        summary: document.getElementById("fSummary").value.trim(),
        note: document.getElementById("fNote").value.trim(),
        bgmId: bgmIdRaw ? Number(bgmIdRaw) : null,
        bgmScore: bgmScoreRaw ? Number(bgmScoreRaw) : null,
        bgmRank: bgmRankRaw ? Number(bgmRankRaw) : null,
        doubanId: document.getElementById("fDoubanId").value.trim(),
        doubanScore: doubanScoreRaw ? Number(doubanScoreRaw) : null,
        tmdbId: tmdbIdRaw ? Number(tmdbIdRaw) : null,
        tmdbType: document.getElementById("fTmdbType").value.trim(),
        tmdbScore: tmdbScoreRaw ? Number(tmdbScoreRaw) : null,
      };
      try {
        if (id) {
          await patchItem(id, payload);
          showToast("已保存修改");
        } else {
          const data = await api("/api/anime", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          allItems.unshift(data.item);
          activeChannel = getItemMediaType(data.item);
          activeSubView = "mine";
          markRankingsDirty();
          render();
          showToast("已新增《" + data.item.title + "》");
        }
        closeModal();
      } catch (err) {
        showToast(err.message);
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = "保存";
      }
    });

    // Inline note editing inside detail modal
    document.getElementById("detailNoteEditBtn").addEventListener("click", () => {
      const item = allItems.find((x) => x.id === activeDetailId);
      if (item) setDetailNoteEditMode(true, item);
    });
    document.getElementById("detailNote").addEventListener("click", () => {
      if (activeDetailMode !== "saved") return;
      const item = allItems.find((x) => x.id === activeDetailId);
      if (item) setDetailNoteEditMode(true, item);
    });
    document.getElementById("detailNoteCancelBtn").addEventListener("click", () => {
      setDetailNoteEditMode(false);
    });
    async function saveDetailInlineNote() {
      if (!activeDetailId) return;
      const saveBtn = document.getElementById("detailNoteSaveBtn");
      if (saveBtn.disabled) return;
      saveBtn.disabled = true;
      saveBtn.textContent = "保存中...";
      try {
        const nextNote = document.getElementById("detailNoteInput").value.trim();
        await patchItem(activeDetailId, { note: nextNote });
        setDetailNoteEditMode(false);
        showToast("短评已保存");
      } catch (err) {
        showToast(err.message);
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = "保存短评";
      }
    }
    document.getElementById("detailNoteSaveBtn").addEventListener("click", saveDetailInlineNote);
    document.getElementById("detailNoteInput").addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        saveDetailInlineNote();
      } else if (e.key === "Escape") {
        e.stopPropagation();
        setDetailNoteEditMode(false);
      }
    });

    document.getElementById("detailCloseTop").addEventListener("click", closeDetail);
    document.getElementById("detailCloseBtn").addEventListener("click", closeDetail);
    const detailCopyTitleBtn = document.getElementById("detailCopyTitleBtn");
    if (detailCopyTitleBtn) {
      detailCopyTitleBtn.addEventListener("click", () => {
        const title = (document.getElementById("detailTitle")?.textContent || "").trim();
        if (title) copyText(title, "已复制片名：" + title);
      });
    }
    document.getElementById("detailPushTvBtn")?.addEventListener("click", async () => {
      if (!currentUser) {
        openAuthModal("login");
        return;
      }
      const meta = currentDetailPlayMeta();
      if (!meta) return;
      const savedItem = activeDetailMode === "saved" ? allItems.find((x) => x.id === activeDetailId) : null;
      const base = activeDetailMode !== "saved" ? activeDiscoverDetail?.base : null;
      try {
        await api("/api/tv/push", {
          method: "POST",
          body: JSON.stringify({
            type: "media",
            title: meta.title,
            mediaType: meta.mediaType || "anime",
            sourceId: savedItem?.sourceId || base?.sourceId || "",
            bgmId: savedItem?.bgmId || base?.bgmId || 0,
            tmdbId: savedItem?.tmdbId || base?.tmdbId || 0,
            tmdbType: savedItem?.tmdbType || base?.tmdbType || "",
            cover: savedItem?.cover || base?.cover || "",
          }),
        });
        showToast("已推送到电视：「" + meta.title + "」");
      } catch (err) {
        showToast(err.message || "推送失败");
      }
    });

    // ---- 播放器交互（详情内嵌） ----
    function currentDetailPlayMeta() {
      if (activeDetailMode === "saved") {
        const item = allItems.find((x) => x.id === activeDetailId);
        if (!item) return null;
        return {
          title: item.title,
          key: item.id,
          mediaType: getItemMediaType(item),
          cover: item.cover || "",
          bgmId: item.bgmId || null,
          tmdbId: item.tmdbId || null,
          tmdbType: item.tmdbType || "",
          sourceId: item.sourceId || "",
          total: Number(item.total) || 0,
          originalTitle: item.originalTitle || "",
        };
      }
      const base = activeDiscoverDetail?.base;
      if (!base) return null;
      return {
        title: base.title,
        key: getDiscoverKey(base) || base.title,
        mediaType: base.mediaType || "anime",
        cover: base.cover || "",
        bgmId: base.bgmId || null,
        tmdbId: base.tmdbId || null,
        tmdbType: base.tmdbType || "",
        sourceId: base.sourceId || "",
        total: Number(base.eps || base.total) || 0,
        originalTitle: base.originalTitle || "",
      };
    }

    document.getElementById("detailPlayNowBtn").addEventListener("click", () => {
      const meta = currentDetailPlayMeta();
      if (!meta) return;
      startPlayByTitle(meta.title, meta);
    });

    // 续播条：继续 / 从头
    document.getElementById("dplayerResumeBtn").addEventListener("click", () => {
      const bar = document.getElementById("dplayerResume");
      const idx = Number(bar.dataset.resumeIndex) || 0;
      const pos = Number(bar.dataset.resumePosition) || 0;
      bar.classList.add("hidden");
      pickEpisode(idx, { startAt: pos });
    });
    document.getElementById("dplayerRestartBtn").addEventListener("click", () => {
      const bar = document.getElementById("dplayerResume");
      const idx = Number(bar.dataset.resumeIndex) || 0;
      bar.classList.add("hidden");
      pickEpisode(idx, { startAt: 0 });
    });

    // 全屏
    document.getElementById("dplayerFsBtn").addEventListener("click", () => {
      const stage = document.getElementById("dplayerStage");
      const video = document.getElementById("dplayerVideo");
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      } else if (stage.requestFullscreen) {
        stage.requestFullscreen().catch(() => {
          if (typeof video?.webkitEnterFullscreen === "function") {
            try { video.webkitEnterFullscreen(); } catch {}
          }
        });
      } else if (typeof video?.webkitEnterFullscreen === "function") {
        try { video.webkitEnterFullscreen(); } catch {}
      }
    });

    // 播放器工具栏：上一集 / 下一集 / 倍速 / 画中画 / 刷新源 / 倒序
    document.getElementById("dplayerPrevBtn")?.addEventListener("click", () => {
      if (playSession && playSession.epIndex > 0) pickEpisode(playSession.epIndex - 1);
    });
    document.getElementById("dplayerNextBtn")?.addEventListener("click", () => {
      playNextEpisode();
    });
    document.getElementById("dplayerBack10Btn")?.addEventListener("click", () => {
      if (typeof window.__dplayerSeekByDelta === "function") window.__dplayerSeekByDelta(-10);
    });
    document.getElementById("dplayerFwd10Btn")?.addEventListener("click", () => {
      if (typeof window.__dplayerSeekByDelta === "function") window.__dplayerSeekByDelta(10);
    });
    document.getElementById("dplayerKeywordBtn")?.addEventListener("click", () => {
      const form = document.getElementById("dplayerCustomKwForm");
      if (!form) return;
      if (form.classList.contains("hidden")) openCustomKeywordBar();
      else form.classList.add("hidden");
    });
    document.getElementById("dplayerCustomKwCancel")?.addEventListener("click", () => {
      document.getElementById("dplayerCustomKwForm")?.classList.add("hidden");
    });
    document.getElementById("dplayerCustomKwForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("dplayerCustomKwInput");
      const customKw = String(input?.value || "").trim();
      if (!customKw) return;
      const meta = playSession || lastPlayLaunchMeta || currentDetailPlayMeta();
      if (!meta) return;
      startPlayByTitle(meta.title || customKw, {
        key: meta.key,
        mediaType: meta.mediaType,
        cover: meta.cover || "",
        bgmId: meta.bgmId || null,
        tmdbId: meta.tmdbId || null,
        tmdbType: meta.tmdbType || "",
        sourceId: meta.sourceId || "",
        total: Number(meta.total) || 0,
        originalTitle: meta.originalTitle || "",
        customKeyword: customKw,
        forceRefresh: true,
      });
    });
    document.getElementById("openPairPageBtn")?.addEventListener("click", () => {
      window.location.href = "/pair";
    });
    document.getElementById("dplayerSpeedGroup")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".dplayer-speed-btn[data-rate]");
      if (btn) applyPlayRate(Number(btn.dataset.rate));
    });
    document.getElementById("dplayerPipBtn")?.addEventListener("click", () => {
      const video = document.getElementById("dplayerVideo");
      if (!video) return;
      if (document.pictureInPictureElement) {
        document.exitPictureInPicture?.().catch(() => {});
      } else if (typeof video.requestPictureInPicture === "function") {
        video.requestPictureInPicture().catch(() => {});
      } else if (typeof video.webkitSetPresentationMode === "function") {
        try {
          const nextMode = video.webkitPresentationMode === "picture-in-picture" ? "inline" : "picture-in-picture";
          video.webkitSetPresentationMode(nextMode);
        } catch {}
      }
    });
    document.getElementById("dplayerRefreshSrcBtn")?.addEventListener("click", () => {
      const meta = playSession || lastPlayLaunchMeta;
      if (!meta) return;
      startPlayByTitle(meta.title, {
        key: meta.key,
        mediaType: meta.mediaType,
        cover: meta.cover || "",
        bgmId: meta.bgmId || null,
        tmdbId: meta.tmdbId || null,
        tmdbType: meta.tmdbType || "",
        sourceId: meta.sourceId || "",
        total: Number(meta.total) || 0,
        originalTitle: meta.originalTitle || "",
        customKeyword: meta.customKeyword || "",
        forceRefresh: true,
      });
    });
    document.getElementById("dplayerReverseBtn")?.addEventListener("click", () => {
      if (!playSession) return;
      epListReversed = !epListReversed;
      renderEpisodeGrid();
    });
    document.getElementById("dplayerSourcesToggleBtn")?.addEventListener("click", () => {
      if (!playSession) return;
      sourcesExpanded = !sourcesExpanded;
      renderSourceTabs();
    });
    document.getElementById("dplayerAdFilterBtn")?.addEventListener("click", () => {
      adFilterEnabled = !adFilterEnabled;
      localStorage.setItem(AD_FILTER_KEY, adFilterEnabled ? "1" : "0");
      syncEnhancedPlayerButtons();
      showStageToast(adFilterEnabled ? "已开启 M3U8 智能去广告（下集/切源生效）" : "已关闭 M3U8 去广告");
    });
    document.getElementById("dplayerDanmakuBtn")?.addEventListener("click", () => {
      danmakuEnabled = !danmakuEnabled;
      localStorage.setItem(DANMAKU_KEY, danmakuEnabled ? "1" : "0");
      syncEnhancedPlayerButtons();
      if (danmakuEnabled) {
        loadDanmakuForSession();
        showStageToast("弹幕已开启");
      } else {
        clearDanmakuLayer();
        showStageToast("弹幕已关闭");
      }
    });
    syncEnhancedPlayerButtons();
    document.getElementById("dplayerIntroSkipBtn")?.addEventListener("click", () => {
      const btn = document.getElementById("dplayerIntroSkipBtn");
      const video = document.getElementById("dplayerVideo");
      if (!btn || !video || !playSession) return;
      const segType = btn.dataset.segType || "";
      const endVal = btn.dataset.segEnd ? Number(btn.dataset.segEnd) : NaN;
      if (Number.isFinite(endVal) && endVal > 0) {
        try {
          video.currentTime = endVal;
          pushDiagLog(vodDiagState, "手动跳过" + segType + " → " + Math.round(endVal) + "s");
          showStageToast("已跳过" + (segType === "recap" ? "前情提要" : segType === "credits" ? "片尾" : "片头"), 1800);
        } catch {}
      } else if (segType === "credits" && playSession.epIndex + 1 < playSession.eps.length) {
        playNextEpisode();
      }
      btn.classList.add("hidden");
    });
    document.getElementById("dplayerDiagBtn")?.addEventListener("click", () => {
      vodDiagState.open = !vodDiagState.open;
      if (vodDiagState.open) {
        updateVodDiagPanel();
        if (!vodDiagState.timer) vodDiagState.timer = setInterval(updateVodDiagPanel, 1000);
      } else {
        document.getElementById("dplayerDiagPanel")?.classList.add("hidden");
        if (vodDiagState.timer) { clearInterval(vodDiagState.timer); vodDiagState.timer = null; }
      }
    });
    document.getElementById("dplayerSkipBtn")?.addEventListener("click", () => {
      const panel = document.getElementById("dplayerSkipPanel");
      if (!panel) return;
      const willOpen = panel.classList.contains("hidden");
      if (willOpen) syncSkipUI();
      panel.classList.toggle("hidden", !willOpen);
    });
    document.getElementById("dplayerSkipPanel")?.addEventListener("click", (e) => {
      const scopeBtn = e.target.closest(".dplayer-skip-scope-btn[data-scope]");
      if (scopeBtn) {
        skipEditScope = scopeBtn.dataset.scope === "global" ? "global" : "show";
        syncSkipUI();
        return;
      }
      const presetBtn = e.target.closest(".dplayer-skip-preset[data-target][data-sec]");
      if (presetBtn) {
        const sec = sanitizeSkipSec(presetBtn.dataset.sec, 90);
        const showKey = playSession ? playSession.key : "";
        const scope = showKey ? skipEditScope : "global";
        if (presetBtn.dataset.target === "intro") {
          saveSkipConfig(scope, showKey, { autoSkipIntro: true, introSec: sec });
          showStageToast("已设为跳过片头 " + sec + " 秒");
        } else {
          saveSkipConfig(scope, showKey, { autoSkipOutro: true, outroSec: sec });
          showStageToast("已设为跳过片尾 " + sec + " 秒");
        }
      }
    });
    document.getElementById("dplayerSkipIntroEnable")?.addEventListener("change", (e) => {
      const showKey = playSession ? playSession.key : "";
      const sec = document.getElementById("dplayerSkipIntroSec")?.value;
      saveSkipConfig(showKey ? skipEditScope : "global", showKey, {
        autoSkipIntro: Boolean(e.target.checked),
        introSec: sanitizeSkipSec(sec, 90),
      });
    });
    document.getElementById("dplayerSkipIntroSec")?.addEventListener("change", (e) => {
      const showKey = playSession ? playSession.key : "";
      saveSkipConfig(showKey ? skipEditScope : "global", showKey, {
        introSec: sanitizeSkipSec(e.target.value, 90),
      });
    });
    document.getElementById("dplayerSkipOutroEnable")?.addEventListener("change", (e) => {
      const showKey = playSession ? playSession.key : "";
      const sec = document.getElementById("dplayerSkipOutroSec")?.value;
      saveSkipConfig(showKey ? skipEditScope : "global", showKey, {
        autoSkipOutro: Boolean(e.target.checked),
        outroSec: sanitizeSkipSec(sec, 90),
      });
    });
    document.getElementById("dplayerSkipOutroSec")?.addEventListener("change", (e) => {
      const showKey = playSession ? playSession.key : "";
      saveSkipConfig(showKey ? skipEditScope : "global", showKey, {
        outroSec: sanitizeSkipSec(e.target.value, 90),
      });
    });
    document.getElementById("dplayerSkipIntroHereBtn")?.addEventListener("click", () => {
      const video = document.getElementById("dplayerVideo");
      const sec = sanitizeSkipSec(Math.floor(video?.currentTime || 0), 0);
      if (sec <= 0) {
        showStageToast("请先播放到片头结束位置再设置");
        return;
      }
      const showKey = playSession ? playSession.key : "";
      saveSkipConfig(showKey ? skipEditScope : "global", showKey, {
        autoSkipIntro: true,
        introSec: sec,
      });
      showStageToast("已设为当前时间跳过片头 (" + formatDuration(sec) + ")");
    });
    document.getElementById("dplayerSkipOutroHereBtn")?.addEventListener("click", () => {
      const video = document.getElementById("dplayerVideo");
      if (!video || !Number.isFinite(video.duration) || video.duration <= 0) {
        showStageToast("视频尚未加载完毕");
        return;
      }
      const rem = sanitizeSkipSec(Math.floor(video.duration - (video.currentTime || 0)), 0);
      if (rem <= 0) {
        showStageToast("当前已接近末尾");
        return;
      }
      const showKey = playSession ? playSession.key : "";
      saveSkipConfig(showKey ? skipEditScope : "global", showKey, {
        autoSkipOutro: true,
        outroSec: rem,
      });
      showStageToast("已设为剩余 " + formatDuration(rem) + " 跳过片尾");
    });
    document.getElementById("dplayerSkipResetBtn")?.addEventListener("click", () => {
      if (playSession?.key) {
        clearShowSkipConfig(playSession.key);
        showStageToast("已恢复使用全局跳过设置");
      }
    });

    detailBackdrop.addEventListener("click", (e) => {
      if (e.target === detailBackdrop) closeDetail();
    });
    document.getElementById("detailRewatchBtn").addEventListener("click", () => {
      if (activeDetailId) startRewatch(activeDetailId);
    });
    document.getElementById("detailMemoryBtn").addEventListener("click", () => {
      if (activeDetailId) addMemory(activeDetailId);
    });
    document.getElementById("closeAnnualReviewX").addEventListener("click", closeAnnualReview);
    document.getElementById("annualReviewBackdrop").addEventListener("click", (e) => {
      if (e.target === document.getElementById("annualReviewBackdrop")) closeAnnualReview();
    });
    document.getElementById("detailEditBtn").addEventListener("click", () => {
      const item = allItems.find((x) => x.id === activeDetailId);
      if (!item) return;
      closeDetail();
      openModal(item);
    });
    document.getElementById("detailEnrichBtn").addEventListener("click", async () => {
      if (!activeDetailId) return;
      const btn = document.getElementById("detailEnrichBtn");
      btn.disabled = true;
      try {
        await enrichOne(activeDetailId, true);
        showToast("已刷新简介与封面");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    async function handleDetailCollect(status) {
      if (!activeDiscoverDetail?.base) return;
      if (!currentUser) {
        showToast("请先登录或注册后再收藏到个人清单");
        openAuthModal("login");
        return;
      }
      const b1 = document.getElementById("detailCollectWantBtn");
      const b2 = document.getElementById("detailCollectWatchBtn");
      b1.disabled = true;
      b2.disabled = true;
      try {
        const saved = await quickCollectDiscoverItem(
          activeDiscoverDetail.base,
          status,
          activeDiscoverDetail.detail
        );
        renderDiscoverDetail(activeDiscoverDetail.base, activeDiscoverDetail.detail, false);
        if (saved) renderDiscoverPanel();
      } catch (err) {
        showToast(err.message);
      } finally {
        b1.disabled = false;
        b2.disabled = false;
      }
    }

    document.getElementById("detailCollectWantBtn").addEventListener("click", () => handleDetailCollect("想看"));
    document.getElementById("detailCollectWatchBtn").addEventListener("click", () => handleDetailCollect("在追"));
    document.getElementById("detailGoSavedBtn").addEventListener("click", () => {
      if (!activeDiscoverDetail?.base) return;
      const { bgmId, tmdbId, title, mediaType } = activeDiscoverDetail.base;
      const saved = findSavedMatch(bgmId, title, mediaType, tmdbId);
      if (!saved) return;
      activeChannel = getItemMediaType(saved);
      activeSubView = "mine";
      render();
      openDetail(saved.id);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (webhookBackdrop && !webhookBackdrop.classList.contains("hidden")) {
          closeWebhookModal();
          return;
        }
        if (calendarBackdrop && !calendarBackdrop.classList.contains("hidden")) {
          closeCalendarModal();
          return;
        }
        if (bgmSyncBackdrop && !bgmSyncBackdrop.classList.contains("hidden")) {
          closeBgmSyncModal();
          return;
        }
        if (annualReviewBackdrop && !annualReviewBackdrop.classList.contains("hidden")) {
          closeAnnualReview();
          return;
        }
        if (!changePwBackdrop.classList.contains("hidden")) {
          closeChangePwModal();
          return;
        }
        const bnsBd = document.getElementById("bnsBackdrop");
        if (bnsBd && !bnsBd.classList.contains("hidden")) {
          closeBnsModal();
          return;
        }
        if (!adminBackdrop.classList.contains("hidden")) {
          closeAdminModal();
          return;
        }
        if (!authBackdrop.classList.contains("hidden")) {
          closeAuthModal();
          return;
        }
        if (!modalBackdrop.classList.contains("hidden")) {
          closeModal();
          return;
        }
        if (!detailBackdrop.classList.contains("hidden")) {
          if (isEditingDetailNote) setDetailNoteEditMode(false);
          else closeDetail();
          return;
        }
      }
      const playerOpen = playSession && !document.getElementById("detailPlayer")?.classList.contains("hidden");
      if (playerOpen && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = e.target?.tagName;
        const inControl = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON" || e.target?.isContentEditable;
        if (!inControl) {
          const video = document.getElementById("dplayerVideo");
          const keyLow = String(e.key || "").toLowerCase();
          if (e.code === "Space" || e.key === " " || keyLow === "k") {
            e.preventDefault();
            if (video) {
              if (video.paused) {
                video.play().catch(() => {});
                showStageToast("播放", 900);
              } else {
                video.pause();
                showStageToast("暂停", 900);
              }
            }
            return;
          }
          if (e.key === "ArrowLeft" || e.key === "ArrowRight" || keyLow === "j" || keyLow === "l") {
            e.preventDefault();
            const delta = (e.key === "ArrowLeft" || keyLow === "j") ? -10 : 10;
            if (typeof window.__dplayerSeekByDelta === "function") {
              window.__dplayerSeekByDelta(delta);
            } else if (video && Number.isFinite(video.currentTime)) {
              const nextTime = Math.max(0, video.currentTime + delta);
              video.currentTime = Number.isFinite(video.duration) ? Math.min(video.duration, nextTime) : nextTime;
              showStageToast(delta < 0 ? "快退 10 秒" : "快进 10 秒", 1000);
            }
            return;
          }
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            if (video) {
              const step = e.key === "ArrowUp" ? 0.1 : -0.1;
              const baseVol = video.muted ? 0 : video.volume;
              const nextVol = Math.min(1, Math.max(0, Math.round((baseVol + step) * 10) / 10));
              video.volume = nextVol;
              video.muted = nextVol === 0;
              showStageToast("音量 " + Math.round(nextVol * 100) + "%", 1100);
            }
            return;
          }
          if (keyLow === "m") {
            e.preventDefault();
            if (video) {
              video.muted = !video.muted;
              showStageToast(video.muted ? "已静音" : "已取消静音 (" + Math.round((video.volume || 1) * 100) + "%)", 1200);
            }
            return;
          }
          if (keyLow === "p") {
            const pipBtn = document.getElementById("dplayerPipBtn");
            if (pipBtn && !pipBtn.classList.contains("hidden")) {
              e.preventDefault();
              pipBtn.click();
            }
            return;
          }
          if (keyLow === "f") {
            e.preventDefault();
            document.getElementById("dplayerFsBtn")?.click();
            return;
          }
          if (keyLow === "n") {
            e.preventDefault();
            playNextEpisode();
            return;
          }
        }
      }
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = document.activeElement?.tagName;
        const inField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
        const modalOpen =
          !modalBackdrop.classList.contains("hidden") ||
          !detailBackdrop.classList.contains("hidden") ||
          !authBackdrop.classList.contains("hidden") ||
          !adminBackdrop.classList.contains("hidden") ||
          !changePwBackdrop.classList.contains("hidden") ||
          (annualReviewBackdrop && !annualReviewBackdrop.classList.contains("hidden")) ||
          (bgmSyncBackdrop && !bgmSyncBackdrop.classList.contains("hidden")) ||
          (calendarBackdrop && !calendarBackdrop.classList.contains("hidden")) ||
          (webhookBackdrop && !webhookBackdrop.classList.contains("hidden"));
        if (!inField && !modalOpen && !appView.classList.contains("hidden")) {
          e.preventDefault();
          if (activeChannel === "ranking" && currentUser && rankingFilterInput) rankingFilterInput.focus();
          else if (activeSubView === "discover") discoverFilterInput.focus();
          else searchInput.focus();
        }
      }
    });

    document.getElementById("addBtn").addEventListener("click", () => openModal(null));
    document.getElementById("cancelModalBtn").addEventListener("click", closeModal);
    document.getElementById("closeModalX").addEventListener("click", closeModal);
    modalBackdrop.addEventListener("click", (e) => {
      if (e.target === modalBackdrop) closeModal();
    });

    viewSwitch.querySelectorAll(".view-switch-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.view;
        if (!VALID_VIEW_MODES.includes(next) || next === viewMode) return;
        viewMode = next;
        localStorage.setItem("anime_view", viewMode);
        renderLibrary();
      });
    });
    document.getElementById("themeBtn").addEventListener("click", toggleTheme);

    const paletteMenu = document.getElementById("paletteMenu");
    const paletteBtn = document.getElementById("paletteBtn");
    if (paletteBtn && paletteMenu) {
      paletteBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        moreMenu.classList.add("hidden");
        paletteMenu.classList.toggle("hidden");
      });
      paletteMenu.querySelectorAll(".palette-option").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          applyPalette(btn.dataset.palette || "aurora", true);
          paletteMenu.classList.add("hidden");
        });
      });
    }

    userChip.addEventListener("click", (e) => {
      e.stopPropagation();
      paletteMenu?.classList.add("hidden");
      moreMenu.classList.toggle("hidden");
    });
    document.getElementById("moreMenuBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      paletteMenu?.classList.add("hidden");
      moreMenu.classList.toggle("hidden");
    });
    document.addEventListener("click", (e) => {
      if (!moreMenu.contains(e.target)) {
        moreMenu.classList.add("hidden");
      }
      if (paletteMenu && !paletteMenu.contains(e.target) && e.target !== paletteBtn) {
        paletteMenu.classList.add("hidden");
      }
    });

    function switchAdminMainTab(tabName) {
      const valid = ["overview", "sources", "users", "security"];
      adminMainTab = valid.includes(tabName) ? tabName : "overview";
      document.querySelectorAll("#adminMainTabs .admin-main-tab").forEach((b) => {
        b.classList.toggle("active", b.dataset.adminTab === adminMainTab);
      });
      document.getElementById("adminPaneOverview")?.classList.toggle("hidden", adminMainTab !== "overview");
      document.getElementById("adminPaneSources")?.classList.toggle("hidden", adminMainTab !== "sources");
      document.getElementById("adminPaneUsers")?.classList.toggle("hidden", adminMainTab !== "users");
      document.getElementById("adminPaneSecurity")?.classList.toggle("hidden", adminMainTab !== "security");
    }

    function openAdminModal() {
      if (!currentUser || currentUser.role !== "admin") return;
      switchAdminMainTab(adminMainTab);
      adminBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      loadAdminOverview();
    }

    function closeAdminModal() {
      adminBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    async function copyText(text, okMsg) {
      try {
        await navigator.clipboard.writeText(text);
        showToast(okMsg);
      } catch {
        prompt("请手动复制：", text);
      }
    }

    function syncAdminTmdbUI(tmdb) {
      const cfg = tmdb || { configured: false, keySource: "none", mode: "tmdb", keyMask: "", hasKvKey: false };
      const statusEl = document.getElementById("adminTmdbStatus");
      if (statusEl) {
        if (cfg.configured) {
          const srcLabel = cfg.keySource === "env" ? "环境变量 Secret" : "管理后台 KV";
          statusEl.textContent = "已配置（" + srcLabel + "：" + (cfg.keyMask || "••••") + "）";
          statusEl.style.color = "var(--green)";
        } else {
          statusEl.textContent = "未配置（回退 Bangumi / Cinemeta）";
          statusEl.style.color = "var(--muted)";
        }
      }
      document.querySelectorAll("#tmdbModeSwitcher .mode-pill").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tmdbMode === (cfg.mode || "tmdb"));
      });
      const clearBtn = document.getElementById("clearTmdbBtn");
      if (clearBtn) clearBtn.classList.toggle("hidden", !cfg.hasKvKey);
    }

    function clearClientPlaySearchCache() {
      playSearchCache.clear();
      try {
        const toRemove = [];
        for (let i = 0; i < sessionStorage.length; i++) {
          const k = sessionStorage.key(i);
          if (k && k.startsWith(PLAY_CACHE_PREFIX)) toRemove.push(k);
        }
        toRemove.forEach((k) => sessionStorage.removeItem(k));
      } catch {}
    }

    function syncAdminSourcesTabs() {
      document.querySelectorAll("#adminSourcesTabs .admin-sources-tab").forEach((b) => {
        b.classList.toggle("active", b.dataset.srcTab === adminSourcesActiveTab);
      });
      document.getElementById("adminSourcesPaneList")?.classList.toggle("hidden", adminSourcesActiveTab !== "list");
      document.getElementById("adminSourcesPaneAdd")?.classList.toggle("hidden", adminSourcesActiveTab !== "add");
      document.getElementById("adminSourcesPaneSubs")?.classList.toggle("hidden", adminSourcesActiveTab !== "subs");
    }

    function renderAdminSources(psData) {
      if (psData && typeof psData === "object") {
        adminSourcesState = {
          version: Number(psData.version) || 0,
          sources: Array.isArray(psData.sources) ? psData.sources : [],
          subscriptions: Array.isArray(psData.subscriptions) ? psData.subscriptions : [],
          updatedAt: psData.updatedAt || "",
        };
        if (adminOverviewData) {
          adminOverviewData.playSources = adminSourcesState;
          renderAdminKpis(adminOverviewData);
        }
      }
      syncAdminSourcesTabs();
      const sources = adminSourcesState.sources || [];
      const enabledCount = sources.filter((s) => s.enabled && s.searchable !== false).length;
      const customCount = sources.filter((s) => !s.builtin).length;
      const countEl = document.getElementById("adminSourcesCount");
      if (countEl) {
        countEl.textContent =
          "已启用 " + enabledCount + "/" + sources.length + " 条" + (customCount ? " · 自定义 " + customCount + " 条" : "");
      }

      const kw = String(adminSourcesFilterKw || "").trim().toLowerCase();
      const filteredSources = sources.filter((s) => {
        if (adminSourcesFilterMode === "enabled" && !s.enabled) return false;
        if (adminSourcesFilterMode === "custom" && s.builtin) return false;
        if (!kw) return true;
        const hay = ((s.name || "") + " " + (s.key || "") + " " + (s.api || "")).toLowerCase();
        return hay.includes(kw);
      });

      const listEl = document.getElementById("adminSourcesList");
      if (listEl) {
        listEl.innerHTML = "";
        if (filteredSources.length === 0) {
          const emp = document.createElement("div");
          emp.className = "admin-empty";
          emp.textContent = sources.length === 0 ? "暂无播放采集源。" : "没有符合当前筛选条件的采集源。";
          listEl.appendChild(emp);
        } else {
          for (const s of filteredSources) {
            const row = document.createElement("div");
            row.className = "admin-row";
            const info = document.createElement("div");
            info.className = "admin-row-info";
            const main = document.createElement("div");
            main.className = "admin-row-main";

            const nameSpan = document.createElement("span");
            nameSpan.textContent = s.name || s.key;
            main.appendChild(nameSpan);

            const originTag = document.createElement("span");
            if (s.builtin) {
              originTag.className = "admin-src-tag";
              originTag.textContent = "内置";
            } else if (String(s.sourceOrigin || "").startsWith("sub:")) {
              originTag.className = "admin-src-tag is-sub";
              originTag.textContent = "订阅";
            } else {
              originTag.className = "admin-src-tag is-custom";
              originTag.textContent = "自定义";
            }
            main.appendChild(originTag);

            if (s.globalCdn) {
              const cdnTag = document.createElement("span");
              cdnTag.className = "admin-src-tag is-cdn";
              cdnTag.textContent = "双通";
              main.appendChild(cdnTag);
            }

            if (s.searchable === false) {
              const dirTag = document.createElement("span");
              dirTag.className = "admin-src-tag";
              dirTag.textContent = "仅目录";
              main.appendChild(dirTag);
            }

            const statusPill = document.createElement("span");
            statusPill.className = s.enabled ? "status-pill-ok" : "status-pill-ban";
            statusPill.textContent = s.enabled ? "启用" : "停用";
            main.appendChild(statusPill);

            const health = adminSourceHealthMap.get(s.key);
            if (health) {
              const hEl = document.createElement("span");
              if (health.ok) {
                const lat = Number(health.latency) || 0;
                hEl.className = "admin-src-health " + (lat < 600 ? "is-fast" : lat < 1500 ? "is-mid" : "is-slow");
                hEl.textContent = lat < 1000 ? lat + "ms" : (lat / 1000).toFixed(1) + "s";
              } else {
                hEl.className = "admin-src-health is-fail";
                hEl.textContent = health.error || "异常";
              }
              main.appendChild(hEl);
            }

            const meta = document.createElement("div");
            meta.className = "admin-src-url";
            meta.title = s.api || "";
            meta.textContent = s.key + " · " + (s.api || "");
            info.append(main, meta);

            const acts = document.createElement("div");
            acts.className = "admin-row-actions";

            const toggleBtn = document.createElement("button");
            toggleBtn.type = "button";
            toggleBtn.textContent = s.enabled ? "停用" : "启用";
            toggleBtn.addEventListener("click", async () => {
              toggleBtn.disabled = true;
              try {
                const res = await api("/api/admin/sources/toggle", {
                  method: "PATCH",
                  body: JSON.stringify({ key: s.key, enabled: !s.enabled }),
                });
                clearClientPlaySearchCache();
                renderAdminSources(res);
                showToast((s.name || s.key) + (s.enabled ? " 已停用" : " 已启用"));
              } catch (err) {
                showToast(err.message);
              } finally {
                toggleBtn.disabled = false;
              }
            });
            acts.appendChild(toggleBtn);

            const cdnBtn = document.createElement("button");
            cdnBtn.type = "button";
            cdnBtn.textContent = s.globalCdn ? "取消双通" : "设双通";
            cdnBtn.addEventListener("click", async () => {
              cdnBtn.disabled = true;
              try {
                const res = await api("/api/admin/sources/toggle", {
                  method: "PATCH",
                  body: JSON.stringify({ key: s.key, globalCdn: !s.globalCdn }),
                });
                clearClientPlaySearchCache();
                renderAdminSources(res);
              } catch (err) {
                showToast(err.message);
              } finally {
                cdnBtn.disabled = false;
              }
            });
            acts.appendChild(cdnBtn);

            const testBtn = document.createElement("button");
            testBtn.type = "button";
            testBtn.textContent = "测速";
            testBtn.addEventListener("click", async () => {
              testBtn.disabled = true;
              testBtn.textContent = "测速中...";
              try {
                const res = await api("/api/admin/sources/test", {
                  method: "POST",
                  body: JSON.stringify({ key: s.key }),
                });
                const r = res?.results?.[0];
                if (r) adminSourceHealthMap.set(s.key, r);
                renderAdminSources();
                if (r) showToast((s.name || s.key) + (r.ok ? " 连通正常（" + r.latency + "ms）" : " 测试失败：" + (r.error || "异常")));
              } catch (err) {
                showToast(err.message);
              } finally {
                testBtn.disabled = false;
                testBtn.textContent = "测速";
              }
            });
            acts.appendChild(testBtn);

            if (!s.builtin) {
              const delBtn = document.createElement("button");
              delBtn.type = "button";
              delBtn.className = "danger";
              delBtn.textContent = "删除";
              delBtn.addEventListener("click", async () => {
                if (!confirm("确定删除自定义采集源「" + (s.name || s.key) + "」？")) return;
                try {
                  const res = await api("/api/admin/sources/" + encodeURIComponent(s.key), { method: "DELETE" });
                  clearClientPlaySearchCache();
                  adminSourceHealthMap.delete(s.key);
                  renderAdminSources(res);
                  showToast("已删除采集源");
                } catch (err) {
                  showToast(err.message);
                }
              });
              acts.appendChild(delBtn);
            }

            row.append(info, acts);
            listEl.appendChild(row);
          }
        }
      }

      const subListEl = document.getElementById("adminSubList");
      if (subListEl) {
        subListEl.innerHTML = "";
        const subs = adminSourcesState.subscriptions || [];
        if (subs.length === 0) {
          const emp = document.createElement("div");
          emp.className = "admin-empty";
          emp.textContent = "暂无订阅链接，添加远程源 JSON 地址即可一键同步更新。";
          subListEl.appendChild(emp);
        } else {
          for (const sub of subs) {
            const row = document.createElement("div");
            row.className = "admin-row";
            const info = document.createElement("div");
            info.className = "admin-row-info";
            const main = document.createElement("div");
            main.className = "admin-row-main";
            const nameSpan = document.createElement("span");
            nameSpan.textContent = sub.name || "订阅源";
            const cntBadge = document.createElement("span");
            cntBadge.className = "status-pill-ok";
            cntBadge.textContent = "同步 " + (Number(sub.lastCount) || 0) + " 条";
            main.append(nameSpan, cntBadge);
            const meta = document.createElement("div");
            meta.className = "admin-src-url";
            meta.title = sub.url || "";
            meta.textContent = (sub.lastSyncedAt ? sub.lastSyncedAt.slice(0, 16).replace("T", " ") + " · " : "") + (sub.url || "");
            info.append(main, meta);

            const acts = document.createElement("div");
            acts.className = "admin-row-actions";
            const syncBtn = document.createElement("button");
            syncBtn.type = "button";
            syncBtn.textContent = "立即同步";
            syncBtn.addEventListener("click", async () => {
              syncBtn.disabled = true;
              syncBtn.textContent = "同步中...";
              try {
                const res = await api("/api/admin/sources/subscriptions/" + encodeURIComponent(sub.id) + "/sync", { method: "POST" });
                clearClientPlaySearchCache();
                renderAdminSources(res);
                showToast("订阅同步成功，导入/更新 " + (res.imported || 0) + " 条");
              } catch (err) {
                showToast(err.message);
              } finally {
                syncBtn.disabled = false;
                syncBtn.textContent = "立即同步";
              }
            });
            const delSubBtn = document.createElement("button");
            delSubBtn.type = "button";
            delSubBtn.className = "danger";
            delSubBtn.textContent = "删除";
            delSubBtn.addEventListener("click", async () => {
              if (!confirm("确定删除订阅「" + (sub.name || "订阅源") + "」？（同时移除该订阅导入的自定义源）")) return;
              try {
                const res = await api(
                  "/api/admin/sources/subscriptions/" + encodeURIComponent(sub.id) + "?removeSources=1",
                  { method: "DELETE" }
                );
                clearClientPlaySearchCache();
                renderAdminSources(res);
                showToast("已删除订阅及相关采集源");
              } catch (err) {
                showToast(err.message);
              }
            });
            acts.append(syncBtn, delSubBtn);
            row.append(info, acts);
            subListEl.appendChild(row);
          }
        }
      }
    }

    function renderAdminKpis(data) {
      const grid = document.getElementById("adminKpiGrid");
      if (!grid || !data) return;
      const users = Array.isArray(data.users) ? data.users : [];
      const disabledCount = users.filter((u) => u.disabled).length;
      const psList = Array.isArray(data.playSources?.sources) ? data.playSources.sources : adminSourcesState.sources || [];
      const psEnabled = psList.filter((s) => s.enabled && s.searchable !== false).length;
      const sys = data.system || {};
      const totalItems = Number(sys.totalItems) || users.reduce((s, u) => s + Number(u.itemCount || 0), 0);
      const regNames = { invite: "邀请码", open: "开放注册", closed: "已关闭" };

      const cards = [
        {
          label: "注册用户",
          val: String(users.length),
          sub: (disabledCount > 0 ? "禁用 " + disabledCount + " · " : "") + (regNames[data.registrationMode] || "邀请码"),
        },
        {
          label: "全站清单条目",
          val: String(totalItems),
          sub: "前端资源 " + (sys.assetVer || "-"),
        },
        {
          label: "启用采集源",
          val: psEnabled + "/" + psList.length,
          sub: "源配置 v" + (data.playSources?.version || sys.playSourcesVersion || 1),
        },
        {
          label: "运行存储环境",
          val: String(sys.storage || "D1").toUpperCase(),
          sub:
            (sys.kvBound ? "KV ✓" : "KV ✕") +
            " · " +
            (sys.r2Bound ? "R2 ✓" : "R2 ✕") +
            " · " +
            (data.tmdb?.configured ? "TMDB ✓" : "TMDB ✕"),
        },
      ];

      grid.innerHTML = "";
      for (const c of cards) {
        const card = document.createElement("div");
        card.className = "admin-kpi-card";
        const lbl = document.createElement("div");
        lbl.className = "admin-kpi-label";
        lbl.textContent = c.label;
        const val = document.createElement("div");
        val.className = "admin-kpi-val";
        val.textContent = c.val;
        const sub = document.createElement("div");
        sub.className = "admin-kpi-sub";
        sub.textContent = c.sub;
        card.append(lbl, val, sub);
        grid.appendChild(card);
      }
    }

    function renderAdminSecurity(adminAuth) {
      const info = adminAuth || { usingCustomPassword: false, updatedAt: "", sessionVersion: 0 };
      const badge = document.getElementById("adminPwModeBadge");
      if (badge) {
        if (info.usingCustomPassword) {
          badge.textContent = "当前：自定义密码" + (info.updatedAt ? " · 更新于 " + info.updatedAt.slice(0, 10) : "");
          badge.style.color = "var(--green)";
        } else {
          badge.textContent = "当前：默认环境变量密码（ACCESS_PASSWORD）";
          badge.style.color = "var(--muted)";
        }
      }
      const resetBtn = document.getElementById("adminResetDefaultPwBtn");
      if (resetBtn) {
        resetBtn.classList.toggle("hidden", !info.usingCustomPassword);
      }
    }

    function renderAdminUsersList() {
      const users = Array.isArray(adminOverviewData?.users) ? adminOverviewData.users : [];
      const kw = String(adminUserSearchKw || "").trim().toLowerCase();
      const filtered = users.filter((u) => {
        if (adminUserStatusFilter === "active" && u.disabled) return false;
        if (adminUserStatusFilter === "disabled" && !u.disabled) return false;
        if (!kw) return true;
        const hay = ((u.username || "") + " " + (u.invitedByCode || "")).toLowerCase();
        return hay.includes(kw);
      });

      const cntEl = document.getElementById("adminUserCount");
      if (cntEl) {
        cntEl.textContent =
          filtered.length === users.length
            ? users.length + " 人"
            : filtered.length + "/" + users.length + " 人";
      }

      const userList = document.getElementById("adminUserList");
      if (!userList) return;
      userList.innerHTML = "";
      if (filtered.length === 0) {
        const emp = document.createElement("div");
        emp.className = "admin-empty";
        emp.textContent = users.length === 0 ? "暂无其他注册用户。" : "没有符合筛选条件的用户。";
        userList.appendChild(emp);
        return;
      }
      for (const u of filtered) {
        const row = document.createElement("div");
        row.className = "admin-row";
        const info = document.createElement("div");
        info.className = "admin-row-info";
        const main = document.createElement("div");
        main.className = "admin-row-main";
        const nameEl = document.createElement("span");
        nameEl.textContent = u.username;
        const stPill = document.createElement("span");
        stPill.className = u.disabled ? "status-pill-ban" : "status-pill-ok";
        stPill.textContent = u.disabled ? "已禁用" : "正常";
        main.append(nameEl, stPill);

        const meta = document.createElement("div");
        meta.className = "admin-row-meta";
        meta.textContent =
          "清单 " +
          Number(u.itemCount || 0) +
          " 条 · 注册于 " +
          (u.createdAt ? u.createdAt.slice(0, 10) : "-") +
          (u.invitedByCode ? " · 来源 " + u.invitedByCode : "");
        info.append(main, meta);

        const acts = document.createElement("div");
        acts.className = "admin-row-actions";
        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.textContent = u.disabled ? "启用" : "禁用";
        toggleBtn.addEventListener("click", async () => {
          try {
            await api("/api/admin/users/" + encodeURIComponent(u.username), {
              method: "PATCH",
              body: JSON.stringify({ disabled: !u.disabled }),
            });
            showToast((!u.disabled ? "已禁用 " : "已启用 ") + u.username);
            loadAdminOverview();
          } catch (err) {
            showToast(err.message);
          }
        });
        const resetPwBtn = document.createElement("button");
        resetPwBtn.type = "button";
        resetPwBtn.textContent = "重置密码";
        resetPwBtn.addEventListener("click", async () => {
          const np = prompt("为用户「" + u.username + "」设置新密码（6-72 位）：");
          if (!np) return;
          try {
            await api("/api/admin/users/" + encodeURIComponent(u.username), {
              method: "PATCH",
              body: JSON.stringify({ newPassword: np }),
            });
            showToast("已重置「" + u.username + "」的密码");
          } catch (err) {
            showToast(err.message);
          }
        });
        const delUserBtn = document.createElement("button");
        delUserBtn.type = "button";
        delUserBtn.className = "danger";
        delUserBtn.textContent = "删除";
        delUserBtn.addEventListener("click", async () => {
          if (!confirm("确定删除用户「" + u.username + "」及其全部追番数据？不可恢复。")) return;
          try {
            await api("/api/admin/users/" + encodeURIComponent(u.username), { method: "DELETE" });
            showToast("已删除用户「" + u.username + "」");
            loadAdminOverview();
          } catch (err) {
            showToast(err.message);
          }
        });
        acts.append(toggleBtn, resetPwBtn, delUserBtn);
        row.append(info, acts);
        userList.appendChild(row);
      }
    }

    function renderAdminOverview(data) {
      adminOverviewData = data;
      registrationMode = data.registrationMode || "invite";
      syncAuthUI();
      syncAdminTmdbUI(data.tmdb);
      renderAdminSecurity(data.adminAuth);
      if (data.playSources) renderAdminSources(data.playSources);
      renderAdminKpis(data);

      document.querySelectorAll("#regModeSwitcher .mode-pill").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.mode === registrationMode);
      });

      const invites = Array.isArray(data.invites) ? data.invites : [];
      document.getElementById("adminInviteCount").textContent = invites.length + " 个";
      const invList = document.getElementById("adminInviteList");
      invList.innerHTML = "";
      if (invites.length === 0) {
        const emp = document.createElement("div");
        emp.className = "admin-empty";
        emp.textContent = "暂无邀请码，点击上方按钮生成一个即可分享给好友。";
        invList.appendChild(emp);
      } else {
        for (const inv of invites) {
          const row = document.createElement("div");
          row.className = "admin-row";
          const info = document.createElement("div");
          info.className = "admin-row-info";
          const main = document.createElement("div");
          main.className = "admin-row-main";
          const codeTag = document.createElement("span");
          codeTag.className = "invite-code-tag";
          codeTag.textContent = inv.code;
          const used = Number(inv.usedCount || 0);
          const max = Number(inv.maxUses || 0);
          const exhausted = max > 0 && used >= max;
          const useBadge = document.createElement("span");
          useBadge.className = exhausted ? "status-pill-ban" : "status-pill-ok";
          useBadge.textContent = max > 0 ? "已用 " + used + "/" + max : "已用 " + used + " · 不限次";
          main.append(codeTag, useBadge);

          const meta = document.createElement("div");
          meta.className = "admin-row-meta";
          meta.textContent =
            (inv.note ? "备注：" + inv.note + " · " : "") +
            "创建于 " +
            (inv.createdAt ? inv.createdAt.slice(0, 10) : "-");
          info.append(main, meta);

          const acts = document.createElement("div");
          acts.className = "admin-row-actions";
          const copyLinkBtn = document.createElement("button");
          copyLinkBtn.type = "button";
          copyLinkBtn.textContent = "复制邀请链接";
          copyLinkBtn.addEventListener("click", () => {
            const shareUrl = window.location.origin + "/?invite=" + encodeURIComponent(inv.code);
            copyText(shareUrl, "已复制邀请注册链接");
          });
          const copyCodeBtn = document.createElement("button");
          copyCodeBtn.type = "button";
          copyCodeBtn.textContent = "复制码";
          copyCodeBtn.addEventListener("click", () => copyText(inv.code, "已复制邀请码 " + inv.code));
          const delInvBtn = document.createElement("button");
          delInvBtn.type = "button";
          delInvBtn.className = "danger";
          delInvBtn.textContent = "删除";
          delInvBtn.addEventListener("click", async () => {
            if (!confirm("确定删除邀请码 " + inv.code + "？")) return;
            try {
              const res = await api("/api/admin/invites/" + encodeURIComponent(inv.code), { method: "DELETE" });
              renderAdminOverview({ ...adminOverviewData, invites: res.invites || [] });
              showToast("已删除邀请码");
            } catch (err) {
              showToast(err.message);
            }
          });
          acts.append(copyLinkBtn, copyCodeBtn, delInvBtn);
          row.append(info, acts);
          invList.appendChild(row);
        }
      }

      renderAdminUsersList();
    }

    async function loadAdminOverview() {
      try {
        const data = await api("/api/admin/overview");
        renderAdminOverview(data);
      } catch (err) {
        showToast(err.message);
      }
    }

    document.getElementById("adminPanelBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      openAdminModal();
    });
    document.getElementById("closeAdminX").addEventListener("click", closeAdminModal);
    adminBackdrop.addEventListener("click", (e) => {
      if (e.target === adminBackdrop) closeAdminModal();
    });

    document.querySelectorAll("#regModeSwitcher .mode-pill").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextMode = btn.dataset.mode;
        if (!nextMode || nextMode === registrationMode) return;
        try {
          const res = await api("/api/admin/settings", {
            method: "PATCH",
            body: JSON.stringify({ registrationMode: nextMode }),
          });
          renderAdminOverview({ ...(adminOverviewData || {}), registrationMode: res.registrationMode });
          const names = { invite: "仅邀请码注册", open: "开放自由注册", closed: "关闭注册" };
          showToast("已切换为：" + (names[nextMode] || nextMode));
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    document.getElementById("createInviteForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("createInviteBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/invites", {
          method: "POST",
          body: JSON.stringify({
            note: document.getElementById("inviteNoteInput").value.trim(),
            maxUses: Number(document.getElementById("inviteMaxUsesSelect").value),
            code: document.getElementById("inviteCustomCodeInput").value.trim(),
          }),
        });
        document.getElementById("inviteNoteInput").value = "";
        document.getElementById("inviteCustomCodeInput").value = "";
        renderAdminOverview({ ...(adminOverviewData || {}), invites: res.invites || [] });
        showToast("已生成邀请码：" + (res.invite?.code || ""));
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    function clearClientDiscoverCaches() {
      discoverCache.clear();
      detailCache.clear();
      for (const ch of Object.keys(discoverState)) {
        discoverState[ch].col = "";
        discoverState[ch].items = [];
        discoverState[ch].total = 0;
        discoverState[ch].source = "";
        discoverState[ch].sourceNote = "";
      }
      if (activeSubView === "discover" && CHANNEL_CATS[activeChannel]) {
        loadDiscover(activeChannel, false, true);
      }
    }

    document.querySelectorAll("#tmdbModeSwitcher .mode-pill").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextMode = btn.dataset.tmdbMode;
        const curMode = adminOverviewData?.tmdb?.mode || "tmdb";
        if (!nextMode || nextMode === curMode) return;
        try {
          const res = await api("/api/admin/tmdb", {
            method: "PATCH",
            body: JSON.stringify({ tmdbMode: nextMode }),
          });
          adminOverviewData = { ...(adminOverviewData || {}), tmdb: res.tmdb };
          syncAdminTmdbUI(res.tmdb);
          clearClientDiscoverCaches();
          const names = { tmdb: "TMDB 优先", hybrid: "混合模式", bgm: "仅 Bangumi" };
          showToast("元数据源已切换为：" + (names[nextMode] || nextMode));
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    document.getElementById("adminTmdbForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = document.getElementById("adminTmdbKeyInput");
      const apiKey = input.value.trim();
      if (!apiKey) {
        showToast("请输入 TMDB API Key 或 Bearer Token");
        return;
      }
      const btn = document.getElementById("saveTmdbBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/tmdb", {
          method: "PATCH",
          body: JSON.stringify({ apiKey }),
        });
        input.value = "";
        adminOverviewData = { ...(adminOverviewData || {}), tmdb: res.tmdb };
        syncAdminTmdbUI(res.tmdb);
        clearClientDiscoverCaches();
        showToast("TMDB 密钥已保存");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("testTmdbBtn").addEventListener("click", async () => {
      const btn = document.getElementById("testTmdbBtn");
      const apiKey = document.getElementById("adminTmdbKeyInput").value.trim();
      btn.disabled = true;
      btn.textContent = "测试中...";
      try {
        const res = await api("/api/admin/tmdb/test", {
          method: "POST",
          body: JSON.stringify(apiKey ? { apiKey } : {}),
        });
        showToast("TMDB 连通成功（识别为 " + (res.keyType || "有效密钥") + "）");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "测试连通";
      }
    });

    document.getElementById("clearTmdbBtn").addEventListener("click", async () => {
      if (!confirm("确定清除后台保存的 TMDB 密钥？")) return;
      const btn = document.getElementById("clearTmdbBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/tmdb", {
          method: "PATCH",
          body: JSON.stringify({ clearKey: true }),
        });
        adminOverviewData = { ...(adminOverviewData || {}), tmdb: res.tmdb };
        syncAdminTmdbUI(res.tmdb);
        clearClientDiscoverCaches();
        showToast("已清除后台 TMDB 密钥");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("adminSourcesTabs")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".admin-sources-tab[data-src-tab]");
      if (!btn) return;
      adminSourcesActiveTab = btn.dataset.srcTab || "list";
      syncAdminSourcesTabs();
    });

    document.getElementById("adminTestSourcesBtn")?.addEventListener("click", async () => {
      const btn = document.getElementById("adminTestSourcesBtn");
      btn.disabled = true;
      btn.textContent = "测速中...";
      try {
        const res = await api("/api/admin/sources/test", { method: "POST", body: JSON.stringify({}) });
        const list = Array.isArray(res?.results) ? res.results : [];
        let okCount = 0;
        list.forEach((r) => {
          if (r && r.key) adminSourceHealthMap.set(r.key, r);
          if (r?.ok) okCount++;
        });
        adminSourcesActiveTab = "list";
        renderAdminSources();
        const avg = res?.summary?.avgLatencyMs || 0;
        showToast("测速完成：" + okCount + "/" + list.length + " 条可用" + (avg > 0 ? "，平均延迟 " + avg + "ms" : ""));
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "一键测速";
      }
    });

    document.getElementById("adminTestDisableSourcesBtn")?.addEventListener("click", async () => {
      if (!confirm("将检测当前启用的采集源，并自动停用全部不可用源，确定继续？")) return;
      const btn = document.getElementById("adminTestDisableSourcesBtn");
      btn.disabled = true;
      btn.textContent = "体检中...";
      try {
        const res = await api("/api/admin/sources/test", {
          method: "POST",
          body: JSON.stringify({ autoDisableFailed: true }),
        });
        const list = Array.isArray(res?.results) ? res.results : [];
        list.forEach((r) => {
          if (r && r.key) adminSourceHealthMap.set(r.key, r);
        });
        const sum = res?.summary || {};
        clearClientPlaySearchCache();
        adminSourcesActiveTab = "list";
        await loadAdminOverview?.();
        showToast(`体检完成：可用 ${sum.healthy || 0}/${sum.total || list.length}，平均 ${sum.avgLatencyMs || 0}ms，已停用 ${sum.disabledCount || 0} 条失效源`);
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "体检并停用失效源";
      }
    });

    document.getElementById("adminResetSourcesBtn")?.addEventListener("click", async () => {
      if (!confirm("确定重置所有内置采集源的启用/双通开关为默认状态？（保留自定义源与订阅）")) return;
      const btn = document.getElementById("adminResetSourcesBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/sources/reset", {
          method: "POST",
          body: JSON.stringify({ clearCustom: false }),
        });
        clearClientPlaySearchCache();
        renderAdminSources(res);
        showToast("已恢复内置源默认开关");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("adminAddSourceForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nameInput = document.getElementById("adminSrcNameInput");
      const apiInput = document.getElementById("adminSrcApiInput");
      const cdnCheck = document.getElementById("adminSrcCdnCheck");
      const btn = document.getElementById("adminAddSourceBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/sources", {
          method: "POST",
          body: JSON.stringify({
            name: nameInput.value.trim(),
            api: apiInput.value.trim(),
            globalCdn: Boolean(cdnCheck?.checked),
          }),
        });
        nameInput.value = "";
        apiInput.value = "";
        if (cdnCheck) cdnCheck.checked = false;
        clearClientPlaySearchCache();
        adminSourcesActiveTab = "list";
        renderAdminSources(res);
        showToast("已添加自定义采集源");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("adminImportSourcesForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const area = document.getElementById("adminImportJsonInput");
      const jsonText = area.value.trim();
      if (!jsonText) {
        showToast("请先粘贴采集源 JSON");
        return;
      }
      const btn = document.getElementById("adminImportSourcesBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/sources/import", {
          method: "POST",
          body: JSON.stringify({ jsonText }),
        });
        area.value = "";
        clearClientPlaySearchCache();
        adminSourcesActiveTab = "list";
        renderAdminSources(res);
        showToast(
          "已导入 " + (res.imported || 0) + " 条" +
          (res.skippedAdult ? "，跳过成人源 " + res.skippedAdult + " 条" : "") +
          (res.skipped ? "，跳过重复/无效 " + res.skipped + " 条" : "")
        );
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("adminMainTabs")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".admin-main-tab[data-admin-tab]");
      if (!btn) return;
      switchAdminMainTab(btn.dataset.adminTab || "overview");
    });

    document.getElementById("adminRefreshBtn")?.addEventListener("click", async () => {
      const btn = document.getElementById("adminRefreshBtn");
      if (btn) btn.disabled = true;
      try {
        await loadAdminOverview();
        showToast("后台数据已刷新");
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById("adminSourcesFilterInput")?.addEventListener("input", (e) => {
      adminSourcesFilterKw = e.target.value || "";
      renderAdminSources();
    });
    document.getElementById("adminSourcesFilterMode")?.addEventListener("change", (e) => {
      adminSourcesFilterMode = e.target.value || "all";
      renderAdminSources();
    });

    document.getElementById("adminUserSearchInput")?.addEventListener("input", (e) => {
      adminUserSearchKw = e.target.value || "";
      renderAdminUsersList();
    });
    document.getElementById("adminUserStatusFilter")?.addEventListener("change", (e) => {
      adminUserStatusFilter = e.target.value || "all";
      renderAdminUsersList();
    });

    document.getElementById("adminCreateUserForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const unameInput = document.getElementById("adminCreateUsernameInput");
      const pwInput = document.getElementById("adminCreatePasswordInput");
      const btn = document.getElementById("adminCreateUserBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/users", {
          method: "POST",
          body: JSON.stringify({
            username: unameInput.value.trim(),
            password: pwInput.value,
          }),
        });
        unameInput.value = "";
        pwInput.value = "";
        showToast("已创建用户：" + (res.user?.username || ""));
        loadAdminOverview();
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("adminClearExhaustedInvitesBtn")?.addEventListener("click", async () => {
      const btn = document.getElementById("adminClearExhaustedInvitesBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/invites?exhausted=1", { method: "DELETE" });
        renderAdminOverview({ ...(adminOverviewData || {}), invites: res.invites || [] });
        showToast(res.removed > 0 ? "已清理 " + res.removed + " 个已用完邀请码" : "没有已用完的邀请码");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    async function handleAdminClearCache(target, btn) {
      if (btn) btn.disabled = true;
      try {
        const res = await api("/api/admin/cache/clear", {
          method: "POST",
          body: JSON.stringify({ target }),
        });
        if (target === "play" || target === "all") clearClientPlaySearchCache();
        if (target === "discover" || target === "all") clearClientDiscoverCaches();
        const hint = document.getElementById("adminCacheHint");
        const parts = [];
        if (res.playSourcesVersion) parts.push("搜源缓存已升级至 v" + res.playSourcesVersion);
        if (typeof res.clearedKeys === "number" && (target === "discover" || target === "all")) {
          parts.push("已清理 " + res.clearedKeys + " 条 KV 榜单缓存");
        }
        const msg = parts.join(" · ") || "缓存已清理";
        if (hint) hint.textContent = msg;
        showToast(msg);
        loadAdminOverview();
      } catch (err) {
        showToast(err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    document.getElementById("adminClearPlayCacheBtn")?.addEventListener("click", function () {
      handleAdminClearCache("play", this);
    });
    document.getElementById("adminClearDiscoverCacheBtn")?.addEventListener("click", function () {
      handleAdminClearCache("discover", this);
    });
    document.getElementById("adminClearAllCacheBtn")?.addEventListener("click", function () {
      handleAdminClearCache("all", this);
    });

    document.getElementById("adminShowPwCheck")?.addEventListener("change", (e) => {
      const tp = e.target.checked ? "text" : "password";
      ["adminCurPwInput", "adminNewPwInput", "adminConfirmPwInput"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.type = tp;
      });
    });

    function updateAdminPwStrength(pw) {
      const el = document.getElementById("adminPwStrength");
      if (!el) return;
      el.classList.remove("is-weak", "is-mid", "is-strong");
      if (!pw) {
        el.textContent = "强度：未填写";
        return;
      }
      let kinds = 0;
      if (/[a-z]/.test(pw)) kinds++;
      if (/[A-Z]/.test(pw)) kinds++;
      if (/\d/.test(pw)) kinds++;
      if (/[^A-Za-z0-9]/.test(pw)) kinds++;
      if (pw.length < 6 || (pw.length < 8 && kinds < 2)) {
        el.textContent = "强度：弱";
        el.classList.add("is-weak");
      } else if (pw.length >= 10 && kinds >= 3) {
        el.textContent = "强度：强";
        el.classList.add("is-strong");
      } else {
        el.textContent = "强度：中";
        el.classList.add("is-mid");
      }
    }

    document.getElementById("adminNewPwInput")?.addEventListener("input", (e) => {
      updateAdminPwStrength(e.target.value || "");
    });

    document.getElementById("adminPasswordForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("adminPwError");
      const curPw = document.getElementById("adminCurPwInput").value;
      const newPw = document.getElementById("adminNewPwInput").value;
      const confirmPw = document.getElementById("adminConfirmPwInput").value;
      if (errEl) errEl.textContent = "";
      if (newPw !== confirmPw) {
        if (errEl) errEl.textContent = "两次输入的新密码不一致";
        return;
      }
      const btn = document.getElementById("adminSavePwBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/password", {
          method: "POST",
          body: JSON.stringify({ currentPassword: curPw, newPassword: newPw }),
        });
        document.getElementById("adminPasswordForm").reset();
        updateAdminPwStrength("");
        adminOverviewData = { ...(adminOverviewData || {}), adminAuth: res.adminAuth };
        renderAdminSecurity(res.adminAuth);
        showToast("管理员密码已更新，其他设备需重新登录");
      } catch (err) {
        if (errEl) errEl.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("adminResetDefaultPwBtn")?.addEventListener("click", async () => {
      const errEl = document.getElementById("adminPwError");
      if (errEl) errEl.textContent = "";
      let curPw = document.getElementById("adminCurPwInput")?.value || "";
      if (!curPw) {
        curPw = prompt("请输入当前管理员密码以验证并恢复默认环境变量密码：") || "";
        if (!curPw) return;
      }
      if (!confirm("确定清除自定义密码并恢复使用 Cloudflare Secret（ACCESS_PASSWORD）？")) return;
      const btn = document.getElementById("adminResetDefaultPwBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/admin/password", {
          method: "DELETE",
          body: JSON.stringify({ currentPassword: curPw }),
        });
        document.getElementById("adminPasswordForm")?.reset();
        updateAdminPwStrength("");
        adminOverviewData = { ...(adminOverviewData || {}), adminAuth: res.adminAuth };
        renderAdminSecurity(res.adminAuth);
        showToast("已恢复默认环境变量密码");
      } catch (err) {
        if (errEl) errEl.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("adminAddSubForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nameInput = document.getElementById("adminSubNameInput");
      const urlInput = document.getElementById("adminSubUrlInput");
      const btn = document.getElementById("adminAddSubBtn");
      btn.disabled = true;
      btn.textContent = "同步中...";
      try {
        const res = await api("/api/admin/sources/subscriptions", {
          method: "POST",
          body: JSON.stringify({
            name: nameInput.value.trim(),
            url: urlInput.value.trim(),
          }),
        });
        nameInput.value = "";
        urlInput.value = "";
        clearClientPlaySearchCache();
        renderAdminSources(res);
        showToast("订阅添加成功，已同步 " + (res.imported || 0) + " 条采集源");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "添加并同步";
      }
    });

    function openChangePwModal() {
      changePwError.textContent = "";
      changePwForm.reset();
      changePwBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      document.getElementById("curPwInput").focus();
    }

    function closeChangePwModal() {
      changePwBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    document.getElementById("changePwBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      openChangePwModal();
    });
    document.getElementById("closeChangePwX").addEventListener("click", closeChangePwModal);
    document.getElementById("cancelChangePwBtn").addEventListener("click", closeChangePwModal);
    changePwBackdrop.addEventListener("click", (e) => {
      if (e.target === changePwBackdrop) closeChangePwModal();
    });
    changePwForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      changePwError.textContent = "";
      const newPassword = document.getElementById("newPwInput").value;
      const confirmPw = document.getElementById("newPwConfirmInput").value;
      if (newPassword !== confirmPw) {
        changePwError.textContent = "两次输入的新密码不一致";
        return;
      }
      const btn = document.getElementById("saveChangePwBtn");
      btn.disabled = true;
      try {
        await api("/api/account/password", {
          method: "POST",
          body: JSON.stringify({
            currentPassword: document.getElementById("curPwInput").value,
            newPassword,
          }),
        });
        closeChangePwModal();
        showToast("密码已更新");
      } catch (err) {
        changePwError.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("enrichAllBtn").addEventListener("click", async () => {
      moreMenu.classList.add("hidden");
      showToast("正在补全封面与简介...");
      try {
        const data = await api("/api/anime/enrich-all", {
          method: "POST",
          body: JSON.stringify({ force: false }),
        });
        allItems = data.items || allItems;
        render();
        showToast(
          "已完成：本次补全了 " +
            (data.updated || 0) +
            " 部资料" +
            (data.remaining ? "（还有 " + data.remaining + " 部可继续补全）" : "")
        );
      } catch (err) {
        showToast(err.message);
      }
    });
    document.getElementById("annualReviewBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      openAnnualReview();
    });

    function openBgmSyncModal() {
      if (!bgmSyncBackdrop) return;
      const box = document.getElementById("bgmSyncResult");
      if (box) {
        box.classList.add("hidden");
        box.classList.remove("is-error");
        box.textContent = "";
      }
      try {
        const savedUser = localStorage.getItem("anime_bgm_sync_user");
        const inp = document.getElementById("bgmSyncUserInput");
        if (savedUser && inp && !inp.value) inp.value = savedUser;
      } catch {}
      bgmSyncBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
    }

    function closeBgmSyncModal() {
      if (!bgmSyncBackdrop) return;
      bgmSyncBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    document.getElementById("syncBgmBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      openBgmSyncModal();
    });

    /* ==================== 放送日历 & Webhook 配置 ==================== */
    let calendarCacheData = null;
    let calendarSelectedTab = "";
    let calendarOnlyMine = false;
    let integrationsCache = null;

    function openCalendarModal() {
      if (!calendarBackdrop) return;
      calendarBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      loadBroadcastCalendar();
    }

    function closeCalendarModal() {
      if (!calendarBackdrop) return;
      calendarBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    async function loadBroadcastCalendar() {
      const tabsEl = document.getElementById("calendarDayTabs");
      const gridEl = document.getElementById("calendarGrid");
      const mineBtn = document.getElementById("calendarOnlyMineBtn");
      const icsBtn = document.getElementById("copyIcsBtn");
      if (!tabsEl || !gridEl) return;
      gridEl.innerHTML = '<div class="review-empty">正在加载放送时间表...</div>';
      try {
        const data = await api("/api/calendar");
        calendarCacheData = data;
        if (mineBtn) mineBtn.classList.toggle("hidden", !currentUser);
        if (icsBtn) icsBtn.classList.toggle("hidden", !(currentUser && data.calendarUrl));
        if (!calendarSelectedTab) {
          calendarSelectedTab = String(data.todayWeekday || 1);
        }
        renderBroadcastCalendar();
      } catch (err) {
        gridEl.innerHTML = '<div class="review-empty">' + escapeHtml(err.message || "放送日历加载失败") + "</div>";
      }
    }

    function renderBroadcastCalendar() {
      const tabsEl = document.getElementById("calendarDayTabs");
      const gridEl = document.getElementById("calendarGrid");
      const mineBtn = document.getElementById("calendarOnlyMineBtn");
      if (!calendarCacheData || !tabsEl || !gridEl) return;
      if (mineBtn) {
        mineBtn.textContent = calendarOnlyMine ? "显示全部新番" : "仅看我在追";
      }
      const weekdays = Array.isArray(calendarCacheData.weekdays) ? calendarCacheData.weekdays : [];
      const upcomingTmdb = Array.isArray(calendarCacheData.upcomingTmdb) ? calendarCacheData.upcomingTmdb : [];
      const todayW = Number(calendarCacheData.todayWeekday || 1);
      let tabsHtml = weekdays.map((d) => {
        const isActive = calendarSelectedTab === String(d.weekday);
        const isToday = Number(d.weekday) === todayW;
        const count = calendarOnlyMine
          ? (d.items || []).filter((x) => x.inMyList).length
          : (d.items || []).length;
        return '<button type="button" class="cal-day-tab' + (isActive ? " active" : "") + (isToday ? " is-today" : "") + '" data-cal-tab="' + escapeHtml(String(Number(d.weekday) || "")) + '">' +
          escapeHtml(d.label) + " (" + count + ")</button>";
      }).join("");
      if (upcomingTmdb.length > 0) {
        const isActive = calendarSelectedTab === "tmdb";
        tabsHtml += '<button type="button" class="cal-day-tab' + (isActive ? " active" : "") + '" data-cal-tab="tmdb">TMDB 即将更新 (' + upcomingTmdb.length + ")</button>";
      }
      tabsEl.innerHTML = tabsHtml;
      tabsEl.querySelectorAll(".cal-day-tab").forEach((btn) => {
        btn.addEventListener("click", () => {
          calendarSelectedTab = btn.dataset.calTab || "1";
          renderBroadcastCalendar();
        });
      });

      if (calendarSelectedTab === "tmdb") {
        if (upcomingTmdb.length === 0) {
          gridEl.innerHTML = '<div class="review-empty">暂无绑有 TMDB 的待播剧集</div>';
          return;
        }
        gridEl.innerHTML = upcomingTmdb.map((x) => {
          const epTag = "S" + String(x.nextSeason || 1).padStart(2, "0") + "E" + String(x.nextEpisode || 1).padStart(2, "0");
          const coverSrc = toDisplayCover(x.cover);
          return '<article class="cal-card" data-item-id="' + escapeHtml(x.itemId) + '">' +
            '<div class="cal-cover">' +
            (coverSrc ? '<img src="' + escapeHtml(coverSrc) + '" alt="" loading="lazy" />' : "") +
            '<span class="cal-badge-mine">' + escapeHtml(epTag) + "</span>" +
            "</div>" +
            '<div class="cal-body">' +
            '<div class="cal-title">' + escapeHtml(x.title) + "</div>" +
            '<div class="cal-meta">' + escapeHtml(x.nextAirDate + (x.nextName ? " · " + x.nextName : "")) + "</div>" +
            "</div></article>";
        }).join("");
        gridEl.querySelectorAll(".cal-card").forEach((card) => {
          card.addEventListener("click", () => {
            const id = card.dataset.itemId;
            if (id) { closeCalendarModal(); openDetail(id); }
          });
        });
        return;
      }

      const dayObj = weekdays.find((d) => String(d.weekday) === String(calendarSelectedTab)) || weekdays[0];
      let list = dayObj && Array.isArray(dayObj.items) ? dayObj.items : [];
      if (calendarOnlyMine) list = list.filter((x) => x.inMyList);
      if (list.length === 0) {
        gridEl.innerHTML = '<div class="review-empty">' + (calendarOnlyMine ? "这天暂无我在追的番剧" : "这天暂无放送数据") + "</div>";
        return;
      }
      gridEl.innerHTML = list.map((x) => {
        const coverSrc = toDisplayCover(x.cover);
        const mineText = x.inMyList
          ? escapeHtml(x.myStatus + (x.myTotal > 0 ? " " + x.myWatched + "/" + x.myTotal : ""))
          : "";
        return '<article class="cal-card" data-bgm-id="' + escapeHtml(x.bgmId ? String(Number(x.bgmId) || "") : "") + '" data-my-id="' + escapeHtml(x.myItemId || "") + '">' +
          '<div class="cal-cover">' +
          (coverSrc ? '<img src="' + escapeHtml(coverSrc) + '" alt="" loading="lazy" />' : "") +
          (mineText ? '<span class="cal-badge-mine">' + mineText + "</span>" : "") +
          (x.score ? '<span class="cal-badge-score">★ ' + escapeHtml(String(x.score)) + "</span>" : "") +
          "</div>" +
          '<div class="cal-body">' +
          '<div class="cal-title">' + escapeHtml(x.title) + "</div>" +
          '<div class="cal-meta">' + escapeHtml(x.scheduleText || x.airDate || dayObj.label) + "</div>" +
          "</div></article>";
      }).join("");
      gridEl.querySelectorAll(".cal-card").forEach((card, idx) => {
        card.addEventListener("click", () => {
          const item = list[idx];
          if (!item) return;
          closeCalendarModal();
          if (item.myItemId) {
            openDetail(item.myItemId);
          } else {
            openDiscoverDetail({
              source: "bgm",
              sourceId: String(item.bgmId),
              bgmId: item.bgmId,
              mediaType: "anime",
              title: item.title,
              originalTitle: item.originalTitle || "",
              cover: item.cover || "",
              score: item.score,
              rank: item.rank,
              airDate: item.airDate || "",
              summary: item.summary || "",
            });
          }
        });
      });
    }

    function openWebhookModal() {
      if (!webhookBackdrop || !currentUser) return;
      webhookBackdrop.classList.remove("hidden");
      syncBodyScrollLock();
      loadIntegrationsConfig();
    }

    function closeWebhookModal() {
      if (!webhookBackdrop) return;
      webhookBackdrop.classList.add("hidden");
      syncBodyScrollLock();
    }

    function renderIntegrationsModal(cfg) {
      integrationsCache = cfg;
      const origin = cfg.origin || window.location.origin;
      const whTok = cfg.webhookToken || "";
      const calTok = cfg.calendarToken || "";
      document.getElementById("whEmbyUrlInput").value = origin + "/api/webhooks/emby/" + whTok;
      document.getElementById("whJellyfinUrlInput").value = origin + "/api/webhooks/jellyfin/" + whTok;
      document.getElementById("whPlexUrlInput").value = origin + "/api/webhooks/plex/" + whTok;
      document.getElementById("whIcsUrlInput").value = origin + "/api/calendar/" + calTok + ".ics";
      const mcpInput = document.getElementById("whMcpUrlInput");
      const apiTokInput = document.getElementById("whApiTokenInput");
      if (mcpInput) mcpInput.value = origin + "/mcp";
      if (apiTokInput) apiTokInput.value = cfg.apiToken || "";
      document.getElementById("webhookAutoAddChk").checked = Boolean(cfg.autoAddUnknown);
      const logsEl = document.getElementById("webhookLogsList");
      const logs = Array.isArray(cfg.webhookLogs) ? cfg.webhookLogs : [];
      if (logs.length === 0) {
        logsEl.innerHTML = '<div style="color:var(--muted);text-align:center;padding:8px 0;">暂无自动打卡记录</div>';
      } else {
        logsEl.innerHTML = logs.map((l) => {
          const ep = l.episode ? " 第" + l.episode + "集" : "";
          const t = String(l.at || "").replace("T", " ").slice(0, 16);
          return '<div class="wh-log-row"><span><strong>[' + escapeHtml(l.provider || "webhook") + "]</strong> " +
            escapeHtml(l.title || "") + escapeHtml(ep) + " · " + escapeHtml(l.action || "") +
            '</span><span style="color:var(--muted);flex-shrink:0;">' + escapeHtml(t) + "</span></div>";
        }).join("");
      }
    }

    async function loadIntegrationsConfig() {
      try {
        const cfg = await api("/api/integrations");
        renderIntegrationsModal(cfg);
      } catch (err) {
        showToast(err.message || "读取集成配置失败");
      }
    }

    document.getElementById("calendarQuickBtn")?.addEventListener("click", openCalendarModal);
    document.getElementById("openCalendarBtn")?.addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      openCalendarModal();
    });
    document.getElementById("closeCalendarX")?.addEventListener("click", closeCalendarModal);
    calendarBackdrop?.addEventListener("click", (e) => {
      if (e.target === calendarBackdrop) closeCalendarModal();
    });
    document.getElementById("calendarOnlyMineBtn")?.addEventListener("click", () => {
      calendarOnlyMine = !calendarOnlyMine;
      renderBroadcastCalendar();
    });
    document.getElementById("copyIcsBtn")?.addEventListener("click", async () => {
      const url = calendarCacheData?.calendarUrl;
      if (!url) return;
      try {
        await navigator.clipboard.writeText(url);
        showToast("已复制 .ics 日历订阅地址");
      } catch {
        showToast(url);
      }
    });

    document.getElementById("openWebhookBtn")?.addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      openWebhookModal();
    });
    document.getElementById("closeWebhookX")?.addEventListener("click", closeWebhookModal);
    webhookBackdrop?.addEventListener("click", (e) => {
      if (e.target === webhookBackdrop) closeWebhookModal();
    });
    webhookBackdrop?.querySelectorAll(".wh-copy-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const inp = document.getElementById(btn.dataset.copyTarget);
        if (!inp || !inp.value) return;
        try {
          await navigator.clipboard.writeText(inp.value);
          showToast("已复制到剪贴板");
        } catch {
          inp.select();
          document.execCommand("copy");
          showToast("已复制");
        }
      });
    });
    document.getElementById("webhookAutoAddChk")?.addEventListener("change", async (e) => {
      try {
        const cfg = await api("/api/integrations", {
          method: "PATCH",
          body: JSON.stringify({ autoAddUnknown: e.target.checked }),
        });
        renderIntegrationsModal(cfg);
        showToast("设置已保存");
      } catch (err) {
        showToast(err.message);
      }
    });
    document.getElementById("testWebhookBtn")?.addEventListener("click", async () => {
      if (!integrationsCache?.webhookToken) return;
      const btn = document.getElementById("testWebhookBtn");
      btn.disabled = true;
      try {
        const res = await api("/api/webhooks/emby/" + integrationsCache.webhookToken, {
          method: "POST",
          body: JSON.stringify({ Event: "system.notificationtest", Title: "连通性测试" }),
        });
        showToast(res.message || "Webhook 连通性测试通过");
        await loadIntegrationsConfig();
      } catch (err) {
        showToast(err.message || "测试失败");
      } finally {
        btn.disabled = false;
      }
    });
    document.getElementById("rotateWebhookBtn")?.addEventListener("click", async () => {
      if (!confirm("重置后旧 Emby/Jellyfin/Plex Webhook 地址将立即失效，确定继续？")) return;
      try {
        const cfg = await api("/api/integrations/rotate", {
          method: "POST",
          body: JSON.stringify({ target: "webhook" }),
        });
        renderIntegrationsModal(cfg);
        showToast("已生成新的 Webhook 密钥");
      } catch (err) {
        showToast(err.message);
      }
    });
    document.getElementById("rotateIcsBtn")?.addEventListener("click", async () => {
      if (!confirm("重置后旧日历订阅链接将失效，需在日历软件重新订阅，确定继续？")) return;
      try {
        const cfg = await api("/api/integrations/rotate", {
          method: "POST",
          body: JSON.stringify({ target: "calendar" }),
        });
        renderIntegrationsModal(cfg);
        showToast("已重置 .ics 订阅链接");
      } catch (err) {
        showToast(err.message);
      }
    });
    document.getElementById("rotateApiTokenBtn")?.addEventListener("click", async () => {
      if (!confirm("重置后旧 REST API / MCP Token 将立即失效，确定继续？")) return;
      try {
        const cfg = await api("/api/integrations/rotate", {
          method: "POST",
          body: JSON.stringify({ target: "api" }),
        });
        renderIntegrationsModal(cfg);
        showToast("已重置 API / MCP Token");
      } catch (err) {
        showToast(err.message);
      }
    });
    document.getElementById("whMcpSnippetBtn")?.addEventListener("click", async () => {
      if (!integrationsCache) return;
      const origin = integrationsCache.origin || window.location.origin;
      const snippet = JSON.stringify({
        mcpServers: {
          "anime-tracker": {
            url: origin + "/mcp",
            headers: {
              Authorization: "Bearer " + (integrationsCache.apiToken || ""),
            },
          },
        },
      }, null, 2);
      try {
        await navigator.clipboard.writeText(snippet);
        showToast("已复制 MCP 配置 JSON");
      } catch {
        showToast("复制失败，请手动复制 Token");
      }
    });
    document.getElementById("closeBgmSyncX").addEventListener("click", closeBgmSyncModal);
    document.getElementById("cancelBgmSyncBtn").addEventListener("click", closeBgmSyncModal);
    bgmSyncBackdrop.addEventListener("click", (e) => {
      if (e.target === bgmSyncBackdrop) closeBgmSyncModal();
    });
    document.getElementById("bgmSyncForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const username = document.getElementById("bgmSyncUserInput").value.trim();
      const token = document.getElementById("bgmSyncTokenInput").value.trim();
      const subjectTypes = [];
      if (document.getElementById("bgmSyncAnimeChk").checked) subjectTypes.push(2);
      if (document.getElementById("bgmSyncRealChk").checked) subjectTypes.push(6);
      const includeDropped = document.getElementById("bgmSyncDropChk").checked;
      const mode = document.getElementById("bgmSyncModeSelect").value || "merge";
      const submitBtn = document.getElementById("bgmSyncSubmitBtn");
      const resultBox = document.getElementById("bgmSyncResult");
      if (!username) return;
      if (subjectTypes.length === 0) {
        resultBox.textContent = "请至少选择一种同步类型（动画或三次元影视）";
        resultBox.classList.add("is-error");
        resultBox.classList.remove("hidden");
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = "同步中...";
      resultBox.classList.add("hidden");
      resultBox.classList.remove("is-error");
      try {
        try { localStorage.setItem("anime_bgm_sync_user", username); } catch {}
        const data = await api("/api/anime/sync-bangumi", {
          method: "POST",
          body: JSON.stringify({ username, token, subjectTypes, includeDropped, mode }),
        });
        allItems = data.items || allItems;
        markRankingsDirty();
        render();
        const s = data.summary || {};
        resultBox.textContent =
          "同步完成：拉取 " + (s.fetched || 0) + " 条（远端共 " + (s.totalRemote || s.fetched || 0) + " 条），" +
          "新增 " + (s.added || 0) + " 条，更新 " + (s.updated || 0) + " 条，跳过 " + (s.skipped || 0) + " 条" +
          (s.skippedLimit ? "（超出单账号上限未导入 " + s.skippedLimit + " 条）" : "") +
          (s.truncated ? "（单次最多分页拉取 600 条）" : "");
        resultBox.classList.remove("hidden");
        showToast("Bangumi 同步完成：新增 " + (s.added || 0) + " 条，更新 " + (s.updated || 0) + " 条");
      } catch (err) {
        resultBox.textContent = err.message || "同步失败";
        resultBox.classList.add("is-error");
        resultBox.classList.remove("hidden");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "开始同步";
      }
    });

    let deferredInstallPrompt = null;
    const installAppBtn = document.getElementById("installAppBtn");
    const isIosSafari = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    const isStandaloneMode =
      window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if (installAppBtn && isIosSafari && !isStandaloneMode) {
      installAppBtn.classList.remove("hidden");
    }
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (installAppBtn) installAppBtn.classList.remove("hidden");
    });
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      if (installAppBtn) installAppBtn.classList.add("hidden");
      showToast("已安装到桌面 App");
    });
    if (installAppBtn) {
      installAppBtn.addEventListener("click", async () => {
        moreMenu.classList.add("hidden");
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          try { await deferredInstallPrompt.userChoice; } catch {}
          deferredInstallPrompt = null;
          installAppBtn.classList.add("hidden");
        } else if (isIosSafari) {
          showToast("在 Safari 底部点「分享」→「添加到主屏幕」即可安装");
        }
      });
    }
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      });
    }

    document.getElementById("exportMdBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      exportMarkdown();
    });
    document.getElementById("exportCsvBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      exportCsv();
    });
    document.getElementById("importCsvBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      document.getElementById("importCsvInput").click();
    });
    document.getElementById("importCsvInput").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const rows = parseCsvText(text);
        const items = mapCsvRowsToItems(rows);
        if (items.length === 0) throw new Error("CSV 中未解析到有效影视/动漫条目");
        const data = await api("/api/anime/import", {
          method: "POST",
          body: JSON.stringify({ items, mode: "merge" }),
        });
        allItems = data.items || [];
        markRankingsDirty();
        render();
        const s = data.summary || {};
        showToast("CSV 合并导入完成：新增 " + (s.added ?? items.length) + " 条，更新 " + (s.updated ?? 0) + " 条");
      } catch (err) {
        showToast(err.message);
      } finally {
        e.target.value = "";
      }
    });
    document.getElementById("exportJsonBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      downloadFile("media-tracker-backup.json", JSON.stringify(allItems, null, 2), "application/json;charset=utf-8");
      showToast("已导出 JSON 备份");
    });
    document.getElementById("importJsonBtn").addEventListener("click", () => {
      moreMenu.classList.add("hidden");
      document.getElementById("importFileInput").click();
    });
    document.getElementById("importFileInput").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const items = Array.isArray(parsed) ? parsed : parsed.items;
        if (!Array.isArray(items)) throw new Error("JSON 格式须为条目数组");
        if (!confirm("导入将覆盖当前云端列表（共 " + items.length + " 条），确定继续？")) return;
        const data = await api("/api/anime/import", {
          method: "POST",
          body: JSON.stringify({ items }),
        });
        if (!Array.isArray(data.items)) {
          throw new Error("导入响应格式异常");
        }
        allItems = data.items;
        markRankingsDirty();
        render();
        showToast("已成功导入 " + allItems.length + " 条记录");
      } catch (err) {
        showToast(err.message);
      } finally {
        e.target.value = "";
      }
    });
    document.getElementById("logoutBtn").addEventListener("click", async () => {
      moreMenu.classList.add("hidden");
      await fetch("/api/logout", { method: "POST" });
      currentUser = null;
      allItems = [];
      closeDetail();
      closeAdminModal();
      closeChangePwModal();
      closeBgmSyncModal();
      closeCalendarModal();
      closeWebhookModal();
      calendarCacheData = null;
      calendarOnlyMine = false;
      integrationsCache = null;
      syncAuthUI();
      // 退出后清空排行缓存，并离开受限频道
      rankingState.items = [];
      rankingState.activeUserCount = 0;
      rankingState.totalTitles = 0;
      rankingState.loaded = false;
      stopWebIptvPlayer();
      webIptvState.sources = [];
      webIptvState.activeId = "";
      webIptvState.loaded = false;
      webIptvState.channels = [];
      webIptvState.playlistCache.clear();
      if (activeChannel === "ranking" || activeChannel === "iptv") activeChannel = "anime";
      activeSubView = "discover";
      syncUrlHash();
      render();
      const st = discoverState[activeChannel];
      if (st && st.items.length === 0 && !st.loading) {
        loadDiscover(activeChannel, false, false);
      }
      showToast("已退出登录，当前为访客浏览模式");
    });
    /* ---------- 搜索历史下拉 ---------- */
    const SEARCH_HISTORY_LS = "anime_search_history_v1";

    function readSearchHistory() {
      try {
        const arr = JSON.parse(localStorage.getItem(SEARCH_HISTORY_LS) || "[]");
        return Array.isArray(arr) ? arr.filter((x) => typeof x === "string" && x.trim()) : [];
      } catch {
        return [];
      }
    }

    function writeSearchHistory(list) {
      try {
        localStorage.setItem(SEARCH_HISTORY_LS, JSON.stringify(list.slice(0, 12)));
      } catch {}
    }

    function addSearchHistory(query) {
      const q = String(query || "").trim();
      if (q.length < 2 || q.length > 60) return;
      const lower = q.toLowerCase();
      const next = [q, ...readSearchHistory().filter((x) => x.toLowerCase() !== lower)].slice(0, 12);
      writeSearchHistory(next);
    }

    function removeSearchHistory(query) {
      const lower = String(query || "").trim().toLowerCase();
      writeSearchHistory(readSearchHistory().filter((x) => x.toLowerCase() !== lower));
    }

    function clearSearchHistory() {
      try { localStorage.removeItem(SEARCH_HISTORY_LS); } catch {}
    }

    function attachSearchHistoryDropdown(inputEl, onApply) {
      if (!inputEl || !inputEl.parentElement) return;
      const dd = document.createElement("div");
      dd.className = "search-history-dd hidden";
      dd.setAttribute("role", "listbox");
      dd.setAttribute("aria-label", "搜索历史");
      dd.addEventListener("mousedown", (e) => e.preventDefault());
      inputEl.parentElement.appendChild(dd);

      let highlighted = -1;
      let currentMatches = [];

      const close = () => {
        highlighted = -1;
        dd.classList.add("hidden");
      };

      const renderDd = () => {
        const typed = inputEl.value.trim().toLowerCase();
        const all = readSearchHistory();
        currentMatches = typed ? all.filter((x) => x.toLowerCase().includes(typed)) : all;
        dd.innerHTML = "";
        if (currentMatches.length === 0) {
          close();
          return;
        }
        if (highlighted >= currentMatches.length) highlighted = currentMatches.length - 1;

        const head = document.createElement("div");
        head.className = "search-history-head";
        const label = document.createElement("span");
        label.textContent = "最近搜索";
        const clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "search-history-clear";
        clearBtn.textContent = "清空";
        clearBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          clearSearchHistory();
          close();
        });
        head.append(label, clearBtn);
        dd.appendChild(head);

        const list = document.createElement("div");
        list.className = "search-history-list";
        currentMatches.forEach((q, idx) => {
          const item = document.createElement("div");
          item.className = "search-history-item" + (idx === highlighted ? " active" : "");
          item.setAttribute("role", "option");

          const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("viewBox", "0 0 24 24");
          svg.setAttribute("fill", "none");
          svg.setAttribute("stroke", "currentColor");
          svg.setAttribute("stroke-width", "2");
          svg.setAttribute("class", "search-history-ico");
          svg.innerHTML = '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>';

          const textEl = document.createElement("span");
          textEl.className = "search-history-text";
          textEl.textContent = q;

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "search-history-del";
          delBtn.setAttribute("aria-label", "删除此记录");
          delBtn.textContent = "×";
          delBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            removeSearchHistory(q);
            highlighted = -1;
            renderDd();
          });

          item.addEventListener("click", () => {
            inputEl.value = q;
            addSearchHistory(q);
            close();
            if (typeof onApply === "function") onApply(q);
          });

          item.append(svg, textEl, delBtn);
          list.appendChild(item);
        });
        dd.appendChild(list);
        dd.classList.remove("hidden");
      };

      inputEl.addEventListener("focus", renderDd);
      inputEl.addEventListener("input", () => {
        highlighted = -1;
        if (document.activeElement === inputEl) renderDd();
      });
      inputEl.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          if (!dd.classList.contains("hidden")) {
            e.stopPropagation();
            close();
          }
          return;
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          if (dd.classList.contains("hidden")) {
            renderDd();
          }
          if (currentMatches.length === 0) return;
          e.preventDefault();
          if (e.key === "ArrowDown") {
            highlighted = highlighted < currentMatches.length - 1 ? highlighted + 1 : 0;
          } else {
            highlighted = highlighted > 0 ? highlighted - 1 : currentMatches.length - 1;
          }
          renderDd();
          return;
        }
        if (e.key === "Enter") {
          if (!dd.classList.contains("hidden") && highlighted >= 0 && currentMatches[highlighted]) {
            e.preventDefault();
            const q = currentMatches[highlighted];
            inputEl.value = q;
            addSearchHistory(q);
            close();
            if (typeof onApply === "function") onApply(q);
          } else {
            const q = inputEl.value.trim();
            if (q) addSearchHistory(q);
            close();
          }
        }
      });
      inputEl.addEventListener("blur", () => {
        const q = inputEl.value.trim();
        if (q) addSearchHistory(q);
        setTimeout(close, 120);
      });
    }

    searchInput.addEventListener("input", debounce(renderLibrary, 120));
    attachSearchHistoryDropdown(searchInput, () => renderLibrary());
    attachSearchHistoryDropdown(discoverFilterInput, () => renderDiscoverPanel());
    attachSearchHistoryDropdown(rankingFilterInput, () => {
      renderSummary();
      renderRankingPanel();
    });
    sortSelect.addEventListener("change", renderLibrary);

    window.addEventListener("scroll", () => {
      backToTopBtn.classList.toggle("visible", window.scrollY > 360);
    }, { passive: true });
    backToTopBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    window.addEventListener("hashchange", () => {
      const route = parseHashRoute();
      if (!route) return;
      if (route.channel === "ranking") {
        switchChannel("ranking", true);
        return;
      }
      activeChannel = route.channel;
      activeStatus = "全部";
      activeTag = "";
      activeSubView = route.subView === "mine" && currentUser ? "mine" : (route.subView === "discover" ? "discover" : (!currentUser ? "discover" : (route.channel === "anime" ? "mine" : "discover")));
      render();
      if (activeSubView === "discover" && discoverState[activeChannel] && discoverState[activeChannel].items.length === 0 && !discoverState[activeChannel].loading) {
        loadDiscover(activeChannel, false, false);
      }
    });

    /* ==================== 观看历程 ==================== */
    let detailHistory = null;
    let detailHistorySeq = 0;

    async function loadDetailHistory(itemId) {
      if (!currentUser || !itemId) return;
      const seq = ++detailHistorySeq;
      const section = document.getElementById("detailHistorySection");
      const timeline = document.getElementById("detailHistoryTimeline");
      if (!section || !timeline) return;
      try {
        const data = await api("/api/anime/" + encodeURIComponent(itemId) + "/history");
        if (seq !== detailHistorySeq) return;
        detailHistory = data.history;
        renderDetailHistory(data.history);
      } catch {
        if (seq !== detailHistorySeq) return;
        section.classList.add("hidden");
      }
    }

    function renderDetailHistory(history) {
      const section = document.getElementById("detailHistorySection");
      const timeline = document.getElementById("detailHistoryTimeline");
      if (!section || !timeline) return;
      const rounds = (history.rounds || []).filter((r) => !r.voided);
      const events = history.events || [];
      if (!rounds.length && !events.length) { section.classList.add("hidden"); timeline.innerHTML = ""; return; }
      section.classList.remove("hidden");
      timeline.innerHTML = "";
      for (const r of rounds) {
        const card = document.createElement("div");
        card.className = "history-round" + (r.status === "已看完" ? " done" : "");
        if (r.voided) card.classList.add("history-round-voided");
        const num = document.createElement("div");
        num.className = "history-round-num";
        num.textContent = r.roundNumber;
        card.appendChild(num);
        const body = document.createElement("div");
        body.className = "history-round-body";
        const status = document.createElement("div");
        status.className = "history-round-status";
        status.textContent = r.status + (r.isCurrent ? "（当前）" : "");
        body.appendChild(status);
        const meta = document.createElement("div");
        meta.className = "history-round-meta";
        const parts = [];
        if (r.watchedEps || r.totalEps) parts.push("进度 " + (r.watchedEps || 0) + "/" + (r.totalEps || "?"));
        if (r.startedOn) parts.push("开始 " + r.startedOn);
        if (r.completedOn) parts.push("完成 " + r.completedOn);
        if (r.rating) parts.push("评分 " + r.rating);
        meta.textContent = parts.join(" · ");
        body.appendChild(meta);
        if (r.note) { const note = document.createElement("div"); note.className = "history-round-note"; note.textContent = r.note; body.appendChild(note); }
        if (r.voided) { const tag = document.createElement("span"); tag.className = "history-round-voided-tag"; tag.textContent = "已撤销"; body.appendChild(tag); }
        card.appendChild(body);
        timeline.appendChild(card);
      }
      const recent = [...events].reverse().slice(0, 20);
      for (const ev of recent) {
        const row = document.createElement("div");
        row.className = "history-event";
        const dot = document.createElement("div");
        dot.className = "history-event-dot";
        row.appendChild(dot);
        const action = document.createElement("span");
        action.className = "history-event-action";
        const labels = { transition: "进度更新", "start-rewatch": "开始重看", note: "随记", memory: "补录往事", undo: "撤销操作" };
        action.textContent = labels[ev.action] || ev.action;
        row.appendChild(action);
        if (ev.occurredOn) { const date = document.createElement("span"); date.className = "history-event-date"; date.textContent = " · " + ev.occurredOn; row.appendChild(date); }
        if (ev.note) { const note = document.createElement("span"); note.className = "history-event-note"; note.textContent = " · " + ev.note; row.appendChild(note); }
        timeline.appendChild(row);
      }
    }

    async function startRewatch(itemId) {
      if (!currentUser) { showToast("请先登录"); return; }
      try {
        const res = await api("/api/anime/" + encodeURIComponent(itemId) + "/history", { method: "POST", body: JSON.stringify({ action: "start-rewatch" }) });
        if (res && res.item) {
          const idx = allItems.findIndex((x) => x.id === res.item.id);
          if (idx !== -1) allItems[idx] = res.item;
          if (activeDetailMode === "saved" && activeDetailId === res.item.id) {
            renderSavedDetail(res.item);
          }
          markRankingsDirty();
        }
        showToast("已开始重看");
        await loadDetailHistory(itemId);
        render();
      } catch (err) { showToast(err.message || "操作失败"); }
    }

    async function addMemory(itemId) {
      const note = prompt("补录往事：填写日期和内容（格式：YYYY-MM-DD 内容）");
      if (!note) return;
      const parts = note.split(/\s+/);
      const date = parts[0] || "";
      const text = parts.slice(1).join(" ") || note;
      if (!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(date)) { showToast("日期格式应为 YYYY / YYYY-MM / YYYY-MM-DD"); return; }
      try {
        await api("/api/anime/" + encodeURIComponent(itemId) + "/history", { method: "POST", body: JSON.stringify({ action: "memory", occurredOn: date, note: text }) });
        showToast("已补录");
        await loadDetailHistory(itemId);
      } catch (err) { showToast(err.message || "补录失败"); }
    }

    /* ==================== 系列关系 ==================== */
    function openDiscoverByBgmId(bgmId, relItem = null) {
      const numId = Number(bgmId);
      if (!numId || numId <= 0) return;
      const subjectType = Number(relItem && relItem.subjectType) || 0;
      const isNonVideo = subjectType === 1 || subjectType === 3 || subjectType === 4;
      const mediaType = relItem && relItem.subjectType === 6 ? "movie" : "anime";
      const saved = !isNonVideo && currentUser ? findSavedMatch(numId, relItem?.title || "", mediaType) : null;
      if (saved) {
        openDetail(saved.id);
        return;
      }
      openDiscoverDetail({
        bgmId: numId,
        subjectType,
        source: "bgm",
        sourceId: String(numId),
        mediaType,
        title: (relItem && (relItem.title || relItem.originalTitle)) || ("#" + numId),
        originalTitle: (relItem && relItem.originalTitle) || "",
        cover: relItem && isSafeHttpUrl(relItem.cover) ? relItem.cover : "",
        score: relItem && relItem.score ? relItem.score : null,
        airDate: (relItem && relItem.airDate) || "",
        eps: (relItem && relItem.eps) || 0,
      });
    }

    function openDiscoverByTmdbItem(relItem) {
      const tmdbId = Number(relItem?.tmdbId || relItem?.id);
      if (!tmdbId || tmdbId <= 0 || relItem?.isSeason) return;
      const tmdbType = relItem.tmdbType === "movie" ? "movie" : "tv";
      const mediaType = tmdbType === "movie" ? "movie" : "tv";
      const saved = currentUser ? findSavedMatch(null, relItem.title || "", mediaType, tmdbId) : null;
      if (saved) {
        openDetail(saved.id);
        return;
      }
      openDiscoverDetail({
        source: "tmdb",
        sourceId: "tmdb:" + tmdbType + ":" + tmdbId,
        tmdbId,
        tmdbType,
        tmdbScore: relItem.score || null,
        mediaType,
        title: relItem.title || relItem.originalTitle || ("TMDB #" + tmdbId),
        originalTitle: relItem.originalTitle || "",
        cover: isSafeHttpUrl(relItem.cover) ? relItem.cover : "",
        score: relItem.score || null,
        airDate: relItem.airDate || "",
        eps: relItem.eps || (tmdbType === "movie" ? 1 : 0),
      });
    }

    function openDiscoverByVodItem(relItem) {
      const sourceId = String(relItem?.sourceId || relItem?.id || "");
      if (!sourceId || relItem?.isCurrent) return;
      const saved = currentUser ? findSavedMatch(null, relItem.title || "", "short", null) : null;
      if (saved) {
        openDetail(saved.id);
        return;
      }
      openDiscoverDetail({
        source: "vod",
        sourceId,
        mediaType: "short",
        title: relItem.title || "未知短剧",
        originalTitle: relItem.originalTitle || "",
        cover: isSafeHttpUrl(relItem.cover) ? relItem.cover : "",
        score: relItem.score || null,
        airDate: relItem.airDate || "",
        eps: relItem.eps || 0,
        episodesCount: relItem.eps || 0,
        tags: Array.isArray(relItem.tags) ? relItem.tags : [],
        studio: relItem.studio || "",
        directors: relItem.directors || "",
        actors: relItem.actors || "",
        summary: relItem.summary || "",
        remarks: relItem.remarks || "",
      });
    }

    async function loadSeriesRelations(refOrBgmId, maybeTitle = "") {
      const ref =
        refOrBgmId && typeof refOrBgmId === "object"
          ? refOrBgmId
          : { bgmId: refOrBgmId, title: maybeTitle };
      const section = document.getElementById("detailSeriesSection");
      const body = document.getElementById("detailSeriesBody");
      if (!section || !body || (!ref.bgmId && !ref.tmdbId && !(ref.mediaType === "short" && ref.title))) return;
      const seq = ++detailSeriesSeq;
      section.classList.remove("hidden");
      body.innerHTML = '<div style="padding:12px;text-align:center;color:var(--muted);font-size:12px;">加载中...</div>';
      try {
        const qs = ref.bgmId
          ? "bgmId=" + encodeURIComponent(ref.bgmId) + "&title=" + encodeURIComponent(ref.title || "")
          : ref.tmdbId
            ? "tmdbId=" +
              encodeURIComponent(ref.tmdbId) +
              "&tmdbType=" +
              encodeURIComponent(ref.tmdbType || "tv") +
              "&title=" +
              encodeURIComponent(ref.title || "")
            : "mediaType=short&title=" +
              encodeURIComponent(ref.title || "") +
              (ref.sourceId ? "&sourceId=" + encodeURIComponent(ref.sourceId) : "");
        const data = await api("/api/series?" + qs);
        if (seq !== detailSeriesSeq) return;
        renderSeriesRelations(data);
      } catch (err) {
        if (seq !== detailSeriesSeq) return;
        const errMsg = escapeHtml(err.message || "未知错误");
        body.innerHTML =
          '<div style="padding:12px;text-align:center;color:var(--muted);font-size:12px;">' +
          '<div>系列关系加载失败：' + errMsg + "</div>" +
          '<button type="button" class="btn-ghost series-retry-btn" style="margin-top:8px;padding:4px 12px;font-size:12px;">重新加载</button>' +
          "</div>";
        body.querySelector(".series-retry-btn")?.addEventListener("click", () => loadSeriesRelations(ref));
      }
    }

    function renderSeriesRelations(data) {
      const body = document.getElementById("detailSeriesBody");
      if (!body) return;
      const rawRels = Array.isArray(data?.relations) ? data.relations : [];
      const extractedSeasons = rawRels
        .filter((x) => x && x.isSeason)
        .sort((a, b) => {
          const sa = Number(a.seasonNumber || 0);
          const sb = Number(b.seasonNumber || 0);
          if (sa === 0 && sb !== 0) return 1;
          if (sb === 0 && sa !== 0) return -1;
          return sa - sb;
        });
      detailSeasonsList = extractedSeasons;
      renderPlayerSeasonsBar();
      if (!data.hasRelations) {
        const name = data.subjectTitle || data.subjectName || "";
        const nameHtml = name
          ? '<strong style="color:var(--text);font-weight:650;">《' + escapeHtml(name) + "》</strong> "
          : "该条目";
        if (data.source === "vod") {
          body.innerHTML =
            '<div class="series-empty">' +
            '<div class="series-empty-icon">🔗</div>' +
            '<div class="series-empty-title">暂未检索到 ' + nameHtml + "的其他分季</div>" +
            '<div class="series-empty-desc">各大采集源暂未收录该短剧的前后季或系列合集。</div>' +
            "</div>";
          return;
        }
        if (data.source === "tmdb" && data.tmdbId) {
          const safeTmdbId = Number(data.tmdbId) || 0;
          const safeKind = data.tmdbType === "movie" ? "movie" : "tv";
          body.innerHTML =
            '<div class="series-empty">' +
            '<div class="series-empty-icon">🔗</div>' +
            '<div class="series-empty-title">未找到 ' + nameHtml + "的系列合集</div>" +
            '<div class="series-empty-desc">TMDB 条目 <span style="font-family:monospace;color:var(--text);">#' + safeTmdbId + "</span> 暂无系列合集或分季信息。</div>" +
            '<a class="series-empty-link" href="https://www.themoviedb.org/' + safeKind + "/" + safeTmdbId + '" target="_blank" rel="noopener noreferrer">在 TMDB 上查看该条目 ↗</a>' +
            "</div>";
          return;
        }
        const safeBgmId = Number(data.bgmId) || 0;
        body.innerHTML =
          '<div class="series-empty">' +
          '<div class="series-empty-icon">🔗</div>' +
          '<div class="series-empty-title">未找到 ' + nameHtml + "的系列关系</div>" +
          '<div class="series-empty-desc">Bangumi 条目 <span style="font-family:monospace;color:var(--text);">#' + safeBgmId + "</span> 的关联作品列表为空。<br>可能是独立作品，或 Bangumi 尚未收录其续作/前作/外传信息。</div>" +
          '<a class="series-empty-link" href="https://bgm.tv/subject/' + safeBgmId + '" target="_blank" rel="noopener noreferrer">在 Bangumi 上查看该条目 ↗</a>' +
          "</div>";
        return;
      }
      const groups = data.groups || {};
      const order = Array.isArray(data.groupOrder) && data.groupOrder.length
        ? data.groupOrder
        : Object.keys(groups);
      const relationColor = {
        "前传": "#8b5cf6", "续集": "#3b82f6", "番外篇": "#10b981", "衍生": "#f59e0b",
        "系列合集": "#0d9488", "分季列表": "#6366f1", "同系列衍生": "#f59e0b",
        "书籍": "#0ea5e9", "片头曲": "#ec4899", "片尾曲": "#f43f5e", "其他": "#6b7280",
      };
      const typeIcon = { 1: "📖", 2: "📺", 3: "🎵", 4: "🎮", 6: "🎬" };
      const itemMap = new Map();
      let html = "";
      if (data.indirectCount > 0) {
        html += '<div class="series-indirect-tip">已额外追溯跨季关系，补全 ' + Number(data.indirectCount) + " 条间接关联</div>";
      }
      for (const rel of order) {
        const items = groups[rel];
        if (!items || !items.length) continue;
        const color = relationColor[rel] || "#6b7280";
        html += '<div class="series-group">';
        html += '<div class="series-group-title"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + color + ';margin-right:6px;"></span>' + escapeHtml(rel) + "（" + items.length + "）</div>";
        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx];
          const itemKey = String(
            item.source === "vod"
              ? "vod_" + idx + "_" + (item.sourceId || item.id || idx)
              : item.source === "tmdb"
                ? "tmdb_" + idx + "_" + (item.id || item.tmdbId || 0)
                : Number(item.id) || 0
          );
          itemMap.set(itemKey, item);
          const safeCover = isSafeHttpUrl(item.cover) ? escapeHtml(toDisplayCover(item.cover)) : "";
          const coverHtml = safeCover
            ? '<div class="series-item-cover"><img src="' + safeCover + '" alt="" referrerpolicy="no-referrer" loading="lazy" class="series-cover-img"></div>'
            : '<div class="series-item-cover series-item-cover-empty">' + (item.source === "vod" ? "📱" : (typeIcon[item.subjectType] || "📄")) + "</div>";
          const metaParts = [];
          if (item.seasonLabel) metaParts.push('<span class="series-season-pill">' + escapeHtml(item.seasonLabel) + "</span>");
          if (item.score) metaParts.push('<span class="series-item-score">★ ' + escapeHtml(item.score) + "</span>");
          if (item.airDate) metaParts.push('<span class="series-item-date">' + escapeHtml(item.airDate) + "</span>");
          if (item.eps) metaParts.push('<span class="series-item-eps">' + Number(item.eps) + " 集</span>");
          if (item.sourceName) metaParts.push('<span>' + escapeHtml(item.sourceName) + "</span>");
          if (item.source !== "vod" && item.subjectType !== 2 && !item.isSeason) {
            metaParts.push('<span class="series-item-kind">' + (typeIcon[item.subjectType] || "") + " " + ({ 1: "书籍", 3: "音乐", 4: "游戏", 6: "三次元" }[item.subjectType] || "其他") + "</span>");
          }
          const itemClass =
            "series-item" +
            (item.indirect ? " series-item-indirect" : "") +
            (item.isSeason ? " series-item-season" : "") +
            (item.isCurrent ? " is-current" : "");
          html += '<div class="' + itemClass + '" data-rel-key="' + escapeHtml(itemKey) + '">';
          html += coverHtml;
          html += '<div class="series-item-info">';
          html += '<div class="series-item-title">' + escapeHtml(item.title || item.originalTitle || "未知") + "</div>";
          if (item.originalTitle && item.originalTitle !== item.title) {
            html += '<div class="series-item-orig">' + escapeHtml(item.originalTitle) + "</div>";
          }
          if (metaParts.length) html += '<div class="series-item-meta">' + metaParts.join("") + "</div>";
          html += "</div>";
          if (item.isCurrent) html += '<span class="series-item-current-tag">当前</span>';
          if (item.indirect) html += '<span class="series-item-indirect-tag">间接</span>';
          if (item.isSeason) html += '<span class="series-item-arrow" aria-hidden="true">▶</span>';
          else if (!item.isCurrent) html += '<span class="series-item-arrow" aria-hidden="true">›</span>';
          html += "</div>";
        }
        html += "</div>";
      }
      if (!html) html = '<div style="padding:12px;text-align:center;color:var(--muted);font-size:12px;">暂无系列关系</div>';
      body.innerHTML = html;
      body.querySelectorAll(".series-item").forEach((el) => {
        el.addEventListener("click", () => {
          const relItem = itemMap.get(el.dataset.relKey || "");
          if (!relItem || relItem.isCurrent) return;
          if (relItem.isSeason) {
            selectAndPlaySeason(relItem);
            return;
          }
          if (relItem.source === "vod") {
            openDiscoverByVodItem(relItem);
          } else if (relItem.source === "tmdb") {
            openDiscoverByTmdbItem(relItem);
          } else if (relItem.id) {
            openDiscoverByBgmId(Number(relItem.id), relItem);
          }
        });
      });
      body.querySelectorAll(".series-cover-img").forEach((img) => {
        img.addEventListener("error", () => { img.parentElement.style.display = "none"; });
      });
    }

    /* ==================== 年度回顾 ==================== */
    function openAnnualReview(year) {
      const overlay = document.getElementById("annualReviewBackdrop");
      if (!overlay) return;
      const sel = document.getElementById("annualReviewYear");
      const y = year || (sel && Number(sel.value)) || new Date().getFullYear();
      if (sel) sel.value = String(y);
      overlay.dataset.year = y;
      overlay.classList.remove("hidden");
      syncBodyScrollLock();
      loadAnnualReview(y);
    }

    function closeAnnualReview() {
      const overlay = document.getElementById("annualReviewBackdrop");
      if (overlay) overlay.classList.add("hidden");
      syncBodyScrollLock();
    }

    let activeReviewTab = "stats";
    let reviewCache = { year: null, review: null, stats: null, watchStats: null, portrait: null };

    document.getElementById("reviewTabs")?.querySelectorAll(".review-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeReviewTab = btn.dataset.reviewTab || "stats";
        document.getElementById("reviewTabs").querySelectorAll(".review-tab-btn").forEach((b) => {
          b.classList.toggle("active", (b.dataset.reviewTab || "stats") === activeReviewTab);
        });
        renderActiveReviewTab();
      });
    });

    async function loadAnnualReview(year) {
      const body = document.getElementById("annualReviewBody");
      if (!body) return;
      body.innerHTML = '<div class="review-empty">加载统计数据中...</div>';
      try {
        const [revData, statsData, watchData] = await Promise.all([
          api("/api/watch-review?year=" + encodeURIComponent(year)),
          api("/api/stats?year=" + encodeURIComponent(year)),
          api("/api/watch-stats").catch(() => null),
        ]);
        reviewCache.year = year;
        reviewCache.review = revData;
        reviewCache.stats = statsData;
        reviewCache.watchStats = watchData;
        renderActiveReviewTab();
      } catch (err) {
        body.innerHTML = '<div class="review-empty">' + escapeHtml(err.message || "加载失败") + "</div>";
      }
    }

    function formatWatchDurationZh(sec) {
      const s = Math.max(0, Math.round(Number(sec) || 0));
      if (s < 60) return s + "秒";
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      if (h > 0) return h + "小时" + (m > 0 ? m + "分" : "");
      return m + "分钟";
    }

    function renderActiveReviewTab() {
      if (activeReviewTab === "ai") return renderAiPortraitTab();
      if (activeReviewTab === "collage") return renderPosterCollageTab();
      return renderAnnualReview(reviewCache.review, reviewCache.stats, reviewCache.watchStats);
    }

    function renderAnnualReview(data, stats, watchStats) {
      const body = document.getElementById("annualReviewBody");
      if (!body || !data) return;
      const s = data.summary;
      const ov = stats?.overview || {};
      const mt = stats?.byMediaType || {};
      const maxFacts = Math.max(1, ...data.months.map((m) => m.facts));
      const cards = [
        { val: ov.totalWorks ?? s.works, label: "片单总数" },
        { val: ov.completed ?? s.completedRounds, label: "已看完" },
        { val: ov.totalEpisodes ?? 0, label: "已看集数" },
        { val: (ov.estimatedHours ?? 0) + "h", label: "估算时长" },
        { val: ov.avgRating ?? s.avgRating ?? "—", label: "评分均分" },
      ];
      let html = "";
      if (watchStats && Array.isArray(watchStats.last7Days)) {
        const maxDay = Math.max(60, ...watchStats.last7Days.map((d) => Number(d.seconds) || 0));
        html += '<div class="watch-activity-card">';
        html += '<div class="watch-activity-head">';
        html += '<span>近期观影时长 · 今日 ' + escapeHtml(formatWatchDurationZh(watchStats.todaySeconds)) + ' · 近 7 天 ' + escapeHtml(formatWatchDurationZh(watchStats.weekSeconds)) + '</span>';
        html += '<span style="color:var(--accent,#17cf97)">连续 ' + escapeHtml(String(watchStats.streakDays || 0)) + ' 天</span>';
        html += '</div>';
        html += '<div class="watch-activity-bars">';
        for (const day of watchStats.last7Days) {
          const pct = Math.max(6, Math.round(((Number(day.seconds) || 0) / maxDay) * 100));
          html += '<div class="watch-bar-col" title="' + escapeHtml(day.date + "：" + formatWatchDurationZh(day.seconds)) + '">';
          html += '<div class="watch-bar-fill" style="height:' + (day.seconds > 0 ? pct : 6) + '%;opacity:' + (day.seconds > 0 ? 1 : 0.25) + '"></div>';
          html += '<div class="watch-bar-lbl">' + escapeHtml(day.label) + '</div>';
          html += '</div>';
        }
        html += '</div></div>';
      }
      html += '<div class="review-summary-grid">';
      for (const c of cards) {
        html += '<div class="review-stat-card"><div class="review-stat-val">' + escapeHtml(String(c.val)) + '</div><div class="review-stat-label">' + escapeHtml(c.label) + '</div></div>';
      }
      html += "</div>";

      if (stats?.ratingHistogram) {
        const maxCnt = Math.max(1, ...stats.ratingHistogram.map((b) => b.count));
        html += '<div class="field-label" style="margin-bottom:6px;">评分分布 (1-10 ★ · 动漫 ' + (mt.anime || 0) + " / 电影 " + (mt.movie || 0) + " / 剧集 " + (mt.tv || 0) + (mt.short ? " / 短剧 " + mt.short : "") + ")</div>";
        html += '<div class="stats-hist">';
        for (const b of stats.ratingHistogram) {
          const hPct = b.count > 0 ? Math.max(12, Math.round((b.count / maxCnt) * 72)) : 3;
          html += '<div class="stats-hist-col"><span class="stats-hist-cnt">' + (b.count || "") + '</span><div class="stats-hist-bar" style="height:' + hPct + 'px"></div><span class="stats-hist-lbl">' + b.score + "</span></div>";
        }
        html += "</div>";
      }

      if (Array.isArray(stats?.topTags) && stats.topTags.length > 0) {
        html += '<div class="field-label" style="margin-bottom:6px;">高频偏好标签</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px;">';
        for (const tg of stats.topTags) {
          html += '<span class="tag">' + escapeHtml(tg.tag) + " (" + tg.count + ")</span>";
        }
        html += "</div>";
      }

      html += '<div class="field-label" style="margin-bottom:6px;">' + escapeHtml(String(data.year)) + " 年月度动态</div>";
      html += '<div class="review-months">';
      for (const m of data.months) {
        const pct = maxFacts > 0 ? Math.round((m.facts / maxFacts) * 100) : 0;
        html += '<div class="review-month"><div class="review-month-label">' + m.month.split("-")[1] + "月</div><div class='review-month-val'>" + m.facts + '</div><div class="review-month-bar"><div class="review-month-bar-fill" style="width:' + pct + '%"></div></div></div>';
      }
      html += "</div>";
      if (data.monthUnknown && data.monthUnknown.facts > 0) {
        html += '<div style="font-size:12px;color:var(--muted);padding:10px 0;">另有 ' + data.monthUnknown.facts + " 条记录只有年份精度，未分配到具体月份。</div>";
      }
      body.innerHTML = html;
    }

    function renderAiPortraitTab() {
      const body = document.getElementById("annualReviewBody");
      if (!body) return;
      const p = reviewCache.portrait;
      const qLabel = reviewCache.stats?.quadrant?.label || "多元杂食派";
      let html = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap;">' +
        '<span class="tag">四象限：' + escapeHtml(qLabel) + "</span>" +
        '<button type="button" id="genPortraitBtn" class="primary">' + (p ? "刷新 AI 画像" : "生成 AI 口味画像") + "</button></div>";
      if (p) {
        const recs = Array.isArray(p.recommendations) ? p.recommendations : [];
        const recsHtml = recs.length
          ? recs.map((r, idx) => {
              const meta = getMediaTypeMeta(r.mediaType);
              const mtLabel = meta.shortLabel;
              const fallbackIcon = meta.icon;
              const coverSrc = isSafeHttpUrl(r.cover) ? toDisplayCover(r.cover) : "";
              const coverHtml = coverSrc
                ? '<div class="portrait-rec-cover"><img src="' + escapeHtml(coverSrc) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></div>'
                : '<div class="portrait-rec-cover">' + fallbackIcon + "</div>";
              const metaParts = ['<span class="portrait-rec-kind">' + mtLabel + "</span>"];
              if (r.score) metaParts.push('<span class="portrait-rec-score">★ ' + escapeHtml(r.score) + "</span>");
              if (r.airDate) metaParts.push("<span>" + escapeHtml(String(r.airDate).slice(0, 4)) + "</span>");
              return '<button type="button" class="portrait-rec-item" data-rec-idx="' + idx + '">' +
                coverHtml +
                '<div class="portrait-rec-body">' +
                '<div class="portrait-rec-head"><div class="portrait-rec-title">' + escapeHtml(r.title) + "</div></div>" +
                '<div class="portrait-rec-meta">' + metaParts.join("") + "</div>" +
                (r.reason ? '<div class="portrait-rec-reason">' + escapeHtml(r.reason) + "</div>" : "") +
                "</div></button>";
            }).join("")
          : '<div class="review-empty" style="padding:14px 8px;">暂无匹配的推荐作品，请点击右上角刷新试试</div>';

        html += '<div class="portrait-card"><div class="portrait-head"><div class="portrait-title">' + escapeHtml(p.personaTitle) +
          '</div><span class="portrait-badge">' + escapeHtml(p.personaBadge) + (p.source === "workers-ai" ? " · Workers AI" : " · 本地分析") + "</span></div>" +
          '<div class="portrait-summary">' + escapeHtml(p.summary) + "</div>" +
          '<div style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--muted);">' +
          (p.highlights || []).map((h) => "<div>• " + escapeHtml(h) + "</div>").join("") +
          "</div>" +
          '<div class="field-label" style="margin-top:4px;">为你推荐的影视与番剧（点击查看详情）</div><div class="portrait-recs">' +
          recsHtml +
          "</div></div>";
      } else {
        html += '<div class="review-empty">点击上方「生成 AI 口味画像」，基于你的高分片单与标签生成专属二次元/影视品味报告。</div>';
      }
      body.innerHTML = html;
      document.getElementById("genPortraitBtn")?.addEventListener("click", async () => {
        const btn = document.getElementById("genPortraitBtn");
        btn.disabled = true;
        btn.textContent = "AI 分析中...";
        try {
          const res = await api("/api/ai/portrait", {
            method: "POST",
            body: JSON.stringify({ year: reviewCache.year, force: Boolean(p) }),
          });
          reviewCache.portrait = res.portrait;
          renderAiPortraitTab();
        } catch (err) {
          showToast(err.message || "生成画像失败");
          btn.disabled = false;
          btn.textContent = "生成 AI 口味画像";
        }
      });
      body.querySelectorAll(".portrait-rec-item").forEach((el) => {
        el.addEventListener("click", () => {
          const recs = Array.isArray(p?.recommendations) ? p.recommendations : [];
          const r = recs[Number(el.dataset.recIdx)];
          if (!r) return;
          closeAnnualReview();
          if (r.tmdbId || r.bgmId) {
            const mt = r.mediaType === "movie" || r.mediaType === "tv" || r.mediaType === "short" ? r.mediaType : "anime";
            const saved = currentUser ? findSavedMatch(r.bgmId || null, r.title, mt, r.tmdbId || null) : null;
            if (saved) {
              openDetail(saved.id);
              return;
            }
            const tType = r.tmdbId ? (r.tmdbType === "movie" ? "movie" : "tv") : undefined;
            openDiscoverDetail({
              source: r.source || (r.tmdbId ? "tmdb" : "bgm"),
              sourceId: r.sourceId || (r.tmdbId ? "tmdb:" + tType + ":" + r.tmdbId : String(r.bgmId)),
              tmdbId: r.tmdbId || undefined,
              tmdbType: tType,
              bgmId: r.bgmId || undefined,
              mediaType: mt,
              title: r.title,
              originalTitle: r.originalTitle || "",
              cover: r.cover || "",
              score: r.score || null,
              airDate: r.airDate || "",
            });
            return;
          }
          openModal(null);
          const mtSel = document.getElementById("fMediaType");
          if (mtSel && (r.mediaType === "anime" || r.mediaType === "movie" || r.mediaType === "tv" || r.mediaType === "short")) {
            mtSel.value = r.mediaType;
          }
          const titleInp = document.getElementById("fTitle");
          if (titleInp) {
            titleInp.value = r.query || r.title || "";
            document.getElementById("bgmSearchBtn")?.click();
          }
        });
      });
    }

    async function renderPosterCollageTab() {
      const body = document.getElementById("annualReviewBody");
      if (!body) return;
      const items12 = reviewCache.stats?.posterGrid12 || [];
      const ov = reviewCache.stats?.overview || {};
      const year = reviewCache.year || new Date().getFullYear();
      if (items12.length === 0) {
        body.innerHTML = '<div class="review-empty">暂无带封面的条目，先去发现页或 Bangumi 同步几部作品吧。</div>';
        return;
      }
      body.innerHTML = '<div class="collage-wrap">' +
        '<canvas id="annualPosterCanvas" width="1200" height="1680"></canvas>' +
        '<div style="display:flex;gap:10px;align-items:center;"><button type="button" id="downloadPosterBtn" class="primary">下载 4×3 高清年度海报 (.png)</button></div>' +
        "</div>";

      const canvas = document.getElementById("annualPosterCanvas");
      const ctx = canvas.getContext("2d");
      const grad = ctx.createLinearGradient(0, 0, 1200, 1680);
      grad.addColorStop(0, "#0f172a");
      grad.addColorStop(0.55, "#1e1b4b");
      grad.addColorStop(1, "#090d16");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1200, 1680);

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 46px system-ui, -apple-system, sans-serif";
      ctx.fillText(year + " 年度云中TV观影图鉴", 60, 92);
      ctx.fillStyle = "#a5b4fc";
      ctx.font = "600 22px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        "片单 " + (ov.totalWorks || items12.length) + " 部 · 已看 " + (ov.totalEpisodes || 0) + " 集 · 约 " + (ov.estimatedHours || 0) + " 小时" + (ov.avgRating ? " · 均分 " + ov.avgRating + "★" : ""),
        60,
        136
      );

      const loadCover = (rawUrl) => new Promise((resolve) => {
        const srcUrl = toDisplayCover(rawUrl);
        if (!srcUrl) return resolve(null);
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = srcUrl;
      });
      const loadedImgs = await Promise.all(items12.map((it) => loadCover(it.cover)));

      const cols = 4;
      const cellW = 248;
      const cellH = 372;
      const gapX = 29;
      const gapY = 92;
      const startX = 60;
      const startY = 185;

      items12.forEach((it, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = startX + col * (cellW + gapX);
        const y = startY + row * (cellH + gapY);

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, y, cellW, cellH, 16);
        ctx.clip();
        const img = loadedImgs[idx];
        if (img) {
          ctx.drawImage(img, x, y, cellW, cellH);
        } else {
          ctx.fillStyle = "#312e81";
          ctx.fillRect(x, y, cellW, cellH);
        }
        ctx.restore();

        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, cellW, cellH, 16);
        ctx.stroke();

        if (it.rating) {
          ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
          ctx.beginPath();
          ctx.roundRect(x + cellW - 76, y + 10, 66, 30, 15);
          ctx.fill();
          ctx.fillStyle = "#fbbf24";
          ctx.font = "bold 18px system-ui, sans-serif";
          ctx.fillText("★ " + it.rating, x + cellW - 66, y + 31);
        }

        ctx.fillStyle = "#f1f5f9";
        ctx.font = "600 20px system-ui, -apple-system, sans-serif";
        const t = String(it.title || "");
        ctx.fillText(t.length > 11 ? t.slice(0, 10) + "…" : t, x + 2, y + cellH + 30);
        ctx.fillStyle = "#94a3b8";
        ctx.font = "500 16px system-ui, sans-serif";
        ctx.fillText(it.status || "", x + 2, y + cellH + 56);
      });

      ctx.fillStyle = "rgba(148, 163, 184, 0.65)";
      ctx.font = "500 18px system-ui, sans-serif";
      ctx.fillText("Generated by 云中TV (tv.1007.us.ci)", 60, 1635);

      document.getElementById("downloadPosterBtn")?.addEventListener("click", () => {
        try {
          const url = canvas.toDataURL("image/png");
          const a = document.createElement("a");
          a.href = url;
          a.download = "anime-tracker-" + year + "-poster.png";
          a.click();
          showToast("已保存年度 4×3 海报");
        } catch {
          showToast("导出图片失败，请确认海报均通过站内 /api/img 加载");
        }
      });
    }

    async function initApp() {
      initTheme();
      window.addEventListener(
        "scroll",
        () => document.body.classList.toggle("nav-scrolled", window.scrollY > 24),
        { passive: true }
      );
      const inviteParam = new URLSearchParams(window.location.search).get("invite") || "";
      const hashRoute = parseHashRoute();
      const boot = window.__BOOTSTRAP__ || null;
      if (boot) {
        window.__BOOTSTRAP__ = null;
        currentUser = boot.authenticated ? boot.user : null;
        registrationMode = boot.registrationMode || "invite";
        if (boot.rankings && Array.isArray(boot.rankings.items)) {
          rankingState.items = boot.rankings.items;
          rankingState.activeUserCount = Number(boot.rankings.activeUserCount || 0);
          rankingState.totalTitles = Number(boot.rankings.totalTitles || rankingState.items.length);
          rankingState.loaded = true;
        }
        syncAuthUI();

        if (currentUser) {
          allItems = Array.isArray(boot.items) ? boot.items : [];
        } else {
          allItems = [];
        }

        if (hashRoute) {
          activeChannel = hashRoute.channel;
          if (hashRoute.channel === "ranking") {
            activeSubView = "discover";
          } else if (hashRoute.subView === "mine" && currentUser) {
            activeSubView = "mine";
          } else if (hashRoute.subView === "discover") {
            activeSubView = "discover";
          } else {
            activeSubView = !currentUser ? "discover" : (hashRoute.channel === "anime" ? "mine" : "discover");
          }
        } else {
          activeChannel = "anime";
          activeSubView = currentUser ? "mine" : "discover";
        }

        const initAnime = boot.initialDiscover && boot.initialDiscover.anime_season;
        if (initAnime && Array.isArray(initAnime.items) && initAnime.items.length > 0) {
          const st = discoverState.anime;
          st.col = "anime_season";
          st.items = initAnime.items;
          st.total = Number(initAnime.total || initAnime.items.length);
          st.source = initAnime.source || (initAnime.items[0] && initAnime.items[0].source) || "";
          st.sourceNote = initAnime.sourceNote || "";
          setBoundedCache(discoverCache, "anime_season", {
            items: st.items.slice(),
            total: st.total,
            source: st.source,
            sourceNote: st.sourceNote,
            fetchedAt: Date.now(),
          }, 30);
        }

        showApp();
        render();
        syncUrlHash();

        if (activeChannel === "ranking") {
          if (currentUser && !rankingState.loaded && !rankingState.loading) {
            loadRankings(false);
          }
        } else if (activeChannel === "iptv") {
          if (currentUser && !webIptvState.loaded && !webIptvState.loading) {
            loadWebIptvSources(false);
          }
        } else if (activeSubView === "discover") {
          const st = discoverState[activeChannel];
          if (st && st.items.length === 0 && !st.loading) {
            loadDiscover(activeChannel, false, false);
          }
        }

        if (currentUser && allItems.some((x) => getItemMediaType(x) === "anime" && (!x.cover || !x.summary))) {
          enrichMissingInBackground();
        }
        if (!currentUser && inviteParam) {
          openAuthModal("register", inviteParam);
        }
        setTimeout(() => {
          if (currentUser) {
            loadBnsStatus();
            loadRemoteProgress().then(() => renderContinueWatching()).catch(() => {});
          }
          if (currentUser && !rankingState.loaded && !rankingState.loading) {
            loadRankings(false, true);
          }
        }, 450);
        return;
      }

      try {
        const res = await fetch("/api/me");
        const me = await res.json();
        currentUser = me.authenticated ? me.user : null;
        registrationMode = me.registrationMode || "invite";
      } catch {
        currentUser = null;
      }
      syncAuthUI();
      if (currentUser) {
        loadBnsStatus();
        loadRemoteProgress().then(() => renderContinueWatching()).catch(() => {});
        activeChannel = hashRoute ? hashRoute.channel : "anime";
        activeSubView = hashRoute && hashRoute.subView === "discover" ? "discover" : (activeChannel === "anime" ? "mine" : "discover");
        await loadList();
        syncUrlHash();
      } else {
        allItems = [];
        activeChannel = hashRoute ? hashRoute.channel : "anime";
        activeSubView = "discover";
        showApp();
        render();
        syncUrlHash();
        if (activeChannel !== "ranking") {
          loadDiscover(activeChannel, false, false);
        }
        if (inviteParam) {
          openAuthModal("register", inviteParam);
        }
      }
    }

    // ==================== 白鸟社动漫源预留登录与滑块拼图 ====================
    let bnsStatus = { connected: false, nickname: "", email: "", mode: "", updatedAt: 0 };
    let bnsTab = "password";
    let bnsCaptcha = null;
    let bnsTicket = "";
    let bnsOnLoginSuccess = null;

    function syncBnsUI() {
      const menuBadge = document.getElementById("bnsMenuBadge");
      if (menuBadge) {
        menuBadge.textContent = bnsStatus.connected ? (bnsStatus.nickname || "已登录") : "未登录";
        menuBadge.classList.toggle("ok", Boolean(bnsStatus.connected));
      }
      const playLoginBtn = document.getElementById("dplayerBnsLoginBtn");
      if (playLoginBtn) {
        playLoginBtn.textContent = bnsStatus.connected ? "白鸟社已连" : "白鸟社登录";
        playLoginBtn.classList.toggle("active", Boolean(bnsStatus.connected));
      }
      const card = document.getElementById("bnsConnectedBox");
      if (card) {
        card.classList.toggle("hidden", !bnsStatus.connected);
        if (bnsStatus.connected) {
          const nameEl = document.getElementById("bnsConnectedName");
          const metaEl = document.getElementById("bnsConnectedMeta");
          if (nameEl) nameEl.textContent = "已连接：" + (bnsStatus.nickname || "白鸟社读者");
          if (metaEl) {
            metaEl.textContent =
              (bnsStatus.email ? bnsStatus.email + " · " : "") +
              (bnsStatus.mode === "manual" ? "Token/Cookie 绑定" : "账号密码登录");
          }
        }
      }
    }

    async function loadBnsStatus() {
      if (!currentUser) {
        bnsStatus = { connected: false, nickname: "", email: "", mode: "", updatedAt: 0 };
        syncBnsUI();
        return;
      }
      try {
        const res = await api("/api/bainiaoshe/status");
        bnsStatus = {
          connected: Boolean(res && res.connected),
          nickname: (res && res.nickname) || "",
          email: (res && res.email) || "",
          mode: (res && res.mode) || "",
          updatedAt: Number((res && res.updatedAt) || 0),
        };
      } catch {
      }
      syncBnsUI();
    }

    function setBnsTab(tab) {
      bnsTab = tab === "manual" ? "manual" : "password";
      document.getElementById("bnsTabPassword")?.classList.toggle("active", bnsTab === "password");
      document.getElementById("bnsTabManual")?.classList.toggle("active", bnsTab === "manual");
      document.getElementById("bnsLoginForm")?.classList.toggle("hidden", bnsTab !== "password");
      document.getElementById("bnsManualForm")?.classList.toggle("hidden", bnsTab !== "manual");
    }

    function resetBnsSliderVisual() {
      bnsTicket = "";
      const track = document.getElementById("bnsSliderTrack");
      const thumb = document.getElementById("bnsSliderThumb");
      const fill = document.getElementById("bnsSliderFill");
      const hint = document.getElementById("bnsSliderHint");
      const piece = document.getElementById("bnsPuzzlePiece");
      if (track) track.classList.remove("verified");
      if (thumb) {
        thumb.style.left = "2px";
        thumb.textContent = "⇥";
      }
      if (fill) fill.style.width = "0px";
      if (hint) hint.textContent = "向右拖动滑块拼合";
      if (piece) piece.style.left = "0px";
    }

    async function loadBnsCaptcha() {
      const bg = document.getElementById("bnsPuzzleBg");
      const piece = document.getElementById("bnsPuzzlePiece");
      const loading = document.getElementById("bnsPuzzleLoading");
      resetBnsSliderVisual();
      bnsCaptcha = null;
      if (bg) bg.classList.add("hidden");
      if (piece) piece.classList.add("hidden");
      if (loading) {
        loading.textContent = "正在加载白鸟社拼图…";
        loading.classList.remove("hidden");
      }
      try {
        const cap = await api("/api/bainiaoshe/captcha");
        bnsCaptcha = cap;
        if (bg && cap.bgImg) {
          bg.src = cap.bgImg;
          bg.classList.remove("hidden");
        }
        if (piece && cap.pieceImg) {
          piece.src = cap.pieceImg;
          piece.classList.remove("hidden");
        }
        if (loading) loading.classList.add("hidden");
      } catch (err) {
        if (loading) loading.textContent = (err && err.message) || "拼图加载失败，点击右侧「换一张」重试";
      }
    }

    function openBnsModal(onSuccessCb = null) {
      if (requireLogin("管理白鸟社动漫源")) return;
      bnsOnLoginSuccess = typeof onSuccessCb === "function" ? onSuccessCb : null;
      const bd = document.getElementById("bnsBackdrop");
      if (!bd) return;
      const err1 = document.getElementById("bnsLoginError");
      const err2 = document.getElementById("bnsManualError");
      if (err1) err1.textContent = "";
      if (err2) err2.textContent = "";
      document.getElementById("bnsEmailCodeWrap")?.classList.add("hidden");
      setBnsTab("password");
      syncBnsUI();
      bd.classList.remove("hidden");
      syncBodyScrollLock();
      loadBnsStatus();
      loadBnsCaptcha();
    }

    function closeBnsModal() {
      const bd = document.getElementById("bnsBackdrop");
      if (bd) bd.classList.add("hidden");
      bnsOnLoginSuccess = null;
      syncBodyScrollLock();
    }

    (function bindBnsModalEvents() {
      const bd = document.getElementById("bnsBackdrop");
      if (!bd) return;
      document.getElementById("bnsAccountBtn")?.addEventListener("click", () => {
        moreMenu.classList.add("hidden");
        openBnsModal();
      });
      document.getElementById("dplayerBnsLoginBtn")?.addEventListener("click", () => {
        openBnsModal(() => {
          if (playSession) {
            const bnsIdx = playSession.results.findIndex((r) => r.source === "bainiaoshe");
            if (bnsIdx >= 0) switchSource(bnsIdx);
          }
        });
      });
      document.getElementById("closeBnsX")?.addEventListener("click", closeBnsModal);
      bd.addEventListener("click", (e) => {
        if (e.target === bd) closeBnsModal();
      });
      document.getElementById("bnsTabPassword")?.addEventListener("click", () => setBnsTab("password"));
      document.getElementById("bnsTabManual")?.addEventListener("click", () => setBnsTab("manual"));
      document.getElementById("bnsRefreshCaptchaBtn")?.addEventListener("click", loadBnsCaptcha);

      const thumb = document.getElementById("bnsSliderThumb");
      const track = document.getElementById("bnsSliderTrack");
      const fill = document.getElementById("bnsSliderFill");
      const hint = document.getElementById("bnsSliderHint");
      const piece = document.getElementById("bnsPuzzlePiece");
      if (thumb && track) {
        let dragging = false;
        let startX = 0;
        let startTs = 0;
        let curOffset = 0;
        let traj = [];

        const maxSlide = () => Math.max(10, track.clientWidth - thumb.offsetWidth - 4);
        const puzzleMax = () => Math.max(10, ((bnsCaptcha && bnsCaptcha.width) || 280) - ((bnsCaptcha && bnsCaptcha.puzzleSize) || 45));

        thumb.addEventListener("pointerdown", (e) => {
          if (!bnsCaptcha || bnsTicket) return;
          dragging = true;
          startX = e.clientX;
          startTs = Date.now();
          curOffset = 0;
          traj = [{ x: 0, y: 0, t: 0 }];
          try { thumb.setPointerCapture(e.pointerId); } catch {}
        });
        window.addEventListener("pointermove", (e) => {
          if (!dragging) return;
          const mSlide = maxSlide();
          curOffset = Math.max(0, Math.min(mSlide, e.clientX - startX));
          const ratio = curOffset / mSlide;
          const pieceX = Math.round(ratio * puzzleMax());
          thumb.style.left = (2 + curOffset) + "px";
          if (fill) fill.style.width = (curOffset + thumb.offsetWidth / 2) + "px";
          if (piece) piece.style.left = pieceX + "px";
          if (traj.length < 240) {
            traj.push({ x: pieceX, y: 0, t: Date.now() - startTs });
          }
        });
        const finishDrag = async () => {
          if (!dragging) return;
          dragging = false;
          if (!bnsCaptcha) return;
          const mSlide = maxSlide();
          const slideX = Math.round((curOffset / mSlide) * puzzleMax());
          if (slideX < 5) {
            resetBnsSliderVisual();
            return;
          }
          if (hint) hint.textContent = "正在核验拼图…";
          try {
            const vRes = await fetch("/api/bainiaoshe/verify-slider", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                captchaId: bnsCaptcha.captchaId,
                slideX,
                trajectory: traj,
              }),
            });
            const vData = await vRes.json().catch(() => ({}));
            if (vRes.ok && vData.verifiedTicket) {
              bnsTicket = vData.verifiedTicket;
              track.classList.add("verified");
              thumb.textContent = "✓";
              if (hint) hint.textContent = "拼图验证通过";
            } else {
              if (hint) hint.textContent = (vData && vData.message) || "拼图未对齐，请重试";
              setTimeout(() => loadBnsCaptcha(), 500);
            }
          } catch {
            if (hint) hint.textContent = "验证超时，请重试";
            setTimeout(() => loadBnsCaptcha(), 500);
          }
        };
        thumb.addEventListener("pointerup", finishDrag);
        thumb.addEventListener("pointercancel", finishDrag);
      }

      document.getElementById("bnsLoginForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errEl = document.getElementById("bnsLoginError");
        if (errEl) errEl.textContent = "";
        const account = (document.getElementById("bnsAccountInput")?.value || "").trim();
        const password = document.getElementById("bnsPasswordInput")?.value || "";
        const emailVerifyCode = (document.getElementById("bnsEmailCodeInput")?.value || "").trim();
        if (!account || !password) {
          if (errEl) errEl.textContent = "请输入白鸟社邮箱/账号和密码";
          return;
        }
        if (!bnsTicket) {
          if (errEl) errEl.textContent = "请先向右拖动滑块完成拼图验证";
          return;
        }
        const btn = document.getElementById("bnsLoginSubmitBtn");
        if (btn) btn.disabled = true;
        try {
          const r = await fetch("/api/bainiaoshe/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "password",
              account,
              password,
              captchaTicket: bnsTicket,
              emailVerifyCode,
            }),
          });
          const data = await r.json().catch(() => ({}));
          if (!r.ok || !data.ok) {
            if (data.requireNewIpVerification) {
              document.getElementById("bnsEmailCodeWrap")?.classList.remove("hidden");
            }
            if (errEl) errEl.textContent = data.message || data.error || "白鸟社登录失败";
            loadBnsCaptcha();
            return;
          }
          bnsStatus = data.status || { connected: true, nickname: account, email: "", mode: "password", updatedAt: Date.now() };
          syncBnsUI();
          playSearchCache.clear();
          if (playSession) renderSourceTabs();
          const cb = bnsOnLoginSuccess;
          closeBnsModal();
          showToast("白鸟社账号已登录并绑定");
          if (typeof cb === "function") cb();
        } catch (err) {
          if (errEl) errEl.textContent = err.message || "网络异常";
        } finally {
          if (btn) btn.disabled = false;
        }
      });

      document.getElementById("bnsManualForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errEl = document.getElementById("bnsManualError");
        if (errEl) errEl.textContent = "";
        const token = (document.getElementById("bnsTokenInput")?.value || "").trim();
        const cookie = (document.getElementById("bnsCookieInput")?.value || "").trim();
        const label = (document.getElementById("bnsLabelInput")?.value || "").trim();
        if (!token && !cookie) {
          if (errEl) errEl.textContent = "请至少填写 Bearer Token 或 Cookie";
          return;
        }
        const btn = document.getElementById("bnsManualSubmitBtn");
        if (btn) btn.disabled = true;
        try {
          const r = await fetch("/api/bainiaoshe/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "manual", token, cookie, label }),
          });
          const data = await r.json().catch(() => ({}));
          if (!r.ok || !data.ok) {
            if (errEl) errEl.textContent = data.message || data.error || "保存失败";
            return;
          }
          bnsStatus = data.status || { connected: true, nickname: label || "白鸟社账号", email: "", mode: "manual", updatedAt: Date.now() };
          syncBnsUI();
          playSearchCache.clear();
          if (playSession) renderSourceTabs();
          const cb = bnsOnLoginSuccess;
          closeBnsModal();
          showToast("白鸟社凭据已绑定");
          if (typeof cb === "function") cb();
        } catch (err) {
          if (errEl) errEl.textContent = err.message || "网络异常";
        } finally {
          if (btn) btn.disabled = false;
        }
      });

      document.getElementById("bnsLogoutBtn")?.addEventListener("click", async () => {
        try {
          await api("/api/bainiaoshe/logout", { method: "POST", body: "{}" });
          bnsStatus = { connected: false, nickname: "", email: "", mode: "", updatedAt: 0 };
          syncBnsUI();
          playSearchCache.clear();
          if (playSession) renderSourceTabs();
          showToast("已退出白鸟社账号");
          loadBnsCaptcha();
        } catch (err) {
          showToast(err.message || "退出失败");
        }
      });
    })();

    // 年度回顾年份选择器：填充最近 5 年并绑定切换事件
    (function initReviewYearPicker() {
      const sel = document.getElementById("annualReviewYear");
      if (!sel) return;
      const curYear = new Date().getFullYear();
      let html = "";
      for (let y = curYear; y >= curYear - 4; y--) {
        html += '<option value="' + y + '"' + (y === curYear ? " selected" : "") + ">" + y + " 年</option>";
      }
      sel.innerHTML = html;
      sel.addEventListener("change", () => {
        const y = Number(sel.value) || curYear;
        const overlay = document.getElementById("annualReviewBackdrop");
        if (overlay) overlay.dataset.year = String(y);
        loadAnnualReview(y);
      });
    })();

    /* ---------------- Web IPTV 直播与云端同步 ---------------- */
    const IPTV_FAVS_LS = "anime_iptv_favs_v1";
    const IPTV_RECENT_LS = "anime_iptv_recent_v1";

    function readIptvFavs() {
      try {
        const arr = JSON.parse(localStorage.getItem(IPTV_FAVS_LS) || "[]");
        return new Set(Array.isArray(arr) ? arr.map(String) : []);
      } catch {
        return new Set();
      }
    }

    function writeIptvFavs(favSet) {
      try {
        localStorage.setItem(IPTV_FAVS_LS, JSON.stringify([...favSet].slice(0, 200)));
      } catch {}
    }

    function readIptvRecent() {
      try {
        const arr = JSON.parse(localStorage.getItem(IPTV_RECENT_LS) || "[]");
        return Array.isArray(arr) ? arr.map(String).slice(0, 12) : [];
      } catch {
        return [];
      }
    }

    function pushIptvRecent(ch) {
      if (!ch || !ch.name) return;
      const key = (ch.name || "").trim();
      const next = [key, ...readIptvRecent().filter((x) => x !== key)].slice(0, 12);
      try { localStorage.setItem(IPTV_RECENT_LS, JSON.stringify(next)); } catch {}
    }

    function iptvChannelFavKey(ch) {
      return String(ch?.name || "").trim();
    }

    function normalizeWebEpgKey(name) {
      return String(name || "")
        .toLowerCase()
        .replace(/[\s\-_·・()（）\[\]【】+]+/g, "")
        .replace(/hd$/i, "")
        .trim();
    }

    const IPTV_MERGED_ID = "__all__";
    const webIptvState = {
      sources: [],
      activeId: "",
      epgUrl: "",
      hideKeywords: [],
      customGroups: [],
      epgKeywords: [],
      epgChannels: {},
      epgLoadedFor: "",
      loaded: false,
      loading: false,
      channels: [],
      rawChannels: [],
      selectedGroup: "全部",
      searchKw: "",
      activeChannelObj: null,
      activeLineIdx: 0,
      catchupLabel: "",
      catchupOpen: false,
      playlistCache: new Map(),
      favs: readIptvFavs(),
      recent: readIptvRecent(),
    };
    let iptvHlsInstance = null;

    const IPTV_LINE_HEALTH_KEY = "iptv_line_health_v1";
    function readLineHealth() {
      try { return JSON.parse(localStorage.getItem(IPTV_LINE_HEALTH_KEY) || "{}"); } catch { return {}; }
    }
    function writeLineHealth(obj) {
      try { localStorage.setItem(IPTV_LINE_HEALTH_KEY, JSON.stringify(obj)); } catch {}
    }
    function pickBestLineIndex(ch, fallbackIdx = 0) {
      if (!ch || !Array.isArray(ch.urls) || ch.urls.length <= 1) return 0;
      const h = readLineHealth();
      const chKey = iptvChannelFavKey(ch);
      const lastOk = h.lastOk?.[chKey];
      if (typeof lastOk === "number" && lastOk >= 0 && lastOk < ch.urls.length) {
        const failCnt = h.fails?.[ch.urls[lastOk]] || 0;
        if (failCnt < 2) return lastOk;
      }
      let best = fallbackIdx;
      let bestFail = Infinity;
      for (let i = 0; i < ch.urls.length; i++) {
        const f = h.fails?.[ch.urls[i]] || 0;
        if (f < bestFail) { bestFail = f; best = i; }
      }
      return best;
    }
    function recordLineOutcome(ch, lineIdx, url, ok) {
      if (!url) return;
      const h = readLineHealth();
      h.fails = h.fails || {};
      h.lastOk = h.lastOk || {};
      if (ok) {
        h.fails[url] = 0;
        if (ch) h.lastOk[iptvChannelFavKey(ch)] = lineIdx;
      } else {
        h.fails[url] = Math.min(10, (h.fails[url] || 0) + 1);
      }
      writeLineHealth(h);
    }

    function applyWebIptvRules(channels) {
      const list = Array.isArray(channels) ? channels : [];
      const hides = (webIptvState.hideKeywords || []).map((s) => String(s || "").trim().toLowerCase()).filter(Boolean);
      const groups = (webIptvState.customGroups || []).filter((g) => g && g.group && Array.isArray(g.keywords));
      if (hides.length === 0 && groups.length === 0) return list;
      const out = [];
      for (const ch of list) {
        const hay = ((ch.name || "") + " " + (ch.group || "")).toLowerCase();
        if (hides.some((k) => hay.includes(k))) continue;
        let nextGroup = ch.group;
        for (const r of groups) {
          if (r.keywords.some((k) => k && hay.includes(String(k).toLowerCase()))) {
            nextGroup = r.group;
            break;
          }
        }
        out.push(nextGroup === ch.group ? ch : { ...ch, group: nextGroup });
      }
      return out;
    }

    function setIptvSoftStatus(msg) {
      const el = document.getElementById("iptvSoftStatus");
      if (!el) return;
      if (msg) {
        el.textContent = msg;
        el.classList.remove("hidden");
      } else {
        el.textContent = "";
        el.classList.add("hidden");
      }
    }

    function formatCatchupPattern(unixSec, pattern) {
      const d = new Date(unixSec * 1000);
      const pad = (n) => String(n).padStart(2, "0");
      return String(pattern || "yyyyMMddHHmmss")
        .replace(/yyyy/g, String(d.getUTCFullYear()))
        .replace(/MM/g, pad(d.getUTCMonth() + 1))
        .replace(/dd/g, pad(d.getUTCDate()))
        .replace(/HH/g, pad(d.getUTCHours()))
        .replace(/mm/g, pad(d.getUTCMinutes()))
        .replace(/ss/g, pad(d.getUTCSeconds()));
    }

    function buildCatchupUrl(baseUrl, cfg, startSec, endSec, nowSec = Math.floor(Date.now() / 1000)) {
      if (!baseUrl || !cfg || !cfg.type) return "";
      const st = Math.max(0, Math.floor(startSec));
      const en = Math.max(st + 60, Math.floor(endSec));
      const dur = en - st;
      const offset = Math.max(0, Math.floor(nowSec - st));
      const applyTpl = (tpl) =>
        String(tpl || "")
          .replace(/\$\{\(b\)([^}]+)\}/g, (_m, fmt) => formatCatchupPattern(st, fmt))
          .replace(/\$\{\(e\)([^}]+)\}/g, (_m, fmt) => formatCatchupPattern(en, fmt))
          .replace(/\$\{start\}/gi, String(st))
          .replace(/\$\{end\}/gi, String(en))
          .replace(/\$\{timestamp\}/gi, String(st))
          .replace(/\$\{duration\}/gi, String(dur))
          .replace(/\$\{offset\}/gi, String(offset))
          .replace(/\{utc\}/gi, String(st))
          .replace(/\{utcend\}/gi, String(en))
          .replace(/\{lutc\}/gi, String(Math.floor(nowSec)))
          .replace(/\{duration\}/gi, String(dur));
      const t = String(cfg.type || "").toLowerCase();
      const src = String(cfg.source || "").trim();
      if (t === "default" && src) return applyTpl(src);
      if (t === "append" && src) {
        const applied = applyTpl(src);
        if (/^https?:\/\//i.test(applied)) return applied;
        if (applied.startsWith("?") || applied.startsWith("&")) {
          return baseUrl + (baseUrl.includes("?") ? "&" + applied.slice(1) : "?" + applied.slice(1));
        }
        return baseUrl + applied;
      }
      if (t === "flussonic" || t === "shift") {
        if (src) return applyTpl(src);
        const sep = baseUrl.includes("?") ? "&" : "?";
        return baseUrl + sep + "utc=" + st + "&lutc=" + Math.floor(nowSec);
      }
      if (src) return applyTpl(src);
      return "";
    }

    function updateIptvDiagPanel() {
      if (!iptvDiagState.open) return;
      const v = document.getElementById("iptvVideo");
      const ch = webIptvState.activeChannelObj;
      const idx = webIptvState.activeLineIdx || 0;
      const u = ch?.urls?.[idx] || "";
      const srcName = ch?.sourceNames?.[idx] || "";
      const cu = ch?.catchups?.[idx];
      const resText = v && v.videoWidth > 0 ? v.videoWidth + "×" + v.videoHeight : "未知";
      renderStreamDiagPanel("iptvDiagPanel", iptvDiagState, [
        ["频道", ch ? ch.name : "-"],
        ["来源", srcName || "当前源"],
        ["模式", webIptvState.catchupLabel ? "回看: " + webIptvState.catchupLabel : "实时直播"],
        ["引擎", iptvHlsInstance ? "HLS.js" : "原生 HTML5"],
        ["分辨率", resText],
        ["缓冲", getVideoBufferedAhead(v).toFixed(1) + "s"],
        ["重连次数", String(iptvDiagState.reconnects || 0)],
        ["回看模板", cu && cu.type ? cu.type + (cu.days ? " (" + cu.days + "天)" : "") : "不支持"],
        ["地址", u || "-"],
      ]);
    }

    function stopWebIptvPlayer() {
      if (iptvDiagState.retryTimer) {
        clearTimeout(iptvDiagState.retryTimer);
        iptvDiagState.retryTimer = null;
      }
      iptvDiagState.stallSince = 0;
      if (iptvHlsInstance) {
        try { iptvHlsInstance.destroy(); } catch {}
        iptvHlsInstance = null;
      }
      const video = document.getElementById("iptvVideo");
      if (video) {
        try { video.pause(); } catch {}
        try { video.removeAttribute("src"); video.load(); } catch {}
      }
    }

    function setIptvOverlay(msg) {
      const ov = document.getElementById("iptvOverlay");
      if (!ov) return;
      if (msg) {
        ov.textContent = msg;
        ov.classList.remove("hidden");
      } else {
        ov.textContent = "";
        ov.classList.add("hidden");
      }
    }

    function parseIptvPlaylist(rawText, sourceName = "") {
      if (!rawText || typeof rawText !== "string") return { channels: [], epgUrl: "" };
      const text = rawText.replace(/^\uFEFF/, "");
      const lines = text.split(/\r?\n/);
      const merged = new Map();
      let epgUrl = "";
      let hasExtM3u = false;
      for (let i = 0; i < Math.min(lines.length, 30); i++) {
        const t = lines[i].trim();
        if (t.startsWith("#EXTM3U")) {
          hasExtM3u = true;
          const tvgMatch = /(?:url-tvg|x-tvg-url)="([^"]+)"/i.exec(t);
          if (tvgMatch && tvgMatch[1].trim()) {
            const first = tvgMatch[1].split(",")[0].trim();
            if (/^https?:\/\//i.test(first)) epgUrl = first;
          }
          break;
        }
        if (t.startsWith("#EXTINF")) {
          hasExtM3u = true;
          break;
        }
      }

      const addChannelUrl = (name, group, rawUrl, logo = "", tvgId = "", catchupCfg = null) => {
        let cleanUrl = String(rawUrl || "").trim();
        const pipeIdx = cleanUrl.indexOf("|");
        if (pipeIdx > 0) cleanUrl = cleanUrl.slice(0, pipeIdx).trim();
        if (!/^(https?|rtmps?|rtsp|rtp):\/\//i.test(cleanUrl)) return;
        const g = (group && String(group).trim()) || "默认频道";
        const n = (name && String(name).trim()) || "未命名频道";
        const key = g + "|" + n.toLowerCase().replace(/\s+/g, "");
        let ch = merged.get(key);
        if (!ch) {
          ch = { name: n, group: g, urls: [], sourceNames: [], catchups: [], logo: "", tvgId: "" };
          merged.set(key, ch);
        }
        if (!ch.logo && logo && /^https?:\/\//i.test(logo)) ch.logo = logo;
        if (!ch.tvgId && tvgId) ch.tvgId = tvgId;
        if (!ch.urls.includes(cleanUrl)) {
          ch.urls.push(cleanUrl);
          ch.sourceNames.push(sourceName || "");
          ch.catchups.push(catchupCfg || null);
        }
      };

      let curGroup = "默认频道";
      if (hasExtM3u) {
        let pendingTitle = "";
        let pendingGroup = "默认频道";
        let pendingLogo = "";
        let pendingTvgId = "";
        let pendingCatchup = null;
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          if (line.startsWith("#EXTM3U")) {
            if (!epgUrl) {
              const tvgMatch = /(?:url-tvg|x-tvg-url)="([^"]+)"/i.exec(line);
              if (tvgMatch && tvgMatch[1].trim()) {
                const first = tvgMatch[1].split(",")[0].trim();
                if (/^https?:\/\//i.test(first)) epgUrl = first;
              }
            }
            continue;
          }
          if (line.startsWith("#EXTINF")) {
            pendingTitle = "";
            pendingGroup = "默认频道";
            pendingLogo = "";
            pendingTvgId = "";
            pendingCatchup = null;
            let inQ = false;
            let commaIdx = -1;
            for (let i = 0; i < line.length; i++) {
              if (line[i] === '"') inQ = !inQ;
              else if (line[i] === "," && !inQ) commaIdx = i;
            }
            const attrs = commaIdx >= 0 ? line.slice(0, commaIdx) : line;
            if (commaIdx >= 0) pendingTitle = line.slice(commaIdx + 1).trim();
            const gMatch = /group-title="([^"]*)"/i.exec(attrs);
            if (gMatch && gMatch[1].trim()) pendingGroup = gMatch[1].trim();
            const lMatch = /tvg-logo="([^"]*)"/i.exec(attrs);
            if (lMatch && lMatch[1].trim()) pendingLogo = lMatch[1].trim();
            const idMatch = /tvg-id="([^"]*)"/i.exec(attrs);
            if (idMatch && idMatch[1].trim()) pendingTvgId = idMatch[1].trim();
            const cuTypeM = /\bcatchup="([^"]*)"/i.exec(attrs);
            const cuSrcM = /\bcatchup-source="([^"]*)"/i.exec(attrs);
            const cuDaysM = /\bcatchup-days="([^"]*)"/i.exec(attrs);
            if ((cuTypeM && cuTypeM[1].trim()) || (cuSrcM && cuSrcM[1].trim())) {
              pendingCatchup = {
                type: (cuTypeM && cuTypeM[1].trim().toLowerCase()) || "default",
                source: (cuSrcM && cuSrcM[1].trim()) || "",
                days: Math.max(1, Math.min(14, parseInt((cuDaysM && cuDaysM[1]) || "7", 10) || 7)),
              };
            }
            if (!pendingTitle) {
              const nMatch = /tvg-name="([^"]*)"/i.exec(attrs);
              if (nMatch && nMatch[1].trim()) pendingTitle = nMatch[1].trim();
            }
            continue;
          }
          if (line.startsWith("#EXTGRP:")) {
            const g = line.slice(8).trim();
            if (g) pendingGroup = g;
            continue;
          }
          if (line.startsWith("#")) continue;
          if (/^(https?|rtmps?|rtsp|rtp):\/\//i.test(line)) {
            addChannelUrl(pendingTitle || "直播频道", pendingGroup, line, pendingLogo, pendingTvgId, pendingCatchup);
            pendingTitle = "";
            pendingLogo = "";
            pendingTvgId = "";
            pendingCatchup = null;
          } else if (line.includes(",")) {
            const cIdx = line.indexOf(",");
            const left = line.slice(0, cIdx).trim();
            const right = line.slice(cIdx + 1).trim();
            if (right.toLowerCase() === "#genre#" && left) {
              curGroup = left;
            } else if (left && right) {
              right.split("#").forEach((p) => {
                let u = p.trim();
                const dIdx = u.indexOf("$");
                if (dIdx > 8 && u[dIdx + 1] !== "{") u = u.slice(0, dIdx).trim();
                addChannelUrl(left, curGroup, u);
              });
            }
          }
        }
      } else {
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || line.startsWith("#")) continue;
          const cIdx = line.indexOf(",");
          if (cIdx <= 0) continue;
          const left = line.slice(0, cIdx).trim();
          const right = line.slice(cIdx + 1).trim();
          if (right.toLowerCase() === "#genre#") {
            if (left) curGroup = left;
            continue;
          }
          if (!left || !right) continue;
          right.split("#").forEach((p) => {
            let u = p.trim();
            const dIdx = u.indexOf("$");
            if (dIdx > 8 && u[dIdx + 1] !== "{") u = u.slice(0, dIdx).trim();
            addChannelUrl(left, curGroup, u);
          });
        }
      }
      return { channels: Array.from(merged.values()), epgUrl };
    }

    function lookupChannelEpg(ch) {
      if (!ch || !webIptvState.epgChannels) return null;
      const dict = webIptvState.epgChannels;
      const keys = [normalizeWebEpgKey(ch.tvgId), normalizeWebEpgKey(ch.name)].filter(Boolean);
      let list = null;
      for (const k of keys) {
        if (Array.isArray(dict[k]) && dict[k].length > 0) {
          list = dict[k];
          break;
        }
      }
      if (!list) return null;
      const now = Math.floor(Date.now() / 1000);
      let current = null;
      let next = null;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const st = Number(p.start || p.s || 0);
        const en = Number(p.stop || p.e || 0);
        if (st <= now && now < en) {
          current = { title: p.title || p.t || "", start: st, stop: en };
          if (list[i + 1]) {
            const np = list[i + 1];
            next = { title: np.title || np.t || "", start: Number(np.start || np.s || 0), stop: Number(np.stop || np.e || 0) };
          }
          break;
        }
      }
      return current ? { current, next } : null;
    }

    function formatClockHM(unixSec) {
      if (!unixSec) return "";
      const d = new Date(unixSec * 1000);
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      return hh + ":" + mm;
    }

    function renderIptvNowEpg(ch) {
      const bar = document.getElementById("iptvEpgNowBar");
      if (!bar) return;
      const info = lookupChannelEpg(ch);
      if (!info || !info.current) {
        bar.innerHTML = "";
        bar.classList.add("hidden");
        return;
      }
      const { current, next } = info;
      const now = Math.floor(Date.now() / 1000);
      const span = Math.max(1, current.stop - current.start);
      const pct = Math.min(100, Math.max(2, Math.round(((now - current.start) / span) * 100)));
      bar.innerHTML =
        '<div class="iptv-epg-line"><b>正在播出</b> ' +
        escapeHtml(current.title) +
        ' <span class="iptv-epg-time">' + formatClockHM(current.start) + "-" + formatClockHM(current.stop) + "</span></div>" +
        '<div class="iptv-epg-progress"><div class="iptv-epg-progress-fill" style="width:' + pct + '%"></div></div>' +
        (next ? '<div class="iptv-epg-next">即将播出 ' + escapeHtml(next.title) + " (" + formatClockHM(next.start) + ")</div>" : "");
      bar.classList.remove("hidden");
    }

    async function loadWebIptvEpg(urlOpt = "") {
      if (!currentUser) return;
      const target = String(urlOpt || webIptvState.epgUrl || "").trim();
      if (!target) {
        webIptvState.epgChannels = {};
        webIptvState.epgLoadedFor = "";
        return;
      }
      if (webIptvState.epgLoadedFor === target && Object.keys(webIptvState.epgChannels).length > 0) return;
      try {
        const res = await api("/api/iptv/epg?url=" + encodeURIComponent(target));
        if (res && res.channels && typeof res.channels === "object") {
          webIptvState.epgChannels = res.channels;
          webIptvState.epgLoadedFor = target;
          renderWebIptvChannels();
          if (webIptvState.activeChannelObj) renderIptvNowEpg(webIptvState.activeChannelObj);
        }
      } catch {
        // EPG 为可选增强，失败不阻塞直播
      }
    }

    function syncIptvFavButton(ch) {
      const btn = document.getElementById("iptvFavChannelBtn");
      if (!btn) return;
      if (!ch) {
        btn.classList.add("hidden");
        return;
      }
      const isFav = webIptvState.favs.has(iptvChannelFavKey(ch));
      btn.classList.remove("hidden");
      btn.classList.toggle("active", isFav);
      btn.textContent = isFav ? "★ 已收藏" : "☆ 收藏";
    }

    function toggleIptvFav(ch) {
      if (!ch) return;
      const k = iptvChannelFavKey(ch);
      if (!k) return;
      if (webIptvState.favs.has(k)) webIptvState.favs.delete(k);
      else webIptvState.favs.add(k);
      writeIptvFavs(webIptvState.favs);
      syncIptvFavButton(ch);
      renderWebIptvGroups();
      renderWebIptvChannels();
    }

    function renderWebIptvSources() {
      const box = document.getElementById("iptvSourcesList");
      if (!box) return;
      box.innerHTML = "";
      if (!webIptvState.sources.length) {
        const tip = document.createElement("span");
        tip.className = "iptv-src-sub";
        tip.textContent = "暂未添加直播源；在上方输入链接保存后，网页端与电视端会共同使用这份列表。";
        box.appendChild(tip);
        return;
      }
      if (webIptvState.sources.length >= 2) {
        const allPill = document.createElement("div");
        allPill.className = "iptv-src-pill" + (webIptvState.activeId === IPTV_MERGED_ID ? " active" : "");
        const allBtn = document.createElement("button");
        allBtn.type = "button";
        allBtn.className = "iptv-src-pill-btn";
        allBtn.textContent = "全部源 (合并)";
        allBtn.title = "同时加载全部直播源并合并同名频道";
        allBtn.addEventListener("click", async () => {
          webIptvState.activeId = IPTV_MERGED_ID;
          webIptvState.selectedGroup = "全部";
          renderWebIptvSources();
          try {
            await api("/api/iptv/sources", {
              method: "PUT",
              body: JSON.stringify({ activeId: IPTV_MERGED_ID }),
            });
          } catch {}
          loadMergedWebIptvPlaylists(false);
        });
        allPill.appendChild(allBtn);
        box.appendChild(allPill);
      }
      for (const s of webIptvState.sources) {
        const pill = document.createElement("div");
        pill.className = "iptv-src-pill" + (s.id === webIptvState.activeId ? " active" : "");

        const selectBtn = document.createElement("button");
        selectBtn.type = "button";
        selectBtn.className = "iptv-src-pill-btn";
        const hasCustomHeaders = Boolean((s.userAgent && s.userAgent.trim()) || (s.referer && s.referer.trim()));
        selectBtn.textContent = (s.name || "直播源") + (hasCustomHeaders ? " [自定义头]" : "");
        const tipParts = [s.url];
        if (s.userAgent) tipParts.push("UA: " + s.userAgent);
        if (s.referer) tipParts.push("Referer: " + s.referer);
        selectBtn.title = tipParts.join("\n");
        selectBtn.addEventListener("click", async () => {
          webIptvState.activeId = s.id;
          webIptvState.selectedGroup = "全部";
          renderWebIptvSources();
          try {
            await api("/api/iptv/sources/" + encodeURIComponent(s.id), {
              method: "PATCH",
              body: JSON.stringify({ setActive: true }),
            });
          } catch {}
          loadWebIptvPlaylist(s, false);
        });

        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "iptv-src-pill-act";
        copyBtn.textContent = "复制";
        copyBtn.addEventListener("click", () => copyText(s.url, "已复制直播源链接"));

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "iptv-src-pill-act danger";
        delBtn.textContent = "删除";
        delBtn.addEventListener("click", async () => {
          if (!confirm("确定从云端删除直播源「" + (s.name || s.url) + "」？电视端也会同步移除。")) return;
          try {
            const res = await api("/api/iptv/sources/" + encodeURIComponent(s.id), { method: "DELETE" });
            webIptvState.sources = Array.isArray(res.sources) ? res.sources : [];
            webIptvState.activeId = res.activeId || (webIptvState.sources[0]?.id || "");
            webIptvState.playlistCache.delete(s.id);
            renderWebIptvSources();
            const nextActive = webIptvState.sources.find((x) => x.id === webIptvState.activeId) || webIptvState.sources[0] || null;
            if (nextActive) loadWebIptvPlaylist(nextActive, false);
            else {
              webIptvState.channels = [];
              renderWebIptvGroups();
              renderWebIptvChannels();
              stopWebIptvPlayer();
              setIptvOverlay("暂无直播源，请在上方添加");
              renderSummary();
            }
            showToast("已删除直播源");
          } catch (err) {
            showToast(err.message);
          }
        });

        pill.append(selectBtn, copyBtn, delBtn);
        box.appendChild(pill);
      }
    }

    function renderWebIptvGroups() {
      const box = document.getElementById("iptvGroupsBar");
      if (!box) return;
      box.innerHTML = "";
      const groups = new Set();
      webIptvState.channels.forEach((c) => { if (c.group) groups.add(c.group); });
      const favCount = webIptvState.channels.filter((c) => webIptvState.favs.has(iptvChannelFavKey(c))).length;
      const recentCount = webIptvState.channels.filter((c) => webIptvState.recent.includes(iptvChannelFavKey(c))).length;
      const entries = ["全部"];
      if (favCount > 0) entries.push("★ 收藏");
      if (recentCount > 0) entries.push("最近观看");
      groups.forEach((g) => entries.push(g));
      if (!entries.includes(webIptvState.selectedGroup)) webIptvState.selectedGroup = "全部";
      for (const g of entries) {
        let cnt = 0;
        if (g === "全部") cnt = webIptvState.channels.length;
        else if (g === "★ 收藏") cnt = favCount;
        else if (g === "最近观看") cnt = recentCount;
        else cnt = webIptvState.channels.filter((c) => c.group === g).length;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "filter-chip" + (g === webIptvState.selectedGroup ? " active" : "");
        btn.textContent = g + " (" + cnt + ")";
        btn.addEventListener("click", () => {
          webIptvState.selectedGroup = g;
          renderWebIptvGroups();
          renderWebIptvChannels();
        });
        box.appendChild(btn);
      }
    }

    function renderWebIptvChannels() {
      const listEl = document.getElementById("iptvChannelList");
      const cntEl = document.getElementById("iptvChannelCount");
      if (!listEl) return;
      const kw = String(webIptvState.searchKw || "").trim().toLowerCase();
      let filtered = applyWebIptvRules(webIptvState.channels).filter((c) => {
        if (webIptvState.selectedGroup === "★ 收藏") {
          if (!webIptvState.favs.has(iptvChannelFavKey(c))) return false;
        } else if (webIptvState.selectedGroup === "最近观看") {
          if (!webIptvState.recent.includes(iptvChannelFavKey(c))) return false;
        } else if (webIptvState.selectedGroup !== "全部" && c.group !== webIptvState.selectedGroup) {
          return false;
        }
        if (!kw) return true;
        return ((c.name || "") + " " + (c.group || "")).toLowerCase().includes(kw);
      });
      if (webIptvState.selectedGroup === "最近观看") {
        filtered.sort((a, b) => webIptvState.recent.indexOf(iptvChannelFavKey(a)) - webIptvState.recent.indexOf(iptvChannelFavKey(b)));
      }
      if (cntEl) cntEl.textContent = filtered.length + " 个频道";
      listEl.innerHTML = "";
      if (filtered.length === 0) {
        const emp = document.createElement("div");
        emp.className = "admin-empty";
        emp.textContent = webIptvState.channels.length === 0 ? "当前源暂无可解析频道" : "没有匹配的频道";
        listEl.appendChild(emp);
        return;
      }
      const frag = document.createDocumentFragment();
      for (let ci = 0; ci < filtered.length; ci++) {
        const ch = filtered[ci];
        const row = document.createElement("div");
        row.role = "button";
        row.tabIndex = 0;
        const isActive = webIptvState.activeChannelObj && webIptvState.activeChannelObj.group === ch.group && webIptvState.activeChannelObj.name === ch.name;
        row.className = "iptv-channel-row" + (isActive ? " active" : "");

        const numEl = document.createElement("span");
        numEl.className = "iptv-ch-num";
        numEl.textContent = String(ci + 1).padStart(3, "0");
        row.appendChild(numEl);

        if (ch.logo && isSafeHttpUrl(ch.logo)) {
          const logo = document.createElement("img");
          logo.className = "iptv-ch-logo";
          logo.src = toDisplayCover(ch.logo);
          logo.alt = "";
          logo.loading = "lazy";
          logo.referrerPolicy = "no-referrer";
          logo.addEventListener("error", () => logo.remove());
          row.appendChild(logo);
        }

        const main = document.createElement("div");
        main.className = "iptv-ch-main";
        const nm = document.createElement("span");
        nm.className = "iptv-ch-name";
        nm.textContent = ch.name;
        if (Array.isArray(ch.catchups) && ch.catchups.some((c) => c && c.type)) {
          const cuBadge = document.createElement("span");
          cuBadge.className = "iptv-ch-tag";
          cuBadge.textContent = "回看";
          nm.appendChild(cuBadge);
        }
        main.appendChild(nm);

        const epgInfo = lookupChannelEpg(ch);
        if (epgInfo && epgInfo.current) {
          const epgEl = document.createElement("span");
          epgEl.className = "iptv-ch-epg";
          epgEl.textContent = epgInfo.current.title;
          main.appendChild(epgEl);
        } else {
          const gp = document.createElement("span");
          gp.className = "iptv-ch-group";
          gp.textContent = ch.group;
          main.appendChild(gp);
        }

        const ln = document.createElement("span");
        ln.className = "iptv-ch-lines";
        ln.textContent = ch.urls.length > 1 ? ch.urls.length + "路" : "直播";

        const favBtn = document.createElement("button");
        favBtn.type = "button";
        const isFav = webIptvState.favs.has(iptvChannelFavKey(ch));
        favBtn.className = "iptv-row-fav" + (isFav ? " active" : "");
        favBtn.title = isFav ? "取消收藏" : "收藏频道";
        favBtn.textContent = isFav ? "★" : "☆";
        favBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleIptvFav(ch);
        });

        row.append(main, ln, favBtn);
        row.addEventListener("click", () => playWebIptvChannel(ch, 0));
        row.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            playWebIptvChannel(ch, 0);
          }
        });
        frag.appendChild(row);
      }
      listEl.appendChild(frag);
    }

    function lookupChannelPastEpg(ch, days = 7) {
      if (!ch || !webIptvState.epgChannels) return [];
      const dict = webIptvState.epgChannels;
      const keys = [normalizeWebEpgKey(ch.tvgId), normalizeWebEpgKey(ch.name)].filter(Boolean);
      let list = null;
      for (const k of keys) {
        if (Array.isArray(dict[k]) && dict[k].length > 0) {
          list = dict[k];
          break;
        }
      }
      if (!list) return [];
      const now = Math.floor(Date.now() / 1000);
      const minStart = now - Math.max(1, days) * 86400;
      return list
        .map((p) => ({
          title: p.title || p.t || "",
          start: Number(p.start || p.s || 0),
          stop: Number(p.stop || p.e || 0),
        }))
        .filter((p) => p.title && p.start >= minStart && p.start < now)
        .sort((a, b) => b.start - a.start);
    }

    function renderIptvCatchupPanel(ch, lineIdx) {
      const panel = document.getElementById("iptvCatchupPanel");
      if (!panel) return;
      if (!webIptvState.catchupOpen || !ch) {
        panel.classList.add("hidden");
        return;
      }
      const cuCfg = ch.catchups?.[lineIdx] || ch.catchups?.find((c) => c && c.type) || null;
      const baseLineUrl = ch.urls?.[lineIdx] || ch.urls?.[0] || "";
      if (!cuCfg || !cuCfg.type) {
        panel.innerHTML = '<div class="iptv-src-sub">当前线路未提供 M3U catchup 回看模板（仅支持带有 catchup/catchup-source 标签的直播源）。</div>';
        panel.classList.remove("hidden");
        return;
      }
      panel.innerHTML = "";
      const quickBar = document.createElement("div");
      quickBar.className = "iptv-catchup-quick";
      const label = document.createElement("span");
      label.className = "iptv-src-sub";
      label.textContent = "快捷时移：";
      quickBar.appendChild(label);
      const presets = [
        ["-30分钟", 1800],
        ["-1小时", 3600],
        ["-2小时", 7200],
        ["昨天此时", 86400],
      ];
      presets.forEach(([txt, backSec]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "filter-chip";
        b.textContent = txt;
        b.addEventListener("click", () => {
          const nowSec = Math.floor(Date.now() / 1000);
          const u = buildCatchupUrl(baseLineUrl, cuCfg, nowSec - backSec, nowSec, nowSec);
          if (u) playWebIptvChannel(ch, lineIdx, { url: u, label: txt });
        });
        quickBar.appendChild(b);
      });
      const backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "filter-chip active";
      backBtn.textContent = "回到直播";
      backBtn.addEventListener("click", () => playWebIptvChannel(ch, lineIdx, null));
      quickBar.appendChild(backBtn);
      panel.appendChild(quickBar);

      const past = lookupChannelPastEpg(ch, cuCfg.days || 7);
      const listEl = document.createElement("div");
      listEl.className = "iptv-catchup-list";
      if (past.length === 0) {
        const empty = document.createElement("div");
        empty.className = "iptv-src-sub";
        empty.textContent = "暂无 7 天历史 EPG 节目单，可直接使用上方快捷时移按钮观看回看。";
        listEl.appendChild(empty);
      } else {
        past.slice(0, 60).forEach((p) => {
          const d = new Date(p.start * 1000);
          const dayTag = String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
          const item = document.createElement("button");
          item.type = "button";
          item.className = "iptv-catchup-item";
          item.innerHTML =
            '<span>' + escapeHtml(p.title) + '</span>' +
            '<span class="iptv-catchup-time">' + dayTag + " " + formatClockHM(p.start) + "-" + formatClockHM(p.stop) + '</span>';
          item.addEventListener("click", () => {
            const u = buildCatchupUrl(baseLineUrl, cuCfg, p.start, p.stop > p.start ? p.stop : p.start + 3600);
            if (u) playWebIptvChannel(ch, lineIdx, { url: u, label: dayTag + " " + p.title });
          });
          listEl.appendChild(item);
        });
      }
      panel.appendChild(listEl);
      panel.classList.remove("hidden");
    }

    async function playWebIptvChannel(ch, lineIdx = 0, catchupOpt = null) {
      if (!ch || !Array.isArray(ch.urls) || ch.urls.length === 0) return;
      const safeIdx = Math.max(0, Math.min(lineIdx, ch.urls.length - 1));
      const isCatchup = Boolean(catchupOpt && catchupOpt.url);
      const streamUrl = isCatchup ? catchupOpt.url : ch.urls[safeIdx];
      webIptvState.activeChannelObj = ch;
      webIptvState.activeLineIdx = safeIdx;
      webIptvState.catchupLabel = isCatchup ? (catchupOpt.label || "回看") : "";
      if (!isCatchup) {
        pushIptvRecent(ch);
        webIptvState.recent = readIptvRecent();
        iptvDiagState.reconnects = 0;
      }
      syncIptvFavButton(ch);
      renderIptvNowEpg(ch);
      renderWebIptvGroups();
      renderWebIptvChannels();

      const titleEl = document.getElementById("iptvNowTitle");
      const groupEl = document.getElementById("iptvNowGroup");
      const reloadBtn = document.getElementById("iptvReloadStreamBtn");
      const copyBtn = document.getElementById("iptvCopyStreamBtn");
      const diagBtn = document.getElementById("iptvDiagBtn");
      const catchupBtn = document.getElementById("iptvCatchupBtn");
      const backLiveBtn = document.getElementById("iptvBackLiveBtn");
      const linesBar = document.getElementById("iptvLinesBar");
      const hintEl = document.getElementById("iptvStreamHint");
      const lineSrc = ch.sourceNames?.[safeIdx] || "";
      if (titleEl) titleEl.textContent = ch.name + (isCatchup ? "（回看：" + webIptvState.catchupLabel + "）" : "");
      if (groupEl) {
        groupEl.textContent =
          ch.group +
          (lineSrc ? " · " + lineSrc : "") +
          (ch.urls.length > 1 ? " · 线路 " + (safeIdx + 1) + "/" + ch.urls.length : "");
      }
      reloadBtn?.classList.remove("hidden");
      copyBtn?.classList.remove("hidden");
      diagBtn?.classList.remove("hidden");
      const hasCatchup = Array.isArray(ch.catchups) && ch.catchups.some((c) => c && c.type);
      catchupBtn?.classList.toggle("hidden", !hasCatchup);
      backLiveBtn?.classList.toggle("hidden", !isCatchup);
      renderIptvCatchupPanel(ch, safeIdx);

      if (linesBar) {
        linesBar.innerHTML = "";
        if (ch.urls.length > 1) {
          linesBar.classList.remove("hidden");
          ch.urls.forEach((_, idx) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "filter-chip" + (idx === safeIdx ? " active" : "");
            const sLabel = ch.sourceNames?.[idx] ? " · " + ch.sourceNames[idx] : "";
            b.textContent = "线路 " + (idx + 1) + sLabel;
            b.addEventListener("click", () => playWebIptvChannel(ch, idx, null));
            linesBar.appendChild(b);
          });
        } else {
          linesBar.classList.add("hidden");
        }
      }

      stopWebIptvPlayer();
      pushDiagLog(iptvDiagState, (isCatchup ? "回看 " : "播放 ") + ch.name + " 线" + (safeIdx + 1));
      updateIptvDiagPanel();
      const video = document.getElementById("iptvVideo");
      if (!video) return;

      if (window.location.protocol === "https:" && /^http:\/\//i.test(streamUrl)) {
        setIptvOverlay("该频道为 HTTP 直播流，HTTPS 网页端无法直接播放，请在电视端观看。");
        if (hintEl) hintEl.textContent = "当前流地址为 HTTP 协议：" + streamUrl + "（电视端已完整支持直接播放）";
        return;
      }

      const scheduleReconnectOrFailover = (reason) => {
        if (isCatchup) {
          setIptvOverlay("回看流加载失败（" + reason + "），请切换其他节目或回到直播");
          return;
        }
        if (iptvDiagState.reconnects < 2) {
          iptvDiagState.reconnects++;
          recordLineOutcome(ch, safeIdx, streamUrl, false);
          const waitMs = iptvDiagState.reconnects === 1 ? 1500 : 3000;
          pushDiagLog(iptvDiagState, reason + "，自动重连 (" + iptvDiagState.reconnects + "/2)");
          // Soft-freeze buffering: keep last frame visible with corner frosted status pill
          setIptvOverlay("");
          setIptvSoftStatus("弱网重连中 (" + iptvDiagState.reconnects + "/2)…");
          updateIptvDiagPanel();
          iptvDiagState.retryTimer = setTimeout(() => {
            if (webIptvState.activeChannelObj === ch && webIptvState.activeLineIdx === safeIdx) {
              playWebIptvChannel(ch, safeIdx, null);
            }
          }, waitMs);
        } else if (safeIdx + 1 < ch.urls.length) {
          recordLineOutcome(ch, safeIdx, streamUrl, false);
          iptvDiagState.reconnects = 0;
          pushDiagLog(iptvDiagState, "重连失败，自动切换线路 " + (safeIdx + 2));
          setIptvSoftStatus("切至备用线路 " + (safeIdx + 2) + "…");
          playWebIptvChannel(ch, safeIdx + 1, null);
        } else {
          recordLineOutcome(ch, safeIdx, streamUrl, false);
          setIptvSoftStatus("");
          pushDiagLog(iptvDiagState, "全部线路均失败：" + reason);
          setIptvOverlay("直播流加载失败（" + reason + "），可切换线路或前往电视端播放");
          updateIptvDiagPanel();
        }
      };

      if (hintEl) hintEl.textContent = "正在加载直播流：" + streamUrl;
      if (video.readyState >= 2 && !isCatchup) {
        setIptvOverlay("");
        setIptvSoftStatus("正在切换/缓冲直播流…");
      } else {
        setIptvSoftStatus("");
        setIptvOverlay("正在连接直播流…");
      }

      const isHls = /\.m3u8(\?|$)/i.test(streamUrl) || !/\.(mp4|flv|ts)(\?|$)/i.test(streamUrl);
      const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (isHls && isIOS && video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = streamUrl;
      } else if (isHls) {
        try {
          const Hls = await loadHlsLib();
          if (Hls.isSupported()) {
            iptvHlsInstance = new Hls({
              enableWorker: true,
              lowLatencyMode: !isCatchup,
              maxBufferLength: 18,
              maxMaxBufferLength: 36,
            });
            iptvHlsInstance.loadSource(streamUrl);
            iptvHlsInstance.attachMedia(video);
            iptvHlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
              setIptvOverlay("");
              setIptvSoftStatus("");
              recordLineOutcome(ch, safeIdx, streamUrl, true);
              updateIptvDiagPanel();
              video.play().catch(() => {});
            });
            iptvHlsInstance.on(Hls.Events.ERROR, (_evt, data) => {
              if (!data?.fatal) return;
              scheduleReconnectOrFailover(data.details || "CORS 或网络受限");
            });
            return;
          }
          if (video.canPlayType("application/vnd.apple.mpegurl")) {
            video.src = streamUrl;
          } else {
            setIptvOverlay("当前浏览器不支持 HLS 直播流");
            return;
          }
        } catch (err) {
          scheduleReconnectOrFailover(err?.message || "播放器初始化失败");
          return;
        }
      } else {
        video.src = streamUrl;
      }
      video.addEventListener("playing", () => {
        iptvDiagState.stallSince = 0;
        setIptvOverlay("");
        updateIptvDiagPanel();
      }, { once: true });
      video.addEventListener("error", () => scheduleReconnectOrFailover("媒体解码或网络失败"), { once: true });
      video.play().catch(() => setIptvOverlay("点击播放按钮开始观看"));
    }

    async function fetchSingleWebIptvSource(source, forceRefresh = false) {
      if (!forceRefresh && webIptvState.playlistCache.has(source.id)) {
        return webIptvState.playlistCache.get(source.id);
      }
      let proxyPath = "/api/iptv/proxy?url=" + encodeURIComponent(source.url);
      if (source.userAgent) proxyPath += "&ua=" + encodeURIComponent(source.userAgent);
      if (source.referer) proxyPath += "&referer=" + encodeURIComponent(source.referer);
      const res = await fetch(proxyPath);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "直播源加载失败 (" + res.status + ")");
      }
      const text = await res.text();
      const parsed = parseIptvPlaylist(text, source.name || "");
      webIptvState.playlistCache.set(source.id, parsed);
      return parsed;
    }

    async function loadMergedWebIptvPlaylists(forceRefresh = false) {
      if (!webIptvState.sources.length) {
        webIptvState.channels = [];
        renderWebIptvGroups();
        renderWebIptvChannels();
        renderSummary();
        return;
      }
      setIptvOverlay("正在合并加载全部 " + webIptvState.sources.length + " 个直播源…");
      const settled = await Promise.allSettled(
        webIptvState.sources.map((s) => fetchSingleWebIptvSource(s, forceRefresh))
      );
      const mergedMap = new Map();
      let firstEpg = "";
      let okCount = 0;
      for (const r of settled) {
        if (r.status !== "fulfilled" || !r.value) continue;
        okCount++;
        if (!firstEpg && r.value.epgUrl) firstEpg = r.value.epgUrl;
        for (const ch of r.value.channels || []) {
          const key = (ch.group || "默认频道") + "|" + String(ch.name || "").toLowerCase().replace(/\s+/g, "");
          let dst = mergedMap.get(key);
          if (!dst) {
            dst = {
              name: ch.name,
              group: ch.group,
              logo: ch.logo || "",
              tvgId: ch.tvgId || "",
              urls: [],
              sourceNames: [],
              catchups: [],
            };
            mergedMap.set(key, dst);
          }
          if (!dst.logo && ch.logo) dst.logo = ch.logo;
          if (!dst.tvgId && ch.tvgId) dst.tvgId = ch.tvgId;
          ch.urls.forEach((u, idx) => {
            if (!dst.urls.includes(u)) {
              dst.urls.push(u);
              dst.sourceNames.push(ch.sourceNames?.[idx] || "");
              dst.catchups.push(ch.catchups?.[idx] || null);
            }
          });
        }
      }
      webIptvState.channels = Array.from(mergedMap.values());
      renderWebIptvGroups();
      renderWebIptvChannels();
      renderSummary();
      setIptvOverlay(
        webIptvState.channels.length > 0
          ? "已合并 " + okCount + "/" + webIptvState.sources.length + " 个源，共 " + webIptvState.channels.length + " 个频道"
          : "未能从任何直播源解析到频道"
      );
      const epgTarget = webIptvState.epgUrl || firstEpg || "";
      if (epgTarget) loadWebIptvEpg(epgTarget);
    }

    async function loadWebIptvPlaylist(source, forceRefresh = false) {
      if (!source || !source.url) {
        webIptvState.channels = [];
        renderWebIptvGroups();
        renderWebIptvChannels();
        renderSummary();
        return;
      }
      if (!forceRefresh && webIptvState.playlistCache.has(source.id)) {
        const cached = webIptvState.playlistCache.get(source.id);
        webIptvState.channels = Array.isArray(cached) ? cached : (cached?.channels || []);
        renderWebIptvGroups();
        renderWebIptvChannels();
        renderSummary();
        if (webIptvState.epgUrl || cached?.epgUrl) {
          loadWebIptvEpg(webIptvState.epgUrl || cached?.epgUrl);
        }
        return;
      }
      setIptvOverlay("正在加载直播源「" + (source.name || "默认源") + "」…");
      try {
        const parsed = await fetchSingleWebIptvSource(source, forceRefresh);
        webIptvState.channels = parsed.channels;
        renderWebIptvGroups();
        renderWebIptvChannels();
        renderSummary();
        setIptvOverlay(parsed.channels.length > 0 ? "已加载 " + parsed.channels.length + " 个频道，请从右侧点击播放" : "未从该源解析到频道");
        const epgTarget = webIptvState.epgUrl || parsed.epgUrl || "";
        if (epgTarget) loadWebIptvEpg(epgTarget);
      } catch (err) {
        webIptvState.channels = [];
        renderWebIptvGroups();
        renderWebIptvChannels();
        renderSummary();
        setIptvOverlay(err?.message || "直播源解析失败");
      }
    }

    async function loadWebIptvSources(forcePlaylistRefresh = false) {
      if (!currentUser || webIptvState.loading) return;
      webIptvState.loading = true;
      try {
        const data = await api("/api/iptv/sources");
        webIptvState.sources = Array.isArray(data?.sources) ? data.sources : [];
        webIptvState.activeId = data?.activeId || (webIptvState.sources[0]?.id || "");
        webIptvState.epgUrl = data?.epgUrl || "";
        webIptvState.hideKeywords = Array.isArray(data?.hideKeywords) ? data.hideKeywords : [];
        webIptvState.customGroups = Array.isArray(data?.customGroups) ? data.customGroups : [];
        webIptvState.epgKeywords = Array.isArray(data?.epgKeywords) ? data.epgKeywords : [];
        webIptvState.loaded = true;
        const epgInput = document.getElementById("iptvEpgUrlInput");
        if (epgInput) epgInput.value = webIptvState.epgUrl;
        const hideEl = document.getElementById("iptvHideKwInput");
        if (hideEl) hideEl.value = webIptvState.hideKeywords.join(", ");
        const epgKwEl = document.getElementById("iptvEpgKwInput");
        if (epgKwEl) epgKwEl.value = webIptvState.epgKeywords.join(", ");
        const cgEl = document.getElementById("iptvCustomGroupsInput");
        if (cgEl) cgEl.value = webIptvState.customGroups.map((g) => g.group + "=" + g.keywords.join(",")).join("\n");
        renderWebIptvSources();
        if (webIptvState.activeId === IPTV_MERGED_ID && webIptvState.sources.length >= 2) {
          await loadMergedWebIptvPlaylists(forcePlaylistRefresh);
        } else {
          const activeSrc = webIptvState.sources.find((s) => s.id === webIptvState.activeId) || webIptvState.sources[0] || null;
          if (activeSrc) {
            await loadWebIptvPlaylist(activeSrc, forcePlaylistRefresh);
          } else {
            webIptvState.channels = [];
            renderWebIptvGroups();
            renderWebIptvChannels();
            renderSummary();
            setIptvOverlay("暂未配置直播源，请在上方输入链接保存并同步到电视端");
          }
        }
      } catch (err) {
        showToast(err.message);
      } finally {
        webIptvState.loading = false;
      }
    }

    document.getElementById("iptvBackLiveBtn")?.addEventListener("click", () => {
      if (webIptvState.activeChannelObj) {
        playWebIptvChannel(webIptvState.activeChannelObj, webIptvState.activeLineIdx, null);
      }
    });
    document.getElementById("iptvCatchupBtn")?.addEventListener("click", () => {
      webIptvState.catchupOpen = !webIptvState.catchupOpen;
      renderIptvCatchupPanel(webIptvState.activeChannelObj, webIptvState.activeLineIdx);
    });
    document.getElementById("iptvDiagBtn")?.addEventListener("click", () => {
      iptvDiagState.open = !iptvDiagState.open;
      if (iptvDiagState.open) {
        updateIptvDiagPanel();
        if (!iptvDiagState.timer) iptvDiagState.timer = setInterval(updateIptvDiagPanel, 1000);
      } else {
        document.getElementById("iptvDiagPanel")?.classList.add("hidden");
        if (iptvDiagState.timer) { clearInterval(iptvDiagState.timer); iptvDiagState.timer = null; }
      }
    });

    document.getElementById("iptvGuestLoginBtn")?.addEventListener("click", () => openAuthModal("login"));
    document.getElementById("iptvRefreshBtn")?.addEventListener("click", () => loadWebIptvSources(true));
    document.getElementById("iptvFavChannelBtn")?.addEventListener("click", () => toggleIptvFav(webIptvState.activeChannelObj));
    document.getElementById("iptvEpgForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!currentUser) { openAuthModal("login"); return; }
      const input = document.getElementById("iptvEpgUrlInput");
      const btn = document.getElementById("iptvSaveEpgBtn");
      const epgUrl = String(input?.value || "").trim();
      btn.disabled = true;
      btn.textContent = "保存中…";
      try {
        const res = await api("/api/iptv/sources", {
          method: "PUT",
          body: JSON.stringify({ epgUrl }),
        });
        webIptvState.epgUrl = res?.epgUrl || "";
        webIptvState.epgLoadedFor = "";
        if (webIptvState.epgUrl) {
          await loadWebIptvEpg(webIptvState.epgUrl);
          showToast("EPG 节目单地址已保存并云端同步");
        } else {
          webIptvState.epgChannels = {};
          renderWebIptvChannels();
          if (webIptvState.activeChannelObj) renderIptvNowEpg(webIptvState.activeChannelObj);
          showToast("已清空 EPG 地址");
        }
      } catch (err) {
        showToast(err.message || "保存 EPG 失败");
      } finally {
        btn.disabled = false;
        btn.textContent = "保存 EPG";
      }
    });
    document.getElementById("iptvChannelSearchInput")?.addEventListener("input", (e) => {
      webIptvState.searchKw = e.target.value || "";
      renderWebIptvChannels();
    });
    document.getElementById("iptvReloadStreamBtn")?.addEventListener("click", () => {
      if (webIptvState.activeChannelObj) {
        playWebIptvChannel(webIptvState.activeChannelObj, webIptvState.activeLineIdx);
      }
    });
    document.getElementById("iptvCopyStreamBtn")?.addEventListener("click", () => {
      const ch = webIptvState.activeChannelObj;
      const u = ch?.urls?.[webIptvState.activeLineIdx];
      if (u) copyText(u, "已复制频道流地址");
    });
    document.getElementById("iptvAddSourceForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!currentUser) {
        openAuthModal("login");
        return;
      }
      const nameInput = document.getElementById("iptvSrcNameInput");
      const urlInput = document.getElementById("iptvSrcUrlInput");
      const uaInput = document.getElementById("iptvSrcUaInput");
      const refInput = document.getElementById("iptvSrcRefererInput");
      const btn = document.getElementById("iptvAddSrcBtn");
      const url = (urlInput.value || "").trim();
      const userAgent = (uaInput?.value || "").trim();
      const referer = (refInput?.value || "").trim();
      if (!url) return;
      btn.disabled = true;
      btn.textContent = "同步中...";
      try {
        const res = await api("/api/iptv/sources", {
          method: "POST",
          body: JSON.stringify({
            name: (nameInput.value || "").trim() || "我的直播源",
            url,
            userAgent,
            referer,
          }),
        });
        nameInput.value = "";
        urlInput.value = "";
        if (uaInput) uaInput.value = "";
        if (refInput) refInput.value = "";
        webIptvState.sources = Array.isArray(res.sources) ? res.sources : [];
        webIptvState.activeId = res.activeId || res.source?.id || "";
        webIptvState.loaded = true;
        webIptvState.selectedGroup = "全部";
        renderWebIptvSources();
        const activeSrc = webIptvState.sources.find((s) => s.id === webIptvState.activeId) || res.source;
        if (activeSrc) await loadWebIptvPlaylist(activeSrc, true);
        showToast("直播源已保存到云端，电视端登录同账号即可同步显示");
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "保存并云同步";
      }
    });

    /* ==================== Smart Import Center & Watch Stats Heartbeat ==================== */
    function detectSmartImportKind(rawText) {
      const s = String(rawText || "").trim();
      if (!s) return { kind: "empty", label: "等待输入" };
      if (s.startsWith("[") || s.startsWith("{")) {
        try {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed) || (parsed && (Array.isArray(parsed.items) || Array.isArray(parsed.sources)))) {
            return { kind: "backup", label: "云中TV 备份 JSON" };
          }
        } catch {}
      }
      if (/^https?:\/\/\S+/i.test(s) && !s.includes("\n")) {
        const lower = s.toLowerCase();
        if (lower.includes("epg") || lower.endsWith(".xml") || lower.endsWith(".xml.gz")) {
          return { kind: "epg", label: "XMLTV EPG 节目单链接" };
        }
        return { kind: "iptv", label: "IPTV 直播源链接 (M3U/TXT)" };
      }
      if (s.includes("#EXTM3U") || s.includes("#EXTINF") || s.includes("#genre#")) {
        return { kind: "iptv_text", label: "IPTV 歌单文本（建议提供链接）" };
      }
      return { kind: "unknown", label: "未识别格式" };
    }

    (function wireSmartImport() {
      const backdrop = document.getElementById("smartImportBackdrop");
      const input = document.getElementById("smartImportInput");
      const nameInput = document.getElementById("smartImportNameInput");
      const badge = document.getElementById("smartImportBadge");
      const errEl = document.getElementById("smartImportError");
      const submitBtn = document.getElementById("smartImportSubmitBtn");
      const fileInput = document.getElementById("smartImportFile");
      if (!backdrop || !input || !badge) return;

      const updateBadge = () => {
        badge.textContent = detectSmartImportKind(input.value).label;
        if (errEl) errEl.textContent = "";
      };

      const closeModal = () => {
        backdrop.classList.add("hidden");
        syncBodyScrollLock();
      };

      document.getElementById("smartImportBtn")?.addEventListener("click", () => {
        moreMenu.classList.add("hidden");
        backdrop.classList.remove("hidden");
        syncBodyScrollLock();
        updateBadge();
      });
      document.getElementById("closeSmartImportX")?.addEventListener("click", closeModal);
      backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeModal(); });
      input.addEventListener("input", updateBadge);
      fileInput?.addEventListener("change", async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        input.value = await f.text();
        if (nameInput && !nameInput.value.trim()) nameInput.value = f.name.replace(/\.[^.]+$/, "");
        updateBadge();
        e.target.value = "";
      });

      submitBtn?.addEventListener("click", async () => {
        const val = (input.value || "").trim();
        const detected = detectSmartImportKind(val);
        if (!val) {
          if (errEl) errEl.textContent = "请先粘贴链接、JSON 内容或选择文件";
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = "导入中...";
        if (errEl) errEl.textContent = "";
        try {
          if (detected.kind === "iptv") {
            const res = await api("/api/iptv/sources", {
              method: "POST",
              body: JSON.stringify({
                name: (nameInput?.value || "").trim() || "智能导入直播源",
                url: val,
              }),
            });
            webIptvState.sources = Array.isArray(res.sources) ? res.sources : [];
            webIptvState.activeId = res.activeId || res.source?.id || "";
            webIptvState.loaded = true;
            renderWebIptvSources();
            showToast("已智能导入 IPTV 直播源", { level: "success" });
            input.value = "";
            closeModal();
          } else if (detected.kind === "epg") {
            await api("/api/iptv/sources", {
              method: "PUT",
              body: JSON.stringify({ epgUrl: val }),
            });
            showToast("已智能配置 EPG 节目单链接", { level: "success" });
            input.value = "";
            closeModal();
          } else if (detected.kind === "backup") {
            const parsed = JSON.parse(val);
            const items = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.items) ? parsed.items : []);
            if (items.length === 0) throw new Error("备份 JSON 中未找到有效片单条目");
            await api("/api/anime/import", {
              method: "POST",
              body: JSON.stringify({ items }),
            });
            await loadItems();
            showToast("已智能导入 " + items.length + " 条片单记录", { level: "success" });
            input.value = "";
            closeModal();
          } else {
            throw new Error(detected.kind === "iptv_text" ? "Web 端请粘贴 M3U/TXT 订阅链接以云端同步" : "未能识别内容类型，请检查链接或 JSON 格式");
          }
        } catch (err) {
          if (errEl) errEl.textContent = err.message || "导入失败";
          showToast(err.message || "导入失败", { level: "error" });
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = "一键识别并导入";
        }
      });
    })();

    // Periodic 60s watch-stats heartbeat for active VOD / IPTV playback
    setInterval(() => {
      if (!currentUser) return;
      const vod = document.getElementById("dplayerVideo");
      const live = document.getElementById("iptvVideo");
      let mediaType = "";
      if (vod && !vod.paused && !vod.ended && vod.readyState >= 2) {
        mediaType = playSession?.mediaType || "anime";
      } else if (live && !live.paused && !live.ended && live.readyState >= 2) {
        mediaType = "live";
      }
      if (!mediaType) return;
      api("/api/watch-stats/ping", {
        method: "POST",
        body: JSON.stringify({ deltaSec: 60, mediaType }),
      }).catch(() => {});
    }, 60000);

    // HulTV-inspired: Xtream Codes, Channel Rules, EPG Highlights, Subtitle Styles & AI Translate
    document.getElementById("iptvToggleXtreamBtn")?.addEventListener("click", () => {
      document.getElementById("iptvXtreamForm")?.classList.toggle("hidden");
    });
    document.getElementById("iptvToggleRulesBtn")?.addEventListener("click", () => {
      document.getElementById("iptvRulesPanel")?.classList.toggle("hidden");
    });
    document.getElementById("iptvToggleHighlightsBtn")?.addEventListener("click", () => {
      const p = document.getElementById("iptvHighlightsPanel");
      if (!p) return;
      p.classList.toggle("hidden");
      if (!p.classList.contains("hidden")) renderWebEpgHighlights();
    });

    function renderWebEpgHighlights() {
      const panel = document.getElementById("iptvHighlightsPanel");
      if (!panel) return;
      panel.innerHTML = "";
      const nowSec = Date.now() / 1000;
      const followed = (webIptvState.epgKeywords || []).map((k) => k.toLowerCase()).filter(Boolean);
      const curated = ["体育", "足球", "篮球", "欧冠", "英超", "F1", "新闻", "纪录片", "电影"];
      const hits = [];
      for (const ch of webIptvState.channels || []) {
        const normKey = normalizeWebEpgKey(ch.tvgId || "") || normalizeWebEpgKey(ch.name || "");
        const list = webIptvState.epgChannels?.[normKey] || [];
        const cur = list.find((p) => p && nowSec >= p.start && nowSec < p.end);
        if (!cur) continue;
        const hay = ((cur.title || "") + " " + (ch.name || "")).toLowerCase();
        const isFol = followed.some((k) => hay.includes(k));
        const isCur = curated.some((k) => hay.includes(k.toLowerCase()));
        if (isFol || isCur) hits.push({ ch, prog: cur, isFol });
      }
      hits.sort((a, b) => (b.isFol ? 1 : 0) - (a.isFol ? 1 : 0));
      if (hits.length === 0) {
        panel.textContent = "暂无匹配的热播/追节目单（先配置 EPG 链接或添加关键词）。";
        return;
      }
      for (const item of hits.slice(0, 18)) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "iptv-hl-chip" + (item.isFol ? " followed" : "");
        const t = document.createElement("strong");
        t.textContent = (item.isFol ? "★ " : "") + (item.prog.title || "");
        const sm = document.createElement("small");
        sm.textContent = item.ch.name + " · 正在播";
        b.appendChild(t);
        b.appendChild(sm);
        b.addEventListener("click", () => playWebIptvChannel(item.ch, pickBestLineIndex(item.ch, 0)));
        panel.appendChild(b);
      }
    }

    document.getElementById("iptvXtreamForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!currentUser) { openAuthModal("login"); return; }
      const rawSrv = (document.getElementById("iptvXtServerInput")?.value || "").trim();
      const user = (document.getElementById("iptvXtUserInput")?.value || "").trim();
      const pass = (document.getElementById("iptvXtPassInput")?.value || "").trim();
      const name = (document.getElementById("iptvXtNameInput")?.value || "").trim() || "Xtream 直播源";
      if (!rawSrv || !user || !pass) return;
      const base = (/^https?:\/\//i.test(rawSrv) ? rawSrv : "http://" + rawSrv).replace(/\/+$/, "");
      const m3uUrl = base + "/get.php?username=" + encodeURIComponent(user) + "&password=" + encodeURIComponent(pass) + "&type=m3u_plus&output=ts";
      const epgUrl = base + "/xmltv.php?username=" + encodeURIComponent(user) + "&password=" + encodeURIComponent(pass);
      try {
        await api("/api/iptv/sources", { method: "POST", body: JSON.stringify({ name, url: m3uUrl }) });
        await api("/api/iptv/sources", { method: "PUT", body: JSON.stringify({ epgUrl }) });
        document.getElementById("iptvXtreamForm")?.classList.add("hidden");
        showToast("Xtream 直播源与 EPG 已云端同步", { level: "success" });
        await loadWebIptvSources(true);
      } catch (err) {
        showToast(err.message || "Xtream 添加失败", { level: "error" });
      }
    });

    document.getElementById("iptvSaveRulesBtn")?.addEventListener("click", async () => {
      if (!currentUser) { openAuthModal("login"); return; }
      const splitKw = (s) => String(s || "").split(/[,，]/).map((x) => x.trim()).filter(Boolean);
      const hideKeywords = splitKw(document.getElementById("iptvHideKwInput")?.value);
      const epgKeywords = splitKw(document.getElementById("iptvEpgKwInput")?.value);
      const rawGroups = String(document.getElementById("iptvCustomGroupsInput")?.value || "").split(/\r?\n/);
      const customGroups = [];
      for (const line of rawGroups) {
        const idx = line.indexOf("=");
        if (idx <= 0) continue;
        const g = line.slice(0, idx).trim();
        const kws = splitKw(line.slice(idx + 1));
        if (g && kws.length > 0) customGroups.push({ group: g, keywords: kws });
      }
      try {
        await api("/api/iptv/sources", {
          method: "PUT",
          body: JSON.stringify({ hideKeywords, customGroups, epgKeywords }),
        });
        webIptvState.hideKeywords = hideKeywords;
        webIptvState.customGroups = customGroups;
        webIptvState.epgKeywords = epgKeywords;
        renderWebIptvGroups();
        renderWebIptvChannels();
        showToast("频道规则与追节目关键词已云端同步", { level: "success" });
      } catch (err) {
        showToast(err.message || "保存规则失败", { level: "error" });
      }
    });

    const SUB_STYLES = ["standard", "yellow", "large"];
    const SUB_STYLE_LABELS = { standard: "标准白字", yellow: "黄字黑边", large: "大号高对比" };
    let curSubStyleIdx = 0;
    document.getElementById("iptvSubStyleBtn")?.addEventListener("click", () => {
      curSubStyleIdx = (curSubStyleIdx + 1) % SUB_STYLES.length;
      const preset = SUB_STYLES[curSubStyleIdx];
      ["iptvVideo", "dplayerVideo"].forEach((id) => {
        const v = document.getElementById(id);
        if (!v) return;
        v.classList.remove("sub-yellow", "sub-large");
        if (preset === "yellow") v.classList.add("sub-yellow");
        if (preset === "large") v.classList.add("sub-large");
      });
      showToast("字幕样式：" + SUB_STYLE_LABELS[preset], { level: "info", duration: 1600 });
    });

    document.getElementById("iptvAiTranslateBtn")?.addEventListener("click", async () => {
      const ch = webIptvState.activeChannelObj;
      if (!ch) { showToast("请先播放一个频道", { level: "warning" }); return; }
      const v = document.getElementById("iptvVideo");
      let text = "";
      if (v && v.textTracks) {
        for (const t of v.textTracks) {
          if (t.mode === "showing" && t.activeCues && t.activeCues.length > 0) {
            text = Array.from(t.activeCues).map((c) => c.text || "").join(" ").trim();
            if (text) break;
          }
        }
      }
      if (!text) {
        const epgKey = normalizeWebEpgKey(ch.tvgId || "") || normalizeWebEpgKey(ch.name || "");
        const now = Date.now() / 1000;
        const cur = (webIptvState.epgChannels?.[epgKey] || []).find((p) => p && now >= p.start && now < p.end);
        text = cur?.title || ch.name;
      }
      showToast("正在 AI 翻译…", { level: "info", duration: 1800 });
      try {
        const res = await api("/api/ai/translate-subtitle", {
          method: "POST",
          body: JSON.stringify({ text, targetLang: "zh" }),
        });
        showToast("译：" + (res.translatedText || text), { level: "success", duration: 5000 });
      } catch (err) {
        showToast(err.message || "AI 翻译失败", { level: "error" });
      }
    });

    initApp();
