package com.weyhall.animetracker.tv;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;

public final class Models {
    private Models() {
    }

    public static class UserInfo implements Serializable {
        public String uid = "";
        public String username = "";
        public String role = "";

        public static UserInfo fromJson(JSONObject o) {
            if (o == null) return null;
            UserInfo u = new UserInfo();
            u.uid = o.optString("uid", "");
            u.username = o.optString("username", "");
            u.role = o.optString("role", "");
            return u.username.isEmpty() ? null : u;
        }
    }

    public static class MediaItem implements Serializable {
        public String id = "";
        public boolean isSaved = false;
        public String source = "bgm";
        public String sourceId = "";
        public String mediaType = "anime";
        public String title = "";
        public String originalTitle = "";
        public String cover = "";
        public String status = "想看";
        public int watched = 0;
        public int total = 0;
        public Double rating = null;
        public Double score = null;
        public String airDate = "";
        public String studio = "";
        public String directors = "";
        public String actors = "";
        public String summary = "";
        public long bgmId = 0L;
        public long tmdbId = 0L;
        public String tmdbType = "";
        public int subjectType = 0;
        public int volumes = 0;
        public String platform = "";
        public String author = "";
        public String scheduleText = "";
        public boolean inMyList = false;
        public String myItemId = "";
        public String myStatus = "";
        public int myWatched = 0;
        public int myTotal = 0;

        public String discoverKey() {
            if (sourceId != null && !sourceId.isEmpty()) return sourceId;
            if (tmdbId > 0) {
                String k = "movie".equals(tmdbType) || "movie".equals(mediaType) ? "movie" : "tv";
                return "tmdb:" + k + ":" + tmdbId;
            }
            if (bgmId > 0) return String.valueOf(bgmId);
            return id;
        }

        public String progressKey() {
            if (isSaved && !id.isEmpty()) return id;
            String dk = discoverKey();
            return (dk != null && !dk.isEmpty()) ? dk : title;
        }

        public static MediaItem fromSavedJson(JSONObject o) {
            MediaItem m = new MediaItem();
            m.isSaved = true;
            m.id = o.optString("id", "");
            m.mediaType = o.optString("mediaType", "anime");
            m.title = o.optString("title", "");
            m.originalTitle = o.optString("originalTitle", "");
            m.cover = o.optString("cover", "");
            m.status = o.optString("status", "想看");
            m.watched = o.optInt("watched", 0);
            m.total = o.optInt("total", 0);
            if (!o.isNull("rating")) m.rating = o.optDouble("rating");
            double bScore = o.isNull("bgmScore") ? 0 : o.optDouble("bgmScore", 0);
            double tScore = o.isNull("tmdbScore") ? 0 : o.optDouble("tmdbScore", 0);
            double dScore = o.isNull("doubanScore") ? 0 : o.optDouble("doubanScore", 0);
            double best = Math.max(bScore, Math.max(tScore, dScore));
            if (best > 0) m.score = best;
            m.airDate = o.optString("airDate", "");
            m.studio = o.optString("studio", "");
            m.directors = o.optString("directors", "");
            m.actors = o.optString("actors", "");
            m.summary = o.optString("summary", "");
            m.bgmId = o.optLong("bgmId", 0L);
            m.tmdbId = o.optLong("tmdbId", 0L);
            m.tmdbType = o.optString("tmdbType", "");
            m.sourceId = o.optString("sourceId", "");
            m.source = "short".equals(m.mediaType) ? "vod" : (m.tmdbId > 0 ? "tmdb" : "bgm");
            return m;
        }

