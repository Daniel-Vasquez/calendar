import { useEffect, useId, useRef } from 'react';
import { dayHref, formatLongDate, formatWeekday } from '../lib/calendar';
import { type GalleryDay } from '../lib/gallery';
import { srcOf } from '../lib/image';
import SliderArrows from './SliderArrows';
import { useDialog } from './useDialog';
import { useSlider } from './useSlider';

type Props = {
  /**
   * El día que se amplía, con todas sus imágenes. Quien lo abre le pone
   * `key={day.key}`: así otro día empieza siempre en su primera imagen en vez
   * de heredar la posición del anterior.
   */
  day: GalleryDay;
  /** Miniatura que abrió el visor: a ella vuelve el foco al cerrar. */
  triggerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
};

/**
 * Imagen ampliada sobre un fondo oscuro. Comparte con el resto de modales el
 * cierre por Escape, la trampa de Tab y el bloqueo del scroll; lo propio es
 * el enlace que lleva al día del calendario del que procede la imagen.
 *
 * Con varias imágenes es un carrusel **del día y solo del día**: flechas, ← →
 * y deslizar, igual que el visor del modal del día (ver `useSlider`). Con una
 * sola no aparece nada de eso.
 */
export default function Lightbox({ day, triggerRef, onClose }: Props) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const count = day.images.length;
  const { index, multi, step, swipe } = useSlider(count);

  useDialog(panelRef, onClose);

  // Al abrir, el foco entra en la X; al cerrar, vuelve a la miniatura.
  useEffect(() => {
    closeRef.current?.focus();
    const trigger = triggerRef.current;
    return () => trigger?.focus();
  }, [triggerRef]);

  const date = formatLongDate(day.key);

  return (
    <div
      className="animate-overlay-in fixed inset-0 z-50 flex items-center justify-center bg-scrim/80 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-panel-in flex max-h-full w-11/12 max-w-4xl flex-col md:w-[70%] overflow-hidden rounded-2xl border border-edge bg-canvas shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 px-5 pt-5 pb-4">
          <div>
            <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
              {formatWeekday(day.key)}
              {/* La posición, aquí y no sobre la foto: es donde ya se mira
                  la fecha. Sin `aria-live`, que con cada flecha interrumpiría;
                  el `alt` de la imagen ya la dice. */}
              {multi && (
                <span className="tabular-nums normal-case">
                  {' '}
                  · {index + 1} / {count}
                </span>
              )}
            </p>
            <h2 id={titleId} className="mt-1 text-xl font-semibold text-ink">
              {date}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="-mt-1 -mr-1 rounded-lg p-2 text-ink-muted transition-colors hover:bg-edge hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M4 4l8 8M12 4l-8 8"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>

        {/* `min-h-0` deja que la imagen ceda altura al pie en pantallas bajas
            en lugar de empujar los botones fuera del panel. */}
        <div
          className="relative flex min-h-0 flex-1 items-center justify-center bg-surface"
          {...swipe}
        >
          <img
            // La clave rehace el nodo al cambiar de imagen: no se ve la
            // anterior mientras carga la siguiente.
            key={index}
            src={srcOf(day.images[index], day.key, index, 'view')}
            alt={
              multi ? `Imagen ${index + 1} de ${count} adjunta al ${date}` : `Imagen adjunta al ${date}`
            }
            className="max-h-[60vh] w-auto max-w-full object-contain"
          />
          {multi && <SliderArrows onStep={step} />}
        </div>

        {/* La nota acompaña a la imagen; sin texto se dice explícitamente
            para que el pie no parezca un hueco. `whitespace-pre-line`
            respeta los saltos escritos en el textarea, como en la agenda. */}
        <div className="max-h-40 overflow-y-auto border-t border-edge px-5 py-4">
          {day.note ? (
            <p className="text-sm whitespace-pre-line text-ink-soft">{day.note}</p>
          ) : (
            <p className="text-sm text-ink-muted italic">
              {multi ? 'Imágenes adjuntas, sin texto' : 'Imagen adjunta, sin texto'}
            </p>
          )}
        </div>

        <footer className="flex flex-col gap-2 px-5 pb-4 sm:flex-row-reverse sm:items-center">
          <a
            href={dayHref(day.key)}
            className="btn-primary flex items-center justify-center gap-2"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            Ver nota
          </a>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary"
          >
            Cerrar
          </button>
        </footer>
      </div>
    </div>
  );
}
