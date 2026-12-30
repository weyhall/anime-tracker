package com.weyhall.animetracker.tv;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class IptvParser {
    private static final Pattern ATTR_PATTERN = Pattern.compile("([a-zA-Z0-9_-]+)=\"([^\"]*)\"");

    private IptvParser() {
    }

    public static final class ParseResult {
        public final List<IptvModels.IptvChannel> channels;
        public final String epgUrl;

        public ParseResult(List<IptvModels.IptvChannel> channels, String epgUrl) {
            this.channels = channels;
            this.epgUrl = epgUrl == null ? "" : epgUrl;
        }
    }

    public static List<IptvModels.IptvChannel> parse(String rawContent) {
        return parseWithMeta(rawContent, "", "", "").channels;
    }

    public static List<IptvModels.IptvChannel> parse(String rawContent, String defaultUa, String defaultReferer) {
        return parseWithMeta(rawContent, defaultUa, defaultReferer, "").channels;
    }

    public static List<IptvModels.IptvChannel> parse(String rawContent, String defaultUa, String defaultReferer, String sourceName) {
        return parseWithMeta(rawContent, defaultUa, defaultReferer, sourceName).channels;
    }

    public static ParseResult parseWithMeta(String rawContent) {
        return parseWithMeta(rawContent, "", "", "");
    }

    public static ParseResult parseWithMeta(String rawContent, String defaultUa, String defaultReferer) {
        return parseWithMeta(rawContent, defaultUa, defaultReferer, "");
    }

    public static ParseResult parseWithMeta(String rawContent, String defaultUa, String defaultReferer, String sourceName) {
        if (rawContent == null || rawContent.trim().isEmpty()) {
            return new ParseResult(new ArrayList<IptvModels.IptvChannel>(), "");
        }
        String text = rawContent;
        if (text.startsWith("\uFEFF")) {
            text = text.substring(1);
        }
        String[] lines = text.split("\\r?\\n");
        Map<String, IptvModels.IptvChannel> merged = new LinkedHashMap<String, IptvModels.IptvChannel>();
        String[] epgHolder = new String[]{""};
        String cleanDefUa = cleanHeaderValue(defaultUa);
        String cleanDefRef = cleanHeaderValue(defaultReferer);
        String cleanSrc = sourceName == null ? "" : sourceName.trim();

        boolean hasExtM3u = false;
        for (int i = 0; i < Math.min(lines.length, 30); i++) {
            String t = lines[i].trim();
            if (t.startsWith("#EXTM3U") || t.startsWith("#EXTINF")) {
                hasExtM3u = true;
                break;
            }
        }

        if (hasExtM3u) {
            parseM3uLines(lines, merged, epgHolder, cleanDefUa, cleanDefRef, cleanSrc);
        } else {
            parseTxtLines(lines, merged, cleanDefUa, cleanDefRef, cleanSrc);
        }

        return new ParseResult(new ArrayList<IptvModels.IptvChannel>(merged.values()), epgHolder[0]);
    }

    private static String cleanHeaderValue(String raw) {
        if (raw == null) return "";
        return raw.replace('\r', ' ').replace('\n', ' ').trim();
    }

    private static String decodePercentSafe(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        try {
            return cleanHeaderValue(java.net.URLDecoder.decode(raw.replace("+", "%2B"), "UTF-8"));
        } catch (Exception ignored) {
            return cleanHeaderValue(raw);
        }
    }

    private static void parseHeaderPairs(String raw, String[] outUaRef) {
        if (raw == null || raw.isEmpty()) return;
        for (String kv : raw.split("&")) {
            int eq = kv.indexOf('=');
            if (eq <= 0) continue;
            String k = kv.substring(0, eq).trim().toLowerCase();
            String v = decodePercentSafe(kv.substring(eq + 1));
            if (v.isEmpty()) continue;
            if ("user-agent".equals(k) || "http-user-agent".equals(k)) {
                outUaRef[0] = v;
            } else if ("referer".equals(k) || "referrer".equals(k) || "http-referer".equals(k) || "http-referrer".equals(k)) {
                outUaRef[1] = v;
            }
        }
    }

    private static void parseM3uLines(
            String[] lines,
            Map<String, IptvModels.IptvChannel> merged,
            String[] epgHolder,
            String defaultUa,
            String defaultRef,
            String sourceName
    ) {
        String pendingTitle = "";
        String pendingGroup = "默认频道";
        String pendingLogo = "";
        String pendingTvgId = "";
        String pendingAttrUa = "";
        String pendingAttrRef = "";
        String pendingOptUa = "";
        String pendingOptRef = "";
        IptvModels.CatchupConfig pendingCatchup = null;

        for (String rawLine : lines) {
            if (rawLine == null) continue;
            String line = rawLine.trim();
            if (line.isEmpty()) continue;
            if (line.startsWith("#EXTM3U")) {
                if (epgHolder[0].isEmpty()) {
                    Matcher em = ATTR_PATTERN.matcher(line);
                    while (em.find()) {
                        String k = em.group(1).toLowerCase();
                        if ("url-tvg".equals(k) || "x-tvg-url".equals(k)) {
                            String v = em.group(2).trim();
                            int c = v.indexOf(',');
                            if (c > 0) v = v.substring(0, c).trim();
                            if (v.startsWith("http://") || v.startsWith("https://")) {
                                epgHolder[0] = v;
                                break;
                            }
                        }
                    }
                }
                continue;
            }

            if (line.startsWith("#EXTINF")) {
                pendingTitle = "";
                pendingGroup = "默认频道";
                pendingLogo = "";
                pendingTvgId = "";
                pendingAttrUa = "";
                pendingAttrRef = "";
                pendingOptUa = "";
                pendingOptRef = "";
                pendingCatchup = null;
                String cuType = "";
                String cuSrc = "";
                int cuDays = 7;

                int commaIdx = findExtinfComma(line);
                String attrsPart = commaIdx >= 0 ? line.substring(0, commaIdx) : line;
                if (commaIdx >= 0 && commaIdx + 1 < line.length()) {
                    pendingTitle = line.substring(commaIdx + 1).trim();
                }
                Matcher m = ATTR_PATTERN.matcher(attrsPart);
                String tvgName = "";
                while (m.find()) {
                    String k = m.group(1).toLowerCase();
                    String v = m.group(2).trim();
                    if ("group-title".equals(k) && !v.isEmpty()) {
                        pendingGroup = v;
                    } else if ("tvg-logo".equals(k) && !v.isEmpty()) {
                        pendingLogo = v;
                    } else if ("tvg-id".equals(k) && !v.isEmpty()) {
                        pendingTvgId = v;
                    } else if ("tvg-name".equals(k) && !v.isEmpty()) {
                        tvgName = v;
                    } else if (("http-user-agent".equals(k) || "user-agent".equals(k)) && !v.isEmpty()) {
                        pendingAttrUa = cleanHeaderValue(v);
                    } else if (("http-referrer".equals(k) || "http-referer".equals(k) || "referrer".equals(k) || "referer".equals(k)) && !v.isEmpty()) {
                        pendingAttrRef = cleanHeaderValue(v);
                    } else if ("catchup".equals(k) && !v.isEmpty()) {
                        cuType = v.toLowerCase();
                    } else if ("catchup-source".equals(k) && !v.isEmpty()) {
                        cuSrc = v;
                    } else if ("catchup-days".equals(k) && !v.isEmpty()) {
                        try {
                            cuDays = Math.max(1, Math.min(14, Integer.parseInt(v)));
                        } catch (Exception ignored) {
                        }
                    }
                }
                if (!cuType.isEmpty() || !cuSrc.isEmpty()) {
                    pendingCatchup = new IptvModels.CatchupConfig();
                    pendingCatchup.type = cuType.isEmpty() ? "default" : cuType;
                    pendingCatchup.source = cuSrc;
                    pendingCatchup.days = cuDays;
                }
                if (pendingTitle.isEmpty() && !tvgName.isEmpty()) {
                    pendingTitle = tvgName;
                }
                continue;
            }

            if (line.startsWith("#EXTGRP:")) {
                String grp = line.substring(8).trim();
                if (!grp.isEmpty()) pendingGroup = grp;
                continue;
            }

            if (line.startsWith("#EXTVLCOPT:")) {
                String opt = line.substring(11).trim();
                int eq = opt.indexOf('=');
                if (eq > 0) {
                    String ok = opt.substring(0, eq).trim().toLowerCase();
                    String ov = cleanHeaderValue(opt.substring(eq + 1));
                    if ("http-user-agent".equals(ok) || "user-agent".equals(ok)) pendingOptUa = ov;
                    else if ("http-referrer".equals(ok) || "http-referer".equals(ok) || "referer".equals(ok) || "referrer".equals(ok)) pendingOptRef = ov;
                }
                continue;
            }

            if (line.startsWith("#KODIPROP:")) {
                String prop = line.substring(10).trim();
                int eq = prop.indexOf('=');
                if (eq > 0) {
                    String pk = prop.substring(0, eq).trim().toLowerCase();
                    String pv = prop.substring(eq + 1).trim();
                    if ("inputstream.adaptive.stream_headers".equals(pk) && !pv.isEmpty()) {
                        String[] pair = new String[]{pendingOptUa, pendingOptRef};
                        parseHeaderPairs(pv, pair);
                        pendingOptUa = pair[0];
                        pendingOptRef = pair[1];
                    }
                }
                continue;
            }

            if (line.startsWith("#")) continue;

            if (isStreamUrl(line)) {
                String name = pendingTitle.isEmpty() ? extractFallbackName(line) : pendingTitle;
                String baseUa = !pendingOptUa.isEmpty() ? pendingOptUa : (!pendingAttrUa.isEmpty() ? pendingAttrUa : defaultUa);
                String baseRef = !pendingOptRef.isEmpty() ? pendingOptRef : (!pendingAttrRef.isEmpty() ? pendingAttrRef : defaultRef);
                addChannelUrl(merged, name, pendingGroup, pendingLogo, pendingTvgId, line, baseUa, baseRef, sourceName, pendingCatchup);
                pendingTitle = "";
                pendingTvgId = "";
                pendingAttrUa = "";
                pendingAttrRef = "";
                pendingOptUa = "";
                pendingOptRef = "";
                pendingCatchup = null;
            } else if (line.contains(",#genre#") || line.contains(",")) {
                parseTxtSingleLine(line, new String[]{pendingGroup}, merged, defaultUa, defaultRef, sourceName);
            }
        }
    }

    private static void parseTxtLines(
            String[] lines,
            Map<String, IptvModels.IptvChannel> merged,
            String defaultUa,
            String defaultRef,
            String sourceName
    ) {
        String[] currentGroup = new String[]{"默认频道"};
        for (String rawLine : lines) {
            if (rawLine == null) continue;
            String line = rawLine.trim();
            if (line.isEmpty() || line.startsWith("#")) continue;
            parseTxtSingleLine(line, currentGroup, merged, defaultUa, defaultRef, sourceName);
        }
    }

    private static void parseTxtSingleLine(
            String line,
            String[] currentGroup,
            Map<String, IptvModels.IptvChannel> merged,
            String defaultUa,
            String defaultRef,
            String sourceName
    ) {
        int commaIdx = line.indexOf(',');
        if (commaIdx <= 0) return;
        String left = line.substring(0, commaIdx).trim();
        String right = line.substring(commaIdx + 1).trim();
        if (right.equalsIgnoreCase("#genre#")) {
            if (!left.isEmpty()) currentGroup[0] = left;
            return;
        }
        if (left.isEmpty() || right.isEmpty()) return;
        String[] parts = right.split("#");
        for (String rawUrl : parts) {
            String u = rawUrl.trim();
            if (u.isEmpty()) continue;
            int pipeIdx = u.indexOf('|');
            if (pipeIdx > 0) {
                String urlOnly = u.substring(0, pipeIdx);
                String tail = u.substring(pipeIdx);
                int dollarIdx = urlOnly.indexOf('$');
                if (dollarIdx > 8 && dollarIdx + 1 < urlOnly.length() && urlOnly.charAt(dollarIdx + 1) != '{') {
                    u = urlOnly.substring(0, dollarIdx).trim() + tail;
                }
            } else {
                int dollarIdx = u.indexOf('$');
                if (dollarIdx > 8 && dollarIdx + 1 < u.length() && u.charAt(dollarIdx + 1) != '{') {
                    u = u.substring(0, dollarIdx).trim();
                }
            }
            if (isStreamUrl(u)) {
                addChannelUrl(merged, left, currentGroup[0], "", "", u, defaultUa, defaultRef, sourceName, null);
            }
        }
    }

    private static void addChannelUrl(
            Map<String, IptvModels.IptvChannel> merged,
            String name,
            String group,
            String logo,
            String tvgId,
            String rawStreamUrl,
            String ua,
            String referer,
            String sourceName,
            IptvModels.CatchupConfig catchup
    ) {
        String cleanUrl = rawStreamUrl.trim();
        String[] uaRef = new String[]{cleanHeaderValue(ua), cleanHeaderValue(referer)};
        int pipeIdx = cleanUrl.indexOf('|');
        if (pipeIdx > 0) {
            String headerPart = cleanUrl.substring(pipeIdx + 1);
            cleanUrl = cleanUrl.substring(0, pipeIdx).trim();
            parseHeaderPairs(headerPart, uaRef);
        }
        String parsedUa = uaRef[0];
        String parsedRef = uaRef[1];
        if (!isStreamUrl(cleanUrl)) return;

        String g = (group == null || group.trim().isEmpty()) ? "默认频道" : group.trim();
        String n = (name == null || name.trim().isEmpty()) ? "未命名频道" : name.trim();
        String normName = n.toLowerCase().replaceAll("\\s+", "");
        String key = g + "|" + normName;

        IptvModels.IptvChannel ch = merged.get(key);
        if (ch == null) {
            ch = new IptvModels.IptvChannel();
            ch.name = n;
            ch.group = g;
            ch.logo = logo == null ? "" : logo.trim();
            ch.tvgId = tvgId == null ? "" : tvgId.trim();
            ch.userAgent = parsedUa;
            ch.referer = parsedRef;
            merged.put(key, ch);
        } else {
            if (ch.logo.isEmpty() && logo != null && !logo.trim().isEmpty()) ch.logo = logo.trim();
            if (ch.tvgId.isEmpty() && tvgId != null && !tvgId.trim().isEmpty()) ch.tvgId = tvgId.trim();
            if (ch.userAgent.isEmpty() && !parsedUa.isEmpty()) ch.userAgent = parsedUa;
            if (ch.referer.isEmpty() && !parsedRef.isEmpty()) ch.referer = parsedRef;
        }
        int existingIdx = ch.urls.indexOf(cleanUrl);
        if (existingIdx < 0) {
            ch.urls.add(cleanUrl);
            ch.urlUserAgents.add(parsedUa);
            ch.urlReferers.add(parsedRef);
            ch.urlSourceNames.add(sourceName == null ? "" : sourceName);
            ch.urlCatchups.add(catchup != null ? catchup : new IptvModels.CatchupConfig());
        } else {
            while (ch.urlUserAgents.size() < ch.urls.size()) ch.urlUserAgents.add("");
            while (ch.urlReferers.size() < ch.urls.size()) ch.urlReferers.add("");
            while (ch.urlSourceNames.size() < ch.urls.size()) ch.urlSourceNames.add("");
            while (ch.urlCatchups.size() < ch.urls.size()) ch.urlCatchups.add(new IptvModels.CatchupConfig());
            if (ch.urlUserAgents.get(existingIdx).isEmpty() && !parsedUa.isEmpty()) {
                ch.urlUserAgents.set(existingIdx, parsedUa);
            }
            if (ch.urlReferers.get(existingIdx).isEmpty() && !parsedRef.isEmpty()) {
                ch.urlReferers.set(existingIdx, parsedRef);
            }
            if (ch.urlSourceNames.get(existingIdx).isEmpty() && sourceName != null && !sourceName.isEmpty()) {
                ch.urlSourceNames.set(existingIdx, sourceName);
            }
            if (!ch.urlCatchups.get(existingIdx).isSupported() && catchup != null && catchup.isSupported()) {
                ch.urlCatchups.set(existingIdx, catchup);
            }
        }
    }

    public static List<IptvModels.IptvChannel> mergePlaylists(List<List<IptvModels.IptvChannel>> lists) {
        Map<String, IptvModels.IptvChannel> merged = new LinkedHashMap<String, IptvModels.IptvChannel>();
        if (lists != null) {
            for (List<IptvModels.IptvChannel> list : lists) {
                if (list == null) continue;
                for (IptvModels.IptvChannel ch : list) {
                    if (ch == null || ch.urls == null) continue;
                    for (int i = 0; i < ch.urls.size(); i++) {
                        String u = ch.urls.get(i);
                        String ua = ch.getUserAgentForLine(i);
                        String ref = ch.getRefererForLine(i);
                        String sn = ch.getSourceNameForLine(i);
                        IptvModels.CatchupConfig cu = (i < ch.urlCatchups.size()) ? ch.urlCatchups.get(i) : null;
                        addChannelUrl(merged, ch.name, ch.group, ch.logo, ch.tvgId, u, ua, ref, sn, cu);
                    }
                }
            }
        }
        return new ArrayList<IptvModels.IptvChannel>(merged.values());
    }

    private static int findExtinfComma(String line) {
        boolean inQuotes = false;
        int lastOutsideComma = -1;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (c == '"') inQuotes = !inQuotes;
            else if (c == ',' && !inQuotes) lastOutsideComma = i;
        }
        return lastOutsideComma;
    }

    private static boolean isStreamUrl(String line) {
        String low = line.toLowerCase();
        return low.startsWith("http://")
                || low.startsWith("https://")
                || low.startsWith("rtmp://")
                || low.startsWith("rtsp://")
                || low.startsWith("rtp://");
    }

    private static String extractFallbackName(String url) {
        int slash = url.lastIndexOf('/');
        if (slash >= 0 && slash + 1 < url.length()) {
            String tail = url.substring(slash + 1);
            int q = tail.indexOf('?');
            if (q > 0) tail = tail.substring(0, q);
            if (!tail.isEmpty()) return tail;
        }
        return "直播频道";
    }

    public static IptvModels.XtreamUrls buildXtreamUrls(String server, String username, String password) {
        if (server == null || username == null || password == null) return null;
        String base = server.trim();
        String user = username.trim();
        String pass = password.trim();
        if (base.isEmpty() || user.isEmpty() || pass.isEmpty()) return null;
        String low = base.toLowerCase(java.util.Locale.US);
        if (!low.startsWith("http://") && !low.startsWith("https://")) {
            base = "http://" + base;
        }
        while (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        String[] suffixes = new String[]{"/player_api.php", "/get.php", "/xmltv.php"};
        for (String suffix : suffixes) {
            int idx = base.toLowerCase(java.util.Locale.US).indexOf(suffix);
            if (idx > 0) {
                base = base.substring(0, idx);
            }
        }
        try {
            String encU = java.net.URLEncoder.encode(user, "UTF-8").replace("+", "%20");
            String encP = java.net.URLEncoder.encode(pass, "UTF-8").replace("+", "%20");
            return new IptvModels.XtreamUrls(
                    base + "/get.php?username=" + encU + "&password=" + encP + "&type=m3u_plus&output=ts",
                    base + "/xmltv.php?username=" + encU + "&password=" + encP
            );
        } catch (Exception e) {
            return null;
        }
    }

    public static List<IptvModels.IptvChannel> applyChannelRules(
            List<IptvModels.IptvChannel> channels,
            IptvModels.IptvChannelRules rules
    ) {
        if (channels == null) return new ArrayList<IptvModels.IptvChannel>();
        if (rules == null || rules.isEmpty()) return new ArrayList<IptvModels.IptvChannel>(channels);
        List<String> hides = new ArrayList<String>();
        if (rules.hideKeywords != null) {
            for (String kw : rules.hideKeywords) {
                if (kw != null && !kw.trim().isEmpty()) {
                    hides.add(kw.trim().toLowerCase(java.util.Locale.US));
                }
            }
        }
        List<IptvModels.CustomGroupRule> groups = new ArrayList<IptvModels.CustomGroupRule>();
        if (rules.customGroups != null) {
            for (IptvModels.CustomGroupRule g : rules.customGroups) {
                if (g == null || g.group == null || g.group.trim().isEmpty() || g.keywords == null || g.keywords.isEmpty()) continue;
                List<String> kws = new ArrayList<String>();
                for (String kw : g.keywords) {
                    if (kw != null && !kw.trim().isEmpty()) {
                        kws.add(kw.trim().toLowerCase(java.util.Locale.US));
                    }
                }
                if (!kws.isEmpty()) groups.add(new IptvModels.CustomGroupRule(g.group.trim(), kws));
            }
        }
        if (hides.isEmpty() && groups.isEmpty()) return new ArrayList<IptvModels.IptvChannel>(channels);
        List<IptvModels.IptvChannel> out = new ArrayList<IptvModels.IptvChannel>(channels.size());
        for (IptvModels.IptvChannel src : channels) {
            if (src == null) continue;
            String hay = ((src.name == null ? "" : src.name) + " " + (src.group == null ? "" : src.group)).toLowerCase(java.util.Locale.US);
            boolean hidden = false;
            for (String kw : hides) {
                if (hay.contains(kw)) {
                    hidden = true;
                    break;
                }
            }
            if (hidden) continue;
            String nextGroup = src.group;
            for (IptvModels.CustomGroupRule rule : groups) {
                boolean matched = false;
                for (String kw : rule.keywords) {
                    if (hay.contains(kw)) {
                        matched = true;
                        break;
                    }
                }
                if (matched) {
                    nextGroup = rule.group;
                    break;
                }
            }
            IptvModels.IptvChannel copy = new IptvModels.IptvChannel();
            copy.name = src.name;
            copy.group = nextGroup;
            copy.logo = src.logo;
            copy.tvgId = src.tvgId;
            copy.userAgent = src.userAgent;
            copy.referer = src.referer;
            copy.urls = src.urls;
            copy.urlUserAgents = src.urlUserAgents;
            copy.urlReferers = src.urlReferers;
            copy.urlSourceNames = src.urlSourceNames;
            copy.urlCatchups = src.urlCatchups;
            out.add(copy);
        }
        return out;
    }

    public static List<IptvModels.EpgHighlightItem> findEpgHighlights(
            List<IptvModels.IptvChannel> channels,
            Map<String, List<IptvModels.EpgProgram>> epgMap,
            List<String> followedKeywords,
            long nowSec
    ) {
        List<IptvModels.EpgHighlightItem> out = new ArrayList<IptvModels.EpgHighlightItem>();
        if (channels == null || channels.isEmpty() || epgMap == null || epgMap.isEmpty()) return out;
        List<String> followed = new ArrayList<String>();
        if (followedKeywords != null) {
            for (String kw : followedKeywords) {
                if (kw != null && !kw.trim().isEmpty()) {
                    followed.add(kw.trim().toLowerCase(java.util.Locale.US));
                }
            }
        }
        String[] curated = new String[]{"体育", "足球", "篮球", "欧冠", "英超", "f1", "新闻", "纪录片", "电影"};
        for (IptvModels.IptvChannel ch : channels) {
            if (ch == null) continue;
            List<IptvModels.EpgProgram> progs = null;
            String k1 = IptvModels.normalizeEpgKey(ch.tvgId);
            if (!k1.isEmpty()) progs = epgMap.get(k1);
            if (progs == null || progs.isEmpty()) {
                String k2 = IptvModels.normalizeEpgKey(ch.name);
                if (!k2.isEmpty()) progs = epgMap.get(k2);
            }
            if (progs == null || progs.isEmpty()) continue;
            IptvModels.EpgProgram live = null;
            for (IptvModels.EpgProgram p : progs) {
                if (p != null && p.startSec <= nowSec && nowSec < p.stopSec) {
                    live = p;
                    break;
                }
            }
            if (live != null) {
                String hay = ((live.title == null ? "" : live.title) + " " + (ch.name == null ? "" : ch.name)).toLowerCase(java.util.Locale.US);
                boolean isFol = containsAny(hay, followed);
                boolean isCur = false;
                for (String c : curated) {
                    if (hay.contains(c)) {
                        isCur = true;
                        break;
                    }
                }
                if (isFol || isCur) {
                    out.add(new IptvModels.EpgHighlightItem(ch, live, isFol, true));
                }
            } else if (!followed.isEmpty()) {
                long limit = nowSec + 6L * 3600L;
                for (IptvModels.EpgProgram p : progs) {
                    if (p != null && p.startSec > nowSec && p.startSec <= limit && p.title != null
                            && containsAny(p.title.toLowerCase(java.util.Locale.US), followed)) {
                        out.add(new IptvModels.EpgHighlightItem(ch, p, true, false));
                        break;
                    }
                }
            }
        }
        java.util.Collections.sort(out, new java.util.Comparator<IptvModels.EpgHighlightItem>() {
            @Override
            public int compare(IptvModels.EpgHighlightItem a, IptvModels.EpgHighlightItem b) {
                if (a.isFollowed != b.isFollowed) return a.isFollowed ? -1 : 1;
                if (a.isLive != b.isLive) return a.isLive ? -1 : 1;
                if (a.program.startSec < b.program.startSec) return -1;
                if (a.program.startSec > b.program.startSec) return 1;
                return 0;
            }
        });
        return out;
    }

    private static boolean containsAny(String hay, List<String> keywords) {
        if (hay == null || keywords == null) return false;
        for (String kw : keywords) {
            if (hay.contains(kw)) return true;
        }
        return false;
    }
}
