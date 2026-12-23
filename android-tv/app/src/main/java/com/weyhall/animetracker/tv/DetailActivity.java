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
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import okhttp3.Call;

public class DetailActivity extends Activity {
    public static final String EXTRA_ITEM = "media_item";
    public static final String EXTRA_AUTO_PLAY = "auto_play";
    private static final int REQ_PLAYER = 1001;
    private static final int EP_CHUNK_SIZE = 50;

    private ApiClient api;
    private Models.MediaItem item;
    private Models.PlayProgress resumeProgress = null;
    private final List<Models.PlaySourceResult> playSources = new ArrayList<>();
    private final List<Models.SeriesRelation> seasonItems = new ArrayList<>();
    private Integer selectedSeasonNumber = null;
    private final java.util.Set<Integer> watchedEpsSet = new java.util.HashSet<>();
    private int selectedSourceIdx = 0;
    private int selectedChunkIndex = -1;
    private String customSearchKeyword = "";
    private boolean autoPlayRequested = false;
    private boolean userSelectedSource = false;
    private String userSelectedSourceKey = "";
    private boolean launchedPlayer = false;
    private long lastLocalPlaybackResultMs = 0L;
    private Call activeSearchCall = null;
    private int searchSeq = 0;
    private boolean isSearchingSources = false;
    private int streamDone = 0;
    private int streamTotal = 0;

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
    private TextView tvSeasonsHeader;
    private HorizontalScrollView seasonTabsScroll;
    private LinearLayout seasonTabsContainer;
    private TextView tvSourcesHeader;
    private Button btnChangeKeyword;
    private Button btnRefreshSources;
    private HorizontalScrollView sourceTabsScroll;
    private LinearLayout sourceTabsContainer;
    private HorizontalScrollView episodeChunksScroll;
    private LinearLayout episodeChunksContainer;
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
        autoPlayRequested = getIntent().getBooleanExtra(EXTRA_AUTO_PLAY, false);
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
        tvSeasonsHeader = findViewById(R.id.tvSeasonsHeader);
        seasonTabsScroll = findViewById(R.id.seasonTabsScroll);
        seasonTabsContainer = findViewById(R.id.seasonTabsContainer);
        tvSourcesHeader = findViewById(R.id.tvSourcesHeader);
        btnChangeKeyword = findViewById(R.id.btnChangeKeyword);
        btnRefreshSources = findViewById(R.id.btnRefreshSources);
        sourceTabsScroll = findViewById(R.id.sourceTabsScroll);
        sourceTabsContainer = findViewById(R.id.sourceTabsContainer);
        episodeChunksScroll = findViewById(R.id.episodeChunksScroll);
        episodeChunksContainer = findViewById(R.id.episodeChunksContainer);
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
                    if (System.currentTimeMillis() - lastLocalPlaybackResultMs < 5000L) {
                        return;
                    }
                    resumeProgress = result;
                    if (result != null && result.watchedEps != null) {
                        watchedEpsSet.addAll(result.watchedEps);
                    }
                    updatePlayButtonLabel();
                    if (launchedPlayer) {
                        launchedPlayer = false;
                        if (result != null && result.source != null && !result.source.isEmpty()) {
                            userSelectedSource = false;
                            userSelectedSourceKey = "";
                        }
                        if (!playSources.isEmpty()) {
                            renderPlaySources();
                        }
                    } else if (!userSelectedSource && !playSources.isEmpty()) {
                        renderPlaySources();
                    }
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
            if (getCurrentFocus() == null) btnPlay.requestFocus();
        } else {
            btnPlay.setVisibility(View.VISIBLE);
            btnPlusOne.setVisibility(View.GONE);
            btnStatus.setVisibility(View.GONE);
            btnCollectWant.setVisibility(View.VISIBLE);
            btnCollectWatch.setVisibility("movie".equals(item.mediaType) ? View.GONE : View.VISIBLE);
            if (getCurrentFocus() == null) btnPlay.requestFocus();
        }
        updatePlayButtonLabel();
    }

    private String activeSeasonLabel() {
        if (selectedSeasonNumber == null || seasonItems.size() <= 1) return "";
        int sn = selectedSeasonNumber.intValue();
        if (sn == 0) return "特别篇";
        return "第 " + sn + " 季";
    }

    private void updatePlayButtonLabel() {
        String seasonTag = activeSeasonLabel();
        String seasonPrefix = seasonTag.isEmpty() ? "" : (seasonTag + " · ");
        String srcSuffix = "";
        if (!playSources.isEmpty() && selectedSourceIdx >= 0 && selectedSourceIdx < playSources.size()) {
            Models.PlaySourceResult active = playSources.get(selectedSourceIdx);
            if (active != null && active.sourceName != null && !active.sourceName.isEmpty()) {
                srcSuffix = " (" + active.sourceName + ")";
            }
        }
        if (resumeProgress != null && resumeProgress.epLabel != null && !resumeProgress.epLabel.isEmpty()) {
            btnPlay.setText("继续：" + seasonPrefix + resumeProgress.epLabel + srcSuffix);
        } else {
            btnPlay.setText("立即播放" + (seasonTag.isEmpty() ? "" : " · " + seasonTag) + srcSuffix);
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
                    loadPlaySourcesAndPlay(true, false);
                } else {
                    launchPreferredOrFirstEpisode();
                }
            }
        });

        if (btnChangeKeyword != null) {
            btnChangeKeyword.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    if (!api.isLoggedInHint()) {
                        Toast.makeText(DetailActivity.this, "请先在首页「账号设置」登录后搜源", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    showCustomKeywordDialog();
                }
            });
        }

        if (btnRefreshSources != null) {
            btnRefreshSources.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    if (!api.isLoggedInHint()) {
                        Toast.makeText(DetailActivity.this, "请先在首页「账号设置」登录后搜源", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    loadPlaySourcesAndPlay(false, true, customSearchKeyword);
                }
            });
        }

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
            boolean shouldAutoPlay = autoPlayRequested;
            autoPlayRequested = false;
            loadPlaySourcesAndPlay(shouldAutoPlay, false, "");
        }

        api.fetchSeries(item, new ApiClient.Callback<List<Models.SeriesRelation>>() {
            @Override
            public void onSuccess(List<Models.SeriesRelation> relations) {
                seasonItems.clear();
                List<Models.SeriesRelation> nonSeasons = new ArrayList<>();
                if (relations != null) {
                    for (Models.SeriesRelation sr : relations) {
                        if (sr == null) continue;
                        if (sr.isSeason) {
                            seasonItems.add(sr);
                        } else {
                            nonSeasons.add(sr);
                        }
                    }
                }
                Collections.sort(seasonItems, new Comparator<Models.SeriesRelation>() {
                    @Override
                    public int compare(Models.SeriesRelation a, Models.SeriesRelation b) {
                        if (a.seasonNumber == 0 && b.seasonNumber != 0) return 1;
                        if (b.seasonNumber == 0 && a.seasonNumber != 0) return -1;
                        return Integer.compare(a.seasonNumber, b.seasonNumber);
                    }
                });
                if (seasonItems.size() > 1 && selectedSeasonNumber == null) {
                    int resSeason = resumeProgress != null
                            ? Models.PlaySourceResult.extractSeasonNumber(resumeProgress.sourceTitle)
                            : 0;
                    Models.SeriesRelation picked = null;
                    if (resSeason > 0) {
                        for (Models.SeriesRelation s : seasonItems) {
                            if (s.seasonNumber == resSeason) {
                                picked = s;
                                break;
                            }
                        }
                    }
                    if (picked == null) {
                        for (Models.SeriesRelation s : seasonItems) {
                            if (s.seasonNumber == 1) {
                                picked = s;
                                break;
                            }
                        }
                    }
                    if (picked == null) picked = seasonItems.get(0);
                    selectedSeasonNumber = picked.seasonNumber;
                    if (!isNonVideo() && api.isLoggedInHint() && !userSelectedSource && customSearchKeyword.isEmpty()) {
                        customSearchKeyword = Models.PlaySourceResult.buildSeasonKeyword(
                                item.title, picked.seasonNumber, picked.title);
                        loadPlaySourcesAndPlay(false, false, customSearchKeyword);
                    }
                }
                renderSeasonTabs();
                updatePlayButtonLabel();
                renderSeries(nonSeasons);
            }

            @Override
            public void onError(String message) {
            }
        });
    }

    private void showCustomKeywordDialog() {
        final android.widget.EditText input = new android.widget.EditText(this);
        input.setSingleLine(true);
        input.setTextColor(getResources().getColor(R.color.tv_text));
        input.setHintTextColor(getResources().getColor(R.color.tv_muted));
        input.setHint("输入简化片名或别名，例如：芙莉莲");
        String prefill = !customSearchKeyword.isEmpty() ? customSearchKeyword : (item.title == null ? "" : item.title);
        input.setText(prefill);
        input.setSelection(prefill.length());
        int pad = dp(16);
        input.setPadding(pad, pad / 2, pad, pad / 2);

        new android.app.AlertDialog.Builder(this)
                .setTitle("换词重新搜源")
                .setView(input)
                .setPositiveButton("搜源", new android.content.DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(android.content.DialogInterface dialog, int which) {
                        String kw = input.getText().toString().trim();
                        if (kw.isEmpty()) return;
                        customSearchKeyword = kw;
                        loadPlaySourcesAndPlay(false, true, kw);
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void loadPlaySourcesAndPlay(final boolean autoPlay, final boolean forceRefresh) {
        loadPlaySourcesAndPlay(autoPlay, forceRefresh, customSearchKeyword);
    }

    private void loadPlaySourcesAndPlay(final boolean autoPlay, final boolean forceRefresh, final String customKw) {
        if (activeSearchCall != null) {
            try { activeSearchCall.cancel(); } catch (Exception ignored) {}
            activeSearchCall = null;
        }
        final int mySeq = ++searchSeq;
        if (autoPlay) btnPlay.setText("正在搜源...");
        isSearchingSources = true;
        streamDone = 0;
        streamTotal = 0;
        playSources.clear();
        selectedSourceIdx = 0;
        selectedChunkIndex = -1;
        userSelectedSource = false;
        userSelectedSourceKey = "";
        sourceTabsContainer.removeAllViews();
        if (episodeChunksContainer != null) episodeChunksContainer.removeAllViews();
        if (episodeChunksScroll != null) episodeChunksScroll.setVisibility(View.GONE);
        episodeRowsContainer.removeAllViews();
        tvSourcesHeader.setVisibility(View.VISIBLE);
        tvSourcesHeader.setText("播放源与选集（正在搜源…）");
        if (btnChangeKeyword != null) btnChangeKeyword.setVisibility(View.VISIBLE);
        if (btnRefreshSources != null) btnRefreshSources.setVisibility(View.VISIBLE);

        final boolean isShort = "short".equals(item.mediaType) || "vod".equals(item.source);
        final List<String> candidates = Models.PlaySourceResult.buildSearchCandidates(
                item.title, item.originalTitle, isShort, customKw);
        final String primaryKw = candidates.isEmpty() ? item.title : candidates.get(0);
        final Map<String, Models.PlaySourceResult> dedupe = new LinkedHashMap<>();
        final boolean[] autoPlayed = new boolean[]{false};

        activeSearchCall = api.searchPlaySourcesStream(primaryKw, item.mediaType, forceRefresh, new ApiClient.StreamSearchCallback() {
            @Override
            public void onStart(int totalSources, boolean cached) {
                if (mySeq != searchSeq) return;
                streamTotal = totalSources;
                tvSourcesHeader.setText("播放源与选集（搜源中 0/" + totalSources + "）");
            }

            @Override
            public void onBatch(List<Models.PlaySourceResult> batch, int completed, int total) {
                if (mySeq != searchSeq) return;
                streamDone = completed;
                if (total > 0) streamTotal = total;
                if (batch != null) {
                    for (Models.PlaySourceResult sr : batch) {
                        if (sr == null || sr.episodes.isEmpty()) continue;
                        String key = sr.source + "|" + sr.title;
                        if (!dedupe.containsKey(key)) dedupe.put(key, sr);
                    }
                }
                rebuildSortedSources(dedupe);
                updateSourcesHeader();
                renderPlaySources();
                if (autoPlay && !autoPlayed[0] && shouldEarlyAutoPlay()) {
                    autoPlayed[0] = true;
                    updatePlayButtonLabel();
                    launchPreferredOrFirstEpisode();
                }
            }

            @Override
            public void onProgress(int completed, int total) {
                if (mySeq != searchSeq) return;
                streamDone = completed;
                if (total > 0) streamTotal = total;
                updateSourcesHeader();
            }

            @Override
            public void onComplete(int total) {
                if (mySeq != searchSeq) return;
                if (total > 0) streamTotal = total;
                if (playSources.isEmpty() && candidates.size() > 1) {
                    tryFallbackKeywords(mySeq, candidates, 1, forceRefresh, dedupe, autoPlay, autoPlayed[0]);
                    return;
                }
                finishStreamSearch(autoPlay, autoPlayed[0]);
            }

            @Override
            public void onError(String message) {
                if (mySeq != searchSeq) return;
                if (playSources.isEmpty() && candidates.size() > 1) {
                    tryFallbackKeywords(mySeq, candidates, 1, forceRefresh, dedupe, autoPlay, autoPlayed[0]);
                    return;
                }
                isSearchingSources = false;
                updateSourcesHeader();
                updatePlayButtonLabel();
                if (autoPlay && !autoPlayed[0]) {
                    Toast.makeText(DetailActivity.this, "搜源失败：" + message, Toast.LENGTH_LONG).show();
                }
            }
        });
    }

    private void tryFallbackKeywords(
            final int mySeq,
            final List<String> candidates,
            final int idx,
            final boolean forceRefresh,
            final Map<String, Models.PlaySourceResult> dedupe,
            final boolean autoPlay,
            final boolean alreadyAutoPlayed
    ) {
        if (mySeq != searchSeq) return;
        if (idx >= candidates.size() || idx >= 4) {
            finishStreamSearch(autoPlay, alreadyAutoPlayed);
            return;
        }
        final String cand = candidates.get(idx);
        tvSourcesHeader.setVisibility(View.VISIBLE);
        tvSourcesHeader.setText("正在尝试简化片名搜源「" + cand + "」…");
        api.searchPlaySources(cand, item.mediaType, forceRefresh, new ApiClient.Callback<List<Models.PlaySourceResult>>() {
            @Override
            public void onSuccess(List<Models.PlaySourceResult> result) {
                if (mySeq != searchSeq) return;
                if (result != null) {
                    for (Models.PlaySourceResult sr : result) {
                        if (sr == null || sr.episodes.isEmpty()) continue;
                        String key = sr.source + "|" + sr.title;
                        if (!dedupe.containsKey(key)) dedupe.put(key, sr);
                    }
                }
                rebuildSortedSources(dedupe);
                if (!playSources.isEmpty()) {
                    finishStreamSearch(autoPlay, alreadyAutoPlayed);
                } else {
                    tryFallbackKeywords(mySeq, candidates, idx + 1, forceRefresh, dedupe, autoPlay, alreadyAutoPlayed);
                }
            }

            @Override
            public void onError(String message) {
                if (mySeq != searchSeq) return;
                tryFallbackKeywords(mySeq, candidates, idx + 1, forceRefresh, dedupe, autoPlay, alreadyAutoPlayed);
            }
        });
    }

    private void rebuildSortedSources(Map<String, Models.PlaySourceResult> dedupe) {
        String prevSelectedKey = "";
        if (!userSelectedSource && !playSources.isEmpty() && selectedSourceIdx >= 0 && selectedSourceIdx < playSources.size()) {
            prevSelectedKey = playSources.get(selectedSourceIdx).uniqueKey();
        }
        playSources.clear();
        playSources.addAll(dedupe.values());
        Collections.sort(playSources, new Comparator<Models.PlaySourceResult>() {
            @Override
            public int compare(Models.PlaySourceResult a, Models.PlaySourceResult b) {
                return Models.PlaySourceResult.compare(a, b);
            }
        });
        if (userSelectedSource) {
            selectedSourceIdx = Models.PlaySourceResult.resolveSelectedSourceIndex(
                    playSources, true, userSelectedSourceKey, null, selectedSourceIdx);
        } else {
            selectedSourceIdx = Models.PlaySourceResult.resolveSelectedSourceIndex(
                    playSources,
                    !prevSelectedKey.isEmpty(),
                    prevSelectedKey,
                    resumeProgress != null ? resumeProgress.source : "",
                    selectedSourceIdx
            );
        }
    }

    private boolean shouldEarlyAutoPlay() {
        if (playSources.isEmpty()) return false;
        if (resumeProgress != null && resumeProgress.source != null && !resumeProgress.source.isEmpty()) {
            for (Models.PlaySourceResult sr : playSources) {
                if (resumeProgress.source.equals(sr.source)) return true;
            }
        }
        if (playSources.size() >= 2) return true;
        for (Models.PlaySourceResult sr : playSources) {
            if (sr.score >= 85 || sr.globalCdn) return true;
        }
        return false;
    }

    private void updateSourcesHeader() {
        if (isSearchingSources) {
            if (streamTotal > 0) {
                tvSourcesHeader.setText("播放源与选集（已找到 " + playSources.size() + " 条 · 搜源中 " + streamDone + "/" + streamTotal + "）");
            } else {
                tvSourcesHeader.setText("播放源与选集（正在搜源…）");
            }
        } else if (playSources.isEmpty()) {
            tvSourcesHeader.setVisibility(View.VISIBLE);
            tvSourcesHeader.setText("暂无匹配播放源（可点击「换词搜源」重试）");
            if (btnChangeKeyword != null) btnChangeKeyword.setVisibility(View.VISIBLE);
            if (btnRefreshSources != null) btnRefreshSources.setVisibility(View.VISIBLE);
        } else {
            tvSourcesHeader.setVisibility(View.VISIBLE);
            tvSourcesHeader.setText("播放源与选集（共 " + playSources.size() + " 条）");
            if (btnChangeKeyword != null) btnChangeKeyword.setVisibility(View.VISIBLE);
            if (btnRefreshSources != null) btnRefreshSources.setVisibility(View.VISIBLE);
        }
    }

    private void finishStreamSearch(boolean autoPlay, boolean alreadyAutoPlayed) {
        isSearchingSources = false;
        updatePlayButtonLabel();
        updateSourcesHeader();
        renderPlaySources();
        if (autoPlay && !alreadyAutoPlayed) {
            if (playSources.isEmpty()) {
                Toast.makeText(DetailActivity.this, "暂未搜到可用播放源", Toast.LENGTH_LONG).show();
            } else {
                launchPreferredOrFirstEpisode();
            }
        }
    }

    private String buildSourceTabLabel(Models.PlaySourceResult sr, boolean showTitle) {
        String lat = sr.formattedLatency();
        StringBuilder sb = new StringBuilder();
        sb.append(sr.sourceName);
        if (showTitle && sr.title != null && !sr.title.trim().isEmpty()) {
            String t = sr.title.trim();
            if (t.length() > 16) {
                t = t.substring(0, 15) + "…";
            }
            sb.append(" · ").append(t);
        }
        sb.append(" (").append(sr.episodes.size()).append("集");
        if (!lat.isEmpty()) sb.append(" · ").append(lat);
        sb.append(")");
        return sb.toString();
    }

    private void updateSourceTabSelectionInPlace() {
        int count = sourceTabsContainer.getChildCount();
        for (int i = 0; i < count; i++) {
            sourceTabsContainer.getChildAt(i).setSelected(i == selectedSourceIdx);
        }
    }

    private void renderPlaySources() {
        renderSourceTabs();
        renderEpisodeGrid();
        updatePlayButtonLabel();
    }

    private void renderSourceTabs() {
        boolean tabsHadFocus = sourceTabsContainer.hasFocus();
        sourceTabsContainer.removeAllViews();
        if (playSources.isEmpty()) {
            if (!isSearchingSources) {
                tvSourcesHeader.setVisibility(View.VISIBLE);
                tvSourcesHeader.setText("暂无匹配播放源（可点击「换词搜源」重试）");
                if (btnChangeKeyword != null) btnChangeKeyword.setVisibility(View.VISIBLE);
                if (btnRefreshSources != null) btnRefreshSources.setVisibility(View.VISIBLE);
            }
            sourceTabsScroll.setVisibility(View.GONE);
            return;
        }
        tvSourcesHeader.setVisibility(View.VISIBLE);
        if (btnChangeKeyword != null) btnChangeKeyword.setVisibility(View.VISIBLE);
        if (btnRefreshSources != null) btnRefreshSources.setVisibility(View.VISIBLE);
        sourceTabsScroll.setVisibility(View.VISIBLE);

        selectedSourceIdx = Models.PlaySourceResult.resolveSelectedSourceIndex(
                playSources,
                userSelectedSource,
                userSelectedSourceKey,
                resumeProgress != null ? resumeProgress.source : "",
                selectedSourceIdx
        );

        Map<String, Integer> nameCounts = new LinkedHashMap<>();
        String baseTitle = item.title != null ? item.title.trim().toLowerCase() : "";
        for (Models.PlaySourceResult r : playSources) {
            nameCounts.put(r.sourceName, (nameCounts.containsKey(r.sourceName) ? nameCounts.get(r.sourceName) : 0) + 1);
        }

        for (int i = 0; i < playSources.size(); i++) {
            final int idx = i;
            final Models.PlaySourceResult sr = playSources.get(i);
            Button tab = new Button(this);
            boolean dupName = (nameCounts.containsKey(sr.sourceName) ? nameCounts.get(sr.sourceName) : 0) > 1;
            String srTitleNorm = sr.title != null ? sr.title.trim().toLowerCase() : "";
            boolean diffTitle = !srTitleNorm.isEmpty() && !baseTitle.isEmpty() && !srTitleNorm.equals(baseTitle);
            tab.setText(buildSourceTabLabel(sr, dupName || diffTitle));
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
                    userSelectedSource = true;
                    userSelectedSourceKey = sr.uniqueKey();
                    updateSourceTabSelectionInPlace();
                    renderEpisodeGrid();
                    updatePlayButtonLabel();
                }
            });
            sourceTabsContainer.addView(tab);
        }
        if (tabsHadFocus && selectedSourceIdx >= 0 && selectedSourceIdx < sourceTabsContainer.getChildCount()) {
            sourceTabsContainer.post(new Runnable() {
                @Override
                public void run() {
                    if (selectedSourceIdx >= 0 && selectedSourceIdx < sourceTabsContainer.getChildCount()) {
                        sourceTabsContainer.getChildAt(selectedSourceIdx).requestFocus();
                    }
                }
            });
        }
    }

    private void renderEpisodeGrid() {
        episodeRowsContainer.removeAllViews();
        if (episodeChunksContainer != null) episodeChunksContainer.removeAllViews();
        if (playSources.isEmpty()) {
            if (episodeChunksScroll != null) episodeChunksScroll.setVisibility(View.GONE);
            return;
        }
        if (selectedSourceIdx < 0 || selectedSourceIdx >= playSources.size()) {
            selectedSourceIdx = 0;
        }
        final Models.PlaySourceResult active = playSources.get(selectedSourceIdx);
        int matchedResumeEpIdx = -1;
        if (resumeProgress != null && !active.episodes.isEmpty()) {
            boolean hasLabel = resumeProgress.epLabel != null && !resumeProgress.epLabel.trim().isEmpty();
            if (hasLabel || (resumeProgress.epIndex >= 0 && resumeProgress.epIndex < active.episodes.size())) {
                matchedResumeEpIdx = Models.PlaySourceResult.findMatchingEpisodeIndex(
                        active.episodes,
                        resumeProgress.epLabel,
                        resumeProgress.epIndex
                );
            }
        }
        final int resumeMatchIdx = matchedResumeEpIdx;
        int totalEps = active.episodes.size();
        int sliceStart = 0;
        int sliceEnd = totalEps;
        if (totalEps > EP_CHUNK_SIZE && episodeChunksScroll != null && episodeChunksContainer != null) {
            int chunkCount = (totalEps + EP_CHUNK_SIZE - 1) / EP_CHUNK_SIZE;
            if (selectedChunkIndex < 0 || selectedChunkIndex >= chunkCount) {
                int focusEp = Math.max(0, resumeMatchIdx);
                selectedChunkIndex = Math.min(chunkCount - 1, focusEp / EP_CHUNK_SIZE);
            }
            sliceStart = selectedChunkIndex * EP_CHUNK_SIZE;
            sliceEnd = Math.min(totalEps, sliceStart + EP_CHUNK_SIZE);
            episodeChunksScroll.setVisibility(View.VISIBLE);
            for (int ci = 0; ci < chunkCount; ci++) {
                final int chunkIdx = ci;
                int cs = ci * EP_CHUNK_SIZE + 1;
                int ce = Math.min(totalEps, (ci + 1) * EP_CHUNK_SIZE);
                Button cb = new Button(this);
                cb.setText(cs + "-" + ce);
                cb.setTextSize(12f);
                cb.setTextColor(getResources().getColor(R.color.tv_text));
                cb.setBackgroundResource(R.drawable.bg_chip);
                cb.setSelected(ci == selectedChunkIndex);
                cb.setFocusable(true);
                cb.setPadding(dp(12), dp(2), dp(12), dp(2));
                LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.WRAP_CONTENT, dp(30));
                clp.setMargins(0, 0, dp(8), 0);
                cb.setLayoutParams(clp);
                cb.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        selectedChunkIndex = chunkIdx;
                        renderEpisodeGrid();
                    }
                });
                episodeChunksContainer.addView(cb);
            }
        } else {
            selectedChunkIndex = 0;
            if (episodeChunksScroll != null) episodeChunksScroll.setVisibility(View.GONE);
        }

        int cols = 6;
        LinearLayout currentRow = null;
        int rowPos = 0;
        for (int i = sliceStart; i < sliceEnd; i++) {
            if (rowPos % cols == 0) {
                currentRow = new LinearLayout(this);
                currentRow.setOrientation(LinearLayout.HORIZONTAL);
                LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
                rlp.setMargins(0, dp(4), 0, dp(4));
                currentRow.setLayoutParams(rlp);
                episodeRowsContainer.addView(currentRow);
            }
            rowPos++;
            final int epIdx = i;
            Models.PlayEpisode ep = active.episodes.get(i);
            int epNum = Models.PlaySourceResult.extractEpisodeNumber(ep.label);
            if (epNum <= 0) epNum = i + 1;
            boolean watched = watchedEpsSet.contains(epNum);
            Button epBtn = new Button(this);
            boolean isResumeEp = epIdx == resumeMatchIdx;
            epBtn.setText((watched && !isResumeEp ? "✓ " : "") + ep.label);
            epBtn.setTextSize(12.5f);
            epBtn.setSingleLine(true);
            epBtn.setTextColor(getResources().getColor(R.color.tv_text));
            epBtn.setBackgroundResource(R.drawable.bg_chip);
            epBtn.setFocusable(true);
            epBtn.setSelected(isResumeEp);
            LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(0, dp(36), 1f);
            blp.setMargins(dp(3), 0, dp(3), 0);
            epBtn.setLayoutParams(blp);
            epBtn.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    long posMs = (epIdx == resumeMatchIdx && resumeProgress != null)
                            ? (long) (resumeProgress.position * 1000L)
                            : 0L;
                    launchPlayer(active, epIdx, posMs);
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
        if (resumeProgress != null && !active.episodes.isEmpty()) {
            epIdx = Models.PlaySourceResult.findMatchingEpisodeIndex(
                    active.episodes,
                    resumeProgress.epLabel,
                    resumeProgress.epIndex
            );
            posMs = (long) (resumeProgress.position * 1000L);
        }
        launchPlayer(active, epIdx, posMs);
    }

    private void launchPlayer(Models.PlaySourceResult src, int epIdx, long resumeMs) {
        launchedPlayer = true;
        if (src != null && src.episodes != null && epIdx >= 0 && epIdx < src.episodes.size()) {
            if (resumeProgress == null) resumeProgress = new Models.PlayProgress();
            resumeProgress.key = item.progressKey();
            resumeProgress.source = src.source;
            resumeProgress.sourceTitle = item.title;
            resumeProgress.epIndex = epIdx;
            resumeProgress.epLabel = src.episodes.get(epIdx).label;
            resumeProgress.position = resumeMs / 1000.0;
            updatePlayButtonLabel();
        }
        Intent i = new Intent(this, PlayerActivity.class);
        i.putExtra(PlayerActivity.EXTRA_PROGRESS_KEY, item.progressKey());
        i.putExtra(PlayerActivity.EXTRA_MEDIA_TITLE, item.title);
        i.putExtra(PlayerActivity.EXTRA_MEDIA_TYPE, item.mediaType);
        i.putExtra(PlayerActivity.EXTRA_COVER, item.cover == null ? "" : item.cover);
        i.putExtra(PlayerActivity.EXTRA_BGM_ID, item.bgmId);
        i.putExtra(PlayerActivity.EXTRA_TMDB_ID, item.tmdbId);
        i.putExtra(PlayerActivity.EXTRA_TMDB_TYPE, item.tmdbType == null ? "" : item.tmdbType);
        i.putExtra(PlayerActivity.EXTRA_SOURCE_ID, item.sourceId == null ? "" : item.sourceId);
        i.putExtra(PlayerActivity.EXTRA_TOTAL, item.total);
        i.putExtra(PlayerActivity.EXTRA_IS_SAVED, item.isSaved);
        i.putExtra(PlayerActivity.EXTRA_SAVED_ID, item.id == null ? "" : item.id);
        i.putExtra(PlayerActivity.EXTRA_SAVED_WATCHED, item.watched);
        i.putExtra(PlayerActivity.EXTRA_SAVED_STATUS, item.status == null ? "" : item.status);
        i.putIntegerArrayListExtra(PlayerActivity.EXTRA_WATCHED_EPS, new ArrayList<>(watchedEpsSet));
        i.putExtra(PlayerActivity.EXTRA_SOURCE, src);
        i.putExtra(PlayerActivity.EXTRA_EP_INDEX, epIdx);
        i.putExtra(PlayerActivity.EXTRA_RESUME_MS, resumeMs);
        int cap = Math.min(playSources.size(), 40);
        if (cap > 0) {
            ArrayList<Models.PlaySourceResult> list = new ArrayList<>(playSources.subList(0, cap));
            int idx = -1;
            String targetKey = src != null ? src.uniqueKey() : "";
            for (int j = 0; j < list.size(); j++) {
                if (targetKey.equals(list.get(j).uniqueKey())) {
                    idx = j;
                    break;
                }
            }
            if (idx < 0 && src != null) {
                if (list.size() >= 40) {
                    list.set(list.size() - 1, src);
                } else {
                    list.add(src);
                }
                idx = list.size() - 1;
            } else if (idx < 0) {
                idx = 0;
            }
            i.putExtra(PlayerActivity.EXTRA_ALL_SOURCES, list);
            i.putExtra(PlayerActivity.EXTRA_SOURCE_INDEX, idx);
        }
        startActivityForResult(i, REQ_PLAYER);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PLAYER && resultCode == RESULT_OK && data != null) {
            launchedPlayer = false;
            lastLocalPlaybackResultMs = System.currentTimeMillis();
            String retSrc = data.getStringExtra(PlayerActivity.EXTRA_RESULT_SOURCE);
            String retSrcKey = data.getStringExtra(PlayerActivity.EXTRA_RESULT_SOURCE_KEY);
            int retEpIdx = data.getIntExtra(PlayerActivity.EXTRA_RESULT_EP_INDEX, 0);
            String retEpLabel = data.getStringExtra(PlayerActivity.EXTRA_RESULT_EP_LABEL);
            long retPosMs = data.getLongExtra(PlayerActivity.EXTRA_RESULT_POSITION_MS, 0L);

            if (resumeProgress == null) resumeProgress = new Models.PlayProgress();
            resumeProgress.key = item.progressKey();
            if (retSrc != null && !retSrc.isEmpty()) resumeProgress.source = retSrc;
            resumeProgress.sourceTitle = item.title;
            resumeProgress.epIndex = retEpIdx;
            if (retEpLabel != null) resumeProgress.epLabel = retEpLabel;
            resumeProgress.position = Math.max(0L, retPosMs) / 1000.0;
            ArrayList<Integer> retWatched = data.getIntegerArrayListExtra(PlayerActivity.EXTRA_RESULT_WATCHED_EPS);
            if (retWatched != null) watchedEpsSet.addAll(retWatched);

            if (retSrcKey != null && !retSrcKey.isEmpty()) {
                userSelectedSource = true;
                userSelectedSourceKey = retSrcKey;
            } else if (retSrc != null && !retSrc.isEmpty()) {
                userSelectedSource = true;
                userSelectedSourceKey = "";
            }
            if (!playSources.isEmpty()) {
                selectedSourceIdx = Models.PlaySourceResult.resolveSelectedSourceIndex(
                        playSources,
                        userSelectedSource && userSelectedSourceKey != null && !userSelectedSourceKey.isEmpty(),
                        userSelectedSourceKey,
                        retSrc,
                        selectedSourceIdx
                );
                updateSourceTabSelectionInPlace();
                renderEpisodeGrid();
            }
            updatePlayButtonLabel();
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (activeSearchCall != null) {
            try { activeSearchCall.cancel(); } catch (Exception ignored) {}
            activeSearchCall = null;
        }
    }

    private void renderSeasonTabs() {
        if (seasonTabsContainer == null || seasonTabsScroll == null || tvSeasonsHeader == null) return;
        seasonTabsContainer.removeAllViews();
        if (seasonItems.size() <= 1) {
            tvSeasonsHeader.setVisibility(View.GONE);
            seasonTabsScroll.setVisibility(View.GONE);
            return;
        }
        tvSeasonsHeader.setText("选择季数（共 " + seasonItems.size() + " 季）");
        tvSeasonsHeader.setVisibility(View.VISIBLE);
        seasonTabsScroll.setVisibility(View.VISIBLE);
        for (final Models.SeriesRelation s : seasonItems) {
            Button btn = new Button(this);
            String label = s.seasonNumber == 0
                    ? (s.title != null && !s.title.isEmpty() ? s.title : "特别篇")
                    : ("第 " + s.seasonNumber + " 季");
            if (s.eps > 0) label = label + " · " + s.eps + "集";
            btn.setText(label);
            btn.setTextSize(12.5f);
            btn.setTextColor(getResources().getColor(R.color.tv_text));
            btn.setBackgroundResource(R.drawable.bg_chip);
            btn.setSelected(selectedSeasonNumber != null && selectedSeasonNumber.intValue() == s.seasonNumber);
            btn.setFocusable(true);
            btn.setTag(Integer.valueOf(s.seasonNumber));
            btn.setPadding(dp(12), dp(6), dp(12), dp(6));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, dp(36));
            lp.setMargins(0, 0, dp(8), 0);
            btn.setLayoutParams(lp);
            btn.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    if (selectedSeasonNumber != null && selectedSeasonNumber.intValue() == s.seasonNumber) {
                        return;
                    }
                    selectedSeasonNumber = s.seasonNumber;
                    for (int idx = 0; idx < seasonTabsContainer.getChildCount(); idx++) {
                        View child = seasonTabsContainer.getChildAt(idx);
                        Object tag = child.getTag();
                        child.setSelected(tag instanceof Integer && ((Integer) tag).intValue() == s.seasonNumber);
                    }
                    customSearchKeyword = Models.PlaySourceResult.buildSeasonKeyword(
                            item.title, s.seasonNumber, s.title);
                    updatePlayButtonLabel();
                    loadPlaySourcesAndPlay(false, false, customSearchKeyword);
                }
            });
            seasonTabsContainer.addView(btn);
        }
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
