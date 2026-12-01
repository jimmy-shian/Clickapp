import React from 'react';
import { ExternalLink, Folder, ListChecks, Plus, Trash2, Upload } from 'lucide-react';
import { SavedScriptSummary } from '../../types';
import { openFilePicker } from '../../utils/android';
import { useTranslation } from '../../utils/i18n';
import { SheetConverterPanel } from './SheetConverterPanel';

export interface ScriptListViewProps {
  savedScripts: SavedScriptSummary[];
  isAndroidBridge: boolean;
  isHost: boolean;
  hostServiceReady?: boolean | null;
  isConverterOpen: boolean;
  songFile: File | null;
  mapFile: File | null;
  onCreateNew: () => void;
  onLoadLocal: (id: string) => void;
  onRequestDelete: (target: { id: string; name: string }) => void;
  onOpenBulkExport: () => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onEnterOverlayMode?: () => void;
  onOpenA11ySettings?: () => void;
  onToggleConverter: (open: boolean) => void;
  onSongFileChange: (file: File | null) => void;
  onMapFileChange: (file: File | null) => void;
  onConvertSheet: () => void;
}

/** 已儲存腳本清單視圖（含新建、刪除觸發、批次匯出/匯入、懸浮模式切換與琴譜轉換面板） */
export const ScriptListView: React.FC<ScriptListViewProps> = ({
  savedScripts,
  isAndroidBridge,
  isHost,
  hostServiceReady,
  isConverterOpen,
  songFile,
  mapFile,
  onCreateNew,
  onLoadLocal,
  onRequestDelete,
  onOpenBulkExport,
  onFileChange,
  onEnterOverlayMode,
  onOpenA11ySettings,
  onToggleConverter,
  onSongFileChange,
  onMapFileChange,
  onConvertSheet,
}) => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col h-full relative">
      <div className="flex justify-between items-center mb-2">
        <h2 className="text-lg font-bold text-gray-200 flex items-center gap-2">
          <Folder size={16} className="text-blue-400" /> {t('savedScripts')}
        </h2>
        <button
          onClick={onCreateNew}
          className="bg-blue-600 text-white text-[12px] px-2 py-1 rounded flex items-center gap-1"
        >
          <Plus size={14} /> {t('newScript')}
        </button>
      </div>

      <div className={`flex-1 overflow-y-auto custom-scrollbar -mx-2 px-2 space-y-2 transition-[margin] duration-150 ${isConverterOpen ? 'mb-28' : 'mb-8'}`}>
        {savedScripts.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-40 text-gray-500 text-[12px] text-center border-2 border-dashed border-white/5 rounded-lg">
            <p>{t('noSavedScripts')}</p>
          </div>
        ) : (
          savedScripts.map(s => (
            <div
              key={s.id}
              onClick={() => onLoadLocal(s.id)}
              className="group bg-white/5 border border-white/5 rounded-lg p-3 cursor-pointer relative hover:bg-white/10 transition-colors"
            >
              <div className="flex justify-between items-start">
                <div className="font-medium text-lg text-gray-200 truncate pr-6">{s.name}</div>
                <div className="text-[10px] text-gray-500">{new Date(s.updatedAt).toLocaleDateString()}</div>
              </div>
              <div className="text-[10px] text-gray-400 mt-1 flex gap-2">
                <span>{s.stepCount} {t('steps')}</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestDelete({ id: s.id, name: s.name });
                }}
                className="absolute bottom-2 right-2 text-gray-400 hover:text-red-400 hover:bg-red-500/20 p-1.5 rounded transition-all pointer-events-auto"
                title={t('delete')}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}

        {/* 固定操作區：批次匯出 / 匯入 */}
        <div className="relative mt-2 pt-2 border-t border-white/10">
          {/* 批次匯出：勾選要匯出哪些腳本，打包成單一 JSON */}
          <div
            className="flex items-center justify-center gap-2 py-2 text-[12px] text-gray-400 hover:text-gray-200 cursor-pointer transition-colors"
            onClick={() => {
              if (savedScripts.length === 0) {
                alert(t('noScriptsToExport'));
                return;
              }
              onOpenBulkExport();
            }}
          >
            <ListChecks size={14} /> {t('bulkExport')}
          </div>

          {/* 匯入：支援單一腳本 JSON 或整體腳本包（omniclick-bundle） */}
          <div
            className="flex items-center justify-center gap-2 py-2 text-[12px] text-gray-400 hover:text-gray-200 cursor-pointer transition-colors"
            onClick={() => {
              if (isAndroidBridge) openFilePicker('import');
            }}
          >
            <Upload size={14} /> {t('import')}
          </div>
          {!isAndroidBridge && (
            <input
              type="file"
              onChange={onFileChange}
              accept=".json"
              className="absolute left-0 right-0 bottom-0 h-[38px] opacity-0 cursor-pointer"
            />
          )}
        </div>

        {/* App 畫面專用：懸浮模式狀態與切換（其他 App 錄製/播放都是在懸浮 HUD 執行） */}
        {isHost && hostServiceReady !== null && (
          <div
            className="mt-2 rounded-lg border px-2.5 py-2"
            style={{ borderColor: 'rgba(255,255,255,0.08)', background: 'rgba(0,0,0,0.25)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] text-gray-300 min-w-0">
                <ExternalLink
                  size={13}
                  className={hostServiceReady ? 'text-green-400' : 'text-gray-500'}
                />
                <span className="truncate">
                  {t('overlayMode')} · {hostServiceReady ? t('serviceEnabled') : t('overlayModeDisabled')}
                </span>
              </div>
              <button
                type="button"
                onClick={hostServiceReady ? onEnterOverlayMode : onOpenA11ySettings}
                className={`shrink-0 text-[11px] px-2.5 py-1.5 rounded font-semibold flex items-center gap-1 ${
                  hostServiceReady
                    ? 'bg-blue-600 hover:bg-blue-500 text-white'
                    : 'bg-amber-500/90 hover:bg-amber-400 text-black'
                }`}
              >
                {hostServiceReady ? t('overlayEnter') : t('overlayEnable')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ADVANCED TOOLS SECTION: 進階光遇琴譜轉換（緊湊設計） */}
      <SheetConverterPanel
        isOpen={isConverterOpen}
        onToggle={onToggleConverter}
        songFile={songFile}
        mapFile={mapFile}
        isAndroidBridge={isAndroidBridge}
        onSongFileChange={onSongFileChange}
        onMapFileChange={onMapFileChange}
        onConvert={onConvertSheet}
      />
    </div>
  );
};
