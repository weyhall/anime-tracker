package com.weyhall.animetracker.mobile;

import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;

public final class WebBridge {
    public static final String JS_INTERFACE_NAME = "YunzhongAndroid";

    public interface Listener {
        void onThemeChanged(boolean isDark);
        void onModalStateChanged(boolean isOpen);
        void onHapticRequested(String style);
        void onSettingsRequested();
        void onPageReady();
        void onVideoStateChanged(boolean isPlaying);
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Listener listener;

    public void setListener(Listener listener) {
        this.listener = listener;
    }

    @JavascriptInterface
    public void postMessage(String rawJson) {
        final BridgeMessage msg = BridgeMessage.parse(rawJson);
        if (msg == null) return;
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                Listener l = listener;
                if (l == null) return;
                switch (msg.type) {
                    case "theme":
                        l.onThemeChanged(!"light".equalsIgnoreCase(msg.value));
                        break;
                    case "modal":
                        l.onModalStateChanged(msg.open);
                        break;
                    case "haptic":
                        l.onHapticRequested(msg.style);
                        break;
                    case "settings":
                        l.onSettingsRequested();
                        break;
                    case "ready":
                        l.onPageReady();
                        break;
                    case "video":
                        l.onVideoStateChanged(msg.playing);
                        break;
                    default:
                        break;
                }
            }
        });
    }

    public static final String INJECT_SCRIPT = """
            (function() {
              if (window.__yunzhongAndroidBridgeInit) return;
              window.__yunzhongAndroidBridgeInit = true;
              document.documentElement.classList.add('android-native-app');

              try {
                var st = document.createElement('style');
                st.textContent = 'html.android-native-app *{-webkit-tap-highlight-color:transparent;}' +
                  'html.android-native-app .topbar,html.android-native-app .channel-bar,' +
                  'html.android-native-app .mobile-dock,html.android-native-app .filter-chip,' +
                  'html.android-native-app .poster-card,html.android-native-app button{user-select:none;-webkit-user-select:none;}';
                (document.head || document.documentElement).appendChild(st);
              } catch (e) {}

              function post(payload) {
                try {
                  if (window.YunzhongAndroid && typeof window.YunzhongAndroid.postMessage === 'function') {
                    window.YunzhongAndroid.postMessage(JSON.stringify(payload));
                  }
                } catch (e) {}
              }

              window.YunzhongNative = {
                openSettings: function() { post({ type: 'settings' }); },
                haptic: function(style) { post({ type: 'haptic', style: style || 'selection' }); }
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

              if (document.body) attachBodyObservers();
              else document.addEventListener('DOMContentLoaded', attachBodyObservers, { once: true });

              window.addEventListener('load', function() {
                syncTheme();
                syncModal();
                checkReady();
              });

              var lastVideoPlaying = null;
              function syncVideoState() {
                var v = document.getElementById('dplayerVideo');
                var iv = document.getElementById('iptvVideo');
                var active = (v && !v.paused && !v.ended && v.readyState >= 2)
                  || (iv && !iv.paused && !iv.ended && iv.readyState >= 2);
                var playing = !!active;
                if (playing !== lastVideoPlaying) {
                  lastVideoPlaying = playing;
                  post({ type: 'video', playing: playing });
                }
              }
              ['play', 'playing', 'pause', 'ended', 'emptied'].forEach(function(evName) {
                document.addEventListener(evName, function(ev) {
                  if (ev && ev.target && (ev.target.id === 'dplayerVideo' || ev.target.id === 'iptvVideo')) {
                    syncVideoState();
                  }
                }, true);
              });

              document.addEventListener('click', function(ev) {
                var t = ev.target && ev.target.closest ? ev.target.closest('.dock-btn, .filter-chip, .subview-tab, .view-switch-btn, .series-item, button.primary') : null;
                if (!t) return;
                post({ type: 'haptic', style: t.classList.contains('primary') ? 'light' : 'selection' });
              }, { passive: true });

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
            """;
}
