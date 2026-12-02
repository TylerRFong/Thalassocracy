import { useEffect, useRef, type ReactNode } from 'react';

/** A native modal <dialog>: focus trapping, Esc to close and a backdrop for free. */
export function Modal({
  title,
  onClose,
  children,
  wide,
  className = '',
  dismissable = true,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  className?: string;
  dismissable?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`modal${wide ? ' modal--wide' : ''} ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissable) onCloseRef.current();
      }}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog element itself.
        if (dismissable && event.target === ref.current) onCloseRef.current();
      }}
    >
      <div className="modal__inner">
        <header className="modal__header">
          <h2 className="modal__title">{title}</h2>
          {dismissable ? (
            <button type="button" className="modal__close" onClick={() => onCloseRef.current()} aria-label="Close">
              ×
            </button>
          ) : null}
        </header>
        <div className="modal__body">{children}</div>
      </div>
    </dialog>
  );
}
