import React, { useState, useRef, useEffect } from 'react';
import { formatTime, parseFormattedTime } from '../../utils/format';
import { blurOnEnter, stopTouchPropagation, handleInputFocus, handleInputBlur } from '../../utils/input';

export interface EditableDurationDisplayProps {
  /** 顯示用總長（已除速 ms） */
  totalDuration: number;
  playbackSpeed: number;
  /** 最低允許 base ms（未除速）＝ 全部步驟耗時（含 repeat 展開），避免尾段被裁掉 */
  minBaseMs: number;
  /** commit 回傳 base ms（未除速），寫入 metadata.duration */
  onCommit: (baseMs: number) => void;
}

/** 閒置時可編輯的總時長：可直接輸入秒數或分:秒，讓總長不必綁定錄製當下長度 */
export const EditableDurationDisplay: React.FC<EditableDurationDisplayProps> = React.memo(({
  totalDuration,
  playbackSpeed,
  minBaseMs,
  onCommit,
}) => {
  const [localStr, setLocalStr] = useState('');
  const isFocusedRef = useRef(false);
  const safeSpeed = playbackSpeed > 0 ? playbackSpeed : 1;
  const minDisplay = minBaseMs / safeSpeed;

  // 非聚焦時同步外部值（例如載入腳本、步驟編輯導致總長變化）
  useEffect(() => {
    if (!isFocusedRef.current) {
      setLocalStr(formatTime(totalDuration));
    }
  }, [totalDuration]);

  const handleBlur = (e?: React.FocusEvent<HTMLInputElement>) => {
    isFocusedRef.current = false;
    handleInputBlur();
    const raw = e?.target?.value ?? localStr;
    const newMs = parseFormattedTime(raw);
    if (newMs !== null) {
      const baseMs = Math.max(minBaseMs, Math.round(newMs * safeSpeed));
      onCommit(baseMs);
      setLocalStr(formatTime(baseMs / safeSpeed));
    } else {
      // 無效輸入：還原顯示值
      setLocalStr(formatTime(totalDuration));
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      enterKeyHint="done"
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      value={localStr}
      onChange={(e) => setLocalStr(e.target.value)}
      onFocus={(e) => {
        isFocusedRef.current = true;
        handleInputFocus(e);
      }}
      onBlur={handleBlur}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          isFocusedRef.current = false;
          handleBlur();
          blurOnEnter(e);
        }
      }}
      onTouchStart={stopTouchPropagation}
      aria-label="總時長"
      title={`最低 ${formatTime(minDisplay)}（最後一步含重複觸發時刻）`}
      className="w-full bg-transparent text-right text-lg font-mono text-white font-semibold tracking-widest outline-none border-b border-transparent focus:border-blue-500 select-text"
      placeholder="00:00.000"
      style={{ touchAction: 'manipulation' }}
    />
  );
});
