package com.yesolve.click;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;
import android.webkit.JavascriptInterface;

public class OmniClickAccessibilityService extends AccessibilityService {

    private static final String TAG = "OmniClickAccessibilityService";
    private static OmniClickAccessibilityService instance;
    private OverlayWindowManager overlayManager;
    private GestureDispatcher gestureDispatcher;

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
        Log.d(TAG, "onServiceConnected called!");

        gestureDispatcher = new GestureDispatcher(this);
        overlayManager = new OverlayWindowManager(this);
        overlayManager.createOverlays(new JsBridge());

        // 服務連線時若 App 畫面已在前台，先隱藏 HUD（避免剛啟用服務時與 App 界面同屏重疊）
        if (MainActivity.isHostResumed()) {
            setOverlaysHiddenForHost(true);
        }
    }

    public static OmniClickAccessibilityService getInstance() {
        return instance;
    }

    /** App 畫面聚焦/失焦時隱藏或還原服務層懸浮 HUD（由 MainActivity.onWindowFocusChanged 呼叫） */
    public void setOverlaysHiddenForHost(final boolean hidden) {
        if (overlayManager != null) {
            overlayManager.setOverlaysHiddenForHost(hidden);
        }
    }

    /** 從 App 畫面切換到懸浮模式時，重載 overlay WebView 以同步共用的本地腳本資料 */
    public void prepareHandoffToOverlay() {
        if (overlayManager != null) {
            overlayManager.prepareHandoffToOverlay();
        }
    }

    // 由 FilePickerActivity 在選檔完成後呼叫，將檔案內容回傳給前端 JS
    public void onFilePickedFromActivity(String slot, String fileName, String content) {
        if (overlayManager != null) {
            overlayManager.notifyFilePicked(slot, fileName, content);
        }
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        // Not used for now
    }

    @Override
    public void onInterrupt() {
        // Not used
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        instance = null;
        if (overlayManager != null) {
            overlayManager.removeOverlays();
            overlayManager = null;
        }
        gestureDispatcher = null;
    }

    private class JsBridge {

        // 語境 tag：懸浮 HUD 的 WebView；App 畫面的 host 橋接回傳 "host"
        @JavascriptInterface
        public String getContext() {
            return "overlay";
        }

        // 懸浮 HUD 由服務層建立，存在即代表無障礙服務已啟用
        @JavascriptInterface
        public boolean isAccessibilityEnabled() {
            return true;
        }

        @JavascriptInterface
        public void updateOverlayRect(float x, float y, float width, float height) {
            if (overlayManager != null) {
                overlayManager.updateOverlayRect(x, y, width, height);
            }
        }

        // Alias that matches your spec: Android.reportPos(x, y, w, h)
        @JavascriptInterface
        public void reportPos(float x, float y, float width, float height) {
            updateOverlayRect(x, y, width, height);
        }

        @JavascriptInterface
        public void performClick(float x, float y) {
            if (overlayManager == null || gestureDispatcher == null) return;
            float[] mapped = overlayManager.mapCanvasToScreen(x, y);
            Log.d(TAG, "performClick from JS -> canvas(x=" + x + ", y=" + y + ") mappedPx(x=" + mapped[0] + ", y=" + mapped[1] + ")");
            gestureDispatcher.dispatchTap(mapped[0], mapped[1]);
        }

        // Alias that matches your spec: Android.tap(x, y)
        @JavascriptInterface
        public void tap(float x, float y) {
            if (gestureDispatcher != null) {
                gestureDispatcher.dispatchTap(x, y);
            }
        }

        /**
         * 播放時的 swipe：JS 傳入 canvas CSS 座標，這裡做比例換算後呼叫原生 swipe。
         */
        @JavascriptInterface
        public void performSwipe(float x1, float y1, float x2, float y2, float durationMs) {
            if (overlayManager == null || gestureDispatcher == null) return;
            float[] start = overlayManager.mapCanvasToScreen(x1, y1);
            float[] end = overlayManager.mapCanvasToScreen(x2, y2);
            Log.d(TAG, "performSwipe from JS -> canvas(" + x1 + "," + y1 + ")->(" + x2 + "," + y2 + ") mapped(" + start[0] + "," + start[1] + ")->(" + end[0] + "," + end[1] + ")");
            gestureDispatcher.dispatchSwipe(start[0], start[1], end[0], end[1], (long) Math.max(100, durationMs));
        }

        // 直接 pixel 的 swipe（舊版相容）
        @JavascriptInterface
        public void swipe(float x1, float y1, float x2, float y2, float durationMs) {
            if (gestureDispatcher != null) {
                gestureDispatcher.dispatchSwipe(x1, y1, x2, y2, (long) Math.max(100, durationMs));
            }
        }

        /**
         * 錄製時的穿透 tap：JS 在錄完一個 click step 後呼叫，
         * 先隱藏所有 overlay → 執行原生 tap → 完成後恢復 overlay。
         */
        @JavascriptInterface
        public void dispatchRecordedGesture(float canvasX, float canvasY) {
            if (overlayManager == null || gestureDispatcher == null) return;
            float[] mapped = overlayManager.mapCanvasToScreen(canvasX, canvasY);
            Log.d(TAG, "dispatchRecordedGesture canvas(" + canvasX + "," + canvasY + ") -> px(" + mapped[0] + "," + mapped[1] + ")");
            overlayManager.runPassthroughGesture(onDone -> gestureDispatcher.dispatchTap(mapped[0], mapped[1], onDone));
        }

        /**
         * 錄製時的穿透 swipe：JS 在錄完一個 swipe step 後呼叫。
         */
        @JavascriptInterface
        public void dispatchRecordedSwipe(float x1, float y1, float x2, float y2, float durationMs) {
            if (overlayManager == null || gestureDispatcher == null) return;
            float[] start = overlayManager.mapCanvasToScreen(x1, y1);
            float[] end = overlayManager.mapCanvasToScreen(x2, y2);
            long dur = (long) Math.max(100, durationMs);
            Log.d(TAG, "dispatchRecordedSwipe canvas(" + x1 + "," + y1 + ")->(" + x2 + "," + y2 + ") -> px(" + start[0] + "," + start[1] + ")->(" + end[0] + "," + end[1] + ")");
            overlayManager.runPassthroughGesture(onDone -> gestureDispatcher.dispatchSwipe(start[0], start[1], end[0], end[1], dur, onDone));
        }

        // 從 overlay 內開啟原生檔案選擇器。slot 用來區分要填到哪一個輸入框（如 "import", "song", "layout"）。
        @JavascriptInterface
        public void openFilePicker(String slot) {
            Log.d(TAG, "openFilePicker from JS, slot=" + slot);
            try {
                Intent intent = new Intent(OmniClickAccessibilityService.this, FilePickerActivity.class);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                intent.putExtra("slot", slot);
                startActivity(intent);
            } catch (Exception e) {
                Log.e(TAG, "Failed to start FilePickerActivity", e);
            }
        }

        // 從 overlay 內觸發原生儲存流程，使用者可選擇資料夾與檔名。
        // 內容先寫入快取暫存檔再由 FileSaveActivity 讀取，避免大型腳本包超出 Intent 限制。
        @JavascriptInterface
        public void saveFile(String fileName, String content) {
            Log.d(TAG, "saveFile from JS, fileName=" + fileName);
            TempFileSaver.saveFile(OmniClickAccessibilityService.this, fileName, content, true);
        }

        @JavascriptInterface
        public void requestInputFocus() {
            if (overlayManager != null) {
                overlayManager.requestInputFocus();
            }
        }

        @JavascriptInterface
        public void clearInputFocus() {
            if (overlayManager != null) {
                overlayManager.clearInputFocus();
            }
        }

        /**
         * 由前端在開始/結束錄製時呼叫，控制是否允許 touch overlay 穿透 tap。
         */
        @JavascriptInterface
        public void setRecordingMode(boolean recording) {
            if (overlayManager != null) {
                overlayManager.setRecordingMode(recording);
            }
        }

        /**
         * 由前端回報 HUD 的螢幕 px 矩形，錄製時排除此區域不穿透 tap。
         */
        @JavascriptInterface
        public void setHudRect(float x, float y, float width, float height) {
            if (overlayManager != null) {
                overlayManager.setHudRect(x, y, width, height);
            }
        }

        @JavascriptInterface
        public void close() {
            if (overlayManager != null) {
                // 移除 overlay 後請求系統停用並關閉此無障礙服務，等同於在設定中將服務關閉
                overlayManager.removeOverlaysOnMainThread(OmniClickAccessibilityService.this::disableSelf);
            } else {
                disableSelf();
            }
        }
    }
}
