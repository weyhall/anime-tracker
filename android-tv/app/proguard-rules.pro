# Keep BouncyCastle & ExoPlayer classes if minifyEnabled is enabled later
-dontwarn org.bouncycastle.**
-keep class org.bouncycastle.** { *; }
-keep class com.google.android.exoplayer2.** { *; }
