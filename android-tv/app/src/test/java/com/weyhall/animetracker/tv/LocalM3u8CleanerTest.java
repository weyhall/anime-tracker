package com.weyhall.animetracker.tv;

import org.junit.Assert;
import org.junit.Test;

public class LocalM3u8CleanerTest {
    @Test
    public void removesAdBlockAndResolvesRelativeUrls() {
        String raw = "#EXTM3U\n"
                + "#EXT-X-VERSION:3\n"
                + "#EXT-X-TARGETDURATION:10\n"
                + "#EXTINF:10.0,\n"
                + "seg001.ts\n"
                + "#EXTINF:10.0,\n"
                + "seg002.ts\n"
                + "#EXTINF:10.0,\n"
                + "seg003.ts\n"
                + "#EXTINF:10.0,\n"
                + "seg004.ts\n"
                + "#EXTINF:10.0,\n"
                + "seg005.ts\n"
                + "#EXTINF:10.0,\n"
                + "seg006.ts\n"
                + "#EXT-X-DISCONTINUITY\n"
                + "#EXTINF:8.0,\n"
                + "https://ads.example.net/advert/ad1.ts\n"
                + "#EXTINF:7.0,\n"
                + "https://ads.example.net/advert/ad2.ts\n"
                + "#EXT-X-DISCONTINUITY\n"
                + "#EXTINF:10.0,\n"
                + "seg007.ts\n"
                + "#EXTINF:10.0,\n"
                + "seg008.ts\n"
                + "#EXT-X-ENDLIST\n";

        LocalM3u8Cleaner.CleanResult res = LocalM3u8Cleaner.clean(
                raw, "https://cdn.example.com/videos/ep1/index.m3u8");

        Assert.assertEquals(2, res.removedSegments);
        Assert.assertFalse(res.text.contains("ads.example.net"));
        Assert.assertFalse(res.text.contains("/advert/"));
        Assert.assertTrue(res.text.contains("https://cdn.example.com/videos/ep1/seg001.ts"));
        Assert.assertTrue(res.text.contains("https://cdn.example.com/videos/ep1/seg008.ts"));
        Assert.assertTrue(res.text.endsWith("#EXT-X-ENDLIST"));
    }

    @Test
    public void stripsExcessDiscontinuitiesInCleanVod() {
        StringBuilder sb = new StringBuilder();
        sb.append("#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXT-X-PLAYLIST-TYPE:VOD\n");
        for (int i = 0; i < 12; i++) {
            if (i > 0) sb.append("#EXT-X-DISCONTINUITY\n");
            sb.append("#EXTINF:10.0,\nhttps://cdn.example.com/main/ep1/seg_").append(i).append(".ts\n");
        }
        sb.append("#EXT-X-ENDLIST\n");

        LocalM3u8Cleaner.CleanResult res = LocalM3u8Cleaner.clean(
                sb.toString(), "https://cdn.example.com/main/ep1/index.m3u8");

        Assert.assertEquals(0, res.removedSegments);
        Assert.assertFalse(res.text.contains("#EXT-X-DISCONTINUITY"));
        Assert.assertTrue(res.text.contains("seg_0.ts"));
        Assert.assertTrue(res.text.contains("seg_11.ts"));
    }

    @Test
    public void keepsAllSegmentsWhenSingleBlockContainsAdLikePath() {
        String raw = "#EXTM3U\n"
                + "#EXT-X-TARGETDURATION:10\n"
                + "#EXTINF:10.0,\n"
                + "https://cdn.example.com/ad/only_one.ts\n"
                + "#EXT-X-ENDLIST\n";

        LocalM3u8Cleaner.CleanResult res = LocalM3u8Cleaner.clean(
                raw, "https://cdn.example.com/ad/index.m3u8");

        Assert.assertEquals(0, res.removedSegments);
        Assert.assertTrue(res.text.contains("only_one.ts"));
    }
}
