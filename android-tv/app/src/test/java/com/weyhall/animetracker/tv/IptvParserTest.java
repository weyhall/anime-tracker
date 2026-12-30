package com.weyhall.animetracker.tv;

import org.junit.Assert;
import org.junit.Test;

import java.util.List;

public class IptvParserTest {
    @Test
    public void parsesM3uAndMergesDuplicateChannelUrls() {
        String m3u = "#EXTM3U\n"
                + "#EXTINF:-1 tvg-logo=\"https://example.com/c1.png\" group-title=\"央视频道\",CCTV-1 综合\n"
                + "https://live.example.com/cctv1_a.m3u8\n"
                + "#EXTINF:-1 group-title=\"央视频道\",CCTV-1 综合\n"
                + "https://live.example.com/cctv1_b.m3u8\n"
                + "#EXTINF:-1 group-title=\"卫视频道\",湖南卫视\n"
                + "#EXTVLCOPT:http-user-agent=CustomTV/1.0\n"
                + "http://192.168.1.10:8080/hunan.ts\n";

        List<IptvModels.IptvChannel> list = IptvParser.parse(m3u);
        Assert.assertEquals(2, list.size());

        IptvModels.IptvChannel c1 = list.get(0);
        Assert.assertEquals("CCTV-1 综合", c1.name);
        Assert.assertEquals("央视频道", c1.group);
        Assert.assertEquals("https://example.com/c1.png", c1.logo);
        Assert.assertEquals(2, c1.urls.size());
        Assert.assertEquals("https://live.example.com/cctv1_a.m3u8", c1.urls.get(0));
        Assert.assertEquals("https://live.example.com/cctv1_b.m3u8", c1.urls.get(1));

        IptvModels.IptvChannel c2 = list.get(1);
        Assert.assertEquals("湖南卫视", c2.name);
        Assert.assertEquals("卫视频道", c2.group);
        Assert.assertEquals("CustomTV/1.0", c2.userAgent);
        Assert.assertEquals(1, c2.urls.size());
    }

    @Test
    public void parsesChineseTxtGenreAndBackupUrls() {
        String txt = "央视,#genre#\n"
                + "CCTV-1,https://a.example.com/1.m3u8#https://b.example.com/1.m3u8$高清\n"
                + "少儿,#genre#\n"
                + "金鹰卡通,http://c.example.com/jy.m3u8\n";

        List<IptvModels.IptvChannel> list = IptvParser.parse(txt);
        Assert.assertEquals(2, list.size());
        Assert.assertEquals("央视", list.get(0).group);
        Assert.assertEquals("CCTV-1", list.get(0).name);
        Assert.assertEquals(2, list.get(0).urls.size());
        Assert.assertEquals("https://b.example.com/1.m3u8", list.get(0).urls.get(1));

        Assert.assertEquals("少儿", list.get(1).group);
        Assert.assertEquals("金鹰卡通", list.get(1).name);
    }

    @Test
    public void parsesEpgUrlTvgIdAndNormalizesKeys() {
        String m3u = "#EXTM3U url-tvg=\"https://epg.example.com/epg.xml\"\n"
                + "#EXTINF:-1 tvg-id=\"CCTV1\" tvg-logo=\"https://example.com/c1.png\" group-title=\"央视\",CCTV-1 综合 HD\n"
                + "https://live.example.com/cctv1.m3u8\n";

        IptvParser.ParseResult result = IptvParser.parseWithMeta(m3u);
        Assert.assertEquals("https://epg.example.com/epg.xml", result.epgUrl);
        Assert.assertEquals(1, result.channels.size());
        Assert.assertEquals("CCTV1", result.channels.get(0).tvgId);

        Assert.assertEquals("cctv1", IptvModels.normalizeEpgKey("CCTV-1 HD"));
        Assert.assertEquals("cctv1综合", IptvModels.normalizeEpgKey("CCTV-1 综合 HD"));
    }

    @Test
    public void parsesPerLineHeadersAndDefaults() {
        String m3u = "#EXTM3U\n"
                + "#EXTINF:-1 group-title=\"体育\",CCTV-5\n"
                + "#EXTVLCOPT:http-user-agent=VlcAgent/1.0\n"
                + "#EXTVLCOPT:http-referrer=https://www.yangshipin.cn/\n"
                + "https://live.example.com/c5_vlc.m3u8\n"
                + "#EXTINF:-1 group-title=\"体育\",CCTV-5\n"
                + "#KODIPROP:inputstream.adaptive.stream_headers=User-Agent=KodiAgent%2F2.0&Referer=https%3A%2F%2Fkodi.example%2F\n"
                + "https://live.example.com/c5_kodi.m3u8\n"
                + "#EXTINF:-1 group-title=\"体育\" user-agent=\"AttrAgent/3.0\" referer=\"https://attr.example/\",CCTV-5\n"
                + "https://live.example.com/c5_attr.m3u8\n"
                + "#EXTINF:-1 group-title=\"体育\",CCTV-5\n"
                + "https://live.example.com/c5_pipe.m3u8|User-Agent=PipeAgent%2F4.0&Referer=https%3A%2F%2Fpipe.example%2F\n"
                + "#EXTINF:-1 group-title=\"体育\",CCTV-5\n"
                + "https://live.example.com/c5_def.m3u8\n";

        List<IptvModels.IptvChannel> list = IptvParser.parse(m3u, "SrcAgent/9.0", "https://src.example/");
        Assert.assertEquals(1, list.size());
        IptvModels.IptvChannel c = list.get(0);
        Assert.assertEquals(5, c.urls.size());
        Assert.assertEquals("VlcAgent/1.0", c.getUserAgentForLine(0));
        Assert.assertEquals("https://www.yangshipin.cn/", c.getRefererForLine(0));
        Assert.assertEquals("KodiAgent/2.0", c.getUserAgentForLine(1));
        Assert.assertEquals("https://kodi.example/", c.getRefererForLine(1));
        Assert.assertEquals("AttrAgent/3.0", c.getUserAgentForLine(2));
        Assert.assertEquals("https://attr.example/", c.getRefererForLine(2));
        Assert.assertEquals("PipeAgent/4.0", c.getUserAgentForLine(3));
        Assert.assertEquals("https://pipe.example/", c.getRefererForLine(3));
        Assert.assertEquals("SrcAgent/9.0", c.getUserAgentForLine(4));
        Assert.assertEquals("https://src.example/", c.getRefererForLine(4));
    }

