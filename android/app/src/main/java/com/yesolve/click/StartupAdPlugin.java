package com.yesolve.click;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import androidx.annotation.NonNull;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdLoader;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.nativead.NativeAd;
import com.google.android.gms.ads.nativead.NativeAdView;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * 原生進階 (Native Advanced) 開場廣告。
 *
 * 網頁 SplashAd 先畫好自己的設計畫面，量出廣告槽的位置（css px = dp），
 * 再呼叫 showNativeAt 通知本 plugin；本 plugin 以 AdLoader 載入 NativeAd，
 * 在該位置上方放一顆原生 NativeAdView 卡片，讓「設計畫面」與
 * 「真正的 Google 廣告」合為同一層、同一個體驗（不再有第二層全螢幕蓋版）。
 */
@CapacitorPlugin(name = "StartupAd")
public class StartupAdPlugin extends Plugin {

    private static final String TAG = "StartupAd";
    private static final long LOAD_TIMEOUT_MS = 8000L;

    private FrameLayout overlayRoot;
    private NativeAd currentAd;
    /** 目前顯示中的原生廣告卡片（供 updateNativeAt 重新定位，不需重新載入廣告） */
    private NativeAdView currentAdView;

    /**
     * 每次 showNativeAt／hideNative 遞增；用來作廢仍在載入中的請求，
     * 避免開場已關閉後才填入的廣告自行放上畫面。
     */
    private final AtomicInteger loadGeneration = new AtomicInteger(0);

    @PluginMethod
    public void showNativeAt(PluginCall call) {
        String adUnitId = call.getString("adUnitId", "").trim();
        double x = call.getDouble("x", 0d);
        double y = call.getDouble("y", 0d);
        double w = call.getDouble("width", 320d);
        // 廣告槽高度（css px = dp）：原生卡片依此縮排，確保不超出設計版位
        double h = call.getDouble("height", 0d);
        Activity activity = getActivity();
        if (adUnitId.isEmpty() || activity == null || activity.isFinishing()) {
            resolveLoaded(call, false);
            return;
        }

        call.setKeepAlive(true);
        final int generation = loadGeneration.incrementAndGet();
        Handler handler = new Handler(Looper.getMainLooper());
        AtomicBoolean settled = new AtomicBoolean(false);
        Runnable timeout = () -> {
            if (settled.compareAndSet(false, true)) {
                resolveLoaded(call, false);
            }
        };
        handler.postDelayed(timeout, LOAD_TIMEOUT_MS);

        activity.runOnUiThread(() -> MobileAds.initialize(activity, status -> {
            if (settled.get() || generation != loadGeneration.get() || activity.isFinishing()) return;

            AdLoader loader = new AdLoader.Builder(activity, adUnitId)
                .forNativeAd(ad -> {
                    if (!settled.compareAndSet(false, true)) { ad.destroy(); return; }
                    handler.removeCallbacks(timeout);
                    if (generation != loadGeneration.get()) { ad.destroy(); resolveLoaded(call, false); return; }
                    if (activity.isFinishing()) { ad.destroy(); resolveLoaded(call, false); return; }
                    float widthDp = (float) Math.max(200f, w);
                    float heightDp = h > 0f ? (float) h : NativeAdCardBuilder.DEFAULT_AD_HEIGHT_DP;
                    NativeAdView adView = NativeAdCardBuilder.build(activity, ad, widthDp, heightDp);
                    boolean placed = attachOverlay(activity, ad, adView, (float) x, (float) y, widthDp);
                    Log.i(TAG, "NativeAd placed=" + placed + " slotDp=" + widthDp + "x" + heightDp);
                    resolveLoaded(call, placed);
                })
                .withAdListener(new AdListener() {
                    @Override
                    public void onAdFailedToLoad(@NonNull LoadAdError error) {
                        Log.w(TAG, "NativeAd failed: code=" + error.getCode() + " msg=" + error.getMessage());
                        if (settled.compareAndSet(false, true)) {
                            handler.removeCallbacks(timeout);
                            resolveLoaded(call, false);
                        }
                    }
                })
                .build();
            loader.loadAd(new AdRequest.Builder().build());
        }));
    }

