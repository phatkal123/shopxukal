import { useEffect, useId, useRef } from 'react';
import Icon from './Icon.jsx';

export default function Modal({ title, onClose, children, returnFocusRef, wide = false, className = '' }) {
  const dialog = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement;
    element.showModal();
    element.querySelector('[data-initial-focus]')?.focus();
    return () => {
      element.close();
      if (previousFocus?.isConnected) {
        previousFocus.focus();
      } else {
        requestAnimationFrame(() => {
          if (!document.querySelector('dialog[open]')) returnFocusRef?.current?.focus();
        });
      }
    };
  }, [returnFocusRef]);

  return (
    <dialog
      ref={dialog}
      className={['modal', wide && 'modal-wide', className].filter(Boolean).join(' ')}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      aria-labelledby={titleId}
    >
      <div className="section-heading">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Đóng" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
