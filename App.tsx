import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { ClickScript, ClickStep, AppMode, SavedScriptSummary } from './types';
import { FloatingHUD } from './components/FloatingHUD';
import { ClickCanvas } from './components/ClickCanvas';
import { StepEditor } from './components/StepEditor';
import { SplashAd } from './components/SplashAd';
import { HostBottomAdDock } from './components/HostBottomAdDock';
import { StudioAnnouncementOverlay } from './components/StudioAnnouncementOverlay';
import { hideNativeAdInSlot } from './src/lib/startup-ad';
import {
  loadScriptSummaries,
  saveScript as persistScript,
  loadScriptById,
  deleteScriptById,
  createNewScript,
} from './services/scriptStorage';
import {
  android,
  isHostApp,
  isAndroidOverlay,
  isAccessibilityServiceEnabled,
} from './utils/android';
import { getTotalStepsDuration, getCumulativeTimeUpTo } from './utils/timeline';
import { useAndroidOverlaySync } from './hooks/useAndroidOverlaySync';
import { useScriptPlayback } from './hooks/useScriptPlayback';
import { useScriptRecorder } from './hooks/useScriptRecorder';
import { useScriptFileIO } from './hooks/useScriptFileIO';

function App() {
  // 懸浮層（AccessibilityService）絕不顯示任何廣告，避免干擾原生輔助觸控點擊
  const [showSplashAd, setShowSplashAd] = useState(() => !isAndroidOverlay());
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [isPageHidden, setIsPageHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [mode, setMode] = useState<AppMode>(AppMode.IDLE);
  const [script, setScript] = useState<ClickScript>(createNewScript);

  // Navigation State
  const [isScriptLoaded, setIsScriptLoaded] = useState(false);
  const [savedScripts, setSavedScripts] = useState<SavedScriptSummary[]>([]);
  const [showSaveFeedback, setShowSaveFeedback] = useState(false);

  // Host 畫面（App 內）狀態：無障礙服務狀態與切換中提示
  // hostServiceReady: null = 非環境（瀏覽器/overlay 不顯示該控制項）
  const [hostServiceReady, setHostServiceReady] = useState<boolean | null>(null);
  // 在 App 畫面按下錄製/播放時提示需切換到懸浮 HUD
  const [runtimeHint, setRuntimeHint] = useState<'record' | 'play' | null>(null);

  // Editing State
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [isDraggingPoint, setIsDraggingPoint] = useState(false);

  // Live Timer State (shared between recorder & playback)
  const [sessionStartTime, setSessionStartTime] = useState<number | null>(null);

  // WebView 語境：App 畫面（host）鋪不透明背景，看起來像一般 App；
  // 懸浮 HUD（overlay）維持透明穿透
  const [isHost] = useState(() => isHostApp());

  // --- Storage Logic (本體見 services/scriptStorage) ---
  const loadSavedScriptsList = useCallback(() => {
    setSavedScripts(loadScriptSummaries());
  }, []);

  useEffect(() => {
    loadSavedScriptsList();
  }, [loadSavedScriptsList]);

  // 跨語境同步：App 畫面與懸浮 HUD 共用 localStorage，
  // 閒置時定期＋聚焦/可見時刷新清單，讓另一份畫面儲存的腳本即時出現
  useEffect(() => {
    const refresh = () => {
      if (mode === AppMode.IDLE) {
        setSavedScripts(loadScriptSummaries());
      }
    };
    const onVisibility = () => {
      try {
        if (document.hidden) return;
      } catch { /* noop */ }
      refresh();
    };
    const onVisible = () => refresh();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onVisible);
    const interval = window.setInterval(refresh, 5000);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onVisible);
      window.clearInterval(interval);
    };
  }, [mode]);

  // 無障礙服務狀態（僅 host 畫面）：掛載＋聚焦／回到前景時刷新
  const refreshHostServiceState = useCallback(() => {
    if (!isHostApp()) return;
    setHostServiceReady(isAccessibilityServiceEnabled());
  }, []);
  useEffect(() => {
    refreshHostServiceState();
    const onVisibility = () => {
      try {
        if (document.hidden) return;
      } catch { /* noop */ }
      refreshHostServiceState();
    };
    window.addEventListener('focus', refreshHostServiceState);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', refreshHostServiceState);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshHostServiceState]);

  // 追蹤 App 畫面是否退到背景（含進入懸浮模式）：背景期間立即隱藏底部持續性廣告
  useEffect(() => {
    if (!isHost || typeof document === 'undefined') return;
    const onVisibility = () => {
      const hidden = Boolean(document.hidden);
      setIsPageHidden(hidden);
      if (hidden) hideNativeAdInSlot();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isHost]);

  // --- 懸浮模式切換（App 畫面 ⇄ 懸浮 HUD）---
  const handleEnterOverlayMode = useCallback(() => {
    setRuntimeHint(null);
    // 切入懸浮模式前立即撤掉主畫面原生廣告，確保播放時不殘留或干擾輔助觸控
    hideNativeAdInSlot();
    try {
      // 服務已啟用：切換成功（App 退到背景，懸浮 HUD 接管）
      if (android.enterOverlayMode()) return;
      // 未啟用：帶使用者到無障礙設定
      android.openAccessibilitySettings();
    } catch { /* noop */ }
  }, []);

  const handleOpenA11ySettings = useCallback(() => {
    try {
      android.openAccessibilitySettings();
    } catch { /* noop */ }
  }, []);

  /** 在 App 畫面按錄製／播放時：提示需先進入懸浮 HUD（手勢由無障礙服務分派） */
  const gateHostRuntime = useCallback((kind: 'record' | 'play'): boolean => {
    if (!isHostApp()) return true;
    setRuntimeHint(kind);
    return false;
  }, []);

  // --- Modular Hooks ---
  const {
    isKeyboardOpen,
    hudBottomPx,
    handleHudRectChange,
    handleEditorRectChange,
    syncOverlayForRecordingStart,
    restoreOverlayToHud,
  } = useAndroidOverlaySync({ mode, selectedStepId, isHost });

  const {
    playbackSpeed,
    setPlaybackSpeed,
    activePlaybackStepIndex,
    completedLoops,
    playbackStartIndex,
    stopPlayback,
    togglePlay,
  } = useScriptPlayback({
    mode,
    setMode,
    script,
    selectedStepId,
    setSelectedStepId,
    setSessionStartTime,
    gateHostRuntime,
  });

  const {
    handleCanvasClick,
    handleCanvasSwipe,
    toggleRecord,
  } = useScriptRecorder({
    mode,
    setMode,
    setScript,
    setSelectedStepId,
    setSessionStartTime,
    gateHostRuntime,
    onSavedScriptsChanged: loadSavedScriptsList,
    syncOverlayForRecordingStart,
    restoreOverlayToHud,
  });

  const {
    pendingBundleSummaries,
    handleExportFile,
    handleExportBundle,
    handleImportBundle,
    handleDismissBundleImport,
    handleLoadFile,
    handleConvertSheet,
  } = useScriptFileIO({
    script,
    setScript,
    setIsScriptLoaded,
    setMode,
    onSavedScriptsChanged: loadSavedScriptsList,
  });

  // --- Local Script CRUD ---
  const handleSaveLocal = () => {
    try {
      const updated = persistScript(script);
      setScript(updated); // Update state to reflect new time
      loadSavedScriptsList(); // Refresh list

      // Visual feedback
      setShowSaveFeedback(true);
      setTimeout(() => setShowSaveFeedback(false), 2000);
    } catch (e) {
      alert("Failed to save locally. Storage might be full.");
    }
  };

  const handleLoadLocal = (id: string) => {
    const target = loadScriptById(id);
    if (target) {
      setScript(target);
      setIsScriptLoaded(true);
      setMode(AppMode.IDLE);
    }
  };

  const handleCloseScript = () => {
    setIsScriptLoaded(false);
    setMode(AppMode.IDLE);
    setSelectedStepId(null);
    stopPlayback();
  };

  const handleDeleteLocal = (id: string) => {
    deleteScriptById(id);
    loadSavedScriptsList();

    // If we deleted the current one, close it
    if (script.metadata.id === id) {
      handleCloseScript();
    }
  };

  const handleCreateNew = () => {
    setScript(createNewScript());
    setIsScriptLoaded(true);
    setMode(AppMode.IDLE);
  };

  const handleClear = () => {
    deleteScriptById(script.metadata.id);

    setScript(prev => ({ ...prev, steps: [] }));
    setSelectedStepId(null);
    loadSavedScriptsList();
  };

  const handleExitApp = () => {
    // 懸浮 HUD：關閉服務（等同在設定中關閉服務）；
    // App 畫面：結束 Activity；瀏覽器：略過
    if (isAndroidOverlay()) {
      android.close();
      return;
    }
    if (isHostApp()) {
      android.exitApp();
      return;
    }
    if (typeof window.close === 'function') {
      try { window.close(); } catch { /* noop */ }
    }
  };

  // --- Logic: Step Editing ---
  const handleStepUpdate = (updatedStep: ClickStep) => {
    setScript(prev => ({
      ...prev,
      steps: prev.steps.map(s => s.id === updatedStep.id ? updatedStep : s)
    }));
  };

  const handleStepDelete = () => {
    if (selectedStepId) {
      setScript(prev => ({
        ...prev,
        steps: prev.steps.filter(s => s.id !== selectedStepId)
      }));
      setSelectedStepId(null);
    }
  };

  const handleStepDuplicate = (targetStepId?: string) => {
    const stepIdToDuplicate = typeof targetStepId === 'string' ? targetStepId : selectedStepId;
    if (!stepIdToDuplicate) return;
    let newStepId = '';
    setScript(prev => {
      const idx = prev.steps.findIndex(s => s.id === stepIdToDuplicate);
      if (idx < 0) return prev;
      const original = prev.steps[idx];
      newStepId = uuidv4();
      const clone: ClickStep = {
        ...original,
        id: newStepId,
      };
      const newSteps = [...prev.steps];
      newSteps.splice(idx + 1, 0, clone);
      return { ...prev, steps: newSteps };
    });
    if (newStepId) {
      setSelectedStepId(newStepId);
    }
  };

  // Calculate cumulative time for the selected step to pass to editor if needed (memoized to avoid O(n) per second tick)
  const cumulativeTime = useMemo(
    () => getCumulativeTimeUpTo(script.steps, selectedStepId),
    [script.steps, selectedStepId]
  );

  const selectedStep = useMemo(
    () => script.steps.find(s => s.id === selectedStepId),
    [script.steps, selectedStepId]
  );
  const selectedStepIndex = useMemo(
    () => script.steps.findIndex(s => s.id === selectedStepId),
    [script.steps, selectedStepId]
  );

  return (
    // Updated: Background is transparent and pointer-events passed through
    // Host（App 畫面）鋪深色實底，讓介面像一般 App；overlay 維持透明
    <div
      className="relative w-full h-full overflow-hidden select-none font-sans pointer-events-none"
      style={{ backgroundColor: isHost ? '#0f1117' : 'transparent' }}
    >
      {showSplashAd && <SplashAd onFinish={() => setShowSplashAd(false)} appName="OmniClick Designer" />}
      {isHost && (
        <StudioAnnouncementOverlay
          appId="clickapp"
          blocked={showSplashAd}
          onVisibilityChange={setAnnouncementOpen}
        />
      )}
      {isHost && (
        <HostBottomAdDock
          blocked={
            showSplashAd ||
            announcementOpen ||
            isPageHidden ||
            isKeyboardOpen ||
            Boolean(selectedStep && mode === AppMode.IDLE && isScriptLoaded)
          }
          hudBottom={hudBottomPx}
        />
      )}

      {/* Main Canvas - Only interactive if script is loaded */}
      {isScriptLoaded ? (
        <ClickCanvas
          mode={mode}
          steps={script.steps}
          onCanvasClick={handleCanvasClick}
          onCanvasSwipe={handleCanvasSwipe}
          onStepClick={(id) => setSelectedStepId(id)}
          onStepUpdate={handleStepUpdate}
          selectedStepId={selectedStepId}
          onDragPointChange={setIsDraggingPoint}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none" />
      )}

      {/* Floating Controls */}
      <FloatingHUD
        mode={mode}
        script={script}
        savedScripts={savedScripts}
        isScriptLoaded={isScriptLoaded}
        showSaveFeedback={showSaveFeedback}
        sessionStartTime={sessionStartTime}
        isDraggingPoint={isDraggingPoint}

        onRecordToggle={toggleRecord}
        onPlayToggle={togglePlay}
        onClear={handleClear}

        onSaveLocal={handleSaveLocal}
        onExport={handleExportFile}
        onLoadFile={handleLoadFile}
        onLoadLocal={handleLoadLocal}
        onCreateNew={handleCreateNew}
        onDeleteLocal={handleDeleteLocal}
        onCloseScript={handleCloseScript}
        onExitApp={handleExitApp}
        onConvertSheet={handleConvertSheet}

        setLoop={(loop) => setScript(prev => ({ ...prev, metadata: { ...prev.metadata, loop } }))}
        setLoopCount={(loopCount) => setScript(prev => ({ ...prev, metadata: { ...prev.metadata, loopCount } }))}
        setScriptName={(name) => setScript(prev => ({ ...prev, metadata: { ...prev.metadata, name } }))}
        setScriptDuration={(durationMs) => setScript(prev => {
          // 最低 clamp 到全部步驟耗時（含 repeat 展開）＝ 最後一步觸發時刻，避免尾段被裁掉
          const minBase = getTotalStepsDuration(prev.steps);
          return { ...prev, metadata: { ...prev.metadata, duration: Math.max(minBase, Math.max(0, durationMs)) } };
        })}

        onSelectStep={setSelectedStepId}
        selectedStepId={selectedStepId}
        completedLoops={completedLoops}
        activePlaybackStepIndex={activePlaybackStepIndex}
        playbackStartIndex={playbackStartIndex}

        playbackSpeed={playbackSpeed}
        setPlaybackSpeed={setPlaybackSpeed}

        onRectChange={handleHudRectChange}
        onDuplicateStep={handleStepDuplicate}

        // 懸浮模式（App 畫面 ⇄ 懸浮 HUD）
        hostServiceReady={hostServiceReady}
        runtimeHint={runtimeHint}
        onDismissRuntimeHint={() => setRuntimeHint(null)}
        onEnterOverlayMode={handleEnterOverlayMode}
        onOpenA11ySettings={handleOpenA11ySettings}

        // 整體匯入／匯出（勾選）
        onExportBundle={handleExportBundle}
        pendingBundleSummaries={pendingBundleSummaries}
        onImportBundle={handleImportBundle}
        onDismissBundleImport={handleDismissBundleImport}
      />

      {/* Step Editor */}
      {selectedStep && mode === AppMode.IDLE && isScriptLoaded && (
        <StepEditor
          step={selectedStep}
          index={selectedStepIndex}
          cumulativeTime={cumulativeTime}
          playbackSpeed={playbackSpeed}
          isDraggingPoint={isDraggingPoint}
          onUpdate={handleStepUpdate}
          onClose={() => setSelectedStepId(null)}
          onDelete={handleStepDelete}
          onDuplicate={handleStepDuplicate}
          onPlayFromHere={() => togglePlay(selectedStep.id)}
          onRectChange={handleEditorRectChange}
        />
      )}
    </div>
  );
}

export default App;