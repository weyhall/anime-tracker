package com.weyhall.animetracker.mobile;

import android.annotation.SuppressLint;
import android.app.PictureInPictureParams;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.util.Rational;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.RenderProcessGoneDetail;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.SystemBarStyle;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import com.google.android.material.bottomsheet.BottomSheetDialog;
import com.google.android.material.switchmaterial.SwitchMaterial;

public class MainActivity extends AppCompatActivity implements WebBridge.Listener {
    private FrameLayout rootContainer;
    private FrameLayout contentContainer;
    private SwipeRefreshLayout swipeRefresh;
    private WebView webView;
    private ProgressBar loadingProgress;
    private View errorOverlay;
    private TextView errorDetail;
    private View splashOverlay;
    private FrameLayout fullscreenContainer;

    private final WebBridge bridge = new WebBridge();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private ValueCallback<Uri[]> filePathCallback;

    private boolean isDarkTheme = true;
    private boolean isWebModalOpen = false;
    private boolean isVideoPlaying = false;
    private boolean splashDismissed = false;
    private String pendingLaunchUrl = null;

    private OnBackPressedCallback backCallback;

    private final ActivityResultLauncher<Intent> fileChooserLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                ValueCallback<Uri[]> cb = filePathCallback;
                filePathCallback = null;
                if (cb == null) return;
                Uri[] uris = WebChromeClient.FileChooserParams.parseResult(result.getResultCode(), result.getData());
                cb.onReceiveValue(uris);
            }
    );

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        EdgeToEdge.enable(
                this,
                SystemBarStyle.dark(Color.TRANSPARENT),
                SystemBarStyle.dark(Color.TRANSPARENT)
        );
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        rootContainer = findViewById(R.id.rootContainer);
        contentContainer = findViewById(R.id.contentContainer);
        swipeRefresh = findViewById(R.id.swipeRefresh);
        webView = findViewById(R.id.webView);
        loadingProgress = findViewById(R.id.loadingProgress);
        errorOverlay = findViewById(R.id.errorOverlay);
        errorDetail = findViewById(R.id.errorDetail);
        splashOverlay = findViewById(R.id.splashOverlay);
        fullscreenContainer = findViewById(R.id.fullscreenContainer);

        setupInsets();
        setupPredictiveBack();
        setupWebView();
        setupControls();
        applyTheme(true);
        handleIncomingIntent(getIntent());
        loadServerPage();

        mainHandler.postDelayed(this::dismissSplashIfNeeded, 3500L);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (handleIncomingIntent(intent) && webView != null && pendingLaunchUrl != null) {
            String target = pendingLaunchUrl;
            pendingLaunchUrl = null;
            webView.loadUrl(target);
        }
    }

    private boolean handleIncomingIntent(Intent intent) {
        if (intent == null || intent.getData() == null) return false;
        Uri uri = intent.getData();
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        String path = uri.getPath() == null ? "" : uri.getPath();
        if ("yunzhongtv".equals(scheme)) {
            String code = uri.getQueryParameter("code");
            String pairUrl = AppConfig.buildPairUrl(AppConfig.getServerUrl(this), code != null ? code : uri.toString());
            if (!pairUrl.isEmpty()) {
                pendingLaunchUrl = pairUrl;
                return true;
            }
            return false;
        }
        if (("https".equals(scheme) || "http".equals(scheme)) && path.startsWith("/pair")) {
            if (isSameAppHost(uri)) {
                pendingLaunchUrl = uri.toString();
                return true;
            }
            String pairUrl = AppConfig.buildPairUrl(AppConfig.getServerUrl(this), uri.toString());
            if (!pairUrl.isEmpty()) {
                pendingLaunchUrl = pairUrl;
                return true;
            }
        }
        return false;
    }

    private void setupInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer, (v, insets) -> {
            if (customView != null || isInPictureInPictureMode()) {
                contentContainer.setPadding(0, 0, 0, 0);
                return WindowInsetsCompat.CONSUMED;
            }
            Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                            | WindowInsetsCompat.Type.displayCutout()
                            | WindowInsetsCompat.Type.ime()
            );
            contentContainer.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
    }

    private void setupPredictiveBack() {
        backCallback = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                if (customView != null) {
                    exitFullscreenVideo();
                    return;
                }
                if (isWebModalOpen && webView != null) {
                    webView.evaluateJavascript(
                            "(function(){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',keyCode:27,bubbles:true}));})();",
                            null
                    );
                    return;
                }
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                }
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backCallback);
    }

    private void updateBackCallbackState() {
        if (backCallback == null) return;
        boolean shouldIntercept = customView != null
                || isWebModalOpen
                || (webView != null && webView.canGoBack());
        backCallback.setEnabled(shouldIntercept);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupWebView() {
        bridge.setListener(this);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, true);

        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(true);
        ws.setSupportMultipleWindows(true);
        ws.setJavaScriptCanOpenWindowsAutomatically(true);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        String ua = ws.getUserAgentString();
        ws.setUserAgentString((ua == null ? "" : ua) + " YunzhongTV-Android/2.0");

        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.addJavascriptInterface(bridge, WebBridge.JS_INTERFACE_NAME);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                errorOverlay.setVisibility(View.GONE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                swipeRefresh.setRefreshing(false);
                view.evaluateJavascript(WebBridge.INJECT_SCRIPT, null);
                dismissSplashIfNeeded();
                updateBackCallbackState();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) return false;
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
                if (!"http".equals(scheme) && !"https".equals(scheme) && !"about".equals(scheme)
                        && !"blob".equals(scheme) && !"data".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (ActivityNotFoundException ignored) {
                    }
                    return true;
                }
                if (request.isForMainFrame() && !isSameAppHost(uri)) {
                    openInCustomTab(uri);
                    return true;
                }
                return false;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    swipeRefresh.setRefreshing(false);
                    dismissSplashIfNeeded();
                    int code = error != null ? error.getErrorCode() : 0;
                    if (code == ERROR_HOST_LOOKUP || code == ERROR_CONNECT || code == ERROR_TIMEOUT
                            || code == ERROR_FAILED_SSL_HANDSHAKE || code == ERROR_IO) {
                        CharSequence desc = error.getDescription();
                        showErrorOverlay(desc == null ? "网络连接异常" : desc.toString());
                    }
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                Toast.makeText(MainActivity.this, "页面渲染恢复中…", Toast.LENGTH_SHORT).show();
                webView.reload();
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (isInPictureInPictureMode()) {
                    loadingProgress.setVisibility(View.GONE);
                    return;
                }
                if (newProgress >= 100) {
                    loadingProgress.setProgress(100);
                    loadingProgress.setVisibility(View.GONE);
                } else {
                    loadingProgress.setVisibility(View.VISIBLE);
                    loadingProgress.setProgress(Math.max(5, newProgress));
                }
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                fullscreenContainer.removeAllViews();
                fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                ));
                fullscreenContainer.setVisibility(View.VISIBLE);
                contentContainer.setVisibility(View.GONE);
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                setSystemBarsHidden(true);
                ViewCompat.requestApplyInsets(rootContainer);
                updateBackCallbackState();
            }

            @Override
            public void onHideCustomView() {
                exitFullscreenVideo();
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                WebView.HitTestResult hit = view.getHitTestResult();
                String extra = hit != null ? hit.getExtra() : null;
                if (extra != null && (extra.startsWith("http://") || extra.startsWith("https://"))) {
                    Uri target = Uri.parse(extra);
                    if (isSameAppHost(target)) {
                        view.loadUrl(extra);
                    } else {
                        openInCustomTab(target);
                    }
                    return false;
                }
                return false;
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = cb;
                try {
                    Intent intent = params.createIntent();
                    fileChooserLauncher.launch(intent);
                    return true;
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "未找到可用的文件选择器", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }

            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("云中TV")
                        .setMessage(message)
                        .setPositiveButton("确定", (d, w) -> result.confirm())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("云中TV")
                        .setMessage(message)
                        .setPositiveButton("确定", (d, w) -> result.confirm())
                        .setNegativeButton("取消", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, JsPromptResult result) {
                final EditText input = new EditText(MainActivity.this);
                input.setText(defaultValue);
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("云中TV")
                        .setMessage(message)
                        .setView(input)
                        .setPositiveButton("确定", (d, w) -> result.confirm(input.getText().toString()))
                        .setNegativeButton("取消", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }
        });
    }

    private void setupControls() {
        swipeRefresh.setColorSchemeColors(
                ContextCompat.getColor(this, R.color.accent_emerald),
                ContextCompat.getColor(this, R.color.accent_cyan)
        );
        swipeRefresh.setOnChildScrollUpCallback((parent, child) ->
                isWebModalOpen || customView != null || webView.getScrollY() > 0
        );
        swipeRefresh.setOnRefreshListener(() -> {
            if (AppConfig.isHapticsEnabled(this)) {
                rootContainer.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
            }
            if (webView.getUrl() != null) {
                webView.reload();
            } else {
                loadServerPage();
            }
        });

        findViewById(R.id.btnRetry).setOnClickListener(v -> loadServerPage());
        findViewById(R.id.btnErrorSettings).setOnClickListener(v -> showSettingsBottomSheet());
    }

    private void exitFullscreenVideo() {
        if (customView == null) return;
        fullscreenContainer.setVisibility(View.GONE);
        fullscreenContainer.removeAllViews();
        customView = null;
        if (customViewCallback != null) {
            try { customViewCallback.onCustomViewHidden(); } catch (Exception ignored) {}
            customViewCallback = null;
        }
        contentContainer.setVisibility(View.VISIBLE);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        setSystemBarsHidden(false);
        ViewCompat.requestApplyInsets(rootContainer);
        updateBackCallbackState();
    }

    private void setSystemBarsHidden(boolean hidden) {
        WindowInsetsControllerCompat ctrl = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (ctrl == null) return;
        if (hidden) {
            ctrl.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            ctrl.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            ctrl.show(WindowInsetsCompat.Type.systemBars());
        }
    }

    private void applyTheme(boolean dark) {
        isDarkTheme = dark;
        int bg = ContextCompat.getColor(this, dark ? R.color.bg_dark : R.color.bg_light);
        rootContainer.setBackgroundColor(bg);
        webView.setBackgroundColor(bg);
        WindowInsetsControllerCompat ctrl = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (ctrl != null) {
            ctrl.setAppearanceLightStatusBars(!dark);
            ctrl.setAppearanceLightNavigationBars(!dark);
        }
    }

    private void loadServerPage() {
        errorOverlay.setVisibility(View.GONE);
        if (pendingLaunchUrl != null && !pendingLaunchUrl.isEmpty()) {
            String target = pendingLaunchUrl;
            pendingLaunchUrl = null;
            webView.loadUrl(target);
            return;
        }
        webView.loadUrl(AppConfig.getServerUrl(this));
    }

    private void showErrorOverlay(String reason) {
        errorDetail.setText(reason + "\n当前地址：" + AppConfig.getServerUrl(this));
        errorOverlay.setVisibility(View.VISIBLE);
    }

    private void dismissSplashIfNeeded() {
        if (splashDismissed) return;
        splashDismissed = true;
        splashOverlay.animate()
                .alpha(0f)
                .setDuration(260L)
                .withEndAction(() -> splashOverlay.setVisibility(View.GONE))
                .start();
    }

    private boolean isSameAppHost(Uri target) {
        try {
            Uri base = Uri.parse(AppConfig.getServerUrl(this));
            String th = target.getHost();
            String bh = base.getHost();
            return th != null && bh != null && th.equalsIgnoreCase(bh);
        } catch (Exception e) {
            return false;
        }
    }

    private void openInCustomTab(Uri uri) {
        try {
            CustomTabsIntent customTabs = new CustomTabsIntent.Builder()
                    .setShowTitle(true)
                    .build();
            customTabs.launchUrl(this, uri);
        } catch (Exception e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException ignored) {
            }
        }
    }

    private void showSettingsBottomSheet() {
        BottomSheetDialog sheet = new BottomSheetDialog(this);
        View view = getLayoutInflater().inflate(R.layout.sheet_settings, null);
        sheet.setContentView(view);

        TextView tvVersion = view.findViewById(R.id.tvVersionInfo);
        EditText etUrl = view.findViewById(R.id.etServerUrl);
        Button btnSave = view.findViewById(R.id.btnSaveServer);
        Button btnReset = view.findViewById(R.id.btnResetServer);
        SwitchMaterial switchHaptics = view.findViewById(R.id.switchHaptics);
        Button btnPairTv = view.findViewById(R.id.btnPairTv);
        Button btnReload = view.findViewById(R.id.btnReloadPage);
        Button btnClearCache = view.findViewById(R.id.btnClearCache);

        tvVersion.setText("v" + getVersionName() + " · Android 17 (API 37) 适配");
        etUrl.setText(AppConfig.getServerUrl(this));
        switchHaptics.setChecked(AppConfig.isHapticsEnabled(this));

        switchHaptics.setOnCheckedChangeListener((buttonView, isChecked) ->
                AppConfig.setHapticsEnabled(MainActivity.this, isChecked)
        );

        btnSave.setOnClickListener(v -> {
            String saved = AppConfig.setServerUrl(MainActivity.this, etUrl.getText().toString());
            etUrl.setText(saved);
            sheet.dismiss();
            loadServerPage();
            Toast.makeText(MainActivity.this, "服务地址已更新", Toast.LENGTH_SHORT).show();
        });

        btnReset.setOnClickListener(v -> {
            String saved = AppConfig.setServerUrl(MainActivity.this, AppConfig.DEFAULT_SERVER_URL);
            etUrl.setText(saved);
            sheet.dismiss();
            loadServerPage();
            Toast.makeText(MainActivity.this, "已恢复默认地址", Toast.LENGTH_SHORT).show();
        });

        btnPairTv.setOnClickListener(v -> {
            sheet.dismiss();
            showPairTvDialog();
        });

        btnReload.setOnClickListener(v -> {
            sheet.dismiss();
            if (webView.getUrl() != null) webView.reload();
            else loadServerPage();
        });

        btnClearCache.setOnClickListener(v -> {
            webView.clearCache(true);
            sheet.dismiss();
            if (webView.getUrl() != null) webView.reload();
            Toast.makeText(MainActivity.this, "网页缓存已清除", Toast.LENGTH_SHORT).show();
        });

        sheet.show();
    }

    private void showPairTvDialog() {
        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setHint("请输入电视端 6 位配对码（如 ABC-123）");
        int pad = Math.round(16 * getResources().getDisplayMetrics().density);
        input.setPadding(pad, pad, pad, pad);
        new AlertDialog.Builder(this)
                .setTitle("授权电视端登录")
                .setMessage("输入电视屏幕上的 6 位配对码，使用当前手机登录态一键授权")
                .setView(input)
                .setPositiveButton("前往授权", (d, w) -> {
                    String pairUrl = AppConfig.buildPairUrl(AppConfig.getServerUrl(this), input.getText().toString());
                    if (pairUrl.isEmpty()) {
                        Toast.makeText(this, "配对码格式不正确（应为 6 位字母或数字）", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    errorOverlay.setVisibility(View.GONE);
                    webView.loadUrl(pairUrl);
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private String getVersionName() {
        try {
            PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
            return pi.versionName == null ? "2.0.0" : pi.versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "2.0.0";
        }
    }

    private void updatePipParams(boolean playing) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) return;
            PictureInPictureParams.Builder builder = new PictureInPictureParams.Builder()
                    .setAspectRatio(new Rational(16, 9));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                builder.setAutoEnterEnabled(playing);
            }
            setPictureInPictureParams(builder.build());
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && Build.VERSION.SDK_INT < Build.VERSION_CODES.S && isVideoPlaying) {
            try {
                if (getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) {
                    enterPictureInPictureMode(new PictureInPictureParams.Builder()
                            .setAspectRatio(new Rational(16, 9))
                            .build());
                }
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, @NonNull Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        swipeRefresh.setEnabled(!isInPictureInPictureMode && !isWebModalOpen);
        if (isInPictureInPictureMode) {
            loadingProgress.setVisibility(View.GONE);
        }
        ViewCompat.requestApplyInsets(rootContainer);
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        ViewCompat.requestApplyInsets(rootContainer);
    }

    @Override
    public void onThemeChanged(boolean isDark) {
        applyTheme(isDark);
    }

    @Override
    public void onModalStateChanged(boolean isOpen) {
        isWebModalOpen = isOpen;
        swipeRefresh.setEnabled(!isOpen && !isInPictureInPictureMode());
        updateBackCallbackState();
    }

    @Override
    public void onHapticRequested(String style) {
        if (!AppConfig.isHapticsEnabled(this)) return;
        int flag = "medium".equals(style)
                ? HapticFeedbackConstants.LONG_PRESS
                : HapticFeedbackConstants.KEYBOARD_TAP;
        rootContainer.performHapticFeedback(flag);
    }

    @Override
    public void onSettingsRequested() {
        showSettingsBottomSheet();
    }

    @Override
    public void onPageReady() {
        dismissSplashIfNeeded();
    }

    @Override
    public void onVideoStateChanged(boolean playing) {
        isVideoPlaying = playing;
        updatePipParams(playing);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        if (webView != null && !isInPictureInPictureMode()) {
            webView.onPause();
        }
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        bridge.setListener(null);
        if (webView != null) {
            webView.removeJavascriptInterface(WebBridge.JS_INTERFACE_NAME);
            webView.destroy();
        }
        super.onDestroy();
    }
}
