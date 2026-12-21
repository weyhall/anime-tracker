package com.weyhall.animetracker.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.os.Handler;
import android.os.Looper;
import android.util.AttributeSet;
import android.view.View;

import java.util.ArrayList;
import java.util.List;

/**
 * Lightweight Danmaku canvas overlay synchronized with player position.
 * Mirrors tvOS DanmakuOverlayView: 10 scroll lanes + top/bottom fixed rows, capped at 45 items/frame.
 */
public class DanmakuOverlayView extends View {
    public interface TimeProvider {
        long getPositionMs();
        boolean isPlaying();
    }

    private static final int LANE_COUNT = 10;
    private static final int MAX_VISIBLE = 45;
    private static final double SCROLL_DURATION_SEC = 8.5;
    private static final double FIXED_DURATION_SEC = 4.0;
    private static final long FRAME_INTERVAL_MS = 33L;

    private final Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint strokePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final List<Models.DanmakuComment> comments = new ArrayList<>();

    private TimeProvider timeProvider = null;
    private boolean enabled = false;
    private float opacity = 0.85f;
    private boolean loopRunning = false;

    private final Runnable frameTask = new Runnable() {
        @Override
        public void run() {
            if (!loopRunning || !enabled || comments.isEmpty()) {
                loopRunning = false;
                return;
            }
            invalidate();
            handler.postDelayed(this, FRAME_INTERVAL_MS);
        }
    };

    public DanmakuOverlayView(Context context) {
        super(context);
        init();
    }

    public DanmakuOverlayView(Context context, AttributeSet attrs) {
        super(context, attrs);
        init();
    }

    public DanmakuOverlayView(Context context, AttributeSet attrs, int defStyleAttr) {
        super(context, attrs, defStyleAttr);
        init();
    }

    private void init() {
        setFocusable(false);
        setClickable(false);
        float density = getResources().getDisplayMetrics().density;
        float textSizePx = Math.max(18f, 20f * density);
        textPaint.setTypeface(Typeface.DEFAULT_BOLD);
        textPaint.setTextSize(textSizePx);
        strokePaint.setTypeface(Typeface.DEFAULT_BOLD);
        strokePaint.setTextSize(textSizePx);
        strokePaint.setStyle(Paint.Style.STROKE);
        strokePaint.setStrokeWidth(Math.max(2f, 2.5f * density));
        strokePaint.setColor(Color.argb(210, 0, 0, 0));
    }

    public void setTimeProvider(TimeProvider provider) {
        this.timeProvider = provider;
    }

    public void setDanmakuEnabled(boolean value) {
        this.enabled = value;
        if (!value) {
            stopLoop();
            setVisibility(GONE);
        } else {
            setVisibility(VISIBLE);
            startLoopIfNeeded();
        }
        invalidate();
    }

    public void setOpacity(float value) {
        this.opacity = Math.max(0.3f, Math.min(1.0f, value));
        invalidate();
    }

    public void setComments(List<Models.DanmakuComment> list) {
        comments.clear();
        if (list != null) {
            comments.addAll(list);
        }
        if (enabled && !comments.isEmpty()) {
            setVisibility(VISIBLE);
            startLoopIfNeeded();
        } else {
            stopLoop();
        }
        invalidate();
    }

    public void clearComments() {
        comments.clear();
        stopLoop();
        invalidate();
    }

    public void startLoopIfNeeded() {
        if (!loopRunning && enabled && !comments.isEmpty() && isAttachedToWindowSafe()) {
            loopRunning = true;
            handler.removeCallbacks(frameTask);
            handler.post(frameTask);
        }
    }

    public void stopLoop() {
        loopRunning = false;
        handler.removeCallbacks(frameTask);
    }

    private boolean isAttachedToWindowSafe() {
        return getWindowToken() != null;
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        startLoopIfNeeded();
    }

    @Override
    protected void onDetachedFromWindow() {
        super.onDetachedFromWindow();
        stopLoop();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if (!enabled || comments.isEmpty() || timeProvider == null) return;
        int w = getWidth();
        int h = getHeight();
        if (w <= 0 || h <= 0) return;

        double curSec = Math.max(0.0, timeProvider.getPositionMs() / 1000.0);
        double windowStart = curSec - SCROLL_DURATION_SEC;
        double windowEnd = curSec + 0.1;
        float laneHeight = Math.max(textPaint.getTextSize() * 1.35f, (h * 0.68f) / LANE_COUNT);
        float topPad = textPaint.getTextSize() + 18f;
        int alpha = Math.round(opacity * 255f);
        strokePaint.setAlpha(Math.round(alpha * 0.85f));

        int drawn = 0;
        for (int i = 0; i < comments.size(); i++) {
            Models.DanmakuComment c = comments.get(i);
            if (c.timeSec < windowStart) continue;
            if (c.timeSec > windowEnd) break;
            double elapsed = curSec - c.timeSec;
            if (elapsed < 0.0) continue;

            int color = parseColorSafe(c.colorHex);
            textPaint.setColor(Color.argb(alpha, Color.red(color), Color.green(color), Color.blue(color)));
            float textWidth = textPaint.measureText(c.text);

            if (c.mode == 4 || c.mode == 5) {
                if (elapsed > FIXED_DURATION_SEC) continue;
                int row = Math.abs(c.id) % 3;
                float y = c.mode == 5
                        ? (topPad + row * laneHeight)
                        : (h - 90f - row * laneHeight);
                float x = (w - textWidth) / 2f;
                canvas.drawText(c.text, x, y, strokePaint);
                canvas.drawText(c.text, x, y, textPaint);
            } else {
                double progress = elapsed / SCROLL_DURATION_SEC;
                if (progress > 1.05) continue;
                float x = (float) (w - progress * (w + textWidth + 60f));
                int lane = Math.abs(c.id) % LANE_COUNT;
                float y = topPad + lane * laneHeight;
                canvas.drawText(c.text, x, y, strokePaint);
                canvas.drawText(c.text, x, y, textPaint);
            }

            drawn++;
            if (drawn >= MAX_VISIBLE) break;
        }
    }

    private static int parseColorSafe(String hex) {
        if (hex == null || hex.isEmpty()) return Color.WHITE;
        try {
            String s = hex.startsWith("#") ? hex : "#" + hex;
            return Color.parseColor(s);
        } catch (Exception ignored) {
            return Color.WHITE;
        }
    }
}
