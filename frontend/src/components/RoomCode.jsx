import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Older browsers and non-secure contexts may require the selection-based API.
  }

  const previousFocus = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.style.cssText = 'position: fixed; top: 0; left: 0; opacity: 0; pointer-events: none;';
  document.body.appendChild(field);
  try {
    field.select();
    field.setSelectionRange(0, text.length);
    if (!document.execCommand('copy')) throw new Error('Copy failed');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export default function RoomCode({ code }) {
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!feedback) return;
    const timeout = setTimeout(() => setFeedback(''), 2500);
    return () => clearTimeout(timeout);
  }, [feedback]);

  async function handleCopy() {
    try {
      await copyText(String(code));
      setFeedback('Đã sao chép');
    } catch {
      setFeedback('Chưa sao chép được');
    }
  }

  return (
    <div className="room-code">
      <button
        type="button"
        className="room-code-button"
        onClick={handleCopy}
        aria-label={`Sao chép mã phòng ${code}`}
        title="Sao chép mã phòng"
      >
        <span className="room-code-details">
          <span className="room-code-label">{feedback || 'Mã phòng'}</span>
          <strong>{code}</strong>
        </span>
        <Icon name={feedback === 'Đã sao chép' ? 'check' : 'copy'} size={18} />
      </button>
      <span className="room-code-feedback" role="status">{feedback}</span>
    </div>
  );
}
