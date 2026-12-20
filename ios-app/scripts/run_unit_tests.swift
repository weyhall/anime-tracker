import Foundation

@main
struct TestRunner {
    static func main() {
        var passed = 0
        var failed = 0

        func expect(_ condition: @autoclosure () -> Bool, _ message: String) {
            if condition() {
                passed += 1
                print("  ✓ \(message)")
            } else {
                failed += 1
                fputs("  ✗ FAIL: \(message)\n", stderr)
            }
        }

        print("Running YunzhongTV iOS v3.0.0 unit tests...")

        // 1. M3U & TXT parsing
        let m3u = """
        #EXTM3U
        #EXTINF:-1 tvg-logo="https://img.example.com/cctv1.png" group-title="央视",CCTV-1
        https://live.example.com/cctv1-a.m3u8
        #EXTINF:-1 group-title="央视",CCTV-1
        https://live.example.com/cctv1-b.m3u8
        """
        let m3uChannels = IptvParser.parse(m3u)
        expect(m3uChannels.count == 1 && m3uChannels[0].urls.count == 2, "M3U groups backup streams")

        let txt = "卫视频道,#genre#\n湖南卫视,http://a/1.m3u8#http://b/2.m3u8"
        let txtChannels = IptvParser.parse(txt)
        expect(txtChannels.count == 1 && txtChannels[0].group == "卫视频道" && txtChannels[0].urls.count == 2, "TXT parses #genre# and backup URLs")

        // 2. Episode chunking & matching
        let chunks = PlaySourceResult.buildEpisodeChunks(total: 125, chunkSize: 50)
        expect(chunks.count == 3 && chunks[2].label == "101-125", "buildEpisodeChunks splits 125 into 3 ranges")
        expect(PlaySourceResult.chunkIndex(forEpisodeIndex: 105, total: 125, chunkSize: 50) == 2, "chunkIndex locates episode 105")
        let epIdx = PlaySourceResult.findMatchingEpisodeIndex(
            eps: [PlayEpisode(label: "第0170集", url: "u1"), PlayEpisode(label: "第0171集", url: "u2")],
            targetLabel: "第171集",
            fallbackIdx: 0
        )
        expect(epIdx == 1, "findMatchingEpisodeIndex matches 第171集 to 第0171集")

        // 3. M3U8 quality parser & EPG normalizer
        let m3u8 = "#EXT-X-STREAM-INF:BANDWIDTH=8000000,RESOLUTION=3840x2160\n4k.m3u8"
        expect(PlaySourceResult.parseM3u8QualityLabel(from: m3u8) == "4K", "parseM3u8QualityLabel detects 4K")
        expect(EpgHelper.normalizeChannelKey("CCTV-1 HD") == "cctv1", "EpgHelper normalizes channel key")

        // 4. PlayProgress ratio & MediaItem mapping
        let pp = PlayProgress(key: "k1", title: "测试番剧", mediaType: "anime", position: 300, duration: 1200)
        expect(abs(pp.progressRatio - 0.25) < 0.001 && pp.toMediaItem().title == "测试番剧", "PlayProgress computes ratio")

        // 5. QR pairing code extraction
        expect(QrCodeHelper.extractPairCode(from: "https://tv.1007.us.ci/pair?code=AB3-K9P") == "AB3-K9P", "QrCodeHelper parses pair URL")
        expect(QrCodeHelper.extractPairCode(from: "ab3k9p") == "AB3-K9P", "QrCodeHelper parses bare 6-char code")
        expect(QrCodeHelper.extractPairCode(from: "https://example.com") == nil, "QrCodeHelper rejects unrelated URL")

        print("Summary: \(passed) passed, \(failed) failed")
        if failed > 0 { exit(1) }
    }
}
