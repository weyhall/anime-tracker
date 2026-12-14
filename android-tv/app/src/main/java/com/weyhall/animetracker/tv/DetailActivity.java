package com.weyhall.animetracker.tv;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class DetailActivity extends Activity {
    public static final String EXTRA_ITEM = "media_item";

    private ApiClient api;
    private Models.MediaItem item;
    private Models.PlayProgress resumeProgress = null;
    private final List<Models.PlaySourceResult> playSources = new ArrayList<>();
    private int selectedSourceIdx = 0;

    private ImageView ivPoster;
    private TextView tvTitle;
    private TextView tvOrig;
    private TextView tvMeta;
    private TextView tvSummary;
    private Button btnPlay;
    private Button btnPlusOne;
    private Button btnStatus;
    private Button btnCollectWant;
    private Button btnCollectWatch;
    private TextView tvSourcesHeader;
    private HorizontalScrollView sourceTabsScroll;
    private LinearLayout sourceTabsContainer;
    private LinearLayout episodeRowsContainer;
    private TextView tvSeriesHeader;
    private HorizontalScrollView seriesScroll;
    private LinearLayout seriesContainer;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_detail);
        api = TvApp.get().getApiClient();

        item = (Models.MediaItem) getIntent().getSerializableExtra(EXTRA_ITEM);
        if (item == null) {
            finish();
            return;
        }

        ivPoster = findViewById(R.id.detailPoster);
        tvTitle = findViewById(R.id.detailTitle);
        tvOrig = findViewById(R.id.detailOrig);
        tvMeta = findViewById(R.id.detailMeta);
        tvSummary = findViewById(R.id.detailSummary);
        btnPlay = findViewById(R.id.btnPlay);
        btnPlusOne = findViewById(R.id.btnPlusOne);
        btnStatus = findViewById(R.id.btnStatus);
        btnCollectWant = findViewById(R.id.btnCollectWant);
        btnCollectWatch = findViewById(R.id.btnCollectWatch);
        tvSourcesHeader = findViewById(R.id.tvSourcesHeader);
        sourceTabsScroll = findViewById(R.id.sourceTabsScroll);
        sourceTabsContainer = findViewById(R.id.sourceTabsContainer);
        episodeRowsContainer = findViewById(R.id.episodeRowsContainer);
        tvSeriesHeader = findViewById(R.id.tvSeriesHeader);
        seriesScroll = findViewById(R.id.seriesScroll);
        seriesContainer = findViewById(R.id.seriesContainer);

        bindUi();
        setupListeners();
        loadExtraData();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!isNonVideo() && api.isLoggedInHint()) {
            api.fetchPlayProgress(item.progressKey(), new ApiClient.Callback<Models.PlayProgress>() {
                @Override
                public void onSuccess(Models.PlayProgress result) {
                    resumeProgress = result;
                    updatePlayButtonLabel();
                }

                @Override
                public void onError(String message) {
                }
            });
        }
    }

    private boolean isNonVideo() {
        return item.subjectType == 1 || item.subjectType == 3 || item.subjectType == 4;
    }

    private void bindUi() {
        tvTitle.setText(item.title);
        if (item.originalTitle != null && !item.originalTitle.isEmpty() && !item.originalTitle.equals(item.title)) {
            tvOrig.setVisibility(View.VISIBLE);
            tvOrig.setText(item.originalTitle);
        } else {
            tvOrig.setVisibility(View.GONE);
        }

        List<String> meta = new ArrayList<>();
        if (item.subjectType == 1) meta.add("书籍" + (item.platform.isEmpty() ? "" : " · " + item.platform));
        else if (item.subjectType == 3) meta.add("音乐");
        else if (item.subjectType == 4) meta.add("游戏");
        else meta.add("movie".equals(item.mediaType) ? "电影" : "tv".equals(item.mediaType) ? "剧集" : "short".equals(item.mediaType) ? "短剧" : "动漫");

        if (item.airDate != null && !item.airDate.isEmpty()) {
            String pfx = item.subjectType == 1 ? "出版 " : (item.subjectType == 3 || item.subjectType == 4) ? "发售 " : "movie".equals(item.mediaType) ? "上映 " : "首播 ";
            meta.add(pfx + item.airDate);
        }
        if (item.subjectType == 1 && item.volumes > 0) meta.add("共 " + item.volumes + " 卷");
        else if (!isNonVideo() && item.total > 0 && !"movie".equals(item.mediaType)) meta.add("共 " + item.total + " 集");
        if (item.studio != null && !item.studio.isEmpty()) meta.add(item.studio);
        if (item.score != null && item.score > 0) meta.add("★ " + item.score);
        if (item.rating != null && item.rating > 0) meta.add("我的 ★ " + item.rating);

        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < meta.size(); i++) {
            if (i > 0) sb.append(" · ");
            sb.append(meta.get(i));
        }
        tvMeta.setText(sb.toString());
        tvSummary.setText(item.summary != null && !item.summary.isEmpty() ? item.summary : "暂无简介");

        TvApp.get().getImageLoader().load(ivPoster, item.cover, 400);

        if (isNonVideo()) {
            btnPlay.setVisibility(View.GONE);
            btnPlusOne.setVisibility(View.GONE);
            btnStatus.setVisibility(View.GONE);
            btnCollectWant.setVisibility(View.GONE);
            btnCollectWatch.setVisibility(View.GONE);
        } else if (item.isSaved) {
            btnPlay.setVisibility(View.VISIBLE);
            btnPlusOne.setVisibility("movie".equals(item.mediaType) ? View.GONE : View.VISIBLE);
            btnPlusOne.setText("+1 集 (" + item.watched + (item.total > 0 ? "/" + item.total : "") + ")");
            btnStatus.setVisibility(View.VISIBLE);
            btnStatus.setText("状态：" + item.status);
            btnCollectWant.setVisibility(View.GONE);
            btnCollectWatch.setVisibility(View.GONE);
            btnPlay.requestFocus();
        } else {
            btnPlay.setVisibility(View.VISIBLE);
            btnPlusOne.setVisibility(View.GONE);
            btnStatus.setVisibility(View.GONE);
            btnCollectWant.setVisibility(View.VISIBLE);
            btnCollectWatch.setVisibility("movie".equals(item.mediaType) ? View.GONE : View.VISIBLE);
            btnPlay.requestFocus();
        }
        updatePlayButtonLabel();
    }

    private void updatePlayButtonLabel() {
        if (resumeProgress != null && resumeProgress.epLabel != null && !resumeProgress.epLabel.isEmpty()) {
            btnPlay.setText("继续：" + resumeProgress.epLabel);
        } else {
            btnPlay.setText("立即播放");
        }
    }

    private void setupListeners() {
        btnPlay.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (!api.isLoggedInHint()) {
                    Toast.makeText(DetailActivity.this, "请先在首页「账号设置」登录后播放", Toast.LENGTH_LONG).show();
                    return;
                }
                if (playSources.isEmpty()) {
                    loadPlaySourcesAndPlay(true);
                } else {
                    launchPreferredOrFirstEpisode();
                }
            }
        });

        btnPlusOne.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                int nextW = item.watched + 1;
                if (item.total > 0 && nextW > item.total) nextW = item.total;
                String nextStatus = (item.total > 0 && nextW >= item.total) ? "已看完" : "在追";
                patchSaved(nextW, nextStatus);
            }
        });

        btnStatus.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                List<String> cycle = Arrays.asList("在追", "想看", "已看完", "搁置");
                int idx = cycle.indexOf(item.status);
                String next = cycle.get((idx + 1) % cycle.size());
                int nextW = "已看完".equals(next) && item.total > 0 ? item.total : item.watched;
                patchSaved(nextW, next);
            }
        });

        btnCollectWant.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                collectWithStatus("想看");
            }
        });

        btnCollectWatch.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                collectWithStatus("在追");
            }
        });
    }

    private void patchSaved(int watched, String status) {
        try {
            JSONObject patch = new JSONObject();
            patch.put("watched", watched);
            patch.put("status", status);
            api.updateSavedItem(item.id, patch, new ApiClient.Callback<Models.MediaItem>() {
                @Override
                public void onSuccess(Models.MediaItem updated) {
                    item = updated;
                    bindUi();
                    Toast.makeText(DetailActivity.this, "已更新：" + item.status + " · " + item.watched + "集", Toast.LENGTH_SHORT).show();
                }

                @Override
                public void onError(String message) {
                    Toast.makeText(DetailActivity.this, "更新失败：" + message, Toast.LENGTH_SHORT).show();
                }
            });
        } catch (Exception ignored) {
        }
    }

    private void collectWithStatus(String status) {
        if (!api.isLoggedInHint()) {
            Toast.makeText(this, "请先在首页「账号设置」登录后收藏", Toast.LENGTH_LONG).show();
            return;
        }
        api.collectItem(item, status, new ApiClient.Callback<Models.MediaItem>() {
            @Override
            public void onSuccess(Models.MediaItem saved) {
                item = saved;
                bindUi();
                Toast.makeText(DetailActivity.this, "已加入「" + saved.status + "」", Toast.LENGTH_SHORT).show();
            }

            @Override
            public void onError(String message) {
                Toast.makeText(DetailActivity.this, "收藏失败：" + message, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void loadExtraData() {
        if (!item.isSaved) {
            String dk = item.discoverKey();
            if (dk != null && !dk.isEmpty()) {
                api.fetchDiscoverDetail(item.mediaType, dk, new ApiClient.Callback<Models.MediaItem>() {
                    @Override
                    public void onSuccess(Models.MediaItem detail) {
                        if (detail != null) {
                            if (detail.subjectType > 0) item.subjectType = detail.subjectType;
                            if (detail.volumes > 0) item.volumes = detail.volumes;
                            if (!detail.platform.isEmpty()) item.platform = detail.platform;
                            if (!detail.summary.isEmpty()) item.summary = detail.summary;
                            if (!detail.studio.isEmpty()) item.studio = detail.studio;
                            if (!detail.directors.isEmpty()) item.directors = detail.directors;
                            if (!detail.actors.isEmpty()) item.actors = detail.actors;
                            if (detail.total > 0) item.total = detail.total;
                            if (detail.cover != null && !detail.cover.isEmpty()) item.cover = detail.cover;
                            if (detail.score != null) item.score = detail.score;
                            bindUi();
                        }
                    }

                    @Override
                    public void onError(String message) {
                    }
                });
            }
        }

        if (!isNonVideo() && api.isLoggedInHint()) {
            loadPlaySourcesAndPlay(false);
        }

        api.fetchSeries(item, new ApiClient.Callback<List<Models.SeriesRelation>>() {
            @Override
            public void onSuccess(List<Models.SeriesRelation> relations) {
                renderSeries(relations);
            }

            @Override
            public void onError(String message) {
            }
        });
    }

    private String cleanPlaySearchKeyword(String rawTitle, boolean keepSeason) {
        String s = rawTitle == null ? "" : rawTitle;
        s = s.replaceAll("[（(【\\[][^）)】\\]]*[）)】\\]]", " ");
        s = s.replaceAll("(?i)\\s*(?:AI漫剧|Ai漫剧|AI短剧|Ai短剧|漫剧|爽文短剧|短剧|完整版|未删减|合全集|全集|合集)\\s*$", " ");
        if (!keepSeason) {
            s = s.replaceAll("\\s*第\\s*[0-9一二三四五六七八九十百两]+\\s*(?:部分|季度|季|期|部|篇|辑|弹|章)\\s*", " ");
            s = s.replaceAll("(?i)\\s*(?:Part\\s*\\.?\\s*\\d+|Season\\s*\\d+|Cour\\s*\\d+)\\s*", " ");
            s = s.replaceAll("(?i)\\s*(剧场版|电影版|TV版|特别篇|总集篇|OVA|OAD)\\s*", " ");
        }
        s = s.replaceAll("\\s+", " ").trim();
        return s.isEmpty() ? (rawTitle == null ? "" : rawTitle.trim()) : s;
    }

    private void loadPlaySourcesAndPlay(final boolean autoPlay) {
        if (autoPlay) btnPlay.setText("正在搜源...");
        final boolean isShort = "short".equals(item.mediaType) || "vod".equals(item.source);
        final String primaryKw = cleanPlaySearchKeyword(item.title, isShort);
        final String fallbackKw = cleanPlaySearchKeyword(item.title, false);
        api.searchPlaySources(primaryKw, new ApiClient.Callback<List<Models.PlaySourceResult>>() {
            @Override
            public void onSuccess(List<Models.PlaySourceResult> results) {
                if ((results == null || results.isEmpty()) && isShort && !fallbackKw.equals(primaryKw)) {
                    api.searchPlaySources(fallbackKw, new ApiClient.Callback<List<Models.PlaySourceResult>>() {
                        @Override
                        public void onSuccess(List<Models.PlaySourceResult> fallbackResults) {
                            handlePlaySourcesLoaded(fallbackResults, autoPlay);
                        }

                        @Override
                        public void onError(String message) {
                            updatePlayButtonLabel();
                            if (autoPlay) {
                                Toast.makeText(DetailActivity.this, "搜源失败：" + message, Toast.LENGTH_LONG).show();
                            }
                        }
                    });
                    return;
                }
                handlePlaySourcesLoaded(results, autoPlay);
            }

            @Override
            public void onError(String message) {
                updatePlayButtonLabel();
                if (autoPlay) {
                    Toast.makeText(DetailActivity.this, "搜源失败：" + message, Toast.LENGTH_LONG).show();
                }
            }
        });
    }

    private void handlePlaySourcesLoaded(List<Models.PlaySourceResult> results, boolean autoPlay) {
        playSources.clear();
        if (results != null) playSources.addAll(results);
        updatePlayButtonLabel();
        renderPlaySources();
        if (autoPlay) {
            if (playSources.isEmpty()) {
                Toast.makeText(DetailActivity.this, "暂未搜到可用播放源", Toast.LENGTH_LONG).show();
            } else {
                launchPreferredOrFirstEpisode();
            }
        }
    }

    private void renderPlaySources() {
        sourceTabsContainer.removeAllViews();
        episodeRowsContainer.removeAllViews();
        if (playSources.isEmpty()) {
            tvSourcesHeader.setVisibility(View.GONE);
            sourceTabsScroll.setVisibility(View.GONE);
            return;
        }
        tvSourcesHeader.setVisibility(View.VISIBLE);
        sourceTabsScroll.setVisibility(View.VISIBLE);

        if (resumeProgress != null && resumeProgress.source != null) {
            for (int i = 0; i < playSources.size(); i++) {
                if (resumeProgress.source.equals(playSources.get(i).source)) {
                    selectedSourceIdx = i;
                    break;
                }
            }
        }
        if (selectedSourceIdx >= playSources.size()) selectedSourceIdx = 0;

        for (int i = 0; i < playSources.size(); i++) {
            final int idx = i;
            Models.PlaySourceResult sr = playSources.get(i);
            Button tab = new Button(this);
            tab.setText(sr.sourceName + " · " + sr.title + " (" + sr.episodes.size() + ")");
            tab.setTextSize(12.5f);
            tab.setTextColor(getResources().getColor(R.color.tv_text));
            tab.setBackgroundResource(R.drawable.bg_chip);
            tab.setSelected(i == selectedSourceIdx);
            tab.setFocusable(true);
            tab.setPadding(dp(12), dp(4), dp(12), dp(4));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, dp(34));
            lp.setMargins(0, 0, dp(8), 0);
            tab.setLayoutParams(lp);
            tab.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    selectedSourceIdx = idx;
                    renderPlaySources();
                }
            });
            sourceTabsContainer.addView(tab);
        }

        final Models.PlaySourceResult active = playSources.get(selectedSourceIdx);
        int cols = 6;
        LinearLayout currentRow = null;
        for (int i = 0; i < active.episodes.size(); i++) {
            if (i % cols == 0) {
                currentRow = new LinearLayout(this);
                currentRow.setOrientation(LinearLayout.HORIZONTAL);
                LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
                rlp.setMargins(0, dp(4), 0, dp(4));
                currentRow.setLayoutParams(rlp);
                episodeRowsContainer.addView(currentRow);
            }
            final int epIdx = i;
            Models.PlayEpisode ep = active.episodes.get(i);
            Button epBtn = new Button(this);
            epBtn.setText(ep.label);
            epBtn.setTextSize(12.5f);
            epBtn.setSingleLine(true);
            epBtn.setTextColor(getResources().getColor(R.color.tv_text));
            epBtn.setBackgroundResource(R.drawable.bg_chip);
            epBtn.setFocusable(true);
            boolean isResumeEp = resumeProgress != null && resumeProgress.epIndex == epIdx;
            epBtn.setSelected(isResumeEp);
            LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(0, dp(36), 1f);
            blp.setMargins(dp(3), 0, dp(3), 0);
            epBtn.setLayoutParams(blp);
            epBtn.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    launchPlayer(active, epIdx, (resumeProgress != null && resumeProgress.epIndex == epIdx) ? (long) (resumeProgress.position * 1000L) : 0L);
                }
            });
            currentRow.addView(epBtn);
        }
    }

    private void launchPreferredOrFirstEpisode() {
        if (playSources.isEmpty()) return;
        Models.PlaySourceResult active = playSources.get(Math.min(selectedSourceIdx, playSources.size() - 1));
        int epIdx = 0;
        long posMs = 0L;
        if (resumeProgress != null && resumeProgress.epIndex >= 0 && resumeProgress.epIndex < active.episodes.size()) {
            epIdx = resumeProgress.epIndex;
            posMs = (long) (resumeProgress.position * 1000L);
        }
        launchPlayer(active, epIdx, posMs);
    }

    private void launchPlayer(Models.PlaySourceResult src, int epIdx, long resumeMs) {
        Intent i = new Intent(this, PlayerActivity.class);
        i.putExtra(PlayerActivity.EXTRA_PROGRESS_KEY, item.progressKey());
        i.putExtra(PlayerActivity.EXTRA_MEDIA_TITLE, item.title);
        i.putExtra(PlayerActivity.EXTRA_SOURCE, src);
        i.putExtra(PlayerActivity.EXTRA_EP_INDEX, epIdx);
        i.putExtra(PlayerActivity.EXTRA_RESUME_MS, resumeMs);
        startActivity(i);
    }

    private void renderSeries(List<Models.SeriesRelation> relations) {
        seriesContainer.removeAllViews();
        if (relations == null || relations.isEmpty()) {
            tvSeriesHeader.setVisibility(View.GONE);
            seriesScroll.setVisibility(View.GONE);
            return;
        }
        tvSeriesHeader.setText("系列关系 (" + relations.size() + ")");
        tvSeriesHeader.setVisibility(View.VISIBLE);
        seriesScroll.setVisibility(View.VISIBLE);
        for (final Models.SeriesRelation sr : relations) {
            Button btn = new Button(this);
            String tag = "";
            if (sr.seasonLabel != null && !sr.seasonLabel.isEmpty()) {
                tag = "[" + sr.seasonLabel + "] ";
            } else if (sr.relation != null && !sr.relation.isEmpty()) {
                tag = "[" + sr.relation + "] ";
            }
            btn.setText(tag + sr.title + (sr.isCurrent ? " (当前)" : ""));
            btn.setTextSize(12.5f);
            btn.setTextColor(getResources().getColor(R.color.tv_text));
            btn.setBackgroundResource(R.drawable.bg_chip);
            btn.setSelected(sr.isCurrent);
            btn.setFocusable(true);
            btn.setPadding(dp(12), dp(6), dp(12), dp(6));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, dp(38));
            lp.setMargins(0, 0, dp(8), 0);
            btn.setLayoutParams(lp);
            btn.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    if (sr.isCurrent) return;
                    Intent i = new Intent(DetailActivity.this, DetailActivity.class);
                    i.putExtra(DetailActivity.EXTRA_ITEM, sr.toMediaItem());
                    startActivity(i);
                }
            });
            seriesContainer.addView(btn);
        }
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
