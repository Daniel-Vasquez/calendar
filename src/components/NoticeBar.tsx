import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * El aviso efímero del pie: lo que acaba de pasar y, si tiene vuelta, cómo
 * deshacerlo.
 *
 * Estaba copiado en el calendario, en la agenda y en los recordatorios —el
 * estado, el temporizador y treinta líneas de JSX idénticas—,
 * y con los ajustes abriéndose desde cualquier página hacía falta una cuarta
 * copia en la galería. La cuarta era la que se iba a desviar.
 *
 * `undo` es una función y no una instantánea del calendario, que es lo que
 * guardaban las tres copias. La diferencia importa desde que hay cosas que
 * deshacer **fuera** del calendario: borrar una etiqueta cambia los días y el
 * catálogo, y una instantánea de los días solo sabe devolver la mitad.
 */
export type Notice = { message: string; undo?: () => void };

export type NoticeStore = {
  notice: Notice | null;
  /** Cuenta algo. Con `undo`, el aviso ofrece el botón de deshacer. */
  announce: (message: string, undo?: () => void) => void;
  dismiss: () => void;
};

export function useNotice(): NoticeStore {
  const [notice, setNotice] = useState<Notice | null>(null);

  /**
   * Estable a propósito: el almacén del calendario se la guarda para contar lo
   * que pase en el `pull` inicial, y una función nueva en cada render le haría
   * repetir esa primera lectura en cada repintado.
   */
  const announce = useCallback((message: string, undo?: () => void) => {
    setNotice({ message, ...(undo ? { undo } : {}) });
  }, []);

  const dismiss = useCallback(() => setNotice(null), []);

  // La caducidad la lleva la banda y no este gancho: es ella la que sabe si
  // alguien tiene el cursor o el foco encima.
  return { notice, announce, dismiss };
}

/** Lo que dura un aviso informativo. */
const DURATION = 8000;
/**
 * Lo que dura uno que se puede deshacer. Más, porque es la única vuelta atrás
 * de un borrado —a veces de una serie entera— y hay que llegar al botón.
 */
const UNDO_DURATION = 12000;

/**
 * La banda del pie. Va bajo los modales (z-50) y sin capturar el cursor salvo
 * en la tarjeta: ocupa todo el ancho y si no bloquearía lo que haya debajo.
 */
export default function NoticeBar({ notice, onDismiss }: { notice: Notice | null; onDismiss: () => void }) {
  /*
   * El cursor encima o el foco dentro **paran el reloj**, y al salir sigue
   * donde se quedó, no desde cero. Sin esto, quien llega al «Deshacer» con el
   * tabulador o con un lector podía encontrárselo desaparecido a medio camino
   * (WCAG 2.2.1).
   */
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const left = useRef(0);

  // Cada aviso es un objeto nuevo, así que trae su cuenta entera. Y suelta la
  // pausa: si el anterior se fue con el cursor encima, su `mouseleave` no llegó.
  useEffect(() => {
    if (!notice) return;
    left.current = notice.undo ? UNDO_DURATION : DURATION;
    setHovered(false);
    setFocused(false);
  }, [notice]);

  const held = hovered || focused;
  useEffect(() => {
    if (!notice || held) return;
    const started = Date.now();
    const timer = window.setTimeout(onDismiss, left.current);
    return () => {
      window.clearTimeout(timer);
      left.current = Math.max(0, left.current - (Date.now() - started));
    };
  }, [notice, held, onDismiss]);

  if (!notice) return null;

  return (
    <div
      role="status"
      className="animate-panel-in print-hidden pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4"
    >
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}
        className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-xl bg-ink px-4 py-3 text-sm text-canvas shadow-2xl"
      >
        <span>{notice.message}</span>

        {notice.undo && (
          <button
            type="button"
            onClick={() => {
              notice.undo?.();
              onDismiss();
            }}
            className="rounded-lg bg-canvas/15 px-3 py-1 text-sm font-semibold transition-colors hover:bg-canvas/25 focus-visible:ring-2 focus-visible:ring-canvas focus-visible:outline-none"
          >
            Deshacer
          </button>
        )}

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Descartar aviso"
          className="rounded-lg p-1 text-canvas/70 transition-colors hover:text-canvas focus-visible:ring-2 focus-visible:ring-canvas focus-visible:outline-none"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
