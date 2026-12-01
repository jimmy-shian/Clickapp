import React, { useState, useRef, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { AppMode, ClickScript, SavedScriptSummary, ScriptBundle } from '../types';
import {
  saveScript as persistScript,
  loadScriptById,
  saveScriptsBulk,
} from '../services/scriptStorage';
import { convertSheetFiles } from '../services/sheetConverter';
import { android } from '../utils/android';
import { t } from '../utils/i18n';

/** 共用 JSON 儲存／下載（Android 原生另存優先，否則走瀏覽器 data URL 下載） */
function saveJsonContent(fileName: string, jsonContent: string): void {
  if (android.saveFile(fileName, jsonContent)) return;

  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(jsonContent);
  const downloadAnchorNode = document.createElement('a');
  downloadAnchorNode.setAttribute("href", dataStr);
  downloadAnchorNode.setAttribute("download", fileName);
  document.body.appendChild(downloadAnchorNode);
  downloadAnchorNode.click();
  downloadAnchorNode.remove();
}

interface UseScriptFileIOArgs {
  script: ClickScript;
  setScript: React.Dispatch<React.SetStateAction<ClickScript>>;
  setIsScriptLoaded: (loaded: boolean) => void;
  setMode: (mode: AppMode) => void;
  onSavedScriptsChanged: () => void;
}

/** 管理腳本單檔匯出/匯入、整體腳本包（omniclick-bundle）匯出/匯入與光遇琴譜轉換 */
export function useScriptFileIO({
  script,
  setScript,
  setIsScriptLoaded,
  setMode,
  onSavedScriptsChanged,
}: UseScriptFileIOArgs) {
  // 整體匯入：解析到的 bundle 內容（完整腳本暫存於 ref，待勾選匯入）
  const pendingBundleScriptsRef = useRef<ClickScript[]>([]);
  const [pendingBundleSummaries, setPendingBundleSummaries] = useState<SavedScriptSummary[] | null>(null);

  const handleExportFile = useCallback(() => {
    const fileName = `${script.metadata.name.replace(/\s+/g, '_')}.json`;
    const jsonContent = JSON.stringify(script, null, 2);
    saveJsonContent(fileName, jsonContent);
  }, [script]);

  /** 整體匯出：勾選的腳本打包成單一 JSON 檔（omniclick-bundle 格式） */
  const handleExportBundle = useCallback((ids: string[]) => {
    const scripts = ids
      .map((id) => loadScriptById(id))
      .filter((s): s is ClickScript => !!s);

    if (scripts.length === 0) {
      alert(t('noScriptsSelected'));
      return;
    }

    const bundle: ScriptBundle = {
      type: 'omniclick-bundle',
      version: 1,
      exportedAt: Date.now(),
      scripts,
    };
    const fileName = `omniclick_bundle_${scripts.length}.json`;
    const jsonContent = JSON.stringify(bundle, null, 2);
    saveJsonContent(fileName, jsonContent);
  }, []);

  /** 整體匯入：勾選 bundle 中的腳本寫入本機（同 id 直接覆蓋） */
  const handleImportBundle = useCallback((ids: string[]) => {
    const selected = pendingBundleScriptsRef.current.filter(
      (s) => s && s.metadata && ids.includes(s.metadata.id)
    );

    if (selected.length === 0) {
      alert(t('noScriptsSelected'));
      return;
    }

    const saved = saveScriptsBulk(selected);
    pendingBundleScriptsRef.current = [];
    setPendingBundleSummaries(null);
    onSavedScriptsChanged();
    alert(t('importBundleDone', { count: saved }));
  }, [onSavedScriptsChanged]);

  const handleDismissBundleImport = useCallback(() => {
    pendingBundleScriptsRef.current = [];
    setPendingBundleSummaries(null);
  }, []);

  const handleLoadFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json = JSON.parse(e.target?.result as string);

        // 整體匯入：檔案含 scripts 陣列（omniclick-bundle）→ 畫出勾選清單
        if (Array.isArray(json.scripts)) {
          const scripts: ClickScript[] = json.scripts.filter(
            (s: any) => s && s.metadata && Array.isArray(s.steps)
          );
          if (scripts.length === 0) {
            alert(t('invalidBundle'));
            return;
          }
          pendingBundleScriptsRef.current = scripts;
          setPendingBundleSummaries(
            scripts
              .map((s) => ({
                id: String(s.metadata.id),
                name: String(s.metadata.name || 'Script'),
                updatedAt: s.metadata.updatedAt || Date.now(),
                stepCount: s.steps.length,
              }))
              .sort((a, b) => b.updatedAt - a.updatedAt)
          );
          return;
        }

        // 單一腳本（舊格式）：直接載入到編輯器
        const steps = (json.steps || []).map((s: any) => ({
          ...s,
          repeat: s.repeat || 1,
          repeatInterval: s.repeatInterval || 100
        }));

        const metadata = {
          ...json.metadata,
          id: json.metadata?.id || uuidv4(),
          updatedAt: Date.now()
        };

        setScript({ ...json, metadata, steps });
        setIsScriptLoaded(true);
        setMode(AppMode.IDLE);
      } catch (err) {
        console.error("Failed to parse JSON", err);
        alert(t('invalidScript'));
      }
    };
    reader.readAsText(file);
  }, [setScript, setIsScriptLoaded, setMode]);

  // --- Logic: Converter (本體見 services/sheetConverter) ---
  const handleConvertSheet = useCallback(async (songFile: File, mapFile: File) => {
    try {
      const { script: newScript, stepCount } = await convertSheetFiles(songFile, mapFile);
      persistScript(newScript);
      onSavedScriptsChanged();
      alert(`Success! Created script "${newScript.metadata.name}" with ${stepCount} steps.`);
    } catch (e: any) {
      console.error(e);
      alert("Conversion failed: " + e.message);
    }
  }, [onSavedScriptsChanged]);

  return {
    pendingBundleSummaries,
    handleExportFile,
    handleExportBundle,
    handleImportBundle,
    handleDismissBundleImport,
    handleLoadFile,
    handleConvertSheet,
  };
}
