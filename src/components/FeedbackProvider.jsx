// Toast (pesan singkat) dan dialog konfirmasi/alasan berbasis Promise untuk seluruh aplikasi.
import { useCallback, useMemo, useRef, useState } from 'react';
import Modal from './Modal';
import Icon from './Icon';
import { DialogContext, ToastContext } from '../lib/feedback';

let toastId = 0;
let dialogSeq = 0;

export default function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [text, setText] = useState('');
  const resolverRef = useRef(null);

  const pushToast = useCallback((type, message) => {
    toastId += 1;
    const id = toastId;
    setToasts((list) => [...list.slice(-2), { id, type, message }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), type === 'error' ? 6000 : 4000);
  }, []);

  const toast = useMemo(
    () => ({ success: (m) => pushToast('success', m), error: (m) => pushToast('error', m) }),
    [pushToast]
  );

  const open = useCallback((config) => {
    // Dialog lama (kalau ada) dianggap batal.
    resolverRef.current?.(config.kind === 'text' ? null : false);
    setText(config.initialValue || '');
    dialogSeq += 1;
    setDialog({ ...config, id: dialogSeq });
    return new Promise((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const dialogApi = useMemo(
    () => ({
      confirm: (options) => open({ kind: 'confirm', ...options }),
      askText: (options) => open({ kind: 'text', ...options }),
    }),
    [open]
  );

  const close = (value) => {
    resolverRef.current?.(value);
    resolverRef.current = null;
    setDialog(null);
  };

  const minLength = dialog?.minLength ?? 3;
  const trimmed = text.trim();
  const textInvalid = dialog?.kind === 'text' && dialog.required !== false && trimmed.length < minLength;

  const submit = (e) => {
    e.preventDefault();
    if (dialog.kind === 'text') {
      if (textInvalid) return;
      close(trimmed);
    } else {
      close(true);
    }
  };

  return (
    <ToastContext.Provider value={toast}>
      <DialogContext.Provider value={dialogApi}>
        {children}

        {dialog && (
          <Modal
            key={dialog.id}
            title={dialog.title}
            subtitle={dialog.subtitle}
            onClose={() => close(dialog.kind === 'text' ? null : false)}
          >
            <form onSubmit={submit} className="dialog-form">
              {dialog.message && <div className="dialog-message">{dialog.message}</div>}
              {dialog.kind === 'text' && (
                <div className="field">
                  <label htmlFor="dialog-text">
                    {dialog.label}
                    {dialog.required !== false && ' *'}
                  </label>
                  <textarea
                    id="dialog-text"
                    className="input"
                    rows={4}
                    maxLength={500}
                    value={text}
                    placeholder={dialog.placeholder}
                    onChange={(e) => setText(e.target.value)}
                  />
                  {dialog.hint && <p className="field-hint">{dialog.hint}</p>}
                </div>
              )}
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => close(dialog.kind === 'text' ? null : false)}>
                  {dialog.cancelLabel || 'Batal'}
                </button>
                <button
                  type="submit"
                  className={`btn btn-${dialog.tone || 'primary'}`}
                  disabled={textInvalid}
                  data-autofocus={dialog.kind === 'confirm' ? true : undefined}
                >
                  {dialog.confirmLabel || 'Ya, lanjutkan'}
                </button>
              </div>
            </form>
          </Modal>
        )}

        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast toast-${t.type}`}>
              <Icon name={t.type === 'error' ? 'alert' : 'check'} size={18} />
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      </DialogContext.Provider>
    </ToastContext.Provider>
  );
}
