package com.weyhall.animetracker.tv;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.widget.ImageView;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

public class ImageLoader {
    private final ApiClient apiClient;
    private final OkHttpClient client;
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final LruCache<String, Bitmap> memoryCache;

    public ImageLoader(ApiClient apiClient) {
        this.apiClient = apiClient;
        this.client = apiClient.getApiHttpClient();
        int maxKb = (int) (Runtime.getRuntime().maxMemory() / 1024L);
        int cacheKb = Math.min(16 * 1024, Math.max(4 * 1024, maxKb / 8));
        this.memoryCache = new LruCache<String, Bitmap>(cacheKb) {
            @Override
            protected int sizeOf(String key, Bitmap value) {
                return value.getByteCount() / 1024;
            }
        };
    }

    public void clearCache() {
        memoryCache.evictAll();
    }

    public void load(final ImageView view, final String rawUrl, final int targetWidthPx) {
        if (view == null) return;
        final String url = apiClient.resolveImageUrl(rawUrl);
        view.setTag(url);
        if (url.isEmpty()) {
            view.setImageBitmap(null);
            return;
        }
        Bitmap cached = memoryCache.get(url);
        if (cached != null && !cached.isRecycled()) {
            view.setImageBitmap(cached);
            return;
        }
        view.setImageBitmap(null);
        pool.execute(new Runnable() {
            @Override
            public void run() {
                Bitmap bmp = null;
                Response res = null;
                try {
                    Request req = new Request.Builder().url(url).get().build();
                    res = client.newCall(req).execute();
                    if (res.isSuccessful() && res.body() != null) {
                        byte[] bytes = res.body().bytes();
                        BitmapFactory.Options opts = new BitmapFactory.Options();
                        opts.inJustDecodeBounds = true;
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
                        int reqW = targetWidthPx > 0 ? targetWidthPx : 320;
                        int sample = 1;
                        while (opts.outWidth / sample > reqW * 2) {
                            sample *= 2;
                        }
                        BitmapFactory.Options decOpts = new BitmapFactory.Options();
                        decOpts.inSampleSize = sample;
                        decOpts.inPreferredConfig = Bitmap.Config.RGB_565;
                        bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, decOpts);
                        if (bmp != null) {
                            memoryCache.put(url, bmp);
                        }
                    }
                } catch (Exception ignored) {
                } finally {
                    if (res != null) {
                        try {
                            res.close();
                        } catch (Exception ignored) {
                        }
                    }
                }
                final Bitmap finalBmp = bmp;
                mainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        Object tag = view.getTag();
                        if (url.equals(tag) && finalBmp != null) {
                            view.setImageBitmap(finalBmp);
                        }
                    }
                });
            }
        });
    }
}
