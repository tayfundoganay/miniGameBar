import { createPortal } from 'preact/compat';
import { useEffect, useMemo } from 'preact/hooks';
import { qrCode } from '../core/qr';
import { inviteLink } from './session';
import './invite.css';

/** Light border a scanner needs around the code, in modules. */
const QUIET = 4;

/** The room's link as a QR code, for friends sitting next to you: their camera opens the room. */
export function InviteDialog({ code, copied, onShare, onClose }: { code: string; copied: boolean; onShare: () => void; onClose: () => void }) {
  const link = inviteLink(code);
  const rows = useMemo(() => qrCode(link), [link]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const size = (rows?.length ?? 0) + 2 * QUIET;
  return createPortal(
    <div class="howto-backdrop" onClick={onClose}>
      <div class="card howto-modal invite" role="dialog" aria-modal="true" aria-label="Arkadaşlarını çağır" onClick={(e) => e.stopPropagation()}>
        <h3>Yanındaki arkadaşını çağır</h3>
        <p>Telefonunun kamerasını koda tutsun, oda açılır.</p>
        {rows && (
          <svg class="invite-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${code} odasının QR kodu`} shape-rendering="crispEdges">
            <rect width={size} height={size} fill="#fff" />
            <path fill="#000" d={rows.flatMap((row, r) => row.map((dark, c) => (dark ? `M${c + QUIET} ${r + QUIET}h1v1h-1z` : ''))).join('')} />
          </svg>
        )}
        <p>
          Ya da siteye girip <b class="invite-code">{code}</b> kodunu yazsın.
        </p>
        <div class="actions">
          <button class="btn primary" type="button" onClick={onShare}>
            {copied ? 'Link kopyalandı ✓' : '🔗 Linki gönder'}
          </button>
          <button class="btn" type="button" onClick={onClose}>
            Kapat
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