        public static MediaItem fromDiscoverJson(JSONObject o, String fallbackMediaType) {
            MediaItem m = new MediaItem();
            m.isSaved = false;
            m.source = o.optString("source", "bgm");
            m.sourceId = o.optString("sourceId", "");
            m.mediaType = o.optString("mediaType", fallbackMediaType != null ? fallbackMediaType : "anime");
            m.title = o.optString("title", "");
            m.originalTitle = o.optString("originalTitle", "");
            m.cover = o.optString("cover", "");
            m.bgmId = o.optLong("bgmId", 0L);
            m.tmdbId = o.optLong("tmdbId", 0L);
            m.tmdbType = o.optString("tmdbType", "");
            if (m.sourceId.isEmpty() && m.tmdbId > 0) {
                String k = "movie".equals(m.tmdbType) || "movie".equals(m.mediaType) ? "movie" : "tv";
                m.sourceId = "tmdb:" + k + ":" + m.tmdbId;
            } else if (m.sourceId.isEmpty() && m.bgmId > 0) {
                m.sourceId = String.valueOf(m.bgmId);
            }
            m.id = m.sourceId;
            if (!o.isNull("score")) m.score = o.optDouble("score");
            else if (!o.isNull("bgmScore")) m.score = o.optDouble("bgmScore");
            else if (!o.isNull("tmdbScore")) m.score = o.optDouble("tmdbScore");
            m.airDate = o.optString("airDate", "");
            m.total = o.optInt("episodesCount", o.optInt("eps", 0));
            m.studio = o.optString("studio", "");
            m.directors = o.optString("directors", "");
            m.actors = o.optString("actors", "");
            m.summary = o.optString("summary", "");
            m.subjectType = o.optInt("subjectType", 0);
            m.volumes = o.optInt("volumes", 0);
            m.platform = o.optString("platform", "");
            m.author = o.optString("author", "");
            m.scheduleText = o.optString("scheduleText", "");
            m.inMyList = o.optBoolean("inMyList", false);
            m.myItemId = o.optString("myItemId", "");
            m.myStatus = o.optString("myStatus", "");
            m.myWatched = o.optInt("myWatched", 0);
            m.myTotal = o.optInt("myTotal", 0);
            return m;
        }
    }

    public static class CalendarDay implements Serializable {
        public int weekday = 1;
        public String label = "";
        public List<MediaItem> items = new ArrayList<>();
    }

    public static class CalendarPayload implements Serializable {
        public int todayWeekday = 1;
        public List<CalendarDay> weekdays = new ArrayList<>();
        public List<MediaItem> upcomingTmdb = new ArrayList<>();
    }

    public static class DiscoverPage implements Serializable {
        public List<MediaItem> items = new ArrayList<>();
        public int total = 0;
        public int start = 0;
        public int count = 0;
    }

    public static class SeriesRelation implements Serializable {
        public long id = 0L;
        public long tmdbId = 0L;
        public String tmdbType = "";
        public String source = "bgm";
        public String sourceId = "";
        public String sourceName = "";
        public String title = "";
        public String originalTitle = "";
        public String cover = "";
        public int subjectType = 0;
        public String relation = "";
        public Double score = null;
        public String airDate = "";
        public int eps = 0;
        public int seasonNumber = 0;
        public String seasonLabel = "";
        public boolean isCurrent = false;
        public String remarks = "";
        public String summary = "";
        public String studio = "";
        public String directors = "";
        public String actors = "";
        public boolean isSeason = false;

        public MediaItem toMediaItem() {
            MediaItem m = new MediaItem();
            if ("vod".equals(source)) {
                m.source = "vod";
                m.sourceId = sourceId;
                m.mediaType = "short";
                m.summary = summary;
                m.studio = studio;
                m.directors = directors;
                m.actors = actors;
            } else if ("tmdb".equals(source)) {
                m.source = "tmdb";
                m.tmdbId = tmdbId;
                m.tmdbType = tmdbType;
                m.mediaType = "movie".equals(tmdbType) ? "movie" : "tv";
                m.sourceId = "tmdb:" + (m.tmdbType.isEmpty() ? "tv" : m.tmdbType) + ":" + tmdbId;
            } else {
                m.source = "bgm";
                m.bgmId = id;
                m.sourceId = String.valueOf(id);
                m.mediaType = subjectType == 6 ? "movie" : "anime";
                m.subjectType = subjectType;
            }
            m.id = m.sourceId;
            m.title = title;
            m.originalTitle = originalTitle;
            m.cover = cover;
            m.score = score;
            m.airDate = airDate;
            m.total = eps;
            return m;
        }
    }

    public static class PlayEpisode implements Serializable {
        public String label = "";
        public String url = "";
    }

    public static class PlaySourceResult implements Serializable {
        public String source = "";
        public String sourceName = "";
        public String title = "";
        public String remarks = "";
        public String typeName = "";
        public int latencyMs = 0;
        public boolean globalCdn = false;
        public int score = 0;
        public List<PlayEpisode> episodes = new ArrayList<>();

