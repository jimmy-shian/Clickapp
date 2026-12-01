package com.yesolve.click;

import android.content.Context;
import android.content.Intent;
import android.util.Log;

import androidx.annotation.Nullable;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * 共用的快取暫存檔寫入與 FileSaveActivity 啟動器，
 * 供 MainActivity.HostBridge 與 OmniClickAccessibilityService.JsBridge 共用。
 * 內容先寫入快取暫存檔再由 FileSaveActivity 讀取，避免大型腳本包超出 Intent 限制。
 */
final class TempFileSaver {

    private static final String TAG = "OmniClickTempFileSaver";

    private TempFileSaver() {
    }

    @Nullable
    static String writeTempFile(Context context, @Nullable String content) {
        if (content == null) return null;
        try {
            File cacheDir = new File(context.getCacheDir(), "saves");
            if (!cacheDir.exists()) {
                cacheDir.mkdirs();
            }
            File temp = File.createTempFile("omniclick_save_", ".json", cacheDir);
            try (FileOutputStream out = new FileOutputStream(temp)) {
                out.write(content.getBytes(StandardCharsets.UTF_8));
                out.flush();
            }
            return temp.getAbsolutePath();
        } catch (Exception e) {
            Log.e(TAG, "writeTempFile failed", e);
            return null;
        }
    }

    static void saveFile(Context context, @Nullable String fileName, @Nullable String content, boolean newTask) {
        try {
            String tempPath = writeTempFile(context, content);
            Intent intent = new Intent(context, FileSaveActivity.class);
            if (newTask) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            }
            if (fileName != null) {
                intent.putExtra("fileName", fileName);
            }
            if (tempPath != null) {
                intent.putExtra("tempPath", tempPath);
            } else if (content != null) {
                intent.putExtra("content", content); // 暫存檔寫入失敗才退回舊流程
            }
            context.startActivity(intent);
        } catch (Exception e) {
            Log.e(TAG, "Failed to start FileSaveActivity", e);
        }
    }
}
