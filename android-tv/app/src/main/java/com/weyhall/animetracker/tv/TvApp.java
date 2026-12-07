package com.weyhall.animetracker.tv;

import androidx.multidex.MultiDexApplication;

public class TvApp extends MultiDexApplication {
    private static TvApp instance;
    private ApiClient apiClient;
    private ImageLoader imageLoader;

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        apiClient = new ApiClient(this);
        imageLoader = new ImageLoader(apiClient);
    }

    public static TvApp get() {
        return instance;
    }

    public ApiClient getApiClient() {
        return apiClient;
    }

    public ImageLoader getImageLoader() {
        return imageLoader;
    }
}