        public String formattedLatency() {
            if (latencyMs <= 0) return "";
            if (latencyMs < 1000) return latencyMs + "ms";
            return String.format(java.util.Locale.US, "%.1fs", latencyMs / 1000.0);
        }

        /** Stable identifier combining source key and title for preserving user selection across re-sorts. */
        public String uniqueKey() {
            return (source == null ? "" : source) + "|" + (title == null ? "" : title);
        }

        /**
         * Resolves which source tab should remain active: explicit user selection always overrides resumeSource.
         */
        public static int resolveSelectedSourceIndex(
                List<PlaySourceResult> sources,
                boolean userLocked,
                String lockedKey,
                String resumeSource,
                int currentIdx
        ) {
            if (sources == null || sources.isEmpty()) return 0;
            int maxIdx = sources.size() - 1;
            if (userLocked) {
                if (lockedKey != null && !lockedKey.isEmpty()) {
                    for (int i = 0; i <= maxIdx; i++) {
                        PlaySourceResult sr = sources.get(i);
                        if (sr != null && lockedKey.equals(sr.uniqueKey())) {
                            return i;
                        }
                    }
                }
                return Math.max(0, Math.min(currentIdx, maxIdx));
            }
            if (resumeSource != null && !resumeSource.isEmpty()) {
                for (int i = 0; i <= maxIdx; i++) {
                    PlaySourceResult sr = sources.get(i);
                    if (sr != null && resumeSource.equals(sr.source)) {
                        return i;
                    }
                }
            }
            return Math.max(0, Math.min(currentIdx, maxIdx));
        }

        /** Extracts the first positive integer episode number from a label, or -1 if none exists. */
        public static int extractEpisodeNumber(String label) {
            if (label == null || label.isEmpty()) return -1;
            int len = label.length();
            for (int i = 0; i < len; i++) {
                char c = label.charAt(i);
                if (c >= '0' && c <= '9') {
                    int end = i + 1;
                    while (end < len && label.charAt(end) >= '0' && label.charAt(end) <= '9') {
                        end++;
                    }
                    try {
                        int val = Integer.parseInt(label.substring(i, end));
                        if (val > 0) return val;
                    } catch (NumberFormatException ignored) {
                        return -1;
                    }
                    i = end - 1;
                }
            }
            return -1;
        }

        /** Matches target episode across sources by trimmed label first, then episode number, then clamped index. */
        public static int findMatchingEpisodeIndex(List<PlayEpisode> eps, String targetLabel, int fallbackIdx) {
            if (eps == null || eps.isEmpty()) return 0;
            int maxIdx = eps.size() - 1;
            String trimmed = targetLabel != null ? targetLabel.trim() : "";
            if (!trimmed.isEmpty()) {
                for (int i = 0; i <= maxIdx; i++) {
                    PlayEpisode ep = eps.get(i);
                    if (ep != null && ep.label != null && trimmed.equals(ep.label.trim())) {
                        return i;
                    }
                }
                int targetNum = extractEpisodeNumber(trimmed);
                if (targetNum > 0) {
                    for (int i = 0; i <= maxIdx; i++) {
                        PlayEpisode ep = eps.get(i);
                        if (ep != null && extractEpisodeNumber(ep.label) == targetNum) {
                            return i;
                        }
                    }
                }
            }
            return Math.max(0, Math.min(fallbackIdx, maxIdx));
        }

        public static int compare(PlaySourceResult a, PlaySourceResult b) {
            if (a == b) return 0;
            if (a == null) return 1;
            if (b == null) return -1;
            int scoreDiff = b.score - a.score;
            if (Math.abs(scoreDiff) > 5) return scoreDiff;
            int cdnDiff = (b.globalCdn ? 1 : 0) - (a.globalCdn ? 1 : 0);
            if (cdnDiff != 0) return cdnDiff;
            if (scoreDiff != 0) return scoreDiff;
            int epA = a.episodes != null ? a.episodes.size() : 0;
            int epB = b.episodes != null ? b.episodes.size() : 0;
            int epDiff = epB - epA;
            if (epDiff != 0) return epDiff;
            int la = a.latencyMs > 0 ? a.latencyMs : 99999;
            int lb = b.latencyMs > 0 ? b.latencyMs : 99999;
            return Integer.compare(la, lb);
        }