    @Test
    public void parsesCatchupMergesPlaylistsAndBuildsUrls() {
        String m3uA = "#EXTM3U\n"
                + "#EXTINF:-1 group-title=\"央视\" catchup=\"append\" catchup-source=\"?playseek=${(b)yyyyMMddHHmmss}-${(e)yyyyMMddHHmmss}\" catchup-days=\"7\",CCTV-1\n"
                + "https://live.a.example/cctv1.m3u8\n";
        String m3uB = "#EXTM3U\n"
                + "#EXTINF:-1 group-title=\"央视\" catchup=\"flussonic\",CCTV-1\n"
                + "https://live.b.example/cctv1.m3u8\n";
        List<IptvModels.IptvChannel> a = IptvParser.parse(m3uA, "", "", "源A");
        List<IptvModels.IptvChannel> b = IptvParser.parse(m3uB, "", "", "源B");
        List<List<IptvModels.IptvChannel>> both = new java.util.ArrayList<List<IptvModels.IptvChannel>>();
        both.add(a);
        both.add(b);
        List<IptvModels.IptvChannel> merged = IptvParser.mergePlaylists(both);
        Assert.assertEquals(1, merged.size());
        IptvModels.IptvChannel ch = merged.get(0);
        Assert.assertEquals(2, ch.urls.size());
        Assert.assertEquals("源A", ch.getSourceNameForLine(0));
        Assert.assertEquals("源B", ch.getSourceNameForLine(1));
        Assert.assertTrue(ch.supportsCatchup());
        String appendUrl = IptvModels.buildCatchupUrl(ch.urls.get(0), ch.getCatchupForLine(0), 1700000000L, 1700003600L, 1700010000L);
        Assert.assertTrue(appendUrl.contains("?playseek=20231114221320-20231114231320"));
        String flussUrl = IptvModels.buildCatchupUrl(ch.urls.get(1), ch.getCatchupForLine(1), 1700000000L, 1700003600L, 1700010000L);
        Assert.assertEquals("https://live.b.example/cctv1.m3u8?utc=1700000000&lutc=1700010000", flussUrl);
    }

    @Test
    public void buildsXtreamUrlsAppliesRulesHighlightsAndLineHealth() {
        IptvModels.XtreamUrls xt = IptvParser.buildXtreamUrls("example.com:8080/", "u 1", "p&2");
        Assert.assertNotNull(xt);
        Assert.assertTrue(xt.playlistUrl.contains("/get.php?username=u%201&password=p%262"));
        Assert.assertTrue(xt.epgUrl.contains("/xmltv.php?"));

        List<IptvModels.IptvChannel> list = new java.util.ArrayList<IptvModels.IptvChannel>();
        IptvModels.IptvChannel c1 = new IptvModels.IptvChannel();
        c1.name = "CCTV-5 4K";
        c1.group = "央视";
        c1.urls.add("https://a/1.m3u8");
        IptvModels.IptvChannel c2 = new IptvModels.IptvChannel();
        c2.name = "快乐购物";
        c2.group = "购物";
        c2.urls.add("https://a/2.m3u8");
        list.add(c1);
        list.add(c2);

        IptvModels.IptvChannelRules rules = new IptvModels.IptvChannelRules();
        rules.hideKeywords.add("购物");
        rules.customGroups.addAll(IptvModels.IptvChannelRules.parseCustomGroupsText("4K体育=4K"));
        rules.epgKeywords.add("欧冠");

        List<IptvModels.IptvChannel> out = IptvParser.applyChannelRules(list, rules);
        Assert.assertEquals(1, out.size());
        Assert.assertEquals("4K体育", out.get(0).group);

        java.util.Map<String, List<IptvModels.EpgProgram>> epg = new java.util.HashMap<String, List<IptvModels.EpgProgram>>();
        IptvModels.EpgProgram p = new IptvModels.EpgProgram();
        p.title = "欧冠决赛直播";
        p.startSec = 1000L;
        p.stopSec = 5000L;
        List<IptvModels.EpgProgram> progs = new java.util.ArrayList<IptvModels.EpgProgram>();
        progs.add(p);
        epg.put("cctv54k", progs);

        List<IptvModels.EpgHighlightItem> hls = IptvParser.findEpgHighlights(out, epg, rules.epgKeywords, 2000L);
        Assert.assertEquals(1, hls.size());
        Assert.assertTrue(hls.get(0).isFollowed && hls.get(0).isLive);

        IptvModels.IptvLineHealth health = new IptvModels.IptvLineHealth();
        health.recordFailure("https://a/line0.m3u8");
        health.recordFailure("https://a/line0.m3u8");
        List<String> urls = new java.util.ArrayList<String>();
        urls.add("https://a/line0.m3u8");
        urls.add("https://a/line1.m3u8");
        Assert.assertEquals(1, health.bestLineIndex("k", urls, 0));
    }
}
