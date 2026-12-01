import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { AppMode, ClickScript, SavedScriptSummary } from '../types';
import { Play, Square, Circle, Save, Trash2, GripHorizontal, MousePointer2, Minimize2, ChevronLeft, FileJson, CornerRightDown, Check, Gauge, Power } from 'lucide-react';
import { SafeNumberInput } from './SafeNumberInput';
import { MinimizedHUD } from './MinimizedHUD';
import { PlaybackTimeline } from './PlaybackTimeline';
import { EditableDurationDisplay } from './hud/EditableDurationDisplay';
import { LiveDurationDisplay } from './hud/LiveDurationDisplay';
import { StepRow } from './hud/StepRow';
import { BulkScriptModal } from './hud/BulkScriptModal';
import { ScriptListView } from './hud/ScriptListView';
import { DeleteScriptDialog, HostRuntimeHintDialog } from './hud/HudDialogs';
import { formatTime } from '../utils/format';
import { blurOnEnter, stopTouchPropagation, handleInputFocus, handleInputBlur } from '../utils/input';
import {
  reportOverlayRect,
  isAndroidOverlay,
  isHostApp,
} from '../utils/android';
import { getCollapsedSize } from '../utils/geometry';
import { getTotalStepsDuration, getStepCumulativeTimes } from '../utils/timeline';
import { useLiveDuration } from '../hooks/useLiveDuration';
import { useResizableWindow } from '../hooks/useResizableWindow';
import { usePlaybackProgress } from '../hooks/usePlaybackProgress';
import { useTranslation } from '../utils/i18n';

interface FloatingHUDProps {
  mode: AppMode;
  script: ClickScript;
  savedScripts: SavedScriptSummary[];
  isScriptLoaded: boolean;
  showSaveFeedback?: boolean;
  sessionStartTime: number | null;
  isDraggingPoint?: boolean;

  // Actions
  onRecordToggle: () => void;
  onPlayToggle: () => void;
  onClear: () => void; // Clear current steps
  onDuplicateStep?: () => void; // Duplicate selected step

  // Storage Actions
  onSaveLocal: () => void; // Save to local storage
  onExport: () => void; // Export to file
  onLoadFile: (file: File) => void; // Import from file
  onLoadLocal: (id: string) => void; // Load from local storage
  onCreateNew: () => void;
  onDeleteLocal: (id: string) => void;
  onCloseScript: () => void; // Go back to menu
  onExitApp: () => void; // Close the app

  // Converter
  onConvertSheet: (songFile: File, mapFile: File) => void;

  // Script Config
  setLoop: (loop: boolean) => void;
  setLoopCount: (count: number) => void;
  setScriptName: (name: string) => void;
  setScriptDuration?: (durationMs: number) => void;

  // Step Interaction
  onSelectStep: (id: string | null) => void;
  selectedStepId: string | null;

  // Playback Control
  playbackSpeed: number;
  setPlaybackSpeed: (speed: number) => void;
  // Layout sync back to App / Android
  onRectChange?: (x: number, y: number, width: number, height: number, isCollapsed: boolean) => void;
  // Playback progress (由 App 傳入，避免 HUD 自己高頻計算)
  completedLoops?: number;
  activePlaybackStepIndex?: number | null;
  // 本輪起始步驟（從中間開始播放時，首步觸發前的顯示基準）
  playbackStartIndex?: number;

  // App 畫面（host）專屬：懸浮模式狀態與切換
  /** 無障礙服務狀態；null＝非 host 語境（瀏覽器/overlay，不顯示控制項） */
  hostServiceReady?: boolean | null;
  /** 在 App 畫面按錄製/播放時，由 App 彈出切換提示 */
  runtimeHint?: 'record' | 'play' | null;
  onDismissRuntimeHint?: () => void;
  onEnterOverlayMode?: () => void;
  onOpenA11ySettings?: () => void;