        public static List<PlayEpisode> selectBestEpisodeGroup(List<List<PlayEpisode>> groups) {
            List<PlayEpisode> bestM3u8 = new ArrayList<>();
            List<PlayEpisode> bestAny = new ArrayList<>();
            if (groups != null) {
                for (List<PlayEpisode> parsed : groups) {
                    if (parsed == null || parsed.isEmpty()) continue;
                    int m3u8Count = 0;
                    for (PlayEpisode ep : parsed) {
                        if (ep != null && ep.url != null
                                && ep.url.toLowerCase(java.util.Locale.US).contains(".m3u8")) {
                            m3u8Count++;
                        }
                    }
                    if (m3u8Count > 0 && parsed.size() > bestM3u8.size()) {
                        bestM3u8 = parsed;
                    }
                    if (parsed.size() > bestAny.size()) {
                        bestAny = parsed;
                    }
                }
            }
            return !bestM3u8.isEmpty() ? bestM3u8 : bestAny;
        }

        public static PlaySourceResult fromJson(JSONObject o) {
            PlaySourceResult r = new PlaySourceResult();
            r.source = o.optString("source", "");
            r.sourceName = o.optString("sourceName", "");
            r.title = o.optString("title", "");
            r.remarks = o.optString("remarks", "");
            r.typeName = o.optString("typeName", "");
            r.latencyMs = o.optInt("latency", 0);
            r.globalCdn = o.optBoolean("globalCdn", false);
            r.score = o.optInt("score", 0);
            JSONArray groups = o.optJSONArray("groups");
            List<List<PlayEpisode>> candidateGroups = new ArrayList<>();
            if (groups != null) {
                for (int i = 0; i < groups.length(); i++) {
                    JSONArray arr = groups.optJSONArray(i);
                    if (arr == null || arr.length() == 0) continue;
                    List<PlayEpisode> parsed = new ArrayList<>();
                    for (int j = 0; j < arr.length(); j++) {
                        JSONObject epObj = arr.optJSONObject(j);
                        if (epObj == null) continue;
                        String url = epObj.optString("url", "");
                        if (url.isEmpty()) continue;
                        PlayEpisode ep = new PlayEpisode();
                        ep.label = epObj.optString("label", "第" + (j + 1) + "集");
                        ep.url = url;
                        parsed.add(ep);
                    }
                    if (!parsed.isEmpty()) {
                        candidateGroups.add(parsed);
                    }
                }
            }
            r.episodes = selectBestEpisodeGroup(candidateGroups);
            return r;
        }

        public static String cleanSearchKeyword(String rawTitle, boolean keepSeason) {
            String s = rawTitle == null ? "" : rawTitle;
            s = s.replaceAll("[（(【\\[][^）)】\\]]*[）)】\\]]", " ");
            s = s.replaceAll("(?i)\\s*(?:AI漫剧|Ai漫剧|AI短剧|Ai短剧|漫剧|爽文短剧|短剧|完整版|未删减|合全集|全集|合集)\\s*$", " ");
            if (!keepSeason) {
                s = s.replaceAll("\\s*第\\s*[0-9一二三四五六七八九十百两]+\\s*(?:部分|季度|季|期|部|篇|辑|弹|章)\\s*", " ");
                s = s.replaceAll("(?i)\\s*(?:Part\\s*\\.?\\s*\\d+|Season\\s*\\d+|Cour\\s*\\d+)\\s*", " ");
                s = s.replaceAll("(?i)\\s*(剧场版|电影版|TV版|特别篇|总集篇|OVA|OAD)\\s*", " ");
            }
            s = s.replaceAll("\\s+", " ").trim();
            return s.isEmpty() ? (rawTitle == null ? "" : rawTitle.trim()) : s;
        }

