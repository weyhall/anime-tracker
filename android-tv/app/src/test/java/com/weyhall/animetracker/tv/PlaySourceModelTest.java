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

    @Test
    public void keepsUserSelectedSourceOverResumeSource() {
        Models.PlaySourceResult hongniu = makeSource("hongniu", 95, true, 171, 287);
        Models.PlaySourceResult jinying = makeSource("jinying", 95, true, 171, 365);
        Models.PlaySourceResult ikun = makeSource("ikun", 90, false, 171, 720);
        List<Models.PlaySourceResult> list = Arrays.asList(hongniu, jinying, ikun);

        // User explicitly tapped jinying even though resumeProgress points to hongniu
        int idx = Models.PlaySourceResult.resolveSelectedSourceIndex(
                list, true, jinying.uniqueKey(), "hongniu", 1);
        Assert.assertEquals(1, idx);

        // Even after a streaming re-sort moves jinying to index 2, userLocked keeps jinying selected
        List<Models.PlaySourceResult> reordered = Arrays.asList(hongniu, ikun, jinying);
        int idxAfterSort = Models.PlaySourceResult.resolveSelectedSourceIndex(
                reordered, true, jinying.uniqueKey(), "hongniu", 1);
        Assert.assertEquals(2, idxAfterSort);
    }

    @Test
    public void defaultsToResumeSourceWhenNotUserLocked() {
        Models.PlaySourceResult modu = makeSource("modu", 95, true, 171, 238);
        Models.PlaySourceResult hongniu = makeSource("hongniu", 95, true, 171, 287);
        List<Models.PlaySourceResult> list = Arrays.asList(modu, hongniu);

        int idx = Models.PlaySourceResult.resolveSelectedSourceIndex(
                list, false, "", "hongniu", 0);
        Assert.assertEquals(1, idx);
    }

    @Test
    public void matchesEpisodesByLabelNumberAndFallback() {
        Models.PlaySourceResult src = makeSource("jinying", 95, true, 171, 365);
        src.episodes.get(170).label = "第0171集";

        Assert.assertEquals(170, Models.PlaySourceResult.findMatchingEpisodeIndex(src.episodes, "第171集", 0));
        Assert.assertEquals(170, Models.PlaySourceResult.findMatchingEpisodeIndex(src.episodes, "EP171", 0));
        Assert.assertEquals(170, Models.PlaySourceResult.findMatchingEpisodeIndex(src.episodes, "", 999));
    }

    @Test
    public void distinguishesDuplicateSourceNamesByUniqueKey() {
        Models.PlaySourceResult hongniu = makeSource("hongniu", 95, true, 1, 200);
        hongniu.title = "蝙蝠侠：骑士陨落";

        Models.PlaySourceResult bfPart2 = makeSource("baofeng", 95, true, 1, 240);
        bfPart2.title = "蝙蝠侠：骑士陨落第二部";

        Models.PlaySourceResult bfPart1 = makeSource("baofeng", 95, true, 1, 260);
        bfPart1.title = "蝙蝠侠：骑士陨落";

        List<Models.PlaySourceResult> list = Arrays.asList(hongniu, bfPart2, bfPart1);
        int idx = Models.PlaySourceResult.resolveSelectedSourceIndex(
                list, true, bfPart1.uniqueKey(), "hongniu", 2);
        Assert.assertEquals(2, idx);
        Assert.assertNotEquals(bfPart2.uniqueKey(), bfPart1.uniqueKey());
    }

    @Test
    public void parsesIptvPlaylistsAndMergesCloudWithLocal() {
        String txt = "央视频道,#genre#\nCCTV1,http://live.example.com/1.m3u8#https://live.example.com/1b.m3u8\n";
        List<IptvModels.IptvChannel> chs = IptvParser.parse(txt);
        Assert.assertEquals(1, chs.size());
        Assert.assertEquals("央视频道", chs.get(0).group);
        Assert.assertEquals(2, chs.get(0).urls.size());

        IptvModels.IptvSource cloud1 = new IptvModels.IptvSource();
        cloud1.id = "c1";
        cloud1.name = "网页源";
        cloud1.url = "https://tv.example.com/list.m3u";

        IptvModels.IptvSource localDup = new IptvModels.IptvSource();
        localDup.id = "l1";
        localDup.name = "本地重复";
        localDup.url = "HTTPS://tv.example.com/list.m3u";

        IptvModels.IptvSource localOnly = new IptvModels.IptvSource();
        localOnly.id = "l2";
        localOnly.name = "本地独有";
        localOnly.url = "http://local.example.com/live.txt";

        List<IptvModels.IptvSource> merged = IptvStore.mergeLocalWithCloud(
                Arrays.asList(cloud1),
                Arrays.asList(localDup, localOnly)
        );
        Assert.assertEquals(2, merged.size());
        Assert.assertEquals("c1", merged.get(0).id);
        Assert.assertEquals("l2", merged.get(1).id);
    }
}
