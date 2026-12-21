package com.weyhall.animetracker.tv;

import java.net.URI;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * On-device HLS M3U8 ad-segment cleaner ported from src/enhance.js.
 * Pure Java 8 (API 21 compatible) so it runs directly inside OkHttp3DataSource and JVM unit tests.
 */
public final class LocalM3u8Cleaner {
    private static final Pattern AD_PATH_RE = Pattern.compile(
            "/(ad|ads|advert|guanggao|preroll|midroll|popad|insert)\\b|(?:^|[_/-])(advert|guanggao|preroll|midroll)(?:[_/.-]|$)",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern URI_ATTR_RE = Pattern.compile("URI=\"([^\"]+)\"", Pattern.CASE_INSENSITIVE);
    private static final Pattern EXTINF_DUR_RE = Pattern.compile("^#EXTINF:([0-9.]+)");
    private static final Pattern DISC_LINE_RE = Pattern.compile("(?m)^#EXT-X-DISCONTINUITY[ \\t]*(?:\\r?\\n|$)");

    private LocalM3u8Cleaner() {
    }

    public static final class CleanResult {
        public final String text;
        public final int removedSegments;

        public CleanResult(String text, int removedSegments) {
            this.text = text;
            this.removedSegments = removedSegments;
        }
    }

    private static final class Segment {
        final List<String> tags;
        final String url;
        final double duration;
        final String host;
        final String hostPrefix;

        Segment(List<String> tags, String url, double duration, String host, String hostPrefix) {
            this.tags = tags;
            this.url = url;
            this.duration = duration;
            this.host = host;
            this.hostPrefix = hostPrefix;
        }
    }

    private static final class Block {
        final List<Segment> entries = new ArrayList<>();
        double duration = 0.0;
        boolean hasKey = false;
    }

    private static String resolveUrl(String rawRef, String baseUrl) {
        if (rawRef == null) return "";
        String s = rawRef.trim();
        if (s.isEmpty()) return s;
        if (baseUrl == null || baseUrl.trim().isEmpty()) return s;
        try {
            URI base = URI.create(baseUrl.trim());
            return base.resolve(s).toString();
        } catch (Exception ignored) {
            return s;
        }
    }

    private static String rewriteTagUri(String line, String baseUrl) {
        Matcher m = URI_ATTR_RE.matcher(line);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            String resolved = resolveUrl(m.group(1), baseUrl);
            m.appendReplacement(sb, Matcher.quoteReplacement("URI=\"" + resolved + "\""));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    private static String extractHost(String absUrl) {
        try {
            URI u = URI.create(absUrl);
            String host = u.getHost();
            if (host == null) return "";
            int port = u.getPort();
            if (port > 0) {
                return (host + ":" + port).toLowerCase(Locale.US);
            }
            return host.toLowerCase(Locale.US);
        } catch (Exception ignored) {
            return "";
        }
    }

    private static String extractHostAndPrefix(String absUrl) {
        try {
            URI u = URI.create(absUrl);
            String host = extractHost(absUrl);
            if (host.isEmpty()) return "";
            String path = u.getPath();
            if (path == null) path = "";
            String[] rawParts = path.split("/");
            List<String> parts = new ArrayList<>();
            for (String p : rawParts) {
                if (p != null && !p.isEmpty()) {
                    parts.add(p);
                }
            }
            String prefix = "";
            if (parts.size() >= 2) {
                prefix = parts.get(0) + "/" + parts.get(1);
            } else if (parts.size() == 1) {
                prefix = parts.get(0);
            }
            return host + "/" + prefix.toLowerCase(Locale.US);
        } catch (Exception ignored) {
            return "";
        }
    }

    public static CleanResult clean(String rawText, String baseUrl) {
        if (rawText == null || rawText.isEmpty()) {
            return new CleanResult("", 0);
        }
        String normalized = rawText.replace("\r\n", "\n").replace("\r", "\n");
        if (!normalized.contains("#EXTINF:")) {
            return new CleanResult(normalized, 0);
        }

        String[] lines = normalized.split("\n");
        List<String> headerLines = new ArrayList<>();
        List<Block> blocks = new ArrayList<>();
        Block curBlock = new Block();
        List<String> pendingTags = new ArrayList<>();
        double pendingDuration = 0.0;
        boolean inSegments = false;
        int discCount = 0;

        for (String rawLine : lines) {
            String line = rawLine.trim();
            if (line.isEmpty() || "#EXT-X-ENDLIST".equals(line)) {
                continue;
            }
            if ("#EXT-X-DISCONTINUITY".equals(line)) {
                discCount++;
                if (!curBlock.entries.isEmpty()) {
                    blocks.add(curBlock);
                    curBlock = new Block();
                }
                inSegments = true;
                continue;
            }
            if (line.startsWith("#EXTINF:")) {
                inSegments = true;
                Matcher m = EXTINF_DUR_RE.matcher(line);
                if (m.find()) {
                    try {
                        pendingDuration = Double.parseDouble(m.group(1));
                    } catch (NumberFormatException ignored) {
                        pendingDuration = 0.0;
                    }
                } else {
                    pendingDuration = 0.0;
                }
                pendingTags.add(line);
                continue;
            }
            if (line.startsWith("#")) {
                String processed = line.contains("URI=\"") ? rewriteTagUri(line, baseUrl) : line;
                if (!inSegments) {
                    if (processed.startsWith("#EXT-X-KEY")
                            || processed.startsWith("#EXT-X-MAP")
                            || processed.startsWith("#EXT-X-BYTERANGE")) {
                        inSegments = true;
                        pendingTags.add(processed);
                        if (processed.startsWith("#EXT-X-KEY")) curBlock.hasKey = true;
                    } else {
                        headerLines.add(processed);
                    }
                } else {
                    pendingTags.add(processed);
                    if (processed.startsWith("#EXT-X-KEY")) curBlock.hasKey = true;
                }
                continue;
            }

            inSegments = true;
            String absUrl = resolveUrl(line, baseUrl);
            String host = extractHost(absUrl);
            String hostPrefix = extractHostAndPrefix(absUrl);
            Segment seg = new Segment(new ArrayList<>(pendingTags), absUrl, pendingDuration, host, hostPrefix);
            curBlock.entries.add(seg);
            curBlock.duration += pendingDuration;
            pendingTags.clear();
            pendingDuration = 0.0;
        }
        if (!curBlock.entries.isEmpty()) {
            blocks.add(curBlock);
        }
        if (blocks.isEmpty()) {
            return new CleanResult(normalized, 0);
        }

        Map<String, Double> prefixDur = new HashMap<>();
        Map<String, Double> hostDur = new HashMap<>();
        double totalDur = 0.0;
        for (Block blk : blocks) {
            totalDur += blk.duration;
            for (Segment seg : blk.entries) {
                if (!seg.hostPrefix.isEmpty()) {
                    Double prev = prefixDur.get(seg.hostPrefix);
                    prefixDur.put(seg.hostPrefix, (prev == null ? 0.0 : prev) + seg.duration);
                }
                if (!seg.host.isEmpty()) {
                    Double prev = hostDur.get(seg.host);
                    hostDur.put(seg.host, (prev == null ? 0.0 : prev) + seg.duration);
                }
            }
        }

        String mainPrefix = "";
        double mainPrefixDur = -1.0;
        for (Map.Entry<String, Double> e : prefixDur.entrySet()) {
            if (e.getValue() > mainPrefixDur) {
                mainPrefixDur = e.getValue();
                mainPrefix = e.getKey();
            }
        }
        String mainHost = "";
        double mainHostDur = -1.0;
        for (Map.Entry<String, Double> e : hostDur.entrySet()) {
            if (e.getValue() > mainHostDur) {
                mainHostDur = e.getValue();
                mainHost = e.getKey();
            }
        }

        List<Block> keptBlocks = new ArrayList<>();
        int removedSegments = 0;

        for (int i = 0; i < blocks.size(); i++) {
            Block blk = blocks.get(i);
            boolean isShort = blk.duration < 65.0 && (totalDur <= 0.0 || blk.duration / totalDur < 0.2);
            boolean hasAdKeyword = false;
            boolean differsHost = false;
            boolean differsPrefix = false;
            for (Segment e : blk.entries) {
                if (AD_PATH_RE.matcher(e.url).find()) hasAdKeyword = true;
                if (!mainHost.isEmpty() && !e.host.isEmpty() && !e.host.equals(mainHost)) differsHost = true;
                if (!mainPrefix.isEmpty() && !e.hostPrefix.isEmpty() && !e.hostPrefix.equals(mainPrefix)) differsPrefix = true;
            }
            boolean isMidRollSandwich = i > 0
                    && i < blocks.size() - 1
                    && blk.duration >= 2.0
                    && blk.duration <= 45.0
                    && differsPrefix;

            boolean shouldDrop = blocks.size() > 1
                    && isShort
                    && (hasAdKeyword || differsHost || isMidRollSandwich);

            if (shouldDrop) {
                removedSegments += blk.entries.size();
            } else {
                keptBlocks.add(blk);
            }
        }

        if (removedSegments == 0) {
            boolean isVod = normalized.contains("#EXT-X-ENDLIST")
                    || normalized.contains("#EXT-X-PLAYLIST-TYPE:VOD");
            if (isVod && discCount >= 10) {
                String stripped = DISC_LINE_RE.matcher(normalized).replaceAll("");
                return new CleanResult(stripped, 0);
            }
            return new CleanResult(normalized, 0);
        }

        // Never drop everything
        List<Block> finalBlocks = keptBlocks.isEmpty() ? blocks : keptBlocks;
        if (keptBlocks.isEmpty()) removedSegments = 0;

        StringBuilder out = new StringBuilder(normalized.length());
        for (int i = 0; i < headerLines.size(); i++) {
            if (out.length() > 0) out.append('\n');
            out.append(headerLines.get(i));
        }
        String prevHostPrefix = "";
        for (int bi = 0; bi < finalBlocks.size(); bi++) {
            Block blk = finalBlocks.get(bi);
            String firstPrefix = blk.entries.isEmpty() ? "" : blk.entries.get(0).hostPrefix;
            if (bi > 0 && (blk.hasKey || (!prevHostPrefix.isEmpty() && !firstPrefix.isEmpty() && !prevHostPrefix.equals(firstPrefix)))) {
                if (out.length() > 0) out.append('\n');
                out.append("#EXT-X-DISCONTINUITY");
            }
            for (Segment seg : blk.entries) {
                for (String t : seg.tags) {
                    if (out.length() > 0) out.append('\n');
                    out.append(t);
                }
                if (out.length() > 0) out.append('\n');
                out.append(seg.url);
            }
            if (!blk.entries.isEmpty()) {
                String lastPrefix = blk.entries.get(blk.entries.size() - 1).hostPrefix;
                if (!lastPrefix.isEmpty()) prevHostPrefix = lastPrefix;
            }
        }
        if (normalized.contains("#EXT-X-ENDLIST")) {
            if (out.length() > 0) out.append('\n');
            out.append("#EXT-X-ENDLIST");
        }
        return new CleanResult(out.toString(), removedSegments);
    }
}