  // 整體匯入／匯出（勾選）
  onExportBundle?: (ids: string[]) => void;
  /** 載入 bundle 後由 App 傳入待挑選清單（非 null 時顯示匯入勾選視窗） */
  pendingBundleSummaries?: SavedScriptSummary[] | null;
  onImportBundle?: (ids: string[]) => void;
  onDismissBundleImport?: () => void;
}

export const FloatingHUD: React.FC<FloatingHUDProps> = ({
  mode,
  script,
  savedScripts,
  isScriptLoaded,
  showSaveFeedback,
  sessionStartTime,
  isDraggingPoint = false,
  onRecordToggle,
  onPlayToggle,
  onClear,
  onSaveLocal,
  onExport,
  onLoadFile,
  onLoadLocal,
  onCreateNew,
  onDeleteLocal,
  onCloseScript,
  onExitApp,
  onConvertSheet,
  setLoop,
  setLoopCount,
  setScriptName,
  setScriptDuration,
  onSelectStep,
  selectedStepId,
  playbackSpeed,
  setPlaybackSpeed,
  onRectChange,
  onDuplicateStep,
  completedLoops = 0,
  activePlaybackStepIndex = null,
  playbackStartIndex = 0,

  hostServiceReady,
  runtimeHint,
  onDismissRuntimeHint,
  onEnterOverlayMode,
  onOpenA11ySettings,

  onExportBundle,
  pendingBundleSummaries,
  onImportBundle,
  onDismissBundleImport,
}) => {
  const { t, lang, toggleLanguage } = useTranslation();

  // Window State
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isAndroidBridge, setIsAndroidBridge] = useState(() => isAndroidOverlay());

  const getEffectiveSize = useCallback(
    (s: { width: number; height: number }) =>
      isCollapsed ? getCollapsedSize(mode, script.steps.length > 0) : s,
    [isCollapsed, mode, script.steps.length]
  );

  const {
    position,
    size,
    hasMovedRef,
    handleMouseDown,
    handleTouchStart,
    handleResizeMouseDown,
    handleResizeTouchStart,
  } = useResizableWindow({
    getEffectiveSize,
    clampTriggerKey: `${isCollapsed}:${mode}:${script.steps.length}`,
  });

  // 編輯步驟時自動縮小主視窗，露出畫布與底層畫面
  useEffect(() => {
    if (selectedStepId !== null) {
      setIsCollapsed(true);
    }
  }, [selectedStepId]);

  // App 畫面按下錄製/播放後觸發切換提示：先把縮小的 HUD 展開，提示視窗才看得到
  useEffect(() => {
    if (runtimeHint) {
      setIsCollapsed(false);
    }
  }, [runtimeHint]);

  // Converter UI State
  const [isConverterOpen, setIsConverterOpen] = useState(false);
  const [songFile, setSongFile] = useState<File | null>(null);
  const [mapFile, setMapFile] = useState<File | null>(null);

  // Script Delete Confirmation State
  const [scriptToDelete, setScriptToDelete] = useState<{ id: string; name: string } | null>(null);

  // App 畫面（host）與整體匯入／匯出選取視窗
  const [isHost, setIsHost] = useState(false);
  const [bulkMode, setBulkMode] = useState<'export' | 'import' | null>(null);

  useEffect(() => {
    setIsHost(isHostApp());
    setIsAndroidBridge(isAndroidOverlay());
  }, []);

  const closeBulk = () => {
    const wasImport = bulkMode === 'import';
    setBulkMode(null);
    if (wasImport) onDismissBundleImport?.();
  };

  // 載入 bundle 後自動開啟匯入勾選視窗
  useEffect(() => {
    if (pendingBundleSummaries && pendingBundleSummaries.length > 0) {
      setBulkMode('import');
    }
  }, [pendingBundleSummaries]);

  const bulkSummaries = bulkMode === 'export'
    ? savedScripts
    : (pendingBundleSummaries ?? []);

  const confirmBulk = (ids: string[]) => {
    const activeMode = bulkMode;
    setBulkMode(null);
    if (activeMode === 'export') {
      onExportBundle?.(ids);
    } else if (activeMode === 'import') {
      onImportBundle?.(ids);
    }
  };

  // Refs
  // 上次已同步給 Android 的矩形，避免每 render 都觸發 WindowManager 更新（發燙主因之一）
  const lastSentRectRef = useRef<string>('');
  // 步驟列表項目節點（時間軸跳轉時平滑捲動定位）
  const itemRefs = useRef(new Map<string, HTMLDivElement>());

  // 低頻計時：播放/錄影一律每秒 tick 一次（省電防發燙；倒數顯示以秒為單位已足夠）。
  // 拖曳/編輯走 pointer 事件即時 setState，不經 timer，所以操作跟手度不受影響。
  const isTimed = mode === AppMode.RECORDING || mode === AppMode.PLAYING;
  const liveDuration = useLiveDuration(sessionStartTime, isTimed, 1000);

  // 播放進度 / 下一步倒數（縮小 pill 與展開時間軸共用）
  const progress = usePlaybackProgress({
    mode,
    steps: script.steps,
    recordedDuration: script.metadata.duration,
    playbackSpeed,
    liveDuration,
    activePlaybackStepIndex,
    startIndex: playbackStartIndex,
  });

  // 閒置時顯示的總長（memo 化，避免每 tick 重算）
  const totalStepsDuration = useMemo(
    () => getTotalStepsDuration(script.steps),
    [script.steps]
  );
  const safeSpeedForTotal = playbackSpeed > 0 ? playbackSpeed : 1;
  const totalDisplayDuration = Math.max(script.metadata.duration || 0, totalStepsDuration) / safeSpeedForTotal;

  // 步驟列表顯示用累計時刻（取代 render 中 mutate 變數）
  const cumulative = useMemo(() => getStepCumulativeTimes(script.steps), [script.steps]);

  // Register global callback for native FilePickerActivity -> JS bridge
  useEffect(() => {
    if (typeof window === 'undefined' || !isAndroidBridge) return;

    const handler = (slot: string, fileName: string, content: string) => {
      try {
        const safeName = fileName || 'selected.json';
        if (slot === 'import') {
          const file = new File([content], safeName, { type: 'application/json' });
          onLoadFile(file);
        } else if (slot === 'song') {
          const file = new File([content], safeName, { type: 'application/json' });
          setSongFile(file);
        } else if (slot === 'layout') {
          const file = new File([content], safeName, { type: 'application/json' });
          setMapFile(file);
        }
      } catch (e) {
        console.error('Failed to handle picked file', e);
      }
    };

    window.__omniclickOnFilePicked = handler;

    return () => {
      if (window.__omniclickOnFilePicked === handler) {
        window.__omniclickOnFilePicked = undefined;
      }
    };
  }, [isAndroidBridge, onLoadFile]);

  // --- SYNC HUD RECT WITH APP / ANDROID (去重，避免計時重繪時高頻 IPC 造成發燙) ---
  useEffect(() => {
    // 縮小時實際尺寸依狀態而異，需與 MinimizedHUD 一致，否則觸控層對不準
    const effective = getEffectiveSize(size);
    const x = Math.round(position.x);
    const y = Math.round(position.y);
    const w = Math.round(effective.width);
    const h = Math.round(effective.height);

    const key = `${x},${y},${w},${h},${isCollapsed}`;
    if (lastSentRectRef.current === key) return; // 相同矩形不重送
    lastSentRectRef.current = key;

    if (onRectChange) {
      onRectChange(x, y, w, h, isCollapsed);
    } else {
      reportOverlayRect(x, y, w, h);
    }
  }, [position, size, isCollapsed, mode, getEffectiveSize, onRectChange]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onLoadFile(file);
  };

  const handleConverter = () => {
    if (songFile && mapFile) {
      onConvertSheet(songFile, mapFile);
      // Reset
      setSongFile(null);
      setMapFile(null);
      setIsConverterOpen(false);
    }
  };

  // 時間軸跳轉：選取該步驟（IDLE 會開啟編輯器）＋列表平滑捲動過去，方便後續編輯
  const handleJumpToStep = useCallback((id: string) => {
    onSelectStep(id);
    requestAnimationFrame(() => {
      itemRefs.current.get(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, [onSelectStep]);

  // --- Render Minimized State（本體見 components/MinimizedHUD） ---
  if (isCollapsed) {
    const status = mode === AppMode.PLAYING ? 'playing' : mode === AppMode.RECORDING ? 'recording' : 'idle';
    const isInfiniteLoop = !!script.metadata.loop && (script.metadata.loopCount || 0) === 0;
    // 目前執行中的步驟（首步未觸發前以後備起始步驟顯示，避免誤顯示 #1）
    const curIdx = activePlaybackStepIndex !== null && activePlaybackStepIndex !== undefined
      ? activePlaybackStepIndex
      : (mode === AppMode.PLAYING ? Math.min(Math.max(0, playbackStartIndex), Math.max(0, script.steps.length - 1)) : null);
    const title = mode === AppMode.PLAYING
      ? (script.metadata.loop
        ? (isInfiniteLoop ? t('infiniteLoopStatus', { count: completedLoops }) : t('loopStatus', { current: completedLoops, total: script.metadata.loopCount }))
        : (curIdx !== null ? `${t('steps')} ${curIdx + 1} / ${script.steps.length}` : `${t('steps')} - / ${script.steps.length}`))
      : '';
    // 縮小 pill 只顯示下一步＋剩餘秒數（拿掉已執行步驟/模式，再長也不會被省略號裁掉）
    // 開場倒數中（且首步尚未觸發）優先顯示 3-2-1 與目標步驟
    const sub = mode === AppMode.PLAYING
      ? (progress.openingRemaining > 0 && progress.awaitingFirst
        ? (progress.nextStepIdx >= 0
          ? `開場倒數 ${Math.ceil(progress.openingRemaining / 1000)} → #${progress.nextStepIdx + 1}`
          : `開場倒數 ${Math.ceil(progress.openingRemaining / 1000)}`)
        : (progress.nextStepIdx >= 0
          ? `→ #${progress.nextStepIdx + 1} · ${(progress.nextInMs / 1000).toFixed(1)}s`
          : `${t('roundEnding', { pct: Math.round(progress.progress * 100) })}`))
      : '';
    return (
      <MinimizedHUD
        status={status}
        position={position}
        title={title}
        sub={sub}
        progress={progress.progress}
        elapsedSec={Math.max(0, Math.floor(liveDuration / 1000))}
        draggedRef={hasMovedRef}
        isDraggingPoint={isDraggingPoint}
        hasSteps={script.steps.length > 0}
        selectedStepId={selectedStepId}
        onExpand={() => setIsCollapsed(false)}
        onPlay={onPlayToggle}
        onStopActive={mode === AppMode.PLAYING ? onPlayToggle : onRecordToggle}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
      />
    );
  }

  // --- Main Render (省電：實色背景無模糊、無過渡動畫) ---
  return (
    <div
      className={`fixed z-50 rounded-xl text-white flex flex-col pointer-events-auto transition-opacity duration-150 ${
        isDraggingPoint ? 'opacity-20 pointer-events-none' : 'opacity-100'
      }`}
      style={{ left: position.x, top: position.y, width: size.width, height: size.height, background: 'rgba(30,30,30,0.96)', border: '1px solid rgba(255,255,255,0.15)' }}
    >
      {/* Header / Drag Handle */}
      <div
        className="h-10 rounded-t-xl flex items-center justify-between px-3 cursor-move shrink-0 touch-none"
        style={{ background: 'rgba(255,255,255,0.08)' }}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
      >
        <div className="flex items-center gap-2 text-[12px] font-semibold text-gray-300 pointer-events-none">
          {isScriptLoaded ? (
            <button
              onClick={(e) => { e.stopPropagation(); onCloseScript(); }}
              className="p-1 rounded flex items-center gap-1 pointer-events-auto text-gray-300"
            >
              <ChevronLeft size={14} />
              <span>{t('menu')}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <MousePointer2 size={14} />
              <span>OMNICLICK</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          {/* 語言切換按鈕 */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleLanguage();
            }}
            className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-gray-200 pointer-events-auto font-mono mr-1"
            title="Language / 語言切換"
          >
            {lang === 'zh' ? 'EN' : '中文'}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onExitApp();
            }}
            className="text-red-400 p-1 rounded pointer-events-auto mr-1"
            title={t('exitApp')}
          >
            <Power size={14} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); setIsCollapsed(true); }}
            className="text-gray-400 p-1 rounded pointer-events-auto"
            onTouchEnd={(e) => { e.stopPropagation(); setIsCollapsed(true); }}
          >
            <Minimize2 size={14} />
          </button>
          <GripHorizontal size={16} className="text-gray-400" />
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 flex flex-col p-4 gap-4 overflow-hidden overflow-y-auto">

        {!isScriptLoaded ? (
          // === LIST VIEW ===
          <ScriptListView
            savedScripts={savedScripts}
            isAndroidBridge={isAndroidBridge}
            isHost={isHost}
            hostServiceReady={hostServiceReady}
            isConverterOpen={isConverterOpen}
            songFile={songFile}
            mapFile={mapFile}
            onCreateNew={onCreateNew}
            onLoadLocal={onLoadLocal}
            onRequestDelete={setScriptToDelete}
            onOpenBulkExport={() => setBulkMode('export')}
            onFileChange={handleFileChange}
            onEnterOverlayMode={onEnterOverlayMode}
            onOpenA11ySettings={onOpenA11ySettings}
            onToggleConverter={setIsConverterOpen}
            onSongFileChange={setSongFile}
            onMapFileChange={setMapFile}
            onConvertSheet={handleConverter}
          />
        ) : (
          // === EDITOR VIEW ===
          <div className="flex flex-col h-full">
            {/* Script Name Input（中文選字不閃退：觸控不冒泡、鍵盤穿透由原生層保證） */}
            <input
              type="text"
              value={script.metadata.name}
              onChange={(e) => setScriptName(e.target.value)}
              onFocus={handleInputFocus}
              onBlur={handleInputBlur}
              onKeyDown={blurOnEnter}
              onTouchStart={stopTouchPropagation}
              enterKeyHint="done"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              className="bg-transparent border-b border-white/10 focus:border-blue-500 text-base font-bold text-white px-1 py-2 mb-3 outline-none w-full select-text"
              placeholder={t('scriptNamePlaceholder')}
              style={{ touchAction: 'manipulation' }}
            />

            {/* Stats Bar */}
            <div className="flex justify-between items-end border-b border-white/10 pb-2 mb-2 shrink-0">
              <div className="flex flex-col gap-2">
                <div>
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider">{t('status')}</div>
                </div>

                {/* Playback Speed Slider */}
                <div className="flex flex-col gap-1 w-32 border-t border-white/10 pt-2">
                  <label className="text-[12px] text-gray-400 uppercase tracking-wider flex justify-between items-center">
                    <div className="flex items-center gap-1"><Gauge size={12} /> {t('playSpeed')}</div>
                    <span className="text-blue-300 font-mono">{playbackSpeed.toFixed(1)}x</span>
                  </label>
                  <input
                    type="range"
                    min="0.1"
                    max="3.0"
                    step="0.1"
                    value={playbackSpeed}
                    onChange={(e) => setPlaybackSpeed(parseFloat(e.target.value))}
                    className="h-1.5 bg-gray-600 rounded-lg appearance-none cursor-pointer accent-blue-500 w-full"
                  />
                </div>
              </div>

              <div className="flex gap-4">
                <div className="text-right min-w-[80px]">
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider">{t('duration')}</div>
                  {isTimed ? (
                    <LiveDurationDisplay
                      sessionStartTime={sessionStartTime}
                      isTimed={isTimed}
                      totalDuration={totalDisplayDuration}
                    />
                  ) : (
                    <EditableDurationDisplay
                      totalDuration={totalDisplayDuration}
                      playbackSpeed={playbackSpeed}
                      minBaseMs={totalStepsDuration}
                      onCommit={setScriptDuration ?? (() => {})}
                    />
                  )}
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider">{t('steps')}</div>
                  <div className="text-lg font-mono text-gray-200">{script.steps.length}</div>
                </div>
              </div>
            </div>

            <PlaybackTimeline
              mode={mode}
              steps={script.steps}
              progress={progress}
              activePlaybackStepIndex={activePlaybackStepIndex}
              startIndex={playbackStartIndex}
              loop={script.metadata.loop}
              loopCount={script.metadata.loopCount}
              completedLoops={completedLoops}
              onJumpToStep={handleJumpToStep}
            />

            {/* Primary Actions */}
            <div className="grid grid-cols-2 gap-2 shrink-0">
              <button
                onClick={() => {
                  // 如果當前 "不是" 錄影模式 (代表即將開始錄影)，則縮小視窗
                  if (mode !== AppMode.RECORDING) {
                    setIsCollapsed(true);
                  }
                  onRecordToggle(); // 執行原本的錄影動作
                }}
                className={`flex items-center justify-center gap-2 px-1 py-2 rounded-lg font-medium h-max ${mode === AppMode.RECORDING
                  ? 'bg-red-500/80 text-white'
                  : 'bg-white/10 text-gray-200'
                  }`}
              >
                {mode === AppMode.RECORDING ? <Square size={16} fill="currentColor" /> : <Circle size={16} fill="currentColor" className="text-red-500" />}
                {mode === AppMode.RECORDING ? t('stop') : t('record')}
              </button>

              <button
                onClick={() => {
                  // 如果目前不是播放模式 (代表即將開始播放)，則縮小視窗
                  if (mode !== AppMode.PLAYING) {
                    setIsCollapsed(true);
                  }
                  onPlayToggle(); // 執行原本的播放動作
                }}
                disabled={script.steps.length === 0 || mode === AppMode.RECORDING}
                className={`flex items-center justify-center gap-2 px-1 py-2 rounded-lg font-medium h-max ${mode === AppMode.PLAYING
                  ? 'bg-amber-500/80 text-white'
                  : 'bg-white/10 text-gray-200 disabled:opacity-50 disabled:cursor-not-allowed'
                  }`}
              >
                {mode === AppMode.PLAYING ? <Square size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                {mode === AppMode.PLAYING ? t('stop') : t('play')}
              </button>
            </div>

            {/* Loop Option（次數可完全刪除，失焦空值帶回 0=無限） */}
            <div className="flex items-center justify-between px-1 py-2 shrink-0 gap-2">
              <label className="flex items-center gap-2 text-[12px] text-gray-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={script.metadata.loop}
                  onChange={(e) => setLoop(e.target.checked)}
                  className="rounded bg-gray-700 border-gray-600 text-blue-500 focus:ring-offset-gray-900"
                />
                {t('loop')}
              </label>
              {script.metadata.loop && (
                <div className="flex items-center gap-1">
                  <SafeNumberInput
                    value={script.metadata.loopCount}
                    defaultValue={0}
                    min={0}
                    onCommit={(n) => setLoopCount(n)}
                    ariaLabel="循環次數，0為無限"
                    className="w-16 bg-black/30 border border-gray-600 rounded px-2 py-0.5 text-xs text-white focus:border-blue-500 outline-none text-center"
                  />
                  <span className="text-[11px] text-gray-400 whitespace-nowrap">{script.metadata.loopCount === 0 ? t('infinite') : t('times')}</span>
                </div>
              )}
            </div>

            {/* Step List */}
            <div className="flex-1 overflow-y-auto border border-white/10 rounded bg-black/20 p-1 custom-scrollbar min-h-[10rem]">
              {script.steps.length === 0 ? (
                <div className="h-full flex items-center justify-center text-[12px] text-gray-600 italic">
                  {t('noClicksYet')}
                </div>
              ) : (
                script.steps.map((step, idx) => {
                  const displayTime = formatTime(cumulative[idx] / playbackSpeed);
                  return (
                    <StepRow
                      key={step.id}
                      step={step}
                      idx={idx}
                      isSelected={selectedStepId === step.id}
                      displayTime={displayTime}
                      onSelect={onSelectStep}
                      onDuplicate={selectedStepId === step.id ? onDuplicateStep : undefined}
                      duplicateTitle={t('duplicateStep')}
                      setRef={(el) => {
                        if (el) itemRefs.current.set(step.id, el);
                        else itemRefs.current.delete(step.id);
                      }}
                    />
                  );
                })
              )}
            </div>

            {/* Bottom Actions */}
            <div className="flex gap-2 border-t border-white/10 pt-3 mt-2 shrink-0 relative">
              {showSaveFeedback && (
                <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-green-500 text-white text-[12px] px-2 py-1 rounded flex items-center gap-1">
                  <Check size={12} /> {t('saved')}
                </div>
              )}

              <button onClick={onSaveLocal} className="flex-1 flex flex-col items-center gap-1 p-2 rounded text-[12px] text-gray-400">
                <Save size={16} />
                <span>{t('save')}</span>
              </button>

              <button onClick={onExport} className="flex-1 flex flex-col items-center gap-1 p-2 rounded text-[12px] text-gray-400">
                <FileJson size={16} />
                <span>{t('export')}</span>
              </button>

              <button onClick={onClear} className="flex-1 flex flex-col items-center gap-1 p-2 rounded text-[12px] text-gray-400">
                <Trash2 size={16} />
                <span>{t('clear')}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {scriptToDelete && (
        <DeleteScriptDialog
          target={scriptToDelete}
          onCancel={() => setScriptToDelete(null)}
          onConfirmDelete={(id) => {
            setScriptToDelete(null);
            onDeleteLocal(id);
          }}
        />
      )}

      {/* App 畫面按錄製/播放 → 切到懸浮 HUD 的提示 */}
      {runtimeHint && (
        <HostRuntimeHintDialog
          hostServiceReady={hostServiceReady}
          onDismiss={() => onDismissRuntimeHint?.()}
          onOpenA11ySettings={onOpenA11ySettings}
          onEnterOverlayMode={onEnterOverlayMode}
        />
      )}

      {/* 整體匯入／匯出：勾選腳本清單 */}
      {bulkMode && (
        <BulkScriptModal
          mode={bulkMode}
          summaries={bulkSummaries}
          onConfirm={confirmBulk}
          onClose={closeBulk}
          onHeaderMouseDown={handleMouseDown}
          onHeaderTouchStart={handleTouchStart}
        />
      )}

      {/* Resize Handle - bulkMode 開啟時隱藏，避免覆蓋底部匯出按鈕 */}
      {!bulkMode && (
        <div
          className="absolute bottom-0 right-0 w-16 h-16 z-50 pointer-events-none flex items-end justify-end"
        >
          <div
            onMouseDown={handleResizeMouseDown}
            onTouchStart={handleResizeTouchStart}
            className="pointer-events-auto w-8 h-8 cursor-se-resize flex items-center justify-center text-white/30"
          >
            <CornerRightDown size={14} strokeWidth={3} />
          </div>
        </div>
      )}
    </div>
  );
};
