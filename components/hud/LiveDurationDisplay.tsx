import React from 'react';
import { formatTime } from '../../utils/format';
import { useLiveDuration } from '../../hooks/useLiveDuration';

export interface LiveDurationDisplayProps {
  sessionStartTime: number | null;
  isTimed: boolean;
  totalDuration: number;
}

export const LiveDurationDisplay: React.FC<LiveDurationDisplayProps> = React.memo(({
  sessionStartTime,
  isTimed,
  totalDuration,
}) => {
  const liveDuration = useLiveDuration(sessionStartTime, isTimed, 1000);
  // 開場倒數期間 live 為負（sessionStart 在未來），顯示箝制為 0
  const displayDuration = isTimed ? Math.max(0, liveDuration) : totalDuration;
  return (
    <div className="text-lg font-mono text-white font-semibold">
      {formatTime(displayDuration)}
    </div>
  );
});
