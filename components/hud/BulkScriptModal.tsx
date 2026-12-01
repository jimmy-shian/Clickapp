import React, { useState, useEffect } from 'react';
import { Download, ListChecks, Upload, X } from 'lucide-react';
import { SavedScriptSummary } from '../../types';
import { useTranslation } from '../../utils/i18n';

export interface BulkScriptModalProps {
  mode: 'export' | 'import';
  summaries: SavedScriptSummary[];
  onConfirm: (selectedIds: string[]) => void;
  onClose: () => void;
  onHeaderMouseDown: (e: React.MouseEvent) => void;
  onHeaderTouchStart: (e: React.TouchEvent) => void;
}

/** 整體匯入／匯出勾選視窗（含可拖曳標題列、全選/全不選、可捲動腳本清單與確認操作） */
export const BulkScriptModal: React.FC<BulkScriptModalProps> = ({
  mode,
  summaries,
  onConfirm,
  onClose,
  onHeaderMouseDown,
  onHeaderTouchStart,
}) => {
  const { t } = useTranslation();
  // 預設全選
  const [selection, setSelection] = useState<Set<string>>(() => new Set(summaries.map((s) => s.id)));

  useEffect(() => {
    setSelection(new Set(summaries.map((s) => s.id)));
  }, [mode, summaries]);

  const toggleItem = (id: string) => {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const changeSelectionAll = (selected: boolean) => {
    setSelection(selected ? new Set(summaries.map((s) => s.id)) : new Set());
  };

  const handleConfirm = () => {
    const ids = Array.from(selection).filter((id) =>
      summaries.some((s) => s.id === id)
    );
    onConfirm(ids);
  };

  return (
    <div
      className="absolute inset-0 bg-black/85 z-50 flex items-center justify-center p-2 rounded-xl pointer-events-auto select-none"
      onClick={(e) => { e.stopPropagation(); onClose(); }}
    >
      <div
        className="bg-[#1f2937] border border-white/20 rounded-xl w-full h-full max-h-full shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Region A: 固定標題區 (可拖曳視窗) */}
        <div
          className="flex items-center justify-between px-3 py-2.5 border-b border-white/10 shrink-0 cursor-move touch-none bg-white/5"
          onMouseDown={onHeaderMouseDown}
          onTouchStart={onHeaderTouchStart}
        >
          <div className="flex items-center gap-2 text-sm font-bold text-gray-100 min-w-0">
            <ListChecks size={16} className="text-blue-400 shrink-0" />
            <span className="truncate">{mode === 'export' ? t('bulkExportSelectTitle') : t('bulkImportSelectTitle')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white p-1 rounded hover:bg-white/10 shrink-0 ml-1"
            title={t('close')}
          >
            <X size={15} />
          </button>
        </div>

        {/* Region A sub: 全選 / 全不選 */}
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/5 bg-white/[0.02] shrink-0">
          <label
            className="flex items-center gap-2 text-[11px] text-gray-300 cursor-pointer select-none"
            onClick={(e) => {
              e.stopPropagation();
              changeSelectionAll(selection.size !== summaries.length || summaries.length === 0);
            }}
          >
            <input
              type="checkbox"
              checked={selection.size === summaries.length && summaries.length > 0}
              readOnly
              className="rounded bg-gray-700 border-gray-600 text-blue-500 pointer-events-none"
            />
            <span>{t('selectAll')}</span>
          </label>
          <button
            type="button"
            onClick={() => changeSelectionAll(false)}
            className="text-[11px] text-gray-400 hover:text-gray-200 active:text-white px-1.5 py-0.5 rounded hover:bg-white/5"
          >
            {t('selectNone')}
          </button>
        </div>

        {/* Region B: 可捲動腳本清單 (高度自適應剩餘空間) */}
        <div
          className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2 space-y-1.5"
          style={{ touchAction: 'pan-y', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
        >
          {summaries.length === 0 ? (
            <div className="h-full min-h-[100px] flex items-center justify-center text-[12px] text-gray-400">
              {t('noScriptsToExport')}
            </div>
          ) : (
            summaries.map((s) => {
              const isChecked = selection.has(s.id);
              return (
                <div
                  key={s.id}
                  onClick={() => toggleItem(s.id)}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg border transition-colors cursor-pointer select-none active:scale-[0.99] ${
                    isChecked
                      ? 'bg-blue-900/25 border-blue-500/40 text-white'
                      : 'bg-white/5 border-white/5 text-gray-300 hover:bg-white/10'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    readOnly
                    className="rounded bg-gray-700 border-gray-600 text-blue-500 pointer-events-none shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12px] font-medium truncate text-gray-100">{s.name}</div>
                    <div className="text-[10px] text-gray-400 flex items-center gap-2 mt-0.5">
                      <span>{t('scriptCountUnit', { count: s.stepCount })}</span>
                      <span>•</span>
                      <span>{new Date(s.updatedAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Region C: 固定底部操作區 (避開縮放把手) */}
        <div className="p-2.5 border-t border-white/10 shrink-0 bg-white/[0.02]">
          <button
            type="button"
            onClick={handleConfirm}
            disabled={selection.size === 0}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg text-xs font-semibold shadow flex items-center justify-center gap-2 active:scale-95 transition-all"
          >
            {mode === 'export' ? <Download size={14} /> : <Upload size={14} />}
            <span>
              {mode === 'export'
                ? t('exportCount', { count: selection.size })
                : t('importCount', { count: selection.size })}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
