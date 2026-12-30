package com.weyhall.animetracker.tv;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

public class IptvStore {
    public static final String MERGED_SOURCE_ID = "__all__";
    public static final IptvModels.IptvLineHealth LINE_HEALTH = new IptvModels.IptvLineHealth();
    private static final String PREF_NAME = "tv_iptv_prefs_v1";
    private final SharedPreferences prefs;
    private final OkHttpClient httpClient;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    public static class CloudIptvPayload {
        public final List<IptvModels.IptvSource> sources = new ArrayList<>();
        public String activeId = "";
        public String epgUrl = "";
        public IptvModels.IptvChannelRules rules = new IptvModels.IptvChannelRules();
    }

    public IptvStore(Context context, ApiClient apiClient) {
        this.prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        this.httpClient = apiClient.getPlayHttpClient();
    }

    public List<IptvModels.IptvSource> getSources() {
        List<IptvModels.IptvSource> list = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(prefs.getString("sources", "[]"));
            for (int i = 0; i < arr.length(); i++) {
                IptvModels.IptvSource s = IptvModels.IptvSource.fromJson(arr.optJSONObject(i));
                if (s != null) list.add(s);
            }
        } catch (Exception ignored) {
        }
        return list;
    }

    public void saveSources(List<IptvModels.IptvSource> sources) {
        JSONArray arr = new JSONArray();
        if (sources != null) {
            for (IptvModels.IptvSource s : sources) {
                arr.put(s.toJson());
            }
        }
        prefs.edit().putString("sources", arr.toString()).apply();
    }

    public IptvModels.IptvSource addOrUpdateSource(String id, String name, String url) {
        return addOrUpdateSource(id, name, url, "", "");
    }

    public IptvModels.IptvSource addOrUpdateSource(String id, String name, String url, String userAgent, String referer) {
        List<IptvModels.IptvSource> list = getSources();
        String cleanUrl = url == null ? "" : url.trim();
        String cleanName = (name == null || name.trim().isEmpty()) ? "自定义直播源" : name.trim();
        String cleanUa = userAgent == null ? "" : userAgent.replace('\r', ' ').replace('\n', ' ').trim();
        String cleanRef = referer == null ? "" : referer.replace('\r', ' ').replace('\n', ' ').trim();
        IptvModels.IptvSource target = null;
        if (id != null && !id.isEmpty()) {
            for (IptvModels.IptvSource s : list) {
                if (id.equals(s.id)) {
                    s.name = cleanName;
                    s.url = cleanUrl;
                    s.userAgent = cleanUa;
                    s.referer = cleanRef;
                    target = s;
                    break;
                }
            }
        }
        if (target == null) {
            target = new IptvModels.IptvSource();
            target.id = UUID.randomUUID().toString().substring(0, 8);
            target.name = cleanName;
            target.url = cleanUrl;
            target.userAgent = cleanUa;
            target.referer = cleanRef;
            list.add(target);
        }
        saveSources(list);
        setActiveSourceId(target.id);
        return target;
    }

    public void deleteSource(String id) {
        List<IptvModels.IptvSource> list = getSources();
        List<IptvModels.IptvSource> next = new ArrayList<>();
        for (IptvModels.IptvSource s : list) {
            if (!s.id.equals(id)) next.add(s);
        }
        saveSources(next);
        prefs.edit().remove("cache_" + id).apply();
        if (id.equals(getActiveSourceId())) {
            setActiveSourceId(next.isEmpty() ? "" : next.get(0).id);
        }
    }

    public String getActiveSourceId() {
        return prefs.getString("active_source_id", "");
    }

    public void setActiveSourceId(String id) {
        prefs.edit().putString("active_source_id", id == null ? "" : id).apply();
    }

    public IptvModels.IptvSource getActiveSource() {
        if (MERGED_SOURCE_ID.equals(getActiveSourceId())) return null;
        List<IptvModels.IptvSource> list = getSources();
        if (list.isEmpty()) return null;
        String activeId = getActiveSourceId();
        for (IptvModels.IptvSource s : list) {
            if (s.id.equals(activeId)) return s;
        }
        setActiveSourceId(list.get(0).id);
        return list.get(0);
    }

    public Set<String> getFavorites() {
        Set<String> set = new HashSet<>();
        try {
            JSONArray arr = new JSONArray(prefs.getString("favorites", "[]"));
            for (int i = 0; i < arr.length(); i++) {
                String k = arr.optString(i, "");
                if (!k.isEmpty()) set.add(k);
            }
        } catch (Exception ignored) {
        }
        return set;
    }

    public boolean isFavorite(IptvModels.IptvChannel ch) {
        return ch != null && getFavorites().contains(ch.favKey());
    }

    public boolean toggleFavorite(IptvModels.IptvChannel ch) {
        if (ch == null) return false;
        Set<String> set = getFavorites();
        String key = ch.favKey();
        boolean added;
        if (set.contains(key)) {
            set.remove(key);
            added = false;
        } else {
            set.add(key);
            added = true;
        }
        JSONArray arr = new JSONArray();
        for (String s : set) arr.put(s);
        prefs.edit().putString("favorites", arr.toString()).apply();
        return added;
    }

    public void clearPlaylistCache() {
        SharedPreferences.Editor ed = prefs.edit();
        for (String key : prefs.getAll().keySet()) {
            if (key != null && key.startsWith("cache_")) {
                ed.remove(key);
            }
        }
        ed.apply();
    }

    public String getEpgUrl() {
        return prefs.getString("epg_url", "");
    }

    public void setEpgUrl(String epgUrl) {
        prefs.edit().putString("epg_url", epgUrl == null ? "" : epgUrl.trim()).apply();
    }

    public IptvModels.IptvChannelRules getChannelRules() {
        try {
            String raw = prefs.getString("iptv_rules_v1", "");
            if (raw != null && !raw.trim().isEmpty()) {
                return IptvModels.IptvChannelRules.fromJson(new JSONObject(raw));
            }
        } catch (Exception ignored) {
        }
        return new IptvModels.IptvChannelRules();
    }

    public void saveChannelRules(IptvModels.IptvChannelRules rules) {
        IptvModels.IptvChannelRules safe = rules == null ? new IptvModels.IptvChannelRules() : rules;
        prefs.edit().putString("iptv_rules_v1", safe.toJson().toString()).apply();
    }

    public boolean isMinimalLiveMode() {
        return prefs.getBoolean("minimal_live_mode", false);
    }

    public void setMinimalLiveMode(boolean enabled) {
        prefs.edit().putBoolean("minimal_live_mode", enabled).apply();
    }

    public String getSubtitleStylePreset() {
        String p = prefs.getString("subtitle_style_preset", "standard");
        if ("yellow".equals(p) || "large".equals(p)) return p;
        return "standard";
    }

    public void setSubtitleStylePreset(String preset) {
        String clean = ("yellow".equals(preset) || "large".equals(preset)) ? preset : "standard";
        prefs.edit().putString("subtitle_style_preset", clean).apply();
    }

    public int getFontScaleLevel() {
        int lvl = prefs.getInt("tv_font_scale_level", 0);
        return Math.max(0, Math.min(2, lvl));
    }

    public void setFontScaleLevel(int level) {
        prefs.edit().putInt("tv_font_scale_level", Math.max(0, Math.min(2, level))).apply();
    }

    public float getFontScaleFactor() {
        int lvl = getFontScaleLevel();
        if (lvl == 1) return 1.15f;
        if (lvl == 2) return 1.3f;
        return 1.0f;
    }

    public String getPlaylistEpgUrl(String sourceId) {
        if (sourceId == null || sourceId.isEmpty()) return "";
        return prefs.getString("epg_playlist_" + sourceId, "");
    }

    public List<String> getRecentKeys() {
        List<String> out = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(prefs.getString("recent_keys", "[]"));
            for (int i = 0; i < arr.length(); i++) {
                String k = arr.optString(i, "");
                if (!k.isEmpty()) out.add(k);
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    public void recordRecentChannel(IptvModels.IptvChannel ch) {
        if (ch == null) return;
        String key = ch.favKey();
        if (key.isEmpty()) return;
        List<String> cur = getRecentKeys();
        JSONArray next = new JSONArray();
        next.put(key);
        for (String k : cur) {
            if (next.length() >= 24) break;
            if (!key.equals(k)) next.put(k);
        }
        prefs.edit().putString("recent_keys", next.toString()).apply();
    }

    /** Overwrites local IPTV source list from authoritative cloud state while preserving a valid active ID. */
    public void applyCloudSources(List<IptvModels.IptvSource> cloudSources, String cloudActiveId) {
        applyCloudSources(cloudSources, cloudActiveId, null);
    }

    public void applyCloudSources(List<IptvModels.IptvSource> cloudSources, String cloudActiveId, String cloudEpgUrl) {
        List<IptvModels.IptvSource> clean = new ArrayList<>();
        if (cloudSources != null) {
            for (IptvModels.IptvSource s : cloudSources) {
                if (s != null && s.url != null && !s.url.trim().isEmpty()) {
                    clean.add(s);
                }
            }
        }
        saveSources(clean);
        String nextActive = cloudActiveId == null ? "" : cloudActiveId.trim();
        boolean validActive = false;
        if (!MERGED_SOURCE_ID.equals(nextActive)) {
            if (!nextActive.isEmpty()) {
                for (IptvModels.IptvSource s : clean) {
                    if (nextActive.equals(s.id)) {
                        validActive = true;
                        break;
                    }
                }
            }
            if (!validActive && !clean.isEmpty()) {
                nextActive = clean.get(0).id;
            }
        } else if (clean.size() < 2) {
            nextActive = clean.isEmpty() ? "" : clean.get(0).id;
        }
        setActiveSourceId(clean.isEmpty() ? "" : nextActive);
        if (cloudEpgUrl != null) {
            setEpgUrl(cloudEpgUrl);
        }
    }

    /** Merges cloud sources with any local-only URLs so existing local playlists are never lost during sync. */
    public static List<IptvModels.IptvSource> mergeLocalWithCloud(
            List<IptvModels.IptvSource> cloudSources,
            List<IptvModels.IptvSource> localSources
    ) {
        Map<String, IptvModels.IptvSource> byUrl = new LinkedHashMap<>();
        if (cloudSources != null) {
            for (IptvModels.IptvSource s : cloudSources) {
                if (s == null || s.url == null) continue;
                String k = s.url.trim().toLowerCase();
                if (!k.isEmpty() && !byUrl.containsKey(k)) {
                    byUrl.put(k, s);
                }
            }
        }
        if (localSources != null) {
            for (IptvModels.IptvSource s : localSources) {
                if (s == null || s.url == null) continue;
                String k = s.url.trim().toLowerCase();
                if (!k.isEmpty() && !byUrl.containsKey(k)) {
                    byUrl.put(k, s);
                }
            }
        }
        return new ArrayList<>(byUrl.values());
    }

    public String getDecoderMode() {
        String m = prefs.getString("decoder_mode", "auto");
        if ("system".equals(m) || "exo_sw".equals(m) || "exo_hw".equals(m)) return m;
        return "auto";
    }

    public void setDecoderMode(String mode) {
        if (!"system".equals(mode) && !"exo_sw".equals(mode) && !"exo_hw".equals(mode)) {
            mode = "auto";
        }
        prefs.edit().putString("decoder_mode", mode).apply();
    }

    public void fetchPlaylist(final IptvModels.IptvSource source, final boolean forceRefresh, final ApiClient.Callback<List<IptvModels.IptvChannel>> cb) {
        if (source == null || source.url == null || source.url.trim().isEmpty()) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    cb.onError("请先添加 IPTV 直播源");
                }
            });
            return;
        }
        executor.execute(new Runnable() {
            @Override
            public void run() {
                String cacheKey = "cache_" + source.id;
                String cachedRaw = prefs.getString(cacheKey, "");
                final String srcUa = source.userAgent == null ? "" : source.userAgent.replace('\r', ' ').replace('\n', ' ').trim();
                final String srcRef = source.referer == null ? "" : source.referer.replace('\r', ' ').replace('\n', ' ').trim();
                if (!forceRefresh && !cachedRaw.isEmpty()) {
                    final List<IptvModels.IptvChannel> parsed = IptvParser.parse(cachedRaw, srcUa, srcRef, source.name);
                    if (!parsed.isEmpty()) {
                        mainHandler.post(new Runnable() {
                            @Override
                            public void run() {
                                cb.onSuccess(parsed);
                            }
                        });
                        return;
                    }
                }
                Response res = null;
                try {
                    String effectiveUa = srcUa.isEmpty()
                            ? "Mozilla/5.0 (Linux; Android 11; TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
                            : srcUa;
                    Request.Builder reqBuilder = new Request.Builder()
                            .url(source.url.trim())
                            .header("User-Agent", effectiveUa)
                            .get();
                    if (!srcRef.isEmpty()) {
                        reqBuilder.header("Referer", srcRef);
                    }
                    res = httpClient.newCall(reqBuilder.build()).execute();
                    if (!res.isSuccessful() || res.body() == null) {
                        throw new IllegalStateException("请求失败 (" + res.code() + ")");
                    }
                    String body = res.body().string();
                    final IptvParser.ParseResult parsedRes = IptvParser.parseWithMeta(body, srcUa, srcRef, source.name);
                    final List<IptvModels.IptvChannel> parsed = parsedRes.channels;
                    if (parsed.isEmpty()) {
                        throw new IllegalStateException("未解析到有效的直播频道");
                    }
                    SharedPreferences.Editor ed = prefs.edit().putString(cacheKey, body);
                    if (!parsedRes.epgUrl.isEmpty()) {
                        ed.putString("epg_playlist_" + source.id, parsedRes.epgUrl);
                    }
                    ed.apply();
                    mainHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            cb.onSuccess(parsed);
                        }
                    });
                } catch (final Exception e) {
                    if (!cachedRaw.isEmpty()) {
                        final List<IptvModels.IptvChannel> fallback = IptvParser.parse(cachedRaw, srcUa, srcRef, source.name);
                        if (!fallback.isEmpty()) {
                            mainHandler.post(new Runnable() {
                                @Override
                                public void run() {
                                    cb.onSuccess(fallback);
                                }
                            });
                            return;
                        }
                    }
                    mainHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            cb.onError(e.getMessage() == null ? "直播源加载失败" : e.getMessage());
                        }
                    });
                } finally {
                    if (res != null) {
                        try {
                            res.close();
                        } catch (Exception ignored) {
                        }
                    }
                }
            }
        });
    }

    public void fetchMergedPlaylists(final boolean forceRefresh, final ApiClient.Callback<List<IptvModels.IptvChannel>> cb) {
        final List<IptvModels.IptvSource> sources = getSources();
        if (sources.isEmpty()) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    cb.onError("请先添加 IPTV 直播源");
                }
            });
            return;
        }
        executor.execute(new Runnable() {
            @Override
            public void run() {
                List<List<IptvModels.IptvChannel>> lists = new ArrayList<List<IptvModels.IptvChannel>>();
                for (IptvModels.IptvSource src : sources) {
                    if (src == null || src.url == null || src.url.trim().isEmpty()) continue;
                    String cacheKey = "cache_" + src.id;
                    String cachedRaw = prefs.getString(cacheKey, "");
                    String srcUa = src.userAgent == null ? "" : src.userAgent.replace('\r', ' ').replace('\n', ' ').trim();
                    String srcRef = src.referer == null ? "" : src.referer.replace('\r', ' ').replace('\n', ' ').trim();
                    if (!forceRefresh && !cachedRaw.isEmpty()) {
                        List<IptvModels.IptvChannel> parsed = IptvParser.parse(cachedRaw, srcUa, srcRef, src.name);
                        if (!parsed.isEmpty()) {
                            lists.add(parsed);
                            continue;
                        }
                    }
                    Response res = null;
                    try {
                        String effectiveUa = srcUa.isEmpty()
                                ? "Mozilla/5.0 (Linux; Android 11; TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
                                : srcUa;
                        Request.Builder reqBuilder = new Request.Builder()
                                .url(src.url.trim())
                                .header("User-Agent", effectiveUa)
                                .get();
                        if (!srcRef.isEmpty()) {
                            reqBuilder.header("Referer", srcRef);
                        }
                        res = httpClient.newCall(reqBuilder.build()).execute();
                        if (res.isSuccessful() && res.body() != null) {
                            String body = res.body().string();
                            IptvParser.ParseResult parsedRes = IptvParser.parseWithMeta(body, srcUa, srcRef, src.name);
                            if (!parsedRes.channels.isEmpty()) {
                                SharedPreferences.Editor ed = prefs.edit().putString(cacheKey, body);
                                if (!parsedRes.epgUrl.isEmpty()) ed.putString("epg_playlist_" + src.id, parsedRes.epgUrl);
                                ed.apply();
                                lists.add(parsedRes.channels);
                                continue;
                            }
                        }
                    } catch (Exception ignored) {
                    } finally {
                        if (res != null) {
                            try { res.close(); } catch (Exception ignored) {}
                        }
                    }
                    if (!cachedRaw.isEmpty()) {
                        List<IptvModels.IptvChannel> fb = IptvParser.parse(cachedRaw, srcUa, srcRef, src.name);
                        if (!fb.isEmpty()) lists.add(fb);
                    }
                }
                final List<IptvModels.IptvChannel> merged = IptvParser.mergePlaylists(lists);
                mainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (merged.isEmpty()) cb.onError("未能从任何直播源解析到频道");
                        else cb.onSuccess(merged);
                    }
                });
            }
        });
    }
}
