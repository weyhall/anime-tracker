import Foundation
import WebKit

protocol WebBridgeDelegate: AnyObject {
    func webBridgeDidUpdateTheme(isDark: Bool)
    func webBridgeDidChangeModalState(isOpen: Bool)
    func webBridgeDidTriggerHaptic(style: String)
    func webBridgeDidRequestSettings()
    func webBridgeDidSignalPageReady()
    func webBridgeDidChangePlaybackState(isPlaying: Bool)
}

private final class WeakScriptProxy: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?

    init(_ target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

final class WebBridge: NSObject, WKScriptMessageHandler {
    static let handlerName = "yunzhongBridge"

    weak var delegate: WebBridgeDelegate?

    func install(on userContentController: WKUserContentController) {
        userContentController.add(WeakScriptProxy(self), name: Self.handlerName)
        let script = WKUserScript(
            source: Self.bridgeScriptSource,
            injectionTime: .atDocumentEnd,
            forMainFrameOnly: true
        )
        userContentController.addUserScript(script)
    }

    func uninstall(from userContentController: WKUserContentController) {
        userContentController.removeScriptMessageHandler(forName: Self.handlerName)
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard message.name == Self.handlerName,
              let dict = message.body as? [String: Any],
              let type = dict["type"] as? String else {
            return
        }
        switch type {
        case "theme":
            let value = dict["value"] as? String ?? "dark"
            delegate?.webBridgeDidUpdateTheme(isDark: value != "light")
        case "modal":
            let isOpen = dict["open"] as? Bool ?? false
            delegate?.webBridgeDidChangeModalState(isOpen: isOpen)
        case "haptic":
            let style = dict["style"] as? String ?? "selection"
            delegate?.webBridgeDidTriggerHaptic(style: style)
        case "settings":
            delegate?.webBridgeDidRequestSettings()
        case "ready":
            delegate?.webBridgeDidSignalPageReady()
        case "playback":
            let playing = dict["playing"] as? Bool ?? false
            delegate?.webBridgeDidChangePlaybackState(isPlaying: playing)
        default:
            break
        }
    }

    private static let bridgeScriptSource = """
    (function() {
      if (window.__yunzhongBridgeInit) return;
      window.__yunzhongBridgeInit = true;
      document.documentElement.classList.add('ios-native-app', 'ios26-native-app');

      if (!document.getElementById('yunzhong-ios26-style')) {
        var styleEl = document.createElement('style');
        styleEl.id = 'yunzhong-ios26-style';
        styleEl.textContent = '.dock-btn,.brand,.filter-chip,.subview-tab,.dplayer-source,.dplayer-ep,button{-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;}';
        (document.head || document.documentElement).appendChild(styleEl);
      }

      function post(payload) {
        try {
          var handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.yunzhongBridge;
          if (handler) handler.postMessage(payload);
        } catch (e) {}
      }

      var lastPlaying = null;
      function setPlaying(playing) {
        var next = !!playing;
        if (next === lastPlaying) return;
        lastPlaying = next;
        post({ type: 'playback', playing: next });
      }

      window.YunzhongNative = {
        platform: 'ios26',
        version: '2.0.0',
        openSettings: function() { post({ type: 'settings' }); },
        haptic: function(style) { post({ type: 'haptic', style: style || 'selection' }); },
        setPlaying: setPlaying
      };

      var lastTheme = null;
      function syncTheme() {
        var theme = document.documentElement.getAttribute('data-theme');
        if (!theme && window.matchMedia) {
          theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        theme = theme === 'light' ? 'light' : 'dark';
        if (theme !== lastTheme) {
          lastTheme = theme;
          post({ type: 'theme', value: theme });
        }
      }

      var lastModal = null;
      function syncModal() {
        var isOpen = !!(document.body && document.body.classList.contains('modal-open'));
        if (isOpen !== lastModal) {
          lastModal = isOpen;
          post({ type: 'modal', open: isOpen });
        }
      }

      var readySent = false;
      function checkReady() {
        if (readySent) return;
        var appView = document.getElementById('appView');
        if ((appView && !appView.classList.contains('hidden')) || document.readyState === 'complete') {
          readySent = true;
          post({ type: 'ready' });
        }
      }

      syncTheme();
      syncModal();
      checkReady();

      try {
        new MutationObserver(function() {
          syncTheme();
          checkReady();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      } catch (e) {}

      function attachBodyObservers() {
        if (!document.body) return;
        syncModal();
        try {
          new MutationObserver(syncModal).observe(document.body, { attributes: true, attributeFilter: ['class'] });
        } catch (e) {}
        var appView = document.getElementById('appView');
        if (appView) {
          try {
            new MutationObserver(checkReady).observe(appView, { attributes: true, attributeFilter: ['class'] });
          } catch (e) {}
        }
      }

      if (document.body) {
        attachBodyObservers();
      } else {
        document.addEventListener('DOMContentLoaded', attachBodyObservers, { once: true });
      }
      window.addEventListener('load', function() {
        syncTheme();
        syncModal();
        checkReady();
      });

      document.addEventListener('click', function(ev) {
        var t = ev.target && ev.target.closest ? ev.target.closest('.dock-btn, .filter-chip, .subview-tab, .view-switch-btn, .series-item, .dplayer-source, .dplayer-ep, #dplayerSkipBtn, .search-history-item, button.primary') : null;
        if (!t) return;
        var isPrimary = t.classList.contains('primary') || t.id === 'dplayerSkipBtn';
        post({ type: 'haptic', style: isPrimary ? 'light' : 'selection' });
      }, { passive: true });

      ['play', 'playing', 'pause', 'ended', 'emptied'].forEach(function(evtName) {
        document.addEventListener(evtName, function(ev) {
          var target = ev.target;
          if (!target || target.tagName !== 'VIDEO') return;
          setPlaying(evtName === 'play' || evtName === 'playing');
        }, true);
      });

      var pressTimer = null;
      document.addEventListener('touchstart', function(ev) {
        var brand = ev.target && ev.target.closest ? ev.target.closest('.brand') : null;
        if (!brand) return;
        clearTimeout(pressTimer);
        pressTimer = setTimeout(function() {
          post({ type: 'haptic', style: 'medium' });
          post({ type: 'settings' });
        }, 580);
      }, { passive: true });
      ['touchend', 'touchcancel', 'touchmove'].forEach(function(evtName) {
        document.addEventListener(evtName, function() {
          clearTimeout(pressTimer);
        }, { passive: true });
      });
    })();
    """
}
