import React, { useState, useRef, useEffect, useCallback } from 'react';
import { clampToViewport } from '../utils/geometry';
import { useWindowDrag, getDragClientXY } from './useWindowDrag';

export interface WindowPosition {
  x: number;
  y: number;
}

export interface WindowSize {
  width: number;
  height: number;
}

export interface ViewportSize {
  w: number;
  h: number;
}

/** 讀取目前可視區尺寸（SSR 安全預設 400x600） */
export function readViewportSize(): ViewportSize {
  if (typeof window === 'undefined') return { w: 400, h: 600 };
  return { w: window.innerWidth, h: window.innerHeight };
}

/** 共用視窗邊界夾緊：將座標限制在可視區內（供 FloatingHUD 與 StepEditor 共用） */
export function clampWindowPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  margin: number = 0,
  viewport?: ViewportSize
): WindowPosition {
  return clampToViewport(x, y, width, height, margin, viewport);
}

/** 共用視窗尺寸夾緊：直/橫旋轉縮小時避免視窗寬高超出可視區 */
export function clampWindowSize(
  width: number,
  height: number,
  minWidth: number,
  minHeight: number,
  margin: number = 8,
  viewport?: ViewportSize
): WindowSize {
  const vp = viewport ?? readViewportSize();
  const maxW = Math.max(0, vp.w - margin * 2);
  const maxH = Math.max(0, vp.h - margin * 2);
  const effectiveMinW = Math.min(minWidth, maxW);
  const effectiveMinH = Math.min(minHeight, maxH);
  return {
    width: Math.round(Math.min(Math.max(width, effectiveMinW), Math.max(effectiveMinW, maxW))),
    height: Math.round(Math.min(Math.max(height, effectiveMinH), Math.max(effectiveMinH, maxH))),
  };
}

/** 追蹤可視區尺寸變化（resize / orientationchange / visualViewport），供 FloatingHUD 與 StepEditor 共用 */
export function useViewportSize(onResize?: (vp: ViewportSize) => void): ViewportSize {
  const [viewport, setViewport] = useState<ViewportSize>(readViewportSize);
  const onResizeRef = useRef(onResize);
  onResizeRef.current = onResize;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleViewportChange = () => {
      const next = { w: window.innerWidth, h: window.innerHeight };
      setViewport((prev) => (prev.w === next.w && prev.h === next.h ? prev : next));
      onResizeRef.current?.(next);
    };
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);
    window.visualViewport?.addEventListener('resize', handleViewportChange);
    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleViewportChange);
      window.visualViewport?.removeEventListener('resize', handleViewportChange);
    };
  }, []);

  return viewport;
}

interface UseResizableWindowOptions {
  initialPosition?: WindowPosition;
  initialSize?: WindowSize;
  minWidth?: number;
  minHeight?: number;
  /** 取得目前實際佔用尺寸（例如收合為 pill 時與展開時不同） */
  getEffectiveSize: (size: WindowSize) => WindowSize;
  /** 外部狀態變動（收合／模式／步驟數）需要重新夾緊位置時，透過此 key 觸發 */
  clampTriggerKey?: string;
}

