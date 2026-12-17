package com.weyhall.animetracker.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import java.net.URI;

public final class AppConfig {
    public static final String DEFAULT_SERVER_URL = "https://tv.1007.us.ci/";
    private static final String PREF_NAME = "yunzhong_mobile_prefs_v1";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String KEY_HAPTICS = "haptics_enabled";

    private AppConfig() {
    }

    public static String normalizeServerUrl(String raw) {
        String s = raw == null ? "" : raw.trim();
        if (s.isEmpty()) return DEFAULT_SERVER_URL;
        if (!s.contains("://")) {
            s = "https://" + s;
        }
        try {
            URI uri = new URI(s);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
            if (!"https".equals(scheme) && !"http".equals(scheme)) {
                return DEFAULT_SERVER_URL;
            }
            String host = uri.getHost();
            if (host == null || host.trim().isEmpty()) {
                return DEFAULT_SERVER_URL;
            }
            return uri.toString();
        } catch (Exception e) {
            return DEFAULT_SERVER_URL;
        }
    }

    public static String getServerUrl(Context context) {
        SharedPreferences sp = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        return normalizeServerUrl(sp.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL));
    }

    public static String setServerUrl(Context context, String rawUrl) {
        String normalized = normalizeServerUrl(rawUrl);
        context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_SERVER_URL, normalized)
                .apply();
        return normalized;
    }

    public static boolean isHapticsEnabled(Context context) {
        return context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
                .getBoolean(KEY_HAPTICS, true);
    }

    public static void setHapticsEnabled(Context context, boolean enabled) {
        context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_HAPTICS, enabled)
                .apply();
    }
}
