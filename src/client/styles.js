export const APP_CSS = `
    :root {
      color-scheme: light;
      --bg: #f3f5fb;
      --surface: rgba(255, 255, 255, 0.86);
      --surface-solid: #ffffff;
      --surface-soft: rgba(241, 245, 252, 0.82);
      --note-bg: rgba(248, 250, 255, 0.94);
      --glass-highlight: rgba(255, 255, 255, 0.88);
      --text: #0f172a;
      --text-secondary: #334155;
      --muted: #64748b;
      --border: rgba(148, 163, 184, 0.22);
      --border-strong: rgba(99, 102, 241, 0.28);
      --accent: #5263f8;
      --accent-2: #8b5cf6;
      --accent-grad: linear-gradient(135deg, #5263f8 0%, #7b5cff 55%, #9353f8 100%);
      --accent-soft: rgba(82, 99, 248, 0.11);
      --blue: #2563eb;
      --blue-soft: rgba(59, 130, 246, 0.13);
      --amber: #d97706;
      --amber-dot: #f59e0b;
      --amber-soft: rgba(245, 158, 11, 0.14);
      --green: #059669;
      --green-dot: #10b981;
      --green-soft: rgba(16, 185, 129, 0.14);
      --green-grad: linear-gradient(90deg, #10b981 0%, #34d399 100%);
      --slate: #64748b;
      --slate-soft: rgba(100, 116, 139, 0.13);
      --gold: #d97706;
      --gold-soft: linear-gradient(135deg, rgba(251, 191, 36, 0.22), rgba(245, 158, 11, 0.12));
      --pink: #db2777;
      --pink-soft: rgba(236, 72, 153, 0.12);
      --teal: #0d9488;
      --teal-soft: rgba(13, 148, 136, 0.14);
      --danger: #e11d48;
      --danger-soft: rgba(225, 29, 72, 0.1);
      --shimmer-base: rgba(148, 163, 184, 0.14);
      --shimmer-hi: rgba(255, 255, 255, 0.56);
      --shadow-sm: inset 0 1px 0 var(--glass-highlight), 0 2px 10px rgba(15, 23, 42, 0.045);
      --shadow: inset 0 1px 0 var(--glass-highlight), 0 12px 32px rgba(15, 23, 42, 0.075);
      --shadow-hover: inset 0 1px 0 var(--glass-highlight), 0 20px 44px rgba(82, 99, 248, 0.17);
      --radius: 16px;
    }

    html[data-theme="dark"] {
      color-scheme: dark;
      --bg: #070b14;
      --surface: rgba(17, 25, 43, 0.78);
      --surface-solid: #11192b;
      --surface-soft: rgba(25, 36, 58, 0.82);
      --note-bg: rgba(11, 17, 32, 0.72);
      --glass-highlight: rgba(255, 255, 255, 0.09);
      --text: #f8fafc;
      --text-secondary: #cbd5e1;
      --muted: #8ea0b8;
      --border: rgba(148, 163, 184, 0.15);
      --border-strong: rgba(129, 140, 248, 0.34);
      --accent: #818cf8;
      --accent-2: #a78bfa;
      --accent-grad: linear-gradient(135deg, #6366f1 0%, #8b5cf6 55%, #a855f7 100%);
      --accent-soft: rgba(129, 140, 248, 0.16);
      --blue: #60a5fa;
      --blue-soft: rgba(96, 165, 250, 0.17);
      --amber: #fbbf24;
      --amber-dot: #fbbf24;
      --amber-soft: rgba(251, 191, 36, 0.16);
      --green: #34d399;
      --green-dot: #34d399;
      --green-soft: rgba(52, 211, 153, 0.16);
      --green-grad: linear-gradient(90deg, #10b981 0%, #34d399 100%);
      --slate: #94a3b8;
      --slate-soft: rgba(148, 163, 184, 0.15);
      --gold: #fbbf24;
      --gold-soft: linear-gradient(135deg, rgba(251, 191, 36, 0.24), rgba(245, 158, 11, 0.13));
      --pink: #f472b6;
      --pink-soft: rgba(244, 114, 182, 0.16);
      --teal: #2dd4bf;
      --teal-soft: rgba(45, 212, 191, 0.16);
      --danger: #fb7185;
      --danger-soft: rgba(251, 113, 133, 0.14);
      --shimmer-base: rgba(148, 163, 184, 0.11);
      --shimmer-hi: rgba(148, 163, 184, 0.22);
      --shadow-sm: inset 0 1px 0 var(--glass-highlight), 0 4px 14px rgba(0, 0, 0, 0.32);
      --shadow: inset 0 1px 0 var(--glass-highlight), 0 16px 38px rgba(0, 0, 0, 0.44);
      --shadow-hover: inset 0 1px 0 var(--glass-highlight), 0 22px 46px rgba(99, 102, 241, 0.26);
    }

    * { box-sizing: border-box; }
    html, .detail-modal, .modal, .admin-list, .bgm-results, .annual-review-modal .review-page {
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }
    html::-webkit-scrollbar,
    .detail-modal::-webkit-scrollbar,
    .modal::-webkit-scrollbar,
    .admin-list::-webkit-scrollbar,
    .bgm-results::-webkit-scrollbar,
    .annual-review-modal .review-page::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }
    html::-webkit-scrollbar-thumb,
    .detail-modal::-webkit-scrollbar-thumb,
    .modal::-webkit-scrollbar-thumb,
    .admin-list::-webkit-scrollbar-thumb,
    .bgm-results::-webkit-scrollbar-thumb,
    .annual-review-modal .review-page::-webkit-scrollbar-thumb {
      background: var(--border-strong);
      border-radius: 999px;
    }
    html::-webkit-scrollbar-track,
    .detail-modal::-webkit-scrollbar-track,
    .modal::-webkit-scrollbar-track,
    .admin-list::-webkit-scrollbar-track,
    .bgm-results::-webkit-scrollbar-track,
    .annual-review-modal .review-page::-webkit-scrollbar-track {
      background: transparent;
    }
    :focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    input:focus-visible, select:focus-visible, textarea:focus-visible {
      outline: none;
    }

    body {
      margin: 0;
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      background-color: var(--bg);
      color: var(--text);
      line-height: 1.55;
      min-height: 100vh;
      -webkit-font-smoothing: antialiased;
      position: relative;
      overflow-x: hidden;
    }
    body::before {
      content: "";
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: -1;
      background-image:
        radial-gradient(at 6% 4%, rgba(82, 99, 248, 0.15) 0px, transparent 50%),
        radial-gradient(at 92% 6%, rgba(236, 72, 153, 0.11) 0px, transparent 44%),
        radial-gradient(at 52% 96%, rgba(56, 189, 248, 0.11) 0px, transparent 54%);
    }
    html[data-theme="dark"] body::before {
      background-image:
        radial-gradient(at 8% 4%, rgba(99, 102, 241, 0.24) 0px, transparent 48%),
        radial-gradient(at 90% 10%, rgba(236, 72, 153, 0.13) 0px, transparent 44%),
        radial-gradient(at 50% 96%, rgba(14, 165, 233, 0.14) 0px, transparent 54%);
    }
    body.modal-open { overflow: hidden; }

    .hidden { display: none !important; }
    .img-fade {
      opacity: 0;
      transition: opacity 0.24s ease, transform 0.28s ease;
    }
    .img-fade.loaded {
      opacity: 1;
    }
    @keyframes viewFadeIn {
      from { opacity: 0; transform: translateY(5px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .view-enter {
      animation: viewFadeIn 0.22s ease-out;
    }
    /* 海报墙错峰入场：最多延后 12 张，避免长列表出现"排队"感 */
    @keyframes posterIn {
      from { opacity: 0; transform: translateY(10px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .poster-card {
      animation: posterIn 0.34s cubic-bezier(0.22, 1, 0.36, 1) backwards;
    }
    .poster-card:nth-child(1) { animation-delay: 0s; }
    .poster-card:nth-child(2) { animation-delay: 0.022s; }
    .poster-card:nth-child(3) { animation-delay: 0.044s; }
    .poster-card:nth-child(4) { animation-delay: 0.066s; }
    .poster-card:nth-child(5) { animation-delay: 0.088s; }
    .poster-card:nth-child(6) { animation-delay: 0.11s; }
    .poster-card:nth-child(7) { animation-delay: 0.132s; }
    .poster-card:nth-child(8) { animation-delay: 0.154s; }
    .poster-card:nth-child(9) { animation-delay: 0.176s; }
    .poster-card:nth-child(10) { animation-delay: 0.198s; }
    .poster-card:nth-child(11) { animation-delay: 0.22s; }
    .poster-card:nth-child(n+12) { animation-delay: 0.242s; }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        transition-duration: 0.01ms !important;
      }
      .img-fade { opacity: 1; }
    }
    button, input, select, textarea { font: inherit; color: inherit; }

    button {
      cursor: pointer;
      border: 1px solid var(--border);
      background: var(--surface);
      backdrop-filter: blur(10px);
      border-radius: 11px;
      padding: 8px 13px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: transform 0.14s ease, border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
    }
    button:hover:not(:disabled) {
      border-color: var(--border-strong);
      transform: translateY(-1px);
    }
    button:active:not(:disabled) { transform: translateY(0); }
    button:disabled { opacity: 0.45; cursor: not-allowed; }

    button.primary {
      background: var(--accent-grad);
      color: #fff;
      border-color: transparent;
      font-weight: 600;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 6px 20px rgba(82, 99, 248, 0.28);
    }
    button.primary:hover:not(:disabled) {
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3), 0 10px 26px rgba(82, 99, 248, 0.4);
      opacity: 0.97;
    }

    button.icon-btn {
      width: 38px;
      height: 38px;
      padding: 0;
      border-radius: 11px;
    }

    button.ghost-btn {
      background: transparent;
      border-color: transparent;
      backdrop-filter: none;
      color: var(--muted);
      padding: 6px 9px;
      border-radius: 9px;
      font-size: 12px;
    }
    button.ghost-btn:hover:not(:disabled) {
      background: var(--surface-soft);
      color: var(--text);
      border-color: transparent;
      transform: none;
    }
    button.ghost-btn.danger:hover:not(:disabled) {
      background: var(--danger-soft);
      color: var(--danger);
    }

    input, select, textarea {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 11px;
      padding: 9px 13px;
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    select option {
      background: var(--surface-solid);
      color: var(--text);
    }
    input:focus, select:focus, textarea:focus {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }

    svg.ico {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
      stroke: currentColor;
      fill: none;
      stroke-width: 1.9;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    /* Initial boot splash */
    .boot-wrap {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
      padding: 20px;
      color: var(--muted);
      font-size: 13.5px;
    }
    .boot-badge {
      animation: pulse 1.3s ease-in-out infinite;
      margin: 0;
    }

    /* Auth badge & shared login form layout */
    .login-badge {
      width: 54px;
      height: 54px;
      margin: 0 auto 14px;
      border-radius: 0;
      background: transparent;
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: visible;
      box-shadow: none;
    }
    .login-badge svg.ico { width: 26px; height: 26px; }
    .login-form { display: flex; flex-direction: column; gap: 12px; text-align: left; }
    .pw-field { position: relative; display: flex; align-items: center; }
    .pw-field input { width: 100%; padding-right: 42px; }
    .pw-toggle {
      position: absolute;
      right: 6px;
      width: 30px;
      height: 30px;
      padding: 0;
      border: none;
      background: transparent;
      backdrop-filter: none;
      color: var(--muted);
      border-radius: 8px;
    }
    .pw-toggle:hover { color: var(--text); transform: none; }
    .error-msg { color: var(--danger); font-size: 13px; min-height: 18px; text-align: center; }

    /* Main container */
    .container {
      max-width: 1220px;
      margin: 0 auto;
      padding: 24px 18px 64px;
    }

    /* Topbar */
    .topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 16px;
    }
    .brand { display: flex; align-items: center; gap: 13px; }
    .brand-logo {
      width: 44px;
      height: 44px;
      border-radius: 0;
      background: transparent;
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: none;
      flex-shrink: 0;
      position: relative;
      overflow: visible;
    }
    .brand-icon-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
      filter: drop-shadow(0 4px 10px rgba(15, 23, 42, 0.22));
      transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), filter 0.24s ease;
    }
    .brand:hover .brand-icon-img {
      transform: translateY(-1px) scale(1.04);
      filter: drop-shadow(0 6px 14px rgba(82, 99, 248, 0.3));
    }
    .brand-logo svg.ico { width: 22px; height: 22px; position: relative; z-index: 1; }
    .brand-text h1 {
      margin: 0;
      font-size: 21.5px;
      font-weight: 800;
      letter-spacing: -0.025em;
      line-height: 1.25;
      background: linear-gradient(135deg, var(--text) 35%, var(--accent) 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .brand-text span {
      display: block;
      margin-top: 2px;
      font-size: 13px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }

    .actions {
      display: flex;
      align-items: center;
      gap: 8px;
      position: relative;
      flex-wrap: wrap;
    }

    /* 3-mode segmented view switch */
    .view-switch {
      display: inline-flex;
      align-items: center;
      padding: 3px;
      border-radius: 11px;
      background: var(--surface);
      backdrop-filter: blur(10px);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-sm);
      gap: 2px;
    }
    .view-switch-btn {
      width: 32px;
      height: 30px;
      padding: 0;
      border: none;
      border-radius: 8px;
      background: transparent;
      backdrop-filter: none;
      color: var(--muted);
    }
    .view-switch-btn:hover:not(:disabled) {
      color: var(--text);
      background: var(--surface-soft);
      transform: none;
    }
    .view-switch-btn.active {
      background: var(--accent-soft);
      color: var(--accent);
    }

    .menu-wrap { position: relative; }
    .dropdown-menu {
      position: absolute;
      right: 0;
      top: calc(100% + 8px);
      width: 210px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 6px;
      box-shadow: var(--shadow);
      z-index: 40;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .dropdown-item {
      width: 100%;
      justify-content: flex-start;
      border: none;
      background: transparent;
      backdrop-filter: none;
      padding: 9px 11px;
      border-radius: 9px;
      font-size: 13.5px;
      color: var(--text-secondary);
    }
    .dropdown-item:hover {
      background: var(--surface-soft);
      color: var(--text);
      transform: none;
    }
    .dropdown-item.danger { color: var(--danger); }
    .dropdown-item.danger:hover { background: var(--danger-soft); }
    .dropdown-sep { height: 1px; background: var(--border); margin: 4px 6px; }
    .dropdown-user-header {
      padding: 8px 11px 6px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 12.5px;
      color: var(--muted);
    }
    .dropdown-user-name {
      font-weight: 700;
      color: var(--text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* User badge & Guest CTA */
    .user-chip {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 11px 5px 7px;
      border-radius: 999px;
      background: var(--surface);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-sm);
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
      max-width: 180px;
    }
    .user-chip-avatar {
      width: 24px;
      height: 24px;
      border-radius: 999px;
      background: var(--accent-grad);
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-weight: 750;
      flex-shrink: 0;
    }
    .user-chip-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .role-badge {
      font-size: 10.5px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      flex-shrink: 0;
    }
    .guest-cta-card {
      max-width: 480px;
      margin: 44px auto;
      padding: 34px 28px;
      text-align: center;
      background: var(--surface);
      backdrop-filter: blur(16px);
      border: 1px solid var(--border);
      border-radius: 22px;
      box-shadow: var(--shadow);
    }
    .guest-cta-card h2 {
      margin: 10px 0 8px;
      font-size: 20px;
      font-weight: 750;
    }
    .guest-cta-card p {
      margin: 0 0 22px;
      font-size: 13.5px;
      line-height: 1.65;
      color: var(--muted);
    }
    .guest-cta-actions {
      display: flex;
      justify-content: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    /* Auth Modal */
    .modal.auth-modal {
      max-width: 420px;
    }
    .login-form input {
      width: 100%;
    }
    .sync-check-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px 16px;
      align-items: center;
      font-size: 13px;
      color: var(--text);
    }
    .sync-check-row label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      user-select: none;
    }
    .sync-check-row input[type="checkbox"] {
      width: 15px;
      height: 15px;
      accent-color: var(--accent);
    }
    .sync-hint {
      font-size: 12px;
      color: var(--muted);
      line-height: 1.5;
      margin-top: 4px;
    }
    .sync-result-box {
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface-soft);
      font-size: 12.5px;
      line-height: 1.6;
      color: var(--text);
    }
    .sync-result-box.is-error {
      border-color: rgba(239, 68, 68, 0.35);
      color: #ef4444;
    }
    .modal.calendar-modal { max-width: 860px; }
    .modal.webhook-modal { max-width: 620px; }
    .cal-day-tabs {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }
    .cal-day-tab {
      position: relative;
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--surface-soft);
      color: var(--muted);
    }
    .cal-day-tab.active {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
    .cal-day-tab.is-today::after {
      content: "";
      display: inline-block;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #10b981;
      margin-left: 5px;
      vertical-align: middle;
    }
    .cal-day-tab.active.is-today::after { background: #fff; }
    .cal-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 12px;
      max-height: 62vh;
      overflow-y: auto;
      padding: 2px;
    }
    .cal-card {
      background: var(--surface-soft);
      border: 1px solid var(--border);
      border-radius: 13px;
      overflow: hidden;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      box-shadow: var(--shadow-sm);
      transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.18s ease, box-shadow 0.18s ease;
    }
    .cal-card:hover {
      transform: translateY(-3px);
      border-color: var(--accent);
      box-shadow: var(--shadow);
    }
    .cal-cover {
      position: relative;
      width: 100%;
      aspect-ratio: 2 / 3;
      background: var(--surface-soft);
      overflow: hidden;
    }
    .cal-cover img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .cal-badge-mine {
      position: absolute;
      left: 6px;
      top: 6px;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 700;
      background: rgba(16, 185, 129, 0.92);
      color: #fff;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
    }
    .cal-badge-score {
      position: absolute;
      right: 6px;
      top: 6px;
      padding: 2px 6px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 700;
      background: rgba(15, 23, 42, 0.78);
      color: #fbbf24;
    }
    .cal-body {
      padding: 8px 9px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .cal-title {
      font-size: 12.5px;
      font-weight: 650;
      color: var(--text);
      line-height: 1.35;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .cal-meta {
      font-size: 11px;
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .wh-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-bottom: 14px;
    }
    .wh-url-row {
      display: flex;
      gap: 6px;
      align-items: center;
    }
    .wh-url-row input {
      flex: 1;
      min-width: 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
    }
    .wh-logs {
      max-height: 180px;
      overflow-y: auto;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--surface-soft);
      padding: 8px 10px;
      font-size: 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .wh-log-row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 6px;
      border-bottom: 1px dashed var(--border);
    }
    .wh-log-row:last-child { border-bottom: none; padding-bottom: 0; }
    .auth-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      padding: 4px;
      border-radius: 12px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      gap: 4px;
      margin-bottom: 16px;
    }
    .auth-tab {
      border: none;
      background: transparent;
      backdrop-filter: none;
      border-radius: 9px;
      padding: 8px 12px;
      font-size: 13.5px;
      font-weight: 650;
      color: var(--muted);
    }
    .auth-tab:hover:not(:disabled) { color: var(--text); transform: none; }
    .auth-tab.active {
      background: var(--surface-solid);
      color: var(--accent);
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
    }
    .auth-hint {
      font-size: 12.5px;
      line-height: 1.5;
      padding: 9px 12px;
      border-radius: 10px;
      background: var(--accent-soft);
      color: var(--text-secondary);
      margin-bottom: 2px;
    }
    .auth-hint.warn {
      background: var(--danger-soft);
      color: var(--danger);
    }
    .field-label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      margin-bottom: 5px;
    }

    /* Admin Modal */
    .modal.admin-modal {
      max-width: 720px;
    }
    .admin-section {
      padding: 15px 16px;
      border-radius: 15px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      margin-bottom: 14px;
    }
    .admin-section:last-child { margin-bottom: 0; }
    .admin-section-title {
      margin: 0 0 10px;
      font-size: 14px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .admin-section-sub {
      font-size: 12px;
      font-weight: 500;
      color: var(--muted);
    }
    .mode-switcher {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .mode-pill {
      padding: 10px 10px;
      border-radius: 11px;
      border: 1px solid var(--border);
      background: var(--surface-solid);
      color: var(--text-secondary);
      font-size: 13px;
      font-weight: 600;
      text-align: center;
      flex-direction: column;
      gap: 3px;
    }
    .mode-pill small {
      font-size: 11px;
      font-weight: 500;
      color: var(--muted);
    }
    .mode-pill.active {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent);
    }
    .mode-pill.active small { color: var(--accent); opacity: 0.85; }
    .invite-create-row {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) 96px minmax(0, 1.1fr) auto;
      gap: 8px;
      margin-bottom: 12px;
      align-items: center;
    }
    .invite-create-row input,
    .invite-create-row select {
      min-width: 0;
      width: 100%;
    }
    .invite-create-row button {
      white-space: nowrap;
    }
    .admin-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 240px;
      overflow-y: auto;
    }
    .admin-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 11px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      flex-wrap: wrap;
    }
    .admin-row-info {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      flex: 1;
    }
    .admin-row-main {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 13.5px;
      font-weight: 700;
    }
    .admin-row-meta {
      font-size: 11.5px;
      color: var(--muted);
    }
    .admin-row-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .admin-row-actions button {
      padding: 5px 9px;
      font-size: 12px;
      border-radius: 8px;
    }
    .invite-code-tag {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 13px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 7px;
      background: var(--accent-soft);
      color: var(--accent);
      letter-spacing: 0.03em;
    }
    .status-pill-ok {
      font-size: 11px;
      font-weight: 650;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--green-soft);
      color: var(--green);
    }
    .status-pill-ban {
      font-size: 11px;
      font-weight: 650;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--danger-soft);
      color: var(--danger);
    }
    .admin-empty {
      text-align: center;
      padding: 16px 10px;
      font-size: 12.5px;
      color: var(--muted);
    }

    /* Site-wide ranking leaderboard */
    .ranking-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 16px;
    }
    .ranking-filters {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .ranking-pill-group {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
    .ranking-tools {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .ranking-search {
      width: 215px;
      padding: 7px 11px;
      font-size: 13px;
      backdrop-filter: blur(10px);
    }
    .ranking-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .ranking-row {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      padding: 13px 16px;
      background: var(--surface);
      backdrop-filter: blur(12px);
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: var(--shadow-sm);
      cursor: pointer;
      contain: layout style;
      transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
    }
    .ranking-row:hover {
      transform: translateY(-2px);
      box-shadow: var(--shadow);
      border-color: var(--border-strong);
    }
    .ranking-row.top-1 {
      border-left: 3.5px solid #f59e0b;
      background: linear-gradient(135deg, rgba(251, 191, 36, 0.11) 0%, var(--surface) 44%);
    }
    .ranking-row.top-2 {
      border-left: 3.5px solid #94a3b8;
      background: linear-gradient(135deg, rgba(148, 163, 184, 0.1) 0%, var(--surface) 44%);
    }
    .ranking-row.top-3 {
      border-left: 3.5px solid #d97706;
      background: linear-gradient(135deg, rgba(217, 119, 6, 0.09) 0%, var(--surface) 44%);
    }
    html[data-theme="dark"] .ranking-row.top-1 {
      background: linear-gradient(135deg, rgba(251, 191, 36, 0.14) 0%, var(--surface) 48%);
    }
    html[data-theme="dark"] .ranking-row.top-2 {
      background: linear-gradient(135deg, rgba(148, 163, 184, 0.13) 0%, var(--surface) 48%);
    }
    html[data-theme="dark"] .ranking-row.top-3 {
      background: linear-gradient(135deg, rgba(217, 119, 6, 0.13) 0%, var(--surface) 48%);
    }
    .rank-medal {
      width: 34px;
      height: 34px;
      margin-top: 4px;
      border-radius: 11px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      color: var(--muted);
      font-size: 14px;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .rank-medal.rank-1 {
      background: linear-gradient(135deg, #f59e0b 0%, #fbbf24 100%);
      color: #fff;
      border-color: transparent;
      box-shadow: 0 6px 14px rgba(245, 158, 11, 0.32);
    }
    .rank-medal.rank-2 {
      background: linear-gradient(135deg, #94a3b8 0%, #cbd5e1 100%);
      color: #fff;
      border-color: transparent;
      box-shadow: 0 5px 12px rgba(148, 163, 184, 0.3);
    }
    .rank-medal.rank-3 {
      background: linear-gradient(135deg, #d97706 0%, #f59e0b 100%);
      color: #fff;
      border-color: transparent;
      box-shadow: 0 5px 12px rgba(217, 119, 6, 0.28);
    }
    .rank-thumb {
      width: 58px;
      height: 82px;
      border-radius: 10px;
      overflow: hidden;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 20px;
      font-weight: 800;
      position: relative;
      box-shadow: var(--shadow-sm);
    }
    .rank-thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .rank-info {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .rank-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .rank-title {
      margin: 0;
      font-size: 16px;
      font-weight: 730;
      line-height: 1.3;
    }
    .rank-type-pill {
      font-size: 11px;
      font-weight: 650;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      flex-shrink: 0;
    }
    .rank-meta {
      font-size: 12.5px;
      color: var(--muted);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .rank-side {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }
    .rank-counts {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .count-pill {
      font-size: 12px;
      font-weight: 650;
      padding: 4px 10px;
      border-radius: 999px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .count-pill.watching {
      background: var(--blue-soft);
      color: var(--blue);
    }
    .count-pill.want {
      background: var(--amber-soft);
      color: var(--amber);
    }
    .rank-total-count {
      font-size: 13px;
      font-weight: 750;
      color: var(--text);
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .rank-collect-btn {
      padding: 6px 12px;
      font-size: 12.5px;
      font-weight: 650;
      border-radius: 10px;
      white-space: nowrap;
    }
    .rank-collect-btn.saved {
      background: var(--green-soft);
      color: var(--green);
      border-color: transparent;
    }
    .rank-user-rating-pill {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--amber-soft);
      color: var(--amber);
      flex-shrink: 0;
    }
    .rank-users-block {
      margin-top: 6px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .rank-user-item {
      padding: 7px 10px;
      border-radius: 11px;
      background: var(--note-bg);
      border: 1px solid var(--border);
      border-left: 3px solid var(--accent-soft);
      font-size: 12px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      line-height: 1.42;
    }
    .rank-user-avatar {
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background: var(--accent-grad);
      color: #fff;
      font-size: 10.5px;
      font-weight: 750;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .rank-user-name {
      font-weight: 700;
      color: var(--text);
    }
    .rank-user-status {
      font-size: 10.5px;
      font-weight: 650;
      padding: 1px 6px;
      border-radius: 999px;
    }
    .rank-user-status.watching {
      background: var(--blue-soft);
      color: var(--blue);
    }
    .rank-user-status.want {
      background: var(--amber-soft);
      color: var(--amber);
    }
    .rank-user-score {
      font-size: 11px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--amber-soft);
      color: var(--amber);
      font-variant-numeric: tabular-nums;
    }
    .rank-user-prog {
      font-size: 11px;
      color: var(--muted);
    }
    .rank-user-note {
      flex-basis: 100%;
      color: var(--text-secondary);
      line-height: 1.45;
      word-break: break-word;
    }
    .rank-users-more {
      align-self: flex-start;
      border: none;
      background: transparent;
      backdrop-filter: none;
      padding: 2px 4px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--accent);
    }
    .rank-users-more:hover:not(:disabled) {
      transform: none;
      text-decoration: underline;
    }
    .mobile-dock {
      display: none;
    }

    /* Sticky channel navigation */
    .channel-bar {
      position: sticky;
      top: 10px;
      z-index: 25;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 18px;
      padding: 6px;
      border-radius: 18px;
      background: var(--surface);
      backdrop-filter: blur(22px) saturate(1.7);
      -webkit-backdrop-filter: blur(22px) saturate(1.7);
      border: 1px solid var(--border);
      box-shadow: var(--shadow);
    }
    .channel-tabs {
      display: inline-flex;
      padding: 3px;
      border-radius: 14px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      gap: 3px;
    }
    .channel-tab {
      border: none;
      background: transparent;
      backdrop-filter: none;
      border-radius: 11px;
      padding: 8px 16px;
      font-size: 13.5px;
      font-weight: 600;
      letter-spacing: 0.1px;
      color: var(--muted);
      white-space: nowrap;
      flex-shrink: 0;
      position: relative;
      transition: color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease, transform 0.16s ease;
    }
    .channel-tab:hover:not(:disabled) {
      color: var(--text);
      transform: none;
      background: var(--surface);
    }
    .channel-tab.active {
      background: var(--accent-grad);
      color: #fff;
      box-shadow: 0 6px 20px rgba(82, 99, 248, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.24);
    }
    .subview-tabs {
      display: inline-flex;
      padding: 3px;
      border-radius: 13px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      gap: 3px;
    }
    .subview-tab {
      border: none;
      background: transparent;
      backdrop-filter: none;
      border-radius: 10px;
      padding: 7px 14px;
      font-size: 13px;
      font-weight: 600;
      color: var(--muted);
      white-space: nowrap;
      transition: color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;
    }
    .subview-tab:hover:not(:disabled) { color: var(--text); transform: none; background: var(--surface); }
    .subview-tab.active {
      background: var(--surface-solid);
      color: var(--accent);
      box-shadow: 0 3px 10px rgba(15, 23, 42, 0.08), inset 0 1px 0 var(--glass-highlight);
    }

    /* Discover panel */
    .discover-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 14px;
    }
    .discover-cats {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      align-items: center;
    }
    .discover-tools {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-left: auto;
    }
    .discover-search {
      width: 190px;
      padding: 7px 11px;
      font-size: 13px;
    }
    .discover-source-pill {
      font-size: 11px;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 999px;
      letter-spacing: 0.02em;
      white-space: nowrap;
      flex-shrink: 0;
      border: 1px solid transparent;
      background: var(--surface-soft);
      color: var(--muted);
    }
    .discover-source-pill.src-tmdb {
      background: var(--teal-soft);
      color: var(--teal);
      border-color: rgba(13, 148, 136, 0.22);
    }
    .discover-source-pill.src-bgm {
      background: var(--pink-soft);
      color: var(--pink);
      border-color: rgba(219, 39, 119, 0.2);
    }
    .discover-source-pill.src-cinemeta {
      background: var(--green-soft);
      color: var(--green);
      border-color: rgba(5, 150, 105, 0.2);
    }
    .discover-source-pill.src-vod {
      background: rgba(245, 158, 11, 0.14);
      color: #d97706;
      border-color: rgba(245, 158, 11, 0.28);
    }
    .discover-notice {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 13px;
      margin-bottom: 14px;
      border-radius: 12px;
      background: var(--accent-soft);
      border: 1px solid rgba(91, 108, 249, 0.2);
      color: var(--text-secondary);
      font-size: 12.5px;
    }
    .discover-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
      gap: 16px;
    }
    .poster-card {
      background: var(--surface);
      backdrop-filter: blur(12px);
      border: 1px solid var(--border);
      border-radius: 16px;
      overflow: hidden;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      cursor: pointer;
      position: relative;
      contain: layout style;
      transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.22s ease, border-color 0.22s ease;
    }
    /* 悬停时加一圈柔光轮廓，让卡片从网格里「浮起来」 */
    .poster-card::after {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: inherit;
      pointer-events: none;
      opacity: 0;
      box-shadow: 0 0 0 1px rgba(91, 108, 249, 0.28), 0 0 26px rgba(91, 108, 249, 0.18);
      transition: opacity 0.22s ease;
    }
    .poster-card:hover {
      transform: translateY(-6px);
      box-shadow: var(--shadow-hover);
      border-color: var(--border-strong);
    }
    .poster-card:hover::after { opacity: 1; }
    .poster-card-cover {
      position: relative;
      aspect-ratio: 2 / 3;
      width: 100%;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 36px;
      font-weight: 800;
    }
    .poster-card-cover::after {
      content: "";
      position: absolute;
      inset: auto 0 0 0;
      height: 50%;
      background: linear-gradient(180deg, transparent 0%, rgba(10, 15, 28, 0.34) 58%, rgba(7, 11, 20, 0.72) 100%);
      pointer-events: none;
      z-index: 1;
    }
    .poster-card-cover img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .poster-fallback {
      position: relative;
      z-index: 1;
      user-select: none;
    }
    .poster-card:hover .poster-card-cover img {
      transform: scale(1.055);
    }
    .poster-year-pill {
      position: absolute;
      left: 8px;
      bottom: 8px;
      z-index: 2;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.7);
      backdrop-filter: blur(6px);
      border: 1px solid rgba(255, 255, 255, 0.16);
      color: rgba(255, 255, 255, 0.94);
      font-size: 10.5px;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.02em;
      pointer-events: none;
    }
    .score-pill {
      position: absolute;
      top: 8px;
      left: 8px;
      z-index: 2;
      padding: 3px 8px 3px 7px;
      border-radius: 999px;
      background: linear-gradient(135deg, rgba(15, 23, 42, 0.82), rgba(15, 23, 42, 0.62));
      backdrop-filter: blur(8px);
      border: 1px solid rgba(251, 191, 36, 0.28);
      color: #fbbf24;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.2px;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.22);
    }
    .saved-pill {
      position: absolute;
      top: 8px;
      right: 8px;
      z-index: 2;
      padding: 3px 8px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.92);
      border: 1px solid rgba(255, 255, 255, 0.22);
      color: #fff;
      font-size: 11px;
      font-weight: 650;
      box-shadow: 0 2px 10px rgba(5, 150, 105, 0.32);
    }
    .saved-pill.st-在追 { background: rgba(37, 99, 235, 0.92); box-shadow: 0 2px 10px rgba(37, 99, 235, 0.32); }
    .saved-pill.st-想看 { background: rgba(217, 119, 6, 0.92); box-shadow: 0 2px 10px rgba(217, 119, 6, 0.32); }
    .saved-pill.st-已看完 { background: rgba(5, 150, 105, 0.92); }
    .saved-pill.st-搁置 { background: rgba(71, 85, 105, 0.9); box-shadow: 0 2px 10px rgba(71, 85, 105, 0.28); }
    .poster-card-body {
      padding: 12px 13px 13px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      flex: 1;
    }
    .poster-card-title {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      line-height: 1.34;
      letter-spacing: -0.1px;
      color: var(--text);
      display: -webkit-box;
      -webkit-line-clamp: 1;
      -webkit-box-orient: vertical;
      overflow: hidden;
      transition: color 0.18s ease;
    }
    .poster-card:hover .poster-card-title { color: var(--accent); }
    .poster-card-sub {
      margin: 0;
      font-size: 11.5px;
      color: var(--muted);
      line-height: 1.45;
      letter-spacing: 0.1px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      min-height: 33px;
    }
    .poster-card-btn {
      margin-top: auto;
      width: 100%;
      padding: 7px 10px;
      font-size: 12px;
      font-weight: 600;
      border-radius: 10px;
      background: var(--surface-soft);
      transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
    }
    .poster-card:hover .poster-card-btn:not(.saved) {
      background: var(--accent-soft);
      color: var(--accent);
      border-color: rgba(91, 108, 249, 0.25);
    }
    .poster-card-btn.saved {
      background: var(--green-soft);
      color: var(--green);
      border-color: transparent;
    }
    .discover-more {
      display: flex;
      justify-content: center;
      margin-top: 20px;
    }

    /* Shimmer skeleton cards */
    .skeleton-card {
      border-radius: 15px;
      background: var(--surface);
      border: 1px solid var(--border);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .sk-shimmer {
      background: linear-gradient(90deg, var(--shimmer-base) 25%, var(--shimmer-hi) 50%, var(--shimmer-base) 75%);
      background-size: 200% 100%;
      animation: shimmer 1.4s ease-in-out infinite;
    }
    .sk-cover { aspect-ratio: 2 / 3; width: 100%; }
    .sk-body { padding: 11px 12px 12px; display: flex; flex-direction: column; gap: 8px; }
    .sk-line { height: 13px; border-radius: 6px; width: 82%; }
    .sk-line.short { height: 11px; width: 58%; }
    .sk-btn { height: 28px; border-radius: 9px; width: 100%; margin-top: 4px; }
    @keyframes shimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
    @keyframes pulse {
      0%, 100% { opacity: 0.72; }
      50% { opacity: 0.38; }
    }

    /* Stats strip */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 16px;
    }
    .stat-card {
      background: var(--surface);
      backdrop-filter: blur(14px);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      box-shadow: var(--shadow-sm);
      position: relative;
      overflow: hidden;
      transition: transform 0.16s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .stat-card:hover {
      transform: translateY(-2px);
      box-shadow: var(--shadow);
      border-color: var(--border-strong);
    }
    .stat-card.active {
      border-color: var(--accent);
      background: var(--surface-solid);
      box-shadow: 0 0 0 3px var(--accent-soft), var(--shadow-sm);
    }
    .stat-card.active::after {
      content: "";
      position: absolute;
      inset: 0 0 auto 0;
      height: 3px;
      background: var(--accent-grad);
    }
    .stat-card[data-status="在追"].active {
      border-color: var(--blue);
      box-shadow: 0 0 0 3px var(--blue-soft), var(--shadow-sm);
    }
    .stat-card[data-status="在追"].active::after { background: linear-gradient(90deg, var(--blue), #38bdf8); }
    .stat-card[data-status="想看"].active {
      border-color: var(--amber-dot);
      box-shadow: 0 0 0 3px var(--amber-soft), var(--shadow-sm);
    }
    .stat-card[data-status="想看"].active::after { background: linear-gradient(90deg, var(--amber-dot), #fbbf24); }
    .stat-card[data-status="已看完"].active {
      border-color: var(--green-dot);
      box-shadow: 0 0 0 3px var(--green-soft), var(--shadow-sm);
    }
    .stat-card[data-status="已看完"].active::after { background: var(--green-grad); }
    .stat-card[data-status="搁置"].active {
      border-color: var(--slate);
      box-shadow: 0 0 0 3px var(--slate-soft), var(--shadow-sm);
    }
    .stat-card[data-status="搁置"].active::after { background: var(--slate); }
    .stat-head {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
      color: var(--muted);
      font-weight: 500;
    }
    .stat-dot { width: 8px; height: 8px; border-radius: 999px; flex-shrink: 0; }
    .dot-全部 { background: var(--accent-grad); }
    .dot-在追 { background: var(--blue); }
    .dot-想看 { background: var(--amber-dot); }
    .dot-已看完 { background: var(--green-dot); }
    .dot-搁置 { background: var(--slate); }
    .stat-value {
      font-size: 24px;
      font-weight: 750;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
    }

    /* Search & tag bar */
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 12px;
      align-items: center;
    }
    .search-box {
      flex: 1 1 240px;
      position: relative;
      display: flex;
      align-items: center;
    }
    .search-box svg.ico {
      position: absolute;
      left: 13px;
      color: var(--muted);
      pointer-events: none;
    }
    .search-input {
      width: 100%;
      padding-left: 38px;
      backdrop-filter: blur(10px);
    }
    .sort-select { min-width: 140px; backdrop-filter: blur(10px); }
    .random-pick-btn { white-space: nowrap; }

    .tag-filter-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      margin-bottom: 18px;
      align-items: center;
    }
    .filter-chip {
      font-size: 12px;
      padding: 5px 12px;
      border-radius: 999px;
      background: var(--surface);
      border: 1px solid var(--border);
      color: var(--muted);
      font-weight: 500;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
    }
    .filter-chip:hover:not(:disabled):not(.active) {
      color: var(--text);
      border-color: var(--border-strong);
      transform: translateY(-1px);
    }
    .filter-chip.active {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent);
      font-weight: 600;
      box-shadow: 0 2px 10px rgba(91, 108, 249, 0.14);
    }
    .filter-count-pill {
      font-size: 11.5px;
      color: var(--muted);
      margin-left: auto;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .filter-reset-btn {
      font-size: 11.5px;
      padding: 3px 9px;
      border-radius: 999px;
      color: var(--accent);
      background: var(--accent-soft);
      border-color: transparent;
      white-space: nowrap;
      flex-shrink: 0;
    }

    /* Grid, Poster Wall & Compact views */
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
      gap: 16px;
    }
    .cards-grid.poster-wall {
      grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
      gap: 16px;
    }
    .cards-grid.compact {
      grid-template-columns: 1fr;
      gap: 10px;
    }

    .anime-card {
      background: var(--surface);
      backdrop-filter: blur(14px);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      cursor: pointer;
      contain: layout style;
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .anime-card:hover {
      transform: translateY(-2px);
      box-shadow: var(--shadow-hover);
      border-color: var(--border-strong);
    }
    .anime-card:hover .card-title { color: var(--accent); }
    .card-accent-bar { height: 3.5px; width: 100%; flex-shrink: 0; }
    .status-bar-在追 { background: linear-gradient(90deg, var(--blue), #38bdf8); }
    .status-bar-想看 { background: linear-gradient(90deg, var(--amber-dot), #fbbf24); }
    .status-bar-已看完 { background: var(--green-grad); }
    .status-bar-搁置 { background: var(--slate); }

    .card-body {
      padding: 15px 16px 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      flex: 1;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
    }
    .card-identity {
      display: flex;
      align-items: flex-start;
      gap: 13px;
      min-width: 0;
      flex: 1;
    }
    .poster-thumb {
      position: relative;
      width: 70px;
      height: 98px;
      border-radius: 11px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 24px;
      font-weight: 750;
      overflow: hidden;
      box-shadow: 0 7px 18px rgba(15, 23, 42, 0.18);
      background-size: cover;
    }
    .poster-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .card-title-wrap { min-width: 0; flex: 1; padding-top: 2px; }
    .card-title {
      margin: 0;
      font-size: 16.5px;
      font-weight: 700;
      letter-spacing: -0.01em;
      line-height: 1.32;
      word-break: break-word;
      transition: color 0.15s ease;
    }
    .card-sub-meta {
      font-size: 11.5px;
      color: var(--muted);
      margin-top: 5px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Status select wrapper with real SVG chevron */
    .status-select-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      border-radius: 999px;
      flex-shrink: 0;
      transition: background-color 0.15s ease;
    }
    .status-select {
      appearance: none;
      -webkit-appearance: none;
      -moz-appearance: none;
      background: transparent;
      background-image: none;
      border: 1px solid transparent;
      padding: 4px 24px 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 650;
      color: inherit;
      cursor: pointer;
    }
    .status-select::picker-icon {
      display: none;
    }
    .status-select::-ms-expand {
      display: none;
    }
    .status-select:focus { box-shadow: 0 0 0 2px var(--accent-soft); }
    .status-chevron {
      position: absolute;
      right: 8px;
      width: 11px;
      height: 11px;
      pointer-events: none;
      stroke: currentColor;
      fill: none;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .status-在追 { background-color: var(--blue-soft); color: var(--blue); }
    .status-想看 { background-color: var(--amber-soft); color: var(--amber); }
    .status-已看完 { background-color: var(--green-soft); color: var(--green); }
    .status-搁置 { background-color: var(--slate-soft); color: var(--slate); }

    .progress-box { display: flex; flex-direction: column; gap: 7px; }
    .progress-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: 12.5px;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }
    .progress-text strong { color: var(--text); font-weight: 700; }
    .ep-controls { display: inline-flex; align-items: center; gap: 5px; }
    .ep-btn { padding: 3px 9px; border-radius: 8px; font-size: 12px; font-weight: 650; height: 27px; }
    .bar-track { height: 7px; border-radius: 999px; background: var(--surface-soft); overflow: hidden; box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.08); }
    .bar-fill { height: 100%; background: var(--accent-grad); border-radius: 999px; transition: width 0.28s cubic-bezier(0.22, 1, 0.36, 1); box-shadow: 0 0 8px rgba(82, 99, 248, 0.35); }
    .bar-fill.done { background: var(--green-grad); box-shadow: 0 0 8px rgba(16, 185, 129, 0.35); }

    .tags-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .tag {
      font-size: 11.5px;
      padding: 2px 9px;
      border-radius: 999px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      color: var(--muted);
      cursor: pointer;
      transition: all 0.14s ease;
    }
    .tag:hover, .tag.active { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
    .rating-badge {
      font-size: 11.5px;
      padding: 2px 9px;
      border-radius: 999px;
      background: var(--gold-soft);
      color: var(--gold);
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .card-note {
      margin: 0;
      padding: 9px 11px;
      border-radius: 10px;
      background: var(--note-bg);
      border: 1px solid var(--border);
      font-size: 12.5px;
      color: var(--text-secondary);
      line-height: 1.5;
      word-break: break-word;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .card-note.empty { color: var(--muted); font-style: italic; }
    .card-note:not(.empty) { border-left: 3px solid var(--accent-soft); padding-left: 11px; }

    .card-foot {
      margin-top: auto;
      padding-top: 8px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12px;
      color: var(--muted);
    }
    .date-label { display: inline-flex; align-items: center; gap: 5px; font-variant-numeric: tabular-nums; }
    .foot-btns { display: flex; gap: 2px; }

    /* Poster Wall view cards */
    .poster-wall-card {
      background: var(--surface);
      backdrop-filter: blur(12px);
      border: 1px solid var(--border);
      border-radius: 15px;
      overflow: hidden;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      cursor: pointer;
      contain: layout style;
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .poster-wall-card:hover {
      transform: translateY(-3px);
      box-shadow: var(--shadow-hover);
      border-color: var(--border-strong);
    }
    .poster-wall-cover {
      position: relative;
      aspect-ratio: 2 / 3;
      width: 100%;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 38px;
      font-weight: 800;
    }
    .poster-wall-cover img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform 0.28s ease;
    }
    .poster-wall-card:hover .poster-wall-cover img { transform: scale(1.04); }
    .poster-wall-scrim {
      position: absolute;
      inset: auto 0 0 0;
      height: 48%;
      background: linear-gradient(180deg, transparent 0%, rgba(15, 23, 42, 0.78) 100%);
      pointer-events: none;
      z-index: 1;
    }
    .poster-status-pill {
      position: absolute;
      top: 8px;
      right: 8px;
      z-index: 2;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      color: #fff;
      backdrop-filter: blur(6px);
    }
    .poster-status-pill.st-在追 { background: rgba(37, 99, 235, 0.9); }
    .poster-status-pill.st-想看 { background: rgba(217, 119, 6, 0.9); }
    .poster-status-pill.st-已看完 { background: rgba(5, 150, 105, 0.92); }
    .poster-status-pill.st-搁置 { background: rgba(71, 85, 105, 0.88); }
    .poster-quick-btn {
      position: absolute;
      right: 8px;
      bottom: 11px;
      z-index: 3;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.28);
      background: rgba(15, 23, 42, 0.72);
      color: #fff;
      font-size: 11.5px;
      font-weight: 700;
      backdrop-filter: blur(8px);
    }
    .poster-quick-btn:hover:not(:disabled) {
      background: var(--accent);
      border-color: transparent;
      transform: scale(1.04);
    }
    .poster-quick-btn.done {
      background: rgba(16, 185, 129, 0.92);
      border-color: transparent;
    }
    .poster-wall-progress {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 4px;
      background: rgba(15, 23, 42, 0.48);
      z-index: 2;
    }
    .poster-wall-progress-fill {
      height: 100%;
      background: var(--accent-grad);
      transition: width 0.25s ease;
    }
    .poster-wall-progress-fill.done { background: var(--green-grad); }
    .poster-wall-info {
      padding: 10px 11px 11px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .poster-wall-title {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .poster-wall-meta {
      font-size: 11.5px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Compact row layout */
    .cards-grid.compact .anime-card { flex-direction: row; align-items: stretch; }
    .cards-grid.compact .card-accent-bar { width: 4px; height: auto; }
    .cards-grid.compact .card-body {
      padding: 11px 14px;
      flex-direction: row;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px 16px;
    }
    .cards-grid.compact .card-head { flex: 1 1 250px; align-items: center; }
    .cards-grid.compact .card-identity { align-items: center; }
    .cards-grid.compact .poster-thumb { width: 38px; height: 52px; border-radius: 8px; font-size: 14px; }
    .cards-grid.compact .progress-box { flex: 1 1 240px; max-width: 340px; }
    .cards-grid.compact .tags-row { flex: 1 1 180px; }
    .cards-grid.compact .card-note { display: none; }
    .cards-grid.compact .card-foot { margin-top: 0; padding-top: 0; border-top: none; gap: 10px; }
    .cards-grid.compact .date-label { display: none; }

    .empty-state {
      grid-column: 1 / -1;
      text-align: center;
      padding: 46px 20px;
      background: var(--surface);
      backdrop-filter: blur(12px);
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius);
      color: var(--muted);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
    }
    .empty-state-icon {
      width: 44px;
      height: 44px;
      border-radius: 13px;
      background: var(--accent-soft);
      color: var(--accent);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .empty-state-icon svg.ico { width: 22px; height: 22px; }
    .empty-state-text {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
      max-width: 420px;
    }
    .empty-state-actions {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    /* Modals */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(7, 11, 20, 0.64);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      z-index: 50;
    }
    .modal {
      width: 100%;
      max-width: 540px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 24px;
      box-shadow: var(--shadow);
      max-height: 92vh;
      overflow-y: auto;
      animation: popIn 0.16s ease-out;
      position: relative;
    }
    @keyframes popIn {
      from { opacity: 0; transform: scale(0.97) translateY(6px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }
    @keyframes sheetUp {
      from { opacity: 0; transform: translateY(28px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
    }
    .modal-header h2 { margin: 0; font-size: 18px; font-weight: 700; }
    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .form-field { display: flex; flex-direction: column; gap: 5px; font-size: 13px; }
    .form-field.full { grid-column: 1 / -1; }
    .form-field label { color: var(--muted); font-weight: 600; font-size: 12.5px; }
    .title-search-row { display: flex; gap: 8px; }
    .title-search-row input { flex: 1; }
    .bgm-results {
      margin-top: 6px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface-soft);
      max-height: 230px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
    }
    .bgm-item {
      width: 100%;
      border: none;
      border-bottom: 1px solid var(--border);
      border-radius: 0;
      background: transparent;
      backdrop-filter: none;
      padding: 9px 11px;
      display: flex;
      align-items: center;
      gap: 10px;
      text-align: left;
      justify-content: flex-start;
    }
    .bgm-item:last-child { border-bottom: none; }
    .bgm-item:hover { background: var(--accent-soft); transform: none; }
    .bgm-item-img {
      width: 34px;
      height: 46px;
      border-radius: 6px;
      object-fit: cover;
      flex-shrink: 0;
      background: var(--border);
    }
    .bgm-item-info { min-width: 0; flex: 1; }
    .bgm-item-title { font-size: 13.5px; font-weight: 650; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .bgm-item-sub { font-size: 11.5px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }

    /* Detail modal */
    .detail-modal {
      width: 100%;
      max-width: 760px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      border-radius: 22px;
      box-shadow: var(--shadow);
      max-height: 92vh;
      overflow-y: auto;
      position: relative;
      animation: popIn 0.16s ease-out;
    }
    .detail-banner {
      position: relative;
      height: 158px;
      overflow: hidden;
      background: var(--accent-grad);
    }
    .detail-banner-img {
      position: absolute;
      inset: -20px;
      width: calc(100% + 40px);
      height: calc(100% + 40px);
      object-fit: cover;
      filter: blur(24px) saturate(1.28);
      opacity: 0.62;
      transform: scale(1.1);
    }
    .detail-banner-mask {
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, rgba(7, 11, 20, 0.12) 0%, var(--surface-solid) 100%);
    }
    .detail-close-btn {
      position: absolute;
      top: 14px;
      right: 14px;
      z-index: 3;
      width: 34px;
      height: 34px;
      padding: 0;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.45);
      color: #fff;
      border: 1px solid rgba(255, 255, 255, 0.22);
    }
    .detail-close-btn:hover { background: rgba(15, 23, 42, 0.72); border-color: rgba(255,255,255,0.4); }

    .detail-body { position: relative; z-index: 2; padding: 0 26px 24px; margin-top: -66px; }
    .detail-top { display: flex; gap: 22px; align-items: flex-start; }
    .detail-poster {
      width: 168px;
      height: 236px;
      border-radius: 14px;
      flex-shrink: 0;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 48px;
      font-weight: 800;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.3);
      border: 3px solid var(--surface-solid);
    }
    .detail-poster img { width: 100%; height: 100%; object-fit: cover; display: block; }

    .detail-main { flex: 1; min-width: 0; padding-top: 22px; }
    .detail-title-row { display: flex; align-items: flex-start; gap: 6px; }
    .detail-title { margin: 0; font-size: 23px; font-weight: 780; line-height: 1.25; letter-spacing: -0.02em; }
    .detail-copy-btn {
      flex-shrink: 0;
      width: 28px;
      height: 28px;
      padding: 0;
      margin-top: 2px;
      border-radius: 8px;
      color: var(--muted);
    }
    .detail-copy-btn:hover:not(:disabled) { color: var(--accent); background: var(--accent-soft); }
    .detail-orig { margin: 4px 0 10px; font-size: 13.5px; color: var(--muted); }
    .detail-credits { margin: 0 0 10px; font-size: 12.5px; color: var(--text-secondary); line-height: 1.5; }

    .detail-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      align-items: center;
      margin-bottom: 12px;
    }
    .meta-pill {
      font-size: 12px;
      padding: 3px 10px;
      border-radius: 999px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      color: var(--text-secondary);
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .meta-pill.bgm {
      background: var(--pink-soft);
      border-color: transparent;
      color: var(--pink);
      font-weight: 650;
    }
    .meta-pill.douban {
      background: var(--green-soft);
      border-color: transparent;
      color: var(--green);
      font-weight: 650;
    }
    .meta-pill.tmdb {
      background: var(--teal-soft);
      border-color: transparent;
      color: var(--teal);
      font-weight: 650;
    }
    .tmdb-config-row {
      display: flex;
      gap: 8px;
      margin-top: 10px;
      flex-wrap: wrap;
      align-items: center;
    }
    .tmdb-config-row input {
      flex: 1 1 220px;
      min-width: 0;
    }
    .tmdb-config-hint {
      margin-top: 8px;
      font-size: 11.5px;
      color: var(--muted);
      line-height: 1.5;
    }
    .meta-src-tag {
      display: inline-block;
      font-size: 10.5px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 6px;
      margin-right: 6px;
      vertical-align: middle;
    }
    .meta-src-tag.tmdb { background: var(--teal-soft); color: var(--teal); }
    .meta-src-tag.bgm { background: var(--pink-soft); color: var(--pink); }

    /* ---------------- 播放：海报悬浮按钮 ---------------- */
    .poster-play-btn {
      position: absolute;
      inset: 0;
      margin: auto;
      width: 54px;
      height: 54px;
      border-radius: 50%;
      border: none !important;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 3;
      cursor: pointer;
      color: #fff;
      background: rgba(15, 23, 42, 0.55);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      box-shadow: 0 6px 20px rgba(15, 23, 42, 0.35), inset 0 0 0 1.5px rgba(255, 255, 255, 0.55);
      opacity: 0;
      transform: scale(0.82);
      transition: opacity 0.18s ease, transform 0.18s ease, background 0.18s ease;
      pointer-events: none;
    }
    .poster-play-btn svg {
      width: 24px;
      height: 24px;
      margin-left: 3px;
      fill: currentColor;
      display: block;
    }
    .poster-card:hover .poster-play-btn,
    .poster-wall-card:hover .poster-play-btn,
    .poster-play-btn:focus-visible {
      opacity: 1;
      transform: scale(1);
      pointer-events: auto;
    }
    .poster-play-btn:hover {
      background: var(--accent);
      box-shadow: 0 8px 26px rgba(91, 108, 249, 0.45), inset 0 0 0 1.5px rgba(255, 255, 255, 0.6);
    }
    .poster-play-btn.loading { pointer-events: none; }
    .poster-play-btn.loading svg { display: none; }
    .poster-play-btn.mini {
      width: 28px;
      height: 28px;
      box-shadow: 0 3px 10px rgba(15, 23, 42, 0.3), inset 0 0 0 1px rgba(255, 255, 255, 0.5);
    }
    .poster-play-btn.mini svg { width: 13px; height: 13px; margin-left: 1.5px; }
    .anime-card:hover .poster-play-btn.mini { opacity: 1; transform: scale(1); pointer-events: auto; }
    .poster-play-btn.loading::after {
      content: "";
      width: 20px;
      height: 20px;
      border-radius: 50%;
      border: 2.5px solid rgba(255, 255, 255, 0.35);
      border-top-color: #fff;
      animation: playspin 0.7s linear infinite;
    }
    @keyframes playspin { to { transform: rotate(360deg); } }
    /* 触屏设备没有 hover，直接常驻显示 */
    @media (hover: none) {
      .poster-play-btn {
        opacity: 1;
        transform: scale(1);
        pointer-events: auto;
        width: 38px;
        height: 38px;
      }
      .poster-play-btn svg { width: 17px; height: 17px; }
    }

    /* ---------------- 详情内嵌播放器 ---------------- */
    .dplayer {
      margin-bottom: 16px;
      border: 1px solid var(--border-strong);
      border-radius: 17px;
      background: var(--surface-soft);
      overflow: hidden;
      box-shadow: var(--shadow);
      animation: dplayerIn 0.26s ease;
    }
    @keyframes dplayerIn {
      from { opacity: 0; transform: translateY(-6px); }
      to { opacity: 1; transform: none; }
    }
    .dplayer.hidden { display: none; }

    .dplayer-stage {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      background: #05070d;
      overflow: hidden;
    }
    .dplayer-stage video {
      width: 100%;
      height: 100%;
      display: block;
      background: #05070d;
      outline: none;
    }

    /* 加载 / 错误遮罩 */
    .dplayer-overlay {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 20px;
      text-align: center;
      font-size: 13px;
      line-height: 1.6;
      color: rgba(255, 255, 255, 0.82);
      background: radial-gradient(120% 90% at 50% 40%, rgba(11, 17, 32, 0.72) 0%, rgba(5, 7, 13, 0.94) 100%);
      backdrop-filter: blur(2px);
      transition: opacity 0.22s ease;
      z-index: 2;
    }
    .dplayer-overlay.hidden { display: none; }
    .dplayer-overlay.is-error #dplayerOverlayText { max-width: 30em; }
    .dplayer-overlay-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px;
      margin-top: 2px;
    }
    .dplayer-overlay-actions a,
    .dplayer-overlay-actions button {
      font-size: 12.5px;
      padding: 6px 13px;
      border-radius: 10px;
      text-decoration: none;
    }
    .dplayer-source.is-bns {
      border-color: rgba(139, 92, 246, 0.48);
    }
    .dplayer-source.is-bns:not(.active) .dplayer-source-badge {
      background: var(--accent-soft);
      color: var(--accent);
    }
    .dplayer-source.is-bns:not(.active) .dplayer-source-badge.ok {
      background: var(--green-soft);
      color: var(--green);
    }
    .bns-menu-badge {
      margin-left: auto;
      font-size: 10.5px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--surface-soft);
      color: var(--muted);
    }
    .bns-menu-badge.ok {
      background: var(--green-soft);
      color: var(--green);
    }
    .modal.bns-modal { max-width: 450px; }
    .bns-status-card {
      padding: 11px 13px;
      border-radius: 13px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      margin-bottom: 14px;
    }
    .bns-status-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .bns-status-title {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text);
    }
    .bns-online-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--green-dot);
      box-shadow: 0 0 8px rgba(16, 185, 129, 0.55);
    }
    .bns-status-meta {
      font-size: 11.5px;
      color: var(--muted);
      margin-top: 2px;
    }
    .bns-status-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .bns-slider-box {
      padding: 10px 11px;
      border-radius: 12px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .bns-slider-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
      font-weight: 600;
      color: var(--text-secondary);
    }
    .bns-puzzle-stage {
      position: relative;
      width: 280px;
      max-width: 100%;
      height: 150px;
      margin: 0 auto;
      border-radius: 10px;
      overflow: hidden;
      background: var(--note-bg);
      border: 1px solid var(--border);
      user-select: none;
    }
    .bns-puzzle-bg {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .bns-puzzle-piece {
      position: absolute;
      top: 0;
      left: 0;
      height: 100%;
      width: auto;
      pointer-events: none;
      filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.55));
    }
    .bns-puzzle-loading {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      color: var(--muted);
    }
    .bns-slider-track {
      position: relative;
      width: 280px;
      max-width: 100%;
      height: 36px;
      margin: 0 auto;
      border-radius: 999px;
      background: var(--note-bg);
      border: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      user-select: none;
      touch-action: none;
    }
    .bns-slider-fill {
      position: absolute;
      inset: 0 auto 0 0;
      width: 0;
      background: var(--accent-soft);
      transition: background 0.15s ease;
    }
    .bns-slider-track.verified .bns-slider-fill {
      background: var(--green-soft);
    }
    .bns-slider-hint {
      position: relative;
      z-index: 1;
      font-size: 12px;
      color: var(--muted);
      pointer-events: none;
    }
    .bns-slider-thumb {
      position: absolute;
      left: 2px;
      top: 2px;
      width: 38px;
      height: 30px;
      padding: 0;
      border-radius: 999px;
      background: var(--accent-grad);
      color: #fff;
      border: none;
      font-size: 14px;
      font-weight: 700;
      cursor: grab;
      z-index: 2;
      box-shadow: 0 2px 8px rgba(82, 99, 248, 0.35);
    }
    .bns-slider-track.verified .bns-slider-thumb {
      background: var(--green-grad);
      cursor: default;
    }
    .bns-modal-foot {
      margin-top: 14px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 11.5px;
      color: var(--muted);
    }
    .dplayer-spinner {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: 2.5px solid rgba(255, 255, 255, 0.18);
      border-top-color: #fff;
      animation: dpspin 0.85s linear infinite;
    }
    .dplayer-overlay.is-error .dplayer-spinner {
      animation: none;
      border-color: rgba(244, 63, 94, 0.35);
      border-top-color: #f43f5e;
      position: relative;
    }
    @keyframes dpspin { to { transform: rotate(360deg); } }

    /* 全屏后的标题浮层 */
    .dplayer-fs-head {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      display: none;
      align-items: baseline;
      gap: 10px;
      padding: 14px 18px 40px;
      color: #fff;
      background: linear-gradient(180deg, rgba(0, 0, 0, 0.72) 0%, transparent 100%);
      pointer-events: none;
      z-index: 3;
      transition: opacity 0.25s ease;
    }
    .dplayer-fs-title {
      font-size: 15px;
      font-weight: 700;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .dplayer-fs-sub {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.66);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex: none;
      max-width: 50%;
    }
    .dplayer-stage:fullscreen { border-radius: 0; }
    .dplayer-stage:fullscreen .dplayer-fs-head { display: flex; }
    .dplayer-stage:fullscreen .dplayer-fs-btn { opacity: 0; pointer-events: none; }
    .dplayer-stage:-webkit-full-screen { border-radius: 0; }
    .dplayer-stage:-webkit-full-screen .dplayer-fs-head { display: flex; }
    .dplayer-stage:-webkit-full-screen .dplayer-fs-btn { opacity: 0; pointer-events: none; }

    .dplayer-fs-btn {
      position: absolute;
      right: 12px;
      bottom: 12px;
      width: 38px;
      height: 38px;
      padding: 0;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      background: rgba(10, 14, 25, 0.5);
      border: 1px solid rgba(255, 255, 255, 0.16) !important;
      backdrop-filter: blur(8px);
      opacity: 0;
      transition: opacity 0.18s ease, background 0.18s ease;
      z-index: 4;
    }
    .dplayer-fs-btn svg { width: 17px; height: 17px; }
    .dplayer-stage:hover .dplayer-fs-btn { opacity: 1; }
    .dplayer-fs-btn:hover { background: rgba(91, 108, 249, 0.85); }
    .dplayer-fs-btn:focus-visible { opacity: 1; }

    /* 下方面板 */
    .dplayer-panel {
      padding: 12px 14px 13px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      border-top: 1px solid var(--border);
    }

    /* 续播提示条 */
    .dplayer-resume {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding: 9px 12px;
      border-radius: 12px;
      background: var(--accent-soft);
      border: 1px solid rgba(91, 108, 249, 0.22);
    }
    .dplayer-resume.hidden { display: none; }
    .dplayer-resume-ico {
      width: 16px;
      height: 16px;
      flex: none;
      color: var(--accent);
    }
    .dplayer-resume-text {
      font-size: 12.5px;
      color: var(--text-secondary);
      margin-right: auto;
    }
    .dplayer-resume-text b { color: var(--text); font-weight: 700; }
    .dplayer-resume-time { color: var(--muted); margin-left: 2px; }
    .dplayer-resume-actions { display: flex; gap: 7px; flex-wrap: wrap; }
    .dplayer-resume-actions button {
      font-size: 12px;
      padding: 5px 11px;
      border-radius: 9px;
    }

    .dplayer-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }
    .dplayer-label {
      flex: none;
      min-width: 38px;
      padding-top: 4px;
      font-size: 12px;
      font-weight: 700;
      color: var(--muted);
      letter-spacing: 0.02em;
    }
    .dplayer-label-sub {
      font-style: normal;
      font-weight: 600;
      color: var(--muted);
      opacity: 0.75;
      margin-left: 1px;
    }

    .dplayer-toolbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      padding-bottom: 8px;
      margin-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    .dplayer-tool-group {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .dplayer-tool-btn {
      font-size: 12px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 8px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      color: var(--text-secondary);
      transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
    }
    .dplayer-tool-btn:hover:not(:disabled) { border-color: var(--border-strong); color: var(--text); }
    .dplayer-tool-btn.active {
      background: var(--accent-soft);
      border-color: rgba(91, 108, 249, 0.4);
      color: var(--accent);
    }
    .dplayer-tool-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .dplayer-tool-btn.hidden { display: none; }
    .dplayer-speed-group {
      display: inline-flex;
      align-items: center;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface-solid);
      overflow: hidden;
    }
    .dplayer-speed-btn {
      font-size: 11px;
      font-weight: 650;
      padding: 4px 7px;
      background: transparent;
      border: none;
      border-right: 1px solid var(--border);
      color: var(--text-secondary);
      transition: background 0.15s ease, color 0.15s ease;
    }
    .dplayer-speed-btn:last-child { border-right: none; }
    .dplayer-speed-btn:hover { color: var(--text); background: var(--surface-soft); }
    .dplayer-speed-btn.active {
      background: var(--accent-soft);
      color: var(--accent);
    }

    .dplayer-sources-row {
      flex-direction: column;
      gap: 10px;
      padding: 12px 14px 13px;
      border-radius: 13px;
      background: var(--note-bg);
      border: 1px solid var(--border);
    }
    .dplayer-sources-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
    }
    .dplayer-sources-head .dplayer-label {
      padding-top: 0;
      font-size: 13px;
      color: var(--text);
    }
    .dplayer-sources-head .dplayer-label-sub {
      margin-left: 5px;
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      opacity: 0.9;
    }
    .dplayer-sources-toggle {
      font-size: 12px;
      font-weight: 650;
      padding: 4px 11px;
      border-radius: 8px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      color: var(--text-secondary);
      transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
    }
    .dplayer-sources-toggle:hover {
      border-color: var(--accent);
      color: var(--accent);
    }
    .dplayer-sources {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      width: 100%;
      flex: none;
      min-width: 0;
      max-height: 158px;
      overflow-y: auto;
      padding: 2px 4px 4px 2px;
      scrollbar-width: thin;
      transition: max-height 0.22s ease;
    }
    .dplayer-sources.expanded {
      max-height: 360px;
    }
    .dplayer-source {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 40px;
      font-size: 14px;
      font-weight: 700;
      line-height: 1.25;
      padding: 8px 15px;
      border-radius: 12px;
      background: var(--surface-solid);
      border: 1.5px solid var(--border-strong);
      color: var(--text);
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.06);
      transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease;
    }
    .dplayer-source:hover {
      border-color: var(--accent);
      color: var(--accent);
      transform: translateY(-1px);
      box-shadow: 0 6px 16px rgba(82, 99, 248, 0.16);
    }
    .dplayer-source.active {
      background: var(--accent-grad);
      border-color: transparent;
      color: #fff;
      box-shadow: 0 6px 18px rgba(82, 99, 248, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.24);
    }
    .dplayer-source.active:hover {
      color: #fff;
    }
    .dplayer-source.failed {
      opacity: 0.48;
      border-style: dashed;
      text-decoration: line-through;
    }
    .dplayer-source .dplayer-source-badge {
      display: inline-flex;
      align-items: center;
      margin-left: 0;
      font-size: 12px;
      font-weight: 650;
      line-height: 1.3;
      padding: 2px 8px;
      border-radius: 7px;
      background: var(--green-soft);
      color: var(--green);
      vertical-align: middle;
    }
    .dplayer-source.active .dplayer-source-badge {
      background: rgba(255, 255, 255, 0.22);
      color: #fff;
    }

    /* 剧集网格 */
    .dplayer-eps {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(58px, 1fr));
      gap: 6px;
      flex: 1;
      min-width: 0;
      max-height: 156px;
      overflow-y: auto;
      padding-right: 2px;
      scrollbar-width: thin;
    }
    .dplayer-ep {
      position: relative;
      font-size: 12px;
      font-weight: 600;
      padding: 6px 4px;
      border-radius: 8px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      color: var(--text-secondary);
      text-align: center;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease, transform 0.12s ease;
    }
    .dplayer-ep:hover {
      border-color: var(--accent);
      color: var(--accent);
      transform: translateY(-1px);
    }
    .dplayer-ep.active {
      background: var(--accent-grad);
      border-color: transparent;
      color: #fff;
      box-shadow: 0 3px 12px rgba(91, 108, 249, 0.34);
    }
    .dplayer-ep.active::after {
      content: "";
      position: absolute;
      left: 50%;
      bottom: 3px;
      width: 4px;
      height: 4px;
      margin-left: -2px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.85);
    }
    /* 看过的集数标记 */
    .dplayer-ep.seen:not(.active) {
      border-color: rgba(16, 185, 129, 0.32);
      color: var(--green);
      background: var(--green-soft);
    }

    .dplayer-tip {
      font-size: 11.5px;
      line-height: 1.6;
      color: var(--muted);
      min-height: 0;
    }
    .dplayer-tip:empty { display: none; }
    .dplayer-tip.error { color: var(--danger); }

    /* 单集剧情简介 */
    .dplayer-ep-synopsis {
      margin-top: 2px;
      padding: 10px 12px;
      border-radius: 11px;
      background: var(--surface-solid);
      border: 1px solid var(--border);
      border-left: 3px solid var(--accent);
      max-height: 168px;
      overflow-y: auto;
      scrollbar-width: thin;
      box-shadow: var(--shadow-sm);
    }
    .dplayer-ep-synopsis-head {
      display: flex;
      align-items: baseline;
      gap: 7px;
      flex-wrap: wrap;
      font-size: 12px;
      font-weight: 700;
      color: var(--text);
      margin-bottom: 5px;
    }
    .dplayer-ep-synopsis-head .ep-no {
      flex: none;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 11px;
      font-weight: 700;
    }
    .dplayer-ep-synopsis-head .ep-meta {
      font-size: 11px;
      font-weight: 400;
      color: var(--muted);
    }
    .dplayer-ep-synopsis-body {
      font-size: 12px;
      line-height: 1.65;
      color: var(--text-secondary);
      white-space: pre-line;
      overflow-wrap: anywhere;
    }

    @media (max-width: 760px) {
      .dplayer { border-radius: 13px; margin-bottom: 13px; }
      .dplayer-panel { padding: 10px 11px 11px; gap: 9px; }
      .dplayer-row { flex-direction: column; gap: 6px; }
      .dplayer-label { padding-top: 0; }
      /* 竖排时子项必须占满宽度，否则 flex:1 会塌成 0 宽 */
      .dplayer-row > .dplayer-sources,
      .dplayer-row > .dplayer-eps { width: 100%; flex: none; }
      .dplayer-sources-row { padding: 10px 11px 11px; gap: 8px; }
      .dplayer-sources { gap: 8px; max-height: 152px; }
      .dplayer-source { min-height: 40px; padding: 8px 13px; font-size: 13.5px; }
      .dplayer-source .dplayer-source-badge { font-size: 11.5px; padding: 2px 7px; }
      .dplayer-eps {
        grid-template-columns: repeat(auto-fill, minmax(52px, 1fr));
        max-height: 132px;
      }
      .dplayer-resume { padding: 8px 10px; }
      .dplayer-resume-actions { width: 100%; }
      .dplayer-resume-actions button { flex: 1; }
      .dplayer-fs-btn { width: 34px; height: 34px; right: 9px; bottom: 9px; }
    }
    @media (max-width: 420px) {
      .dplayer-eps { grid-template-columns: repeat(auto-fill, minmax(46px, 1fr)); }
    }

    /* 游客登录引导（排行 / 片单 / 播放受限时统一使用） */
    .login-gate {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 10px;
      padding: 44px 24px 48px;
      border-radius: var(--radius);
      background: var(--surface);
      border: 1px dashed var(--border-strong);
      box-shadow: var(--shadow-sm);
    }
    .login-gate svg {
      width: 42px;
      height: 42px;
      padding: 9px;
      box-sizing: border-box;
      border-radius: 13px;
      color: var(--accent);
      background: var(--accent-soft);
      margin-bottom: 2px;
    }
    .login-gate h3 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
      letter-spacing: -0.01em;
    }
    .login-gate p {
      margin: 0;
      max-width: 34em;
      font-size: 12.5px;
      line-height: 1.7;
      color: var(--muted);
    }
    .login-gate-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 9px;
      margin-top: 8px;
    }
    .login-gate-actions button { min-width: 92px; }
    @media (max-width: 760px) {
      .login-gate { padding: 34px 18px 38px; }
      .login-gate-actions { width: 100%; }
      .login-gate-actions button { flex: 1 1 0; }
    }

    .detail-progress {
      padding: 12px 14px;
      border-radius: 13px;
      background: var(--note-bg);
      border: 1px solid var(--border);
      margin-bottom: 12px;
    }

    /* Quick 1-10 rating bar inside detail modal */
    .quick-rating-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
      padding: 9px 12px;
      border-radius: 12px;
      background: var(--note-bg);
      border: 1px solid var(--border);
      margin-bottom: 12px;
    }
    .quick-rating-label {
      font-size: 12px;
      font-weight: 650;
      color: var(--muted);
      margin-right: 4px;
    }
    .rate-pill {
      min-width: 28px;
      height: 26px;
      padding: 0 7px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 650;
      background: var(--surface-soft);
      border: 1px solid transparent;
      color: var(--text-secondary);
      backdrop-filter: none;
    }
    .rate-pill:hover:not(:disabled) {
      border-color: var(--gold);
      color: var(--gold);
      transform: none;
    }
    .rate-pill.active {
      background: linear-gradient(135deg, #f59e0b 0%, #fbbf24 100%);
      color: #fff;
      border-color: transparent;
      box-shadow: 0 3px 10px rgba(245, 158, 11, 0.3);
    }
    .rate-clear {
      margin-left: auto;
      font-size: 11.5px;
      padding: 2px 8px;
      height: 24px;
      border-radius: 7px;
    }

    .detail-section { margin-top: 18px; }
    .detail-section-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }
    .detail-section-head h3 {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .detail-section-head h3::before {
      content: "";
      display: inline-block;
      width: 3px;
      height: 13px;
      border-radius: 999px;
      background: var(--accent-grad);
      flex-shrink: 0;
    }
    .detail-summary {
      margin: 0;
      font-size: 14px;
      color: var(--text-secondary);
      line-height: 1.72;
      white-space: pre-line;
    }
    .detail-summary.empty { color: var(--muted); font-style: italic; }

    .detail-note-box {
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--note-bg);
      border: 1px solid var(--border);
      font-size: 13.5px;
      color: var(--text-secondary);
      white-space: pre-line;
      cursor: text;
      transition: border-color 0.15s ease;
    }
    .detail-note-box:hover { border-color: var(--border-strong); }
    .detail-note-box.empty { color: var(--muted); font-style: italic; }
    .detail-note-editor {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .detail-note-editor textarea {
      width: 100%;
      resize: vertical;
      font-size: 13.5px;
      line-height: 1.6;
    }
    .detail-note-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .detail-note-hint {
      font-size: 11.5px;
      color: var(--muted);
    }

    .detail-footer {
      position: sticky;
      bottom: 0;
      z-index: 5;
      background: var(--surface-solid);
      margin: 18px -26px -24px;
      padding: 12px 26px 16px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }
    /* 详情底部的续播提示 */
    .detail-resume-hint {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 11px;
      border-radius: 999px;
      background: var(--accent-soft);
      border: 1px solid rgba(91, 108, 249, 0.22);
      font-size: 12px;
      font-weight: 600;
      color: var(--accent);
      max-width: 100%;
    }
    .detail-resume-hint.hidden { display: none; }
    .detail-resume-hint .ico { width: 13px; height: 13px; flex: none; }
    .detail-resume-hint span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ext-link {
      font-size: 13px;
      color: var(--accent);
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-weight: 600;
    }
    .ext-link:hover { text-decoration: underline; }

    /* Toast with optional undo action */
    .toast {
      position: fixed;
      left: 50%;
      bottom: 22px;
      transform: translateX(-50%);
      background: rgba(15, 23, 42, 0.92);
      color: #fff;
      backdrop-filter: blur(10px);
      padding: 9px 16px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 500;
      box-shadow: var(--shadow);
      z-index: 60;
      display: inline-flex;
      align-items: center;
      gap: 10px;
      max-width: 92vw;
    }
    html[data-theme="dark"] .toast {
      background: rgba(241, 245, 249, 0.95);
      color: #0f172a;
    }
    .toast-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .toast-undo-btn {
      border: none;
      background: rgba(129, 140, 248, 0.25);
      color: #a5b4fc;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      backdrop-filter: none;
      flex-shrink: 0;
    }
    html[data-theme="dark"] .toast-undo-btn {
      background: rgba(91, 108, 249, 0.16);
      color: #4f46e5;
    }
    .toast-undo-btn:hover { transform: none; opacity: 0.9; }

    /* Floating Back-to-Top button */
    .back-top-btn {
      position: fixed;
      right: 20px;
      bottom: 24px;
      width: 42px;
      height: 42px;
      padding: 0;
      border-radius: 999px;
      z-index: 35;
      box-shadow: var(--shadow);
      opacity: 0;
      pointer-events: none;
      transform: translateY(10px);
      transition: opacity 0.2s ease, transform 0.2s ease;
    }
    .back-top-btn.visible {
      opacity: 1;
      pointer-events: auto;
      transform: translateY(0);
    }

    /* ---------- 观看历程 ---------- */
    .history-timeline { display: flex; flex-direction: column; gap: 0; }
    .history-empty { padding: 14px 12px; text-align: center; font-size: 12px; color: var(--muted); border: 1px dashed var(--border); border-radius: 10px; }
    .history-round { display: flex; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--border); }
    .history-round:last-child { border-bottom: none; }
    .history-round-voided { opacity: 0.45; }
    .history-round-num { width: 26px; flex: 0 0 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: #fff; background: var(--accent-grad); }
    .history-round.done .history-round-num { background: linear-gradient(135deg, #10b981, #2dd4bf); }
    .history-round-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .history-round-status { font-size: 12.5px; font-weight: 650; color: var(--text); }
    .history-round-meta { font-size: 11px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 6px; }
    .history-round-meta b { font-weight: 600; color: var(--text); }
    .history-round-note { font-size: 11.5px; color: var(--text); line-height: 1.5; }
    .history-round-voided-tag { font-size: 10px; padding: 1px 6px; border-radius: 999px; background: rgba(239,68,68,.1); color: #ef4444; border: 1px solid rgba(239,68,68,.3); }
    .history-event { display: flex; gap: 8px; padding: 6px 0 6px 36px; font-size: 11px; color: var(--muted); border-bottom: 1px dashed var(--border); }
    .history-event:last-child { border-bottom: none; }
    .history-event-dot { width: 6px; height: 6px; border-radius: 50%; flex: 0 0 6px; margin-top: 5px; background: var(--border-strong); }
    .history-event-action { font-weight: 600; color: var(--text); }
    .history-event-date { color: var(--muted); }
    .history-event-note { color: var(--text); }
    .history-actions { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }

    /* ---------- 年度回顾 ---------- */
    .annual-review-modal { width: min(680px, 92vw); max-height: 86vh; display: flex; flex-direction: column; }
    .annual-review-modal .review-page { overflow-y: auto; padding: 4px 4px 20px; }
    .review-year-picker { padding: 6px 10px; border-radius: 8px; font-size: 13px; border: 1px solid var(--border); background: var(--surface); color: var(--text); cursor: pointer; }
    .review-page { padding: 20px 0 40px; }
    .review-head { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; flex-wrap: wrap; }
    .review-summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin-bottom: 20px; }
    .review-stat-card { padding: 14px 16px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 4px; }
    .review-stat-val { font-size: 24px; font-weight: 750; color: var(--text); }
    .review-stat-label { font-size: 11.5px; color: var(--muted); }
    .review-months { display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: 8px; margin-bottom: 20px; }
    .review-month { padding: 10px 8px; border-radius: 10px; text-align: center; background: var(--surface-soft); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 3px; }
    .review-month-label { font-size: 11px; color: var(--muted); }
    .review-month-val { font-size: 18px; font-weight: 700; color: var(--text); }
    .review-month-bar { height: 4px; border-radius: 2px; background: var(--border); overflow: hidden; margin-top: 4px; }
    .review-month-bar-fill { height: 100%; background: var(--accent-grad); border-radius: 2px; transition: width 0.4s ease; }
    .review-empty { padding: 40px 20px; text-align: center; color: var(--muted); font-size: 13px; }
    .modal.annual-review-modal { max-width: 780px; }
    .review-tabs {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }
    .review-tab-btn {
      padding: 6px 13px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--surface-soft);
      color: var(--muted);
    }
    .review-tab-btn.active {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
    .stats-hist {
      display: grid;
      grid-template-columns: repeat(10, 1fr);
      gap: 6px;
      align-items: end;
      height: 110px;
      padding: 12px 10px 6px;
      border-radius: 12px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      margin-bottom: 16px;
    }
    .stats-hist-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      height: 100%;
      justify-content: flex-end;
    }
    .stats-hist-bar {
      width: 100%;
      min-height: 3px;
      border-radius: 4px 4px 2px 2px;
      background: var(--accent-grad);
    }
    .stats-hist-cnt { font-size: 10px; color: var(--muted); }
    .stats-hist-lbl { font-size: 10.5px; color: var(--text); font-weight: 600; }
    .portrait-card {
      padding: 18px;
      border-radius: 16px;
      border: 1px solid var(--border);
      background: var(--surface-soft);
      box-shadow: var(--shadow-sm);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .portrait-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .portrait-title { font-size: 18px; font-weight: 800; color: var(--text); }
    .portrait-badge {
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
      background: rgba(91, 108, 249, 0.16);
      color: var(--accent);
    }
    .portrait-summary { font-size: 13.5px; line-height: 1.7; color: var(--text-secondary); }
    .portrait-recs {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 10px;
    }
    .portrait-rec-item {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 9px 10px;
      border-radius: 12px;
      background: var(--surface);
      border: 1px solid var(--border);
      cursor: pointer;
      text-align: left;
      transition: border-color 0.15s ease, transform 0.15s ease;
    }
    .portrait-rec-item:hover {
      border-color: var(--accent);
      transform: translateY(-1px);
    }
    .portrait-rec-cover {
      width: 46px;
      height: 64px;
      border-radius: 7px;
      overflow: hidden;
      flex-shrink: 0;
      background: var(--surface-soft);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 18px;
    }
    .portrait-rec-cover img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .portrait-rec-body {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .portrait-rec-head {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .portrait-rec-title {
      font-weight: 700;
      font-size: 13px;
      color: var(--text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 100%;
    }
    .portrait-rec-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: var(--muted);
    }
    .portrait-rec-kind {
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 600;
      background: rgba(91, 108, 249, 0.12);
      color: var(--accent);
    }
    .portrait-rec-score {
      color: #f59e0b;
      font-weight: 650;
    }
    .portrait-rec-reason {
      font-size: 11.5px;
      line-height: 1.45;
      color: var(--muted);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .collage-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    #annualPosterCanvas {
      width: 100%;
      max-width: 460px;
      height: auto;
      border-radius: 14px;
      border: 1px solid var(--border);
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.25);
    }

    /* ---------- 系列关系 ---------- */
    .series-section { margin-top: 12px; }
    .series-group { margin-bottom: 10px; }
    .series-group-title { font-size: 13px; font-weight: 650; color: var(--text); margin-bottom: 6px; }
    .series-item { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 10px; cursor: pointer; transition: background 0.15s; }
    .series-item:hover { background: var(--surface-soft); }
    .series-item.series-item-season { cursor: default; }
    .series-item.is-current {
      cursor: default;
      background: var(--accent-soft);
      border: 1px solid rgba(91, 108, 249, 0.28);
    }
    .series-item-current-tag {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--accent);
      color: #fff;
      flex-shrink: 0;
    }
    .series-season-pill {
      padding: 0 6px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      font-weight: 650;
    }
    .series-item-arrow { color: var(--muted); font-size: 16px; line-height: 1; flex-shrink: 0; opacity: 0.55; transition: transform 0.15s ease, opacity 0.15s ease; }
    .series-item:not(.series-item-season):hover .series-item-arrow { opacity: 1; transform: translateX(2px); color: var(--accent); }
    .series-item-cover { width: 36px; height: 50px; border-radius: 6px; overflow: hidden; flex-shrink: 0; background: var(--surface-soft); }
    .series-item-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .series-item-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .series-item-title { font-size: 13px; font-weight: 600; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .series-item-orig { font-size: 11px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .series-item-meta { display: flex; gap: 8px; font-size: 11px; color: var(--muted); flex-wrap: wrap; }
    .series-item-score { color: #f59e0b; font-weight: 600; }
    .series-item-type { font-size: 10px; padding: 2px 7px; border-radius: 999px; color: #fff; flex-shrink: 0; font-weight: 600; }
    .series-item-cover-empty { display: flex; align-items: center; justify-content: center; font-size: 18px; }
    .series-item-kind { color: var(--muted); }
    .series-item-indirect { opacity: 0.92; }
    .series-item-indirect-tag { font-size: 9.5px; padding: 1px 5px; border-radius: 999px; background: var(--surface-soft); border: 1px dashed var(--border-strong); color: var(--muted); flex-shrink: 0; }
    .series-indirect-tip { font-size: 11px; color: var(--muted); padding: 6px 8px; margin-bottom: 8px; background: var(--surface-soft); border-radius: 8px; border-left: 3px solid var(--accent); }
    .series-empty { padding: 20px 14px; text-align: center; border: 1px dashed var(--border); border-radius: 12px; display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .series-empty-icon { font-size: 22px; line-height: 1; opacity: 0.55; }
    .series-empty-title { font-size: 13px; font-weight: 650; color: var(--text); line-height: 1.5; }
    .series-empty-desc { font-size: 11.5px; color: var(--muted); line-height: 1.65; }
    .series-empty-link { font-size: 11.5px; color: var(--accent); text-decoration: none; margin-top: 4px; }
    .series-empty-link:hover { text-decoration: underline; }

    @media (max-width: 760px) {
      .container { padding: calc(10px + env(safe-area-inset-top, 0px)) 12px calc(94px + env(safe-area-inset-bottom, 0px)); }
      .topbar {
        flex-wrap: nowrap;
        gap: 8px;
        margin-bottom: 12px;
      }
      .brand { min-width: 0; flex: 1; gap: 9px; }
      .brand-logo { width: 36px; height: 36px; border-radius: 11px; }
      .brand-logo svg.ico { width: 18px; height: 18px; }
      .brand-text { min-width: 0; }
      .brand-text h1 {
        font-size: 16.5px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .brand-text span {
        font-size: 11.5px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .actions { flex-shrink: 0; flex-wrap: nowrap; gap: 5px; }
      .actions button { padding: 7px 11px; font-size: 12.5px; }
      .actions button.icon-btn { width: 35px; height: 35px; }
      .user-chip { max-width: 94px; padding: 4px 8px 4px 5px; font-size: 12px; }
      .user-chip .role-badge { display: none; }
      #addBtnLabel { display: none; }
      #addBtn { width: 35px; height: 35px; padding: 0; }
      .channel-bar {
        top: calc(6px + env(safe-area-inset-top, 0px));
        padding: 6px;
        border-radius: 15px;
      }
      .channel-bar .channel-tabs { display: none; }
      .channel-bar.mobile-hidden { display: none; }
      .subview-tabs { width: 100%; justify-content: space-between; }
      .subview-tab { flex: 1; text-align: center; }

      .mobile-dock {
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        gap: 4px;
        position: fixed;
        left: 14px;
        right: 14px;
        max-width: 420px;
        margin: 0 auto;
        bottom: calc(12px + env(safe-area-inset-bottom, 0px));
        z-index: 38;
        padding: 5px;
        border-radius: 28px;
        background: rgba(255, 255, 255, 0.52);
        backdrop-filter: blur(28px) saturate(1.85);
        -webkit-backdrop-filter: blur(28px) saturate(1.85);
        border: 1px solid rgba(255, 255, 255, 0.68);
        box-shadow:
          0 14px 36px rgba(15, 23, 42, 0.14),
          inset 0 1px 0 rgba(255, 255, 255, 0.88),
          inset 0 -1px 0 rgba(15, 23, 42, 0.05);
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        transition: opacity 0.16s ease;
      }
      html[data-theme="dark"] .mobile-dock {
        background: rgba(15, 23, 42, 0.56);
        border-color: rgba(255, 255, 255, 0.16);
        box-shadow:
          0 16px 40px rgba(0, 0, 0, 0.48),
          inset 0 1px 0 rgba(255, 255, 255, 0.18),
          inset 0 -1px 0 rgba(0, 0, 0, 0.25);
      }
      .mobile-dock.hidden { display: none; }
      body.modal-open .mobile-dock { opacity: 0; pointer-events: none; }
      .dock-thumb {
        position: absolute;
        top: 5px;
        bottom: 5px;
        left: 0;
        border-radius: 22px;
        pointer-events: none;
        z-index: 0;
        opacity: 0;
        background: rgba(255, 255, 255, 0.84);
        border: 1px solid rgba(255, 255, 255, 0.92);
        box-shadow:
          0 4px 14px rgba(91, 108, 249, 0.16),
          inset 0 1px 0 rgba(255, 255, 255, 0.95);
        transition: transform 0.3s cubic-bezier(0.22, 1.12, 0.36, 1), width 0.25s ease, opacity 0.18s ease;
      }
      html[data-theme="dark"] .dock-thumb {
        background: rgba(129, 140, 248, 0.24);
        border-color: rgba(255, 255, 255, 0.18);
        box-shadow:
          0 4px 16px rgba(99, 102, 241, 0.28),
          inset 0 1px 0 rgba(255, 255, 255, 0.22);
      }
      .mobile-dock.thumb-ready .dock-thumb { opacity: 1; }
      .mobile-dock.dragging .dock-thumb {
        transition: none;
        box-shadow:
          0 6px 20px rgba(91, 108, 249, 0.28),
          inset 0 1px 0 rgba(255, 255, 255, 0.95);
      }
      html[data-theme="dark"] .mobile-dock.dragging .dock-thumb {
        background: rgba(129, 140, 248, 0.34);
      }
      .dock-btn {
        position: relative;
        z-index: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 3px;
        padding: 7px 4px;
        border: none;
        border-radius: 22px;
        background: transparent;
        backdrop-filter: none;
        color: var(--muted);
        font-size: 11px;
        font-weight: 600;
        transition: color 0.18s ease, transform 0.16s ease;
      }
      .dock-btn svg.ico { width: 20px; height: 20px; transition: transform 0.16s ease; }
      .dock-btn.active,
      .dock-btn.drag-target {
        color: var(--accent);
        font-weight: 700;
      }
      .dock-btn.drag-target svg.ico { transform: scale(1.08); }
      .dock-btn:hover:not(:disabled) { transform: none; }
      .dock-btn:active:not(:disabled) { transform: scale(0.94); }

      .discover-cats, .tag-filter-bar, .ranking-filters {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
        padding-bottom: 2px;
        width: 100%;
      }
      .discover-cats::-webkit-scrollbar,
      .tag-filter-bar::-webkit-scrollbar,
      .ranking-filters::-webkit-scrollbar { display: none; }
      .ranking-toolbar { gap: 8px; }
      .ranking-pill-group { flex-wrap: nowrap; flex-shrink: 0; }
      .ranking-tools { width: 100%; flex-wrap: nowrap; }
      .ranking-search { flex: 1; width: auto; min-width: 0; }
      .discover-tools { width: 100%; margin-left: 0; }
      .discover-search { flex: 1; width: auto; min-width: 120px; }

      .stats-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .stats-grid .stat-card:first-child { grid-column: 1 / -1; flex-direction: row; justify-content: space-between; align-items: center; }
      .form-grid { grid-template-columns: 1fr; }
      .cards-grid { grid-template-columns: 1fr; }
      /* 移动端两列海报展示：发现页与个人片单海报墙保持 2:3 竖排海报双列网格 */
      .cards-grid.poster-wall,
      .discover-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
      .discover-grid .poster-card {
        flex-direction: column;
        align-items: stretch;
        border-radius: 14px;
        min-height: 0;
      }
      .discover-grid .poster-card-cover {
        width: 100%;
        flex: none;
        aspect-ratio: 2 / 3;
      }
      .discover-grid .poster-card-body {
        padding: 9px 10px 10px;
        gap: 5px;
        min-width: 0;
        justify-content: flex-start;
      }
      .discover-grid .poster-card-title {
        font-size: 13.5px;
        line-height: 1.3;
        -webkit-line-clamp: 1;
        display: -webkit-box;
      }
      .discover-grid .poster-card-sub {
        font-size: 11px;
        line-height: 1.38;
        -webkit-line-clamp: 1;
        min-height: 16px;
      }
      .discover-grid .poster-card-btn {
        margin-top: auto;
        width: 100%;
        padding: 6px 8px;
        font-size: 11.5px;
        border-radius: 9px;
      }
      .discover-grid .score-pill,
      .discover-grid .saved-pill,
      .discover-grid .poster-year-pill {
        font-size: 10px;
        padding: 2px 6px;
      }
      .discover-grid .score-pill,
      .discover-grid .saved-pill { top: 6px; }
      .discover-grid .score-pill { left: 6px; }
      .discover-grid .saved-pill { right: 6px; }
      .discover-grid .poster-year-pill { left: 6px; bottom: 6px; }
      .cards-grid.poster-wall .poster-wall-card {
        flex-direction: column;
        align-items: stretch;
        border-radius: 14px;
      }
      .cards-grid.poster-wall .poster-wall-cover {
        width: 100%;
        flex: none;
        aspect-ratio: 2 / 3;
      }
      .cards-grid.poster-wall .poster-wall-info {
        min-width: 0;
        padding: 8px 9px 9px;
      }
      .cards-grid.poster-wall .poster-wall-title { font-size: 13.5px; }
      .cards-grid.poster-wall .poster-wall-meta { font-size: 11px; }
      .cards-grid.poster-wall .poster-status-pill {
        font-size: 10px;
        padding: 2px 6px;
        top: 6px;
        right: 6px;
      }
      .cards-grid.poster-wall .poster-quick-btn {
        font-size: 10.5px;
        padding: 3px 8px;
        right: 6px;
        bottom: 8px;
      }

      /* Bottom-sheet modal presentation */
      .modal-backdrop { align-items: flex-end; padding: 0; }
      .modal, .detail-modal {
        border-radius: 22px 22px 0 0;
        max-height: 92vh;
        animation: sheetUp 0.2s ease-out;
      }
      .modal::before, .detail-modal::before {
        content: "";
        display: block;
        width: 40px;
        height: 4px;
        border-radius: 999px;
        background: var(--border-strong);
        margin: 10px auto 2px;
        position: relative;
        z-index: 4;
      }
      .detail-modal::before {
        position: absolute;
        left: 50%;
        top: 8px;
        transform: translateX(-50%);
        margin: 0;
        background: rgba(255, 255, 255, 0.55);
      }
      .detail-body { padding: 0 18px 22px; margin-top: -54px; }
      .detail-footer { margin: 16px -18px -22px; padding: 11px 18px calc(14px + env(safe-area-inset-bottom, 0px)); }
      .detail-top { flex-direction: column; align-items: center; text-align: center; gap: 14px; }
      .detail-poster { width: 138px; height: 194px; }
      .detail-main { padding-top: 0; width: 100%; }
      .detail-title-row { justify-content: center; }
      .detail-badges { justify-content: center; }
      .detail-main .tags-row { justify-content: center; }
      .quick-rating-bar { justify-content: center; }
      .back-top-btn { right: 14px; bottom: calc(82px + env(safe-area-inset-bottom, 0px)); }
      .toast { bottom: calc(82px + env(safe-area-inset-bottom, 0px)); }
      .mode-switcher { grid-template-columns: 1fr; }
      .invite-create-row { grid-template-columns: 1fr 1fr; }
      .invite-create-row button { grid-column: 1 / -1; }
      .ranking-row {
        flex-wrap: wrap;
        gap: 11px;
        padding: 12px;
      }
      .rank-side {
        width: 100%;
        justify-content: space-between;
        padding-top: 8px;
        border-top: 1px solid var(--border);
      }
      .rank-counts { justify-content: flex-start; }
    }
    @media (max-width: 520px) {
      .topbar { gap: 6px; }
      .brand { gap: 6px; flex: 1 0 auto; }
      .brand-logo { width: 30px; height: 30px; border-radius: 9px; flex-shrink: 0; }
      .brand-logo svg.ico { width: 15px; height: 15px; }
      .brand-text h1 { font-size: 14.5px; white-space: nowrap; }
      .brand-text span { display: none; }
      .actions { gap: 4px; }
      .actions button.icon-btn, #addBtn { width: 30px; height: 30px; }
      .actions button.icon-btn svg.ico, #addBtn svg.ico { width: 15px; height: 15px; }
      .view-switch { padding: 2px; border-radius: 9px; gap: 1px; }
      .view-switch-btn { width: 24px; height: 26px; border-radius: 7px; }
      .view-switch-btn svg.ico { width: 14px; height: 14px; }
      .user-chip { width: 30px; height: 30px; min-width: 30px; padding: 0; justify-content: center; }
      .user-chip-avatar { width: 24px; height: 24px; font-size: 11px; }
      #userChipName { display: none; }
    }

    /* iOS 原生侧载壳（由 WebBridge 注入 html.ios-native-app）质感优化 */
    html.ios-native-app {
      -webkit-tap-highlight-color: transparent;
    }
    html.ios-native-app .topbar,
    html.ios-native-app .channel-bar,
    html.ios-native-app .mobile-dock,
    html.ios-native-app .filter-chip,
    html.ios-native-app .poster-card,
    html.ios-native-app .poster-wall-card,
    html.ios-native-app button {
      -webkit-touch-callout: none;
      -webkit-user-select: none;
      user-select: none;
    }
    html.ios-native-app input,
    html.ios-native-app textarea,
    html.ios-native-app .detail-summary,
    html.ios-native-app .dplayer-ep-synopsis-body {
      -webkit-user-select: text;
      user-select: text;
    }
    html.ios-native-app .poster-card,
    html.ios-native-app .poster-wall-card,
    html.ios-native-app .anime-card,
    html.ios-native-app .filter-chip,
    html.ios-native-app button {
      transition: transform 0.14s ease, background-color 0.16s ease, box-shadow 0.16s ease;
    }
    html.ios-native-app .poster-card:active,
    html.ios-native-app .poster-wall-card:active,
    html.ios-native-app button:active:not(:disabled) {
      transform: scale(0.975);
    }
    html.ios-native-app .mobile-dock {
      backdrop-filter: blur(32px) saturate(2);
      -webkit-backdrop-filter: blur(32px) saturate(2);
    }
`;
