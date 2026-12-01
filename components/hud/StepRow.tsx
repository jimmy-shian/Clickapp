import React from 'react';
import { Copy } from 'lucide-react';
import { ClickStep } from '../../types';
import { stepTypeLabel } from '../../utils/timeline';

export interface StepRowProps {
  step: ClickStep;
  idx: number;
  isSelected: boolean;
  displayTime: string;
  onSelect: (id: string) => void;
  onDuplicate?: () => void;
  duplicateTitle: string;
  setRef: (el: HTMLDivElement | null) => void;
}

export const StepRow: React.FC<StepRowProps> = React.memo(({
  step,
  idx,
  isSelected,
  displayTime,
  onSelect,
  onDuplicate,
  duplicateTitle,
  setRef,
}) => {
  return (
    <div
      ref={setRef}
      onClick={() => onSelect(step.id)}
      className={`relative p-3 cursor-pointer rounded mb-1 border ${isSelected
        ? 'bg-blue-600 border-blue-400 text-white'
        : 'bg-transparent border-white/5 text-gray-300'
        }`}
    >
      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
        <div className="flex items-center gap-2 w-24">
          <span className={`font-mono text-lg opacity-70 ${isSelected ? 'text-blue-200' : 'text-gray-500'}`}>
            #{idx + 1}
          </span>
          <span className="font-semibold text-lg flex items-center gap-1">
            <span>{stepTypeLabel(step.type)}</span>
            {step.repeat > 1 && (
              <span className="text-xs font-black text-amber-400 font-mono">×{step.repeat}</span>
            )}
          </span>
        </div>

        <div className="flex justify-end pr-4">
          <span className={`font-mono text-[12px] font-black tabular-nums ${isSelected ? 'text-white' : 'text-gray-200'}`}>
            {displayTime}
          </span>
        </div>

        <div className={`w-24 text-right font-mono text-[10px] flex items-center justify-end gap-1 ${isSelected ? 'text-blue-200' : 'text-gray-500'}`}>
          {isSelected && onDuplicate && (
            <button
              onClick={(e) => { e.stopPropagation(); onDuplicate(); }}
              className="p-1 rounded text-blue-200"
              title={duplicateTitle}
            >
              <Copy size={12} />
            </button>
          )}
          {Math.round(step.x)},{Math.round(step.y)}
        </div>
      </div>
    </div>
  );
});