    /**
     * 版面變動（例如旋轉、系統列 inset 變化）時只重新定位既有廣告卡片，
     * 不重新載入廣告，避免曝光計數被重複計算。
     */
    @PluginMethod
    public void updateNativeAt(PluginCall call) {
        double x = call.getDouble("x", 0d);
        double y = call.getDouble("y", 0d);
        double w = call.getDouble("width", 320d);
        Activity activity = getActivity();
        NativeAdView adView = currentAdView;
        if (activity == null || adView == null) {
            call.resolve();
            return;
        }
        float density = activity.getResources().getDisplayMetrics().density;
        activity.runOnUiThread(() -> {
            ViewGroup.LayoutParams raw = adView.getLayoutParams();
            if (!(raw instanceof FrameLayout.LayoutParams)) return;
            ViewGroup content = activity.findViewById(android.R.id.content);
            int[] offset = getWebViewOffsetInContent(content);
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) raw;
            lp.leftMargin = offset[0] + Math.round((float) x * density);
            lp.topMargin = offset[1] + Math.round((float) y * density);
            lp.width = Math.round((float) Math.max(200f, w) * density);
            adView.setLayoutParams(lp);
        });
        call.resolve();
    }

    @PluginMethod
    public void hideNative(PluginCall call) {
        // 作廢仍在載入中的請求：開場已關閉時，延遲填入的廣告不可再自行放上畫面。
        loadGeneration.incrementAndGet();
        Activity activity = getActivity();
        if (activity != null && !activity.isFinishing()) {
            activity.runOnUiThread(this::hideOverlayInternal);
        }
        call.resolve();
    }

    /** 舊 API：保留相容（開場已改為原生進階合一，此方法不再被呼叫）。 */
    @PluginMethod
    public void showAppOpen(PluginCall call) {
        resolveShown(call, false);
    }

    @Override
    protected void handleOnDestroy() {
        loadGeneration.incrementAndGet();
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(this::hideOverlayInternal);
        } else {
            hideOverlayInternal();
        }
        super.handleOnDestroy();
    }

    // ------------------------------------------------------------------ //

    private boolean attachOverlay(Activity activity, NativeAd ad, NativeAdView adView, float xDp, float yDp, float widthDp) {
        hideOverlayInternal();
        ViewGroup content = activity.findViewById(android.R.id.content);
        if (content == null || adView.getParent() != null) {
            ad.destroy();
            return false;
        }
        float density = activity.getResources().getDisplayMetrics().density;
        int[] offset = getWebViewOffsetInContent(content);
        // adView 尚未掛上父層、沒有 LayoutParams，必須自行建立（直接取會是 null 而崩潰）
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
            Math.round(widthDp * density), ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.leftMargin = offset[0] + Math.round(xDp * density);
        lp.topMargin = offset[1] + Math.round(yDp * density);
        adView.setLayoutParams(lp);
        Log.i(TAG, "attachOverlay posPx=(" + lp.leftMargin + "," + lp.topMargin + ") offset=(" + offset[0] + "," + offset[1] + ")");

        FrameLayout root = new FrameLayout(activity);
        root.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(adView);
        content.addView(root);

        overlayRoot = root;
        currentAd = ad;
        currentAdView = adView;
        return true;
    }

    /** 計算 WebView 相對 android.R.id.content 的像素偏移，讓 CSS 座標精準對齊原生覆蓋層。 */
    private int[] getWebViewOffsetInContent(ViewGroup content) {
        int[] result = new int[]{0, 0};
        View webView = getBridge() != null ? getBridge().getWebView() : null;
        if (content == null || webView == null) return result;
        int[] contentLoc = new int[2];
        int[] webLoc = new int[2];
        content.getLocationInWindow(contentLoc);
        webView.getLocationInWindow(webLoc);
        result[0] = webLoc[0] - contentLoc[0];
        result[1] = webLoc[1] - contentLoc[1];
        return result;
    }

    private void hideOverlayInternal() {
        if (currentAd != null) {
            NativeAd ad = currentAd;
            currentAd = null;
            try { ad.destroy(); } catch (Exception ignored) {}
        }
        currentAdView = null;
        if (overlayRoot != null) {
            ViewGroup parent = (ViewGroup) overlayRoot.getParent();
            if (parent != null) parent.removeView(overlayRoot);
            overlayRoot = null;
        }
    }

    private void resolveLoaded(PluginCall call, boolean loaded) {
        JSObject result = new JSObject();
        result.put("loaded", loaded);
        call.resolve(result);
    }

    private void resolveShown(PluginCall call, boolean shown) {
        JSObject result = new JSObject();
        result.put("shown", shown);
        call.resolve(result);
    }
}
