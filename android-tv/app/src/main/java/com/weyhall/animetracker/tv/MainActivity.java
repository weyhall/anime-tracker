package com.weyhall.animetracker.tv;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.RadioGroup;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.GridLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import org.json.JSONArray;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

public class MainActivity extends Activity {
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
    private Models.CalendarPayload cachedCalendar = null;
    private final List<IptvModels.IptvChannel> cachedIptvAll = new ArrayList<>();
    private String selectedIptvGroup = "全部";
    private String lastSearchQuery = "";
    private String lastSearchChannel = "anime";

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
                startActivity(i);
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
        buildNavRail();
        updateUserLabel();
        loadCurrentNav();
    }

    @Override
    protected void onResume() {
        super.onResume();
        updateUserLabel();
        if (isMyLibraryNav(currentNav)) {
            loadCurrentNav();
        } else if (NAV_IPTV.equals(currentNav) && !cachedIptvAll.isEmpty()) {
            renderIptvGroupsBar();
            applyIptvGroupFilter();
        }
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
            if (idx == 4) {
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
                    List<IptvModels.IptvSource> local = iptvStore.getSources();
                    List<IptvModels.IptvSource> merged = IptvStore.mergeLocalWithCloud(payload.sources, local);
                    if (merged.size() > payload.sources.size()) {
                        String wantActive = (payload.activeId != null && !payload.activeId.isEmpty())
                                ? payload.activeId : iptvStore.getActiveSourceId();
                        api.syncIptvSources(merged, wantActive, false, new ApiClient.Callback<IptvStore.CloudIptvPayload>() {
                            @Override
                            public void onSuccess(IptvStore.CloudIptvPayload synced) {
                                iptvStore.applyCloudSources(synced.sources, synced.activeId);
                                loadIptvPlaylistFromActive(forceRefresh);
                            }

                            @Override
                            public void onError(String message) {
                                iptvStore.applyCloudSources(merged, wantActive);
                                loadIptvPlaylistFromActive(forceRefresh);
                            }
                        });
                    } else {
                        iptvStore.applyCloudSources(payload.sources, payload.activeId);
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

    private void renderIptvGroupsBar() {
        filterBar.removeAllViews();
        if (cachedIptvAll.isEmpty()) return;
        filterScroll.setVisibility(View.VISIBLE);
        final Set<String> favs = iptvStore.getFavorites();
        int favCount = 0;
        Set<String> groups = new LinkedHashSet<>();
        for (IptvModels.IptvChannel c : cachedIptvAll) {
            if (favs.contains(c.favKey())) favCount++;
            if (c.group != null && !c.group.isEmpty()) groups.add(c.group);
        }
        addFilterChip("全部 (" + cachedIptvAll.size() + ")", "全部".equals(selectedIptvGroup), new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                selectedIptvGroup = "全部";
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
            for (IptvModels.IptvChannel c : cachedIptvAll) {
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

    private void applyIptvGroupFilter() {
        Set<String> favs = iptvStore.getFavorites();
        List<IptvModels.IptvChannel> filtered = new ArrayList<>();
        for (IptvModels.IptvChannel c : cachedIptvAll) {
            if ("全部".equals(selectedIptvGroup)) {
                filtered.add(c);
            } else if ("收藏".equals(selectedIptvGroup)) {
                if (favs.contains(c.favKey())) filtered.add(c);
            } else if (selectedIptvGroup.equals(c.group)) {
                filtered.add(c);
            }
        }
        iptvAdapter.submitList(filtered, favs);
        if (filtered.isEmpty()) {
            tvStatusHint.setVisibility(View.VISIBLE);
            tvStatusHint.setText("收藏".equals(selectedIptvGroup) ? "暂无收藏频道，长按频道卡片或播放时按菜单键可收藏" : "该分组暂无频道");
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
        String activeId = iptvStore.getActiveSourceId();
        String[] labels = new String[sources.size() + 1];
        for (int i = 0; i < sources.size(); i++) {
            IptvModels.IptvSource s = sources.get(i);
            labels[i] = (s.id.equals(activeId) ? "✓ " : "   ") + s.name + "\n   " + s.url;
        }
        labels[sources.size()] = "+ 添加新直播源";

        new AlertDialog.Builder(this)
                .setTitle("管理 IPTV 直播源（点击切换，可选操作）")
                .setItems(labels, new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        if (which == sources.size()) {
                            showEditIptvSourceDialog(null);
                            return;
                        }
                        final IptvModels.IptvSource picked = sources.get(which);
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
                                                        iptvStore.applyCloudSources(p.sources, p.activeId);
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

    private void showEditIptvSourceDialog(final IptvModels.IptvSource existing) {
        View view = getLayoutInflater().inflate(R.layout.dialog_iptv_source, null);
        final EditText etName = view.findViewById(R.id.etSourceName);
        final EditText etUrl = view.findViewById(R.id.etSourceUrl);
        if (existing != null) {
            etName.setText(existing.name);
            etUrl.setText(existing.url);
        }
        new AlertDialog.Builder(this)
                .setTitle(existing == null ? "添加 IPTV 直播源" : "编辑 IPTV 直播源")
                .setView(view)
                .setPositiveButton("保存并加载", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        final String name = etName.getText().toString().trim();
                        final String url = etUrl.getText().toString().trim();
                        if (url.isEmpty() || (!url.startsWith("http://") && !url.startsWith("https://"))) {
                            Toast.makeText(MainActivity.this, "请输入以 http:// 或 https:// 开头的有效地址", Toast.LENGTH_LONG).show();
                            return;
                        }
                        final String editId = existing != null ? existing.id : null;
                        iptvStore.addOrUpdateSource(editId, name, url);
                        selectedIptvGroup = "全部";
                        currentNav = NAV_IPTV;
                        buildNavRail();
                        switchGridMode(true);
                        if (api.isLoggedInHint()) {
                            api.saveIptvSource(editId, name, url, new ApiClient.Callback<IptvStore.CloudIptvPayload>() {
                                @Override
                                public void onSuccess(IptvStore.CloudIptvPayload p) {
                                    iptvStore.applyCloudSources(p.sources, p.activeId);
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
        Button btnChangePwd = view.findViewById(R.id.btnChangePassword);
        Button btnLogout = view.findViewById(R.id.btnLogoutAccount);
        final Button btnDecoder = view.findViewById(R.id.btnSettingDecoder);
        final Button btnOverscan = view.findViewById(R.id.btnSettingOverscan);
        final Button btnSkipIntro = view.findViewById(R.id.btnSettingSkipIntro);
        final Button btnSkipOutro = view.findViewById(R.id.btnSettingSkipOutro);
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
        String verStr = "1.7.0";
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
                                iptvStore.applyCloudSources(p.sources, p.activeId);
                            }

                            @Override
                            public void onError(String message) {
                            }
                        });
                        dialog.dismiss();
                        buildNavRail();
                        loadCurrentNav();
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

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
