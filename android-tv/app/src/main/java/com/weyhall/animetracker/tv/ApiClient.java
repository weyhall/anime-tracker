package com.weyhall.animetracker.tv;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import okhttp3.CacheControl;
import okhttp3.Call;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

public class ApiClient {
    public interface Callback<T> {
        void onSuccess(T result);
        void onError(String message);
    }

    public interface StreamSearchCallback {
        void onStart(int totalSources, boolean cached);
        void onBatch(List<Models.PlaySourceResult> batch, int completed, int total);
        void onProgress(int completed, int total);
        void onComplete(int total);
        void onError(String message);
    }

    private static final String PREF_NAME = "tv_api_prefs_v1";
    private static final String DEFAULT_BASE_URL = "https://tv.1007.us.ci";
    private static final MediaType JSON_MEDIA = MediaType.parse("application/json; charset=utf-8");

    private final SharedPreferences prefs;
    private final PersistentCookieJar cookieJar;
    private final OkHttpClient apiHttpClient;
    private final OkHttpClient playHttpClient;
    private final ExecutorService executor = Executors.newFixedThreadPool(4);
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    public ApiClient(Context context) {
        this.prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        this.cookieJar = new PersistentCookieJar(context);
        this.apiHttpClient = TlsHelper.createApiOkHttpClient(context, cookieJar);
        this.playHttpClient = TlsHelper.createPlaybackOkHttpClient(context);
    }

    public OkHttpClient getApiHttpClient() {
        return apiHttpClient;
    }

    public OkHttpClient getPlayHttpClient() {
        return playHttpClient;
    }

    public String getBaseUrl() {
        String u = prefs.getString("baseUrl", DEFAULT_BASE_URL);
        if (u == null || u.trim().isEmpty()) return DEFAULT_BASE_URL;
        u = u.trim();
        while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        return u;
    }

    public void setBaseUrl(String baseUrl) {
        String u = baseUrl == null ? "" : baseUrl.trim();
        while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        if (!u.isEmpty()) {
            prefs.edit().putString("baseUrl", u).apply();
        }
    }

    public String getSavedUsername() {
        return prefs.getString("username", "");
    }

    public boolean isLoggedInHint() {
        return !getSavedUsername().isEmpty();
    }

    public void clearSession() {
        cookieJar.clearCookies();
        prefs.edit().remove("username").remove("role").apply();
    }

