import { useEffect, useRef, useState } from 'react';

/** Lo que hay que arrastrar el dedo para que cuente como pasar de imagen. */
const SWIPE_PX = 50;

export type Slider = {
  /** La imagen que se ve, siempre dentro de `0..count-1`. */
  index: number;
  /** ¿Hay más de una? Sin eso no hay flechas, ni contador, ni teclas. */
  multi: boolean;
  /** Avanza o retrocede, dando la vuelta en los extremos. */
  step: (delta: number) => void;
  /** Para el elemento que recibe el deslizamiento con el dedo. */
  swipe: {
    onTouchStart: (event: React.TouchEvent) => void;
    onTouchEnd: (event: React.TouchEvent) => void;
  };
};

/**
 * El paso de imagen en imagen de los dos visores: el del modal del día y el de
 * la galería. Están separados porque enseñan cosas distintas alrededor de la
 * imagen, pero se mueven igual —flechas, ← y →, deslizar—, y con la lógica
 * copiada en cada uno no tardarían en moverse cada uno a su manera.
 *
 * Las teclas escuchan en el documento. No chocan con la rejilla ni con nada
 * de debajo porque, mientras el visor existe, es el modal de arriba y el foco
 * está atrapado dentro.
 */
export function useSlider(count: number, start = 0): Slider {
  const [index, setIndex] = useState(start);
  const touchX = useRef<number | null>(null);
  const multi = count > 1;
  // Si la lista encoge mientras se mira, no apuntar fuera de ella.
  const current = Math.max(0, Math.min(index, count - 1));

  function step(delta: number) {
    if (!multi) return;
    setIndex((i) => (Math.min(i, count - 1) + delta + count) % count);
  }

  useEffect(() => {
    if (!multi) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'ArrowLeft') step(-1);
      else if (event.key === 'ArrowRight') step(1);
      else return;
      event.preventDefault();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  return {
    index: current,
    multi,
    step,
    swipe: {
      onTouchStart: (event) => {
        touchX.current = multi ? event.touches[0].clientX : null;
      },
      onTouchEnd: (event) => {
        if (touchX.current === null) return;
        const dx = event.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) >= SWIPE_PX) step(dx < 0 ? 1 : -1);
      },
    },
  };
}
