package com.weyhall.animetracker.tv;

import org.json.JSONObject;

import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;

public final class IptvModels {
    private IptvModels() {
    }

    public static class IptvSource implements Serializable {
        public String id = "";
        public String name = "";
        public String url = "";
        public String userAgent = "";
        public String referer = "";

        public JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id);
                o.put("name", name);
                o.put("url", url);
                o.put("userAgent", userAgent == null ? "" : userAgent);
                o.put("referer", referer == null ? "" : referer);
            } catch (Exception ignored) {
            }
            return o;
        }

        public static IptvSource fromJson(JSONObject o) {
            if (o == null) return null;
            IptvSource s = new IptvSource();
            s.id = o.optString("id", "");
            s.name = o.optString("name", "");
            s.url = o.optString("url", "");
            s.userAgent = o.optString("userAgent", "");
            s.referer = o.optString("referer", "");
            return (s.id.isEmpty() || s.url.isEmpty()) ? null : s;
        }
    }

    public static class IptvChannel implements Serializable {
        public String name = "";
        public String group = "默认频道";
        public String logo = "";
        public String tvgId = "";
        public List<String> urls = new ArrayList<>();
        public List<String> urlUserAgents = new ArrayList<>();
        public List<String> urlReferers = new ArrayList<>();
        public String userAgent = "";
        public String referer = "";

        public String getUserAgentForLine(int idx) {
            if (idx >= 0 && idx < urlUserAgents.size()) {
                String v = urlUserAgents.get(idx);
                if (v != null && !v.isEmpty()) return v;
            }
            return userAgent == null ? "" : userAgent;
        }

        public String getRefererForLine(int idx) {
            if (idx >= 0 && idx < urlReferers.size()) {
                String v = urlReferers.get(idx);
                if (v != null && !v.isEmpty()) return v;
            }
            return referer == null ? "" : referer;
        }

        public String favKey() {
            String g = group == null ? "" : group.trim();
            String n = name == null ? "" : name.trim().toLowerCase();
            return g + "|" + n;
        }
    }

    public static class EpgProgram implements Serializable {
        public String title = "";
        public long startSec = 0L;
        public long stopSec = 0L;

        public int progressPercent(long nowSec) {
            long span = stopSec - startSec;
            if (span <= 0) return 0;
            long pct = Math.round(((double) (nowSec - startSec) / (double) span) * 100.0);
            return (int) Math.max(0L, Math.min(100L, pct));
        }

        public static String formatTimeHM(long unixSec) {
            if (unixSec <= 0) return "";
            java.text.SimpleDateFormat sdf = new java.text.SimpleDateFormat("HH:mm", java.util.Locale.US);
            return sdf.format(new java.util.Date(unixSec * 1000L));
        }
    }

    public static class EpgNowNext {
        public final EpgProgram current;
        public final EpgProgram next;

        public EpgNowNext(EpgProgram current, EpgProgram next) {
            this.current = current;
            this.next = next;
        }
    }

    public static String normalizeEpgKey(String name) {
        if (name == null) return "";
        String s = name.toLowerCase(java.util.Locale.US)
                .replaceAll("[\\s\\-_·・()（）\\[\\]【】+]+", "")
                .replaceAll("(?i)hd$", "")
                .trim();
        return s;
    }

    public static EpgNowNext lookupEpg(java.util.Map<String, List<EpgProgram>> epgMap, IptvChannel ch) {
        if (epgMap == null || epgMap.isEmpty() || ch == null) return null;
        List<EpgProgram> list = null;
        String k1 = normalizeEpgKey(ch.tvgId);
        if (!k1.isEmpty() && epgMap.containsKey(k1)) {
            list = epgMap.get(k1);
        }
        if (list == null || list.isEmpty()) {
            String k2 = normalizeEpgKey(ch.name);
            if (!k2.isEmpty() && epgMap.containsKey(k2)) {
                list = epgMap.get(k2);
            }
        }
        if (list == null || list.isEmpty()) return null;
        long now = System.currentTimeMillis() / 1000L;
        for (int i = 0; i < list.size(); i++) {
            EpgProgram p = list.get(i);
            if (p != null && p.startSec <= now && now < p.stopSec) {
                EpgProgram next = (i + 1 < list.size()) ? list.get(i + 1) : null;
                return new EpgNowNext(p, next);
            }
        }
        return null;
    }
}
