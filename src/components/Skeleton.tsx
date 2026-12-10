/**
 * Lo que se ve mientras el almacén hidrata: la silueta de lo que va a llegar.
 *
 * Antes era un hueco en blanco de 256 píxeles —mejor eso que un estado vacío
 * que desaparece al instante—, pero en una red lenta un hueco se lee como una
 * página rota. Una silueta con la forma final dice «está llegando» y además
 * no hace saltar la página cuando llega.
 *
 * Solo marcado y Tailwind: no tiene estado, y el latido se apaga con
 * `prefers-reduced-motion`.
 */

const BLOCK = 'rounded-xl bg-edge/70 motion-safe:animate-pulse';

/** Filas como las de la agenda y los recordatorios. */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" className="space-y-3">
      <span className="sr-only" role="status">
        Cargando…
      </span>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="flex items-center gap-4 rounded-2xl border border-edge bg-surface p-4"
        >
          <div className={`${BLOCK} h-12 w-12 shrink-0`} />
          <div className="min-w-0 flex-1 space-y-2">
            <div className={`${BLOCK} h-3.5 w-1/3`} />
            <div className={`${BLOCK} h-3 w-2/3`} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Tarjetas como las de la galería, con su misma rejilla. */
export function GridSkeleton({ items = 10 }: { items?: number }) {
  return (
    <div aria-busy="true">
      <span className="sr-only" role="status">
        Cargando imágenes…
      </span>
      <ul
        aria-hidden="true"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5"
      >
        {Array.from({ length: items }, (_, i) => (
          <li key={i} className="overflow-hidden rounded-xl border border-edge bg-surface">
            <div className="aspect-square bg-edge/70 motion-safe:animate-pulse" />
            <div className="px-3 py-2.5">
              <div className={`${BLOCK} h-3 w-2/3`} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
