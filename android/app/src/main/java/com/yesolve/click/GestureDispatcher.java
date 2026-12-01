package com.yesolve.click;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import androidx.annotation.Nullable;

/**
 * 統一的無障礙手勢派發器（支援 tap / swipe 與可選的完成回呼），
 * 取代 OmniClickAccessibilityService 中重複的 4 組手勢派發方法。
 */
final class GestureDispatcher {

    private static final String TAG = "OmniClickGesture";
    /** 點擊持續時間（50ms 有時會被視為誤觸或無效，故維持 100ms） */
    static final long DEFAULT_TAP_DURATION_MS = 100L;

    private final AccessibilityService service;
    private final Handler mainHandler;

    GestureDispatcher(AccessibilityService service) {
        this.service = service;
        this.mainHandler = new Handler(Looper.getMainLooper());
    }

    void dispatchTap(float x, float y) {
        dispatchTap(x, y, null);
    }

    void dispatchTap(float x, float y, @Nullable Runnable onDone) {
        dispatch(x, y, x, y, DEFAULT_TAP_DURATION_MS, "tap", onDone);
    }

    void dispatchSwipe(float x1, float y1, float x2, float y2, long durationMs) {
        dispatchSwipe(x1, y1, x2, y2, durationMs, null);
    }

    void dispatchSwipe(float x1, float y1, float x2, float y2, long durationMs, @Nullable Runnable onDone) {
        dispatch(x1, y1, x2, y2, durationMs, "swipe", onDone);
    }

    private void dispatch(
            float x1,
            float y1,
            float x2,
            float y2,
            long durationMs,
            String kind,
            @Nullable Runnable onDone
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) {
            if (onDone != null) onDone.run();
            return;
        }

        Runnable task = () -> executeOnMainThread(x1, y1, x2, y2, durationMs, kind, onDone);
        // 確保在主執行緒執行 dispatchGesture（提升穩定性，避免部分裝置線程問題）
        if (Looper.myLooper() == Looper.getMainLooper()) {
            task.run();
        } else {
            mainHandler.post(task);
        }
    }

    private void executeOnMainThread(
            float x1,
            float y1,
            float x2,
            float y2,
            long durationMs,
            String kind,
            @Nullable Runnable onDone
    ) {
        try {
            Path path = new Path();
            path.moveTo(x1, y1);
            // 使用 lineTo 確保路徑非空（tap 時原地不動同樣建立有效路徑）
            path.lineTo(x2, y2);

            GestureDescription.StrokeDescription stroke =
                    new GestureDescription.StrokeDescription(path, 0, durationMs);
            GestureDescription.Builder builder = new GestureDescription.Builder();
            builder.addStroke(stroke);

            Log.d(TAG, "Dispatching " + kind + " (" + x1 + "," + y1 + ")->(" + x2 + "," + y2 + ") dur=" + durationMs + "ms");

            boolean dispatched = service.dispatchGesture(
                    builder.build(),
                    new AccessibilityService.GestureResultCallback() {
                        @Override
                        public void onCompleted(GestureDescription gestureDescription) {
                            Log.d(TAG, kind + " gesture completed");
                            if (onDone != null) onDone.run();
                        }

                        @Override
                        public void onCancelled(GestureDescription gestureDescription) {
                            Log.e(TAG, kind + " gesture cancelled");
                            if (onDone != null) onDone.run();
                        }
                    },
                    null
            );

            if (!dispatched) {
                Log.e(TAG, "dispatchGesture for " + kind + " returned false (system rejected)");
                if (onDone != null) onDone.run();
            }
        } catch (Exception e) {
            Log.e(TAG, "Exception dispatching " + kind + " gesture", e);
            if (onDone != null) onDone.run();
        }
    }
}