        public static List<String> buildSearchCandidates(
                String title,
                String originalTitle,
                boolean isShort,
                String customKeyword
        ) {
            List<String> out = new ArrayList<>();
            java.util.Set<String> seen = new java.util.HashSet<>();
            addCandidate(out, seen, customKeyword);
            String primaryKw = cleanSearchKeyword(title, isShort);
            String baseKw = cleanSearchKeyword(title, false);
            addCandidate(out, seen, primaryKw);
            if (isShort && !baseKw.equals(primaryKw)) {
                addCandidate(out, seen, baseKw);
            }
            String noPunct = primaryKw.replaceAll("[！!？?：:·・~～,，.。/\\\\|]+", " ").replaceAll("\\s+", " ").trim();
            addCandidate(out, seen, noPunct);

            String[] subParts = primaryKw.split("\\s*(?:：|:| - |——|—)\\s*");
            if (subParts.length > 1 && subParts[0].trim().length() >= 2) {
                addCandidate(out, seen, subParts[0].trim());
            }
            if (noPunct.contains(" ")) {
                addCandidate(out, seen, noPunct.replaceAll("\\s+", ""));
            }
            if (originalTitle != null && !originalTitle.trim().isEmpty()) {
                addCandidate(out, seen, cleanSearchKeyword(originalTitle, false));
            }
            if (noPunct.length() >= 8) {
                addCandidate(out, seen, noPunct.substring(0, 6).trim());
            }
            if (out.isEmpty() && title != null && !title.trim().isEmpty()) {
                out.add(title.trim());
            }
            return out;
        }

        private static void addCandidate(List<String> out, java.util.Set<String> seen, String raw) {
            if (raw == null) return;
            String s = raw.trim();
            if (s.length() > 100) s = s.substring(0, 100).trim();
            if (s.length() < 2) return;
            String key = s.toLowerCase(java.util.Locale.US);
            if (seen.add(key)) {
                out.add(s);
            }
        }

        public static String chineseNumeral(int n) {
            if (n <= 0 || n >= 100) return String.valueOf(n);
            String[] chars = new String[]{"", "一", "二", "三", "四", "五", "六", "七", "八", "九"};
            if (n < 10) return chars[n];
            if (n == 10) return "十";
            if (n < 20) return "十" + chars[n % 10];
            return chars[n / 10] + "十" + (n % 10 > 0 ? chars[n % 10] : "");
        }

        public static int extractSeasonNumber(String title) {
            if (title == null) return 0;
            String s = title.trim();
            if (s.isEmpty()) return 0;
            java.util.regex.Matcher mCn = java.util.regex.Pattern
                    .compile("第\\s*([0-9]+|[零〇一二三四五六七八九十百两]+)\\s*(?:季|部|部分)")
                    .matcher(s);
            if (mCn.find()) {
                String tok = mCn.group(1);
                try {
                    return Integer.parseInt(tok);
                } catch (NumberFormatException ignored) {
                    int total = 0;
                    int cur = 0;
                    for (int i = 0; i < tok.length(); i++) {
                        char ch = tok.charAt(i);
                        if (ch == '零' || ch == '〇') cur = 0;
                        else if (ch == '一') cur = 1;
                        else if (ch == '二' || ch == '两') cur = 2;
                        else if (ch == '三') cur = 3;
                        else if (ch == '四') cur = 4;
                        else if (ch == '五') cur = 5;
                        else if (ch == '六') cur = 6;
                        else if (ch == '七') cur = 7;
                        else if (ch == '八') cur = 8;
                        else if (ch == '九') cur = 9;
                        else if (ch == '十') {
                            total += (cur == 0 ? 1 : cur) * 10;
                            cur = 0;
                        } else if (ch == '百') {
                            total += (cur == 0 ? 1 : cur) * 100;
                            cur = 0;
                        } else {
                            return 0;
                        }
                    }
                    return total + cur;
                }
            }
            java.util.regex.Matcher mEn = java.util.regex.Pattern
                    .compile("(?i)(?:Season\\s*(\\d+)|S(\\d{1,2})\\b)")
                    .matcher(s);
            if (mEn.find()) {
                String numStr = mEn.group(1) != null ? mEn.group(1) : mEn.group(2);
                if (numStr != null) {
                    try {
                        return Integer.parseInt(numStr);
                    } catch (NumberFormatException ignored) {
                        return 0;
                    }
                }
            }
            return 0;
        }

        public static String buildSeasonKeyword(String baseTitle, int seasonNumber, String seasonTitle) {
            String base = cleanSearchKeyword(baseTitle, false);
            if (base == null || base.isEmpty()) base = baseTitle == null ? "" : baseTitle.trim();
            if (seasonNumber == 0) {
                return base + " 特别篇";
            }
            return base + " 第" + chineseNumeral(seasonNumber) + "季";
        }
    }

