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

        // 6. Search keyword normalization & fallback candidates
        expect(PlaySearchKeywordHelper.searchCandidates(title: "超辉夜姬！").contains("超辉夜姬"), "Keyword helper strips trailing exclamation mark")
        expect(PlaySearchKeywordHelper.searchCandidates(title: "葬送的芙莉莲 第二季").contains("葬送的芙莉莲"), "Keyword helper strips season suffix")
        expect(PlaySearchKeywordHelper.searchCandidates(title: "名侦探柯南：百万美元的五棱星").contains("名侦探柯南"), "Keyword helper extracts main prefix before colon")

        // 7. PlaySourceResult.fromDict picks largest m3u8 group instead of first trailer
        let srDict: [String: Any] = [
            "source": "demo",
            "sourceName": "测试源",
            "title": "测试作品",
            "groups": [
                [["label": "预告", "url": "https://cdn.example.com/pv.m3u8"]],
                (1...12).map { ["label": "第\($0)集", "url": "https://cdn.example.com/\($0).m3u8"] }
            ]
        ]
        let parsedSr = PlaySourceResult.fromDict(srDict)
        expect(parsedSr.episodes.count == 12, "PlaySourceResult.fromDict picks 12-ep m3u8 group over 1-ep trailer")

        // 8. PlayProgress.enriched backfills cover from matching MediaItem
        let libItem = MediaItem(id: "item-1", isSaved: true, mediaType: "anime", title: "凡人修仙传", cover: "https://img.example.com/frxxz.jpg", bgmId: 999)
        let bareProg = PlayProgress(key: "legacy-key", title: "凡人修仙传！", mediaType: "anime", cover: "", position: 120, duration: 1200)
        let enriched = bareProg.enriched(from: [libItem])
        expect(enriched.cover == "https://img.example.com/frxxz.jpg" && enriched.bgmId == 999, "PlayProgress.enriched backfills cover and bgmId")

        // 9. LocalM3u8Cleaner round-trip, ad removal & master rewrite
        let origUrl = URL(string: "https://cdn.main.example/vod/123/index.m3u8")!
        let customUrl = LocalM3u8Cleaner.customURL(for: origUrl)
        expect(customUrl?.absoluteString == "yzclean-https://cdn.main.example/vod/123/index.m3u8", "LocalM3u8Cleaner builds custom scheme URL")
        expect(customUrl.flatMap { LocalM3u8Cleaner.originalURL(for: $0) } == origUrl, "LocalM3u8Cleaner restores original URL")

        let mediaM3u8 = """
        #EXTM3U
        #EXT-X-TARGETDURATION:10
        #EXTINF:10.0,
        seg001.ts
        #EXTINF:10.0,
        seg002.ts
        #EXT-X-DISCONTINUITY
        #EXTINF:6.0,
        https://ads.evil.example/preroll/ad001.ts
        #EXT-X-DISCONTINUITY
        #EXTINF:10.0,
        seg003.ts
        #EXT-X-ENDLIST
        """
        let cleanedMedia = LocalM3u8Cleaner.clean(rawText: mediaM3u8, baseUrl: origUrl)
        expect(cleanedMedia.removedSegments == 1 && !cleanedMedia.text.contains("ads.evil.example") && cleanedMedia.text.contains("https://cdn.main.example/vod/123/seg001.ts"), "LocalM3u8Cleaner strips ad discontinuity and resolves relative URLs")

        let masterM3u8 = """
        #EXTM3U
        #EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1920x1080
        1080p/index.m3u8
        """
        let cleanedMaster = LocalM3u8Cleaner.clean(rawText: masterM3u8, baseUrl: origUrl)
        expect(cleanedMaster.isMaster && cleanedMaster.text.contains("yzclean-https://cdn.main.example/vod/123/1080p/index.m3u8"), "LocalM3u8Cleaner rewrites master variant URLs")

        // 10. Multi-season SeriesRelation decoding & keyword helper
        let seasonDict: [String: Any] = [
            "id": 3625,
            "tmdbId": 1399,
            "tmdbType": "tv",
            "seasonNumber": 2,
            "isSeason": true,
            "source": "tmdb",
            "title": "第 2 季",
            "eps": 10
        ]
        let decodedSeason = SeriesRelation.fromDict(seasonDict)
        expect(decodedSeason != nil && decodedSeason?.isSeason == true && decodedSeason?.id == "tmdb:tv:1399:s2", "SeriesRelation preserves isSeason with unique season id")
        expect(PlaySearchKeywordHelper.extractSeasonNumber(from: "权力的游戏第二季") == 2, "extractSeasonNumber parses Chinese season numeral")
        expect(PlaySearchKeywordHelper.extractSeasonNumber(from: "Game of Thrones Season 8") == 8, "extractSeasonNumber parses English Season N")
        expect(PlaySearchKeywordHelper.seasonSearchKeyword(baseTitle: "权力的游戏", seasonNumber: 3) == "权力的游戏 第三季", "seasonSearchKeyword builds Chinese season query")

        // 11. IPTV per-line HTTP headers & legacy IptvSource decoding
        let hdrM3u = """
        #EXTM3U
        #EXTINF:-1 group-title="体育",CCTV-5
        #EXTVLCOPT:http-user-agent=VlcAgent/1.0
        #EXTVLCOPT:http-referrer=https://www.yangshipin.cn/
        https://live.example.com/c5-vlc.m3u8
        #EXTINF:-1 group-title="体育",CCTV-5
        #KODIPROP:inputstream.adaptive.stream_headers=User-Agent=KodiAgent%2F2.0&Referer=https%3A%2F%2Fkodi.example%2F
        https://live.example.com/c5-kodi.m3u8
        #EXTINF:-1 group-title="体育" user-agent="AttrAgent/3.0" referer="https://attr.example/",CCTV-5
        https://live.example.com/c5-attr.m3u8
        #EXTINF:-1 group-title="体育",CCTV-5
        https://live.example.com/c5-pipe.m3u8|User-Agent=PipeAgent%2F4.0&Referer=https%3A%2F%2Fpipe.example%2F
        #EXTINF:-1 group-title="体育",CCTV-5
        https://live.example.com/c5-default.m3u8
        """
        let hdrChannels = IptvParser.parse(hdrM3u, defaultUserAgent: "SrcAgent/9.0", defaultReferer: "https://src.example/")
        expect(hdrChannels.count == 1 && hdrChannels[0].urls.count == 5, "Header M3U merges 5 lines")
        expect(hdrChannels[0].headers(at: 0)["User-Agent"] == "VlcAgent/1.0" && hdrChannels[0].headers(at: 0)["Referer"] == "https://www.yangshipin.cn/", "EXTVLCOPT headers parsed")
        expect(hdrChannels[0].headers(at: 1)["User-Agent"] == "KodiAgent/2.0" && hdrChannels[0].headers(at: 1)["Referer"] == "https://kodi.example/", "KODIPROP headers decoded")
        expect(hdrChannels[0].headers(at: 2)["User-Agent"] == "AttrAgent/3.0" && hdrChannels[0].headers(at: 2)["Referer"] == "https://attr.example/", "EXTINF inline headers parsed")
        expect(hdrChannels[0].headers(at: 3)["User-Agent"] == "PipeAgent/4.0" && hdrChannels[0].headers(at: 3)["Referer"] == "https://pipe.example/", "URL pipe headers decoded")
        expect(hdrChannels[0].headers(at: 4)["User-Agent"] == "SrcAgent/9.0" && hdrChannels[0].headers(at: 4)["Referer"] == "https://src.example/", "Source default headers fallback")

        let hdrTxt = "央视频道,#genre#\nCCTV-1,https://live.example.com/c1.m3u8$高清|User-Agent=TxtAgent%2F1.0&Referer=https%3A%2F%2Ftxt.example%2F"
        let hdrTxtChannels = IptvParser.parse(hdrTxt)
        expect(hdrTxtChannels.count == 1 && hdrTxtChannels[0].urls[0] == "https://live.example.com/c1.m3u8" && hdrTxtChannels[0].headers(at: 0)["User-Agent"] == "TxtAgent/1.0", "TXT strips $label and parses pipe headers")

        let legacyJson = #"{"id":"s1","name":"旧源","url":"https://example.com/old.m3u"}"#.data(using: .utf8)!
        let decodedLegacy = try? JSONDecoder().decode(IptvSource.self, from: legacyJson)
        expect(decodedLegacy?.id == "s1" && decodedLegacy?.userAgent == "" && decodedLegacy?.referer == "", "Legacy IptvSource JSON decodes with empty headers")

        // 12. Catch-up attributes, URL builder, multi-source merge & SkipSegment
        let cuM3u = """
        #EXTM3U
        #EXTINF:-1 group-title="央视" catchup="append" catchup-source="?playseek=${(b)yyyyMMddHHmmss}-${(e)yyyyMMddHHmmss}" catchup-days="7",CCTV-1
        https://live.a.example/cctv1.m3u8
        """
        let cuM3u2 = """
        #EXTM3U
        #EXTINF:-1 group-title="央视" catchup="flussonic",CCTV-1
        https://live.b.example/cctv1.m3u8
        """
        let parsedA = IptvParser.parse(cuM3u, sourceName: "源A")
        let parsedB = IptvParser.parse(cuM3u2, sourceName: "源B")
        let mergedCu = IptvParser.mergePlaylists([parsedA, parsedB])
        expect(mergedCu.count == 1 && mergedCu[0].urls.count == 2 && mergedCu[0].sourceName(at: 0) == "源A" && mergedCu[0].sourceName(at: 1) == "源B", "mergePlaylists merges channels and keeps source names")
        let cuAppend = IptvCatchupHelper.buildUrl(baseUrl: "https://live.a.example/cctv1.m3u8", config: mergedCu[0].catchup(at: 0), startSec: 1700000000, endSec: 1700003600, nowSec: 1700010000)
        expect(cuAppend != nil && cuAppend!.contains("?playseek=20231114221320-20231114231320"), "IptvCatchupHelper formats append pattern")
        let cuFluss = IptvCatchupHelper.buildUrl(baseUrl: "https://live.b.example/cctv1.m3u8", config: mergedCu[0].catchup(at: 1), startSec: 1700000000, endSec: 1700003600, nowSec: 1700010000)
        expect(cuFluss == "https://live.b.example/cctv1.m3u8?utc=1700000000&lutc=1700010000", "IptvCatchupHelper builds flussonic URL")
        let seg = SkipSegment.fromDict(["type": "intro", "label": "片头", "startSec": 12.5, "endSec": 95.0])
        expect(seg != nil && seg?.label == "片头" && seg?.endSec == 95.0, "SkipSegment.fromDict decodes valid segment")

        // 13. SmartImportHelper & WatchStatsHelper
        expect(SmartImportHelper.detectKind(content: "#EXTM3U\n#EXTINF:-1,CCTV-1\nhttps://a/1.m3u8") == .iptvPlaylist, "SmartImportHelper detects M3U playlist")
        expect(SmartImportHelper.detectKind(content: "", sourceUrl: "https://example.com/epg.xml.gz") == .epgXml, "SmartImportHelper detects XMLTV EPG URL")
        expect(SmartImportHelper.detectKind(content: #"{"iptvSources":[{"name":"S1","url":"https://a/1.m3u"}]}"#) == .backupJson, "SmartImportHelper detects backup JSON")
        let importLink = SmartImportHelper.parseImportDeepLink(URL(string: "yunzhongtv://import?src=https%3A%2F%2Fexample.com%2Flive.m3u&name=Home")!)
        expect(importLink?.src == "https://example.com/live.m3u" && importLink?.name == "Home", "SmartImportHelper parses import deep link")
        let buckets: [String: DailyWatchBucket] = [
            "2026-12-25": DailyWatchBucket(date: "2026-12-25", seconds: 1200, anime: 1200),
            "2026-12-26": DailyWatchBucket(date: "2026-12-26", seconds: 1800, movie: 1800)
        ]
        let ws = WatchStatsHelper.summarize(buckets: buckets, today: "2026-12-26")
        expect(ws.todaySeconds == 1800 && ws.weekSeconds == 3000 && ws.streakDays == 2 && ws.last7Days.count == 7, "WatchStatsHelper summarizes 7-day window and streak")
        expect(WatchStatsHelper.formatDuration(3900) == "1小时5分", "WatchStatsHelper formats hours and minutes")

        // 14. HulTV-inspired Xtream URLs, Channel Rules, EPG Highlights & Line Health
        let xt = IptvParser.buildXtreamUrls(server: "example.com:8080/", username: "u 1", password: "p&2")
        expect(xt != nil && xt!.playlistUrl.contains("/get.php?username=u%201&password=p%262") && xt!.epgUrl.contains("/xmltv.php?"), "buildXtreamUrls builds encoded playlist and EPG URLs")
        let ruleChs = [
            IptvChannel(name: "CCTV-5 4K", group: "央视", logo: "", urls: ["https://a/1.m3u8"]),
            IptvChannel(name: "快乐购物", group: "购物", logo: "", urls: ["https://a/2.m3u8"])
        ]
        let rules = IptvChannelRules(hideKeywords: ["购物"], customGroups: [IptvCustomGroupRule(group: "4K体育", keywords: ["4K"])], epgKeywords: ["欧冠"])
        let filteredChs = IptvParser.applyChannelRules(ruleChs, rules: rules)
        expect(filteredChs.count == 1 && filteredChs[0].group == "4K体育", "applyChannelRules hides shopping and groups 4K")
        let hlEpg: [String: [EpgProgram]] = ["cctv54k": [EpgProgram(start: 1000, end: 5000, title: "欧冠决赛直播")]]
        let hls = IptvParser.findEpgHighlights(channels: filteredChs, epgMap: hlEpg, followedKeywords: ["欧冠"], nowSec: 2000)
        expect(hls.count == 1 && hls[0].isFollowed && hls[0].isLive, "findEpgHighlights matches followed live programme")
        let tracker = IptvLineHealthTracker()
        tracker.recordFailure(url: "https://a/line0.m3u8")
        tracker.recordFailure(url: "https://a/line0.m3u8")
        expect(tracker.bestLineIndex(channelKey: "k", urls: ["https://a/line0.m3u8", "https://a/line1.m3u8"]) == 1, "IptvLineHealthTracker prefers healthy backup line")

        print("Summary: \(passed) passed, \(failed) failed")
        if failed > 0 { exit(1) }
    }
}
