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
}
