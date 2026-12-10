import { useEffect, useRef } from 'react';
import { formatLongDate } from '../lib/calendar';
import { srcOf } from '../lib/image';
import SliderArrows, { SLIDER_CONTROL } from './SliderArrows';
import { useDialog } from './useDialog';
import { useSlider } from './useSlider';

type Props = {
  dateKey: string;
  /** Las imágenes del borrador del día, guardadas o recién elegidas. */
  images: string[];
  /** La que se pulsó: el visor abre en ella. */
  start: number;
  /** Devuelve en cuál se quedó, para que el foco vuelva a esa miniatura. */
  onClose: (index: number) => void;
};

/**
 * Las imágenes de un día, ampliadas, por encima de su modal.
 *
 * No es el `Lightbox` de la galería: aquel enseña la nota y lleva al día, y
 * aquí ya se está en él. Este solo amplía y, si hay más de una, pasa de una a
 * otra **sin salir del día**: recorre el borrador que tiene el modal, así que
 * enseña también las recién adjuntadas que aún no se han subido.
 *
 * Cerrarlo —X, Escape o clic fuera de la imagen— cierra solo el visor; el
 * modal de debajo sigue con lo que no se haya guardado. Ver `stack` en
 * `useDialog`.
 */
export default function DayImageViewer({ dateKey, images, start, onClose }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const count = images.length;
  // Flechas, ← →, deslizar y el recorte si el borrador encoge: ver `useSlider`.
  // Escape y Tab los lleva `useDialog`.
  const { index: current, multi, step, swipe } = useSlider(count, start);

  const close = () => onClose(current);
  useDialog(panelRef, close);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  if (count === 0) return null;

  const date = formatLongDate(dateKey);
  const label = multi ? `Imagen ${current + 1} de ${count} adjunta al ${date}` : `Imagen adjunta al ${date}`;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="animate-overlay-in fixed inset-0 z-[60] flex flex-col bg-scrim/90 backdrop-blur-sm"
      // Todo lo que no es la imagen ni un control cuenta como «fuera».
      onMouseDown={(event) => {
        if (!(event.target as Element).closest('img, button')) close();
      }}
      {...swipe}
    >
      <header className="flex items-center justify-between gap-4 p-4">
        {/* Sin `aria-live`: la etiqueta del diálogo ya cambia con la posición. */}
        <p className="text-sm font-semibold text-white/90 tabular-nums">
          {multi && `${current + 1} / ${count}`}
        </p>
        <button ref={closeRef} type="button" onClick={close} aria-label="Cerrar visor" className={SLIDER_CONTROL}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      {/* `min-h-0` es lo que deja a `max-h-full` medir contra el hueco que
          queda bajo la cabecera, y no contra la imagen. */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6 sm:px-20">
        <img
          // La clave rehace el nodo al cambiar de imagen: así se repite la
          // entrada y no se ve la anterior mientras carga la siguiente.
          key={current}
          src={srcOf(images[current], dateKey, current, 'view')}
          alt={label}
          className="animate-panel-in max-h-full max-w-full rounded-lg object-contain shadow-2xl"
        />

        {multi && <SliderArrows onStep={step} />}
      </div>
    </div>
  );
}
