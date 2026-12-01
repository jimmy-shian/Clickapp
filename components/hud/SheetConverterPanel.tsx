import React from 'react';
import { ArrowRightLeft, Check, ChevronsUp, FileText, Minimize2, Music } from 'lucide-react';
import { openFilePicker } from '../../utils/android';
import { useTranslation } from '../../utils/i18n';

export interface SheetConverterPanelProps {
  isOpen: boolean;
  onToggle: (open: boolean) => void;
  songFile: File | null;
  mapFile: File | null;
  isAndroidBridge: boolean;
  onSongFileChange: (file: File | null) => void;
  onMapFileChange: (file: File | null) => void;
  onConvert: () => void;
}

/** 進階光遇琴譜轉換面板（底部摺疊區） */
export const SheetConverterPanel: React.FC<SheetConverterPanelProps> = ({
  isOpen,
  onToggle,
  songFile,
  mapFile,
  isAndroidBridge,
  onSongFileChange,
  onMapFileChange,
  onConvert,
}) => {
  const { t } = useTranslation();

  return (
    <div className="absolute bottom-0 left-0 right-0 bg-[#1e293b]/95 backdrop-blur-sm rounded-t-xl border-t border-blue-500/30 overflow-hidden shadow-lg transition-all duration-200">
      {!isOpen ? (
        <button
          type="button"
          onClick={() => onToggle(true)}
          className="w-full py-1.5 px-3 flex items-center justify-between text-blue-300 hover:text-blue-200 hover:bg-white/5 transition-colors"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <ArrowRightLeft size={13} /> {t('sheetConverterTitle')}
          </div>
          <ChevronsUp size={12} className="text-blue-400/80" />
        </button>
      ) : (
        <div className="p-2.5 bg-gray-900 border-t border-white/10">
          <div className="flex justify-between items-center mb-1.5">
            <h3 className="text-xs font-bold text-blue-400 flex items-center gap-1.5">
              <ArrowRightLeft size={13} /> {t('sheetConverterTitle')}
            </h3>
            <button
              type="button"
              onClick={() => onToggle(false)}
              className="text-gray-400 hover:text-white p-0.5 rounded hover:bg-white/10 transition-colors"
              title={t('close')}
            >
              <Minimize2 size={13} />
            </button>
          </div>

          <div className="space-y-2">
            {/* 兩欄並排：樂譜來源與按鍵佈局 */}
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-0.5 relative">
                <label className="text-[9px] text-gray-400 uppercase tracking-wide truncate">{t('songSource')}</label>
                <div
                  className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-[11px] border cursor-pointer select-none transition-colors ${
                    songFile ? 'bg-green-500/15 border-green-500/40 text-green-300' : 'bg-black/30 border-gray-700 hover:border-gray-500 text-gray-400'
                  }`}
                  onClick={() => {
                    if (isAndroidBridge) openFilePicker('song');
                  }}
                >
                  <Music size={12} className="shrink-0" />
                  <span className="truncate">{songFile ? songFile.name : t('selectSongFile')}</span>
                </div>
                {!isAndroidBridge && (
                  <input
                    type="file"
                    accept=".txt,.json,.mid,.midi"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    onChange={(e) => onSongFileChange(e.target.files?.[0] || null)}
                  />
                )}
              </div>

              <div className="flex flex-col gap-0.5 relative">
                <label className="text-[9px] text-gray-400 uppercase tracking-wide truncate">{t('layoutScript')}</label>
                <div
                  className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-[11px] border cursor-pointer select-none transition-colors ${
                    mapFile ? 'bg-green-500/15 border-green-500/40 text-green-300' : 'bg-black/30 border-gray-700 hover:border-gray-500 text-gray-400'
                  }`}
                  onClick={() => {
                    if (isAndroidBridge) openFilePicker('layout');
                  }}
                >
                  <FileText size={12} className="shrink-0" />
                  <span className="truncate">{mapFile ? mapFile.name : t('selectLayoutScript')}</span>
                </div>
                {!isAndroidBridge && (
                  <input
                    type="file"
                    accept=".json"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    onChange={(e) => onMapFileChange(e.target.files?.[0] || null)}
                  />
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onConvert}
              disabled={!songFile || !mapFile}
              className="w-full py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded text-xs font-semibold shadow transition-colors flex items-center justify-center gap-1.5"
            >
              <Check size={12} />
              {t('convertAndSave')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
