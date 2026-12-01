import React from 'react';
import { ExternalLink, Trash2 } from 'lucide-react';
import { useTranslation } from '../../utils/i18n';

export interface DeleteScriptDialogProps {
  target: { id: string; name: string };
  onCancel: () => void;
  onConfirmDelete: (id: string) => void;
}

/** 刪除已儲存腳本確認視窗 */
export const DeleteScriptDialog: React.FC<DeleteScriptDialogProps> = ({
  target,
  onCancel,
  onConfirmDelete,
}) => {
  const { t } = useTranslation();

  return (
    <div
      className="absolute inset-0 bg-black/80 z-50 flex items-center justify-center p-4 rounded-xl backdrop-blur-[2px] pointer-events-auto"
      onClick={(e) => { e.stopPropagation(); onCancel(); }}
    >
      <div
        className="bg-[#1f2937] border border-white/20 rounded-xl p-4 max-w-[280px] w-full shadow-2xl space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 text-red-400 font-bold text-sm">
          <Trash2 size={16} />
          <span>{t('delete')}</span>
        </div>
        <p className="text-xs text-gray-200 leading-relaxed break-words">
          {t('confirmDelete', { name: target.name })}
        </p>
        <div className="flex gap-2 justify-end pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded text-xs text-gray-300 hover:bg-white/10 transition-colors"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={() => onConfirmDelete(target.id)}
            className="px-3 py-1.5 rounded text-xs bg-red-600 hover:bg-red-500 text-white font-semibold transition-colors flex items-center gap-1 shadow-md shadow-red-950/50 active:scale-95"
          >
            <Trash2 size={12} />
            <span>{t('delete')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export interface HostRuntimeHintDialogProps {
  hostServiceReady?: boolean | null;
  onDismiss: () => void;
  onOpenA11ySettings?: () => void;
  onEnterOverlayMode?: () => void;
}

/** App 畫面按錄製/播放時提示切換至懸浮 HUD 的對話框 */
export const HostRuntimeHintDialog: React.FC<HostRuntimeHintDialogProps> = ({
  hostServiceReady,
  onDismiss,
  onOpenA11ySettings,
  onEnterOverlayMode,
}) => {
  const { t } = useTranslation();

  return (
    <div
      className="absolute inset-0 bg-black/80 z-50 flex items-center justify-center p-4 rounded-xl pointer-events-auto"
      onClick={(e) => { e.stopPropagation(); onDismiss(); }}
    >
      <div
        className="bg-[#1f2937] border border-white/20 rounded-xl p-4 max-w-[280px] w-full shadow-2xl space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
          <ExternalLink size={16} />
          <span>{t('hostRuntimeNeededTitle')}</span>
        </div>
        <p className="text-xs text-gray-200 leading-relaxed break-words">
          {t('hostRuntimeNeededBody')}
        </p>
        <div className="flex gap-2 justify-end pt-1">
          <button
            type="button"
            onClick={onDismiss}
            className="px-3 py-1.5 rounded text-xs text-gray-300 hover:bg-white/10 transition-colors"
          >
            {t('cancel')}
          </button>
          {hostServiceReady === false && (
            <button
              type="button"
              onClick={() => {
                onDismiss();
                onOpenA11ySettings?.();
              }}
              className="px-3 py-1.5 rounded text-xs bg-amber-500/90 hover:bg-amber-400 text-black font-semibold transition-colors"
            >
              {t('overlayEnable')}
            </button>
          )}
          <button
            type="button"
            onClick={() => onEnterOverlayMode?.()}
            className="px-3 py-1.5 rounded text-xs bg-blue-600 hover:bg-blue-500 text-white font-semibold transition-colors flex items-center gap-1"
          >
            <ExternalLink size={12} />
            <span>{t('overlayEnter')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
