package com.weyhall.animetracker.tv;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import okhttp3.Cookie;
import okhttp3.CookieJar;
import okhttp3.HttpUrl;

public class PersistentCookieJar implements CookieJar {
    private static final String PREF_NAME = "tv_cookies_v1";
    private final SharedPreferences prefs;
    private final ConcurrentHashMap<String, Cookie> cache = new ConcurrentHashMap<>();

    public PersistentCookieJar(Context context) {
        this.prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        loadAll();
    }

    private synchronized void loadAll() {
        String raw = prefs.getString("cookies", "[]");
        long now = System.currentTimeMillis();
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String name = o.optString("name", "");
                String value = o.optString("value", "");
                String domain = o.optString("domain", "");
                String path = o.optString("path", "/");
                long expiresAt = o.optLong("expiresAt", 0L);
                if (name.isEmpty() || domain.isEmpty()) continue;
                if (expiresAt > 0 && expiresAt < now) continue;
                Cookie.Builder b = new Cookie.Builder()
                        .name(name)
                        .value(value)
                        .path(path);
                if (o.optBoolean("hostOnly", false)) {
                    b.hostOnlyDomain(domain);
                } else {
                    b.domain(domain);
                }
                if (expiresAt > 0) b.expiresAt(expiresAt);
                if (o.optBoolean("secure", false)) b.secure();
                if (o.optBoolean("httpOnly", false)) b.httpOnly();
                Cookie c = b.build();
                cache.put(cookieKey(c), c);
            }
        } catch (Exception ignored) {
        }
    }

    private synchronized void persistAll() {
        long now = System.currentTimeMillis();
        JSONArray arr = new JSONArray();
        for (Map.Entry<String, Cookie> entry : cache.entrySet()) {
            Cookie c = entry.getValue();
            if (c.expiresAt() < now) {
                cache.remove(entry.getKey());
                continue;
            }
            if (!c.persistent()) continue;
            try {
                JSONObject o = new JSONObject();
                o.put("name", c.name());
                o.put("value", c.value());
                o.put("domain", c.domain());
                o.put("path", c.path());
                o.put("expiresAt", c.expiresAt());
                o.put("secure", c.secure());
                o.put("httpOnly", c.httpOnly());
                o.put("hostOnly", c.hostOnly());
                arr.put(o);
            } catch (Exception ignored) {
            }
        }
        prefs.edit().putString("cookies", arr.toString()).apply();
    }

    private static String cookieKey(Cookie c) {
        return c.domain() + "|" + c.path() + "|" + c.name();
    }

    @Override
    public synchronized void saveFromResponse(HttpUrl url, List<Cookie> cookies) {
        if (cookies == null) return;
        long now = System.currentTimeMillis();
        for (Cookie c : cookies) {
            String k = cookieKey(c);
            if (c.expiresAt() < now || c.value().isEmpty()) {
                cache.remove(k);
            } else {
                cache.put(k, c);
            }
        }
        persistAll();
    }

    @Override
    public synchronized List<Cookie> loadForRequest(HttpUrl url) {
        List<Cookie> matched = new ArrayList<>();
        long now = System.currentTimeMillis();
        for (Map.Entry<String, Cookie> entry : cache.entrySet()) {
            Cookie c = entry.getValue();
            if (c.expiresAt() < now) {
                cache.remove(entry.getKey());
            } else if (c.matches(url)) {
                matched.add(c);
            }
        }
        return matched;
    }

    public synchronized void clearCookies() {
        cache.clear();
        prefs.edit().remove("cookies").apply();
    }
}
