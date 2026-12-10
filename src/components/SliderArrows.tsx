/**
 * Las flechas de anterior y siguiente, a media altura sobre la imagen. Las
 * comparten los dos visores (ver `useSlider`); quien las pone decide si salen,
 * que es solo cuando hay más de una imagen.
 *
 * Velo oscuro y trazo blanco en los dos temas: van encima de una foto, y sobre
 * una foto no hay fondo del que fiarse.
 */
export const SLIDER_CONTROL =
  'pressable rounded-full bg-scrim/60 p-2.5 text-white shadow hover:bg-scrim ' +
  'focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none';

export default function SliderArrows({ onStep }: { onStep: (delta: number) => void }) {
  return (
    <>
      <button
        type="button"
        onClick={() => onStep(-1)}
        aria-label="Imagen anterior"
        className={`absolute top-1/2 left-2 -translate-y-1/2 sm:left-4 ${SLIDER_CONTROL}`}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M12.5 4.5L7 10l5.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button
        type="button"
        onClick={() => onStep(1)}
        aria-label="Imagen siguiente"
        className={`absolute top-1/2 right-2 -translate-y-1/2 sm:right-4 ${SLIDER_CONTROL}`}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M7.5 4.5L13 10l-5.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </>
  );
}
