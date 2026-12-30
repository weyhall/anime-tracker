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

    public static class CatchupConfig implements Serializable {
        public String type = "";
        public String source = "";
        public int days = 7;

        public boolean isSupported() {
            return type != null && !type.trim().isEmpty();
        }
    }

    private static String formatUtcPattern(long unixSec, String pattern) {
        java.text.SimpleDateFormat sdf = new java.text.SimpleDateFormat(pattern, java.util.Locale.US);
        sdf.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
        return sdf.format(new java.util.Date(unixSec * 1000L));
    }

    public static String buildCatchupUrl(String baseUrl, CatchupConfig cfg, long startSec, long endSec, long nowSec) {
        if (baseUrl == null || baseUrl.isEmpty() || cfg == null || !cfg.isSupported()) return "";
        long st = Math.max(0L, startSec);
        long en = Math.max(st + 60L, endSec);
        long dur = en - st;
        long now = Math.max(st, nowSec);
        long offset = Math.max(0L, now - st);
        String t = cfg.type.trim().toLowerCase(java.util.Locale.US);
        String src = cfg.source == null ? "" : cfg.source.trim();
        String applied = applyCatchupTemplate(src, st, en, dur, now, offset);
        if ("default".equals(t) && !applied.isEmpty()) {
            return applied;
        }
        if ("append".equals(t) && !applied.isEmpty()) {
            String low = applied.toLowerCase(java.util.Locale.US);
            if (low.startsWith("http://") || low.startsWith("https://")) return applied;
            if (applied.startsWith("?") || applied.startsWith("&")) {
                return baseUrl + (baseUrl.contains("?") ? "&" : "?") + applied.substring(1);
            }
            return baseUrl + applied;
        }
        if ("flussonic".equals(t) || "shift".equals(t)) {
            if (!applied.isEmpty()) return applied;
            String sep = baseUrl.contains("?") ? "&" : "?";
            return baseUrl + sep + "utc=" + st + "&lutc=" + now;
        }
        return applied;
    }

    private static String applyCatchupTemplate(String tpl, long st, long en, long dur, long now, long offset) {
        if (tpl == null || tpl.isEmpty()) return "";
        String out = tpl;
        java.util.regex.Matcher mb = java.util.regex.Pattern.compile("\\$\\{\\(b\\)([^}]+)\\}").matcher(out);
        StringBuffer sb = new StringBuffer();
        while (mb.find()) {
            String rep = formatUtcPattern(st, mb.group(1));
            mb.appendReplacement(sb, java.util.regex.Matcher.quoteReplacement(rep));
        }
        mb.appendTail(sb);
        out = sb.toString();

        java.util.regex.Matcher me = java.util.regex.Pattern.compile("\\$\\{\\(e\\)([^}]+)\\}").matcher(out);
        sb = new StringBuffer();
        while (me.find()) {
            String rep = formatUtcPattern(en, me.group(1));
            me.appendReplacement(sb, java.util.regex.Matcher.quoteReplacement(rep));
        }
        me.appendTail(sb);
        out = sb.toString();

        return out.replace("${start}", String.valueOf(st))
                .replace("${end}", String.valueOf(en))
                .replace("${timestamp}", String.valueOf(st))
                .replace("${duration}", String.valueOf(dur))
                .replace("${offset}", String.valueOf(offset))
                .replace("{utc}", String.valueOf(st))
                .replace("{utcend}", String.valueOf(en))
                .replace("{lutc}", String.valueOf(now))
                .replace("{duration}", String.valueOf(dur));
    }

    public static class IptvChannel implements Serializable {
        public String name = "";
        public String group = "默认频道";
        public String logo = "";
        public String tvgId = "";
        public List<String> urls = new ArrayList<>();
        public List<String> urlUserAgents = new ArrayList<>();
        public List<String> urlReferers = new ArrayList<>();
        public List<String> urlSourceNames = new ArrayList<>();
        public List<CatchupConfig> urlCatchups = new ArrayList<>();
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

        public String getSourceNameForLine(int idx) {
            if (idx >= 0 && idx < urlSourceNames.size()) {
                String v = urlSourceNames.get(idx);
                if (v != null) return v;
            }
            return "";
        }

        public CatchupConfig getCatchupForLine(int idx) {
            if (idx >= 0 && idx < urlCatchups.size()) {
                CatchupConfig c = urlCatchups.get(idx);
                if (c != null && c.isSupported()) return c;
            }
            for (CatchupConfig c : urlCatchups) {
                if (c != null && c.isSupported()) return c;
            }
            return null;
        }

        public boolean supportsCatchup() {
            for (CatchupConfig c : urlCatchups) {
                if (c != null && c.isSupported()) return true;
            }
            return false;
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

    public static List<EpgProgram> lookupPastPrograms(java.util.Map<String, List<EpgProgram>> epgMap, IptvChannel ch, int maxDays) {
        List<EpgProgram> out = new ArrayList<EpgProgram>();
        if (epgMap == null || epgMap.isEmpty() || ch == null) return out;
        List<EpgProgram> list = null;
        String k1 = normalizeEpgKey(ch.tvgId);
        if (!k1.isEmpty() && epgMap.containsKey(k1)) list = epgMap.get(k1);
        if (list == null || list.isEmpty()) {
            String k2 = normalizeEpgKey(ch.name);
            if (!k2.isEmpty() && epgMap.containsKey(k2)) list = epgMap.get(k2);
        }
        if (list == null || list.isEmpty()) return out;
        long now = System.currentTimeMillis() / 1000L;
        long minStart = now - Math.max(1, maxDays) * 86400L;
        for (EpgProgram p : list) {
            if (p != null && p.title != null && !p.title.isEmpty() && p.startSec >= minStart && p.startSec < now) {
                out.add(p);
            }
        }
        java.util.Collections.sort(out, new java.util.Comparator<EpgProgram>() {
            @Override
            public int compare(EpgProgram a, EpgProgram b) {
                if (b.startSec > a.startSec) return 1;
                if (b.startSec < a.startSec) return -1;
                return 0;
            }
        });
        return out;
    }

    public static class CustomGroupRule implements Serializable {
        public String group = "";
        public List<String> keywords = new ArrayList<String>();

        public CustomGroupRule() {
        }

        public CustomGroupRule(String group, List<String> keywords) {
            this.group = group == null ? "" : group.trim();
            if (keywords != null) this.keywords.addAll(keywords);
        }
    }

    public static class IptvChannelRules implements Serializable {
        public List<String> hideKeywords = new ArrayList<String>();
        public List<CustomGroupRule> customGroups = new ArrayList<CustomGroupRule>();
        public List<String> epgKeywords = new ArrayList<String>();

        public boolean isEmpty() {
            return (hideKeywords == null || hideKeywords.isEmpty())
                    && (customGroups == null || customGroups.isEmpty())
                    && (epgKeywords == null || epgKeywords.isEmpty());
        }

        public JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                org.json.JSONArray h = new org.json.JSONArray();
                if (hideKeywords != null) {
                    for (String s : hideKeywords) {
                        if (s != null && !s.trim().isEmpty()) h.put(s.trim());
                    }
                }
                org.json.JSONArray g = new org.json.JSONArray();
                if (customGroups != null) {
                    for (CustomGroupRule r : customGroups) {
                        if (r == null || r.group == null || r.group.trim().isEmpty()) continue;
                        org.json.JSONArray kws = new org.json.JSONArray();
                        if (r.keywords != null) {
                            for (String kw : r.keywords) {
                                if (kw != null && !kw.trim().isEmpty()) kws.put(kw.trim());
                            }
                        }
                        if (kws.length() == 0) continue;
                        JSONObject ro = new JSONObject();
                        ro.put("group", r.group.trim());
                        ro.put("keywords", kws);
                        g.put(ro);
                    }
                }
                org.json.JSONArray e = new org.json.JSONArray();
                if (epgKeywords != null) {
                    for (String s : epgKeywords) {
                        if (s != null && !s.trim().isEmpty()) e.put(s.trim());
                    }
                }
                o.put("hideKeywords", h);
                o.put("customGroups", g);
                o.put("epgKeywords", e);
            } catch (Exception ignored) {
            }
            return o;
        }

        public static IptvChannelRules fromJson(JSONObject o) {
            IptvChannelRules r = new IptvChannelRules();
            if (o == null) return r;
            org.json.JSONArray h = o.optJSONArray("hideKeywords");
            if (h != null) {
                for (int i = 0; i < h.length(); i++) {
                    String s = h.optString(i, "").trim();
                    if (!s.isEmpty()) r.hideKeywords.add(s);
                }
            }
            org.json.JSONArray g = o.optJSONArray("customGroups");
            if (g != null) {
                for (int i = 0; i < g.length(); i++) {
                    JSONObject ro = g.optJSONObject(i);
                    if (ro == null) continue;
                    String gn = ro.optString("group", "").trim();
                    org.json.JSONArray kws = ro.optJSONArray("keywords");
                    List<String> list = new ArrayList<String>();
                    if (kws != null) {
                        for (int j = 0; j < kws.length(); j++) {
                            String kw = kws.optString(j, "").trim();
                            if (!kw.isEmpty()) list.add(kw);
                        }
                    }
                    if (!gn.isEmpty() && !list.isEmpty()) {
                        r.customGroups.add(new CustomGroupRule(gn, list));
                    }
                }
            }
            org.json.JSONArray e = o.optJSONArray("epgKeywords");
            if (e != null) {
                for (int i = 0; i < e.length(); i++) {
                    String s = e.optString(i, "").trim();
                    if (!s.isEmpty()) r.epgKeywords.add(s);
                }
            }
            return r;
        }

        public static List<CustomGroupRule> parseCustomGroupsText(String text) {
            List<CustomGroupRule> out = new ArrayList<CustomGroupRule>();
            if (text == null || text.trim().isEmpty()) return out;
            String normalized = text.replace('；', '\n').replace(';', '\n');
            for (String rawLine : normalized.split("\\r?\\n")) {
                String line = rawLine.trim();
                int eq = line.indexOf('=');
                if (eq <= 0) continue;
                String group = line.substring(0, eq).trim();
                String rhs = line.substring(eq + 1);
                List<String> kws = new ArrayList<String>();
                for (String tok : rhs.split("[,，]")) {
                    String kw = tok.trim();
                    if (!kw.isEmpty()) kws.add(kw);
                }
                if (!group.isEmpty() && !kws.isEmpty()) {
                    out.add(new CustomGroupRule(group, kws));
                }
            }
            return out;
        }

        public String formatCustomGroupsText() {
            if (customGroups == null || customGroups.isEmpty()) return "";
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < customGroups.size(); i++) {
                CustomGroupRule r = customGroups.get(i);
                if (r == null || r.group == null || r.keywords == null || r.keywords.isEmpty()) continue;
                if (sb.length() > 0) sb.append('\n');
                sb.append(r.group).append('=');
                for (int j = 0; j < r.keywords.size(); j++) {
                    if (j > 0) sb.append(',');
                    sb.append(r.keywords.get(j));
                }
            }
            return sb.toString();
        }
    }

    public static class EpgHighlightItem implements Serializable {
        public final IptvChannel channel;
        public final EpgProgram program;
        public final boolean isFollowed;
        public final boolean isLive;

        public EpgHighlightItem(IptvChannel channel, EpgProgram program, boolean isFollowed, boolean isLive) {
            this.channel = channel;
            this.program = program;
            this.isFollowed = isFollowed;
            this.isLive = isLive;
        }
    }

    public static class XtreamUrls {
        public final String playlistUrl;
        public final String epgUrl;

        public XtreamUrls(String playlistUrl, String epgUrl) {
            this.playlistUrl = playlistUrl;
            this.epgUrl = epgUrl;
        }
    }

    public static class IptvLineHealth {
        private final java.util.Map<String, Integer> fails = new java.util.HashMap<String, Integer>();
        private final java.util.Map<String, Integer> lastOk = new java.util.HashMap<String, Integer>();

        public synchronized int bestLineIndex(String channelKey, List<String> urls, int fallback) {
            if (urls == null || urls.size() <= 1) return 0;
            Integer saved = lastOk.get(channelKey);
            if (saved != null && saved >= 0 && saved < urls.size()) {
                String su = urls.get(saved);
                Integer f = fails.get(su);
                if (f == null || f < 2) return saved;
            }
            int best = Math.max(0, Math.min(fallback, urls.size() - 1));
            int bestFail = Integer.MAX_VALUE;
            for (int i = 0; i < urls.size(); i++) {
                Integer f = fails.get(urls.get(i));
                int fv = f == null ? 0 : f;
                if (fv < bestFail) {
                    bestFail = fv;
                    best = i;
                }
            }
            return best;
        }

        public synchronized void recordSuccess(String channelKey, int lineIndex, String url) {
            if (url != null && !url.isEmpty()) fails.put(url, 0);
            if (channelKey != null && !channelKey.isEmpty()) lastOk.put(channelKey, lineIndex);
        }

        public synchronized void recordFailure(String url) {
            if (url == null || url.isEmpty()) return;
            Integer cur = fails.get(url);
            fails.put(url, Math.min(10, (cur == null ? 0 : cur) + 1));
        }
    }
}
