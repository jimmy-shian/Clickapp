import React, { useState } from 'react';
import { useSafeAreaInsets } from '../src/lib/safe-area';
import { useViewportSize } from '../hooks/useResizableWindow';
import { useNativeAdSlot } from '../hooks/useNativeAdSlot';
import { AdSenseSlot } from './AdSenseSlot';

interface HostBottomAdDockProps {
  /** 開場廣告、公告、鍵盤、步驟編輯器或進入背景／懸浮模式時封鎖顯示 */
  blocked: boolean;
  /** 目前 FloatingHUD 下緣（CSS px）；與底部廣告區重疊時自動隱藏，避免蓋住操作區 */
  hudBottom: number;
}

/** 底部持續性原生廣告槽高度（CSS px = dp）：對應 StartupAdPlugin 左右雙欄卡片（MediaView >= 124×124dp） */
export const HOST_AD_SLOT_HEIGHT = 156;
/** 槽位上下安全間距（CSS px） */
const DOCK_PADDING_Y = 8;
/** HUD 下緣與廣告槽上緣的最小安全間距（CSS px） */
const HUD_CLEARANCE_PX = 8;

/**
 * 僅在 MainActivity（App 主畫面）底部空白處顯示的持續性原生廣告。
 *
 * 合規與防干擾原則：
 * - 絕不掛載於 OmniClickAccessibilityService 懸浮層（僅由 App.tsx 在 isHost 條件下渲染）。
 * - 進入懸浮模式／退到背景／開啟鍵盤／顯示公告／HUD 拖曳重疊時立即隱藏原生層。
 * - 開場 SplashAd 結束釋放原生層後，透過 onNativeAdHidden 自動無縫接手。
 */
export const HostBottomAdDock: React.FC<HostBottomAdDockProps> = ({ blocked, hudBottom }) => {
  const [dismissed, setDismissed] = useState(false);
  const { h: viewportHeight } = useViewportSize();
  const { insets, ready: safeAreaReady } = useSafeAreaInsets();

  // 計算底部廣告槽上緣：若 HUD 下緣進入此區域（含橫向窄高螢幕），自動避讓隱藏
  const dockTop = viewportHeight - insets.bottom - DOCK_PADDING_Y - HOST_AD_SLOT_HEIGHT;
  const hasEnoughRoom = dockTop >= 200 && hudBottom <= dockTop - HUD_CLEARANCE_PX;
  const canShowBase = !blocked && !dismissed && safeAreaReady && hasEnoughRoom;

  const { adSlotRef, isBypassed, handleBackdoorClick } = useNativeAdSlot({
    active: canShowBase,
    adUnitKey: 'splash',
    settleFrames: 2,
    takeoverOnHidden: true,
    observeResize: true,
    repositionDeps: [insets.bottom, insets.left, insets.right],
    onBackdoorTrigger: () => setDismissed(true),
  });

  if (!canShowBase || isBypassed) return null;

  return (
    <div
      className="fixed left-0 right-0 bottom-0 z-10 pointer-events-auto select-none"
      style={{
        paddingLeft: Math.max(12, insets.left),
        paddingRight: Math.max(12, insets.right),
        paddingBottom: insets.bottom + DOCK_PADDING_Y,
        paddingTop: DOCK_PADDING_Y,
      }}
      onClick={handleBackdoorClick}
    >
      <div
        ref={adSlotRef}
        className="relative w-full overflow-hidden rounded-xl"
        style={{ height: HOST_AD_SLOT_HEIGHT }}
      >
        <div className="h-full w-full flex items-stretch justify-center">
          <AdSenseSlot slotKey="splash" />
        </div>
      </div>
    </div>
  );
};
