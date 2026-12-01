import React, { useRef, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { AppMode, ClickScript, ClickStep } from '../types';
import { saveScript as persistScript } from '../services/scriptStorage';
import { android, getAndroidBridge } from '../utils/android';

/**
 * 錄製結束/暫停時整併步驟：
 * 將連續點擊同一位置（距離 <= 24px）的點自動變換為單一步驟的重複次數 (repeat)，
 * 並計算平均間隔 (repeatInterval)，保持總時長與節奏不變。
 * 其餘時候（例如使用者複製新增）則不進行整併。
 */
export function consolidateSteps(steps: ClickStep[], thresholdPx = 24): ClickStep[] {
  if (steps.length <= 1) return steps;
  const result: ClickStep[] = [];
  const thresholdSq = thresholdPx * thresholdPx;

  let i = 0;
  while (i < steps.length) {
    const cur = steps[i];

    // 非普通點擊（例如滑動 swipe）不整併
    if (cur.type !== 'click') {
      result.push(cur);
      i++;
      continue;
    }

    // 向後尋找同一位置的連續點擊
    let j = i + 1;
    let totalRepeat = cur.repeat || 1;
    const intervals: number[] = [];

    // 若當前步驟已有 repeat，展開現有間隔
    if (cur.repeat > 1 && cur.repeatInterval) {
      for (let k = 0; k < cur.repeat - 1; k++) {
        intervals.push(cur.repeatInterval);
      }
    }

    while (j < steps.length) {
      const next = steps[j];
      if (next.type !== 'click') break;

      const dx = next.x - cur.x;
      const dy = next.y - cur.y;
      if (dx * dx + dy * dy > thresholdSq) {
        // 位置不同，停止整併
        break;
      }

      // 同一位置的連續點擊：累計次數並記錄與前一點的 delay 作為間隔
      const nextRepeat = next.repeat || 1;
      totalRepeat += nextRepeat;
      intervals.push(next.delay);

      if (next.repeat > 1 && next.repeatInterval) {
        for (let k = 0; k < next.repeat - 1; k++) {
          intervals.push(next.repeatInterval);
        }
      }

      j++;
    }

    if (j > i + 1) {
      // 成功整併多個連續點擊
      const avgInterval = intervals.length > 0
        ? Math.round(intervals.reduce((a, b) => a + b, 0) / intervals.length)
        : (cur.repeatInterval || 100);

      result.push({
        ...cur,
        repeat: totalRepeat,
        repeatInterval: Math.max(20, avgInterval),
      });
      i = j;
    } else {
      result.push(cur);
      i++;
    }
  }

  return result;
}

interface UseScriptRecorderArgs {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  setScript: React.Dispatch<React.SetStateAction<ClickScript>>;
  setSelectedStepId: (id: string | null) => void;
  setSessionStartTime: (ts: number | null) => void;
  gateHostRuntime: (kind: 'record' | 'play') => boolean;
  onSavedScriptsChanged: () => void;
  syncOverlayForRecordingStart: () => void;
  restoreOverlayToHud: () => void;
}

/** 管理錄製模式下的點擊/滑動擷取、穿透手勢派發、連續點擊整併與自動存檔 */
export function useScriptRecorder({
  mode,
  setMode,
  setScript,
  setSelectedStepId,
  setSessionStartTime,
  gateHostRuntime,
  onSavedScriptsChanged,
  syncOverlayForRecordingStart,
  restoreOverlayToHud,
}: UseScriptRecorderArgs) {
  const startTimeRef = useRef<number>(0);
  const lastActionTimeRef = useRef<number>(0);

  const handleCanvasClick = useCallback((x: number, y: number) => {
    if (mode === AppMode.RECORDING) {
      const now = Date.now();

      setScript(prev => {
        const last = prev.steps[prev.steps.length - 1];

        // 計算與上一次動作的間隔
        const delay = Math.max(0, now - lastActionTimeRef.current);

        // 去重：如果與上一個 step 距離很近且時間差極短，視為同一次點擊
        if (last) {
          const dx = last.x - x;
          const dy = last.y - y;
          if ((dx * dx + dy * dy) < 144 && delay < 150) {
            return prev;
          }
        }

        // 在 updater 內同步更新 ref，確保與新增 step 一致
        lastActionTimeRef.current = now;

        const newStep: ClickStep = {
          id: uuidv4(),
          x,
          y,
          delay,
          type: 'click',
          repeat: 1,
          repeatInterval: 100
        };

        // 錄製穿透：通知 Android 在底層 App 上執行原生 tap
        getAndroidBridge()?.dispatchRecordedGesture?.(x, y);

        return { ...prev, steps: [...prev.steps, newStep] };
      });
    } else if (mode === AppMode.IDLE) {
      setSelectedStepId(null);
    }
  }, [mode, setScript, setSelectedStepId]);

  const handleCanvasSwipe = useCallback((x: number, y: number, endX: number, endY: number, swipeDuration: number) => {
    if (mode === AppMode.RECORDING) {
      const now = Date.now();

      setScript(prev => {
        const delay = Math.max(0, now - swipeDuration - lastActionTimeRef.current);
        lastActionTimeRef.current = now;

        const newStep: ClickStep = {
          id: uuidv4(),
          x,
          y,
          endX,
          endY,
          swipeDuration,
          delay,
          type: 'swipe',
          repeat: 1,
          repeatInterval: 100
        };

        // 錄製穿透：通知 Android 在底層 App 上執行原生 swipe
        getAndroidBridge()?.dispatchRecordedSwipe?.(x, y, endX, endY, swipeDuration);

        return { ...prev, steps: [...prev.steps, newStep] };
      });
    }
  }, [mode, setScript]);

  const toggleRecord = useCallback(() => {
    if (mode === AppMode.RECORDING) {
      // STOP RECORDING
      setScript(prev => {
        // 完成錄製時自動整併同一位置的連續點擊為該點重複次數
        const consolidated = consolidateSteps(prev.steps);
        const now = Date.now();

        // Calculate steps duration based on LATEST consolidated script state
        let stepsDuration = 0;
        consolidated.forEach(s => {
          stepsDuration += s.delay;
          if (s.repeat > 1) stepsDuration += (s.repeat - 1) * s.repeatInterval;
        });

        // Tail is time from last click to now
        // lastActionTimeRef is mutable and holds the timestamp of the last click (or start if no clicks)
        const tail = Math.max(0, now - lastActionTimeRef.current);
        const totalDuration = stepsDuration + tail;

        const finalScript = {
          ...prev,
          steps: consolidated,
          metadata: {
            ...prev.metadata,
            duration: totalDuration
          }
        };

        // 錄製結束時自動儲存，使腳本可供後續編輯/播放
        try {
          persistScript(finalScript);
        } catch (e) {
          console.error('Auto-save after recording failed', e);
        }

        return finalScript;
      });
      setMode(AppMode.IDLE);
      setSessionStartTime(null);

      // 刷新已儲存腳本列表
      onSavedScriptsChanged();

      // 通知 Android 停止錄製穿透 tap
      android.setRecordingMode(false);

      // 錄製結束：還原成只覆蓋 HUD 的觸控區
      restoreOverlayToHud();
    } else {
      // START RECORDING
      // App 畫面內無法執行穿透錄製 → 提示切換到懸浮 HUD
      if (!gateHostRuntime('record')) return;

      // 通知 Android 開始錄製穿透 tap
      android.setRecordingMode(true);

      // 強制同步 HUD 排除區並擴展觸控層至全螢幕
      syncOverlayForRecordingStart();

      setSelectedStepId(null);
      setMode(AppMode.RECORDING);
      const now = Date.now();
      startTimeRef.current = now;
      lastActionTimeRef.current = now; // Initialize relative timer
      setSessionStartTime(now);
    }
  }, [
    mode,
    setScript,
    setMode,
    setSessionStartTime,
    setSelectedStepId,
    gateHostRuntime,
    onSavedScriptsChanged,
    syncOverlayForRecordingStart,
    restoreOverlayToHud,
  ]);

  return {
    handleCanvasClick,
    handleCanvasSwipe,
    toggleRecord,
  };
}