    public static class PlayProgress implements Serializable {
        public String key = "";
        public String title = "";
        public String mediaType = "anime";
        public String cover = "";
        public String source = "";
        public String sourceName = "";
        public String sourceTitle = "";
        public String sourceId = "";
        public long bgmId = 0L;
        public long tmdbId = 0L;
        public String tmdbType = "";
        public int total = 0;
        public int epIndex = 0;
        public String epLabel = "";
        public double position = 0;
        public double duration = 0;
        public List<Integer> watchedEps = new ArrayList<>();
        public Integer skipIntro = null;
        public Integer skipOutro = null;
        public String updatedAt = "";

        public MediaItem toMediaItem() {
            MediaItem m = new MediaItem();
            m.isSaved = false;
            m.id = key;
            m.sourceId = (sourceId != null && !sourceId.isEmpty()) ? sourceId : key;
            m.mediaType = (mediaType != null && !mediaType.isEmpty()) ? mediaType : "anime";
            m.title = (title != null && !title.isEmpty()) ? title : sourceTitle;
            m.cover = cover == null ? "" : cover;
            m.bgmId = bgmId;
            m.tmdbId = tmdbId;
            m.tmdbType = tmdbType == null ? "" : tmdbType;
            m.total = total;
            m.source = tmdbId > 0 ? "tmdb" : (bgmId > 0 ? "bgm" : ("short".equals(m.mediaType) ? "vod" : "bgm"));
            m.inMyList = true;
            m.myStatus = (epLabel != null && !epLabel.isEmpty()) ? epLabel : "继续";
            StringBuilder sched = new StringBuilder();
            if (epLabel != null && !epLabel.isEmpty()) sched.append(epLabel);
            if (position > 3) {
                long sec = Math.round(position);
                long mm = sec / 60;
                long ss = sec % 60;
                if (sched.length() > 0) sched.append(" · ");
                sched.append(String.format(java.util.Locale.US, "%02d:%02d", mm, ss));
            }
            if (sourceName != null && !sourceName.isEmpty()) {
                if (sched.length() > 0) sched.append(" · ");
                sched.append(sourceName);
            }
            m.scheduleText = sched.toString();
            return m;
        }

        public static PlayProgress fromJson(JSONObject o) {
            if (o == null) return null;
            PlayProgress p = new PlayProgress();
            p.key = o.optString("key", "");
            p.title = o.optString("title", "");
            p.mediaType = o.optString("mediaType", "anime");
            p.cover = o.optString("cover", "");
            p.source = o.optString("source", "");
            p.sourceName = o.optString("sourceName", "");
            p.sourceTitle = o.optString("sourceTitle", "");
            p.sourceId = o.optString("sourceId", "");
            p.bgmId = o.optLong("bgmId", 0L);
            p.tmdbId = o.optLong("tmdbId", 0L);
            p.tmdbType = o.optString("tmdbType", "");
            p.total = o.optInt("total", 0);
            p.epIndex = o.optInt("epIndex", 0);
            p.epLabel = o.optString("epLabel", "");
            p.position = o.optDouble("position", 0);
            p.duration = o.optDouble("duration", 0);
            p.updatedAt = o.optString("updatedAt", "");
            if (o.has("skipIntro") && !o.isNull("skipIntro")) {
                p.skipIntro = o.optInt("skipIntro", 0);
            }
            if (o.has("skipOutro") && !o.isNull("skipOutro")) {
                p.skipOutro = o.optInt("skipOutro", 0);
            }
            JSONArray we = o.optJSONArray("watchedEps");
            if (we != null) {
                for (int i = 0; i < we.length(); i++) {
                    int n = we.optInt(i, 0);
                    if (n > 0 && n <= 9999) p.watchedEps.add(n);
                }
            }
            if (p.title.isEmpty() && !p.sourceTitle.isEmpty()) p.title = p.sourceTitle;
            return p;
        }
    }

    public static class SkipSegment implements Serializable {
        public String type = "";
        public String label = "";
        public double startSec = 0.0;
        public double endSec = -1.0;

        public static SkipSegment fromJson(JSONObject o) {
            if (o == null) return null;
            String type = o.optString("type", "").trim();
            if (type.isEmpty()) return null;
            double start = o.optDouble("startSec", -1.0);
            if (Double.isNaN(start) || start < 0.0) return null;
            SkipSegment s = new SkipSegment();
            s.type = type;
            String lbl = o.optString("label", "").trim();
            if (lbl.isEmpty()) {
                if ("recap".equals(type)) lbl = "前情提要";
                else if ("credits".equals(type)) lbl = "片尾";
                else if ("preview".equals(type)) lbl = "预告";
                else lbl = "片头";
            }
            s.label = lbl;
            s.startSec = start;
            if (o.has("endSec") && !o.isNull("endSec")) {
                double end = o.optDouble("endSec", -1.0);
                s.endSec = (!Double.isNaN(end) && end > start) ? end : -1.0;
            }
            return s;
        }
    }

