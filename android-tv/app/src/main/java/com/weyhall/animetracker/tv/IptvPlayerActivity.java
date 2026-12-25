package com.weyhall.animetracker.tv;

import android.app.Activity;
import android.media.AudioManager;
import android.media.MediaPlayer;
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
import com.google.android.exoplayer2.upstream.HttpDataSource;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class IptvPlayerActivity extends Activity implements SurfaceHolder.Callback {
    public static final String EXTRA_CHANNELS = "iptv_channels";
    public static final String EXTRA_CHANNEL_INDEX = "iptv_channel_index";

    private ApiClient api;
    private IptvStore iptvStore;

    private SurfaceView systemSurface;
    private boolean surfaceReady = false;
    private MediaPlayer systemPlayer;

    private StyledPlayerView playerView;
    private ExoPlayer exoPlayer;
    private String activeExoFlavor = "";

    private View hudBottom;
    private TextView tvChannelTitle;
    private TextView tvDecoderBadge;
    private TextView tvLineBadge;
    private TextView tvEpgNow;
    private android.widget.ProgressBar pbEpg;
    private TextView tvStatusText;
    private View drawer;
    private Button btnDrawerDecoder;
    private LinearLayout drawerGroups;
    private LinearLayout drawerChannels;

    private ArrayList<IptvModels.IptvChannel> channels = new ArrayList<>();
    private Map<String, List<IptvModels.EpgProgram>> epgMap = new HashMap<>();
    private int currentChannelIdx = 0;
    private int currentUrlIdx = 0;
    private int failedUrlsInChannel = 0;
    private boolean triedAltFormat = false;
    private boolean triedSystemFallbackToExo = false;
    private boolean systemIsPlaying = false;
    private String selectedDrawerGroup = "全部";
    private long lastBackPressMs = 0L;

    private IptvModels.IptvChannel pendingSystemChannel = null;
    private String pendingSystemUrl = null;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable hideHudTask = new Runnable() {
        @Override
        public void run() {
            boolean playing = (exoPlayer != null && exoPlayer.isPlaying()) || systemIsPlaying;
            if (playing) {
                hudBottom.setVisibility(View.GONE);
            }
        }
    };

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

        systemSurface = findViewById(R.id.iptvSystemSurface);
        systemSurface.getHolder().addCallback(this);
        playerView = findViewById(R.id.iptvPlayerView);
        hudBottom = findViewById(R.id.iptvHudBottom);
        tvChannelTitle = findViewById(R.id.iptvChannelTitle);
        tvDecoderBadge = findViewById(R.id.iptvDecoderBadge);
        tvLineBadge = findViewById(R.id.iptvLineBadge);
        tvEpgNow = findViewById(R.id.iptvEpgNowText);
        pbEpg = findViewById(R.id.iptvEpgProgress);
        tvStatusText = findViewById(R.id.iptvStatusText);
        drawer = findViewById(R.id.iptvChannelDrawer);
        btnDrawerDecoder = findViewById(R.id.iptvDrawerDecoderBtn);
        drawerGroups = findViewById(R.id.iptvDrawerGroups);
        drawerChannels = findViewById(R.id.iptvDrawerChannels);

        btnDrawerDecoder.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                cycleDecoderMode();
            }
        });

        updateDecoderButtonLabel();
        loadEpgAsync();
        playChannel(currentChannelIdx, 0);
    }

    private void loadEpgAsync() {
        if (!api.isLoggedInHint()) return;
        String epgUrl = iptvStore.getEpgUrl();
        if (epgUrl == null || epgUrl.isEmpty()) {
            IptvModels.IptvSource active = iptvStore.getActiveSource();
            if (active != null) epgUrl = iptvStore.getPlaylistEpgUrl(active.id);
        }
        if (epgUrl == null || epgUrl.isEmpty()) return;
        api.fetchIptvEpg(epgUrl, new ApiClient.Callback<Map<String, List<IptvModels.EpgProgram>>>() {
            @Override
            public void onSuccess(Map<String, List<IptvModels.EpgProgram>> result) {
                if (result != null && !result.isEmpty()) {
                    epgMap = result;
                    if (currentChannelIdx >= 0 && currentChannelIdx < channels.size()) {
                        updateEpgHud(channels.get(currentChannelIdx));
                    }
                    if (drawer.getVisibility() == View.VISIBLE) renderDrawer();
                }
            }

            @Override
            public void onError(String message) {
            }
        });
    }

    private void updateEpgHud(IptvModels.IptvChannel ch) {
        if (tvEpgNow == null || pbEpg == null) return;
        IptvModels.EpgNowNext info = IptvModels.lookupEpg(epgMap, ch);
        if (info == null || info.current == null) {
            tvEpgNow.setVisibility(View.GONE);
            pbEpg.setVisibility(View.GONE);
            return;
        }
        long nowSec = System.currentTimeMillis() / 1000L;
        StringBuilder sb = new StringBuilder();
        sb.append("正在播：").append(info.current.title)
                .append(" (").append(IptvModels.EpgProgram.formatTimeHM(info.current.startSec))
                .append("-").append(IptvModels.EpgProgram.formatTimeHM(info.current.stopSec)).append(")");
        if (info.next != null && info.next.title != null && !info.next.title.isEmpty()) {
            sb.append("   |   即将播：").append(info.next.title);
        }
        tvEpgNow.setText(sb.toString());
        tvEpgNow.setVisibility(View.VISIBLE);
        pbEpg.setProgress(info.current.progressPercent(nowSec));
        pbEpg.setVisibility(View.VISIBLE);
    }

    private String resolveEffectiveEngine(String streamUrl) {
        String mode = iptvStore.getDecoderMode();
        if ("system".equals(mode) || "exo_sw".equals(mode) || "exo_hw".equals(mode)) {
            return mode;
        }
        // "auto": On Android <= 4.4 (API <= 19) http streams use vendor MediaPlayer to avoid green YUV overlay
        if (Build.VERSION.SDK_INT <= 19 && streamUrl != null && streamUrl.toLowerCase().startsWith("http://")) {
            return "system";
        }
        return "exo_sw";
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
            btnDrawerDecoder.setText("解码：" + modeLabel(iptvStore.getDecoderMode()));
        }
    }

    private void cycleDecoderMode() {
        String cur = iptvStore.getDecoderMode();
        String next;
        if ("auto".equals(cur)) next = "system";
        else if ("system".equals(cur)) next = "exo_sw";
        else if ("exo_sw".equals(cur)) next = "exo_hw";
        else next = "auto";
        iptvStore.setDecoderMode(next);
        updateDecoderButtonLabel();
        Toast.makeText(this, "已切换解码模式：" + modeLabel(next), Toast.LENGTH_SHORT).show();
        playLine(currentUrlIdx);
    }

    private void ensureExoPlayer(String flavor) {
        boolean wantSw = "exo_sw".equals(flavor);
        if (exoPlayer != null && flavor.equals(activeExoFlavor)) {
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
                .setBufferDurationsMs(4000, 18000, 1000, 2000)
                .build();
        exoPlayer = new ExoPlayer.Builder(this, renderersFactory)
                .setLoadControl(loadControl)
                .build();
        playerView.setPlayer(exoPlayer);

        exoPlayer.addListener(new Player.Listener() {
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
                    playUrlWithExo(ch, activeUrl, true, activeExoFlavor);
                    return;
                }
                advanceOrFailover("Exo 播放失败：" + error.getMessage());
            }
        });
    }

    private void releaseExoPlayer() {
        if (exoPlayer != null) {
            try {
                playerView.setPlayer(null);
                exoPlayer.release();
            } catch (Exception ignored) {
            }
            exoPlayer = null;
        }
        activeExoFlavor = "";
    }

    private void releaseSystemPlayer() {
        pendingSystemChannel = null;
        pendingSystemUrl = null;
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

    private void playChannel(int idx, int urlIdx) {
        currentChannelIdx = ((idx % channels.size()) + channels.size()) % channels.size();
        failedUrlsInChannel = 0;
        iptvStore.recordRecentChannel(channels.get(currentChannelIdx));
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
        triedSystemFallbackToExo = false;

        String streamUrl = ch.urls.get(currentUrlIdx);
        String engine = resolveEffectiveEngine(streamUrl);
        startPlaybackWithEngine(ch, streamUrl, engine);
        if (drawer.getVisibility() == View.VISIBLE) {
            renderDrawer();
        }
    }

    private void startPlaybackWithEngine(IptvModels.IptvChannel ch, String streamUrl, String engine) {
        int totalLines = ch.urls != null ? ch.urls.size() : 1;
        boolean fav = iptvStore.isFavorite(ch);
        tvChannelTitle.setText((fav ? "★ " : "") + (currentChannelIdx + 1) + ". " + ch.name + "  (" + ch.group + ")");
        tvDecoderBadge.setText(engineShortLabel(engine));
        tvLineBadge.setText("线路 " + (currentUrlIdx + 1) + "/" + totalLines);
        updateEpgHud(ch);
        tvStatusText.setText("正在连接直播流...");
        showHudBrief(false);

        if ("system".equals(engine)) {
            releaseExoPlayer();
            playerView.setVisibility(View.GONE);
            systemSurface.setVisibility(View.VISIBLE);
            if (surfaceReady) {
                startSystemMediaPlayer(ch, streamUrl);
            } else {
                pendingSystemChannel = ch;
                pendingSystemUrl = streamUrl;
            }
        } else {
            releaseSystemPlayer();
            systemSurface.setVisibility(View.GONE);
            playerView.setVisibility(View.VISIBLE);
            boolean useHls = isLikelyHls(streamUrl);
            playUrlWithExo(ch, streamUrl, useHls, engine);
        }
    }

    private void startSystemMediaPlayer(final IptvModels.IptvChannel ch, final String url) {
        releaseSystemPlayer();
        systemPlayer = new MediaPlayer();
        systemPlayer.setAudioStreamType(AudioManager.STREAM_MUSIC);
        try {
            systemPlayer.setDisplay(systemSurface.getHolder());
        } catch (Exception e) {
            handleSystemPlayerError(ch, url, e.getMessage());
            return;
        }

        systemPlayer.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
            @Override
            public void onPrepared(MediaPlayer mp) {
                failedUrlsInChannel = 0;
                systemIsPlaying = true;
                try {
                    mp.start();
                } catch (Exception ignored) {
                }
                tvStatusText.setText("直播中");
                showHudBrief(true);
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

        systemPlayer.setOnInfoListener(new MediaPlayer.OnInfoListener() {
            @Override
            public boolean onInfo(MediaPlayer mp, int what, int extra) {
                if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) {
                    tvStatusText.setText("正在缓冲直播流...");
                    showHudBrief(false);
                } else if (what == MediaPlayer.MEDIA_INFO_BUFFERING_END) {
                    tvStatusText.setText("直播中");
                    showHudBrief(true);
                }
                return false;
            }
        });

        systemPlayer.setOnErrorListener(new MediaPlayer.OnErrorListener() {
            @Override
            public boolean onError(MediaPlayer mp, int what, int extra) {
                handleSystemPlayerError(ch, url, "what=" + what + ", extra=" + extra);
                return true;
            }
        });

        try {
            Map<String, String> headers = new HashMap<String, String>();
            String lineUa = ch.getUserAgentForLine(currentUrlIdx);
            String lineRef = ch.getRefererForLine(currentUrlIdx);
            if (lineUa != null && !lineUa.isEmpty()) headers.put("User-Agent", lineUa);
            if (lineRef != null && !lineRef.isEmpty()) headers.put("Referer", lineRef);
            if (headers.isEmpty()) {
                systemPlayer.setDataSource(this, Uri.parse(url));
            } else {
                systemPlayer.setDataSource(this, Uri.parse(url), headers);
            }
            systemPlayer.prepareAsync();
        } catch (Exception e) {
            handleSystemPlayerError(ch, url, e.getMessage());
        }
    }

    private void handleSystemPlayerError(IptvModels.IptvChannel ch, String url, String errMsg) {
        systemIsPlaying = false;
        if (!triedSystemFallbackToExo) {
            triedSystemFallbackToExo = true;
            Toast.makeText(this, "系统内核暂不支持此流，自动切换 Exo软解", Toast.LENGTH_SHORT).show();
            startPlaybackWithEngine(ch, url, "exo_sw");
            return;
        }
        advanceOrFailover("播放失败：" + (errMsg == null ? "未知错误" : errMsg));
    }

    private void advanceOrFailover(String errText) {
        IptvModels.IptvChannel ch = channels.get(currentChannelIdx);
        int lineTotal = ch.urls != null ? ch.urls.size() : 0;
        failedUrlsInChannel++;
        if (lineTotal > 1 && failedUrlsInChannel < lineTotal) {
            int nextUrl = (currentUrlIdx + 1) % lineTotal;
            Toast.makeText(IptvPlayerActivity.this, "当前线路失败，自动切换线路 " + (nextUrl + 1), Toast.LENGTH_SHORT).show();
            playLine(nextUrl);
        } else {
            tvStatusText.setText(errText);
            showHudBrief(false);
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

    private void playUrlWithExo(IptvModels.IptvChannel ch, String url, boolean useHls, String flavor) {
        ensureExoPlayer(flavor);
        HttpDataSource.Factory dsFactory = new OkHttp3DataSource.Factory(api.getPlayHttpClient());
        Map<String, String> headers = new HashMap<String, String>();
        String lineUa = ch.getUserAgentForLine(currentUrlIdx);
        String lineRef = ch.getRefererForLine(currentUrlIdx);
        if (lineUa != null && !lineUa.isEmpty()) {
            headers.put("User-Agent", lineUa);
        }
        if (lineRef != null && !lineRef.isEmpty()) {
            headers.put("Referer", lineRef);
        }
        if (!headers.isEmpty()) {
            dsFactory.setDefaultRequestProperties(headers);
        }

        MediaItem exoItem = MediaItem.fromUri(Uri.parse(url));
        MediaSource ms = useHls
                ? new HlsMediaSource.Factory(dsFactory).setAllowChunklessPreparation(false).createMediaSource(exoItem)
                : new ProgressiveMediaSource.Factory(dsFactory).createMediaSource(exoItem);
        exoPlayer.setMediaSource(ms);
        exoPlayer.prepare();
        exoPlayer.setPlayWhenReady(true);
    }

    @Override
    public void surfaceCreated(SurfaceHolder holder) {
        surfaceReady = true;
        if (pendingSystemChannel != null && pendingSystemUrl != null) {
            IptvModels.IptvChannel ch = pendingSystemChannel;
            String u = pendingSystemUrl;
            pendingSystemChannel = null;
            pendingSystemUrl = null;
            startSystemMediaPlayer(ch, u);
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

    private void showHudBrief(boolean autoHide) {
        hudBottom.setVisibility(View.VISIBLE);
        handler.removeCallbacks(hideHudTask);
        if (autoHide) {
            handler.postDelayed(hideHudTask, 4500L);
        }
    }

    private void renderDrawer() {
        updateDecoderButtonLabel();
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
            IptvModels.EpgNowNext epg = IptvModels.lookupEpg(epgMap, c);
            String epgSuffix = (epg != null && epg.current != null && !epg.current.title.isEmpty())
                    ? " · " + epg.current.title : "";
            cb.setText(star + (i + 1) + ". " + c.name + epgSuffix);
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
                if (code == KeyEvent.KEYCODE_BACK) {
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
            if (code == KeyEvent.KEYCODE_0 || code == KeyEvent.KEYCODE_INFO) {
                cycleDecoderMode();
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
        if (exoPlayer != null) exoPlayer.setPlayWhenReady(false);
        if (systemPlayer != null && systemIsPlaying) {
            try {
                systemPlayer.pause();
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (exoPlayer != null) exoPlayer.setPlayWhenReady(true);
        if (systemPlayer != null && systemIsPlaying) {
            try {
                systemPlayer.start();
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        releaseExoPlayer();
        releaseSystemPlayer();
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
