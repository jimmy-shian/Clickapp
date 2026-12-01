import React, { useEffect, useState } from 'react';
import {
  RICH_STYLE_CSS,
  isAllowedUrl,
  renderRichAnnouncementHtml,
  renderRichTitleHtml,
} from '../src/lib/shared/richTextSanitizer';
import {
  STUDIO_ANNOUNCEMENTS_URL,
  fetchEligibleAnnouncement,
  markDismissed,
  type StudioAnnouncement,
} from '../src/lib/shared/studioAnnouncements';

export { STUDIO_ANNOUNCEMENTS_URL };
export type { StudioAnnouncement };

interface Props {
  appId: string;
  blocked: boolean;
  defaultTag?: string;
  okLabel?: string;
  onVisibilityChange?: (visible: boolean) => void;
}

export const StudioAnnouncementOverlay: React.FC<Props> = ({
  appId,
  blocked,
  defaultTag = '官方公告',
  okLabel = '我知道了',
  onVisibilityChange,
}) => {
  const [announcement, setAnnouncement] = useState<StudioAnnouncement | null>(null);
  const isVisible = !blocked && Boolean(announcement);

  useEffect(() => {
    onVisibilityChange?.(isVisible);
  }, [isVisible, onVisibilityChange]);

  useEffect(() => () => onVisibilityChange?.(false), [onVisibilityChange]);

  useEffect(() => {
    const controller = new AbortController();
    fetchEligibleAnnouncement(appId, { signal: controller.signal })
      .then((matched) => {
        if (!controller.signal.aborted) {
          setAnnouncement(matched);
        }
      })
      .catch(() => undefined);

    return () => {
      controller.abort();
    };
  }, [appId]);

  if (blocked || !announcement) return null;

  const dismissible = announcement.dismissible !== false;
  const hasCta = Boolean(announcement.cta_text?.trim() && isAllowedUrl(announcement.cta_url));
  const tagText = announcement.tag?.trim() || defaultTag;

  const handleDismiss = () => {
    markDismissed(announcement);
    setAnnouncement(null);
  };

  const handleCta = () => {
    const url = announcement.cta_url?.trim();
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    if (dismissible) handleDismiss();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999990,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: '#090d16',
        color: '#f8fafc',
        padding: 'calc(env(safe-area-inset-top, 0px) + 18px) max(20px, env(safe-area-inset-right, 0px)) calc(env(safe-area-inset-bottom, 0px) + 18px) max(20px, env(safe-area-inset-left, 0px))',
        pointerEvents: 'auto',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span
          style={{
            display: 'inline-block',
            padding: '5px 11px',
            borderRadius: 8,
            background: '#172033',
            border: '1px solid #2b3a59',
            color: '#93c5fd',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          {tagText}
        </span>
        {dismissible && (
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="關閉"
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              border: '1px solid #2b3a59',
              background: '#141b2b',
              color: '#94a3b8',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        )}
      </div>

      <div
        style={{
          width: '100%',
          maxWidth: 460,
          margin: '0 auto',
          background: '#111827',
          border: '1px solid #26324a',
          borderRadius: 18,
          padding: 22,
          boxShadow: '0 20px 48px rgba(0,0,0,0.5)',
        }}
      >
        <style>{RICH_STYLE_CSS}</style>
        {announcement.title && (
          <h2
            style={{ margin: 0, fontSize: 21, fontWeight: 800, lineHeight: 1.35, color: '#ffffff' }}
            dangerouslySetInnerHTML={{ __html: renderRichTitleHtml(announcement.title) }}
          />
        )}
        {announcement.message && (
          <div
            className="yesolve-ann-rich"
            style={{
              marginTop: 12,
              maxHeight: '42vh',
              overflowY: 'auto',
              fontSize: 15,
              lineHeight: 1.65,
              color: '#cbd5e1',
            }}
            dangerouslySetInnerHTML={{ __html: renderRichAnnouncementHtml(announcement.message) }}
          />
        )}
        <div style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {hasCta && (
            <button
              type="button"
              onClick={handleCta}
              style={{
                width: '100%',
                minHeight: 46,
                borderRadius: 12,
                border: 0,
                background: '#2563eb',
                color: '#ffffff',
                fontSize: 15,
                fontWeight: 700,
                cursor: 'pointer',
                padding: '0 16px',
              }}
            >
              {announcement.cta_text}
            </button>
          )}
          {dismissible && (
            <button
              type="button"
              onClick={handleDismiss}
              style={{
                width: '100%',
                minHeight: 46,
                borderRadius: 12,
                border: hasCta ? '1px solid #334155' : 0,
                background: hasCta ? '#0f172a' : '#2563eb',
                color: hasCta ? '#e2e8f0' : '#ffffff',
                fontSize: hasCta ? 14 : 15,
                fontWeight: 700,
                cursor: 'pointer',
                padding: '0 16px',
              }}
            >
              {okLabel}
            </button>
          )}
        </div>
      </div>

      <div
        style={{
          textAlign: 'center',
          fontSize: 11,
          letterSpacing: '0.18em',
          color: '#64748b',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        }}
      >
        yesolve studio
      </div>
    </div>
  );
};
