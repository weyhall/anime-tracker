package com.weyhall.animetracker.tv;

import android.net.Uri;

import com.google.android.exoplayer2.C;
import com.google.android.exoplayer2.upstream.BaseDataSource;
import com.google.android.exoplayer2.upstream.DataSource;
import com.google.android.exoplayer2.upstream.DataSpec;
import com.google.android.exoplayer2.upstream.HttpDataSource;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

public class OkHttp3DataSource extends BaseDataSource implements HttpDataSource {
    private static final String DEFAULT_UA = "Mozilla/5.0 (Linux; Android 5.0; TV) YunzhongTV/1.3";

    public interface OnAdsRemovedListener {
        void onAdsRemoved(int removedCount);
    }

    private final OkHttpClient client;
    private final RequestProperties requestProperties = new RequestProperties();
    private boolean cleanM3u8Ads = false;
    private OnAdsRemovedListener onAdsRemovedListener = null;

    private DataSpec dataSpec;
    private Response response;
    private InputStream responseStream;
    private boolean opened;
    private long bytesToRead;
    private long bytesRead;

    public static final class Factory implements HttpDataSource.Factory {
        private final OkHttpClient client;
        private final RequestProperties defaultRequestProperties = new RequestProperties();
        private boolean cleanM3u8Ads = false;
        private OnAdsRemovedListener onAdsRemovedListener = null;

        public Factory(OkHttpClient client) {
            this.client = client;
        }

        public Factory setCleanM3u8Ads(boolean enable, OnAdsRemovedListener listener) {
            this.cleanM3u8Ads = enable;
            this.onAdsRemovedListener = listener;
            return this;
        }

        @Override
        public HttpDataSource createDataSource() {
            OkHttp3DataSource ds = new OkHttp3DataSource(client);
            ds.cleanM3u8Ads = this.cleanM3u8Ads;
            ds.onAdsRemovedListener = this.onAdsRemovedListener;
            for (Map.Entry<String, String> e : defaultRequestProperties.getSnapshot().entrySet()) {
                ds.setRequestProperty(e.getKey(), e.getValue());
            }
            return ds;
        }

        @Override
        public HttpDataSource.Factory setDefaultRequestProperties(Map<String, String> defaultRequestPropertiesMap) {
            defaultRequestProperties.clearAndSet(defaultRequestPropertiesMap);
            return this;
        }
    }

    public OkHttp3DataSource(OkHttpClient client) {
        super(true);
        this.client = client;
    }

    @Override
    public void setRequestProperty(String name, String value) {
        requestProperties.set(name, value);
    }

    @Override
    public void clearRequestProperty(String name) {
        requestProperties.remove(name);
    }

    @Override
    public void clearAllRequestProperties() {
        requestProperties.clear();
    }

    @Override
    public int getResponseCode() {
        return response != null ? response.code() : -1;
    }

    @Override
    public Map<String, List<String>> getResponseHeaders() {
        return response != null ? response.headers().toMultimap() : Collections.<String, List<String>>emptyMap();
    }

    @Override
    public Uri getUri() {
        if (response != null && response.request() != null) {
            return Uri.parse(response.request().url().toString());
        }
        return dataSpec != null ? dataSpec.uri : null;
    }

