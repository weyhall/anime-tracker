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
import android.widget.TextView;
import android.widget.Toast;

import com.google.android.exoplayer2.DefaultLoadControl;
import com.google.android.exoplayer2.ExoPlayer;
import com.google.android.exoplayer2.MediaItem;
import com.google.android.exoplayer2.PlaybackException;
import com.google.android.exoplayer2.Player;
import com.google.android.exoplayer2.source.MediaSource;
import com.google.android.exoplayer2.source.ProgressiveMediaSource;
import com.google.android.exoplayer2.source.hls.HlsMediaSource;
import com.google.android.exoplayer2.ui.StyledPlayerView;
import com.google.android.exoplayer2.upstream.HttpDataSource;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class IptvPlayerActivity extends Activity {
    public static final String EXTRA_CHANNELS = "iptv_channels";
    public static final String EXTRA_CHANNEL_INDEX = "iptv_channel_index";

    private ApiClient api;
    private IptvStore iptvStore;
    private ExoPlayer player;
    private StyledPlayerView playerView;
    private View hudBottom;
    private TextView tvChannelTitle;
    private TextView tvLineBadge;
    private TextView tvStatusText;
    private View drawer;
    private LinearLayout drawerGroups;
    private LinearLayout drawerChannels;

    private ArrayList<IptvModels.IptvChannel> channels = new ArrayList<>();
    private int currentChannelIdx = 0;
    private int currentUrlIdx = 0;
    private int failedUrlsInChannel = 0;
    private boolean triedAltFormat = false;
    private String selectedDrawerGroup = "全部";
    private long lastBackPressMs = 0L;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable hideHudTask = new Runnable() {
        @Override
        public void run() {
            if (player != null && player.isPlaying()) {
                hudBottom.setVisibility(View.GONE);
            }
        }
    };

    @SuppressWarnings("unchecked")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_iptv_player);
        api = TvApp.get().getApiClient();
        iptvStore = new IptvStore(this, api);

        Object rawList = getIntent().getSerializableExtra(EXTRA_CHANNELS);
        if (rawList instanceof ArrayList<?>) {
            channels = (ArrayList<IptvModels.IptvChannel>) rawList;
        }
        currentChannelIdx = getIntent().getIntExtra(EXTRA_CHANNEL_INDEX, 0);
        if (channels == null || channels.isEmpty()) {
            finish();
            return;
        }
        if (currentChannelIdx < 0 || currentChannelIdx >= channels.size()) {
            currentChannelIdx = 0;
        }

        playerView = findViewById(R.id.iptvPlayerView);
        hudBottom = findViewById(R.id.iptvHudBottom);
        tvChannelTitle = findViewById(R.id.iptvChannelTitle);
        tvLineBadge = findViewById(R.id.iptvLineBadge);
        tvStatusText = findViewById(R.id.iptvStatusText);
        drawer = findViewById(R.id.iptvChannelDrawer);
        drawerGroups = findViewById(R.id.iptvDrawerGroups);
        drawerChannels = findViewById(R.id.iptvDrawerChannels);

        initPlayer();
        playChannel(currentChannelIdx, 0);
    }

    private void initPlayer() {
        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
                .setBufferDurationsMs(4000, 18000, 1000, 2000)
                .build();
        player = new ExoPlayer.Builder(this)
                .setLoadControl(loadControl)
                .build();
        playerView.setPlayer(player);

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_BUFFERING) {
                    tvStatusText.setText("正在缓冲直播流...");
                    showHudBrief(false);
                } else if (playbackState == Player.STATE_READY) {
                    failedUrlsInChannel = 0;
                    tvStatusText.setText("直播中");
                    showHudBrief(true);
                } else if (playbackState == Player.STATE_ENDED) {
                    tvStatusText.setText("直播流中断，按左右键可切换线路");
                    showHudBrief(false);
                }
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                IptvModels.IptvChannel ch = channels.get(currentChannelIdx);
                String activeUrl = getActiveUrl(ch);
                if (!triedAltFormat && activeUrl != null && !activeUrl.toLowerCase().contains(".m3u8")) {
                    triedAltFormat = true;
                    playUrlWithMode(ch, activeUrl, true);
                    return;
                }
                int lineTotal = ch.urls != null ? ch.urls.size() : 0;
                failedUrlsInChannel++;
                if (lineTotal > 1 && failedUrlsInChannel < lineTotal) {
                    int nextUrl = (currentUrlIdx + 1) % lineTotal;
                    Toast.makeText(IptvPlayerActivity.this, "当前线路失败，自动切换线路 " + (nextUrl + 1), Toast.LENGTH_SHORT).show();
                    playLine(nextUrl);
                } else {
                    tvStatusText.setText("播放失败：" + error.getMessage());
                    showHudBrief(false);
                }
            }
        });
    }

    private void playChannel(int idx, int urlIdx) {
        currentChannelIdx = ((idx % channels.size()) + channels.size()) % channels.size();
        failedUrlsInChannel = 0;
        playLine(urlIdx);
    }

    private void playLine(int urlIdx) {
        IptvModels.IptvChannel ch = channels.get(currentChannelIdx);
        if (ch.urls == null || ch.urls.isEmpty()) {
            tvStatusText.setText("该频道无可用播放地址");
            showHudBrief(false);
            return;
        }
        int totalLines = ch.urls.size();
        currentUrlIdx = ((urlIdx % totalLines) + totalLines) % totalLines;
        triedAltFormat = false;

        boolean fav = iptvStore.isFavorite(ch);
        tvChannelTitle.setText((fav ? "★ " : "") + (currentChannelIdx + 1) + ". " + ch.name + "  (" + ch.group + ")");
        tvLineBadge.setText("线路 " + (currentUrlIdx + 1) + "/" + totalLines);
        tvStatusText.setText("正在连接直播流...");
        showHudBrief(false);

        String streamUrl = ch.urls.get(currentUrlIdx);
        boolean useHls = isLikelyHls(streamUrl);
        playUrlWithMode(ch, streamUrl, useHls);
        if (drawer.getVisibility() == View.VISIBLE) {
            renderDrawer();
        }
    }

    private String getActiveUrl(IptvModels.IptvChannel ch) {
        if (ch == null || ch.urls == null || currentUrlIdx < 0 || currentUrlIdx >= ch.urls.size()) return null;
        return ch.urls.get(currentUrlIdx);
    }

    private boolean isLikelyHls(String url) {
        String low = url.toLowerCase();
        return low.contains(".m3u8") || low.contains("m3u8?") || low.contains("/hls/");
    }

    private void playUrlWithMode(IptvModels.IptvChannel ch, String url, boolean useHls) {
        HttpDataSource.Factory dsFactory = new OkHttp3DataSource.Factory(api.getPlayHttpClient());
        Map<String, String> headers = new HashMap<>();
        if (ch.userAgent != null && !ch.userAgent.isEmpty()) {
            headers.put("User-Agent", ch.userAgent);
        }
        if (ch.referer != null && !ch.referer.isEmpty()) {
            headers.put("Referer", ch.referer);
        }
        if (!headers.isEmpty()) {
            dsFactory.setDefaultRequestProperties(headers);
        }

        MediaItem exoItem = MediaItem.fromUri(Uri.parse(url));
        MediaSource ms = useHls
                ? new HlsMediaSource.Factory(dsFactory).setAllowChunklessPreparation(true).createMediaSource(exoItem)
                : new ProgressiveMediaSource.Factory(dsFactory).createMediaSource(exoItem);
        player.setMediaSource(ms);
        player.prepare();
        player.setPlayWhenReady(true);
    }

    private void showHudBrief(boolean autoHide) {
        hudBottom.setVisibility(View.VISIBLE);
        handler.removeCallbacks(hideHudTask);
        if (autoHide) {
            handler.postDelayed(hideHudTask, 4500L);
        }
    }

    private void renderDrawer() {
        drawerGroups.removeAllViews();
        drawerChannels.removeAllViews();

        Set<String> groups = new LinkedHashSet<>();
        groups.add("全部");
        for (IptvModels.IptvChannel c : channels) {
            if (c.group != null && !c.group.isEmpty()) groups.add(c.group);
        }

        int dp8 = dp(8);
        int dp4 = dp(4);
        for (final String grp : groups) {
            Button gb = new Button(this);
            gb.setText(grp);
            gb.setTextSize(12f);
            gb.setTextColor(getResources().getColor(R.color.tv_text));
            gb.setBackgroundResource(R.drawable.bg_chip);
            gb.setSelected(grp.equals(selectedDrawerGroup));
            gb.setFocusable(true);
            gb.setPadding(dp(10), dp4, dp(10), dp4);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, dp(30));
            lp.setMargins(0, 0, dp(6), 0);
            gb.setLayoutParams(lp);
            gb.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    selectedDrawerGroup = grp;
                    renderDrawer();
                }
            });
            drawerGroups.addView(gb);
        }

        View focusTarget = null;
        for (int i = 0; i < channels.size(); i++) {
            final int chIdx = i;
            IptvModels.IptvChannel c = channels.get(i);
            if (!"全部".equals(selectedDrawerGroup) && !selectedDrawerGroup.equals(c.group)) continue;
            Button cb = new Button(this);
            String star = iptvStore.isFavorite(c) ? "★ " : "";
            cb.setText(star + (i + 1) + ". " + c.name);
            cb.setTextSize(13f);
            cb.setSingleLine(true);
            cb.setTextColor(getResources().getColor(R.color.tv_text));
            cb.setBackgroundResource(R.drawable.bg_chip);
            cb.setSelected(i == currentChannelIdx);
            cb.setFocusable(true);
            cb.setPadding(dp8, dp4, dp8, dp4);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, dp(36));
            lp.setMargins(0, dp(3), 0, dp(3));
            cb.setLayoutParams(lp);
            cb.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    drawer.setVisibility(View.GONE);
                    playChannel(chIdx, 0);
                }
            });
            drawerChannels.addView(cb);
            if (i == currentChannelIdx) focusTarget = cb;
        }
        if (focusTarget != null) {
            focusTarget.requestFocus();
        } else if (drawerChannels.getChildCount() > 0) {
            drawerChannels.getChildAt(0).requestFocus();
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            int code = event.getKeyCode();
            if (drawer.getVisibility() == View.VISIBLE) {
                if (code == KeyEvent.KEYCODE_BACK || code == KeyEvent.KEYCODE_MENU) {
                    drawer.setVisibility(View.GONE);
                    return true;
                }
                return super.dispatchKeyEvent(event);
            }

            if (code == KeyEvent.KEYCODE_DPAD_UP || code == KeyEvent.KEYCODE_CHANNEL_UP) {
                playChannel(currentChannelIdx - 1, 0);
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_DOWN || code == KeyEvent.KEYCODE_CHANNEL_DOWN) {
                playChannel(currentChannelIdx + 1, 0);
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_LEFT) {
                playLine(currentUrlIdx - 1);
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_RIGHT) {
                playLine(currentUrlIdx + 1);
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER) {
                drawer.setVisibility(View.VISIBLE);
                renderDrawer();
                return true;
            }
            if (code == KeyEvent.KEYCODE_MENU) {
                IptvModels.IptvChannel ch = channels.get(currentChannelIdx);
                boolean added = iptvStore.toggleFavorite(ch);
                Toast.makeText(this, added ? "已收藏 " + ch.name : "已取消收藏 " + ch.name, Toast.LENGTH_SHORT).show();
                tvChannelTitle.setText((added ? "★ " : "") + (currentChannelIdx + 1) + ". " + ch.name + "  (" + ch.group + ")");
                showHudBrief(true);
                return true;
            }
            if (code == KeyEvent.KEYCODE_BACK) {
                long now = System.currentTimeMillis();
                if (now - lastBackPressMs < 2500L) {
                    finish();
                } else {
                    lastBackPressMs = now;
                    Toast.makeText(this, "再按一次返回退出直播", Toast.LENGTH_SHORT).show();
                }
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    protected void onPause() {
        super.onPause();
        handler.removeCallbacks(hideHudTask);
        if (player != null) player.setPlayWhenReady(false);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (player != null) player.setPlayWhenReady(true);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (player != null) {
            player.release();
            player = null;
        }
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
