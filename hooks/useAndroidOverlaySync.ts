import { useState, useEffect, useCallback, useRef } from 'react';
import { AppMode } from '../types';
import { android, subscribeKeyboardOpen } from '../utils/android';
import { withTouchPadding, EXPANDED_EXTRA_BOTTOM, unionRects } from '../utils/geometry';

interface UseAndroidOverlaySyncArgs {
  mode: AppMode;
  selectedStepId: string | null;
  isHost: boolean;
}

/** 同步 HUD / StepEditor 矩形與虛擬鍵盤狀態到 Android Accessibility Overlay 觸控層 */
export function useAndroidOverlaySync({
  mode,
  selectedStepId,
  isHost,
}: UseAndroidOverlaySyncArgs) {
  const [hudBottomPx, setHudBottomPx] = useState(520);

  // 鍵盤開關（任一輸入框聚焦即開）：開著時觸控層從全螢幕縮為 HUD＋編輯器聯集，
  // 鍵盤區觸控穿透給 IME，按鍵不再被轉發進 WebView 造成 blur 關鍵盤
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  useEffect(() => subscribeKeyboardOpen(setIsKeyboardOpen), []);

  // HUD Rect for Android touch layer alignment
  const hudRectRef = useRef({ x: 20, y: 20, width: 380, height: 500, isCollapsed: false });
  // StepEditor 面板矩形（viewport CSS px；只在鍵盤開啟＋編輯中時與 HUD 聯集設觸控層）
  const editorRectRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
  // 節流：避免拖曳 HUD 時高頻呼叫 WindowManager（發燙/耗電主因之一）
  const lastHudSyncRef = useRef(0);
  const pendingHudSyncRef = useRef<number | null>(null);

  // Helper: sync overlay rect to Android if bridge is available
  // useCallback 穩定引用：避免 FloatingHUD 矩形同步 effect 在每次 render（打字/計時 tick）都觸發原生重排
  const updateAndroidOverlayRect = useCallback((x: number, y: number, width: number, height: number) => {
    android.reportOverlayRect(x, y, width, height);
  }, []);

  /** 當鍵盤開啟時，嚴格將觸控 overlay 限制在虛擬鍵盤上緣以上，絕不覆蓋鍵盤區 */
  const clampOverlayAboveKeyboard = useCallback((rect: { x: number; y: number; width: number; height: number }) => {
    if (typeof window === 'undefined') return rect;
    // 取得可視區高度（鍵盤上緣），預留 8px 安全距離
    const viewportHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight * 0.55;
    const maxBottom = Math.max(40, viewportHeight - 8);
    if (rect.y >= maxBottom) {
      return { x: rect.x, y: rect.y, width: 0, height: 0 };
    }
    const clampedHeight = Math.min(rect.height, Math.max(0, maxBottom - rect.y));
    return { ...rect, height: clampedHeight };
  }, []);

  /** 將 HUD 矩形套用到觸控 overlay（縮小外擴 padding / 展開底部加高，鍵盤開啟時限制在鍵盤以上） */
  const applyTouchOverlayRect = useCallback((rect: { x: number; y: number; width: number; height: number; isCollapsed: boolean }) => {
    if (rect.isCollapsed) {
      // 縮小時外擴一圈 padding，避免因座標/尺寸誤差導致點不到
      const p = withTouchPadding(rect);
      const target = isKeyboardOpen ? clampOverlayAboveKeyboard(p) : p;
      updateAndroidOverlayRect(target.x, target.y, target.width, target.height);
    } else {
      // 展開時底部外加高度，確保底部按鈕在 overlay 範圍內
      const extraH = isKeyboardOpen ? 0 : EXPANDED_EXTRA_BOTTOM;
      const target = isKeyboardOpen
        ? clampOverlayAboveKeyboard({ ...rect, height: rect.height + extraH })
        : { ...rect, height: rect.height + extraH };
      updateAndroidOverlayRect(target.x, target.y, target.width, target.height);
    }
  }, [updateAndroidOverlayRect, isKeyboardOpen, clampOverlayAboveKeyboard]);

  /** 回報 HUD 矩形給 Android（CSS px → 螢幕 px），錄製時排除此區域不穿透 tap */
  const reportHudRectToAndroid = useCallback((rect: { x: number; y: number; width: number; height: number }) => {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    android.setHudRect(rect.x * dpr, rect.y * dpr, rect.width * dpr, rect.height * dpr);
  }, []);

  /** 鍵盤開啟＋編輯中：觸控層改為 HUD＋編輯器面板的外包聯集（嚴格限制在鍵盤以上，穿透鍵盤給 IME） */
  const applyUnionTouchRect = useCallback(() => {
    const u = unionRects(hudRectRef.current, editorRectRef.current);
    const clamped = clampOverlayAboveKeyboard(u);
    updateAndroidOverlayRect(clamped.x, clamped.y, clamped.width, clamped.height);
  }, [updateAndroidOverlayRect, clampOverlayAboveKeyboard]);

  /** 開始錄製時：強制同步 HUD 排除區，並將觸控 overlay 擴展至全螢幕供 ClickCanvas 擷取點擊 */
  const syncOverlayForRecordingStart = useCallback(() => {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const r = hudRectRef.current;
    // 展開時加 extraBottom，與 handleHudRectChange 一致
    const extraH = r.isCollapsed ? 0 : EXPANDED_EXTRA_BOTTOM;
    android.setHudRect(
      r.x * dpr,
      r.y * dpr,
      r.width * dpr,
      (r.height + extraH) * dpr
    );

    if (typeof window !== 'undefined') {
      const w = window.innerWidth || r.width;
      const h = window.innerHeight || r.height;
      updateAndroidOverlayRect(0, 0, w, h);
    } else {
      updateAndroidOverlayRect(0, 0, r.width, r.height);
    }
  }, [updateAndroidOverlayRect]);

  /** 錄製結束時：還原成只覆蓋 HUD 的觸控區 */
  const restoreOverlayToHud = useCallback(() => {
    const r = hudRectRef.current;
    updateAndroidOverlayRect(r.x, r.y, r.width, r.height);
  }, [updateAndroidOverlayRect]);

  // useCallback 穩定引用：打字/計時 tick 不改變此函式身份，HUD 端矩形同步 effect 才不會誤觸原生重排
  const handleHudRectChange = useCallback((x: number, y: number, width: number, height: number, isCollapsed: boolean) => {
    const isEditing = mode === AppMode.IDLE && selectedStepId !== null;
    const prev = hudRectRef.current;
    // 相同矩形直接跳過（HUD 端已去重，這裡是第二道防線）
    if (prev.x === x && prev.y === y && prev.width === width && prev.height === height && prev.isCollapsed === isCollapsed) {
      return;
    }
    const dx = Math.abs(prev.x - x);
    const dy = Math.abs(prev.y - y);
    const hasSizeChanged = prev.width !== width || prev.height !== height;
    // 距離變化小於 2px 且尺寸與收合無變化時略過，降低微幅震顫引發的原生 IPC
    if (prev.isCollapsed === isCollapsed && !hasSizeChanged && dx < 2 && dy < 2) {
      return;
    }
    hudRectRef.current = { x, y, width, height, isCollapsed };
    if (isHost) {
      const nextBottom = Math.round(y + height);
      setHudBottomPx((prevBottom) => (prevBottom === nextBottom ? prevBottom : nextBottom));
    }

    // 節流：拖曳中最多 ~5次/秒呼叫 WindowManager（200ms），大幅降低發燙；收合狀態切換則立即同步
    const now = Date.now();
    if (prev.isCollapsed !== isCollapsed || now - lastHudSyncRef.current > 200) {
      lastHudSyncRef.current = now;
    } else {
      // 拖尾補送：節流期間被丟棄的最終位置，220ms 後補送一次，避免觸控層停在舊座標
      if (pendingHudSyncRef.current !== null) window.clearTimeout(pendingHudSyncRef.current);
      const snapMode = mode;
      const snapEditing = isEditing;
      const snapSelected = selectedStepId;
      const snapKeyboard = isKeyboardOpen;
      pendingHudSyncRef.current = window.setTimeout(() => {
        pendingHudSyncRef.current = null;
        lastHudSyncRef.current = Date.now();
        const r = hudRectRef.current;
        reportHudRectToAndroid(r);
        // 與即時路徑一致：鍵盤開著時不用全螢幕，編輯中用聯集
        if (snapKeyboard) {
          if (snapMode === AppMode.IDLE && snapSelected !== null) {
            applyUnionTouchRect();
          } else {
            applyTouchOverlayRect(r);
          }
        } else if (snapMode !== AppMode.RECORDING && !snapEditing) {
          applyTouchOverlayRect(r);
        }
      }, 220);
      return;
    }

    reportHudRectToAndroid({ x, y, width, height });

    // 鍵盤開著時不用全螢幕：改用 HUD（＋編輯中再聯集編輯器面板），鍵盤區穿透給 IME；
    // 錄製/編輯＋鍵盤關閉時維持原邏輯（錄製由 toggleRecord 控制全螢幕）
    if (isKeyboardOpen) {
      if (mode === AppMode.IDLE && selectedStepId !== null) {
        applyUnionTouchRect();
      } else {
        applyTouchOverlayRect({ x, y, width, height, isCollapsed });
      }
      return;
    }

    // 非錄製狀態下，用 HUD 矩形當作觸控 overlay；錄製時 overlay 由 toggleRecord 控制
    if (mode !== AppMode.RECORDING && !isEditing) {
      applyTouchOverlayRect({ x, y, width, height, isCollapsed });
    }
  }, [mode, selectedStepId, isHost, isKeyboardOpen, applyTouchOverlayRect, applyUnionTouchRect, reportHudRectToAndroid]);

  /** StepEditor 面板矩形回報：只在鍵盤開啟＋編輯中時即時刷新聯集觸控層 */
  const handleEditorRectChange = useCallback((x: number, y: number, width: number, height: number) => {
    editorRectRef.current = { x, y, width, height };
    if (isKeyboardOpen && mode === AppMode.IDLE && selectedStepId !== null) {
      applyUnionTouchRect();
    }
  }, [isKeyboardOpen, mode, selectedStepId, applyUnionTouchRect]);

  // 監聽視窗可視高度變化（鍵盤彈出/收起時），動態調整觸控層避開鍵盤；支援手機內建導覽列/返回鍵自動收闔
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const onViewportResize = () => {
      // 若視窗高度恢復到接近 window.innerHeight，代表使用者透過手機內建導覽列/返回鍵收闔了鍵盤
      if (window.visualViewport && window.visualViewport.height >= window.innerHeight - 60) {
        if (isKeyboardOpen) {
          android.setKeyboardOpen(false);
          android.clearInputFocus();
          return;
        }
      }

      if (isKeyboardOpen) {
        const isEditing = mode === AppMode.IDLE && selectedStepId !== null;
        if (isEditing) {
          applyUnionTouchRect();
        } else {
          applyTouchOverlayRect(hudRectRef.current);
        }
      }
    };
    window.visualViewport.addEventListener('resize', onViewportResize);
    return () => window.visualViewport?.removeEventListener('resize', onViewportResize);
  }, [isKeyboardOpen, mode, selectedStepId, applyUnionTouchRect, applyTouchOverlayRect]);

  useEffect(() => {
    const isEditing = mode === AppMode.IDLE && selectedStepId !== null;

    // 鍵盤開著時不用全螢幕（否則鍵盤按鍵被轉發進 WebView → blur → 鍵盤關閉）：
    // 編輯中改用 HUD＋編輯器聯集，其餘用 HUD 矩形；關閉後恢復全螢幕
    if (isKeyboardOpen) {
      if (isEditing) {
        applyUnionTouchRect();
      } else {
        applyTouchOverlayRect(hudRectRef.current);
      }
      return;
    }

    if (mode === AppMode.RECORDING || isEditing) {
      if (typeof window !== 'undefined') {
        const w = window.innerWidth || hudRectRef.current.width;
        const h = window.innerHeight || hudRectRef.current.height;
        updateAndroidOverlayRect(0, 0, w, h);
      } else {
        updateAndroidOverlayRect(0, 0, hudRectRef.current.width, hudRectRef.current.height);
      }
    } else {
      applyTouchOverlayRect(hudRectRef.current);
    }
  }, [mode, selectedStepId, isKeyboardOpen, applyTouchOverlayRect, applyUnionTouchRect, updateAndroidOverlayRect]);

  // Cleanup pending throttled sync timer on unmount
  useEffect(() => {
    return () => {
      if (pendingHudSyncRef.current !== null) {
        window.clearTimeout(pendingHudSyncRef.current);
        pendingHudSyncRef.current = null;
      }
    };
  }, []);

  return {
    isKeyboardOpen,
    hudBottomPx,
    handleHudRectChange,
    handleEditorRectChange,
    syncOverlayForRecordingStart,
    restoreOverlayToHud,
  };
}
