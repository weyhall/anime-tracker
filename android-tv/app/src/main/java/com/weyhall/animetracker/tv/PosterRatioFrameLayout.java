package com.weyhall.animetracker.tv;

import android.content.Context;
import android.util.AttributeSet;
import android.widget.FrameLayout;

/**
 * Enforces a crisp 2:3 vertical movie/anime poster aspect ratio across all TV screen densities.
 */
public class PosterRatioFrameLayout extends FrameLayout {
    public PosterRatioFrameLayout(Context context) {
        super(context);
    }

    public PosterRatioFrameLayout(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    public PosterRatioFrameLayout(Context context, AttributeSet attrs, int defStyleAttr) {
        super(context, attrs, defStyleAttr);
    }

    @Override
    protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
        int widthSize = MeasureSpec.getSize(widthMeasureSpec);
        if (widthSize > 0) {
            int targetHeight = Math.round(widthSize * 1.48f);
            int hSpec = MeasureSpec.makeMeasureSpec(targetHeight, MeasureSpec.EXACTLY);
            super.onMeasure(widthMeasureSpec, hSpec);
        } else {
            super.onMeasure(widthMeasureSpec, heightMeasureSpec);
        }
    }
}
