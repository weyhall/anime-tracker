package com.weyhall.animetracker.tv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.PlaybackParams;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import com.google.android.exoplayer2.DefaultLoadControl;
import com.google.android.exoplayer2.DefaultRenderersFactory;
import com.google.android.exoplayer2.ExoPlayer;
import com.google.android.exoplayer2.MediaItem;
import com.google.android.exoplayer2.PlaybackException;
import com.google.android.exoplayer2.Player;
import com.google.android.exoplayer2.mediacodec.MediaCodecInfo;
import com.google.android.exoplayer2.mediacodec.MediaCodecSelector;
import com.google.android.exoplayer2.mediacodec.MediaCodecUtil;
import com.google.android.exoplayer2.source.MediaSource;
import com.google.android.exoplayer2.source.ProgressiveMediaSource;
import com.google.android.exoplayer2.source.hls.HlsMediaSource;
import com.google.android.exoplayer2.ui.StyledPlayerView;
import com.google.android.exoplayer2.upstream.DataSource;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class PlayerActivity extends Activity implements SurfaceHolder.Callback {
    public static final String EXTRA_PROGRESS_KEY = "progress_key";
    public static final String EXTRA_MEDIA_TITLE = "media_title";
    public static final String EXTRA_MEDIA_TYPE = "media_type";
    public static final String EXTRA_SOURCE = "play_source";
    public static final String EXTRA_ALL_SOURCES = "all_sources";
    public static final String EXTRA_SOURCE_INDEX = "source_index";
    public static final String EXTRA_EP_INDEX = "ep_index";
    public static final String EXTRA_RESUME_MS = "resume_ms";
    public static final String EXTRA_RESULT_SOURCE = "result_source";
    public static final String EXTRA_RESULT_SOURCE_KEY = "result_source_key";
    public static final String EXTRA_RESULT_EP_INDEX = "result_ep_index";
    public static final String EXTRA_RESULT_EP_LABEL = "result_ep_label";
    public static final String EXTRA_RESULT_POSITION_MS = "result_position_ms";

    private static final String PREF_VOD = "tv_vod_prefs_v1";
    private static final String KEY_DECODER_MODE = "decoder_mode";
    private static final String KEY_PLAYBACK_SPEED = "playback_speed";
    private static final String KEY_SKIP_INTRO_GLOBAL = "skip_intro_global";
    private static final String KEY_SKIP_OUTRO_GLOBAL = "skip_outro_global";
    private static final float[] SPEED_OPTIONS = new float[]{0.75f, 1.0f, 1.25f, 1.5f, 2.0f};

    private ApiClient api;
    private SharedPreferences vodPrefs;

    private SurfaceView systemSurface;
    private boolean surfaceReady = false;
    private MediaPlayer systemPlayer;
    private boolean systemPrepared = false;
    private boolean systemIsPlaying = false;

    private ExoPlayer player;
    private StyledPlayerView playerView;
    private String activeExoFlavor = "";
    private String activeEngine = "";

    private View hudTop;
    private View hudBottom;
    private TextView tvTitle;
    private TextView tvDecoderBadge;
    private TextView tvState;
    private TextView tvTime;
    private ProgressBar progressBar;
    private View episodeDrawer;
    private Button btnDrawerDecoder;
    private Button btnDrawerSpeed;
    private Button btnDrawerSwitchSrc;
    private Button btnDrawerSkipIntro;
    private Button btnDrawerSkipOutro;
    private LinearLayout drawerEpList;

    private String progressKey;
    private String mediaTitle;
    private String mediaType;
    private Models.PlaySourceResult playSource;
    private List<Models.PlaySourceResult> allSources;
    private int currentSourceIndex = 0;
    private int currentEpIndex = 0;
    private long pendingSeekMs = 0L;
    private long lastBackPressMs = 0L;

    private boolean introSkippedThisEp = false;
    private boolean outroTriggeredThisEp = false;
    private boolean hevcWarnedThisEp = false;

    private boolean triedSystemFallbackToExo = false;
    private boolean triedExoSwFallbackToHw = false;
    private Models.PlayEpisode pendingSystemEpisode = null;
    private long pendingSystemSeekMs = 0L;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private long lastSyncAtMs = 0L;

    private static final MediaCodecSelector SOFTWARE_PREFERRED_SELECTOR = new MediaCodecSelector() {
        @Override
        public List<MediaCodecInfo> getDecoderInfos(
                String mimeType,
                boolean requiresSecureDecoder,
                boolean requiresTunnelingDecoder
        ) throws MediaCodecUtil.DecoderQueryException {
            List<MediaCodecInfo> all = MediaCodecUtil.getDecoderInfos(
                    mimeType, requiresSecureDecoder, requiresTunnelingDecoder);
            List<MediaCodecInfo> sw = new ArrayList<>();
            List<MediaCodecInfo> hw = new ArrayList<>();
            for (MediaCodecInfo info : all) {
                String n = info.name != null ? info.name.toLowerCase() : "";
                if (info.softwareOnly || n.startsWith("omx.google.") || n.startsWith("c2.android.")) {
                    sw.add(info);
                } else {
                    hw.add(info);
                }
            }
            if (sw.isEmpty()) return all;
            List<MediaCodecInfo> ordered = new ArrayList<>(sw.size() + hw.size());
            ordered.addAll(sw);
            ordered.addAll(hw);
            return ordered;
        }
    };

    private final Runnable hideHudTask = new Runnable() {
        @Override
        public void run() {
            if (isCurrentlyPlaying()) {
                hudTop.setVisibility(View.GONE);
                hudBottom.setVisibility(View.GONE);
            }
        }
    };

    private final Runnable tickTask = new Runnable() {
        @Override
        public void run() {
            updateProgressUi();
            checkAutoSkipAndVideoHealth();
            long now = System.currentTimeMillis();
            if (isCurrentlyPlaying() && now - lastSyncAtMs >= 30000L) {
                lastSyncAtMs = now;
                syncProgressToServer();
            }
            handler.postDelayed(this, 1000L);
        }
    };

    @Override
    @SuppressWarnings("unchecked")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_player);
        api = TvApp.get().getApiClient();
        vodPrefs = getSharedPreferences(PREF_VOD, MODE_PRIVATE);

        progressKey = getIntent().getStringExtra(EXTRA_PROGRESS_KEY);
        mediaTitle = getIntent().getStringExtra(EXTRA_MEDIA_TITLE);
        mediaType = getIntent().getStringExtra(EXTRA_MEDIA_TYPE);
        playSource = (Models.PlaySourceResult) getIntent().getSerializableExtra(EXTRA_SOURCE);
        try {
            allSources = (List<Models.PlaySourceResult>) getIntent().getSerializableExtra(EXTRA_ALL_SOURCES);
        } catch (Exception ignored) {
            allSources = null;
        }
        currentSourceIndex = getIntent().getIntExtra(EXTRA_SOURCE_INDEX, 0);
        currentEpIndex = getIntent().getIntExtra(EXTRA_EP_INDEX, 0);
        pendingSeekMs = getIntent().getLongExtra(EXTRA_RESUME_MS, 0L);

        if (playSource == null || playSource.episodes == null || playSource.episodes.isEmpty()) {
            finish();
            return;
        }
        if (currentEpIndex < 0 || currentEpIndex >= playSource.episodes.size()) currentEpIndex = 0;

        systemSurface = findViewById(R.id.vodSystemSurface);
        systemSurface.getHolder().addCallback(this);
        playerView = findViewById(R.id.playerView);
        hudTop = findViewById(R.id.playerHudTop);
        hudBottom = findViewById(R.id.playerHudBottom);
        tvTitle = findViewById(R.id.playerTitle);
        tvDecoderBadge = findViewById(R.id.playerDecoderBadge);
        tvState = findViewById(R.id.playerStateText);
        tvTime = findViewById(R.id.playerTimeText);
        progressBar = findViewById(R.id.playerProgress);
        episodeDrawer = findViewById(R.id.episodeDrawer);
        btnDrawerDecoder = findViewById(R.id.vodDrawerDecoderBtn);
        btnDrawerSpeed = findViewById(R.id.vodDrawerSpeedBtn);
        btnDrawerSwitchSrc = findViewById(R.id.vodDrawerSwitchSrcBtn);
        btnDrawerSkipIntro = findViewById(R.id.vodDrawerSkipIntroBtn);
        btnDrawerSkipOutro = findViewById(R.id.vodDrawerSkipOutroBtn);
        drawerEpList = findViewById(R.id.drawerEpList);

        if (btnDrawerDecoder != null) {
            btnDrawerDecoder.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    cycleDecoderMode();
                }
            });
        }
        if (btnDrawerSpeed != null) {
            btnDrawerSpeed.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    cyclePlaybackSpeed();
                }
            });
        }
        if (btnDrawerSwitchSrc != null) {
            btnDrawerSwitchSrc.setVisibility(allSources != null && allSources.size() > 1 ? View.VISIBLE : View.GONE);
            btnDrawerSwitchSrc.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    showSwitchSourceDialog();
                }
            });
        }
        if (btnDrawerSkipIntro != null) {
            btnDrawerSkipIntro.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    showSkipConfigDialog(true);
                }
            });
        }
        if (btnDrawerSkipOutro != null) {
            btnDrawerSkipOutro.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    showSkipConfigDialog(false);
                }
            });
        }

        updateDecoderButtonLabel();
        updateSpeedButtonLabel();
        updateSkipButtonsLabel();
        buildDrawer();
        playEpisode(currentEpIndex, pendingSeekMs);
    }

    private String getDecoderMode() {
        String m = vodPrefs.getString(KEY_DECODER_MODE, "auto");
        if ("system".equals(m) || "exo_sw".equals(m) || "exo_hw".equals(m)) return m;
        return "auto";
    }

    private void setDecoderMode(String mode) {
        if (!"system".equals(mode) && !"exo_sw".equals(mode) && !"exo_hw".equals(mode)) {
            mode = "auto";
        }
        vodPrefs.edit().putString(KEY_DECODER_MODE, mode).apply();
    }

    private String resolveEffectiveEngine(String streamUrl) {
        String mode = getDecoderMode();
        if ("system".equals(mode) || "exo_sw".equals(mode) || "exo_hw".equals(mode)) {
            return mode;
        }
        if (Build.VERSION.SDK_INT <= 19) {
            if (streamUrl != null && streamUrl.toLowerCase().startsWith("http://")) {
                return "system";
            }
            return "exo_sw";
        }
        return "exo_hw";
    }

    private static String engineShortLabel(String engine) {
        if ("system".equals(engine)) return "系统内核";
        if ("exo_hw".equals(engine)) return "Exo硬解";
        return "Exo软解";
    }

    private static String modeLabel(String mode) {
        if ("system".equals(mode)) return "系统内核";
        if ("exo_sw".equals(mode)) return "Exo软解";
        if ("exo_hw".equals(mode)) return "Exo硬解";
        return "自动";
    }

    private void updateDecoderButtonLabel() {
        if (btnDrawerDecoder != null) {
            btnDrawerDecoder.setText("解码：" + modeLabel(getDecoderMode()));
        }
    }

    private float getPlaybackSpeed() {
        float s = vodPrefs.getFloat(KEY_PLAYBACK_SPEED, 1.0f);
        for (float opt : SPEED_OPTIONS) {
            if (Math.abs(opt - s) < 0.05f) return opt;
        }
        return 1.0f;
    }

    private void updateSpeedButtonLabel() {
        if (btnDrawerSpeed != null) {
            float s = getPlaybackSpeed();
            btnDrawerSpeed.setText("倍速：" + formatSpeed(s));
        }
    }

    private static String formatSpeed(float s) {
        if (Math.abs(s - 1.0f) < 0.01f) return "1.0x";
        if (Math.abs(s - 1.5f) < 0.01f) return "1.5x";
        if (Math.abs(s - 2.0f) < 0.01f) return "2.0x";
        return String.format(Locale.US, "%.2fx", s);
    }

    private void applyPlaybackSpeedToActiveEngine() {
        float speed = getPlaybackSpeed();
        if ("system".equals(activeEngine)) {
            if (systemPlayer != null && systemPrepared && Build.VERSION.SDK_INT >= 23) {
                try {
                    PlaybackParams pp = systemPlayer.getPlaybackParams();
                    pp.setSpeed(speed);
                    systemPlayer.setPlaybackParams(pp);
                } catch (Exception ignored) {
                }
            }
        } else if (player != null) {
            try {
                player.setPlaybackSpeed(speed);
            } catch (Exception ignored) {
            }
        }
    }

    private void cyclePlaybackSpeed() {
        float cur = getPlaybackSpeed();
        int idx = 0;
        for (int i = 0; i < SPEED_OPTIONS.length; i++) {
            if (Math.abs(SPEED_OPTIONS[i] - cur) < 0.05f) {
                idx = (i + 1) % SPEED_OPTIONS.length;
                break;
            }
        }
        float next = SPEED_OPTIONS[idx];
        vodPrefs.edit().putFloat(KEY_PLAYBACK_SPEED, next).apply();
        updateSpeedButtonLabel();
        applyPlaybackSpeedToActiveEngine();
        Toast.makeText(this, "播放倍速：" + formatSpeed(next), Toast.LENGTH_SHORT).show();
    }

    private String showSkipPrefKey(boolean intro) {
        if (progressKey == null || progressKey.isEmpty()) return "";
        return (intro ? "skip_intro_show_" : "skip_outro_show_") + progressKey;
    }

    private int getEffectiveSkipSeconds(boolean intro) {
        String perShowKey = showSkipPrefKey(intro);
        if (!perShowKey.isEmpty() && vodPrefs.contains(perShowKey)) {
            return Math.max(0, vodPrefs.getInt(perShowKey, 0));
        }
        if ("short".equals(mediaType)) {
            return 0;
        }
        return Math.max(0, vodPrefs.getInt(intro ? KEY_SKIP_INTRO_GLOBAL : KEY_SKIP_OUTRO_GLOBAL, 0));
    }

    private void updateSkipButtonsLabel() {
        int intro = getEffectiveSkipSeconds(true);
        int outro = getEffectiveSkipSeconds(false);
        if (btnDrawerSkipIntro != null) {
            btnDrawerSkipIntro.setText(intro > 0 ? "跳片头：" + intro + "s" : "跳片头：关");
            btnDrawerSkipIntro.setSelected(intro > 0);
        }
        if (btnDrawerSkipOutro != null) {
            btnDrawerSkipOutro.setText(outro > 0 ? "跳片尾：" + outro + "s" : "跳片尾：关");
            btnDrawerSkipOutro.setSelected(outro > 0);
        }
    }

    private void showSkipConfigDialog(final boolean intro) {
        final String label = intro ? "片头" : "片尾";
        final String[] options = new String[]{
                "关闭 (0 秒)",
                "60 秒",
                "85 秒",
                "90 秒",
                "120 秒",
                intro ? "设为当前播放位置（本剧）" : "设为当前剩余时间（本剧）",
                "将当前" + label + "设置设为全局默认",
                "清除本剧独立设置（恢复全局）"
        };
        new AlertDialog.Builder(this)
                .setTitle("自动跳过" + label + "（当前：" + getEffectiveSkipSeconds(intro) + " 秒）")
                .setItems(options, new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        String perKey = showSkipPrefKey(intro);
                        if (which >= 0 && which <= 4) {
                            int[] vals = new int[]{0, 60, 85, 90, 120};
                            int sec = vals[which];
                            if (!perKey.isEmpty()) {
                                vodPrefs.edit().putInt(perKey, sec).apply();
                            } else {
                                vodPrefs.edit().putInt(intro ? KEY_SKIP_INTRO_GLOBAL : KEY_SKIP_OUTRO_GLOBAL, sec).apply();
                            }
                            updateSkipButtonsLabel();
                            Toast.makeText(PlayerActivity.this,
                                    sec > 0 ? "已设置自动跳过" + label + " " + sec + " 秒" : "已关闭本剧自动跳过" + label,
                                    Toast.LENGTH_SHORT).show();
                        } else if (which == 5) {
                            long posMs = getCurrentPlaybackPositionMs();
                            long durMs = getCurrentDurationMs();
                            int sec;
                            if (intro) {
                                sec = (int) Math.max(0L, posMs / 1000L);
                            } else {
                                if (durMs <= 0 || durMs <= posMs) {
                                    Toast.makeText(PlayerActivity.this, "暂未获取到有效总时长", Toast.LENGTH_SHORT).show();
                                    return;
                                }
                                sec = (int) Math.max(0L, (durMs - posMs) / 1000L);
                            }
                            if (sec > 600) sec = 600;
                            if (!perKey.isEmpty()) {
                                vodPrefs.edit().putInt(perKey, sec).apply();
                            } else {
                                vodPrefs.edit().putInt(intro ? KEY_SKIP_INTRO_GLOBAL : KEY_SKIP_OUTRO_GLOBAL, sec).apply();
                            }
                            if (intro) introSkippedThisEp = true;
                            updateSkipButtonsLabel();
                            Toast.makeText(PlayerActivity.this, "已设置跳过" + label + " " + sec + " 秒", Toast.LENGTH_SHORT).show();
                        } else if (which == 6) {
                            int cur = getEffectiveSkipSeconds(intro);
                            vodPrefs.edit().putInt(intro ? KEY_SKIP_INTRO_GLOBAL : KEY_SKIP_OUTRO_GLOBAL, cur).apply();
                            Toast.makeText(PlayerActivity.this, "已设为全局默认（" + cur + " 秒）", Toast.LENGTH_SHORT).show();
                        } else if (which == 7) {
                            if (!perKey.isEmpty()) vodPrefs.edit().remove(perKey).apply();
                            updateSkipButtonsLabel();
                            Toast.makeText(PlayerActivity.this, "已恢复全局跳过" + label + "设置", Toast.LENGTH_SHORT).show();
                        }
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void showSwitchSourceDialog() {
        if (allSources == null || allSources.isEmpty()) return;
        java.util.Map<String, Integer> nameCounts = new java.util.HashMap<>();
        for (Models.PlaySourceResult sr : allSources) {
            nameCounts.put(sr.sourceName, (nameCounts.containsKey(sr.sourceName) ? nameCounts.get(sr.sourceName) : 0) + 1);
        }
        String baseTitle = mediaTitle != null ? mediaTitle.trim().toLowerCase() : "";
        String[] labels = new String[allSources.size()];
        for (int i = 0; i < allSources.size(); i++) {
            Models.PlaySourceResult sr = allSources.get(i);
            String lat = sr.formattedLatency();
            boolean dupName = (nameCounts.containsKey(sr.sourceName) ? nameCounts.get(sr.sourceName) : 0) > 1;
            String srTitleNorm = sr.title != null ? sr.title.trim().toLowerCase() : "";
            boolean diffTitle = !srTitleNorm.isEmpty() && !baseTitle.isEmpty() && !srTitleNorm.equals(baseTitle);
            String titlePart = (dupName || diffTitle) && sr.title != null && !sr.title.trim().isEmpty()
                    ? " · " + sr.title.trim()
                    : "";
            labels[i] = (i == currentSourceIndex ? "✓ " : "   ")
                    + sr.sourceName + titlePart + " (" + sr.episodes.size() + "集" + (lat.isEmpty() ? "" : " · " + lat) + ")";
        }
        new AlertDialog.Builder(this)
                .setTitle("切换播放线路")
                .setItems(labels, new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        if (which == currentSourceIndex) return;
                        String prevLabel = (playSource != null
                                && playSource.episodes != null
                                && currentEpIndex >= 0
                                && currentEpIndex < playSource.episodes.size())
                                ? playSource.episodes.get(currentEpIndex).label
                                : "";
                        long resumePos = Math.max(pendingSeekMs, getCurrentPlaybackPositionMs());
                        currentSourceIndex = which;
                        playSource = allSources.get(which);
                        int safeEp = Models.PlaySourceResult.findMatchingEpisodeIndex(
                                playSource.episodes, prevLabel, currentEpIndex);
                        episodeDrawer.setVisibility(View.GONE);
                        Toast.makeText(PlayerActivity.this, "已切换到：" + playSource.sourceName, Toast.LENGTH_SHORT).show();
                        playEpisode(safeEp, resumePos);
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void checkAutoSkipAndVideoHealth() {
        if (!isCurrentlyPlaying()) return;
        long pos = getCurrentPlaybackPositionMs();
        long dur = getCurrentDurationMs();
        if (dur <= 0) return;

        int introSec = getEffectiveSkipSeconds(true);
        if (introSec > 0 && !introSkippedThisEp && dur > (introSec + 30) * 1000L && pos < (introSec - 1) * 1000L) {
            introSkippedThisEp = true;
            long target = introSec * 1000L;
            if ("system".equals(activeEngine)) {
                if (systemPlayer != null && systemPrepared) {
                    try { systemPlayer.seekTo((int) target); } catch (Exception ignored) {}
                }
            } else if (player != null) {
                player.seekTo(target);
            }
            updateProgressUi();
            showHudBrief(true);
            Toast.makeText(this, "已自动跳过片头 (" + introSec + "秒)", Toast.LENGTH_SHORT).show();
        }

        int outroSec = getEffectiveSkipSeconds(false);
        if (outroSec > 0 && !outroTriggeredThisEp && dur > (outroSec + 60) * 1000L && pos > 30000L) {
            if (dur - pos <= outroSec * 1000L) {
                outroTriggeredThisEp = true;
                if (currentEpIndex + 1 < playSource.episodes.size()) {
                    Toast.makeText(this, "已跳过片尾，即将播放下一集", Toast.LENGTH_SHORT).show();
                    playEpisode(currentEpIndex + 1, 0L);
                } else {
                    Toast.makeText(this, "已到达最后一集片尾", Toast.LENGTH_SHORT).show();
                }
                return;
            }
        }

        if (!hevcWarnedThisEp && pos > 3000L && !"system".equals(activeEngine) && player != null) {
            if (player.getVideoSize().width == 0) {
                hevcWarnedThisEp = true;
                tvState.setText("画面异常：可能为 H.265/HEVC 编码");
                showHudBrief(false);
                Toast.makeText(this, "检测到有声无画（可能为 H.265/HEVC），按 0 键切换解码器或上/下键换源", Toast.LENGTH_LONG).show();
            }
        }
    }

    private void cycleDecoderMode() {
        String cur = getDecoderMode();
        String next;
        if ("auto".equals(cur)) next = "exo_sw";
        else if ("exo_sw".equals(cur)) next = "system";
        else if ("system".equals(cur)) next = "exo_hw";
        else next = "auto";

        setDecoderMode(next);
        updateDecoderButtonLabel();
        Toast.makeText(this, "已切换解码模式：" + modeLabel(next), Toast.LENGTH_SHORT).show();

        long resumePos = Math.max(pendingSeekMs, getCurrentPlaybackPositionMs());
        triedSystemFallbackToExo = false;
        triedExoSwFallbackToHw = false;
        Models.PlayEpisode ep = playSource.episodes.get(currentEpIndex);
        startEpisodeWithEngine(ep, resumePos, resolveEffectiveEngine(ep.url));
    }

    private void ensureExoPlayer(String flavor) {
        boolean wantSw = "exo_sw".equals(flavor);
        if (player != null && flavor.equals(activeExoFlavor)) {
            return;
        }
        releaseExoPlayer();
        activeExoFlavor = flavor;

        DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(this)
                .setEnableDecoderFallback(true);
        if (wantSw) {
            renderersFactory.setMediaCodecSelector(SOFTWARE_PREFERRED_SELECTOR);
        }
        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
                .setBufferDurationsMs(8000, 25000, 1500, 3000)
                .build();
        player = new ExoPlayer.Builder(this, renderersFactory)
                .setLoadControl(loadControl)
                .build();
        playerView.setPlayer(player);

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_BUFFERING) {
                    tvState.setText("正在缓冲...");
                    showHudBrief(false);
                } else if (playbackState == Player.STATE_READY) {
                    pendingSeekMs = 0L;
                    applyPlaybackSpeedToActiveEngine();
                    tvState.setText(player.getPlayWhenReady() ? "正在播放" : "已暂停");
                    showHudBrief(player.getPlayWhenReady());
                    checkAutoSkipAndVideoHealth();
                } else if (playbackState == Player.STATE_ENDED) {
                    if (currentEpIndex + 1 < playSource.episodes.size()) {
                        Toast.makeText(PlayerActivity.this, "即将播放下一集", Toast.LENGTH_SHORT).show();
                        playEpisode(currentEpIndex + 1, 0L);
                    } else {
                        tvState.setText("已播完最后一集");
                        showHudBrief(false);
                    }
                }
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                Models.PlayEpisode ep = playSource.episodes.get(currentEpIndex);
                if ("exo_sw".equals(activeExoFlavor) && !triedExoSwFallbackToHw) {
                    triedExoSwFallbackToHw = true;
                    long resumePos = Math.max(pendingSeekMs, getCurrentPlaybackPositionMs());
                    Toast.makeText(PlayerActivity.this, "Exo软解失败，自动切换 Exo硬解", Toast.LENGTH_SHORT).show();
                    startEpisodeWithEngine(ep, resumePos, "exo_hw");
                    return;
                }
                tvState.setText("播放出错：" + error.getMessage());
                showHudBrief(false);
                Toast.makeText(PlayerActivity.this, "当前播放源失败，按 0 键切解码或 上/下 键换选集", Toast.LENGTH_LONG).show();
            }
        });
    }

    private void releaseExoPlayer() {
        if (player != null) {
            try {
                playerView.setPlayer(null);
                player.release();
            } catch (Exception ignored) {
            }
            player = null;
        }
        activeExoFlavor = "";
    }

    private void releaseSystemPlayer() {
        pendingSystemEpisode = null;
        pendingSystemSeekMs = 0L;
        systemPrepared = false;
        systemIsPlaying = false;
        if (systemPlayer != null) {
            try {
                systemPlayer.reset();
            } catch (Exception ignored) {
            }
            try {
                systemPlayer.release();
            } catch (Exception ignored) {
            }
            systemPlayer = null;
        }
    }

    private void playEpisode(int epIndex, long seekMs) {
        currentEpIndex = epIndex;
        pendingSeekMs = seekMs;
        lastSyncAtMs = System.currentTimeMillis();
        int introSec = getEffectiveSkipSeconds(true);
        introSkippedThisEp = seekMs > 5000L && (introSec <= 0 || seekMs >= introSec * 1000L);
        outroTriggeredThisEp = false;
        hevcWarnedThisEp = false;
        triedSystemFallbackToExo = false;
        triedExoSwFallbackToHw = false;
        updateActivityResult();
        syncProgressToServer(true, seekMs);
        Models.PlayEpisode ep = playSource.episodes.get(currentEpIndex);
        String engine = resolveEffectiveEngine(ep.url);
        startEpisodeWithEngine(ep, seekMs, engine);
        buildDrawer();
    }

    private void startEpisodeWithEngine(Models.PlayEpisode ep, long seekMs, String engine) {
        activeEngine = engine;
        pendingSeekMs = seekMs;
        tvTitle.setText(mediaTitle + " · " + ep.label + "  [" + playSource.sourceName + "]");
        if (tvDecoderBadge != null) {
            tvDecoderBadge.setText(engineShortLabel(engine));
        }
        tvState.setText("正在加载视频流...");
        showHudBrief(false);

        if ("system".equals(engine)) {
            releaseExoPlayer();
            playerView.setVisibility(View.GONE);
            systemSurface.setVisibility(View.VISIBLE);
            if (surfaceReady) {
                startSystemMediaPlayer(ep, seekMs);
            } else {
                pendingSystemEpisode = ep;
                pendingSystemSeekMs = seekMs;
            }
        } else {
            releaseSystemPlayer();
            systemSurface.setVisibility(View.GONE);
            playerView.setVisibility(View.VISIBLE);
            playUrlWithExo(ep, seekMs, engine);
        }
    }

    private void playUrlWithExo(Models.PlayEpisode ep, long seekMs, String flavor) {
        ensureExoPlayer(flavor);
        DataSource.Factory dsFactory = new OkHttp3DataSource.Factory(api.getPlayHttpClient());
        Uri uri = Uri.parse(ep.url);
        MediaItem exoItem = MediaItem.fromUri(uri);
        MediaSource mediaSource;
        if (ep.url != null && ep.url.toLowerCase().contains(".m3u8")) {
            mediaSource = new HlsMediaSource.Factory(dsFactory)
                    .setAllowChunklessPreparation(false)
                    .createMediaSource(exoItem);
        } else {
            mediaSource = new ProgressiveMediaSource.Factory(dsFactory)
                    .createMediaSource(exoItem);
        }
        player.setMediaSource(mediaSource);
        player.prepare();
        if (seekMs > 2000L) {
            player.seekTo(seekMs);
        }
        player.setPlayWhenReady(true);
    }

    private void startSystemMediaPlayer(final Models.PlayEpisode ep, final long seekMs) {
        releaseSystemPlayer();
        systemPlayer = new MediaPlayer();
        systemPlayer.setAudioStreamType(AudioManager.STREAM_MUSIC);
        try {
            systemPlayer.setDisplay(systemSurface.getHolder());
        } catch (Exception e) {
            handleSystemPlayerError(ep, seekMs, e.getMessage());
            return;
        }

        systemPlayer.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
            @Override
            public void onPrepared(MediaPlayer mp) {
                systemPrepared = true;
                pendingSeekMs = 0L;
                try {
                    if (seekMs > 2000L) {
                        mp.seekTo((int) seekMs);
                    }
                    mp.start();
                    systemIsPlaying = true;
                } catch (Exception ignored) {
                }
                tvState.setText("正在播放");
                applyPlaybackSpeedToActiveEngine();
                showHudBrief(true);
                checkAutoSkipAndVideoHealth();
            }
        });

        systemPlayer.setOnVideoSizeChangedListener(new MediaPlayer.OnVideoSizeChangedListener() {
            @Override
            public void onVideoSizeChanged(MediaPlayer mp, int width, int height) {
                if (width <= 0 || height <= 0) return;
                View parent = (View) systemSurface.getParent();
                int pw = parent != null ? parent.getWidth() : 0;
                int ph = parent != null ? parent.getHeight() : 0;
                if (pw <= 0 || ph <= 0) return;
                float videoRatio = (float) width / (float) height;
                float boxRatio = (float) pw / (float) ph;
                int targetW = pw;
                int targetH = ph;
                if (videoRatio > boxRatio) {
                    targetH = Math.round(pw / videoRatio);
                } else {
                    targetW = Math.round(ph * videoRatio);
                }
                FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(targetW, targetH, Gravity.CENTER);
                systemSurface.setLayoutParams(lp);
            }
        });

        systemPlayer.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
            @Override
            public void onCompletion(MediaPlayer mp) {
                systemIsPlaying = false;
                if (currentEpIndex + 1 < playSource.episodes.size()) {
                    Toast.makeText(PlayerActivity.this, "即将播放下一集", Toast.LENGTH_SHORT).show();
                    playEpisode(currentEpIndex + 1, 0L);
                } else {
                    tvState.setText("已播完最后一集");
                    showHudBrief(false);
                }
            }
        });

        systemPlayer.setOnInfoListener(new MediaPlayer.OnInfoListener() {
            @Override
            public boolean onInfo(MediaPlayer mp, int what, int extra) {
                if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) {
                    tvState.setText("正在缓冲...");
                    showHudBrief(false);
                } else if (what == MediaPlayer.MEDIA_INFO_BUFFERING_END) {
                    tvState.setText(isCurrentlyPlaying() ? "正在播放" : "已暂停");
                    showHudBrief(isCurrentlyPlaying());
                }
                return false;
            }
        });

        systemPlayer.setOnErrorListener(new MediaPlayer.OnErrorListener() {
            @Override
            public boolean onError(MediaPlayer mp, int what, int extra) {
                handleSystemPlayerError(ep, seekMs, "what=" + what + ", extra=" + extra);
                return true;
            }
        });

        try {
            systemPlayer.setDataSource(this, Uri.parse(ep.url));
            systemPlayer.prepareAsync();
        } catch (Exception e) {
            handleSystemPlayerError(ep, seekMs, e.getMessage());
        }
    }

    private void handleSystemPlayerError(Models.PlayEpisode ep, long seekMs, String errMsg) {
        long resumePos = Math.max(seekMs, getCurrentPlaybackPositionMs());
        systemIsPlaying = false;
        systemPrepared = false;
        if (!triedSystemFallbackToExo) {
            triedSystemFallbackToExo = true;
            Toast.makeText(this, "系统内核暂不支持此流，自动切换 Exo软解", Toast.LENGTH_SHORT).show();
            startEpisodeWithEngine(ep, resumePos, "exo_sw");
            return;
        }
        tvState.setText("播放出错：" + (errMsg == null ? "未知错误" : errMsg));
        showHudBrief(false);
        Toast.makeText(this, "当前播放源失败，按 0 键切解码或 上/下 键换选集", Toast.LENGTH_LONG).show();
    }

    @Override
    public void surfaceCreated(SurfaceHolder holder) {
        surfaceReady = true;
        if (pendingSystemEpisode != null) {
            Models.PlayEpisode ep = pendingSystemEpisode;
            long seek = pendingSystemSeekMs;
            pendingSystemEpisode = null;
            pendingSystemSeekMs = 0L;
            startSystemMediaPlayer(ep, seek);
        } else if (systemPlayer != null) {
            try {
                systemPlayer.setDisplay(holder);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {
    }

    @Override
    public void surfaceDestroyed(SurfaceHolder holder) {
        surfaceReady = false;
    }

    private void buildDrawer() {
        updateDecoderButtonLabel();
        updateSpeedButtonLabel();
        updateSkipButtonsLabel();
        drawerEpList.removeAllViews();
        int dp8 = Math.round(8 * getResources().getDisplayMetrics().density);
        int dp4 = Math.round(4 * getResources().getDisplayMetrics().density);
        for (int i = 0; i < playSource.episodes.size(); i++) {
            final int idx = i;
            Models.PlayEpisode ep = playSource.episodes.get(i);
            Button b = new Button(this);
            b.setText(ep.label + (i == currentEpIndex ? "  (当前)" : ""));
            b.setTextSize(13f);
            b.setTextColor(getResources().getColor(R.color.tv_text));
            b.setBackgroundResource(R.drawable.bg_chip);
            b.setSelected(i == currentEpIndex);
            b.setFocusable(true);
            b.setPadding(dp8, dp4, dp8, dp4);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, Math.round(38 * getResources().getDisplayMetrics().density));
            lp.setMargins(0, dp4, 0, dp4);
            b.setLayoutParams(lp);
            b.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    episodeDrawer.setVisibility(View.GONE);
                    playEpisode(idx, 0L);
                }
            });
            drawerEpList.addView(b);
        }
    }

    private void showHudBrief(boolean autoHide) {
        hudTop.setVisibility(View.VISIBLE);
        hudBottom.setVisibility(View.VISIBLE);
        handler.removeCallbacks(hideHudTask);
        if (autoHide) {
            handler.postDelayed(hideHudTask, 4000L);
        }
    }

    private boolean isCurrentlyPlaying() {
        if ("system".equals(activeEngine)) {
            if (systemPlayer != null && systemPrepared) {
                try {
                    return systemPlayer.isPlaying();
                } catch (IllegalStateException ignored) {
                }
            }
            return systemIsPlaying;
        }
        return player != null && player.isPlaying();
    }

    private long getCurrentPlaybackPositionMs() {
        if ("system".equals(activeEngine)) {
            if (systemPlayer != null && systemPrepared) {
                try {
                    return Math.max(0L, systemPlayer.getCurrentPosition());
                } catch (IllegalStateException ignored) {
                }
            }
            return 0L;
        }
        if (player != null) {
            return Math.max(0L, player.getCurrentPosition());
        }
        return 0L;
    }

    private long getCurrentDurationMs() {
        if ("system".equals(activeEngine)) {
            if (systemPlayer != null && systemPrepared) {
                try {
                    return Math.max(0L, systemPlayer.getDuration());
                } catch (IllegalStateException ignored) {
                }
            }
            return 0L;
        }
        if (player != null) {
            return Math.max(0L, player.getDuration());
        }
        return 0L;
    }

    private void togglePlayPause() {
        if ("system".equals(activeEngine)) {
            if (systemPlayer != null && systemPrepared) {
                try {
                    if (systemPlayer.isPlaying()) {
                        systemPlayer.pause();
                        systemIsPlaying = false;
                        tvState.setText("已暂停");
                        showHudBrief(false);
                    } else {
                        systemPlayer.start();
                        systemIsPlaying = true;
                        tvState.setText("正在播放");
                        showHudBrief(true);
                    }
                } catch (IllegalStateException ignored) {
                }
            }
            return;
        }
        if (player != null) {
            boolean next = !player.getPlayWhenReady();
            player.setPlayWhenReady(next);
            tvState.setText(next ? "正在播放" : "已暂停");
            showHudBrief(next);
        }
    }

    private void seekBy(long deltaMs) {
        long pos = getCurrentPlaybackPositionMs();
        long dur = getCurrentDurationMs();
        long target = Math.max(0L, pos + deltaMs);
        if (dur > 0 && target > dur) target = dur;

        if ("system".equals(activeEngine)) {
            if (systemPlayer != null && systemPrepared) {
                try {
                    systemPlayer.seekTo((int) target);
                } catch (IllegalStateException ignored) {
                }
            }
        } else if (player != null) {
            player.seekTo(target);
        }
        updateProgressUi();
        showHudBrief(true);
    }

    private void updateProgressUi() {
        long pos = getCurrentPlaybackPositionMs();
        long dur = getCurrentDurationMs();
        if (dur > 0) {
            progressBar.setProgress((int) Math.min(1000L, (pos * 1000L) / dur));
        } else {
            progressBar.setProgress(0);
        }
        tvTime.setText(formatMs(pos) + " / " + formatMs(dur));
    }

    private static String formatMs(long ms) {
        long sec = Math.max(0L, ms / 1000L);
        long h = sec / 3600L;
        long m = (sec % 3600L) / 60L;
        long s = sec % 60L;
        if (h > 0) return String.format("%d:%02d:%02d", h, m, s);
        return String.format("%02d:%02d", m, s);
    }

    private void updateActivityResult() {
        if (playSource == null || playSource.episodes == null
                || currentEpIndex < 0 || currentEpIndex >= playSource.episodes.size()) {
            return;
        }
        android.content.Intent res = new android.content.Intent();
        res.putExtra(EXTRA_RESULT_SOURCE, playSource.source);
        res.putExtra(EXTRA_RESULT_SOURCE_KEY, playSource.uniqueKey());
        res.putExtra(EXTRA_RESULT_EP_INDEX, currentEpIndex);
        res.putExtra(EXTRA_RESULT_EP_LABEL, playSource.episodes.get(currentEpIndex).label);
        res.putExtra(EXTRA_RESULT_POSITION_MS, Math.max(pendingSeekMs, getCurrentPlaybackPositionMs()));
        setResult(RESULT_OK, res);
    }

    private void syncProgressToServer() {
        syncProgressToServer(false, -1L);
    }

    private void syncProgressToServer(boolean forceImmediate, long explicitPosMs) {
        if (progressKey == null || progressKey.isEmpty() || playSource == null
                || playSource.episodes == null || currentEpIndex < 0 || currentEpIndex >= playSource.episodes.size()) {
            return;
        }
        if (!forceImmediate) {
            if ("system".equals(activeEngine)) {
                if (systemPlayer == null || !systemPrepared) return;
            } else if (player == null) {
                return;
            }
        }
        Models.PlayEpisode ep = playSource.episodes.get(currentEpIndex);
        long posMs = explicitPosMs >= 0L ? explicitPosMs : getCurrentPlaybackPositionMs();
        long durMs = forceImmediate && explicitPosMs >= 0L ? 0L : getCurrentDurationMs();
        Models.PlayProgress p = new Models.PlayProgress();
        p.key = progressKey;
        p.source = playSource.source;
        p.sourceTitle = mediaTitle;
        p.epIndex = currentEpIndex;
        p.epLabel = ep.label;
        p.position = Math.max(0L, posMs) / 1000.0;
        p.duration = durMs > 0L ? durMs / 1000.0 : 0.0;
        api.savePlayProgress(p);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            int code = event.getKeyCode();
            if (episodeDrawer.getVisibility() == View.VISIBLE) {
                if (code == KeyEvent.KEYCODE_BACK || code == KeyEvent.KEYCODE_MENU) {
                    episodeDrawer.setVisibility(View.GONE);
                    return true;
                }
                return super.dispatchKeyEvent(event);
            }

            if (code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER || code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) {
                togglePlayPause();
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_LEFT || code == KeyEvent.KEYCODE_MEDIA_REWIND) {
                seekBy(-15000L);
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_RIGHT || code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) {
                seekBy(15000L);
                return true;
            }
            if (code == KeyEvent.KEYCODE_0 || code == KeyEvent.KEYCODE_INFO) {
                cycleDecoderMode();
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_UP || code == KeyEvent.KEYCODE_DPAD_DOWN || code == KeyEvent.KEYCODE_MENU) {
                episodeDrawer.setVisibility(View.VISIBLE);
                View target = drawerEpList.getChildAt(Math.min(currentEpIndex, Math.max(0, drawerEpList.getChildCount() - 1)));
                if (target != null) target.requestFocus();
                return true;
            }
            if (code == KeyEvent.KEYCODE_MEDIA_NEXT || code == KeyEvent.KEYCODE_CHANNEL_UP) {
                if (currentEpIndex + 1 < playSource.episodes.size()) {
                    Toast.makeText(this, "下一集", Toast.LENGTH_SHORT).show();
                    playEpisode(currentEpIndex + 1, 0L);
                }
                return true;
            }
            if (code == KeyEvent.KEYCODE_MEDIA_PREVIOUS || code == KeyEvent.KEYCODE_CHANNEL_DOWN) {
                if (currentEpIndex > 0) {
                    Toast.makeText(this, "上一集", Toast.LENGTH_SHORT).show();
                    playEpisode(currentEpIndex - 1, 0L);
                }
                return true;
            }
            if (code == KeyEvent.KEYCODE_BACK) {
                long now = System.currentTimeMillis();
                if (now - lastBackPressMs < 2500L) {
                    updateActivityResult();
                    finish();
                } else {
                    lastBackPressMs = now;
                    Toast.makeText(this, "再按一次返回退出播放", Toast.LENGTH_SHORT).show();
                }
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    protected void onResume() {
        super.onResume();
        handler.post(tickTask);
    }

    @Override
    protected void onPause() {
        super.onPause();
        handler.removeCallbacks(tickTask);
        handler.removeCallbacks(hideHudTask);
        updateActivityResult();
        syncProgressToServer();
        if (player != null) {
            player.setPlayWhenReady(false);
        }
        if (systemPlayer != null && systemPrepared) {
            try {
                if (systemPlayer.isPlaying()) {
                    systemPlayer.pause();
                }
            } catch (IllegalStateException ignored) {
            }
            systemIsPlaying = false;
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        handler.removeCallbacks(tickTask);
        handler.removeCallbacks(hideHudTask);
        releaseExoPlayer();
        releaseSystemPlayer();
    }
}