    public String resolveImageUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return "";
        String u = rawUrl.trim();
        if (u.startsWith("http://")) u = "https://" + u.substring(7);
        String base = getBaseUrl();
        if (u.startsWith(base + "/api/img")) return u;
        if (u.startsWith("/")) return base + u;
        return base + "/api/img?u=" + encode(u);
    }

    private static String encode(String val) {
        try {
            return URLEncoder.encode(val == null ? "" : val, StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return val == null ? "" : val;
        }
    }

    private <T> void postSuccess(Callback<T> cb, T value) {
        if (cb == null) return;
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                cb.onSuccess(value);
            }
        });
    }

    private <T> void postError(Callback<T> cb, String message) {
        if (cb == null) return;
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                cb.onError(message == null ? "请求失败" : message);
            }
        });
    }

    private JSONObject executeJson(String method, String path, JSONObject body) throws Exception {
        Request.Builder rb = new Request.Builder()
                .url(getBaseUrl() + path)
                .header("Accept", "application/json");
        if ("POST".equals(method)) {
            rb.post(RequestBody.create(JSON_MEDIA, body != null ? body.toString() : "{}"));
        } else if ("PATCH".equals(method)) {
            rb.patch(RequestBody.create(JSON_MEDIA, body != null ? body.toString() : "{}"));
        } else if ("PUT".equals(method)) {
            rb.put(RequestBody.create(JSON_MEDIA, body != null ? body.toString() : "{}"));
        } else if ("DELETE".equals(method)) {
            if (body != null) {
                rb.delete(RequestBody.create(JSON_MEDIA, body.toString()));
            } else {
                rb.delete();
            }
        } else {
            if (path != null && (path.startsWith("/api/auth/")
                    || path.startsWith("/api/tv/push")
                    || path.startsWith("/api/play/progress")
                    || path.startsWith("/api/anime")
                    || path.startsWith("/api/iptv/sources")
                    || path.startsWith("/api/session"))) {
                rb.cacheControl(CacheControl.FORCE_NETWORK);
            }
            rb.get();
        }
        Response res = apiHttpClient.newCall(rb.build()).execute();
        try {
            String text = res.body() != null ? res.body().string() : "{}";
            JSONObject json = text.trim().startsWith("{") ? new JSONObject(text) : new JSONObject();
            if (!res.isSuccessful()) {
                if (res.code() == 401 && !"/api/login".equals(path)) {
                    clearSession();
                }
                String err = json.optString("error", "请求失败 (" + res.code() + ")");
                throw new IllegalStateException(err);
            }
            return json;
        } finally {
            res.close();
        }
    }

    public void login(final String serverUrl, final String username, final String password, final Callback<Models.UserInfo> cb) {
        if (serverUrl != null && !serverUrl.trim().isEmpty()) {
            setBaseUrl(serverUrl);
        }
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject body = new JSONObject();
                    body.put("username", username == null ? "" : username.trim());
                    body.put("password", password == null ? "" : password);
                    JSONObject res = executeJson("POST", "/api/login", body);
                    Models.UserInfo user = Models.UserInfo.fromJson(res.optJSONObject("user"));
                    if (user == null) throw new IllegalStateException("登录响应异常");
                    prefs.edit().putString("username", user.username).putString("role", user.role).apply();
                    postSuccess(cb, user);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void logout(final Callback<Boolean> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    executeJson("POST", "/api/logout", new JSONObject());
                } catch (Exception ignored) {
                }
                clearSession();
                postSuccess(cb, true);
            }
        });
    }

    public void fetchMyItems(final String mediaType, final Callback<List<Models.MediaItem>> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject res = executeJson("GET", "/api/anime", null);
                    JSONArray arr = res.optJSONArray("items");
                    List<Models.MediaItem> list = new ArrayList<>();
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject o = arr.optJSONObject(i);
                            if (o == null) continue;
                            Models.MediaItem m = Models.MediaItem.fromSavedJson(o);
                            if (mediaType == null || mediaType.isEmpty() || mediaType.equals(m.mediaType)) {
                                list.add(m);
                            }
                        }
                    }
                    postSuccess(cb, list);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void fetchDiscoverList(final String collection, final int start, final int count, final boolean refresh, final Callback<Models.DiscoverPage> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    String path = "/api/discover/list?collection=" + encode(collection)
                            + "&start=" + start + "&count=" + count + (refresh ? "&refresh=1" : "");
                    JSONObject res = executeJson("GET", path, null);
                    String mt = res.optString("mediaType", "anime");
                    JSONArray arr = res.optJSONArray("items");
                    Models.DiscoverPage page = new Models.DiscoverPage();
                    page.start = res.optInt("start", start);
                    page.count = res.optInt("count", count);
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject o = arr.optJSONObject(i);
                            if (o != null) page.items.add(Models.MediaItem.fromDiscoverJson(o, mt));
                        }
                    }
                    page.total = res.optInt("total", page.items.size());
                    postSuccess(cb, page);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void fetchDiscoverDetail(final String kind, final String discoverKey, final Callback<Models.MediaItem> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    String path = "/api/discover/detail?kind=" + encode(kind) + "&id=" + encode(discoverKey);
                    JSONObject res = executeJson("GET", path, null);
                    postSuccess(cb, Models.MediaItem.fromDiscoverJson(res, kind));
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void fetchSeries(final Models.MediaItem item, final Callback<List<Models.SeriesRelation>> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    String qs;
                    if (item.bgmId > 0) {
                        qs = "bgmId=" + item.bgmId + "&title=" + encode(item.title);
                    } else if (item.tmdbId > 0) {
                        String tt = (item.tmdbType != null && !item.tmdbType.isEmpty())
                                ? item.tmdbType
                                : ("movie".equals(item.mediaType) ? "movie" : "tv");
                        qs = "tmdbId=" + item.tmdbId + "&tmdbType=" + encode(tt) + "&title=" + encode(item.title);
                    } else if (("short".equals(item.mediaType) || "vod".equals(item.source))
                            && item.title != null && !item.title.isEmpty()) {
                        String dk = item.discoverKey();
                        qs = "mediaType=short&title=" + encode(item.title)
                                + (dk != null && !dk.isEmpty() ? "&sourceId=" + encode(dk) : "");
                    } else {
                        postSuccess(cb, new ArrayList<>());
                        return;
                    }
                    JSONObject res = executeJson("GET", "/api/series?" + qs, null);
                    JSONArray arr = res.optJSONArray("relations");
                    List<Models.SeriesRelation> out = new ArrayList<>();
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject o = arr.optJSONObject(i);
                            if (o == null) continue;
                            Models.SeriesRelation sr = new Models.SeriesRelation();
                            sr.isSeason = o.optBoolean("isSeason", false);
                            sr.id = o.optLong("id", 0L);
                            sr.tmdbId = o.optLong("tmdbId", 0L);
                            sr.tmdbType = o.optString("tmdbType", "");
                            sr.source = o.optString("source", "bgm");
                            sr.sourceId = o.optString("sourceId", "");
                            sr.sourceName = o.optString("sourceName", "");
                            sr.title = o.optString("title", "");
                            sr.originalTitle = o.optString("originalTitle", "");
                            sr.cover = o.optString("cover", "");
                            sr.subjectType = o.optInt("subjectType", 0);
                            sr.relation = o.optString("relation", "");
                            if (!o.isNull("score")) sr.score = o.optDouble("score");
                            sr.airDate = o.optString("airDate", "");
                            sr.eps = o.optInt("eps", 0);
                            sr.seasonNumber = o.optInt("seasonNumber", 0);
                            sr.seasonLabel = o.optString("seasonLabel", "");
                            sr.isCurrent = o.optBoolean("isCurrent", false);
                            sr.remarks = o.optString("remarks", "");
                            sr.summary = o.optString("summary", "");
                            sr.studio = o.optString("studio", "");
                            sr.directors = o.optString("directors", "");
                            sr.actors = o.optString("actors", "");
                            out.add(sr);
                        }
                    }
                    postSuccess(cb, out);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void fetchCalendar(final Callback<Models.CalendarPayload> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject res = executeJson("GET", "/api/calendar", null);
                    Models.CalendarPayload payload = new Models.CalendarPayload();
                    payload.todayWeekday = res.optInt("todayWeekday", 1);
                    JSONArray days = res.optJSONArray("weekdays");
                    if (days != null) {
                        for (int i = 0; i < days.length(); i++) {
                            JSONObject d = days.optJSONObject(i);
                            if (d == null) continue;
                            Models.CalendarDay cd = new Models.CalendarDay();
                            cd.weekday = d.optInt("weekday", i + 1);
                            cd.label = d.optString("label", "");
                            JSONArray items = d.optJSONArray("items");
                            if (items != null) {
                                for (int j = 0; j < items.length(); j++) {
                                    JSONObject it = items.optJSONObject(j);
                                    if (it != null) cd.items.add(Models.MediaItem.fromDiscoverJson(it, "anime"));
                                }
                            }
                            payload.weekdays.add(cd);
                        }
                    }
                    JSONArray tmdbArr = res.optJSONArray("upcomingTmdb");
                    if (tmdbArr != null) {
                        for (int i = 0; i < tmdbArr.length(); i++) {
                            JSONObject t = tmdbArr.optJSONObject(i);
                            if (t == null) continue;
                            Models.MediaItem m = new Models.MediaItem();
                            m.isSaved = true;
                            m.id = t.optString("itemId", "");
                            m.myItemId = m.id;
                            m.inMyList = true;
                            m.source = "tmdb";
                            m.tmdbId = t.optLong("tmdbId", 0L);
                            m.tmdbType = "tv";
                            m.mediaType = t.optString("mediaType", "anime");
                            m.title = t.optString("title", "");
                            m.cover = t.optString("cover", "");
                            m.watched = t.optInt("watched", 0);
                            m.total = t.optInt("total", 0);
                            m.airDate = t.optString("nextAirDate", "");
                            int ns = t.optInt("nextSeason", 1);
                            int ne = t.optInt("nextEpisode", 1);
                            String epTag = String.format("S%02dE%02d", ns, ne);
                            String epName = t.optString("nextName", "");
                            m.scheduleText = m.airDate + " · " + epTag + (epName.isEmpty() ? "" : " " + epName);
                            m.myStatus = epTag;
                            payload.upcomingTmdb.add(m);
                        }
                    }
                    postSuccess(cb, payload);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void searchMedia(final String keyword, final String mediaType, final Callback<List<Models.MediaItem>> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    String path = "/api/bgm/search?q=" + encode(keyword) + "&mediaType=" + encode(mediaType);
                    JSONObject res = executeJson("GET", path, null);
                    JSONArray arr = res.optJSONArray("results");
                    List<Models.MediaItem> list = new ArrayList<>();
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject o = arr.optJSONObject(i);
                            if (o != null) list.add(Models.MediaItem.fromDiscoverJson(o, mediaType));
                        }
                    }
                    postSuccess(cb, list);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void updateSavedItem(final String id, final JSONObject patch, final Callback<Models.MediaItem> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject res = executeJson("PATCH", "/api/anime/" + encode(id), patch);
                    postSuccess(cb, Models.MediaItem.fromSavedJson(res.getJSONObject("item")));
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void collectItem(final Models.MediaItem base, final String status, final Callback<Models.MediaItem> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject body = new JSONObject();
                    body.put("mediaType", base.mediaType);
                    body.put("title", base.title);
                    body.put("originalTitle", base.originalTitle);
                    body.put("status", status);
                    body.put("watched", 0);
                    body.put("total", base.total > 0 ? base.total : ("movie".equals(base.mediaType) ? 1 : 12));
                    body.put("cover", base.cover);
                    body.put("airDate", base.airDate);
                    body.put("studio", base.studio);
                    body.put("directors", base.directors);
                    body.put("actors", base.actors);
                    body.put("summary", base.summary);
                    if (base.bgmId > 0) body.put("bgmId", base.bgmId);
                    if (base.tmdbId > 0) {
                        body.put("tmdbId", base.tmdbId);
                        body.put("tmdbType", base.tmdbType.isEmpty() ? ("movie".equals(base.mediaType) ? "movie" : "tv") : base.tmdbType);
                    }
                    if (base.score != null) {
                        body.put("tmdb".equals(base.source) ? "tmdbScore" : "bgmScore", base.score);
                    }
                    JSONObject res = executeJson("POST", "/api/anime", body);
                    postSuccess(cb, Models.MediaItem.fromSavedJson(res.getJSONObject("item")));
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void searchPlaySources(final String kw, final Callback<List<Models.PlaySourceResult>> cb) {
        searchPlaySources(kw, null, false, cb);
    }

    public void searchPlaySources(final String kw, final String mediaType, final boolean refresh, final Callback<List<Models.PlaySourceResult>> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    StringBuilder path = new StringBuilder("/api/play/search?kw=").append(encode(kw));
                    if (mediaType != null && !mediaType.trim().isEmpty()) {
                        path.append("&mediaType=").append(encode(mediaType.trim()));
                    }
                    if (refresh) {
                        path.append("&refresh=1");
                    }
                    JSONObject res = executeJson("GET", path.toString(), null);
                    JSONArray arr = res.optJSONArray("results");
                    List<Models.PlaySourceResult> out = new ArrayList<>();
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject o = arr.optJSONObject(i);
                            if (o == null) continue;
                            Models.PlaySourceResult sr = Models.PlaySourceResult.fromJson(o);
                            if (!sr.episodes.isEmpty()) out.add(sr);
                        }
                    }
                    postSuccess(cb, out);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public Call searchPlaySourcesStream(final String kw, final String mediaType, final boolean refresh, final StreamSearchCallback cb) {
        StringBuilder path = new StringBuilder("/api/play/search-stream?kw=").append(encode(kw));
        if (mediaType != null && !mediaType.trim().isEmpty()) {
            path.append("&mediaType=").append(encode(mediaType.trim()));
        }
        if (refresh) {
            path.append("&refresh=1");
        }
        Request req = new Request.Builder()
                .url(getBaseUrl() + path.toString())
                .header("Accept", "text/event-stream")
                .get()
                .build();
        final Call call = apiHttpClient.newCall(req);
        executor.execute(new Runnable() {
            @Override
            public void run() {
                Response res = null;
                boolean completedSent = false;
                int lastTotal = 0;
                try {
                    res = call.execute();
                    if (!res.isSuccessful()) {
                        String text = res.body() != null ? res.body().string() : "{}";
                        JSONObject json = text.trim().startsWith("{") ? new JSONObject(text) : new JSONObject();
                        if (res.code() == 401) {
                            clearSession();
                        }
                        final String errMsg = json.optString("error", "搜源失败 (" + res.code() + ")");
                        if (cb != null && !call.isCanceled()) {
                            mainHandler.post(new Runnable() {
                                @Override
                                public void run() {
                                    cb.onError(errMsg);
                                }
                            });
                        }
                        return;
                    }
                    String ct = res.header("Content-Type", "");
                    if (res.body() == null) {
                        throw new IllegalStateException("空响应体");
                    }
                    if (ct == null || !ct.toLowerCase().contains("text/event-stream")) {
                        String text = res.body().string();
                        JSONObject json = text.trim().startsWith("{") ? new JSONObject(text) : new JSONObject();
                        final List<Models.PlaySourceResult> out = parseSourceArray(json.optJSONArray("results"), 0);
                        if (cb != null && !call.isCanceled()) {
                            mainHandler.post(new Runnable() {
                                @Override
                                public void run() {
                                    cb.onStart(1, false);
                                    if (!out.isEmpty()) cb.onBatch(out, 1, 1);
                                    cb.onComplete(1);
                                }
                            });
                        }
                        return;
                    }

                    BufferedReader reader = new BufferedReader(
                            new InputStreamReader(res.body().byteStream(), StandardCharsets.UTF_8));
                    String line;
                    while ((line = reader.readLine()) != null) {
                        if (call.isCanceled()) break;
                        if (!line.startsWith("data:")) continue;
                        String raw = line.substring(5).trim();
                        if (raw.isEmpty()) continue;
                        try {
                            JSONObject msg = new JSONObject(raw);
                            String type = msg.optString("type", "");
                            if ("start".equals(type)) {
                                final int total = msg.optInt("totalSources", 0);
                                final boolean cached = msg.optBoolean("cached", false);
                                lastTotal = total;
                                if (cb != null) {
                                    mainHandler.post(new Runnable() {
                                        @Override
                                        public void run() {
                                            cb.onStart(total, cached);
                                        }
                                    });
                                }
                            } else if ("batch".equals(type) || "bns".equals(type)) {
                                final int completed = msg.optInt("completedSources", 0);
                                final int total = msg.optInt("totalSources", lastTotal);
                                final int evLatency = msg.optInt("latency", 0);
                                if (total > 0) lastTotal = total;
                                final List<Models.PlaySourceResult> batch = parseSourceArray(msg.optJSONArray("results"), evLatency);
                                if (cb != null) {
                                    mainHandler.post(new Runnable() {
                                        @Override
                                        public void run() {
                                            cb.onBatch(batch, completed, total);
                                        }
                                    });
                                }
                            } else if ("progress".equals(type)) {
                                final int completed = msg.optInt("completedSources", 0);
                                final int total = msg.optInt("totalSources", lastTotal);
                                if (total > 0) lastTotal = total;
                                if (cb != null) {
                                    mainHandler.post(new Runnable() {
                                        @Override
                                        public void run() {
                                            cb.onProgress(completed, total);
                                        }
                                    });
                                }
                            } else if ("complete".equals(type)) {
                                completedSent = true;
                                final int total = msg.optInt("totalSources", lastTotal);
                                if (cb != null) {
                                    mainHandler.post(new Runnable() {
                                        @Override
                                        public void run() {
                                            cb.onComplete(total);
                                        }
                                    });
                                }
                                break;
                            } else if ("error".equals(type)) {
                                completedSent = true;
                                final String errMsg = msg.optString("message", "流式搜源失败");
                                if (cb != null) {
                                    mainHandler.post(new Runnable() {
                                        @Override
                                        public void run() {
                                            cb.onError(errMsg);
                                        }
                                    });
                                }
                                break;
                            }
                        } catch (Exception ignored) {
                        }
                    }
                    if (!completedSent && !call.isCanceled() && cb != null) {
                        final int finTotal = lastTotal;
                        mainHandler.post(new Runnable() {
                            @Override
                            public void run() {
                                cb.onComplete(finTotal);
                            }
                        });
                    }
                } catch (Exception e) {
                    if (!call.isCanceled() && cb != null) {
                        final String msg = e.getMessage() == null ? "搜源连接异常" : e.getMessage();
                        mainHandler.post(new Runnable() {
                            @Override
                            public void run() {
                                cb.onError(msg);
                            }
                        });
                    }
                } finally {
                    if (res != null) res.close();
                }
            }
        });
        return call;
    }

    private static List<Models.PlaySourceResult> parseSourceArray(JSONArray arr, int fallbackLatency) {
        List<Models.PlaySourceResult> out = new ArrayList<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                Models.PlaySourceResult sr = Models.PlaySourceResult.fromJson(o);
                if (sr.latencyMs <= 0 && fallbackLatency > 0) sr.latencyMs = fallbackLatency;
                if (!sr.episodes.isEmpty()) out.add(sr);
            }
        }
        return out;
    }

    public void fetchPlayProgress(final String progressKey, final Callback<Models.PlayProgress> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject res = executeJson("GET", "/api/play/progress", null);
                    JSONObject map = res.optJSONObject("items");
                    if (map == null || progressKey == null || progressKey.isEmpty()) {
                        postSuccess(cb, null);
                        return;
                    }
                    JSONObject hit = map.optJSONObject(progressKey);
                    if (hit == null) {
                        Iterator<String> keys = map.keys();
                        while (keys.hasNext()) {
                            String k = keys.next();
                            if (k.equals(progressKey)) {
                                hit = map.optJSONObject(k);
                                break;
                            }
                        }
                    }
                    postSuccess(cb, Models.PlayProgress.fromJson(hit));
                } catch (Exception e) {
                    postSuccess(cb, null);
                }
            }
        });
    }

    public void fetchAllPlayProgress(final Callback<List<Models.PlayProgress>> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject res = executeJson("GET", "/api/play/progress", null);
                    JSONObject map = res.optJSONObject("items");
                    List<Models.PlayProgress> list = new ArrayList<>();
                    if (map != null) {
                        Iterator<String> keys = map.keys();
                        while (keys.hasNext()) {
                            String k = keys.next();
                            JSONObject obj = map.optJSONObject(k);
                            Models.PlayProgress p = Models.PlayProgress.fromJson(obj);
                            if (p != null) {
                                if (p.key == null || p.key.isEmpty()) p.key = k;
                                if (p.title != null && !p.title.isEmpty()) {
                                    list.add(p);
                                }
                            }
                        }
                    }
                    Collections.sort(list, new Comparator<Models.PlayProgress>() {
                        @Override
                        public int compare(Models.PlayProgress a, Models.PlayProgress b) {
                            String ta = a.updatedAt == null ? "" : a.updatedAt;
                            String tb = b.updatedAt == null ? "" : b.updatedAt;
                            return tb.compareTo(ta);
                        }
                    });
                    postSuccess(cb, list);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void deletePlayProgress(final String key, final Callback<Boolean> cb) {
        if (key == null || key.trim().isEmpty()) {
            postSuccess(cb, false);
            return;
        }
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    executeJson("DELETE", "/api/play/progress?key=" + encode(key.trim()), null);
                    postSuccess(cb, true);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void savePlayProgress(final Models.PlayProgress progress) {
        savePlayProgress(progress, null);
    }

    public void savePlayProgress(final Models.PlayProgress progress, final Callback<Boolean> cb) {
        if (progress == null || progress.key == null || progress.key.isEmpty()) return;
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject body = new JSONObject();
                    body.put("key", progress.key);
                    String title = (progress.title != null && !progress.title.isEmpty())
                            ? progress.title
                            : (progress.sourceTitle != null && !progress.sourceTitle.isEmpty() ? progress.sourceTitle : progress.key);
                    body.put("title", title);
                    body.put("mediaType", (progress.mediaType != null && !progress.mediaType.isEmpty()) ? progress.mediaType : "anime");
                    if (progress.cover != null && !progress.cover.isEmpty()) body.put("cover", progress.cover);
                    body.put("source", progress.source == null ? "" : progress.source);
                    if (progress.sourceName != null && !progress.sourceName.isEmpty()) body.put("sourceName", progress.sourceName);
                    body.put("sourceTitle", progress.sourceTitle == null ? title : progress.sourceTitle);
                    if (progress.sourceId != null && !progress.sourceId.isEmpty()) body.put("sourceId", progress.sourceId);
                    if (progress.bgmId > 0) body.put("bgmId", progress.bgmId);
                    if (progress.tmdbId > 0) {
                        body.put("tmdbId", progress.tmdbId);
                        if (progress.tmdbType != null && !progress.tmdbType.isEmpty()) {
                            body.put("tmdbType", progress.tmdbType);
                        }
                    }
                    if (progress.total > 0) body.put("total", progress.total);
                    body.put("epIndex", progress.epIndex);
                    body.put("epLabel", progress.epLabel == null ? "" : progress.epLabel);
                    body.put("position", progress.position);
                    body.put("duration", progress.duration);
                    if (progress.watchedEps != null && !progress.watchedEps.isEmpty()) {
                        JSONArray we = new JSONArray();
                        for (Integer n : progress.watchedEps) {
                            if (n != null && n > 0 && n <= 9999) we.put(n);
                        }
                        body.put("watchedEps", we);
                    }
                    if (progress.skipIntro != null) {
                        body.put("skipIntro", Math.max(0, Math.min(600, progress.skipIntro)));
                    }
                    if (progress.skipOutro != null) {
                        body.put("skipOutro", Math.max(0, Math.min(600, progress.skipOutro)));
                    }
                    executeJson("PUT", "/api/play/progress", body);
                    postSuccess(cb, true);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void requestDevicePairCode(final String serverUrl, final Callback<Models.DevicePairCode> cb) {
        if (serverUrl != null && !serverUrl.trim().isEmpty()) {
            setBaseUrl(serverUrl);
        }
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject res = executeJson("POST", "/api/auth/device-code", new JSONObject());
                    Models.DevicePairCode code = Models.DevicePairCode.fromJson(res);
                    if (code == null) throw new IllegalStateException("生成配对码失败");
                    postSuccess(cb, code);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void pollDevicePairCode(final String serverUrl, final String token, final Callback<Models.UserInfo> cb) {
        if (serverUrl != null && !serverUrl.trim().isEmpty()) {
            setBaseUrl(serverUrl);
        }
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject res = executeJson("GET", "/api/auth/device-poll?token=" + encode(token), null);
                    String status = res.optString("status", "pending");
                    if ("approved".equals(status)) {
                        Models.UserInfo user = Models.UserInfo.fromJson(res.optJSONObject("user"));
                        if (user == null) throw new IllegalStateException("登录响应异常");
                        prefs.edit().putString("username", user.username).putString("role", user.role).apply();
                        postSuccess(cb, user);
                    } else if ("expired".equals(status)) {
                        postError(cb, "配对码已过期");
                    } else {
                        postSuccess(cb, null);
                    }
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void pollTvPush(final String sinceId, final Callback<Models.TvPushPayload> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    String path = "/api/tv/push" + (sinceId != null && !sinceId.isEmpty() ? "?sinceId=" + encode(sinceId) : "");
                    JSONObject res = executeJson("GET", path, null);
                    Models.TvPushPayload push = Models.TvPushPayload.fromJson(res.optJSONObject("push"));
                    postSuccess(cb, push);
                } catch (Exception ignored) {
                    postSuccess(cb, null);
                }
            }
        });
    }

    public void fetchDanmaku(final String kw, final int epNum, final String epLabel, final Callback<List<Models.DanmakuComment>> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    String path = "/api/danmaku?kw=" + encode(kw)
                            + "&ep=" + Math.max(0, epNum)
                            + "&epLabel=" + encode(epLabel == null ? "" : epLabel);
                    JSONObject res = executeJson("GET", path, null);
                    JSONArray arr = res.optJSONArray("comments");
                    List<Models.DanmakuComment> out = new ArrayList<>();
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            Models.DanmakuComment c = Models.DanmakuComment.fromJson(arr.optJSONObject(i), i);
                            if (c != null) out.add(c);
                        }
                    }
                    postSuccess(cb, out);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void fetchSkipTimes(
            final long tmdbId,
            final String mediaType,
            final int season,
            final int episode,
            final Callback<List<Models.SkipSegment>> cb
    ) {
        if (tmdbId <= 0L || !isLoggedInHint()) {
            postSuccess(cb, new ArrayList<Models.SkipSegment>());
            return;
        }
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    String mType = "movie".equalsIgnoreCase(mediaType) ? "movie" : "tv";
                    String path = "/api/skip-times?tmdbId=" + tmdbId
                            + "&tmdbType=" + mType
                            + "&season=" + Math.max(0, season)
                            + "&episode=" + Math.max(0, episode);
                    JSONObject res = executeJson("GET", path, null);
                    List<Models.SkipSegment> out = new ArrayList<Models.SkipSegment>();
                    JSONArray arr = res != null ? res.optJSONArray("segments") : null;
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            Models.SkipSegment seg = Models.SkipSegment.fromJson(arr.optJSONObject(i));
                            if (seg != null) out.add(seg);
                        }
                    }
                    postSuccess(cb, out);
                } catch (Exception e) {
                    postSuccess(cb, new ArrayList<Models.SkipSegment>());
                }
            }
        });
    }

    public void fetchIptvEpg(final String epgUrl, final Callback<Map<String, List<IptvModels.EpgProgram>>> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    String path = "/api/iptv/epg";
                    if (epgUrl != null && !epgUrl.trim().isEmpty()) {
                        path += "?url=" + encode(epgUrl.trim());
                    }
                    JSONObject res = executeJson("GET", path, null);
                    JSONObject chObj = res.optJSONObject("channels");
                    Map<String, List<IptvModels.EpgProgram>> map = new HashMap<>();
                    if (chObj != null) {
                        Iterator<String> keys = chObj.keys();
                        while (keys.hasNext()) {
                            String k = keys.next();
                            JSONArray arr = chObj.optJSONArray(k);
                            if (arr == null) continue;
                            List<IptvModels.EpgProgram> progs = new ArrayList<>();
                            for (int i = 0; i < arr.length(); i++) {
                                JSONObject po = arr.optJSONObject(i);
                                if (po == null) continue;
                                IptvModels.EpgProgram ep = new IptvModels.EpgProgram();
                                ep.title = po.optString("title", po.optString("t", ""));
                                ep.startSec = po.optLong("start", po.optLong("s", 0L));
                                ep.stopSec = po.optLong("stop", po.optLong("e", 0L));
                                if (!ep.title.isEmpty() && ep.stopSec > ep.startSec) {
                                    progs.add(ep);
                                }
                            }
                            if (!progs.isEmpty()) {
                                map.put(k, progs);
                            }
                        }
                    }
                    postSuccess(cb, map);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void saveIptvEpgUrl(final String epgUrl, final Callback<IptvStore.CloudIptvPayload> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject body = new JSONObject();
                    body.put("epgUrl", epgUrl == null ? "" : epgUrl.trim());
                    JSONObject res = executeJson("PUT", "/api/iptv/sources", body);
                    postSuccess(cb, parseCloudIptvPayload(res));
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void checkHealth(final String serverUrl, final Callback<String> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                Response res = null;
                try {
                    String base = serverUrl == null || serverUrl.trim().isEmpty() ? getBaseUrl() : serverUrl.trim();
                    while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
                    long t0 = System.currentTimeMillis();
                    Request req = new Request.Builder()
                            .url(base + "/api/health")
                            .header("Accept", "application/json")
                            .get()
                            .build();
                    res = apiHttpClient.newCall(req).execute();
                    long ms = System.currentTimeMillis() - t0;
                    String bodyStr = res.body() != null ? res.body().string() : "{}";
                    if (!res.isSuccessful()) {
                        throw new IllegalStateException("HTTP " + res.code());
                    }
                    JSONObject json = bodyStr.trim().startsWith("{") ? new JSONObject(bodyStr) : new JSONObject();
                    String storage = json.optString("storage", "d1").toUpperCase();
                    boolean r2 = json.optBoolean("posterR2Bound", false);
                    postSuccess(cb, "连接正常 · " + ms + "ms · 存储 " + storage + " · " + (r2 ? "R2已挂载" : "R2未挂载"));
                } catch (Exception e) {
                    postError(cb, e.getMessage() == null ? "连接失败" : e.getMessage());
                } finally {
                    if (res != null) {
                        try { res.close(); } catch (Exception ignored) {}
                    }
                }
            }
        });
    }

    public void changePassword(final String currentPassword, final String newPassword, final Callback<Boolean> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject body = new JSONObject();
                    body.put("currentPassword", currentPassword == null ? "" : currentPassword);
                    body.put("newPassword", newPassword == null ? "" : newPassword);
                    executeJson("POST", "/api/account/password", body);
                    postSuccess(cb, true);
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    private static IptvStore.CloudIptvPayload parseCloudIptvPayload(JSONObject res) {
        IptvStore.CloudIptvPayload out = new IptvStore.CloudIptvPayload();
        if (res == null) return out;
        out.activeId = res.optString("activeId", "");
        out.epgUrl = res.optString("epgUrl", "");
        JSONArray arr = res.optJSONArray("sources");
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                IptvModels.IptvSource s = IptvModels.IptvSource.fromJson(arr.optJSONObject(i));
                if (s != null) out.sources.add(s);
            }
        }
        out.rules = IptvModels.IptvChannelRules.fromJson(res);
        return out;
    }

    public void fetchIptvSources(final Callback<IptvStore.CloudIptvPayload> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject res = executeJson("GET", "/api/iptv/sources", null);
                    postSuccess(cb, parseCloudIptvPayload(res));
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void saveIptvSource(final String id, final String name, final String url, final Callback<IptvStore.CloudIptvPayload> cb) {
        saveIptvSource(id, name, url, "", "", cb);
    }

    public void saveIptvSource(
            final String id,
            final String name,
            final String url,
            final String userAgent,
            final String referer,
            final Callback<IptvStore.CloudIptvPayload> cb
    ) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject body = new JSONObject();
                    if (id != null && !id.isEmpty()) body.put("id", id);
                    body.put("name", name == null ? "" : name);
                    body.put("url", url == null ? "" : url);
                    body.put("userAgent", userAgent == null ? "" : userAgent);
                    body.put("referer", referer == null ? "" : referer);
                    JSONObject res = executeJson("POST", "/api/iptv/sources", body);
                    postSuccess(cb, parseCloudIptvPayload(res));
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void syncIptvSources(
            final List<IptvModels.IptvSource> sources,
            final String activeId,
            final boolean merge,
            final Callback<IptvStore.CloudIptvPayload> cb
    ) {
        syncIptvSources(sources, activeId, merge, null, null, cb);
    }

    public void syncIptvSources(
            final List<IptvModels.IptvSource> sources,
            final String activeId,
            final boolean merge,
            final String epgUrl,
            final IptvModels.IptvChannelRules rules,
            final Callback<IptvStore.CloudIptvPayload> cb
    ) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject body = new JSONObject();
                    JSONArray arr = new JSONArray();
                    if (sources != null) {
                        for (IptvModels.IptvSource s : sources) {
                            if (s != null) arr.put(s.toJson());
                        }
                    }
                    body.put("sources", arr);
                    body.put("activeId", activeId == null ? "" : activeId);
                    body.put("merge", merge);
                    if (epgUrl != null) {
                        body.put("epgUrl", epgUrl);
                    }
                    if (rules != null) {
                        JSONObject rj = rules.toJson();
                        body.put("hideKeywords", rj.optJSONArray("hideKeywords"));
                        body.put("customGroups", rj.optJSONArray("customGroups"));
                        body.put("epgKeywords", rj.optJSONArray("epgKeywords"));
                    }
                    JSONObject res = executeJson("PUT", "/api/iptv/sources", body);
                    postSuccess(cb, parseCloudIptvPayload(res));
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }

    public void deleteIptvSource(final String id, final Callback<IptvStore.CloudIptvPayload> cb) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject res = executeJson("DELETE", "/api/iptv/sources/" + encode(id == null ? "" : id), null);
                    postSuccess(cb, parseCloudIptvPayload(res));
                } catch (Exception e) {
                    postError(cb, e.getMessage());
                }
            }
        });
    }
}
