import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Lightbox from './Lightbox';
import { GridSkeleton } from './Skeleton';
import NavBar, { type NavUser } from './NavBar';
import NoticeBar, { useNotice } from './NoticeBar';
import { useCalendarStore } from './useCalendarStore';
import { useSettings } from './useSettings';
import { formatLongDate } from '../lib/calendar';
import { collectDays } from '../lib/gallery';
import { srcOf } from '../lib/image';
import { fetchImages, storeImages } from '../lib/sync';
import { imagesReady } from '../lib/storage';

/**
 * Todas las imágenes adjuntas a las notas del año, en una rejilla de
 * miniaturas. Es una vista de solo lectura sobre el mismo almacenamiento que
 * el calendario: para editar se vuelve al día con "Ver nota".
 *
 * Leía `localStorage` por su cuenta, que bastaba mientras no hubiera nada que
 * escribir desde aquí. Ahora el engrane de la barra abre los ajustes también en
 * esta página —y desde ellos se importa y se borran etiquetas—, así que usa el
 * mismo almacén que el resto: uno que guarda, encola y sube. De paso gana el
 * `pull` inicial, que no tenía: un dispositivo recién estrenado enseñaba una
 * galería vacía hasta pasar por otra página.
 */
export default function GalleryView({ user }: { user: NavUser }) {
  const { notice, announce, dismiss } = useNotice();
  const { data, setData, hydrated, adopt } = useCalendarStore(announce);
  const { settings } = useSettings({ data, setData, announce });
  /** Día ampliado en el visor; `null` con el visor cerrado. */
  const [openKey, setOpenKey] = useState<string | null>(null);
  /** Miniatura que abrió el visor, para devolverle el foco al cerrar. */
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  /** Días cuyas imágenes aún se están trayendo de la cuenta. */
  const [missing, setMissing] = useState(0);

  /** Días a los que ya se les ha pedido los adjuntos, salieran o no. */
  const asked = useRef(new Set<string>());
  /** ¿Hay un barrido en marcha? Dos a la vez pedirían lo mismo dos veces. */
  const sweeping = useRef(false);
  /** El calendario más reciente, para que el barrido no dependa del render. */
  const dataRef = useRef(data);
  dataRef.current = data;
  /** Se apaga al desmontar: es lo único que corta el barrido a media descarga. */
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  /** Qué días dicen tener imágenes que este navegador todavía no tiene. */
  const pending = useMemo(
    () => Object.keys(data).filter((key) => !imagesReady(data[key])),
    [data],
  );

  /**
   * Trae de la cuenta las imágenes que este navegador no tenga.
   *
   * El calendario las pide de una en una, al abrir un día; la galería las
   * necesita todas, así que aquí sí se descargan en bloque. Van en serie y no
   * en paralelo a propósito: son megas, y una ráfaga de peticiones simultáneas
   * castigaría una conexión mala justo cuando menos conviene.
   *
   * El bucle **relee el calendario en cada vuelta** en lugar de trabajar sobre
   * la lista con la que empezó. Eso es lo que le permite recoger los días que
   * llegan del servidor a media faena: con el almacén compartido hay una
   * descarga nada más entrar, y antes de tenerla esta página no sabía todavía
   * de ningún día. Un dispositivo recién estrenado enseñaba la galería vacía
   * hasta recargar.
   *
   * Y no se cancela cuando cambian las dependencias, solo al desmontar: cada
   * imagen que entra cambia la lista de pendientes, y cortar por eso abandonaría
   * la descarga en vuelo. Mientras hay uno en marcha, los disparos siguientes se
   * van de vacío.
   */
  const sweep = useCallback(async () => {
    if (sweeping.current) return;
    sweeping.current = true;

    try {
      for (;;) {
        const current = dataRef.current;
        const next = Object.keys(current)
          .sort()
          .find((key) => !imagesReady(current[key]) && !asked.current.has(key));
        if (!next || !mounted.current) return;

        asked.current.add(next);
        setMissing((count) => count + 1);
        const images = await fetchImages(next);
        if (!mounted.current) return;
        // Si falla, se sigue con el resto: mejor una galería incompleta que
        // ninguna, y al recargar se vuelve a intentar. Entra por `adopt` y no
        // por una edición: lo que acaba de bajar no tiene que volver a subir.
        if (images) adopt(storeImages(next, images));
        setMissing((count) => count - 1);
      }
    } finally {
      sweeping.current = false;
    }
  }, [adopt]);

  useEffect(() => {
    if (hydrated) void sweep();
    // Por el contenido de la lista y no por su identidad: se recalcula con cada
    // imagen que entra, y lo que importa es si ha aparecido algún día nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, pending.join(','), sweep]);

  // El almacén ya mantiene la galería en sincronía con lo que pase en otra
  // pestaña, así que aquí no hace falta vigilar `localStorage`.

  const days = useMemo(() => collectDays(data), [data]);
  /** El recuento de la cabecera sigue siendo de imágenes, no de tarjetas. */
  const total = days.reduce((sum, day) => sum + day.images.length, 0);
  const open = openKey ? days.find((day) => day.key === openKey) : undefined;

  // Si el día ampliado se queda sin imágenes desde otra pestaña, el visor se cierra solo.
  useEffect(() => {
    if (openKey && !open) setOpenKey(null);
  }, [openKey, open]);

  return (
    <>
      <NavBar current="gallery" user={user} settings={settings} />

      <main className="mx-auto w-full max-w-5xl px-4 pt-8 pb-10 sm:px-6">
        <header className="mb-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="text-xs font-semibold tracking-[0.18em] text-highlight uppercase">
                Imágenes adjuntas
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                Galería
              </h1>
              <p className="mt-2 text-sm text-ink-soft">
                {/* El recuento espera a la hidratación: en el servidor siempre sería cero. */}
                {!hydrated
                  ? 'Las imágenes que adjuntes a tus notas aparecen aquí.'
                  : missing > 0
                    ? `Trayendo las imágenes de ${missing} ${missing === 1 ? 'nota' : 'notas'} de tu cuenta…`
                    : total > 0
                      ? `${total} ${total === 1 ? 'imagen' : 'imágenes'} en ${days.length} ${days.length === 1 ? 'día' : 'días'}.`
                      : 'Las imágenes que adjuntes a tus notas aparecen aquí.'}
              </p>
            </div>
          </div>
        </header>

        {/* Hasta hidratar no se sabe si hay imágenes: mejor su silueta que un
          estado vacío que desaparece al instante. */}
        {!hydrated ? (
          <GridSkeleton />
        ) : days.length === 0 ? (
          missing > 0 ? (
            <GridSkeleton />
          ) : (
            <EmptyState />
          )
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5">
            {days.map((day) => {
              const date = formatLongDate(day.key);
              const count = day.images.length;
              return (
                <li key={day.key}>
                  <button
                    type="button"
                    onClick={(event) => {
                      triggerRef.current = event.currentTarget;
                      setOpenKey(day.key);
                    }}
                    aria-haspopup="dialog"
                    aria-label={
                      count > 1 ? `Ver las ${count} imágenes del ${date}` : `Ampliar imagen del ${date}`
                    }
                    className="group block w-full overflow-hidden rounded-xl border border-edge bg-surface text-left shadow-sm transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none"
                  >
                    {/* Cuadrada y recortada con `object-cover`: la proporción
                      original se ve entera en el visor, aquí manda la rejilla.
                      La portada es la primera imagen del día. */}
                    <span className="relative block aspect-square overflow-hidden">
                      <img
                        src={srcOf(day.images[0], day.key, 0, 'thumb')}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                      />
                      {/* Varias fotos: una chapa en la esquina, como la del
                          popover de la casilla. Con una sola no hay nada que
                          avisar. */}
                      {count > 1 && (
                        <span
                          aria-hidden="true"
                          className="absolute top-2 right-2 flex items-center gap-1 rounded-md bg-scrim/70 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums backdrop-blur-sm"
                        >
                          <StackIcon />
                          {count}
                        </span>
                      )}
                    </span>
                    <span className="block truncate px-3 py-2 text-xs font-medium text-ink-soft transition-colors group-hover:text-ink">
                      {date}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {open && (
          <Lightbox
            key={open.key}
            day={open}
            triggerRef={triggerRef}
            onClose={() => setOpenKey(null)}
          />
        )}
      </main>

      <NoticeBar notice={notice} onDismiss={dismiss} />
    </>
  );
}

/** Dos marcos superpuestos: «aquí hay más de una». */
function StackIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="1.75" y="4.75" width="9.5" height="9.5" rx="1.5" />
      <path d="M4.75 2.25h7.5a1.5 1.5 0 0 1 1.5 1.5v7.5" strokeLinecap="round" />
    </svg>
  );
}

/** Sin imágenes todavía: explica de dónde saldrán y lleva al calendario. */
function EmptyState() {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-edge bg-surface px-6 py-16 text-center">
      <svg
        width="64"
        height="64"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="text-ink-muted"
      >
        <rect x="8" y="14" width="48" height="36" rx="6" stroke="currentColor" strokeWidth="2.5" />
        <path
          d="M10 44l13-13a4 4 0 015.6 0L40 42l5.2-5.2a4 4 0 015.6 0L54 40"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="42" cy="26" r="4" fill="currentColor" />
      </svg>
      <h2 className="mt-5 text-lg font-semibold text-ink">Todavía no hay imágenes</h2>
      <p className="mt-2 max-w-sm text-sm text-ink-soft">
        Abre cualquier día del calendario y usa «Adjuntar imágenes» en su nota. Todo lo que adjuntes
        se reunirá aquí, ordenado por fecha.
      </p>
      <a
        href="/"
        className="btn-primary mt-6"
      >
        Ir al calendario
      </a>
    </div>
  );
}
