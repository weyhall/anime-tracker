package com.weyhall.animetracker.tv;

import android.content.Context;

import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.bouncycastle.jsse.provider.BouncyCastleJsseProvider;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.cert.Certificate;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSession;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;

import okhttp3.Cache;
import okhttp3.ConnectionSpec;
import okhttp3.CookieJar;
import okhttp3.OkHttpClient;

public final class TlsHelper {
    private static final BouncyCastleProvider BC_PROVIDER = new BouncyCastleProvider();
    private static final BouncyCastleJsseProvider BC_JSSE_PROVIDER = new BouncyCastleJsseProvider(BC_PROVIDER);

    private TlsHelper() {
    }

    public static OkHttpClient createApiOkHttpClient(Context context, CookieJar cookieJar) {
        X509TrustManager trustManager = buildBundledOrSystemTrustManager(openBundledPem(context));
        File cacheDir = new File(context.getCacheDir(), "http_api_cache");
        OkHttpClient.Builder builder = new OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(25, TimeUnit.SECONDS)
                .writeTimeout(20, TimeUnit.SECONDS)
                .cache(new Cache(cacheDir, 25L * 1024L * 1024L))
                .connectionSpecs(Arrays.asList(ConnectionSpec.MODERN_TLS, ConnectionSpec.CLEARTEXT));
        if (cookieJar != null) {
            builder.cookieJar(cookieJar);
        }
        applyModernTls(builder, trustManager);
        return builder.build();
    }

    public static OkHttpClient createPlaybackOkHttpClient(Context context) {
        // Video CDNs on legacy Android 4.3 often use LetsEncrypt ISRG Root X1 / modern ECDSA certs;
        // use BCJSSE TLS 1.2 + permissive trust manager scoped ONLY to media stream playback.
        X509TrustManager streamTrust = new X509TrustManager() {
            @Override
            public void checkClientTrusted(X509Certificate[] chain, String authType) {
            }

            @Override
            public void checkServerTrusted(X509Certificate[] chain, String authType) {
            }

            @Override
            public X509Certificate[] getAcceptedIssuers() {
                return new X509Certificate[0];
            }
        };
        OkHttpClient.Builder builder = new OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(25, TimeUnit.SECONDS)
                .followRedirects(true)
                .followSslRedirects(true)
                .connectionSpecs(Arrays.asList(ConnectionSpec.MODERN_TLS, ConnectionSpec.CLEARTEXT))
                .hostnameVerifier(new HostnameVerifier() {
                    @Override
                    public boolean verify(String hostname, SSLSession session) {
                        return true;
                    }
                });
        applyModernTls(builder, streamTrust);
        return builder.build();
    }

    public static OkHttpClient createApiOkHttpClientFromPem(InputStream pemStream) {
        X509TrustManager trustManager = buildBundledOrSystemTrustManager(pemStream);
        OkHttpClient.Builder builder = new OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(25, TimeUnit.SECONDS)
                .connectionSpecs(Arrays.asList(ConnectionSpec.MODERN_TLS, ConnectionSpec.CLEARTEXT));
        applyModernTls(builder, trustManager);
        return builder.build();
    }

    private static InputStream openBundledPem(Context context) {
        try {
            return context.getResources().openRawResource(R.raw.ca_roots);
        } catch (Exception e) {
            return null;
        }
    }

    private static void applyModernTls(OkHttpClient.Builder builder, X509TrustManager trustManager) {
        if (trustManager == null) return;
        try {
            SSLContext sc = SSLContext.getInstance("TLSv1.2", BC_JSSE_PROVIDER);
            sc.init(null, new TrustManager[]{trustManager}, null);
            builder.sslSocketFactory(new Tls12SocketFactory(sc.getSocketFactory()), trustManager);
            return;
        } catch (Exception ignored) {
        }
        try {
            SSLContext sc = SSLContext.getInstance("TLSv1.2");
            sc.init(null, new TrustManager[]{trustManager}, null);
            builder.sslSocketFactory(new Tls12SocketFactory(sc.getSocketFactory()), trustManager);
        } catch (Exception ignored) {
        }
    }

