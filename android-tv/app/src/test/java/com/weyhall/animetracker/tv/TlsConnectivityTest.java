package com.weyhall.animetracker.tv;

import org.junit.Assert;
import org.junit.Test;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

public class TlsConnectivityTest {
    @Test
    public void connectsToProductionWorkerOverTls12WithBundledOrSystemRoots() throws Exception {
        File sysPem = new File("/etc/ssl/certs/ca-certificates.crt");
        File rawPem = new File("src/main/res/raw/ca_roots.pem");
        File pemFile = sysPem.exists() ? sysPem : (rawPem.exists() ? rawPem : null);

        OkHttpClient client;
        if (pemFile != null) {
            try (InputStream in = new FileInputStream(pemFile)) {
                client = TlsHelper.createApiOkHttpClientFromPem(in);
            }
        } else {
            client = TlsHelper.createApiOkHttpClientFromPem(null);
        }

        Request req = new Request.Builder()
                .url("https://tv.1007.us.ci/api/health")
                .header("Accept", "application/json")
                .get()
                .build();
        try (Response res = client.newCall(req).execute()) {
            Assert.assertEquals("Expected HTTP 200 from /api/health", 200, res.code());
            String body = res.body() != null ? res.body().string() : "";
            Assert.assertTrue("Expected ok:true in health JSON: " + body, body.contains("\"ok\":true"));
        }
    }
}