/** 管理可拖曳與可縮放浮動視窗的位置、尺寸、視口旋轉自適應與邊界夾緊 */
export function useResizableWindow({
  initialPosition = { x: 20, y: 20 },
  initialSize = { width: 380, height: 500 },
  minWidth = 250,
  minHeight = 200,
  getEffectiveSize,
  clampTriggerKey = '',
}: UseResizableWindowOptions) {
  const [position, setPosition] = useState<WindowPosition>(initialPosition);
  const [size, setSize] = useState<WindowSize>(initialSize);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);

  const hasMovedRef = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const resizeStart = useRef({ x: 0, y: 0, w: 0, h: 0 });
  const getEffectiveSizeRef = useRef(getEffectiveSize);
  getEffectiveSizeRef.current = getEffectiveSize;

  // 初次掛載依視窗比例計算合適寬高並夾緊位置，避免 HUD 超出畫面
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const isPortrait = viewportH >= viewportW;
    const targetW = Math.round(viewportW * 0.75);
    const targetH = Math.round(viewportH * (isPortrait ? 0.65 : 0.9));

    setSize((prev) => {
      if (prev.width !== initialSize.width || prev.height !== initialSize.height) return prev;
      return {
        width: Math.max(minWidth, targetW),
        height: Math.max(minHeight, targetH),
      };
    });

    setPosition((prev) => {
      const clamped = clampWindowPosition(
        prev.x,
        prev.y,
        Math.max(minWidth, targetW),
        Math.max(minHeight, targetH),
        0,
        { w: viewportW, h: viewportH }
      );
      return clamped;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 直/橫旋轉自適應：視窗尺寸變化時把 HUD 縮放＋位置 clamp 回可視區內。
  // 只做「縮小以適應」，不自動放大，保留使用者手動調整的尺寸。
  useViewportSize(
    useCallback(
      (vp: ViewportSize) => {
        setSize((prev) => {
          const next = clampWindowSize(prev.width, prev.height, minWidth, minHeight, 8, vp);
          if (next.width === prev.width && next.height === prev.height) return prev;
          return next;
        });
        // 先保證 header（48px）一定在畫面內可拖曳；完整尺寸的精確 clamp 由下一個 [size] effect 補上
        setPosition((prev) => {
          const next = clampWindowPosition(prev.x, prev.y, 48, 48, 0, vp);
          if (next.x === prev.x && next.y === prev.y) return prev;
          return next;
        });
      },
      [minWidth, minHeight]
    )
  );

  // 尺寸或收合狀態變化後再用完整寬高精確 clamp 位置，避免縮放後右/下緣仍在畫面外
  useEffect(() => {
    setPosition((prev) => {
      const effective = getEffectiveSizeRef.current(size);
      const clamped = clampWindowPosition(prev.x, prev.y, effective.width, effective.height);
      if (clamped.x === prev.x && clamped.y === prev.y) return prev;
      return clamped;
    });
  }, [size, clampTriggerKey]);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (isResizing) return;
      setIsDragging(true);
      hasMovedRef.current = false;
      dragStart.current = { x: e.clientX - position.x, y: e.clientY - position.y };
    },
    [isResizing, position.x, position.y]
  );

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (isResizing) return;
      setIsDragging(true);
      hasMovedRef.current = false;
      const touch = e.touches[0];
      dragStart.current = { x: touch.clientX - position.x, y: touch.clientY - position.y };
    },
    [isResizing, position.x, position.y]
  );

  const handleResizeMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setIsResizing(true);
      resizeStart.current = {
        x: e.clientX,
        y: e.clientY,
        w: size.width,
        h: size.height,
      };
    },
    [size.width, size.height]
  );

  const handleResizeTouchStart = useCallback(
    (e: React.TouchEvent) => {
      e.stopPropagation();
      setIsResizing(true);
      const touch = e.touches[0];
      resizeStart.current = {
        x: touch.clientX,
        y: touch.clientY,
        w: size.width,
        h: size.height,
      };
    },
    [size.width, size.height]
  );

  // 視窗拖曳/縮放：mouse / touch 共用全域監聽（hooks/useWindowDrag）
  useWindowDrag(
    isDragging || isResizing,
    (e) => {
      const { clientX, clientY } = getDragClientXY(e);

      if (isDragging) {
        const newX = clientX - dragStart.current.x;
        const newY = clientY - dragStart.current.y;
        const effective = getEffectiveSizeRef.current(size);
        const clamped = clampWindowPosition(newX, newY, effective.width, effective.height);

        if (!hasMovedRef.current) {
          const dx = Math.abs(clamped.x - position.x);
          const dy = Math.abs(clamped.y - position.y);
          if (dx > 3 || dy > 3) hasMovedRef.current = true;
        }
        setPosition(clamped);
      }

      if (isResizing) {
        const dx = clientX - resizeStart.current.x;
        const dy = clientY - resizeStart.current.y;
        setSize({
          width: Math.max(minWidth, resizeStart.current.w + dx),
          height: Math.max(minHeight, resizeStart.current.h + dy),
        });
      }
    },
    () => {
      setIsDragging(false);
      setIsResizing(false);
    }
  );

  return {
    position,
    size,
    isDragging,
    isResizing,
    hasMovedRef,
    handleMouseDown,
    handleTouchStart,
    handleResizeMouseDown,
    handleResizeTouchStart,
  };
}
