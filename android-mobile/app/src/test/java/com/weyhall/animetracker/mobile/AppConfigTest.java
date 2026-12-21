package com.weyhall.animetracker.mobile;

import org.junit.Assert;
import org.junit.Test;

public class AppConfigTest {
    @Test
    public void normalizesServerUrlsSafely() {
        Assert.assertEquals(AppConfig.DEFAULT_SERVER_URL, AppConfig.normalizeServerUrl(null));
        Assert.assertEquals(AppConfig.DEFAULT_SERVER_URL, AppConfig.normalizeServerUrl("   "));
        Assert.assertEquals("https://tv.1007.us.ci", AppConfig.normalizeServerUrl("tv.1007.us.ci"));
        Assert.assertEquals("https://tv.1007.us.ci/", AppConfig.normalizeServerUrl("  https://tv.1007.us.ci/  "));
        Assert.assertEquals("http://192.168.1.20:8787", AppConfig.normalizeServerUrl("http://192.168.1.20:8787"));
        Assert.assertEquals(AppConfig.DEFAULT_SERVER_URL, AppConfig.normalizeServerUrl("javascript:alert(1)"));
        Assert.assertEquals(AppConfig.DEFAULT_SERVER_URL, AppConfig.normalizeServerUrl("file:///etc/passwd"));
    }

    @Test
    public void parsesBridgeMessages() {
        BridgeMessage theme = BridgeMessage.parse("{\"type\":\"theme\",\"value\":\"light\"}");
        Assert.assertNotNull(theme);
        Assert.assertEquals("theme", theme.type);
        Assert.assertEquals("light", theme.value);

        BridgeMessage modal = BridgeMessage.parse("{\"type\":\"modal\",\"open\":true}");
        Assert.assertNotNull(modal);
        Assert.assertEquals("modal", modal.type);
        Assert.assertTrue(modal.open);

        BridgeMessage video = BridgeMessage.parse("{\"type\":\"video\",\"playing\":true}");
        Assert.assertNotNull(video);
        Assert.assertEquals("video", video.type);
        Assert.assertTrue(video.playing);

        BridgeMessage haptic = BridgeMessage.parse("{\"type\":\"haptic\",\"style\":\"medium\"}");
        Assert.assertNotNull(haptic);
        Assert.assertEquals("haptic", haptic.type);
        Assert.assertEquals("medium", haptic.style);

        Assert.assertNull(BridgeMessage.parse(""));
        Assert.assertNull(BridgeMessage.parse("not-json"));
        Assert.assertNull(BridgeMessage.parse("{\"value\":\"only\"}"));
    }

    @Test
    public void normalizesPairCodesAndBuildsPairUrls() {
        Assert.assertEquals("AB3-K9P", AppConfig.normalizePairCode("ab3k9p"));
        Assert.assertEquals("AB3-K9P", AppConfig.normalizePairCode(" AB3-K9P "));
        Assert.assertEquals("AB3-K9P", AppConfig.normalizePairCode("https://tv.1007.us.ci/pair?code=AB3-K9P"));
        Assert.assertEquals("AB3-K9P", AppConfig.normalizePairCode("yunzhongtv://pair?code=ab3-k9p"));
        Assert.assertEquals("", AppConfig.normalizePairCode("12345"));
        Assert.assertEquals("", AppConfig.normalizePairCode("https://example.com"));

        Assert.assertEquals(
                "https://tv.1007.us.ci/pair?code=AB3-K9P",
                AppConfig.buildPairUrl("https://tv.1007.us.ci/", "ab3k9p")
        );
        Assert.assertEquals("", AppConfig.buildPairUrl("https://tv.1007.us.ci/", "bad"));
    }
}
