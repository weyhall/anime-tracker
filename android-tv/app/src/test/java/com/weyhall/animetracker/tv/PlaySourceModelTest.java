package com.weyhall.animetracker.tv;

import org.junit.Assert;
import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

public class PlaySourceModelTest {
    private static Models.PlaySourceResult makeSource(String key, int score, boolean cdn, int eps, int latencyMs) {
        Models.PlaySourceResult r = new Models.PlaySourceResult();
        r.source = key;
        r.sourceName = key;
        r.title = "测试剧集";
        r.score = score;
        r.globalCdn = cdn;
        r.latencyMs = latencyMs;
        for (int i = 0; i < eps; i++) {
            Models.PlayEpisode ep = new Models.PlayEpisode();
            ep.label = "第" + (i + 1) + "集";
            ep.url = "https://cdn.example.com/" + key + "/" + (i + 1) + ".m3u8";
            r.episodes.add(ep);
        }
        return r;
    }

    @Test
    public void formatsLatencyAcrossRanges() {
        Models.PlaySourceResult none = makeSource("a", 80, false, 1, 0);
        Assert.assertEquals("", none.formattedLatency());

        Models.PlaySourceResult fast = makeSource("b", 80, false, 1, 149);
        Assert.assertEquals("149ms", fast.formattedLatency());

        Models.PlaySourceResult slow = makeSource("c", 80, false, 1, 1520);
        Assert.assertEquals("1.5s", slow.formattedLatency());
    }

    @Test
    public void comparesByScoreCdnEpisodesAndLatency() {
        Models.PlaySourceResult highScore = makeSource("high", 100, false, 12, 800);
        Models.PlaySourceResult cdnFast = makeSource("cdn_fast", 92, true, 12, 120);
        Models.PlaySourceResult cdnSlow = makeSource("cdn_slow", 92, true, 12, 650);
        Models.PlaySourceResult nonCdn = makeSource("non_cdn", 94, false, 12, 90);
        Models.PlaySourceResult lowScore = makeSource("low", 80, true, 24, 50);

        List<Models.PlaySourceResult> list = Arrays.asList(lowScore, nonCdn, cdnSlow, cdnFast, highScore);
        Collections.sort(list, new Comparator<Models.PlaySourceResult>() {
            @Override
            public int compare(Models.PlaySourceResult a, Models.PlaySourceResult b) {
                return Models.PlaySourceResult.compare(a, b);
            }
        });

        Assert.assertEquals("high", list.get(0).source);
        Assert.assertEquals("cdn_fast", list.get(1).source);
        Assert.assertEquals("cdn_slow", list.get(2).source);
        Assert.assertEquals("non_cdn", list.get(3).source);
        Assert.assertEquals("low", list.get(4).source);
    }
}
