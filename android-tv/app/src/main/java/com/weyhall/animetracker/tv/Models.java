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
            List<PlayEpisode> best = new ArrayList<>();
            if (groups != null) {
                for (int i = 0; i < groups.length(); i++) {
                    JSONArray arr = groups.optJSONArray(i);
                    if (arr == null || arr.length() == 0) continue;
                    List<PlayEpisode> parsed = new ArrayList<>();
                    int m3u8Count = 0;
                    for (int j = 0; j < arr.length(); j++) {
                        JSONObject epObj = arr.optJSONObject(j);
                        if (epObj == null) continue;
                        String url = epObj.optString("url", "");
                        if (url.isEmpty()) continue;
                        PlayEpisode ep = new PlayEpisode();
                        ep.label = epObj.optString("label", "第" + (j + 1) + "集");
                        ep.url = url;
                        if (url.toLowerCase().contains(".m3u8")) m3u8Count++;
                        parsed.add(ep);
                    }
                    if (!parsed.isEmpty()) {
                        if (best.isEmpty() || m3u8Count > 0) {
                            best = parsed;
                            if (m3u8Count > 0) break;
                        }
                    }
                }
            }
            r.episodes = best;
            return r;
        }
    }

    public static class PlayProgress implements Serializable {
        public String key = "";
        public String source = "";
        public String sourceTitle = "";
        public int epIndex = 0;
        public String epLabel = "";
        public double position = 0;
        public double duration = 0;

        public static PlayProgress fromJson(JSONObject o) {
            if (o == null) return null;
            PlayProgress p = new PlayProgress();
            p.key = o.optString("key", "");
            p.source = o.optString("source", "");
            p.sourceTitle = o.optString("sourceTitle", "");
            p.epIndex = o.optInt("epIndex", 0);
            p.epLabel = o.optString("epLabel", "");
            p.position = o.optDouble("position", 0);
            p.duration = o.optDouble("duration", 0);
            return p;
        }
    }
}
