import { useEffect, useId, useRef } from 'react';
import { useDialog } from './useDialog';

type Props = {
  /** Tira el borrador y cierra el modal de debajo. */
  onDiscard: () => void;
  /** Vuelve al modal con el borrador intacto. */
  onClose: () => void;
};

/**
 * «¿Descartar los cambios?», antes de cerrar un día con algo tecleado.
 *
 * Cerrar el modal del día está a un clic fuera del panel —en un teléfono, donde
 * es una hoja inferior, a un roce— y lo que no se ha guardado no tiene vuelta:
 * no pasa por el calendario, así que no hay aviso del pie que lo deshaga.
 *
 * El foco entra en «Seguir editando», que es lo que no pierde nada; y Escape,
 * igual que el clic fuera, vuelve al día en vez de descartar. Solo descarta
 * quien pulsa el botón que lo dice.
 */
export default function DiscardDialog({ onDiscard, onClose }: Props) {
  const titleId = useId();
  const textId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  useDialog(panelRef, onClose);

  useEffect(() => {
    keepRef.current?.focus();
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
          ¿Descartar los cambios?
        </h2>
        <p id={textId} className="mt-1.5 text-sm text-ink-soft">
          Lo que has cambiado en este día no está guardado y se perderá.
        </p>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            ref={keepRef}
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-strong focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            Seguir editando
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="flex-1 rounded-xl border border-danger/40 bg-danger-soft px-4 py-2.5 text-sm font-semibold text-danger transition-colors hover:border-danger-solid hover:bg-danger-solid hover:text-white focus-visible:ring-2 focus-visible:ring-danger focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            Descartar
          </button>
        </div>
      </div>
    </div>
  );
}