    public static class DanmakuComment implements Serializable {
        public int id = 0;
        public double timeSec = 0;
        public int mode = 1; // 1 scroll, 4 bottom, 5 top
        public String colorHex = "#FFFFFF";
        public String text = "";

        public static DanmakuComment fromJson(JSONObject o, int idx) {
            if (o == null) return null;
            String s = o.optString("s", "").trim();
            if (s.isEmpty()) return null;
            DanmakuComment c = new DanmakuComment();
            c.id = idx;
            c.timeSec = Math.max(0.0, o.optDouble("t", 0.0));
            int m = o.optInt("m", 1);
            c.mode = (m == 4 || m == 5) ? m : 1;
            String col = o.optString("c", "#FFFFFF");
            c.colorHex = col.isEmpty() ? "#FFFFFF" : col;
            c.text = s;
            return c;
        }
    }

    public static class DevicePairCode implements Serializable {
        public String code = "";
        public String token = "";
        public String pairUrl = "";
        public int expiresIn = 300;

        public static DevicePairCode fromJson(JSONObject o) {
            if (o == null) return null;
            DevicePairCode d = new DevicePairCode();
            d.code = o.optString("code", "");
            d.token = o.optString("token", "");
            d.pairUrl = o.optString("pairUrl", "");
            d.expiresIn = Math.max(30, o.optInt("expiresIn", 300));
            return (d.code.isEmpty() || d.token.isEmpty()) ? null : d;
        }
    }

    public static class TvPushPayload implements Serializable {
        public String id = "";
        public String type = "media"; // "media" | "iptv"
        public String title = "";
        public String mediaType = "anime";
        public String sourceId = "";
        public long bgmId = 0L;
        public long tmdbId = 0L;
        public String tmdbType = "";
        public String cover = "";
        public String iptvUrl = "";
        public String iptvName = "";

        public MediaItem toMediaItem() {
            MediaItem m = new MediaItem();
            m.isSaved = false;
            m.title = title;
            m.mediaType = (mediaType == null || mediaType.isEmpty()) ? "anime" : mediaType;
            m.sourceId = sourceId == null ? "" : sourceId;
            m.bgmId = bgmId;
            m.tmdbId = tmdbId;
            m.tmdbType = tmdbType == null ? "" : tmdbType;
            m.cover = cover == null ? "" : cover;
            if (m.sourceId.isEmpty() && m.tmdbId > 0) {
                String tt = "movie".equals(m.tmdbType) || "movie".equals(m.mediaType) ? "movie" : "tv";
                m.sourceId = "tmdb:" + tt + ":" + m.tmdbId;
            } else if (m.sourceId.isEmpty() && m.bgmId > 0) {
                m.sourceId = String.valueOf(m.bgmId);
            }
            m.id = m.sourceId.isEmpty() ? m.title : m.sourceId;
            m.source = m.tmdbId > 0 ? "tmdb" : (m.bgmId > 0 ? "bgm" : ("short".equals(m.mediaType) ? "vod" : "bgm"));
            return m;
        }

        public static TvPushPayload fromJson(JSONObject o) {
            if (o == null) return null;
            TvPushPayload p = new TvPushPayload();
            p.id = o.optString("id", "");
            if (p.id.isEmpty()) return null;
            p.type = "iptv".equals(o.optString("type", "media")) ? "iptv" : "media";
            p.title = o.optString("title", "");
            p.mediaType = o.optString("mediaType", "anime");
            p.sourceId = o.optString("sourceId", "");
            p.bgmId = o.optLong("bgmId", 0L);
            p.tmdbId = o.optLong("tmdbId", 0L);
            p.tmdbType = o.optString("tmdbType", "");
            p.cover = o.optString("cover", "");
            p.iptvUrl = o.optString("iptvUrl", "");
            p.iptvName = o.optString("iptvName", "");
            return p;
        }
    }
}
