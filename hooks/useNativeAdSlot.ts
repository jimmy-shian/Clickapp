import { useEffect, useRef, useCallback } from 'react';
import {
  showNativeAdInSlot,
  updateNativeAdInSlot,
  hideNativeAdInSlot,
  onNativeAdHidden,
} from '../src/lib/startup-ad';
import {
  resolveAdBypass,
  isAdBypassed,
  createAdBypassBackdoor,
  type AdResetConfig,
  type AdBypassBackdoor,
} from '../src/lib/shared/adBypass';

type AdUnitKey = Parameters<typeof showNativeAdInSlot>[1];

export interface UseNativeAdSlotOptions {
  /** 是否允許掛載並顯示原生廣告槽（例如 safeAreaReady 且未被遮擋／封鎖） */
  active: boolean;
  /** admob-config.json 的 units key（預設 'splash'） */
  adUnitKey?: AdUnitKey;
  /** 請求前等待幾個 animationFrame 讓排版穩定（預設 1；底部 dock 可設 2） */
  settleFrames?: 1 | 2;
  /** 其他廣告槽釋放原生層（onNativeAdHidden）時是否自動接手 */
  takeoverOnHidden?: boolean;
  /** 是否透過 ResizeObserver 與 resize/orientationchange 同步定位（不重載廣告） */
  observeResize?: boolean;
  /** 外部版面變數（例如 safe-area insets）變化時重新定位既有廣告，不重載廣告 */
  repositionDeps?: readonly unknown[];
  /** ad-reset-config.json；若提供則先同步 reset token 再判定 bypass */
  resetConfig?: AdResetConfig | string | null;
  /** 5 秒 5 點後門觸發時的回呼 */
  onBackdoorTrigger?: () => void;
}

/**
 * 統一管理原生廣告槽（AdMob NativeAdView）的生命週期、版面重新定位與 5 秒 5 點後門略過，
 * 供 SplashAd 與 HostBottomAdDock 共用。
 */
export function useNativeAdSlot({
  active,
  adUnitKey = 'splash',
  settleFrames = 1,
  takeoverOnHidden = false,
  observeResize = false,
  repositionDeps = [],
  resetConfig,
  onBackdoorTrigger,
}: UseNativeAdSlotOptions) {
  // 每次 render 同步讀取 bypass 狀態，確保某一元件觸發後門後另一元件立即感知
  const isBypassed =
    resetConfig !== undefined ? resolveAdBypass(resetConfig) : isAdBypassed();

  const adSlotRef = useRef<HTMLDivElement | null>(null);
  const reqIdRef = useRef(0);
  const onBackdoorTriggerRef = useRef(onBackdoorTrigger);
  onBackdoorTriggerRef.current = onBackdoorTrigger;

  const backdoorRef = useRef<AdBypassBackdoor | null>(null);
  if (backdoorRef.current === null) {
    backdoorRef.current = createAdBypassBackdoor({
      onTrigger: () => onBackdoorTriggerRef.current?.(),
    });
  }

  const handleBackdoorClick = useCallback(() => {
    backdoorRef.current?.recordClick();
  }, []);

  const effectiveActive = active && !isBypassed;

  useEffect(() => {
    if (!effectiveActive) {
      reqIdRef.current += 1;
      if (adSlotRef.current) {
        hideNativeAdInSlot(adSlotRef.current);
      }
      return;
    }

    const slot = adSlotRef.current;
    if (!slot) return;

    let raf1 = 0;
    let raf2 = 0;
    let postLoadRaf = 0;
    let resizeRaf = 0;

    const requestNative = () => {
      const target = adSlotRef.current;
      if (!target) return;
      const myReq = ++reqIdRef.current;
      void showNativeAdInSlot(target, adUnitKey).then((loaded) => {
        if (loaded && myReq === reqIdRef.current && adSlotRef.current === target) {
          cancelAnimationFrame(postLoadRaf);
          postLoadRaf = requestAnimationFrame(() => {
            if (myReq === reqIdRef.current && adSlotRef.current === target) {
              updateNativeAdInSlot(target);
            }
          });
        }
      });
    };

    const scheduleRequest = () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (settleFrames >= 2) {
        raf1 = requestAnimationFrame(() => {
          raf2 = requestAnimationFrame(requestNative);
        });
      } else {
        raf1 = requestAnimationFrame(requestNative);
      }
    };

    scheduleRequest();

    const unsubscribeHidden = takeoverOnHidden
      ? onNativeAdHidden(scheduleRequest)
      : () => undefined;

    let observer: ResizeObserver | null = null;
    const syncPos = () => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        updateNativeAdInSlot(adSlotRef.current);
      });
    };

    if (observeResize) {
      observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncPos) : null;
      observer?.observe(slot);
      window.addEventListener('resize', syncPos);
      window.addEventListener('orientationchange', syncPos);
    }

    return () => {
      reqIdRef.current += 1;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      cancelAnimationFrame(postLoadRaf);
      cancelAnimationFrame(resizeRaf);
      unsubscribeHidden();
      observer?.disconnect();
      if (observeResize) {
        window.removeEventListener('resize', syncPos);
        window.removeEventListener('orientationchange', syncPos);
      }
      hideNativeAdInSlot(slot);
    };
  }, [effectiveActive, adUnitKey, settleFrames, takeoverOnHidden, observeResize]);

  // 版面位移（例如 safe-area insets 變化）時僅重新定位既有廣告，不重新載入
  useEffect(() => {
    if (!effectiveActive) return;
    updateNativeAdInSlot(adSlotRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveActive, ...repositionDeps]);

  return {
    adSlotRef,
    isBypassed,
    handleBackdoorClick,
  };
}