    @Override
    public long open(DataSpec dataSpec) throws HttpDataSourceException {
        this.dataSpec = dataSpec;
        this.bytesRead = 0;
        this.bytesToRead = 0;
        transferInitializing(dataSpec);

        Request.Builder rb = new Request.Builder()
                .url(dataSpec.uri.toString())
                .header("User-Agent", DEFAULT_UA);

        for (Map.Entry<String, String> e : requestProperties.getSnapshot().entrySet()) {
            rb.header(e.getKey(), e.getValue());
        }
        if (dataSpec.httpRequestHeaders != null) {
            for (Map.Entry<String, String> e : dataSpec.httpRequestHeaders.entrySet()) {
                rb.header(e.getKey(), e.getValue());
            }
        }
        if (dataSpec.position != 0 || dataSpec.length != C.LENGTH_UNSET) {
            String range = "bytes=" + dataSpec.position + "-";
            if (dataSpec.length != C.LENGTH_UNSET) {
                range += (dataSpec.position + dataSpec.length - 1);
            }
            rb.header("Range", range);
        }

        try {
            response = client.newCall(rb.build()).execute();
            ResponseBody body = response.body();
            if (!response.isSuccessful() || body == null) {
                int code = response.code();
                String msg = response.message();
                Map<String, List<String>> hdrs = response.headers().toMultimap();
                closeQuietly();
                throw new InvalidResponseCodeException(
                        code,
                        msg != null ? msg : "HTTP Error",
                        null,
                        hdrs,
                        dataSpec,
                        new byte[0]
                );
            }
            long contentLen = body.contentLength();
            String finalUrl = (response.request() != null && response.request().url() != null)
                    ? response.request().url().toString()
                    : dataSpec.uri.toString();
            String ct = response.header("Content-Type", "");
            String ctLow = ct == null ? "" : ct.toLowerCase(Locale.US);
            String urlLow = finalUrl.toLowerCase(Locale.US);
            boolean isM3u8 = urlLow.contains(".m3u8") || ctLow.contains("mpegurl") || ctLow.contains("m3u8");
            if (cleanM3u8Ads && isM3u8 && dataSpec.position == 0 && (contentLen <= 0 || contentLen <= 4L * 1024L * 1024L)) {
                String rawText = body.string();
                if (rawText.contains("#EXTINF:")) {
                    LocalM3u8Cleaner.CleanResult cleaned = LocalM3u8Cleaner.clean(rawText, finalUrl);
                    byte[] cleanedBytes = cleaned.text.getBytes(StandardCharsets.UTF_8);
                    responseStream = new ByteArrayInputStream(cleanedBytes);
                    bytesToRead = cleanedBytes.length;
                    if (cleaned.removedSegments > 0 && onAdsRemovedListener != null) {
                        onAdsRemovedListener.onAdsRemoved(cleaned.removedSegments);
                    }
                } else {
                    byte[] origBytes = rawText.getBytes(StandardCharsets.UTF_8);
                    responseStream = new ByteArrayInputStream(origBytes);
                    bytesToRead = origBytes.length;
                }
            } else {
                responseStream = body.byteStream();
                if (dataSpec.length != C.LENGTH_UNSET) {
                    bytesToRead = dataSpec.length;
                } else {
                    bytesToRead = contentLen != -1 ? contentLen : C.LENGTH_UNSET;
                }
            }
        } catch (IOException e) {
            closeQuietly();
            if (e instanceof HttpDataSourceException) throw (HttpDataSourceException) e;
            throw new HttpDataSourceException(
                    e,
                    dataSpec,
                    HttpDataSourceException.TYPE_OPEN
            );
        }

        opened = true;
        transferStarted(dataSpec);
        return bytesToRead;
    }

    @Override
    public int read(byte[] buffer, int offset, int length) throws HttpDataSourceException {
        if (length == 0) return 0;
        try {
            if (bytesToRead != C.LENGTH_UNSET) {
                long remaining = bytesToRead - bytesRead;
                if (remaining == 0) return C.RESULT_END_OF_INPUT;
                length = (int) Math.min(length, remaining);
            }
            int read = responseStream.read(buffer, offset, length);
            if (read == -1) return C.RESULT_END_OF_INPUT;
            bytesRead += read;
            bytesTransferred(read);
            return read;
        } catch (IOException e) {
            throw new HttpDataSourceException(e, dataSpec, HttpDataSourceException.TYPE_READ);
        }
    }

    @Override
    public void close() {
        if (opened) {
            opened = false;
            transferEnded();
        }
        closeQuietly();
        dataSpec = null;
    }

    private void closeQuietly() {
        if (responseStream != null) {
            try {
                responseStream.close();
            } catch (Exception ignored) {
            }
            responseStream = null;
        }
        if (response != null) {
            try {
                response.close();
            } catch (Exception ignored) {
            }
            response = null;
        }
    }
}
