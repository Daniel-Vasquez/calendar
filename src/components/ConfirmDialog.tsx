import { useEffect, useId, useRef } from 'react';
import { useDialog } from './useDialog';

type Props = {
  title: string;
  /** Qué pasa si se confirma, en una o dos frases. */
  description: string;
  confirmLabel: string;
  /** El botón que no hace nada. Es el que recibe el foco. */
  cancelLabel: string;
  /** `danger` cuando confirmar pierde algo; `primary` cuando solo lo reintenta. */
  tone: 'danger' | 'primary';
  onConfirm: () => void;
  onClose: () => void;
};

/**
 * Una pregunta antes de un paso sin vuelta atrás: descartar el borrador de un
 * día, cerrar la sesión con cambios por subir.
 *
 * Lo que no rompe nada manda en todo: el foco entra en el botón de cancelar,
 * y Escape y el clic fuera hacen lo mismo que él. Solo pasa algo si se pulsa
 * el botón que lo dice.
 */
export default function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone,
  onConfirm,
  onClose,
}: Props) {
  const titleId = useId();
  const textId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useDialog(panelRef, onClose);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <div
      className="animate-overlay-in fixed inset-0 z-[60] flex items-end justify-center bg-scrim/50 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        className="animate-panel-in w-11/12 max-w-sm rounded-2xl border border-edge bg-canvas p-6 shadow-2xl"
      >
        <h2 id={titleId} className="text-lg font-semibold text-ink">
          {title}
        </h2>
        <p id={textId} className="mt-1.5 text-sm text-ink-soft">
          {description}
        </p>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            onClick={onConfirm}
            className={(tone === 'danger' ? 'btn-danger' : 'btn-primary') + ' flex-1'}
          >
            {confirmLabel}
          </button>
          <button ref={cancelRef} type="button" onClick={onClose} className="btn-secondary flex-1">
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
