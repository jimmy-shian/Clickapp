import { Capacitor, registerPlugin } from '@capacitor/core';
import adConfig from '../../admob-config.json';

interface StartupAdPlugin {
  /**
   * 在指定的畫面位置 (css px = dp) 上放置 AdMob 原生進階廣告卡片。
   * 由 plugin 以原生 NativeAdView 渲染，確保曝光與點擊歸因正確。
   * height ＝ 廣告槽高度，原生卡片會依此縮排，不會溢出版位蓋住其他元素。
   */
  showNativeAt(options: { adUnitId: string; x: number; y: number; width: number; height?: number }): Promise<{ loaded: boolean }>;
  /** 版面位移（旋轉／系統列 inset 變化）時只重新定位既有卡片，不重新載入廣告 */
  updateNativeAt(options: { x: number; y: number; width: number }): Promise<void>;
  hideNative(): Promise<void>;
}

const StartupAd = registerPlugin<StartupAdPlugin>('StartupAd');

type AdUnitKey = keyof typeof adConfig.units & string;

/** 原生廣告層同一時間只有一個 view，記錄目前佔用它的廣告槽元素。 */
let activeSlot: HTMLElement | null = null;

/** 原生廣告層被釋放時廣播的事件，讓其餘可見廣告槽重新接手。 */
const NATIVE_AD_HIDDEN = 'startup-ad-hidden';

/**
 * 監聽原生廣告層被釋放，回傳解除監聽函式。
 * 典型情境：開場 SplashAd 蓋住原生層時，位於下層的 slot 先讓位；
 * Splash 收掉的瞬間會派發事件，此處再依目前可見狀態重新請求。
 */
export function onNativeAdHidden(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(NATIVE_AD_HIDDEN, listener);
  return () => window.removeEventListener(NATIVE_AD_HIDDEN, listener);
}

/**
 * 把真實的 AdMob 原生進階廣告放進設計廣告槽的位置，
 * 讓「你設計的廣告畫面」與「Google 的廣告」合為同一層。
 * adUnitKey 對應 admob-config.json 的 units.*（開場用 splash，其餘位置傳自己的 key）。
 */
export function showNativeAdInSlot(slot: HTMLElement | null, adUnitKey: AdUnitKey = 'splash'): Promise<boolean> {
  const adUnitId = adConfig.units[adUnitKey];
  if (!Capacitor.isNativePlatform() || !slot || !adUnitId?.startsWith('ca-app-pub-')) {
    return Promise.resolve(false);
  }

  // 原生層只有一個：其他仍連在畫面上的 slot 不搶走，等對方 hide 派發事件時再接手。
  if (activeSlot && activeSlot !== slot && activeSlot.isConnected) {
    return Promise.resolve(false);
  }

  const rect = slot.getBoundingClientRect();
  if (rect.width < 80 || rect.height < 80 || rect.bottom < 0) {
    return Promise.resolve(false);
  }

  activeSlot = slot;
  return StartupAd.showNativeAt({
    adUnitId,
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
  })
    .then((res) => {
      if (!res?.loaded && activeSlot === slot) activeSlot = null;
      return !!res?.loaded;
    })
    .catch((error) => {
      console.warn('[AdMob] native ad was skipped:', error);
      // 請求失敗時僅釋放佔用，不派發事件，避免多個 slot 在錯誤情境下互相觸發重試迴圈。
      if (activeSlot === slot) activeSlot = null;
      return false;
    });
}

/**
 * 版面位移後重新定位原生廣告卡片（不重新載入廣告，避免重複曝光計數）。
 * 沒有已載入的原生廣告，或目前佔用者非此 slot 時直接略過。
 */
export function updateNativeAdInSlot(slot: HTMLElement | null): void {
  if (!Capacitor.isNativePlatform() || !slot) return;
  if (activeSlot && activeSlot !== slot) return;
  const rect = slot.getBoundingClientRect();
  if (rect.width < 80 || rect.height < 80) return;
  void StartupAd.updateNativeAt({
    x: rect.left,
    y: rect.top,
    width: rect.width,
  }).catch(() => undefined);
}

/**
 * 廣告槽關閉（倒數結束 / 後門略過 / 切換懸浮模式）時移除原生廣告層，並派發事件讓其餘可見 slot 接手。
 * 若傳入 slot，僅在該 slot 為目前佔用者時才移除，避免誤關其他可見廣告槽。
 */
export function hideNativeAdInSlot(slot?: HTMLElement | null): void {
  if (slot && activeSlot && activeSlot !== slot) return;
  activeSlot = null;
  if (Capacitor.isNativePlatform()) {
    void StartupAd.hideNative().catch(() => undefined);
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(NATIVE_AD_HIDDEN));
}
