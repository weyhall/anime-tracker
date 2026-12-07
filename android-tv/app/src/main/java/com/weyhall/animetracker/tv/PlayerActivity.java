package com.weyhall.animetracker.tv;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.widget.Button;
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
import com.google.android.exoplayer2.source.MediaSource;
import com.google.android.exoplayer2.source.ProgressiveMediaSource;
import com.google.android.exoplayer2.source.hls.HlsMediaSource;
import com.google.android.exoplayer2.ui.StyledPlayerView;
import com.google.android.exoplayer2.upstream.DataSource;

public class PlayerActivity extends Activity {
    public static final String EXTRA_PROGRESS_KEY = "progress_key";
    public static final String EXTRA_MEDIA_TITLE = "media_title";
    public static final String EXTRA_SOURCE = "play_source";
    public static final String EXTRA_EP_INDEX = "ep_index";
    public static final String EXTRA_RESUME_MS = "resume_ms";

    private ApiClient api;
    private ExoPlayer player;
    private StyledPlayerView playerView;
    private View hudTop;
    private View hudBottom;
    private TextView tvTitle;
    private TextView tvState;
    private TextView tvTime;
    private ProgressBar progressBar;
    private View episodeDrawer;
    private LinearLayout drawerEpList;

    private String progressKey;
    private String mediaTitle;
    private Models.PlaySourceResult playSource;
    private int currentEpIndex = 0;
    private long pendingSeekMs = 0L;
    private long lastBackPressMs = 0L;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private long lastSyncAtMs = 0L;

    private final Runnable hideHudTask = new Runnable() {
        @Override
        public void run() {
            if (player != null && player.isPlaying()) {
                hudTop.setVisibility(View.GONE);
                hudBottom.setVisibility(View.GONE);
            }
        }
    };

    private final Runnable tickTask = new Runnable() {
        @Override
        public void run() {
            updateProgressUi();
            long now = System.currentTimeMillis();
            if (player != null && player.isPlaying() && now - lastSyncAtMs >= 15000L) {
                lastSyncAtMs = now;
                syncProgressToServer();
            }
            handler.postDelayed(this, 1000L);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_player);
        api = TvApp.get().getApiClient();

        progressKey = getIntent().getStringExtra(EXTRA_PROGRESS_KEY);
        mediaTitle = getIntent().getStringExtra(EXTRA_MEDIA_TITLE);
        playSource = (Models.PlaySourceResult) getIntent().getSerializableExtra(EXTRA_SOURCE);
        currentEpIndex = getIntent().getIntExtra(EXTRA_EP_INDEX, 0);
        pendingSeekMs = getIntent().getLongExtra(EXTRA_RESUME_MS, 0L);

        if (playSource == null || playSource.episodes == null || playSource.episodes.isEmpty()) {
            finish();
            return;
        }
        if (currentEpIndex < 0 || currentEpIndex >= playSource.episodes.size()) currentEpIndex = 0;

        playerView = findViewById(R.id.playerView);
        hudTop = findViewById(R.id.playerHudTop);
        hudBottom = findViewById(R.id.playerHudBottom);
        tvTitle = findViewById(R.id.playerTitle);
        tvState = findViewById(R.id.playerStateText);
        tvTime = findViewById(R.id.playerTimeText);
        progressBar = findViewById(R.id.playerProgress);
        episodeDrawer = findViewById(R.id.episodeDrawer);
        drawerEpList = findViewById(R.id.drawerEpList);

        initExoPlayer();
        buildDrawer();
        playEpisode(currentEpIndex, pendingSeekMs);
    }

    private void initExoPlayer() {
        DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(this)
                .setEnableDecoderFallback(true);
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
                    tvState.setText(player.getPlayWhenReady() ? "正在播放" : "已暂停");
                    showHudBrief(true);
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
                tvState.setText("播放出错：" + error.getMessage());
                showHudBrief(false);
                Toast.makeText(PlayerActivity.this, "当前播放源失败，按 上/下 键可切换或重选", Toast.LENGTH_LONG).show();
            }
        });
    }

    private void playEpisode(int epIndex, long seekMs) {
        currentEpIndex = epIndex;
        pendingSeekMs = seekMs;
        Models.PlayEpisode ep = playSource.episodes.get(currentEpIndex);
        tvTitle.setText(mediaTitle + " · " + ep.label + "  [" + playSource.sourceName + "]");
        tvState.setText("正在加载视频流...");
        showHudBrief(false);

        DataSource.Factory dsFactory = new OkHttp3DataSource.Factory(api.getPlayHttpClient());
        Uri uri = Uri.parse(ep.url);
        MediaItem exoItem = MediaItem.fromUri(uri);
        MediaSource mediaSource;
        if (ep.url.toLowerCase().contains(".m3u8")) {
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
        buildDrawer();
    }

    private void buildDrawer() {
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

    private void updateProgressUi() {
        if (player == null) return;
        long pos = Math.max(0L, player.getCurrentPosition());
        long dur = Math.max(0L, player.getDuration());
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

    private void syncProgressToServer() {
        if (player == null || progressKey == null || progressKey.isEmpty()) return;
        Models.PlayEpisode ep = playSource.episodes.get(currentEpIndex);
        Models.PlayProgress p = new Models.PlayProgress();
        p.key = progressKey;
        p.source = playSource.source;
        p.sourceTitle = mediaTitle;
        p.epIndex = currentEpIndex;
        p.epLabel = ep.label;
        p.position = Math.max(0L, player.getCurrentPosition()) / 1000.0;
        p.duration = Math.max(0L, player.getDuration()) / 1000.0;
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
                if (player != null) {
                    boolean next = !player.getPlayWhenReady();
                    player.setPlayWhenReady(next);
                    tvState.setText(next ? "正在播放" : "已暂停");
                    showHudBrief(next);
                }
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_LEFT || code == KeyEvent.KEYCODE_MEDIA_REWIND) {
                if (player != null) {
                    long target = Math.max(0L, player.getCurrentPosition() - 15000L);
                    player.seekTo(target);
                    updateProgressUi();
                    showHudBrief(true);
                }
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_RIGHT || code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) {
                if (player != null) {
                    long dur = player.getDuration();
                    long target = player.getCurrentPosition() + 15000L;
                    if (dur > 0 && target > dur) target = dur;
                    player.seekTo(target);
                    updateProgressUi();
                    showHudBrief(true);
                }
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_UP || code == KeyEvent.KEYCODE_DPAD_DOWN || code == KeyEvent.KEYCODE_MENU) {
                episodeDrawer.setVisibility(View.VISIBLE);
                View target = drawerEpList.getChildAt(Math.min(currentEpIndex, Math.max(0, drawerEpList.getChildCount() - 1)));
                if (target != null) target.requestFocus();
                return true;
            }
            if (code == KeyEvent.KEYCODE_BACK) {
                long now = System.currentTimeMillis();
                if (now - lastBackPressMs < 2500L) {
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
        syncProgressToServer();
        if (player != null) player.setPlayWhenReady(false);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (player != null) {
            player.release();
            player = null;
        }
    }
}
