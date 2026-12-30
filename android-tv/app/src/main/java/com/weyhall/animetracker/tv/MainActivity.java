package com.weyhall.animetracker.tv;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.RadioGroup;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.GridLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import org.json.JSONArray;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public class MainActivity extends Activity {
    private static final String NAV_CONTINUE = "continue";
    private static final String NAV_MY_ANIME = "my_anime";
    private static final String NAV_MY_MOVIE = "my_movie";
    private static final String NAV_MY_TV = "my_tv";
    private static final String NAV_MY_SHORT = "my_short";
    private static final String NAV_DISC_ANIME_HOT = "anime_hot";
    private static final String NAV_DISC_MOVIE = "movie_latest";
    private static final String NAV_DISC_TV = "tv_hot";
    private static final String NAV_DISC_SHORT = "short_live";
    private static final String NAV_CALENDAR = "calendar";
    private static final String NAV_IPTV = "iptv";
    private static final String NAV_SEARCH = "search";
    private static final String NAV_ACCOUNT = "account";

    private static final int DISCOVER_PAGE_SIZE = 30;
    private static final int DISCOVER_MAX_ITEMS = 300;
    private static final String PREF_SEARCH_HISTORY = "tv_search_history_v1";
    private static final String KEY_SEARCH_QUERIES = "queries";
    private static final String PREF_UI = "tv_ui_prefs_v1";
    private static final String KEY_OVERSCAN_LEVEL = "overscan_level";
    private static final String PREF_VOD = "tv_vod_prefs_v1";
    private static final String KEY_DECODER_MODE = "decoder_mode";
    private static final String KEY_SKIP_INTRO_GLOBAL = "skip_intro_global";
    private static final String KEY_SKIP_OUTRO_GLOBAL = "skip_outro_global";
    private static final String KEY_AD_FILTER = "enable_ad_filter_v1";
    private static final String KEY_DANMAKU_ENABLED = "danmaku_enabled_v1";
    private static final String KEY_AUTO_SCROBBLE = "auto_scrobble_v1";
    private static final String PREF_CONTINUE_COVERS = "tv_continue_cover_cache_v1";
    private static final long PUSH_POLL_INTERVAL_MS = 8000L;
    private static final int[] SKIP_OPTIONS = new int[]{0, 60, 85, 90, 120};

    private ApiClient api;
    private IptvStore iptvStore;
    private PosterAdapter posterAdapter;
    private IptvAdapter iptvAdapter;
    private GridLayoutManager gridLayoutManager;

    private View mainRoot;
    private LinearLayout navContainer;
    private TextView tvUserStatus;
    private TextView tvPageTitle;
    private TextView tvStatusHint;
    private Button btnManageIptv;
    private Button btnLoadMore;
    private HorizontalScrollView myCategoryScroll;
    private LinearLayout myCategoryBar;
    private HorizontalScrollView filterScroll;
    private LinearLayout filterBar;
    private RecyclerView posterGrid;

    private String currentNav = NAV_DISC_ANIME_HOT;
    private String activeDiscoverCollection = "anime_hot";
    private String activeDiscoverLabel = "年度热门";
    private int discoverLoadedCount = 0;
    private int discoverNextStart = 0;
    private int discoverTotal = 0;
    private boolean discoverLoading = false;
    private boolean discoverHasMore = false;
    private int discoverRequestSeq = 0;

    private String currentStatusFilter = "全部";
    private int currentWeekday = 0;
    private boolean calendarOnlyMine = false;
    private boolean forceRefreshNext = false;

    private final List<Models.MediaItem> cachedSavedAll = new ArrayList<>();
    private final List<Models.PlayProgress> cachedContinueList = new ArrayList<>();
    private final Set<String> continueCoverTried = new HashSet<>();
    private Models.CalendarPayload cachedCalendar = null;
    private final List<IptvModels.IptvChannel> cachedIptvAll = new ArrayList<>();
    private Map<String, List<IptvModels.EpgProgram>> cachedEpgMap = new HashMap<>();
    private String selectedIptvGroup = "全部";
    private String lastSearchQuery = "";
    private String lastSearchChannel = "anime";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private LanTransferServer lanTransferServer;
    private String lastHandledPushId = "";
    private Runnable pushPollTask;
    private boolean isResumed = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        api = TvApp.get().getApiClient();
        iptvStore = new IptvStore(this, api);

        mainRoot = findViewById(R.id.mainRoot);
        navContainer = findViewById(R.id.navContainer);
        tvUserStatus = findViewById(R.id.tvUserStatus);
        tvPageTitle = findViewById(R.id.tvPageTitle);
        tvStatusHint = findViewById(R.id.tvStatusHint);
        btnManageIptv = findViewById(R.id.btnManageIptv);
        btnLoadMore = findViewById(R.id.btnLoadMore);
        myCategoryScroll = findViewById(R.id.myCategoryScroll);
        myCategoryBar = findViewById(R.id.myCategoryBar);
        filterScroll = findViewById(R.id.filterScroll);
        filterBar = findViewById(R.id.filterBar);
        posterGrid = findViewById(R.id.posterGrid);

        applyOverscanPadding();
        gridLayoutManager = new GridLayoutManager(this, resolvePosterSpanCount());
        posterGrid.setLayoutManager(gridLayoutManager);
        posterAdapter = new PosterAdapter(TvApp.get().getImageLoader(), new PosterAdapter.OnItemClickListener() {
            @Override
            public void onItemClick(Models.MediaItem item) {
                Intent i = new Intent(MainActivity.this, DetailActivity.class);
                i.putExtra(DetailActivity.EXTRA_ITEM, item);
                if (NAV_CONTINUE.equals(currentNav)) {
                    i.putExtra(DetailActivity.EXTRA_AUTO_PLAY, true);
                }
                startActivity(i);
            }
        });
        posterAdapter.setOnItemLongClickListener(new PosterAdapter.OnItemLongClickListener() {
            @Override
            public void onItemLongClick(final Models.MediaItem item) {
                if (!NAV_CONTINUE.equals(currentNav) || item == null) return;
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("移除继续观看")
                        .setMessage("确定要从「继续观看」中移除《" + item.title + "》吗？")
                        .setPositiveButton("移除", new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface dialog, int which) {
                                final String key = item.id;
                                api.deletePlayProgress(key, new ApiClient.Callback<Boolean>() {
                                    @Override
                                    public void onSuccess(Boolean result) {
                                        for (int idx = cachedContinueList.size() - 1; idx >= 0; idx--) {
                                            Models.PlayProgress p = cachedContinueList.get(idx);
                                            if (p != null && key != null && key.equals(p.key)) {
                                                cachedContinueList.remove(idx);
                                            }
                                        }
                                        if (NAV_CONTINUE.equals(currentNav)) {
                                            renderContinueList();
                                        }
                                        Toast.makeText(MainActivity.this, "已移除", Toast.LENGTH_SHORT).show();
                                    }

                                    @Override
                                    public void onError(String message) {
                                        Toast.makeText(MainActivity.this, "移除失败：" + message, Toast.LENGTH_SHORT).show();
                                    }
                                });
                            }
                        })
                        .setNegativeButton("取消", null)
                        .show();
            }
        });
        iptvAdapter = new IptvAdapter(TvApp.get().getImageLoader(), new IptvAdapter.OnChannelActionListener() {
            @Override
            public void onChannelClick(IptvModels.IptvChannel channel, int position) {
                Intent i = new Intent(MainActivity.this, IptvPlayerActivity.class);
                i.putExtra(IptvPlayerActivity.EXTRA_CHANNELS, iptvAdapter.getSnapshot());
                i.putExtra(IptvPlayerActivity.EXTRA_CHANNEL_INDEX, position);
                startActivity(i);
            }

            @Override
            public void onChannelLongClick(IptvModels.IptvChannel channel, int position) {
                boolean added = iptvStore.toggleFavorite(channel);
                Toast.makeText(MainActivity.this, added ? "已收藏 " + channel.name : "已取消收藏 " + channel.name, Toast.LENGTH_SHORT).show();
                renderIptvGroupsBar();
                applyIptvGroupFilter();
            }
        });
        posterGrid.setAdapter(posterAdapter);

        posterGrid.addOnScrollListener(new RecyclerView.OnScrollListener() {
            @Override
            public void onScrolled(@NonNull RecyclerView recyclerView, int dx, int dy) {
                if (!isDiscoverNav(currentNav) || discoverLoading || !discoverHasMore) return;
                int totalCount = posterAdapter.getItemCount();
                if (totalCount == 0) return;
                int lastVisible = gridLayoutManager.findLastVisibleItemPosition();
                if (lastVisible >= totalCount - 10) {
                    loadNextDiscoverPage(false);
                }
            }
        });

        findViewById(R.id.btnRefresh).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                forceRefreshNext = true;
                loadCurrentNav();
            }
        });

        btnLoadMore.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (isDiscoverNav(currentNav) && !discoverLoading && discoverHasMore) {
                    loadNextDiscoverPage(false);
                }
            }
        });

        btnManageIptv.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showIptvSourceManagerDialog();
            }
        });

        currentNav = NAV_DISC_ANIME_HOT;
        activeDiscoverCollection = "anime_hot";
        activeDiscoverLabel = "年度热门";
        lanTransferServer = new LanTransferServer(new LanTransferServer.OnSourceUploadedListener() {
            @Override
            public void onSourceUploaded(org.json.JSONObject payload) {
                handleLanSourceUploaded(payload);
            }
        });
        lanTransferServer.start();
        iptvAdapter.setFontScale(iptvStore.getFontScaleFactor());
        buildNavRail();
        updateUserLabel();
        loadCurrentNav();
    }

    private void handleLanSourceUploaded(org.json.JSONObject payload) {
        if (payload == null) return;
        String mode = payload.optString("mode", "url").trim().toLowerCase(java.util.Locale.US);
        String name = payload.optString("name", "").trim();
        if ("xtream".equals(mode)) {
            String server = payload.optString("server", "");
            String user = payload.optString("username", "");
            String pass = payload.optString("password", "");
            IptvModels.XtreamUrls urls = IptvParser.buildXtreamUrls(server, user, pass);
            if (urls == null) {
                Toast.makeText(this, "扫码传源：Xtream 参数无效", Toast.LENGTH_LONG).show();
                return;
            }
            String label = name.isEmpty() ? "Xtream(" + user.trim() + ")" : name;
            iptvStore.addOrUpdateSource(null, label, urls.playlistUrl);
            if (iptvStore.getEpgUrl().isEmpty()) {
                iptvStore.setEpgUrl(urls.epgUrl);
            }
            LanTransferServer.DiagnosticLogBuffer.log("LAN", "扫码添加 Xtream 源：" + label);
            Toast.makeText(this, "已接收 Xtream 直播源：" + label, Toast.LENGTH_LONG).show();
        } else if ("epg".equals(mode)) {
            String url = payload.optString("url", "").trim();
            if (!url.startsWith("http://") && !url.startsWith("https://")) return;
            iptvStore.setEpgUrl(url);
            LanTransferServer.DiagnosticLogBuffer.log("LAN", "扫码更新 EPG：" + url);
            Toast.makeText(this, "已接收 EPG 节目单链接", Toast.LENGTH_LONG).show();
        } else {
            String url = payload.optString("url", "").trim();
            if (!url.startsWith("http://") && !url.startsWith("https://")) return;
            String label = name.isEmpty() ? "扫码导入源" : name;
            iptvStore.addOrUpdateSource(null, label, url);
            LanTransferServer.DiagnosticLogBuffer.log("LAN", "扫码添加直播源：" + label);
            Toast.makeText(this, "已接收直播源：" + label, Toast.LENGTH_LONG).show();
        }
        if (api.isLoggedInHint()) {
            api.syncIptvSources(iptvStore.getSources(), iptvStore.getActiveSourceId(), true,
                    iptvStore.getEpgUrl(), iptvStore.getChannelRules(), null);
        }
        if (NAV_IPTV.equals(currentNav)) {
            selectedIptvGroup = "全部";
            loadIptvPlaylistFromActive(true);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        isResumed = true;
        updateUserLabel();
        if (NAV_CONTINUE.equals(currentNav) || isMyLibraryNav(currentNav)) {
            loadCurrentNav();
        } else if (NAV_IPTV.equals(currentNav) && !cachedIptvAll.isEmpty()) {
            renderIptvGroupsBar();
            applyIptvGroupFilter();
        }
        startPushPolling();
    }

    @Override
    protected void onPause() {
        isResumed = false;
        stopPushPolling();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        stopPushPolling();
        if (lanTransferServer != null) {
            lanTransferServer.stop();
            lanTransferServer = null;
        }
        super.onDestroy();
    }

    private void startPushPolling() {
        stopPushPolling();
        if (!api.isLoggedInHint()) return;
        pushPollTask = new Runnable() {
            @Override
            public void run() {
                if (!isResumed || !api.isLoggedInHint()) return;
                api.pollTvPush(lastHandledPushId, new ApiClient.Callback<Models.TvPushPayload>() {
                    @Override
                    public void onSuccess(Models.TvPushPayload push) {
                        if (isResumed && push != null && push.id != null && !push.id.isEmpty()
                                && !push.id.equals(lastHandledPushId)) {
                            handleIncomingPush(push);
                        }
                        if (isResumed && pushPollTask != null) {
                            mainHandler.postDelayed(pushPollTask, PUSH_POLL_INTERVAL_MS);
                        }
                    }

                    @Override
                    public void onError(String message) {
                        if (isResumed && pushPollTask != null) {
                            mainHandler.postDelayed(pushPollTask, PUSH_POLL_INTERVAL_MS);
                        }
                    }
                });
            }
        };
        mainHandler.postDelayed(pushPollTask, 2000L);
    }

    private void stopPushPolling() {
        if (pushPollTask != null) {
            mainHandler.removeCallbacks(pushPollTask);
            pushPollTask = null;
        }
    }

    private void handleIncomingPush(final Models.TvPushPayload push) {
        lastHandledPushId = push.id;
        if ("iptv".equals(push.type)) {
            String url = push.iptvUrl == null ? "" : push.iptvUrl.trim();
            if (url.isEmpty()) return;
            String name = (push.iptvName == null || push.iptvName.trim().isEmpty()) ? "手机推送直播源" : push.iptvName.trim();
            Toast.makeText(this, "收到手机推送直播源：" + name, Toast.LENGTH_LONG).show();
            iptvStore.addOrUpdateSource(null, name, url);
            api.saveIptvSource(null, name, url, new ApiClient.Callback<IptvStore.CloudIptvPayload>() {
                @Override
                public void onSuccess(IptvStore.CloudIptvPayload p) {
                    iptvStore.applyCloudSources(p.sources, p.activeId, p.epgUrl);
                }

                @Override
                public void onError(String message) {
                }
            });
            selectedIptvGroup = "全部";
            currentNav = NAV_IPTV;
            buildNavRail();
            switchGridMode(true);
            loadIptvPlaylistFromActive(true);
            return;
        }
        Models.MediaItem item = push.toMediaItem();
        if (item.title == null || item.title.isEmpty()) return;
        Toast.makeText(this, "收到手机推送：" + item.title, Toast.LENGTH_LONG).show();
        Intent i = new Intent(MainActivity.this, DetailActivity.class);
        i.putExtra(DetailActivity.EXTRA_ITEM, item);
        i.putExtra(DetailActivity.EXTRA_AUTO_PLAY, true);
        startActivity(i);
    }

    private void updateUserLabel() {
        String u = api.getSavedUsername();
        tvUserStatus.setText(u.isEmpty() ? "未登录（游客浏览）" : "已登录：" + u);
    }

    private static class NavEntry {
        final String key;
        final String label;

        NavEntry(String key, String label) {
            this.key = key;
            this.label = label;
        }
    }

    private static class SubCollection {
        final String key;
        final String label;

        SubCollection(String key, String label) {
            this.key = key;
            this.label = label;
        }
    }

    private static boolean isDiscoverNav(String nav) {
        return NAV_DISC_ANIME_HOT.equals(nav)
                || NAV_DISC_MOVIE.equals(nav)
                || NAV_DISC_TV.equals(nav)
                || NAV_DISC_SHORT.equals(nav);
    }

    private static boolean isMyLibraryNav(String nav) {
        return NAV_MY_ANIME.equals(nav)
                || NAV_MY_MOVIE.equals(nav)
                || NAV_MY_TV.equals(nav)
                || NAV_MY_SHORT.equals(nav);
    }

    private static String discoverNavLabel(String nav) {
        if (NAV_DISC_MOVIE.equals(nav)) return "热门电影";
        if (NAV_DISC_TV.equals(nav)) return "热门剧集";
        if (NAV_DISC_SHORT.equals(nav)) return "热门短剧";
        return "热门番剧";
    }

    private List<SubCollection> getSubCollections(String nav) {
        if (NAV_DISC_SHORT.equals(nav)) {
            return Arrays.asList(
                    new SubCollection("short_live", "真人剧"),
                    new SubCollection("short_comic", "漫剧"),
                    new SubCollection("short_ai", "AI剧")
            );
        }
        if (NAV_DISC_MOVIE.equals(nav)) {
            return Arrays.asList(
                    new SubCollection("movie_latest", "最新热映"),
                    new SubCollection("movie_recent", "近期热门"),
                    new SubCollection("movie_score", "高分佳作"),
                    new SubCollection("movie_us", "欧美大片"),
                    new SubCollection("movie_jp", "日本电影")
            );
        }
        if (NAV_DISC_TV.equals(nav)) {
            return Arrays.asList(
                    new SubCollection("tv_hot", "综合热播"),
                    new SubCollection("tv_domestic", "国产剧"),
                    new SubCollection("tv_us", "欧美剧"),
                    new SubCollection("tv_jp", "日剧"),
                    new SubCollection("tv_kr", "韩剧")
            );
        }
        return Arrays.asList(
                new SubCollection("anime_season", "当季新番"),
                new SubCollection("anime_hot", "年度热门"),
                new SubCollection("anime_rank", "高分口碑"),
                new SubCollection("anime_comedy", "喜剧推荐"),
                new SubCollection("anime_movie", "剧场版")
        );
    }

    private int resolvePosterSpanCount() {
        int sw = getResources().getConfiguration().screenWidthDp;
        if (sw >= 1080) return 6;
        if (sw >= 820) return 5;
        return 4;
    }

    private int getOverscanLevel() {
        SharedPreferences ui = getSharedPreferences(PREF_UI, MODE_PRIVATE);
        int lvl = ui.getInt(KEY_OVERSCAN_LEVEL, 1);
        return Math.max(0, Math.min(3, lvl));
    }

    private void applyOverscanPadding() {
        if (mainRoot == null) return;
        int lvl = getOverscanLevel();
        int padHDp = lvl == 0 ? 12 : lvl == 2 ? 44 : lvl == 3 ? 60 : 28;
        int padVDp = lvl == 0 ? 10 : lvl == 2 ? 24 : lvl == 3 ? 32 : 16;
        mainRoot.setPadding(dp(padHDp), dp(padVDp), dp(padHDp), dp(padVDp));
    }

    private void buildNavRail() {
        navContainer.removeAllViews();
        List<NavEntry> entries = Arrays.asList(
                new NavEntry(NAV_CONTINUE, "继续观看"),
                new NavEntry(NAV_DISC_ANIME_HOT, "热门番剧"),
                new NavEntry(NAV_DISC_MOVIE, "热门电影"),
                new NavEntry(NAV_DISC_TV, "热门剧集"),
                new NavEntry(NAV_DISC_SHORT, "热门短剧"),
                new NavEntry(NAV_CALENDAR, "放送日历"),
                new NavEntry(NAV_IPTV, "IPTV 直播"),
                new NavEntry(NAV_SEARCH, "搜索影视"),
                new NavEntry(NAV_ACCOUNT, "账号与设置")
        );
        int dp4 = dp(4);
        int dp12 = dp(12);
        int dp3 = dp(3);
        int dividerColor = getResources().getColor(R.color.tv_border);
        boolean firstFocusRequested = false;
        for (int idx = 0; idx < entries.size(); idx++) {
            final NavEntry entry = entries.get(idx);
            if (idx == 5) {
                View divider = new View(this);
                divider.setBackgroundColor(dividerColor);
                LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT, dp(1));
                dlp.setMargins(dp(4), dp(6), dp(4), dp(6));
                divider.setLayoutParams(dlp);
                navContainer.addView(divider);
            }
            boolean selected = entry.key.equals(currentNav)
                    || (NAV_ACCOUNT.equals(entry.key) && isMyLibraryNav(currentNav));
            Button b = new Button(this);
            b.setText(entry.label);
            b.setTextSize(15f);
            b.setSingleLine(true);
            b.setEllipsize(TextUtils.TruncateAt.END);
            b.setGravity(Gravity.LEFT | Gravity.CENTER_VERTICAL);
            b.setPadding(dp12, dp4, dp12, dp4);
            b.setTextColor(getResources().getColor(R.color.tv_text));
            b.setBackgroundResource(R.drawable.bg_nav_item);
            b.setFocusable(true);
            b.setSelected(selected);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, dp(42));
            lp.setMargins(0, dp3, 0, dp3);
            b.setLayoutParams(lp);
            b.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    onNavSelected(entry.key, entry.label);
                }
            });
            navContainer.addView(b);
            if (!firstFocusRequested && selected) {
                firstFocusRequested = true;
                b.requestFocus();
            }
        }
    }

    private void onNavSelected(String key, String label) {
        if (NAV_ACCOUNT.equals(key)) {
            showAccountDialog();
            return;
        }
        if (NAV_SEARCH.equals(key)) {
            showSearchDialog();
            return;
        }
        if (NAV_CONTINUE.equals(key) && !api.isLoggedInHint()) {
            Toast.makeText(this, "请先登录查看继续观看", Toast.LENGTH_SHORT).show();
            showAccountDialog();
            return;
        }
        if ((NAV_MY_ANIME.equals(key) || NAV_MY_MOVIE.equals(key) || NAV_MY_TV.equals(key) || NAV_MY_SHORT.equals(key)) && !api.isLoggedInHint()) {
            Toast.makeText(this, "请先登录查看个人片单", Toast.LENGTH_SHORT).show();
            showAccountDialog();
            return;
        }
        currentNav = key;
        if (isDiscoverNav(key)) {
            if (NAV_DISC_MOVIE.equals(key)) {
                activeDiscoverCollection = "movie_latest";
                activeDiscoverLabel = "最新热映";
            } else if (NAV_DISC_TV.equals(key)) {
                activeDiscoverCollection = "tv_hot";
                activeDiscoverLabel = "综合热播";
            } else if (NAV_DISC_SHORT.equals(key)) {
                activeDiscoverCollection = "short_live";
                activeDiscoverLabel = "真人剧";
            } else {
                activeDiscoverCollection = "anime_hot";
                activeDiscoverLabel = "年度热门";
            }
        }
        tvPageTitle.setText(label);
        buildNavRail();
        loadCurrentNav();
    }

    private void switchGridMode(boolean isIptv) {
        int targetSpan = isIptv ? 4 : resolvePosterSpanCount();
        if (gridLayoutManager.getSpanCount() != targetSpan) {
            gridLayoutManager.setSpanCount(targetSpan);
        }
        RecyclerView.Adapter<?> desired = isIptv ? iptvAdapter : posterAdapter;
        if (posterGrid.getAdapter() != desired) {
            posterGrid.setAdapter(desired);
        }
        btnManageIptv.setVisibility(isIptv ? View.VISIBLE : View.GONE);
        if (!isIptv) {
            btnLoadMore.setVisibility(View.GONE);
        }
    }

    private void loadCurrentNav() {
        tvStatusHint.setVisibility(View.VISIBLE);
        tvStatusHint.setText("正在加载...");
        myCategoryScroll.setVisibility(View.GONE);
        filterScroll.setVisibility(View.GONE);
        final boolean refresh = forceRefreshNext;
        forceRefreshNext = false;

        if (NAV_IPTV.equals(currentNav)) {
            switchGridMode(true);
            loadIptvMode(refresh);
            return;
        }

        switchGridMode(false);

        if (NAV_CONTINUE.equals(currentNav)) {
            loadContinueWatching();
            return;
        }

        if (isMyLibraryNav(currentNav)) {
            final String mt = NAV_MY_MOVIE.equals(currentNav) ? "movie" : NAV_MY_TV.equals(currentNav) ? "tv" : NAV_MY_SHORT.equals(currentNav) ? "short" : "anime";
            tvPageTitle.setText(NAV_MY_MOVIE.equals(currentNav) ? "我的电影" : NAV_MY_TV.equals(currentNav) ? "我的剧集" : NAV_MY_SHORT.equals(currentNav) ? "我的短剧" : "我的追番");
            renderMyCategoryBar();
            api.fetchMyItems(mt, new ApiClient.Callback<List<Models.MediaItem>>() {
                @Override
                public void onSuccess(List<Models.MediaItem> result) {
                    cachedSavedAll.clear();
                    if (result != null) cachedSavedAll.addAll(result);
                    renderSavedFilterBar();
                    applySavedFilter();
                }

                @Override
                public void onError(String message) {
                    updateUserLabel();
                    tvStatusHint.setVisibility(View.VISIBLE);
                    tvStatusHint.setText("加载失败：" + message);
                    posterAdapter.submitList(null);
                    if (message != null && (message.contains("未登录") || message.contains("未授权") || message.contains("401"))) {
                        showAccountDialog();
                    }
                }
            });
            return;
        }

        if (NAV_CALENDAR.equals(currentNav)) {
            tvPageTitle.setText("放送日历");
            api.fetchCalendar(new ApiClient.Callback<Models.CalendarPayload>() {
                @Override
                public void onSuccess(Models.CalendarPayload result) {
                    cachedCalendar = result;
                    if (currentWeekday == 0 && result != null) {
                        currentWeekday = result.todayWeekday;
                    }
                    renderCalendarBar();
                    applyCalendarFilter();
                }

                @Override
                public void onError(String message) {
                    tvStatusHint.setVisibility(View.VISIBLE);
                    tvStatusHint.setText("放送日历加载失败：" + message);
                    posterAdapter.submitList(null);
                }
            });
            return;
        }

        if (NAV_SEARCH.equals(currentNav) && !lastSearchQuery.isEmpty()) {
            executeSearch(lastSearchQuery, lastSearchChannel);
            return;
        }

        loadDiscoverCollection(refresh);
    }

    private void loadContinueWatching() {
        tvPageTitle.setText("继续观看");
        filterScroll.setVisibility(View.GONE);
        tvStatusHint.setVisibility(View.VISIBLE);
        tvStatusHint.setText("正在同步继续观看进度...");
        api.fetchAllPlayProgress(new ApiClient.Callback<List<Models.PlayProgress>>() {
            @Override
            public void onSuccess(List<Models.PlayProgress> result) {
                if (!NAV_CONTINUE.equals(currentNav)) return;
                cachedContinueList.clear();
                if (result != null) cachedContinueList.addAll(result);
                enrichContinueFromCacheAndSaved(cachedContinueList);
                renderContinueList();
                hydrateMissingContinueCovers(cachedContinueList);
            }

            @Override
            public void onError(String message) {
                if (!NAV_CONTINUE.equals(currentNav)) return;
                updateUserLabel();
                tvStatusHint.setVisibility(View.VISIBLE);
                tvStatusHint.setText("继续观看加载失败：" + message);
                posterAdapter.submitList(null);
                if (message != null && (message.contains("未登录") || message.contains("未授权") || message.contains("401"))) {
                    showAccountDialog();
                }
            }
        });
    }

    private void renderContinueList() {
        List<Models.MediaItem> items = new ArrayList<>();
        for (Models.PlayProgress p : cachedContinueList) {
            if (p != null) {
                items.add(p.toMediaItem());
            }
        }
        posterAdapter.submitList(items);
        if (items.isEmpty()) {
            tvStatusHint.setVisibility(View.VISIBLE);
            tvStatusHint.setText("暂无播放记录，点击任意影视开始观看后会出现在这里（长按卡片可移除）");
        } else {
            tvStatusHint.setVisibility(View.GONE);
        }
    }

    private static String normalizeTitleKey(String s) {
        if (s == null) return "";
        return s.toLowerCase(Locale.US).replaceAll("[\\s\\p{Punct}（）()【】\\[\\]：:·・—-]+", "");
    }

    private void saveContinueCoverCache(String key, String cover) {
        if (key == null || key.isEmpty() || cover == null || cover.trim().isEmpty()) return;
        getSharedPreferences(PREF_CONTINUE_COVERS, MODE_PRIVATE)
                .edit().putString(key, cover.trim()).apply();
    }

    private String readContinueCoverCache(String key) {
        if (key == null || key.isEmpty()) return "";
        return getSharedPreferences(PREF_CONTINUE_COVERS, MODE_PRIVATE).getString(key, "");
    }

    private void enrichContinueFromCacheAndSaved(List<Models.PlayProgress> list) {
        if (list == null || list.isEmpty()) return;
        for (Models.PlayProgress p : list) {
            if (p == null) continue;
            if (p.cover != null && !p.cover.trim().isEmpty()) {
                saveContinueCoverCache(p.key, p.cover);
                continue;
            }
            String cached = readContinueCoverCache(p.key);
            if (!cached.isEmpty()) {
                p.cover = cached;
                continue;
            }
            String pNorm = normalizeTitleKey(p.title);
            for (Models.MediaItem m : cachedSavedAll) {
                if (m == null || m.cover == null || m.cover.trim().isEmpty()) continue;
                boolean idMatch = (p.bgmId > 0 && m.bgmId == p.bgmId)
                        || (p.tmdbId > 0 && m.tmdbId == p.tmdbId)
                        || (p.sourceId != null && !p.sourceId.isEmpty() && p.sourceId.equals(m.sourceId))
                        || (p.key != null && !p.key.isEmpty() && p.key.equals(m.id));
                boolean titleMatch = !pNorm.isEmpty() && pNorm.equals(normalizeTitleKey(m.title));
                if (idMatch || titleMatch) {
                    p.cover = m.cover.trim();
                    saveContinueCoverCache(p.key, p.cover);
                    break;
                }
            }
        }
    }

    private void hydrateMissingContinueCovers(List<Models.PlayProgress> list) {
        if (list == null || list.isEmpty()) return;
        int dispatched = 0;
        for (final Models.PlayProgress p : list) {
            if (dispatched >= 6) break;
            if (p == null || p.key == null || p.key.isEmpty()) continue;
            if (p.cover != null && !p.cover.trim().isEmpty()) continue;
            if (continueCoverTried.contains(p.key)) continue;
            continueCoverTried.add(p.key);
            dispatched++;

            if (p.tmdbId > 0 || p.bgmId > 0) {
                final String kind = (p.mediaType != null && !p.mediaType.isEmpty()) ? p.mediaType : "anime";
                final String dk;
                if (p.tmdbId > 0) {
                    String tt = (p.tmdbType != null && !p.tmdbType.isEmpty())
                            ? p.tmdbType
                            : ("movie".equals(kind) ? "movie" : "tv");
                    dk = "tmdb:" + tt + ":" + p.tmdbId;
                } else {
                    dk = String.valueOf(p.bgmId);
                }
                api.fetchDiscoverDetail(kind, dk, new ApiClient.Callback<Models.MediaItem>() {
                    @Override
                    public void onSuccess(Models.MediaItem detail) {
                        if (detail != null && detail.cover != null && !detail.cover.trim().isEmpty()) {
                            applyHydratedContinueCover(p, detail.cover.trim());
                        } else {
                            hydrateContinueCoverBySearch(p);
                        }
                    }

                    @Override
                    public void onError(String message) {
                        hydrateContinueCoverBySearch(p);
                    }
                });
            } else {
                hydrateContinueCoverBySearch(p);
            }
        }
    }

    private void hydrateContinueCoverBySearch(final Models.PlayProgress p) {
        if (p == null || p.title == null || p.title.trim().isEmpty()) return;
        String mt = (p.mediaType != null && !p.mediaType.isEmpty()) ? p.mediaType : "anime";
        String kw = Models.PlaySourceResult.cleanSearchKeyword(p.title, "short".equals(mt));
        if (kw.isEmpty()) return;
        api.searchMedia(kw, mt, new ApiClient.Callback<List<Models.MediaItem>>() {
            @Override
            public void onSuccess(List<Models.MediaItem> results) {
                if (results == null || results.isEmpty()) return;
                String targetNorm = normalizeTitleKey(p.title);
                String picked = "";
                for (Models.MediaItem m : results) {
                    if (m == null || m.cover == null || m.cover.trim().isEmpty()) continue;
                    if (picked.isEmpty()) picked = m.cover.trim();
                    if (!targetNorm.isEmpty() && targetNorm.equals(normalizeTitleKey(m.title))) {
                        picked = m.cover.trim();
                        break;
                    }
                }
                if (!picked.isEmpty()) {
                    applyHydratedContinueCover(p, picked);
                }
            }

            @Override
            public void onError(String message) {
            }
        });
    }

    private void applyHydratedContinueCover(Models.PlayProgress p, String coverUrl) {
        if (p == null || coverUrl == null || coverUrl.trim().isEmpty()) return;
        String clean = coverUrl.trim();
        p.cover = clean;
        saveContinueCoverCache(p.key, clean);
        for (Models.PlayProgress cur : cachedContinueList) {
            if (cur != null && p.key.equals(cur.key)) {
                cur.cover = clean;
            }
        }
        if (NAV_CONTINUE.equals(currentNav)) {
            renderContinueList();
        }
        api.savePlayProgress(p);
    }

    private void loadDiscoverCollection(boolean refresh) {
        renderDiscoverSubBar();
        discoverRequestSeq++;
        discoverLoadedCount = 0;
        discoverNextStart = 0;
        discoverTotal = 0;
        discoverLoading = false;
        discoverHasMore = true;
        posterAdapter.submitList(null);
        updateDiscoverHeader();
        loadNextDiscoverPage(refresh, true);
    }

    private void loadNextDiscoverPage(boolean refresh) {
        loadNextDiscoverPage(refresh, false);
    }

    private void loadNextDiscoverPage(final boolean refresh, final boolean autoChainSecondPage) {
        if (discoverLoading || !discoverHasMore) return;
        discoverLoading = true;
        final int mySeq = discoverRequestSeq;
        final int start = discoverNextStart;
        final String col = activeDiscoverCollection;
        if (start == 0) {
            tvStatusHint.setVisibility(View.VISIBLE);
            tvStatusHint.setText("正在加载...");
        } else {
            btnLoadMore.setText("加载中...");
        }

        api.fetchDiscoverList(col, start, DISCOVER_PAGE_SIZE, refresh, new ApiClient.Callback<Models.DiscoverPage>() {
            @Override
            public void onSuccess(Models.DiscoverPage page) {
                if (mySeq != discoverRequestSeq || !isDiscoverNav(currentNav)) return;
                discoverLoading = false;
                List<Models.MediaItem> batch = page != null ? page.items : null;
                int batchSize = batch != null ? batch.size() : 0;
                if (start == 0) {
                    posterAdapter.submitList(batch);
                } else {
                    posterAdapter.appendList(batch);
                }
                discoverLoadedCount = posterAdapter.getItemCount();
                discoverNextStart = start + batchSize;
                discoverTotal = page != null && page.total > 0 ? Math.min(page.total, DISCOVER_MAX_ITEMS) : DISCOVER_MAX_ITEMS;
                discoverHasMore = batchSize > 0
                        && discoverNextStart < discoverTotal
                        && discoverLoadedCount < DISCOVER_MAX_ITEMS;

                if (discoverLoadedCount == 0) {
                    tvStatusHint.setVisibility(View.VISIBLE);
                    tvStatusHint.setText("暂无条目");
                } else {
                    tvStatusHint.setVisibility(View.GONE);
                }
                updateDiscoverHeader();

                if (autoChainSecondPage && discoverHasMore && discoverLoadedCount < 60) {
                    loadNextDiscoverPage(false, false);
                }
            }

            @Override
            public void onError(String message) {
                if (mySeq != discoverRequestSeq) return;
                discoverLoading = false;
                btnLoadMore.setText("加载更多");
                if (discoverLoadedCount == 0) {
                    tvStatusHint.setVisibility(View.VISIBLE);
                    tvStatusHint.setText("加载失败：" + message);
                } else {
                    Toast.makeText(MainActivity.this, "加载更多失败：" + message, Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    private void updateDiscoverHeader() {
        String countText = discoverLoadedCount > 0 ? "（已加载 " + discoverLoadedCount + " 部）" : "";
        tvPageTitle.setText(discoverNavLabel(currentNav) + " · " + activeDiscoverLabel + countText);
        if (isDiscoverNav(currentNav) && discoverHasMore && discoverLoadedCount > 0) {
            btnLoadMore.setVisibility(View.VISIBLE);
            btnLoadMore.setText("加载更多");
        } else {
            btnLoadMore.setVisibility(View.GONE);
        }
    }

    private void renderDiscoverSubBar() {
        filterBar.removeAllViews();
        List<SubCollection> subs = getSubCollections(currentNav);
        filterScroll.setVisibility(View.VISIBLE);
        for (final SubCollection sc : subs) {
            addFilterChip(sc.label, sc.key.equals(activeDiscoverCollection), new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    activeDiscoverCollection = sc.key;
                    activeDiscoverLabel = sc.label;
                    loadDiscoverCollection(false);
                }
            });
        }
    }

    private void loadIptvMode(final boolean forceRefresh) {
        if (api.isLoggedInHint()) {
            tvPageTitle.setText("IPTV 直播");
            tvStatusHint.setVisibility(View.VISIBLE);
            tvStatusHint.setText("正在从云端同步账号直播源...");
            api.fetchIptvSources(new ApiClient.Callback<IptvStore.CloudIptvPayload>() {
                @Override
                public void onSuccess(IptvStore.CloudIptvPayload payload) {
                    if (!NAV_IPTV.equals(currentNav)) return;
                    if (payload.rules != null && !payload.rules.isEmpty()) {
                        iptvStore.saveChannelRules(payload.rules);
                    }
                    List<IptvModels.IptvSource> local = iptvStore.getSources();
                    List<IptvModels.IptvSource> merged = IptvStore.mergeLocalWithCloud(payload.sources, local);
                    if (merged.size() > payload.sources.size()) {
                        String wantActive = (payload.activeId != null && !payload.activeId.isEmpty())
                                ? payload.activeId : iptvStore.getActiveSourceId();
                        api.syncIptvSources(merged, wantActive, false, new ApiClient.Callback<IptvStore.CloudIptvPayload>() {
                            @Override
                            public void onSuccess(IptvStore.CloudIptvPayload synced) {
                                iptvStore.applyCloudSources(synced.sources, synced.activeId, synced.epgUrl);
                                loadIptvPlaylistFromActive(forceRefresh);
                            }

                            @Override
                            public void onError(String message) {
                                iptvStore.applyCloudSources(merged, wantActive, payload.epgUrl);
                                loadIptvPlaylistFromActive(forceRefresh);
                            }
                        });
                    } else {
                        iptvStore.applyCloudSources(payload.sources, payload.activeId, payload.epgUrl);
                        loadIptvPlaylistFromActive(forceRefresh);
                    }
                }

                @Override
                public void onError(String message) {
                    if (!NAV_IPTV.equals(currentNav)) return;
                    loadIptvPlaylistFromActive(forceRefresh);
                }
            });
            return;
        }
        loadIptvPlaylistFromActive(forceRefresh);
    }

    private void loadIptvPlaylistFromActive(boolean forceRefresh) {
        if (IptvStore.MERGED_SOURCE_ID.equals(iptvStore.getActiveSourceId()) && iptvStore.getSources().size() >= 2) {
            tvPageTitle.setText("IPTV 直播 · 全部源（合并）");
            tvStatusHint.setVisibility(View.VISIBLE);
            tvStatusHint.setText("正在合并加载全部 " + iptvStore.getSources().size() + " 个直播源...");
            iptvStore.fetchMergedPlaylists(forceRefresh, new ApiClient.Callback<List<IptvModels.IptvChannel>>() {
                @Override
                public void onSuccess(List<IptvModels.IptvChannel> result) {
                    if (!NAV_IPTV.equals(currentNav)) return;
                    cachedIptvAll.clear();
                    if (result != null) cachedIptvAll.addAll(result);
                    renderIptvGroupsBar();
                    applyIptvGroupFilter();
                    loadIptvEpgForActive(null);
                }

                @Override
                public void onError(String message) {
                    if (!NAV_IPTV.equals(currentNav)) return;
                    cachedIptvAll.clear();
                    iptvAdapter.submitList(null, null);
                    tvStatusHint.setVisibility(View.VISIBLE);
                    tvStatusHint.setText("合并加载失败：" + message);
                }
            });
            return;
        }
        IptvModels.IptvSource active = iptvStore.getActiveSource();
        if (active == null) {
            tvPageTitle.setText("IPTV 直播");
            cachedIptvAll.clear();
            iptvAdapter.submitList(null, null);
            tvStatusHint.setVisibility(View.VISIBLE);
            tvStatusHint.setText(api.isLoggedInHint()
                    ? "暂无云端直播源，可在网页端添加自动同步，或在此输入 M3U / TXT 订阅地址"
                    : "暂无直播源，请点击右上角「管理直播源」或登录后自动同步网页端直播源");
            filterScroll.setVisibility(View.VISIBLE);
            filterBar.removeAllViews();
            addFilterChip("+ 添加直播源", true, new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    showEditIptvSourceDialog(null);
                }
            });
            return;
        }
        tvPageTitle.setText("IPTV 直播 · " + active.name);
        tvStatusHint.setVisibility(View.VISIBLE);
        tvStatusHint.setText("正在加载直播源「" + active.name + "」...");
        iptvStore.fetchPlaylist(active, forceRefresh, new ApiClient.Callback<List<IptvModels.IptvChannel>>() {
            @Override
            public void onSuccess(List<IptvModels.IptvChannel> result) {
                if (!NAV_IPTV.equals(currentNav)) return;
                cachedIptvAll.clear();
                if (result != null) cachedIptvAll.addAll(result);
                renderIptvGroupsBar();
                applyIptvGroupFilter();
                loadIptvEpgForActive(active);
            }

            @Override
            public void onError(String message) {
                if (!NAV_IPTV.equals(currentNav)) return;
                cachedIptvAll.clear();
                iptvAdapter.submitList(null, null);
                tvStatusHint.setVisibility(View.VISIBLE);
                tvStatusHint.setText("加载失败：" + message + "（可点击「管理直播源」更换或刷新）");
            }
        });
    }

    private void loadIptvEpgForActive(final IptvModels.IptvSource active) {
        String effectiveEpg = iptvStore.getEpgUrl();
        if ((effectiveEpg == null || effectiveEpg.trim().isEmpty()) && active != null) {
            effectiveEpg = iptvStore.getPlaylistEpgUrl(active.id);
        }
        if (effectiveEpg == null || effectiveEpg.trim().isEmpty()) {
            return;
        }
        api.fetchIptvEpg(effectiveEpg.trim(), new ApiClient.Callback<Map<String, List<IptvModels.EpgProgram>>>() {
            @Override
            public void onSuccess(Map<String, List<IptvModels.EpgProgram>> result) {
                if (result != null && !result.isEmpty()) {
                    cachedEpgMap = result;
                    iptvAdapter.setEpgMap(cachedEpgMap);
                }
            }

            @Override
            public void onError(String message) {
            }
        });
    }

    private List<IptvModels.IptvChannel> getVisibleIptvChannels() {
        return IptvParser.applyChannelRules(cachedIptvAll, iptvStore.getChannelRules());
    }

    private void renderIptvGroupsBar() {
        filterBar.removeAllViews();
        List<IptvModels.IptvChannel> visible = getVisibleIptvChannels();
        if (visible.isEmpty()) return;
        filterScroll.setVisibility(View.VISIBLE);
        final Set<String> favs = iptvStore.getFavorites();
        final List<String> recents = iptvStore.getRecentKeys();
        final Set<String> recentSet = new HashSet<>(recents);
        int favCount = 0;
        int recentCount = 0;
        Set<String> groups = new LinkedHashSet<>();
        for (IptvModels.IptvChannel c : visible) {
            String fk = c.favKey();
            if (favs.contains(fk)) favCount++;
            if (recentSet.contains(fk)) recentCount++;
            if (c.group != null && !c.group.isEmpty()) groups.add(c.group);
        }
        addFilterChip("🔥 热播/追节目", false, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showEpgHighlightsDialog();
            }
        });
        addFilterChip("全部 (" + visible.size() + ")", "全部".equals(selectedIptvGroup), new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                selectedIptvGroup = "全部";
                renderIptvGroupsBar();
                applyIptvGroupFilter();
            }
        });
        addFilterChip("🕒 最近观看 (" + recentCount + ")", "最近".equals(selectedIptvGroup), new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                selectedIptvGroup = "最近";
                renderIptvGroupsBar();
                applyIptvGroupFilter();
            }
        });
        addFilterChip("⭐ 收藏 (" + favCount + ")", "收藏".equals(selectedIptvGroup), new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                selectedIptvGroup = "收藏";
                renderIptvGroupsBar();
                applyIptvGroupFilter();
            }
        });
        for (final String g : groups) {
            int cnt = 0;
            for (IptvModels.IptvChannel c : visible) {
                if (g.equals(c.group)) cnt++;
            }
            addFilterChip(g + " (" + cnt + ")", g.equals(selectedIptvGroup), new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    selectedIptvGroup = g;
                    renderIptvGroupsBar();
                    applyIptvGroupFilter();
                }
            });
        }
    }

    private void showEpgHighlightsDialog() {
        final List<IptvModels.IptvChannel> visible = getVisibleIptvChannels();
        long nowSec = System.currentTimeMillis() / 1000L;
        final List<IptvModels.EpgHighlightItem> highlights = IptvParser.findEpgHighlights(
                visible, cachedEpgMap, iptvStore.getChannelRules().epgKeywords, nowSec);
        if (highlights.isEmpty()) {
            Toast.makeText(this, "暂无匹配的热播或追节目（请配置 EPG 与追节目关键词）", Toast.LENGTH_LONG).show();
            return;
        }
        String[] labels = new String[highlights.size()];
        for (int i = 0; i < highlights.size(); i++) {
            IptvModels.EpgHighlightItem it = highlights.get(i);
            String tag = it.isFollowed ? "[追节目]" : "[热播]";
            String state = it.isLive ? "直播中" : "即将播出";
            labels[i] = tag + " " + state + " · " + it.program.title + "\n" + it.channel.name;
        }
        new AlertDialog.Builder(this)
                .setTitle("热播与追节目（点击直达）")
                .setItems(labels, new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        IptvModels.IptvChannel target = highlights.get(which).channel;
                        int idx = 0;
                        String fk = target.favKey();
                        for (int i = 0; i < visible.size(); i++) {
                            if (fk.equals(visible.get(i).favKey())) {
                                idx = i;
                                break;
                            }
                        }
                        Intent intent = new Intent(MainActivity.this, IptvPlayerActivity.class);
                        intent.putExtra(IptvPlayerActivity.EXTRA_CHANNELS, new ArrayList<IptvModels.IptvChannel>(visible));
                        intent.putExtra(IptvPlayerActivity.EXTRA_CHANNEL_INDEX, idx);
                        startActivity(intent);
                    }
                })
                .setNegativeButton("关闭", null)
                .show();
    }

    private void applyIptvGroupFilter() {
        List<IptvModels.IptvChannel> visible = getVisibleIptvChannels();
        Set<String> favs = iptvStore.getFavorites();
        List<IptvModels.IptvChannel> filtered = new ArrayList<>();
        if ("最近".equals(selectedIptvGroup)) {
            List<String> recents = iptvStore.getRecentKeys();
            Map<String, IptvModels.IptvChannel> byKey = new HashMap<>();
            for (IptvModels.IptvChannel c : visible) {
                byKey.put(c.favKey(), c);
            }
            for (String rk : recents) {
                IptvModels.IptvChannel hit = byKey.get(rk);
                if (hit != null) filtered.add(hit);
            }
        } else {
            for (IptvModels.IptvChannel c : visible) {
                if ("全部".equals(selectedIptvGroup)) {
                    filtered.add(c);
                } else if ("收藏".equals(selectedIptvGroup)) {
                    if (favs.contains(c.favKey())) filtered.add(c);
                } else if (selectedIptvGroup.equals(c.group)) {
                    filtered.add(c);
                }
            }
        }
        iptvAdapter.submitList(filtered, favs);
        if (filtered.isEmpty()) {
            tvStatusHint.setVisibility(View.VISIBLE);
            if ("最近".equals(selectedIptvGroup)) {
                tvStatusHint.setText("暂无最近观看记录，点击任意频道开始观看");
            } else if ("收藏".equals(selectedIptvGroup)) {
                tvStatusHint.setText("暂无收藏频道，长按频道卡片或播放时按菜单键可收藏");
            } else {
                tvStatusHint.setText("该分组暂无频道");
            }
        } else {
            tvStatusHint.setVisibility(View.GONE);
        }
    }

    private void showIptvSourceManagerDialog() {
        final List<IptvModels.IptvSource> sources = iptvStore.getSources();
        if (sources.isEmpty()) {
            showEditIptvSourceDialog(null);
            return;
        }
        final boolean hasMerge = sources.size() >= 2;
        final int offset = hasMerge ? 1 : 0;
        String activeId = iptvStore.getActiveSourceId();
        String[] labels = new String[sources.size() + offset + 5];
        if (hasMerge) {
            labels[0] = (IptvStore.MERGED_SOURCE_ID.equals(activeId) ? "✓ " : "   ")
                    + "全部源（合并同名频道）\n   同时加载全部 " + sources.size() + " 个直播源";
        }
        for (int i = 0; i < sources.size(); i++) {
            IptvModels.IptvSource s = sources.get(i);
            labels[i + offset] = (s.id.equals(activeId) ? "✓ " : "   ") + s.name + "\n   " + s.url;
        }
        labels[sources.size() + offset] = "+ 添加新直播源";
        labels[sources.size() + offset + 1] = "+ Xtream Codes 快速添加";
        labels[sources.size() + offset + 2] = "频道规则与追节目设置";
        labels[sources.size() + offset + 3] = "📱 手机扫码传源 / 导日志";
        labels[sources.size() + offset + 4] = "配置 EPG 节目单地址";

        new AlertDialog.Builder(this)
                .setTitle("管理 IPTV 直播源（点击切换，可选操作）")
                .setItems(labels, new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        if (hasMerge && which == 0) {
                            iptvStore.setActiveSourceId(IptvStore.MERGED_SOURCE_ID);
                            selectedIptvGroup = "全部";
                            if (api.isLoggedInHint()) {
                                api.syncIptvSources(iptvStore.getSources(), IptvStore.MERGED_SOURCE_ID, false, null);
                            }
                            loadIptvPlaylistFromActive(false);
                            return;
                        }
                        int adj = which - offset;
                        if (adj == sources.size()) {
                            showEditIptvSourceDialog(null);
                            return;
                        }
                        if (adj == sources.size() + 1) {
                            showXtreamAddDialog();
                            return;
                        }
                        if (adj == sources.size() + 2) {
                            showChannelRulesDialog();
                            return;
                        }
                        if (adj == sources.size() + 3) {
                            showQrTransferDialog();
                            return;
                        }
                        if (adj == sources.size() + 4) {
                            showEditEpgUrlDialog();
                            return;
                        }
                        final IptvModels.IptvSource picked = sources.get(adj);
                        new AlertDialog.Builder(MainActivity.this)
                                .setTitle(picked.name)
                                .setItems(new String[]{"使用并加载该直播源", "编辑直播源", "删除直播源"}, new DialogInterface.OnClickListener() {
                                    @Override
                                    public void onClick(DialogInterface d2, int action) {
                                        if (action == 0) {
                                            iptvStore.setActiveSourceId(picked.id);
                                            selectedIptvGroup = "全部";
                                            if (api.isLoggedInHint()) {
                                                api.syncIptvSources(iptvStore.getSources(), picked.id, false, null);
                                            }
                                            loadIptvPlaylistFromActive(true);
                                        } else if (action == 1) {
                                            showEditIptvSourceDialog(picked);
                                        } else if (action == 2) {
                                            iptvStore.deleteSource(picked.id);
                                            selectedIptvGroup = "全部";
                                            if (api.isLoggedInHint()) {
                                                api.deleteIptvSource(picked.id, new ApiClient.Callback<IptvStore.CloudIptvPayload>() {
                                                    @Override
                                                    public void onSuccess(IptvStore.CloudIptvPayload p) {
                                                        iptvStore.applyCloudSources(p.sources, p.activeId, p.epgUrl);
                                                        loadIptvPlaylistFromActive(false);
                                                    }

                                                    @Override
                                                    public void onError(String message) {
                                                        loadIptvPlaylistFromActive(false);
                                                    }
                                                });
                                            } else {
                                                loadIptvPlaylistFromActive(false);
                                            }
                                        }
                                    }
                                })
                                .show();
                    }
                })
                .setNegativeButton("关闭", null)
                .show();
    }

    private void showXtreamAddDialog() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(16);
        box.setPadding(pad, pad / 2, pad, pad / 2);

        final EditText etServer = new EditText(this);
        etServer.setHint("服务器（如 http://host:8080）");
        etServer.setSingleLine(true);
        final EditText etUser = new EditText(this);
        etUser.setHint("用户名");
        etUser.setSingleLine(true);
        final EditText etPass = new EditText(this);
        etPass.setHint("密码");
        etPass.setSingleLine(true);
        final EditText etName = new EditText(this);
        etName.setHint("备注名称（可选）");
        etName.setSingleLine(true);
        box.addView(etServer);
        box.addView(etUser);
        box.addView(etPass);
        box.addView(etName);

        new AlertDialog.Builder(this)
                .setTitle("Xtream Codes 快速添加")
                .setView(box)
                .setPositiveButton("生成订阅并保存", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        IptvModels.XtreamUrls urls = IptvParser.buildXtreamUrls(
                                etServer.getText().toString(),
                                etUser.getText().toString(),
                                etPass.getText().toString()
                        );
                        if (urls == null) {
                            Toast.makeText(MainActivity.this, "请填写有效的服务器、用户名和密码", Toast.LENGTH_LONG).show();
                            return;
                        }
                        String label = etName.getText().toString().trim();
                        if (label.isEmpty()) label = "Xtream(" + etUser.getText().toString().trim() + ")";
                        iptvStore.addOrUpdateSource(null, label, urls.playlistUrl);
                        if (iptvStore.getEpgUrl().isEmpty()) {
                            iptvStore.setEpgUrl(urls.epgUrl);
                        }
                        if (api.isLoggedInHint()) {
                            api.syncIptvSources(iptvStore.getSources(), iptvStore.getActiveSourceId(), true,
                                    iptvStore.getEpgUrl(), iptvStore.getChannelRules(), null);
                        }
                        selectedIptvGroup = "全部";
                        currentNav = NAV_IPTV;
                        buildNavRail();
                        switchGridMode(true);
                        loadIptvPlaylistFromActive(true);
                        Toast.makeText(MainActivity.this, "已添加 Xtream 源「" + label + "」并配置 EPG", Toast.LENGTH_SHORT).show();
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void showChannelRulesDialog() {
        IptvModels.IptvChannelRules cur = iptvStore.getChannelRules();
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(16);
        box.setPadding(pad, pad / 2, pad, pad / 2);

        final EditText etHide = new EditText(this);
        etHide.setHint("屏蔽关键词（逗号分隔，如：购物,测试）");
        etHide.setText(android.text.TextUtils.join(", ", cur.hideKeywords));
        final EditText etEpgKw = new EditText(this);
        etEpgKw.setHint("追节目关键词（逗号分隔，如：欧冠,英超,新闻）");
        etEpgKw.setText(android.text.TextUtils.join(", ", cur.epgKeywords));
        final EditText etGroups = new EditText(this);
        etGroups.setHint("自定义分组（格式：体育=CCTV5,五星体育；每行一条）");
        etGroups.setMinLines(2);
        etGroups.setText(cur.formatCustomGroupsText());
        box.addView(etHide);
        box.addView(etEpgKw);
        box.addView(etGroups);

        new AlertDialog.Builder(this)
                .setTitle("频道规则与追节目（云端同步）")
                .setView(box)
                .setPositiveButton("保存并应用", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        IptvModels.IptvChannelRules next = new IptvModels.IptvChannelRules();
                        for (String tok : etHide.getText().toString().split("[,，\\r\\n]+")) {
                            String t = tok.trim();
                            if (!t.isEmpty()) next.hideKeywords.add(t);
                        }
                        for (String tok : etEpgKw.getText().toString().split("[,，\\r\\n]+")) {
                            String t = tok.trim();
                            if (!t.isEmpty()) next.epgKeywords.add(t);
                        }
                        next.customGroups.addAll(IptvModels.IptvChannelRules.parseCustomGroupsText(etGroups.getText().toString()));
                        iptvStore.saveChannelRules(next);
                        if (api.isLoggedInHint()) {
                            api.syncIptvSources(iptvStore.getSources(), iptvStore.getActiveSourceId(), true,
                                    iptvStore.getEpgUrl(), next, null);
                        }
                        selectedIptvGroup = "全部";
                        renderIptvGroupsBar();
                        applyIptvGroupFilter();
                        Toast.makeText(MainActivity.this, api.isLoggedInHint() ? "规则已保存并同步云端" : "规则已保存到本地", Toast.LENGTH_SHORT).show();
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void showQrTransferDialog() {
        final String base = lanTransferServer != null ? lanTransferServer.getBaseAddress() : "http://127.0.0.1:18766";
        final boolean[] showingLogs = new boolean[]{false};
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = dp(18);
        root.setPadding(pad, pad, pad, pad);

        final TextView tvHint = new TextView(this);
        tvHint.setTextColor(Color.WHITE);
        tvHint.setTextSize(14f);
        tvHint.setGravity(Gravity.CENTER);
        final ImageView ivQr = new ImageView(this);
        int qrSize = dp(210);
        LinearLayout.LayoutParams qrLp = new LinearLayout.LayoutParams(qrSize, qrSize);
        qrLp.topMargin = dp(12);
        qrLp.bottomMargin = dp(10);
        ivQr.setLayoutParams(qrLp);
        ivQr.setBackgroundColor(Color.WHITE);
        ivQr.setPadding(dp(8), dp(8), dp(8), dp(8));

        final TextView tvUrl = new TextView(this);
        tvUrl.setTextColor(getResources().getColor(R.color.tv_accent));
        tvUrl.setTextSize(13f);
        tvUrl.setGravity(Gravity.CENTER);

        final Runnable updateQr = new Runnable() {
            @Override
            public void run() {
                String target = base + (showingLogs[0] ? "/logs" : "/upload");
                tvHint.setText(showingLogs[0]
                        ? "手机扫码查看 / 下载电视诊断日志"
                        : "手机扫码传 M3U / Xtream / EPG 到电视");
                tvUrl.setText(target);
                Bitmap bmp = QrCodeHelper.createQrBitmap(target, dp(196));
                if (bmp != null) ivQr.setImageBitmap(bmp);
            }
        };
        updateQr.run();

        root.addView(tvHint);
        root.addView(ivQr);
        root.addView(tvUrl);

        final AlertDialog d = new AlertDialog.Builder(this)
                .setTitle("局域网扫码传源 / 诊断日志")
                .setView(root)
                .setNeutralButton("切换：导日志二维码", null)
                .setNegativeButton("关闭", null)
                .create();
        d.setOnShowListener(new DialogInterface.OnShowListener() {
            @Override
            public void onShow(DialogInterface dialog) {
                final Button switchBtn = d.getButton(AlertDialog.BUTTON_NEUTRAL);
                switchBtn.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        showingLogs[0] = !showingLogs[0];
                        switchBtn.setText(showingLogs[0] ? "切换：传源二维码" : "切换：导日志二维码");
                        updateQr.run();
                    }
                });
            }
        });
        d.show();
    }

    private void showEditEpgUrlDialog() {
        final EditText et = new EditText(this);
        et.setSingleLine(true);
        et.setHint("https://example.com/epg.xml（留空则自动读取直播源内 url-tvg）");
        et.setText(iptvStore.getEpgUrl());
        int pad = dp(16);
        et.setPadding(pad, pad, pad, pad);
        new AlertDialog.Builder(this)
                .setTitle("配置 EPG 节目单地址")
                .setView(et)
                .setPositiveButton("保存并刷新", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        final String url = et.getText().toString().trim();
                        iptvStore.setEpgUrl(url);
                        if (api.isLoggedInHint()) {
                            api.saveIptvEpgUrl(url, new ApiClient.Callback<IptvStore.CloudIptvPayload>() {
                                @Override
                                public void onSuccess(IptvStore.CloudIptvPayload p) {
                                    Toast.makeText(MainActivity.this, "EPG 地址已保存并同步到云端", Toast.LENGTH_SHORT).show();
                                    loadIptvEpgForActive(iptvStore.getActiveSource());
                                }

                                @Override
                                public void onError(String message) {
                                    Toast.makeText(MainActivity.this, "本地已保存（云同步失败：" + message + "）", Toast.LENGTH_SHORT).show();
                                    loadIptvEpgForActive(iptvStore.getActiveSource());
                                }
                            });
                        } else {
                            Toast.makeText(MainActivity.this, "EPG 地址已保存", Toast.LENGTH_SHORT).show();
                            loadIptvEpgForActive(iptvStore.getActiveSource());
                        }
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void showEditIptvSourceDialog(final IptvModels.IptvSource existing) {
        View view = getLayoutInflater().inflate(R.layout.dialog_iptv_source, null);
        final EditText etName = view.findViewById(R.id.etSourceName);
        final EditText etUrl = view.findViewById(R.id.etSourceUrl);
        final EditText etUa = view.findViewById(R.id.etSourceUa);
        final EditText etReferer = view.findViewById(R.id.etSourceReferer);
        if (existing != null) {
            etName.setText(existing.name);
            etUrl.setText(existing.url);
            if (etUa != null) etUa.setText(existing.userAgent == null ? "" : existing.userAgent);
            if (etReferer != null) etReferer.setText(existing.referer == null ? "" : existing.referer);
        }
        new AlertDialog.Builder(this)
                .setTitle(existing == null ? "添加 IPTV 直播源" : "编辑 IPTV 直播源")
                .setView(view)
                .setPositiveButton("保存并加载", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        final String name = etName.getText().toString().trim();
                        final String url = etUrl.getText().toString().trim();
                        final String ua = etUa != null ? etUa.getText().toString().replace('\r', ' ').replace('\n', ' ').trim() : "";
                        final String referer = etReferer != null ? etReferer.getText().toString().replace('\r', ' ').replace('\n', ' ').trim() : "";
                        if (url.isEmpty() || (!url.startsWith("http://") && !url.startsWith("https://"))) {
                            Toast.makeText(MainActivity.this, "请输入以 http:// 或 https:// 开头的有效地址", Toast.LENGTH_LONG).show();
                            return;
                        }
                        final String editId = existing != null ? existing.id : null;
                        iptvStore.addOrUpdateSource(editId, name, url, ua, referer);
                        selectedIptvGroup = "全部";
                        currentNav = NAV_IPTV;
                        buildNavRail();
                        switchGridMode(true);
                        if (api.isLoggedInHint()) {
                            api.saveIptvSource(editId, name, url, ua, referer, new ApiClient.Callback<IptvStore.CloudIptvPayload>() {
                                @Override
                                public void onSuccess(IptvStore.CloudIptvPayload p) {
                                    iptvStore.applyCloudSources(p.sources, p.activeId, p.epgUrl);
                                    Toast.makeText(MainActivity.this, "直播源已保存并同步到账号云端", Toast.LENGTH_SHORT).show();
                                    loadIptvPlaylistFromActive(true);
                                }

                                @Override
                                public void onError(String message) {
                                    Toast.makeText(MainActivity.this, "本地已保存（云同步失败：" + message + "）", Toast.LENGTH_LONG).show();
                                    loadIptvPlaylistFromActive(true);
                                }
                            });
                        } else {
                            loadIptvPlaylistFromActive(true);
                        }
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void renderSavedFilterBar() {
        filterBar.removeAllViews();
        filterScroll.setVisibility(View.VISIBLE);
        List<String> statuses = Arrays.asList("全部", "在追", "想看", "已看完", "搁置");
        for (final String st : statuses) {
            int count = 0;
            for (Models.MediaItem m : cachedSavedAll) {
                if ("全部".equals(st) || st.equals(m.status)) count++;
            }
            addFilterChip(st + " (" + count + ")", st.equals(currentStatusFilter), new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    currentStatusFilter = st;
                    renderSavedFilterBar();
                    applySavedFilter();
                }
            });
        }
    }

    private void applySavedFilter() {
        List<Models.MediaItem> filtered = new ArrayList<>();
        for (Models.MediaItem m : cachedSavedAll) {
            if ("全部".equals(currentStatusFilter) || currentStatusFilter.equals(m.status)) {
                filtered.add(m);
            }
        }
        posterAdapter.submitList(filtered);
        if (filtered.isEmpty()) {
            tvStatusHint.setVisibility(View.VISIBLE);
            tvStatusHint.setText("当前分类暂无作品，可在发现或搜索中添加");
        } else {
            tvStatusHint.setVisibility(View.GONE);
        }
    }

    private void renderCalendarBar() {
        filterBar.removeAllViews();
        if (cachedCalendar == null) return;
        filterScroll.setVisibility(View.VISIBLE);
        if (api.isLoggedInHint()) {
            addFilterChip(calendarOnlyMine ? "显示全部" : "仅看我在追", calendarOnlyMine, new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    calendarOnlyMine = !calendarOnlyMine;
                    renderCalendarBar();
                    applyCalendarFilter();
                }
            });
        }
        for (final Models.CalendarDay day : cachedCalendar.weekdays) {
            int cnt = 0;
            for (Models.MediaItem m : day.items) {
                if (!calendarOnlyMine || m.inMyList) cnt++;
            }
            addFilterChip(day.label + " (" + cnt + ")", currentWeekday == day.weekday, new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    currentWeekday = day.weekday;
                    renderCalendarBar();
                    applyCalendarFilter();
                }
            });
        }
        if (!cachedCalendar.upcomingTmdb.isEmpty()) {
            addFilterChip("TMDB 待播 (" + cachedCalendar.upcomingTmdb.size() + ")", currentWeekday == -1, new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    currentWeekday = -1;
                    renderCalendarBar();
                    applyCalendarFilter();
                }
            });
        }
    }

    private void applyCalendarFilter() {
        if (cachedCalendar == null) return;
        List<Models.MediaItem> out = new ArrayList<>();
        if (currentWeekday == -1) {
            out.addAll(cachedCalendar.upcomingTmdb);
        } else {
            for (Models.CalendarDay d : cachedCalendar.weekdays) {
                if (d.weekday == currentWeekday) {
                    for (Models.MediaItem m : d.items) {
                        if (!calendarOnlyMine || m.inMyList) out.add(m);
                    }
                    break;
                }
            }
        }
        posterAdapter.submitList(out);
        if (out.isEmpty()) {
            tvStatusHint.setVisibility(View.VISIBLE);
            tvStatusHint.setText(calendarOnlyMine ? "这天暂无我在追的番剧" : "这天暂无放送数据");
        } else {
            tvStatusHint.setVisibility(View.GONE);
        }
    }

    private void renderMyCategoryBar() {
        myCategoryBar.removeAllViews();
        myCategoryScroll.setVisibility(View.VISIBLE);
        List<NavEntry> cats = Arrays.asList(
                new NavEntry(NAV_MY_ANIME, "我的追番"),
                new NavEntry(NAV_MY_MOVIE, "我的电影"),
                new NavEntry(NAV_MY_TV, "我的剧集"),
                new NavEntry(NAV_MY_SHORT, "我的短剧")
        );
        for (final NavEntry cat : cats) {
            addChipTo(myCategoryBar, cat.label, cat.key.equals(currentNav), new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    if (cat.key.equals(currentNav)) return;
                    currentNav = cat.key;
                    currentStatusFilter = "全部";
                    loadCurrentNav();
                }
            });
        }
    }

    private void openMyLibrary(String navKey, Dialog dialogToClose) {
        if (!api.isLoggedInHint()) {
            Toast.makeText(this, "请先在下方登录账号以查看我的片单", Toast.LENGTH_SHORT).show();
            return;
        }
        if (dialogToClose != null) dialogToClose.dismiss();
        currentNav = navKey;
        currentStatusFilter = "全部";
        buildNavRail();
        loadCurrentNav();
    }

    private void addFilterChip(String label, boolean selected, View.OnClickListener listener) {
        addChipTo(filterBar, label, selected, listener);
    }

    private void addChipTo(LinearLayout container, String label, boolean selected, View.OnClickListener listener) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextSize(12.5f);
        b.setTextColor(getResources().getColor(R.color.tv_text));
        b.setBackgroundResource(R.drawable.bg_chip);
        b.setSelected(selected);
        b.setFocusable(true);
        b.setPadding(dp(12), dp(4), dp(12), dp(4));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(32));
        lp.setMargins(0, 0, dp(8), 0);
        b.setLayoutParams(lp);
        b.setOnClickListener(listener);
        container.addView(b);
    }

    private List<String> readSearchHistory() {
        List<String> out = new ArrayList<>();
        try {
            SharedPreferences sp = getSharedPreferences(PREF_SEARCH_HISTORY, MODE_PRIVATE);
            JSONArray arr = new JSONArray(sp.getString(KEY_SEARCH_QUERIES, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                String q = arr.optString(i, "").trim();
                if (!q.isEmpty()) out.add(q);
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    private void recordSearchHistory(String query) {
        String q = query == null ? "" : query.trim();
        if (q.length() < 2) return;
        List<String> cur = readSearchHistory();
        JSONArray next = new JSONArray();
        next.put(q);
        for (String item : cur) {
            if (next.length() >= 10) break;
            if (!item.equalsIgnoreCase(q)) next.put(item);
        }
        getSharedPreferences(PREF_SEARCH_HISTORY, MODE_PRIVATE)
                .edit().putString(KEY_SEARCH_QUERIES, next.toString()).apply();
    }

    private void clearSearchHistory() {
        getSharedPreferences(PREF_SEARCH_HISTORY, MODE_PRIVATE)
                .edit().remove(KEY_SEARCH_QUERIES).apply();
    }

    private void showSearchDialog() {
        final Dialog searchDialog = new Dialog(this, android.R.style.Theme_Holo_Dialog_NoActionBar);
        searchDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        View view = getLayoutInflater().inflate(R.layout.dialog_search, null);
        searchDialog.setContentView(view);
        Window win = searchDialog.getWindow();
        if (win != null) {
            win.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            WindowManager.LayoutParams lp = win.getAttributes();
            lp.width = Math.round(getResources().getDisplayMetrics().widthPixels * 0.64f);
            win.setAttributes(lp);
        }

        final EditText etQuery = view.findViewById(R.id.etSearchQuery);
        final RadioGroup rg = view.findViewById(R.id.rgChannel);
        final View historySection = view.findViewById(R.id.searchHistorySection);
        final LinearLayout historyContainer = view.findViewById(R.id.searchHistoryContainer);
        final Button btnClear = view.findViewById(R.id.btnClearSearchHistory);
        Button btnCancel = view.findViewById(R.id.btnCancelSearch);
        Button btnConfirm = view.findViewById(R.id.btnConfirmSearch);
        etQuery.setText(lastSearchQuery);
        if ("movie".equals(lastSearchChannel)) rg.check(R.id.rbMovie);
        else if ("tv".equals(lastSearchChannel)) rg.check(R.id.rbTv);
        else if ("short".equals(lastSearchChannel)) rg.check(R.id.rbShort);
        else rg.check(R.id.rbAnime);

        List<String> history = readSearchHistory();
        if (!history.isEmpty() && historySection != null && historyContainer != null) {
            historySection.setVisibility(View.VISIBLE);
            historyContainer.removeAllViews();
            for (final String q : history) {
                Button chip = new Button(this);
                chip.setText(q);
                chip.setTextSize(12f);
                chip.setTextColor(getResources().getColor(R.color.tv_text));
                chip.setBackgroundResource(R.drawable.bg_chip);
                chip.setFocusable(true);
                chip.setPadding(dp(10), dp(2), dp(10), dp(2));
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.WRAP_CONTENT, dp(30));
                lp.setMargins(0, 0, dp(8), 0);
                chip.setLayoutParams(lp);
                chip.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        etQuery.setText(q);
                        etQuery.setSelection(q.length());
                    }
                });
                historyContainer.addView(chip);
            }
            if (btnClear != null) {
                btnClear.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        clearSearchHistory();
                        historyContainer.removeAllViews();
                        historySection.setVisibility(View.GONE);
                    }
                });
            }
        }

        btnCancel.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                searchDialog.dismiss();
            }
        });
        btnConfirm.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String q = etQuery.getText().toString().trim();
                if (q.isEmpty()) {
                    Toast.makeText(MainActivity.this, "请输入搜索关键词", Toast.LENGTH_SHORT).show();
                    return;
                }
                int checkedId = rg.getCheckedRadioButtonId();
                String mt = "anime";
                if (checkedId == R.id.rbMovie) mt = "movie";
                else if (checkedId == R.id.rbTv) mt = "tv";
                else if (checkedId == R.id.rbShort) mt = "short";
                searchDialog.dismiss();
                currentNav = NAV_SEARCH;
                lastSearchQuery = q;
                lastSearchChannel = mt;
                buildNavRail();
                switchGridMode(false);
                executeSearch(q, mt);
            }
        });
        searchDialog.show();
    }

    private void executeSearch(String query, String mediaType) {
        recordSearchHistory(query);
        filterScroll.setVisibility(View.GONE);
        tvPageTitle.setText("搜索：" + query);
        tvStatusHint.setVisibility(View.VISIBLE);
        tvStatusHint.setText("正在搜索...");
        api.searchMedia(query, mediaType, new ApiClient.Callback<List<Models.MediaItem>>() {
            @Override
            public void onSuccess(List<Models.MediaItem> result) {
                posterAdapter.submitList(result);
                if (result == null || result.isEmpty()) {
                    tvStatusHint.setVisibility(View.VISIBLE);
                    tvStatusHint.setText("未找到相关影视条目");
                } else {
                    tvStatusHint.setVisibility(View.GONE);
                }
            }

            @Override
            public void onError(String message) {
                tvStatusHint.setVisibility(View.VISIBLE);
                tvStatusHint.setText("搜索失败：" + message);
                posterAdapter.submitList(null);
            }
        });
    }

    private static String decoderModeText(String mode) {
        if ("exo_hw".equals(mode)) return "Exo硬解";
        if ("exo_sw".equals(mode)) return "Exo软解";
        if ("system".equals(mode)) return "系统内核";
        return "自动";
    }

    private static String overscanLabel(int level) {
        if (level == 0) return "紧凑 (12dp)";
        if (level == 2) return "大边距 (44dp)";
        if (level == 3) return "超大 (60dp)";
        return "标准 (28dp)";
    }

    private void showChangePasswordDialog() {
        final Dialog pwdDialog = new Dialog(this, android.R.style.Theme_Holo_Dialog_NoActionBar);
        pwdDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        View view = getLayoutInflater().inflate(R.layout.dialog_tv_change_password, null);
        pwdDialog.setContentView(view);
        Window win = pwdDialog.getWindow();
        if (win != null) {
            win.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            WindowManager.LayoutParams lp = win.getAttributes();
            lp.width = Math.round(getResources().getDisplayMetrics().widthPixels * 0.56f);
            win.setAttributes(lp);
        }

        final EditText etCur = view.findViewById(R.id.etCurPwd);
        final EditText etNew = view.findViewById(R.id.etNewPwd);
        final EditText etConfirm = view.findViewById(R.id.etConfirmPwd);
        Button btnCancel = view.findViewById(R.id.btnCancelChangePwd);
        final Button btnConfirm = view.findViewById(R.id.btnConfirmChangePwd);

        btnCancel.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                pwdDialog.dismiss();
            }
        });
        btnConfirm.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String cur = etCur.getText().toString();
                String np = etNew.getText().toString();
                String cf = etConfirm.getText().toString();
                if (np.length() < 6 || np.length() > 72) {
                    Toast.makeText(MainActivity.this, "新密码长度须为 6-72 位", Toast.LENGTH_SHORT).show();
                    return;
                }
                if (!np.equals(cf)) {
                    Toast.makeText(MainActivity.this, "两次输入的新密码不一致", Toast.LENGTH_SHORT).show();
                    return;
                }
                btnConfirm.setEnabled(false);
                api.changePassword(cur, np, new ApiClient.Callback<Boolean>() {
                    @Override
                    public void onSuccess(Boolean ok) {
                        Toast.makeText(MainActivity.this, "登录密码已更新", Toast.LENGTH_SHORT).show();
                        pwdDialog.dismiss();
                    }

                    @Override
                    public void onError(String message) {
                        btnConfirm.setEnabled(true);
                        Toast.makeText(MainActivity.this, "修改失败：" + message, Toast.LENGTH_LONG).show();
                    }
                });
            }
        });
        pwdDialog.show();
    }

    private void showAccountDialog() {
        final Dialog dialog = new Dialog(this, android.R.style.Theme_Holo_Dialog_NoActionBar);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        View view = getLayoutInflater().inflate(R.layout.dialog_tv_settings, null);
        dialog.setContentView(view);
        Window win = dialog.getWindow();
        if (win != null) {
            win.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            WindowManager.LayoutParams lp = win.getAttributes();
            lp.width = Math.round(getResources().getDisplayMetrics().widthPixels * 0.80f);
            win.setAttributes(lp);
        }

        final SharedPreferences vodPrefs = getSharedPreferences(PREF_VOD, MODE_PRIVATE);
        final SharedPreferences uiPrefs = getSharedPreferences(PREF_UI, MODE_PRIVATE);

        TextView tvBadge = view.findViewById(R.id.tvSettingsUserBadge);
        Button btnMyAnime = view.findViewById(R.id.btnMyAnime);
        Button btnMyMovie = view.findViewById(R.id.btnMyMovie);
        Button btnMyTv = view.findViewById(R.id.btnMyTv);
        Button btnMyShort = view.findViewById(R.id.btnMyShort);
        final EditText etUrl = view.findViewById(R.id.etServerUrl);
        final Button btnTestServer = view.findViewById(R.id.btnTestServer);
        final TextView tvHealthResult = view.findViewById(R.id.tvHealthResult);
        final EditText etUser = view.findViewById(R.id.etUsername);
        final EditText etPwd = view.findViewById(R.id.etPassword);
        final Button btnLoginSync = view.findViewById(R.id.btnLoginSync);
        Button btnQrLogin = view.findViewById(R.id.btnQrLogin);
        Button btnChangePwd = view.findViewById(R.id.btnChangePassword);
        Button btnLogout = view.findViewById(R.id.btnLogoutAccount);
        final Button btnDecoder = view.findViewById(R.id.btnSettingDecoder);
        final Button btnOverscan = view.findViewById(R.id.btnSettingOverscan);
        final Button btnSkipIntro = view.findViewById(R.id.btnSettingSkipIntro);
        final Button btnSkipOutro = view.findViewById(R.id.btnSettingSkipOutro);
        final Button btnAdFilter = view.findViewById(R.id.btnSettingAdFilter);
        final Button btnDanmaku = view.findViewById(R.id.btnSettingDanmaku);
        final Button btnAutoScrobble = view.findViewById(R.id.btnSettingAutoScrobble);
        final Button btnFontScale = view.findViewById(R.id.btnSettingFontScale);
        final Button btnMinimalLive = view.findViewById(R.id.btnSettingMinimalLive);
        final Button btnSubStyle = view.findViewById(R.id.btnSettingSubStyle);
        Button btnQrTransfer = view.findViewById(R.id.btnSettingQrTransfer);
        Button btnManageIptv = view.findViewById(R.id.btnSettingManageIptv);
        Button btnClearCache = view.findViewById(R.id.btnSettingClearCache);
        TextView tvVersion = view.findViewById(R.id.tvSettingsVersion);
        Button btnClose = view.findViewById(R.id.btnCloseSettings);

        boolean loggedIn = api.isLoggedInHint();
        btnMyAnime.setSelected(NAV_MY_ANIME.equals(currentNav));
        btnMyMovie.setSelected(NAV_MY_MOVIE.equals(currentNav));
        btnMyTv.setSelected(NAV_MY_TV.equals(currentNav));
        btnMyShort.setSelected(NAV_MY_SHORT.equals(currentNav));
        View.OnClickListener myLibClick = new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (!api.isLoggedInHint()) {
                    Toast.makeText(MainActivity.this, "请先在下方登录账号以查看我的片单", Toast.LENGTH_SHORT).show();
                    if (etUser.getText().toString().trim().isEmpty()) etUser.requestFocus();
                    else etPwd.requestFocus();
                    return;
                }
                int id = v.getId();
                String target = id == R.id.btnMyMovie ? NAV_MY_MOVIE
                        : id == R.id.btnMyTv ? NAV_MY_TV
                        : id == R.id.btnMyShort ? NAV_MY_SHORT
                        : NAV_MY_ANIME;
                openMyLibrary(target, dialog);
            }
        };
        btnMyAnime.setOnClickListener(myLibClick);
        btnMyMovie.setOnClickListener(myLibClick);
        btnMyTv.setOnClickListener(myLibClick);
        btnMyShort.setOnClickListener(myLibClick);

        tvBadge.setText(loggedIn ? "已登录：" + api.getSavedUsername() : "未登录（游客）");
        etUrl.setText(api.getBaseUrl());
        etUser.setText(api.getSavedUsername().isEmpty() ? "admin" : api.getSavedUsername());
        btnChangePwd.setVisibility(loggedIn ? View.VISIBLE : View.GONE);
        btnLogout.setVisibility(loggedIn ? View.VISIBLE : View.GONE);
        String verStr = "2.3.0";
        try {
            verStr = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception ignored) {
        }
        tvVersion.setText("云中TV Android TV v" + verStr);

        btnDecoder.setText("默认解码：" + decoderModeText(vodPrefs.getString(KEY_DECODER_MODE, "auto")));
        btnOverscan.setText("安全边距：" + overscanLabel(getOverscanLevel()));
        int curIntro = Math.max(0, vodPrefs.getInt(KEY_SKIP_INTRO_GLOBAL, 0));
        int curOutro = Math.max(0, vodPrefs.getInt(KEY_SKIP_OUTRO_GLOBAL, 0));
        btnSkipIntro.setText(curIntro > 0 ? "全局跳片头：" + curIntro + "s" : "全局跳片头：关");
        btnSkipOutro.setText(curOutro > 0 ? "全局跳片尾：" + curOutro + "s" : "全局跳片尾：关");
        boolean curAdFilter = vodPrefs.getBoolean(KEY_AD_FILTER, true);
        boolean curDanmaku = vodPrefs.getBoolean(KEY_DANMAKU_ENABLED, false);
        boolean curAutoScrobble = vodPrefs.getBoolean(KEY_AUTO_SCROBBLE, true);
        btnAdFilter.setText(curAdFilter ? "M3U8 去广告：开" : "M3U8 去广告：关");
        btnDanmaku.setText(curDanmaku ? "弹幕：开" : "弹幕：关");
        btnAutoScrobble.setText(curAutoScrobble ? "自动打卡：开" : "自动打卡：关");

        btnTestServer.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                btnTestServer.setEnabled(false);
                tvHealthResult.setVisibility(View.VISIBLE);
                tvHealthResult.setTextColor(getResources().getColor(R.color.tv_muted));
                tvHealthResult.setText("正在测试 /api/health ...");
                api.checkHealth(etUrl.getText().toString(), new ApiClient.Callback<String>() {
                    @Override
                    public void onSuccess(String msg) {
                        btnTestServer.setEnabled(true);
                        tvHealthResult.setTextColor(getResources().getColor(R.color.tv_green));
                        tvHealthResult.setText(msg);
                    }

                    @Override
                    public void onError(String message) {
                        btnTestServer.setEnabled(true);
                        tvHealthResult.setTextColor(getResources().getColor(R.color.tv_red));
                        tvHealthResult.setText("连接失败：" + message);
                    }
                });
            }
        });

        btnLoginSync.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String uUrl = etUrl.getText().toString().trim();
                String uName = etUser.getText().toString().trim();
                String uPwd = etPwd.getText().toString();
                btnLoginSync.setEnabled(false);
                btnLoginSync.setText("登录中...");
                api.login(uUrl, uName, uPwd, new ApiClient.Callback<Models.UserInfo>() {
                    @Override
                    public void onSuccess(Models.UserInfo user) {
                        Toast.makeText(MainActivity.this, "登录成功：" + user.username + "，可在「账号与设置」查看我的片单", Toast.LENGTH_SHORT).show();
                        updateUserLabel();
                        api.fetchIptvSources(new ApiClient.Callback<IptvStore.CloudIptvPayload>() {
                            @Override
                            public void onSuccess(IptvStore.CloudIptvPayload p) {
                                iptvStore.applyCloudSources(p.sources, p.activeId, p.epgUrl);
                            }

                            @Override
                            public void onError(String message) {
                            }
                        });
                        dialog.dismiss();
                        buildNavRail();
                        loadCurrentNav();
                        startPushPolling();
                    }

                    @Override
                    public void onError(String message) {
                        btnLoginSync.setEnabled(true);
                        btnLoginSync.setText("登录并同步");
                        Toast.makeText(MainActivity.this, "登录失败：" + message, Toast.LENGTH_LONG).show();
                    }
                });
            }
        });

        btnQrLogin.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showQrLoginDialog(etUrl.getText().toString().trim(), dialog);
            }
        });

        btnChangePwd.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showChangePasswordDialog();
            }
        });

        btnLogout.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                api.logout(new ApiClient.Callback<Boolean>() {
                    @Override
                    public void onSuccess(Boolean result) {
                        stopPushPolling();
                        cachedContinueList.clear();
                        dialog.dismiss();
                        updateUserLabel();
                        currentNav = NAV_DISC_ANIME_HOT;
                        activeDiscoverCollection = "anime_hot";
                        activeDiscoverLabel = "年度热门";
                        buildNavRail();
                        loadCurrentNav();
                        Toast.makeText(MainActivity.this, "已退出登录", Toast.LENGTH_SHORT).show();
                    }

                    @Override
                    public void onError(String message) {
                    }
                });
            }
        });

        btnDecoder.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String cur = vodPrefs.getString(KEY_DECODER_MODE, "auto");
                String next = "auto".equals(cur) ? "exo_hw"
                        : "exo_hw".equals(cur) ? "exo_sw"
                        : "exo_sw".equals(cur) ? "system" : "auto";
                vodPrefs.edit().putString(KEY_DECODER_MODE, next).apply();
                btnDecoder.setText("默认解码：" + decoderModeText(next));
            }
        });

        btnOverscan.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                int next = (getOverscanLevel() + 1) % 4;
                uiPrefs.edit().putInt(KEY_OVERSCAN_LEVEL, next).apply();
                applyOverscanPadding();
                btnOverscan.setText("安全边距：" + overscanLabel(next));
            }
        });

        btnSkipIntro.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                int cur = Math.max(0, vodPrefs.getInt(KEY_SKIP_INTRO_GLOBAL, 0));
                int next = SKIP_OPTIONS[0];
                for (int i = 0; i < SKIP_OPTIONS.length; i++) {
                    if (SKIP_OPTIONS[i] == cur) {
                        next = SKIP_OPTIONS[(i + 1) % SKIP_OPTIONS.length];
                        break;
                    }
                }
                vodPrefs.edit().putInt(KEY_SKIP_INTRO_GLOBAL, next).apply();
                btnSkipIntro.setText(next > 0 ? "全局跳片头：" + next + "s" : "全局跳片头：关");
            }
        });

        btnSkipOutro.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                int cur = Math.max(0, vodPrefs.getInt(KEY_SKIP_OUTRO_GLOBAL, 0));
                int next = SKIP_OPTIONS[0];
                for (int i = 0; i < SKIP_OPTIONS.length; i++) {
                    if (SKIP_OPTIONS[i] == cur) {
                        next = SKIP_OPTIONS[(i + 1) % SKIP_OPTIONS.length];
                        break;
                    }
                }
                vodPrefs.edit().putInt(KEY_SKIP_OUTRO_GLOBAL, next).apply();
                btnSkipOutro.setText(next > 0 ? "全局跳片尾：" + next + "s" : "全局跳片尾：关");
            }
        });

        btnAdFilter.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                boolean next = !vodPrefs.getBoolean(KEY_AD_FILTER, true);
                vodPrefs.edit().putBoolean(KEY_AD_FILTER, next).apply();
                btnAdFilter.setText(next ? "M3U8 去广告：开" : "M3U8 去广告：关");
            }
        });

        btnDanmaku.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                boolean next = !vodPrefs.getBoolean(KEY_DANMAKU_ENABLED, false);
                vodPrefs.edit().putBoolean(KEY_DANMAKU_ENABLED, next).apply();
                btnDanmaku.setText(next ? "弹幕：开" : "弹幕：关");
            }
        });

        btnAutoScrobble.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                boolean next = !vodPrefs.getBoolean(KEY_AUTO_SCROBBLE, true);
                vodPrefs.edit().putBoolean(KEY_AUTO_SCROBBLE, next).apply();
                btnAutoScrobble.setText(next ? "自动打卡：开" : "自动打卡：关");
            }
        });

        final String[] scaleLabels = new String[]{"标准", "大号", "超大"};
        if (btnFontScale != null) {
            btnFontScale.setText("界面字号：" + scaleLabels[iptvStore.getFontScaleLevel()]);
            btnFontScale.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    int next = (iptvStore.getFontScaleLevel() + 1) % 3;
                    iptvStore.setFontScaleLevel(next);
                    iptvAdapter.setFontScale(iptvStore.getFontScaleFactor());
                    btnFontScale.setText("界面字号：" + scaleLabels[next]);
                }
            });
        }
        if (btnMinimalLive != null) {
            btnMinimalLive.setText(iptvStore.isMinimalLiveMode() ? "极简直播：开" : "极简直播：关");
            btnMinimalLive.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    boolean next = !iptvStore.isMinimalLiveMode();
                    iptvStore.setMinimalLiveMode(next);
                    btnMinimalLive.setText(next ? "极简直播：开" : "极简直播：关");
                }
            });
        }
        if (btnSubStyle != null) {
            btnSubStyle.setText("字幕：" + subStyleLabel(iptvStore.getSubtitleStylePreset()));
            btnSubStyle.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    String cur = iptvStore.getSubtitleStylePreset();
                    String next = "standard".equals(cur) ? "yellow" : "yellow".equals(cur) ? "large" : "standard";
                    iptvStore.setSubtitleStylePreset(next);
                    btnSubStyle.setText("字幕：" + subStyleLabel(next));
                }
            });
        }
        if (btnQrTransfer != null) {
            btnQrTransfer.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    dialog.dismiss();
                    showQrTransferDialog();
                }
            });
        }

        btnManageIptv.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
                showIptvSourceManagerDialog();
            }
        });

        btnClearCache.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                TvApp.get().getImageLoader().clearCache();
                iptvStore.clearPlaylistCache();
                Toast.makeText(MainActivity.this, "已清理本地图片与直播歌单缓存", Toast.LENGTH_SHORT).show();
            }
        });

        btnClose.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        });

        dialog.show();
    }

    private static String subStyleLabel(String preset) {
        if ("yellow".equals(preset)) return "黄字黑边";
        if ("large".equals(preset)) return "大号高对比";
        return "标准白字";
    }

    private void showQrLoginDialog(final String serverUrl, final Dialog parentSettingsDialog) {
        final Dialog qrDialog = new Dialog(this, android.R.style.Theme_Holo_Dialog_NoActionBar);
        qrDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        View view = getLayoutInflater().inflate(R.layout.dialog_qr_login, null);
        qrDialog.setContentView(view);
        Window win = qrDialog.getWindow();
        if (win != null) {
            win.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            WindowManager.LayoutParams lp = win.getAttributes();
            lp.width = Math.round(getResources().getDisplayMetrics().widthPixels * 0.72f);
            win.setAttributes(lp);
        }

        final ImageView ivQr = view.findViewById(R.id.ivQrCode);
        final ProgressBar pbLoading = view.findViewById(R.id.pbQrLoading);
        final TextView tvPairCode = view.findViewById(R.id.tvPairCode);
        final TextView tvStatus = view.findViewById(R.id.tvQrStatus);
        final Button btnRefresh = view.findViewById(R.id.btnQrRefresh);
        Button btnClose = view.findViewById(R.id.btnQrClose);

        final boolean[] dismissed = new boolean[]{false};
        final Runnable[] pollHolder = new Runnable[1];
        final Runnable[] tickHolder = new Runnable[1];
        final int[] remainSec = new int[]{0};

        final Runnable stopTimers = new Runnable() {
            @Override
            public void run() {
                if (pollHolder[0] != null) {
                    mainHandler.removeCallbacks(pollHolder[0]);
                    pollHolder[0] = null;
                }
                if (tickHolder[0] != null) {
                    mainHandler.removeCallbacks(tickHolder[0]);
                    tickHolder[0] = null;
                }
            }
        };

        final Runnable requestCode = new Runnable() {
            @Override
            public void run() {
                stopTimers.run();
                ivQr.setImageBitmap(null);
                pbLoading.setVisibility(View.VISIBLE);
                tvPairCode.setText("------");
                tvStatus.setTextColor(getResources().getColor(R.color.tv_accent));
                tvStatus.setText("正在生成配对二维码...");
                btnRefresh.setEnabled(false);

                api.requestDevicePairCode(serverUrl, new ApiClient.Callback<Models.DevicePairCode>() {
                    @Override
                    public void onSuccess(final Models.DevicePairCode pair) {
                        if (dismissed[0]) return;
                        btnRefresh.setEnabled(true);
                        pbLoading.setVisibility(View.GONE);
                        tvPairCode.setText(pair.code);
                        String qrContent = (pair.pairUrl != null && !pair.pairUrl.isEmpty()) ? pair.pairUrl : pair.code;
                        Bitmap bmp = QrCodeHelper.createQrBitmap(qrContent, dp(196));
                        if (bmp != null) {
                            ivQr.setImageBitmap(bmp);
                        }
                        remainSec[0] = Math.max(30, pair.expiresIn);
                        tvStatus.setText("等待手机扫码授权（剩余 " + remainSec[0] + " 秒）");

                        tickHolder[0] = new Runnable() {
                            @Override
                            public void run() {
                                if (dismissed[0]) return;
                                remainSec[0] = Math.max(0, remainSec[0] - 1);
                                if (remainSec[0] <= 0) {
                                    stopTimers.run();
                                    tvStatus.setTextColor(getResources().getColor(R.color.tv_red));
                                    tvStatus.setText("配对码已过期，请点击「刷新二维码」");
                                    return;
                                }
                                tvStatus.setText("等待手机扫码授权（剩余 " + remainSec[0] + " 秒）");
                                mainHandler.postDelayed(this, 1000L);
                            }
                        };
                        mainHandler.postDelayed(tickHolder[0], 1000L);

                        pollHolder[0] = new Runnable() {
                            @Override
                            public void run() {
                                if (dismissed[0] || remainSec[0] <= 0) return;
                                api.pollDevicePairCode(serverUrl, pair.token, new ApiClient.Callback<Models.UserInfo>() {
                                    @Override
                                    public void onSuccess(Models.UserInfo user) {
                                        if (dismissed[0]) return;
                                        if (user != null) {
                                            stopTimers.run();
                                            tvStatus.setTextColor(getResources().getColor(R.color.tv_green));
                                            tvStatus.setText("授权成功，正在同步账号...");
                                            Toast.makeText(MainActivity.this, "扫码登录成功：" + user.username, Toast.LENGTH_SHORT).show();
                                            updateUserLabel();
                                            api.fetchIptvSources(new ApiClient.Callback<IptvStore.CloudIptvPayload>() {
                                                @Override
                                                public void onSuccess(IptvStore.CloudIptvPayload p) {
                                                    iptvStore.applyCloudSources(p.sources, p.activeId, p.epgUrl);
                                                }

                                                @Override
                                                public void onError(String message) {
                                                }
                                            });
                                            qrDialog.dismiss();
                                            if (parentSettingsDialog != null && parentSettingsDialog.isShowing()) {
                                                parentSettingsDialog.dismiss();
                                            }
                                            currentNav = NAV_CONTINUE;
                                            buildNavRail();
                                            loadCurrentNav();
                                            startPushPolling();
                                        } else if (!dismissed[0] && pollHolder[0] != null) {
                                            mainHandler.postDelayed(pollHolder[0], 2500L);
                                        }
                                    }

                                    @Override
                                    public void onError(String message) {
                                        if (dismissed[0]) return;
                                        if (message != null && message.contains("过期")) {
                                            stopTimers.run();
                                            tvStatus.setTextColor(getResources().getColor(R.color.tv_red));
                                            tvStatus.setText("配对码已过期，请点击「刷新二维码」");
                                        } else if (pollHolder[0] != null) {
                                            mainHandler.postDelayed(pollHolder[0], 2500L);
                                        }
                                    }
                                });
                            }
                        };
                        mainHandler.postDelayed(pollHolder[0], 2500L);
                    }

                    @Override
                    public void onError(String message) {
                        if (dismissed[0]) return;
                        btnRefresh.setEnabled(true);
                        pbLoading.setVisibility(View.GONE);
                        tvStatus.setTextColor(getResources().getColor(R.color.tv_red));
                        tvStatus.setText("生成失败：" + (message == null ? "请检查服务器地址" : message));
                    }
                });
            }
        };

        btnRefresh.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                requestCode.run();
            }
        });
        btnClose.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                qrDialog.dismiss();
            }
        });
        qrDialog.setOnDismissListener(new DialogInterface.OnDismissListener() {
            @Override
            public void onDismiss(DialogInterface dialog) {
                dismissed[0] = true;
                stopTimers.run();
            }
        });

        qrDialog.show();
        requestCode.run();
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
