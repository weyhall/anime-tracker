package com.weyhall.animetracker.tv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.RadioGroup;
import android.widget.TextView;
import android.widget.Toast;

import androidx.recyclerview.widget.GridLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class MainActivity extends Activity {
    private static final String NAV_MY_ANIME = "my_anime";
    private static final String NAV_MY_MOVIE = "my_movie";
    private static final String NAV_MY_TV = "my_tv";
    private static final String NAV_DISC_ANIME_SEASON = "anime_season";
    private static final String NAV_DISC_ANIME_HOT = "anime_hot";
    private static final String NAV_DISC_MOVIE = "movie_latest";
    private static final String NAV_DISC_TV = "tv_hot";
    private static final String NAV_CALENDAR = "calendar";
    private static final String NAV_SEARCH = "search";
    private static final String NAV_ACCOUNT = "account";

    private ApiClient api;
    private PosterAdapter adapter;
    private LinearLayout navContainer;
    private TextView tvUserStatus;
    private TextView tvPageTitle;
    private TextView tvStatusHint;
    private HorizontalScrollView filterScroll;
    private LinearLayout filterBar;
    private RecyclerView posterGrid;

    private String currentNav = NAV_DISC_ANIME_SEASON;
    private String currentStatusFilter = "全部";
    private int currentWeekday = 0;
    private boolean calendarOnlyMine = false;
    private boolean forceRefreshNext = false;

    private final List<Models.MediaItem> cachedSavedAll = new ArrayList<>();
    private Models.CalendarPayload cachedCalendar = null;
    private String lastSearchQuery = "";
    private String lastSearchChannel = "anime";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        api = TvApp.get().getApiClient();

        navContainer = findViewById(R.id.navContainer);
        tvUserStatus = findViewById(R.id.tvUserStatus);
        tvPageTitle = findViewById(R.id.tvPageTitle);
        tvStatusHint = findViewById(R.id.tvStatusHint);
        filterScroll = findViewById(R.id.filterScroll);
        filterBar = findViewById(R.id.filterBar);
        posterGrid = findViewById(R.id.posterGrid);

        posterGrid.setLayoutManager(new GridLayoutManager(this, 5));
        adapter = new PosterAdapter(TvApp.get().getImageLoader(), new PosterAdapter.OnItemClickListener() {
            @Override
            public void onItemClick(Models.MediaItem item) {
                Intent i = new Intent(MainActivity.this, DetailActivity.class);
                i.putExtra(DetailActivity.EXTRA_ITEM, item);
                startActivity(i);
            }
        });
        posterGrid.setAdapter(adapter);

        Button btnRefresh = findViewById(R.id.btnRefresh);
        btnRefresh.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                forceRefreshNext = true;
                loadCurrentNav();
            }
        });

        currentNav = api.isLoggedInHint() ? NAV_MY_ANIME : NAV_DISC_ANIME_SEASON;
        buildNavRail();
        updateUserLabel();
        loadCurrentNav();
    }

    @Override
    protected void onResume() {
        super.onResume();
        updateUserLabel();
        if (NAV_MY_ANIME.equals(currentNav) || NAV_MY_MOVIE.equals(currentNav) || NAV_MY_TV.equals(currentNav)) {
            loadCurrentNav();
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

    private void buildNavRail() {
        navContainer.removeAllViews();
        List<NavEntry> entries = Arrays.asList(
                new NavEntry(NAV_MY_ANIME, "我的追番"),
                new NavEntry(NAV_MY_MOVIE, "我的电影"),
                new NavEntry(NAV_MY_TV, "我的剧集"),
                new NavEntry(NAV_DISC_ANIME_SEASON, "当季新番"),
                new NavEntry(NAV_DISC_ANIME_HOT, "热门番剧"),
                new NavEntry(NAV_DISC_MOVIE, "最新电影"),
                new NavEntry(NAV_DISC_TV, "热播剧集"),
                new NavEntry(NAV_CALENDAR, "放送日历"),
                new NavEntry(NAV_SEARCH, "搜索影视"),
                new NavEntry(NAV_ACCOUNT, "账号设置")
        );
        int dp8 = dp(8);
        int dp12 = dp(12);
        int dp4 = dp(4);
        boolean firstFocusRequested = false;
        for (final NavEntry entry : entries) {
            Button b = new Button(this);
            b.setText(entry.label);
            b.setTextSize(14f);
            b.setGravity(Gravity.LEFT | Gravity.CENTER_VERTICAL);
            b.setPadding(dp12, dp8, dp12, dp8);
            b.setTextColor(getResources().getColor(R.color.tv_text));
            b.setBackgroundResource(R.drawable.bg_nav_item);
            b.setFocusable(true);
            b.setSelected(entry.key.equals(currentNav));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, dp(40));
            lp.setMargins(0, dp4, 0, dp4);
            b.setLayoutParams(lp);
            b.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    onNavSelected(entry.key, entry.label);
                }
            });
            navContainer.addView(b);
            if (!firstFocusRequested && entry.key.equals(currentNav)) {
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
        if ((NAV_MY_ANIME.equals(key) || NAV_MY_MOVIE.equals(key) || NAV_MY_TV.equals(key)) && !api.isLoggedInHint()) {
            Toast.makeText(this, "请先登录查看个人片单", Toast.LENGTH_SHORT).show();
            showAccountDialog();
            return;
        }
        currentNav = key;
        tvPageTitle.setText(label);
        buildNavRail();
        loadCurrentNav();
    }

    private void loadCurrentNav() {
        tvStatusHint.setVisibility(View.VISIBLE);
        tvStatusHint.setText("正在加载...");
        filterScroll.setVisibility(View.GONE);
        final boolean refresh = forceRefreshNext;
        forceRefreshNext = false;

        if (NAV_MY_ANIME.equals(currentNav) || NAV_MY_MOVIE.equals(currentNav) || NAV_MY_TV.equals(currentNav)) {
            final String mt = NAV_MY_MOVIE.equals(currentNav) ? "movie" : NAV_MY_TV.equals(currentNav) ? "tv" : "anime";
            tvPageTitle.setText(NAV_MY_MOVIE.equals(currentNav) ? "我的电影" : NAV_MY_TV.equals(currentNav) ? "我的剧集" : "我的追番");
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
                    adapter.submitList(null);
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
                    adapter.submitList(null);
                }
            });
            return;
        }

        if (NAV_SEARCH.equals(currentNav) && !lastSearchQuery.isEmpty()) {
            executeSearch(lastSearchQuery, lastSearchChannel);
            return;
        }

        final String col = currentNav;
        if (NAV_DISC_ANIME_HOT.equals(col)) tvPageTitle.setText("热门番剧");
        else if (NAV_DISC_MOVIE.equals(col)) tvPageTitle.setText("最新电影");
        else if (NAV_DISC_TV.equals(col)) tvPageTitle.setText("热播剧集");
        else tvPageTitle.setText("当季新番");

        api.fetchDiscoverList(col, 0, 25, refresh, new ApiClient.Callback<List<Models.MediaItem>>() {
            @Override
            public void onSuccess(List<Models.MediaItem> result) {
                adapter.submitList(result);
                if (result == null || result.isEmpty()) {
                    tvStatusHint.setVisibility(View.VISIBLE);
                    tvStatusHint.setText("暂无条目");
                } else {
                    tvStatusHint.setVisibility(View.GONE);
                }
            }

            @Override
            public void onError(String message) {
                tvStatusHint.setVisibility(View.VISIBLE);
                tvStatusHint.setText("加载失败：" + message);
                adapter.submitList(null);
            }
        });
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
        adapter.submitList(filtered);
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
        adapter.submitList(out);
        if (out.isEmpty()) {
            tvStatusHint.setVisibility(View.VISIBLE);
            tvStatusHint.setText(calendarOnlyMine ? "这天暂无我在追的番剧" : "这天暂无放送数据");
        } else {
            tvStatusHint.setVisibility(View.GONE);
        }
    }

    private void addFilterChip(String label, boolean selected, View.OnClickListener listener) {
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
        filterBar.addView(b);
    }

    private void showSearchDialog() {
        View view = getLayoutInflater().inflate(R.layout.dialog_search, null);
        final EditText etQuery = view.findViewById(R.id.etSearchQuery);
        final RadioGroup rg = view.findViewById(R.id.rgChannel);
        etQuery.setText(lastSearchQuery);
        new AlertDialog.Builder(this)
                .setTitle("全网搜索")
                .setView(view)
                .setPositiveButton("搜索", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        String q = etQuery.getText().toString().trim();
                        if (q.isEmpty()) return;
                        int checkedId = rg.getCheckedRadioButtonId();
                        String mt = "anime";
                        if (checkedId == R.id.rbMovie) mt = "movie";
                        else if (checkedId == R.id.rbTv) mt = "tv";
                        currentNav = NAV_SEARCH;
                        lastSearchQuery = q;
                        lastSearchChannel = mt;
                        buildNavRail();
                        executeSearch(q, mt);
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void executeSearch(String query, String mediaType) {
        filterScroll.setVisibility(View.GONE);
        tvPageTitle.setText("搜索：" + query);
        tvStatusHint.setVisibility(View.VISIBLE);
        tvStatusHint.setText("正在搜索...");
        api.searchMedia(query, mediaType, new ApiClient.Callback<List<Models.MediaItem>>() {
            @Override
            public void onSuccess(List<Models.MediaItem> result) {
                adapter.submitList(result);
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
                adapter.submitList(null);
            }
        });
    }

    private void showAccountDialog() {
        View view = getLayoutInflater().inflate(R.layout.dialog_login, null);
        final EditText etUrl = view.findViewById(R.id.etServerUrl);
        final EditText etUser = view.findViewById(R.id.etUsername);
        final EditText etPwd = view.findViewById(R.id.etPassword);
        etUrl.setText(api.getBaseUrl());
        etUser.setText(api.getSavedUsername().isEmpty() ? "admin" : api.getSavedUsername());

        AlertDialog.Builder builder = new AlertDialog.Builder(this)
                .setTitle(api.isLoggedInHint() ? "账号设置（当前：" + api.getSavedUsername() + "）" : "登录追番看板")
                .setView(view)
                .setPositiveButton("登录并同步", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        String uUrl = etUrl.getText().toString().trim();
                        String uName = etUser.getText().toString().trim();
                        String uPwd = etPwd.getText().toString();
                        tvStatusHint.setVisibility(View.VISIBLE);
                        tvStatusHint.setText("正在登录...");
                        api.login(uUrl, uName, uPwd, new ApiClient.Callback<Models.UserInfo>() {
                            @Override
                            public void onSuccess(Models.UserInfo user) {
                                Toast.makeText(MainActivity.this, "登录成功：" + user.username, Toast.LENGTH_SHORT).show();
                                updateUserLabel();
                                currentNav = NAV_MY_ANIME;
                                buildNavRail();
                                loadCurrentNav();
                            }

                            @Override
                            public void onError(String message) {
                                Toast.makeText(MainActivity.this, "登录失败：" + message, Toast.LENGTH_LONG).show();
                                tvStatusHint.setText("登录失败：" + message);
                            }
                        });
                    }
                })
                .setNegativeButton("取消", null);

        if (api.isLoggedInHint()) {
            builder.setNeutralButton("退出登录", new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                    api.logout(new ApiClient.Callback<Boolean>() {
                        @Override
                        public void onSuccess(Boolean result) {
                            updateUserLabel();
                            currentNav = NAV_DISC_ANIME_SEASON;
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
        }
        builder.show();
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