    private static X509TrustManager buildBundledOrSystemTrustManager(InputStream pemStream) {
        List<X509TrustManager> managers = new ArrayList<>();
        if (pemStream != null) {
            try {
                KeyStore ks = KeyStore.getInstance(KeyStore.getDefaultType());
                ks.load(null, null);
                CertificateFactory cf = CertificateFactory.getInstance("X.509");
                BufferedReader reader = new BufferedReader(new InputStreamReader(pemStream, StandardCharsets.UTF_8));
                StringBuilder currentPem = null;
                int count = 0;
                String line;
                while ((line = reader.readLine()) != null) {
                    if (line.contains("-----BEGIN CERTIFICATE-----")) {
                        currentPem = new StringBuilder();
                        currentPem.append(line).append('\n');
                    } else if (currentPem != null) {
                        currentPem.append(line).append('\n');
                        if (line.contains("-----END CERTIFICATE-----")) {
                            try {
                                ByteArrayInputStream bais = new ByteArrayInputStream(
                                        currentPem.toString().getBytes(StandardCharsets.US_ASCII));
                                Certificate cert = cf.generateCertificate(bais);
                                ks.setCertificateEntry("ca_" + (count++), cert);
                            } catch (Exception ignored) {
                            }
                            currentPem = null;
                        }
                    }
                }
                if (count > 0) {
                    TrustManagerFactory tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
                    tmf.init(ks);
                    X509TrustManager bundledTm = extractX509TrustManager(tmf);
                    if (bundledTm != null) {
                        managers.add(bundledTm);
                    }
                }
            } catch (Exception ignored) {
            } finally {
                try {
                    pemStream.close();
                } catch (Exception ignored) {
                }
            }
        }

        try {
            TrustManagerFactory sysTmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            sysTmf.init((KeyStore) null);
            X509TrustManager sysTm = extractX509TrustManager(sysTmf);
            if (sysTm != null) {
                managers.add(sysTm);
            }
        } catch (Exception ignored) {
        }

        if (managers.isEmpty()) return null;
        if (managers.size() == 1) return managers.get(0);
        return new CompositeX509TrustManager(managers);
    }

    private static X509TrustManager extractX509TrustManager(TrustManagerFactory tmf) {
        for (TrustManager tm : tmf.getTrustManagers()) {
            if (tm instanceof X509TrustManager) {
                return (X509TrustManager) tm;
            }
        }
        return null;
    }

    private static final class CompositeX509TrustManager implements X509TrustManager {
        private final List<X509TrustManager> delegates;

        CompositeX509TrustManager(List<X509TrustManager> delegates) {
            this.delegates = delegates;
        }

        @Override
        public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            CertificateException last = null;
            for (X509TrustManager tm : delegates) {
                try {
                    tm.checkClientTrusted(chain, authType);
                    return;
                } catch (CertificateException e) {
                    last = e;
                }
            }
            if (last != null) throw last;
        }

        @Override
        public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            CertificateException last = null;
            for (X509TrustManager tm : delegates) {
                try {
                    tm.checkServerTrusted(chain, authType);
                    return;
                } catch (CertificateException e) {
                    last = e;
                }
            }
            if (last != null) throw last;
        }

        @Override
        public X509Certificate[] getAcceptedIssuers() {
            List<X509Certificate> out = new ArrayList<>();
            for (X509TrustManager tm : delegates) {
                X509Certificate[] arr = tm.getAcceptedIssuers();
                if (arr != null) {
                    out.addAll(Arrays.asList(arr));
                }
            }
            return out.toArray(new X509Certificate[0]);
        }
    }

    private static final class Tls12SocketFactory extends SSLSocketFactory {
        private final SSLSocketFactory delegate;

        Tls12SocketFactory(SSLSocketFactory delegate) {
            this.delegate = delegate;
        }

        @Override
        public String[] getDefaultCipherSuites() {
            return delegate.getDefaultCipherSuites();
        }

        @Override
        public String[] getSupportedCipherSuites() {
            return delegate.getSupportedCipherSuites();
        }

        @Override
        public Socket createSocket(Socket s, String host, int port, boolean autoClose) throws IOException {
            return patch(delegate.createSocket(s, host, port, autoClose));
        }

        @Override
        public Socket createSocket(String host, int port) throws IOException {
            return patch(delegate.createSocket(host, port));
        }

        @Override
        public Socket createSocket(String host, int port, InetAddress localHost, int localPort) throws IOException {
            return patch(delegate.createSocket(host, port, localHost, localPort));
        }

        @Override
        public Socket createSocket(InetAddress host, int port) throws IOException {
            return patch(delegate.createSocket(host, port));
        }

        @Override
        public Socket createSocket(InetAddress address, int port, InetAddress localAddress, int localPort) throws IOException {
            return patch(delegate.createSocket(address, port, localAddress, localPort));
        }

        private Socket patch(Socket socket) {
            if (socket instanceof SSLSocket) {
                ((SSLSocket) socket).setEnabledProtocols(new String[]{"TLSv1.2"});
            }
            return socket;
        }
    }
}
