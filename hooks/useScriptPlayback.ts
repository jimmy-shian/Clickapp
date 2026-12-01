import { useState, useEffect, useCallback, useRef } from 'react';
import { AppMode, ClickScript } from '../types';
import { getAndroidBridge } from '../utils/android';
import { getTailDuration } from '../utils/timeline';

/** 從中途步驟開始播放時的固定開場倒數（wall-clock ms，不隨播放速度縮放，不看前面步驟間隔） */
const OPENING_COUNTDOWN_MS = 3000;

interface UseScriptPlaybackArgs {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  script: ClickScript;
  selectedStepId: string | null;
  setSelectedStepId: (id: string | null) => void;
  setSessionStartTime: (ts: number | null) => void;
  gateHostRuntime: (kind: 'record' | 'play') => boolean;
}

/** 管理腳本播放排程、速度倍率、循環計數、視覺進度節流與原生手勢派發 */
export function useScriptPlayback({
  mode,
  setMode,
  script,
  selectedStepId,
  setSelectedStepId,
  setSessionStartTime,
  gateHostRuntime,
}: UseScriptPlaybackArgs) {
  // Playback Visual State
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const playbackSpeedRef = useRef(1); // Ref to access current speed inside playback closures

  // Playback Refs
  const playbackTimeoutRef = useRef<number | null>(null);
  const isPlayingRef = useRef(false);
  const loopCounterRef = useRef(0);
  const lastPlaybackUiUpdateRef = useRef<number>(0);

  // Playback UI State
  const [activePlaybackStepIndex, setActivePlaybackStepIndex] = useState<number | null>(null);
  // 已完成的循環次數（state 版，供 HUD 縮小時顯示；loopCount=0 無限循環也會累計）
  const [completedLoops, setCompletedLoops] = useState(0);
  // 本輪起始步驟（從中間開始播放時，首步觸發前的進度/下一步顯示基準）
  const [playbackStartIndex, setPlaybackStartIndex] = useState(0);

  // Sync Speed Ref
  useEffect(() => {
    playbackSpeedRef.current = playbackSpeed;
  }, [playbackSpeed]);

  const stopPlayback = useCallback(() => {
    if (playbackTimeoutRef.current) {
      clearTimeout(playbackTimeoutRef.current);
    }
    isPlayingRef.current = false;
    setActivePlaybackStepIndex(null);
    setPlaybackStartIndex(0);
    setMode(AppMode.IDLE);
    setSessionStartTime(null);
    // completedLoops 保留，供展開版時間軸查看本次共執行幾次；下次播放開始時重置
  }, [setMode, setSessionStartTime]);

  const playStep = useCallback((index: number, subRepeatIndex: number = 0, isInitialJumpStep: boolean = false) => {
    if (!isPlayingRef.current) return;
    const speed = playbackSpeedRef.current;

    // SCRIPT ENDED
    if (index >= script.steps.length) {
      // 尾段等待：錄製總長超出步驟總和的部分（與從哪一步開始無關，中途開始也等同樣的 tail）
      const recordedDuration = script.metadata.duration || 0;
      // Adjust tail for speed
      const tailDelay = Math.max(500, getTailDuration(script.steps, recordedDuration)) / speed;

      if (script.metadata.loop) {
        // Check loop count: 0 = infinite, N = loop N times
        const maxLoops = script.metadata.loopCount || 0;
        loopCounterRef.current += 1;
        setCompletedLoops(loopCounterRef.current); // 同步給 HUD（每輪一次，低頻）

        if (maxLoops > 0 && loopCounterRef.current >= maxLoops) {
          // Reached max loop count, stop
          playbackTimeoutRef.current = window.setTimeout(() => {
            stopPlayback();
          }, tailDelay);
        } else {
          playbackTimeoutRef.current = window.setTimeout(() => {
            setSessionStartTime(Date.now()); // Reset timer for visual loop
            setPlaybackStartIndex(0); // 新一輪從頭開始，顯示基準同步歸零
            playStep(0, 0, false);
          }, tailDelay);
        }
      } else {
        playbackTimeoutRef.current = window.setTimeout(() => {
          stopPlayback();
        }, tailDelay);
      }
      return;
    }

    const step = script.steps[index];
    // 若是從指定點跳轉開始播放（起始點），第一下立即執行無須倒數等待前一步間隔
    const delay = isInitialJumpStep
      ? 0
      : (subRepeatIndex === 0 ? step.delay : step.repeatInterval) / speed;

    playbackTimeoutRef.current = window.setTimeout(() => {
      if (!isPlayingRef.current) return;

      // 視覺節流至 ~4Hz（>=250ms）或首步/尾步更新，解耦手勢 dispatch 與 React 畫面重繪
      const nowUi = Date.now();
      if (nowUi - lastPlaybackUiUpdateRef.current >= 250 || index === script.steps.length - 1 || isInitialJumpStep) {
        lastPlaybackUiUpdateRef.current = nowUi;
        setActivePlaybackStepIndex(index);
      }

      // --- PERFORM NATIVE GESTURE (gesture dispatch) ---
      // 使用 canvas CSS 座標直接傳入 performClick / performSwipe，
      // Java 端會用 canvas↔screen 比例做正確換算，不再用 dpr 乘法。

      if (step.type === 'swipe' && step.endX !== undefined && step.endY !== undefined) {
        const swipeDur = step.swipeDuration ?? 300;
        const bridge = getAndroidBridge();
        if (bridge?.performSwipe) {
          bridge.performSwipe(step.x, step.y, step.endX, step.endY, swipeDur);
        } else if (bridge?.swipe) {
          // 後備：舊版直接 pixel swipe
          const dpr = window.devicePixelRatio || 1;
          bridge.swipe(step.x * dpr, step.y * dpr, step.endX * dpr, step.endY * dpr, swipeDur);
        }
      } else {
        // Tap gesture — 使用 performClick（有 ratio mapping）
        getAndroidBridge()?.performClick?.(step.x, step.y);
      }
      // ----------------------------

      // NOTE: Visual updates removed to improve click performance/timing

      // Schedule Next
      if (step.repeat > 1 && subRepeatIndex < step.repeat - 1) {
        playStep(index, subRepeatIndex + 1, false);
      } else {
        playStep(index + 1, 0, false);
      }
    }, delay);

  }, [script.steps, script.metadata.loop, script.metadata.loopCount, script.metadata.duration, stopPlayback, setSessionStartTime]);

  const togglePlay = useCallback((fromStepId?: string | null) => {
    if (mode === AppMode.PLAYING) {
      stopPlayback();
    } else {
      if (script.steps.length === 0) return;

      // App 畫面內無法在底層 App 執行手勢 → 提示切換到懸浮 HUD
      if (!gateHostRuntime('play')) return;

      // Determine start index: if a step is selected, start from that step
      const targetStepId = typeof fromStepId === 'string' ? fromStepId : selectedStepId;
      let startIndex = 0;
      let isJump = false;
      if (targetStepId) {
        const idx = script.steps.findIndex(s => s.id === targetStepId);
        if (idx >= 0) {
          startIndex = idx;
          if (idx > 0) isJump = true;
        }
      }

      setMode(AppMode.PLAYING);
      setSelectedStepId(null);
      isPlayingRef.current = true;
      loopCounterRef.current = 0;
      setCompletedLoops(0);
      // 從中途開始（startIndex > 0）一律先跑固定開場倒數（wall-clock，不隨速度縮放，
      // 不看前面步驟之間的間隔）；整段從頭播（startIndex === 0）則直接執行不管開場。
      // sessionStart 設為「起鏈時刻」（按下時刻 + 開場），開場期間 live 為負值，
      // 其絕對值即開場剩餘毫秒，歸零瞬間起鏈（見 hooks/usePlaybackProgress）。
      const openingMs = startIndex > 0 ? OPENING_COUNTDOWN_MS : 0;
      setPlaybackStartIndex(startIndex);
      setSessionStartTime(Date.now() + openingMs);

      // Start the chain after the opening countdown (若從中途點播放則首步直接觸發，忽略該步 delay)
      playbackTimeoutRef.current = window.setTimeout(() => {
        playStep(startIndex, 0, isJump);
      }, openingMs);
    }
  }, [mode, script.steps, selectedStepId, gateHostRuntime, stopPlayback, setMode, setSelectedStepId, setSessionStartTime, playStep]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (playbackTimeoutRef.current) clearTimeout(playbackTimeoutRef.current);
    };
  }, []);

  return {
    playbackSpeed,
    setPlaybackSpeed,
    activePlaybackStepIndex,
    completedLoops,
    playbackStartIndex,
    stopPlayback,
    togglePlay,
  };
}
