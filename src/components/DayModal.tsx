import { useEffect, useId, useRef, useState } from 'react';
import {
  dayHref,
  formatLongDate,
  formatWeekday,
  isCovered,
  keysBetween,
  MAX_DATE,
  MIN_DATE,
  YEARS_LABEL,
  yearOf,
} from '../lib/calendar';
import {
  colorVar,
  DAY_COLORS,
  DEFAULT_COLOR,
  labelFor,
  type ColorId,
  type ColorPalette,
} from '../lib/palette';
import { dataUrlBytes, IMAGE_ACCEPT, MAX_IMAGES_PER_DAY, prepareImage, srcOf } from '../lib/image';
import { hasContent, imageCount, imagesReady, type DayEntry } from '../lib/storage';
import { isDateKey } from '../lib/wire';
import { sanitizeTags, type Tag } from '../lib/tags';
import { TagPicker } from './TagChips';
import { tombsFor, type Reminder } from '../lib/reminder';
import {
  dropsImages,
  NO_REPEAT,
  repeats,
  type DeleteScope,
  type RepeatRule,
} from '../lib/repeat';
import SeriesDeleteDialog from './SeriesDeleteDialog';
import DiscardDialog from './DiscardDialog';
import DayImageViewer from './DayImageViewer';
import RepeatField from './RepeatField';
import ReminderField from './ReminderField';
import { useDialog } from './useDialog';

type Props = {
  dateKey: string;
  entry?: DayEntry;
  /** Los nombres y tonos que el usuario les haya puesto (ver SettingsPanel). */
  palette: ColorPalette;
  /** Las etiquetas que existen. Se administran en Ajustes; ver `tags.ts`. */
  catalogue: Tag[];
  /**
   * Guarda el día. `repeat` llega solo cuando se ha pedido repetirlo, y quien
   * lo recibe es responsable de expandirlo: el modal no escribe en el
   * calendario, solo dice qué se ha pedido. Ver `applyRepeat` en `repeat.ts`.
   */
  onSave: (key: string, entry: DayEntry, repeat?: RepeatRule) => void;
  /**
   * Borra el día. `scope` solo llega cuando pertenece a una serie, y dice
   * cuánto de ella se lleva por delante. Sin serie no hay pregunta que hacer.
   */
  onClear: (key: string, scope?: DeleteScope) => void;
  /**
   * Cuántos días se llevaría cada opción del diálogo de serie. Lo resuelve
   * quien tiene el calendario, que es quien sabe cuáles son hermanos.
   *
   * Ausente —o devolviendo una serie de uno— significa «este día no se repite»,
   * y entonces el borrado va directo y sin preguntar.
   */
  seriesCounts?: (key: string) => Record<DeleteScope, number>;
  onClose: () => void;
  /**
   * Pide al servidor los adjuntos de este día. Hace falta porque las imágenes
   * ya no viajan con el calendario: en un dispositivo recién estrenado, el día
   * llega sabiendo cuántas tiene pero sin ninguna.
   */
  onNeedImages: (key: string) => Promise<void>;
  /**
   * Mueve el día entero a otra fecha, con lo tecleado dentro. Opcional: solo
   * lo pasa la agenda, donde la fecha es un campo más del día. En la rejilla no
   * tiene sentido —el sitio de la casilla *es* la fecha— y sin este `onMove` el
   * modal no enseña el campo, así que allí todo sigue igual.
   */
  onMove?: (from: string, to: string, entry: DayEntry) => void;
  /**
   * ¿Hay algo guardado ese día? Se pregunta por el **destino** de la mudanza,
   * para avisar antes de pisarlo. Solo hace falta con `onMove`.
   */
  hasDay?: (key: string) => boolean;
  /**
   * Enseña el enlace al día en el calendario. Lo enciende quien abre el modal
   * fuera de la rejilla: desde la propia rejilla no lleva a ninguna parte.
   */
  showCalendarLink?: boolean;
  /** Botón desde el que se abrió, si lo hay: a él vuelve el foco al cerrarse. */
  triggerRef?: React.RefObject<HTMLElement | null>;
  /**
   * Guarda este día y marca, en su color, todos los que hay hasta `to`. Es el
   * Shift+clic de la rejilla para quien no tiene Shift: en un teléfono era la
   * única forma de marcar un tramo, así que allí no existía. Solo lo pasa la
   * rejilla, que es quien sabe marcar tramos.
   */
  onMarkRange?: (from: string, to: string, entry: DayEntry) => void;
};

const FIELD =
  'w-full rounded-xl border border-edge bg-raised px-4 py-2.5 text-sm text-ink ' +
  'focus:border-accent focus:ring-2 focus:ring-accent/30 focus:outline-none ' +
  'disabled:cursor-not-allowed disabled:opacity-60';

const IMAGE_ACTION =
  'rounded-lg border border-edge bg-raised px-3 py-1.5 text-xs font-medium text-ink-soft ' +
  'transition-colors hover:bg-edge disabled:cursor-wait disabled:opacity-60 ' +
  'focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none';

/** "120 KB" o "1.4 MB" a partir de bytes. */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** ¿Mismos elementos en el mismo orden? Para las imágenes y las etiquetas del borrador. */
function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

export default function DayModal({
  dateKey,
  entry,
  palette,
  catalogue,
  onSave,
  onClear,
  seriesCounts,
  onClose,
  onNeedImages,
  onMove,
  hasDay,
  showCalendarLink = false,
  triggerRef,
  onMarkRange,
}: Props) {
  const [marked, setMarked] = useState(entry?.marked ?? false);
  const [note, setNote] = useState(entry?.note ?? '');
  const [color, setColor] = useState<ColorId>(entry?.color ?? DEFAULT_COLOR);
  /** Data URL de cada imagen adjunta, en el orden en que se añadieron. */
  const [images, setImages] = useState<string[]>(entry?.images ?? []);
  const [reminders, setReminders] = useState<Reminder[]>(entry?.reminders ?? []);
  const [tags, setTags] = useState<string[]>(entry?.tags ?? []);
  /**
   * La repetición **no se guarda en el día**: es una instrucción de este
   * guardado, no una propiedad de la fecha. Nace apagada cada vez que el modal
   * se abre, porque repetir es algo que se pide, no un estado que se hereda —y
   * si quedara puesta, volver a guardar una nota corregida dispararía otras
   * setecientas copias sin que nadie lo haya pedido.
   */
  const [repeat, setRepeat] = useState<RepeatRule>(NO_REPEAT);
  /** El diálogo de las tres opciones, abierto solo al borrar un día de serie. */
  const [asking, setAsking] = useState(false);
  /** «¿Descartar los cambios?», abierto al intentar cerrar con algo sin guardar. */
  const [discarding, setDiscarding] = useState(false);
  /** Último día del tramo que marcar; vacío hasta que se elige. */
  const [rangeEnd, setRangeEnd] = useState('');
  /** Posición de la imagen ampliada en el visor; `null` con el visor cerrado. */
  const [viewing, setViewing] = useState<number | null>(null);
  /** Fecha elegida. Mientras nadie la toque es la del día que se abrió. */
  const [day, setDay] = useState(dateKey);
  const [imageError, setImageError] = useState('');
  const [processing, setProcessing] = useState(false);
  /** La descarga de adjuntos falló: se avisa y se protege lo que hay arriba. */
  const [imagesLost, setImagesLost] = useState(false);
  const noteId = useId();
  const titleId = useId();
  const dayId = useId();
  const rangeId = useId();
  const imageHelpId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const attachRef = useRef<HTMLButtonElement>(null);
  /** Las miniaturas, para devolver el foco a la última que se vio ampliada. */
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const hasStoredData = Boolean(entry && hasContent(entry));
  const total = imageCount(entry);
  /** ¿Están aquí todas las que el día dice tener? */
  const ready = imagesReady(entry);

  // El modal se reutiliza entre días: resincroniza el borrador al cambiar de fecha.
  useEffect(() => {
    setMarked(entry?.marked ?? false);
    setNote(entry?.note ?? '');
    setColor(entry?.color ?? DEFAULT_COLOR);
    setImages(entry?.images ?? []);
    setReminders(entry?.reminders ?? []);
    setTags(entry?.tags ?? []);
    setRepeat(NO_REPEAT);
    setAsking(false);
    setDiscarding(false);
    setRangeEnd('');
    setViewing(null);
    setDay(dateKey);
    setImageError('');
  }, [
    dateKey,
    entry?.marked,
    entry?.note,
    entry?.color,
    entry?.images,
    entry?.reminders,
    entry?.tags,
  ]);

  useEffect(() => {
    closeRef.current?.focus();
  }, [dateKey]);

  // Al cerrarse, el foco vuelve a donde estaba. Solo cuando quien abre el modal
  // dice desde dónde: la rejilla no lo pasa y allí el foco ya lo recupera la
  // casilla. Se captura al montar, porque al desmontar el `ref` puede haberse
  // quedado sin nodo.
  useEffect(() => {
    const trigger = triggerRef?.current;
    return () => trigger?.focus();
  }, [triggerRef]);

  // Los adjuntos se piden al abrir, no al cargar el calendario: son megas, y
  // la inmensa mayoría de los días no se llegan a abrir.
  useEffect(() => {
    if (ready) {
      setImagesLost(false);
      return;
    }
    let alive = true;
    void onNeedImages(dateKey).then(() => {
      // Si tras el intento siguen sin estar, no las hay o la red falló.
      if (alive) setImagesLost(true);
    });
    return () => {
      alive = false;
    };
  }, [dateKey, ready, onNeedImages]);

  // Escape cierra —o pregunta, ver `requestClose`—, Tab queda atrapado y el
  // fondo no hace scroll.
  useDialog(panelRef, requestClose);

  // Elegir un color implica querer el día marcado.
  function pickColor(next: ColorId) {
    setColor(next);
    setMarked(true);
  }

  /**
   * Las flechas recorren los colores y Tab entra y sale del grupo de una vez:
   * es lo que promete `role="radiogroup"`, y lo que ya hacen las pestañas del
   * año y la rejilla. Antes eran ocho paradas de Tab y las flechas no hacían
   * nada.
   */
  function moveColor(event: React.KeyboardEvent<HTMLDivElement>) {
    const last = DAY_COLORS.length - 1;
    const at = DAY_COLORS.findIndex((option) => option.id === color);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? last
          : event.key === 'ArrowRight' || event.key === 'ArrowDown'
            ? (at + 1) % DAY_COLORS.length
            : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
              ? (at - 1 + DAY_COLORS.length) % DAY_COLORS.length
              : null;
    if (next === null) return;
    event.preventDefault();
    pickColor(DAY_COLORS[next].id);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  }

  const remaining = MAX_IMAGES_PER_DAY - images.length;
  const missing = Math.max(0, total - images.length);
  /**
   * Lo que pesa lo que todavía no ha subido. De una imagen ya guardada no se
   * sabe aquí lo que ocupa —este navegador solo tiene su referencia—, y
   * tampoco hace falta: el tamaño se enseñaba por la cuota de localStorage, y
   * de eso ya no depende nada.
   */
  const totalBytes = images.reduce((sum, image) => sum + dataUrlBytes(image), 0);
  const unsaved = !sameList(images, entry?.images ?? []);

  /**
   * ¿Hay algo en el borrador que cerrar se llevaría por delante? Se compara
   * campo a campo con lo guardado, no «se ha tocado algo»: escribir y borrar lo
   * escrito deja el día como estaba, y entonces cerrar no tiene que preguntar.
   */
  const dirty =
    marked !== (entry?.marked ?? false) ||
    note.trim() !== (entry?.note ?? '').trim() ||
    (marked && color !== (entry?.color ?? DEFAULT_COLOR)) ||
    unsaved ||
    !sameList(tags, entry?.tags ?? []) ||
    JSON.stringify(reminders) !== JSON.stringify(entry?.reminders ?? []) ||
    repeats(repeat) ||
    day !== dateKey;

  /**
   * Todas las salidas pasan por aquí: la X, «Cerrar», Escape y el clic fuera.
   * Con cambios pendientes, antes de perderlos se pregunta.
   */
  function requestClose() {
    if (dirty) setDiscarding(true);
    else onClose();
  }

  /** Los días del tramo, este incluido. Solo dentro del año de este día: es el que pinta la rejilla. */
  const rangeYear = yearOf(dateKey);
  const rangeKeys =
    isDateKey(rangeEnd) && yearOf(rangeEnd) === rangeYear && rangeEnd !== dateKey
      ? keysBetween(dateKey, rangeEnd)
      : [];

  /**
   * El día tal y como quedaría si se guardara ahora mismo.
   *
   * Lo mira el campo de repetición, que no tiene sentido en un día vacío y
   * tiene que aparecer en cuanto se escribe algo — no solo cuando el día ya
   * estaba guardado. `draft` es una declaración de función, así que está
   * disponible aquí aunque se lea más abajo.
   */
  const pending = draft();
  const hasDraftContent = hasContent(pending);

  /**
   * Cuántos días alcanzaría cada opción de borrado, y si hay serie siquiera.
   *
   * Un día cuya serie es él solo **no pregunta nada**: la serie existe en los
   * datos —porque se repitió y luego se borraron las copias— pero las tres
   * opciones harían exactamente lo mismo, y un diálogo que ofrece tres caminos
   * al mismo sitio es ruido.
   */
  const counts = seriesCounts?.(dateKey);
  const inSeries = Boolean(hasStoredData && counts && counts.all > 1);

  /** ¿Se puede mudar el día de fecha? Solo si quien abrió el modal sabe moverlo. */
  const movable = Boolean(onMove);
  const validDay = isDateKey(day) && isCovered(day);
  const moves = movable && validDay && day !== dateKey;
  /** El destino ya tiene día y solo cabe uno: se avisa antes de pisarlo. */
  const overwrites = moves && Boolean(hasDay?.(day));

  /**
   * Procesa los archivos elegidos uno a uno, en orden, hasta llenar el cupo.
   * Los que fallen se anuncian juntos al final sin frenar a los demás.
   */
  async function pickImages(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    // Sin limpiarlo, volver a elegir el mismo archivo no dispara `change`.
    event.target.value = '';
    if (files.length === 0) return;

    setImageError('');
    setProcessing(true);

    const accepted: string[] = [];
    const problems: string[] = [];
    for (const file of files.slice(0, remaining)) {
      const result = await prepareImage(file);
      if (result.ok) accepted.push(result.dataUrl);
      else problems.push(`${file.name}: ${result.reason}`);
    }
    if (files.length > remaining) {
      problems.push(
        `Solo caben ${MAX_IMAGES_PER_DAY} imágenes por día; se omitieron ${files.length - remaining}.`,
      );
    }

    setProcessing(false);
    // Una misma imagen dos veces no aporta nada y duplicaría su peso.
    setImages((current) => [
      ...current,
      ...accepted.filter((image, i) => !current.includes(image) && accepted.indexOf(image) === i),
    ]);
    setImageError(problems.join(' '));
  }

  /**
   * El día tal y como quedaría al guardar.
   *
   * Si los adjuntos no han llegado a este navegador se conservan intactos los
   * campos que los describen. Sin esta salvedad, abrir un día en el móvil
   * —donde aún no se han descargado— y pulsar Guardar borraría las imágenes
   * de la cuenta, que es la peor forma posible de perder datos.
   */
  function draft(): DayEntry {
    /*
     * Los avisos que había y ya no están dejan su lápida. Se calcula aquí
     * porque este modal construye el día **entero** por su cuenta, sin pasar
     * por `removeReminder`: quitar una fila del campo de recordatorios solo
     * emite una lista más corta, y sin esto ese borrado se desharía solo en
     * cuanto otro dispositivo volviera a subir su versión del día.
     */
    const removed = tombsFor(entry?.reminders, reminders, entry?.removedReminders);

    if (!ready) {
      // `entry` puede traer recordatorios o etiquetas que aquí se acaban de
      // quitar, así que los campos se sueltan primero y se vuelven a poner
      // solo si siguen vivos.
      const {
        reminders: _previous,
        removedReminders: _lapidas,
        tags: _dropped,
        ...rest
      } = entry ?? ({} as DayEntry);
      return {
        ...rest,
        marked,
        note: note.trim(),
        color,
        ...(reminders.length ? { reminders } : {}),
        ...(removed.length ? { removedReminders: removed } : {}),
        ...(tags.length ? { tags: sanitizeTags(tags) } : {}),
      };
    }

    // Si cambian las imágenes, la miniatura que había ya no las representa.
    // Se descarta y la sincronía genera otra al subirlas.
    const keepThumb = sameList(images, entry?.images ?? []) ? entry?.thumb : undefined;

    return {
      marked,
      note: note.trim(),
      color,
      ...(images.length ? { images, imageCount: images.length } : {}),
      ...(keepThumb ? { thumb: keepThumb } : {}),
      ...(reminders.length ? { reminders } : {}),
      ...(removed.length ? { removedReminders: removed } : {}),
      ...(tags.length ? { tags: sanitizeTags(tags) } : {}),
    };
  }

  /**
   * Guarda el borrador. Con la fecha tocada es una mudanza —el día entero se va
   * a la fecha nueva—; con la fecha intacta, el guardado de siempre. Van por la
   * misma puerta porque para quien edita son lo mismo: pulsar Guardar.
   */
  function save() {
    const next = draft();
    // Mudarse y repetir a la vez no tiene una lectura única —¿se repite desde
    // la fecha vieja o desde la nueva?—, así que la mudanza manda y la
    // repetición se queda fuera. El campo no se ofrece con la fecha tocada.
    if (moves) onMove?.(dateKey, day, next);
    else onSave(dateKey, next, repeats(repeat) ? repeat : undefined);
  }

  function removeImage(index: number) {
    setImages((current) => current.filter((_, i) => i !== index));
    setImageError('');
    // El botón de quitar desaparece con su imagen: el foco pasa al de añadir
    // en cuanto React lo pinte, para no caer fuera del modal.
    requestAnimationFrame(() => attachRef.current?.focus());
  }

  return (
    <div
      className="animate-overlay-in fixed inset-0 z-50 flex items-end justify-center bg-scrim/40 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      {/* El panel no hace scroll entero: lo hace el cuerpo, y la botonera se
          queda fija abajo. Con todo lo que cabe en un día, «Guardar» quedaba
          en un teléfono a varios pulgares de distancia. */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-panel-in flex max-h-full w-11/12 max-w-2xl flex-col overflow-hidden rounded-2xl md:w-[70%] border border-edge bg-canvas shadow-2xl"
      >
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
                {formatWeekday(dateKey)}
              </p>
              <h2 id={titleId} className="mt-1 text-xl font-semibold text-ink">
                {formatLongDate(dateKey)}
              </h2>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={requestClose}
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
          </div>

          {/* La fecha, solo donde se puede cambiar. Va la primera porque es la
              identidad del día: lo demás son sus contenidos. */}
          {movable && (
            <div className="mb-4">
              <label htmlFor={dayId} className="mb-1.5 block text-sm font-medium text-ink-soft">
                Fecha
              </label>
              <input
                id={dayId}
                type="date"
                value={day}
                min={MIN_DATE}
                max={MAX_DATE}
                // Mudar un día cuyos adjuntos aún no han bajado los perdería: el
                // día de origen se borra —y con él sus imágenes en la cuenta—
                // mientras que el nuevo solo heredaría la cuenta, sin contenido.
                disabled={!ready}
                onChange={(event) => setDay(event.target.value)}
                className={FIELD}
              />

              {!ready ? (
                <p className="mt-1.5 text-xs text-ink-muted">
                  La fecha no se puede cambiar hasta que lleguen las imágenes de tu cuenta.
                </p>
              ) : !validDay ? (
                <p role="alert" className="mt-1.5 text-xs font-medium text-danger">
                  El calendario solo cubre {YEARS_LABEL}: elige un día de esos años.
                </p>
              ) : overwrites ? (
                <p className="mt-1.5 text-xs font-medium text-highlight">
                  El {formatLongDate(day)} ya tiene contenido: si guardas, se sustituye por este.
                </p>
              ) : moves ? (
                <p className="mt-1.5 text-xs text-ink-soft">
                  Al guardar, el día entero se mueve al {formatLongDate(day)}.
                </p>
              ) : null}
            </div>
          )}

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-edge bg-surface px-4 py-3">
            <span className="text-sm font-medium text-ink-soft">Marcar día</span>
            <span className="relative inline-flex">
              <input
                type="checkbox"
                checked={marked}
                onChange={(event) => setMarked(event.target.checked)}
                className="peer sr-only"
              />
              <span className="block h-6 w-11 rounded-full bg-edge transition-colors peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2" />
              <span className="pointer-events-none absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-raised shadow-sm transition-transform peer-checked:translate-x-5" />
            </span>
          </label>

          <fieldset className="mt-4">
            <legend className="mb-2 flex w-full items-baseline justify-between text-sm font-medium text-ink-soft">
              <span>Color del recuadro</span>
              <span className="text-xs font-normal text-ink-muted">{labelFor(palette, color)}</span>
            </legend>
            {/* Columnas de ancho fijo, no ocho partes iguales del modal: repartido,
                cada muestra se iba a los setenta píxeles en un portátil, un mural
                de color encima de la nota. Las ocho van siempre en **una sola
                fila** y lo que cambia es su ancho: 1.6rem en un teléfono, 3.2rem
                a partir de `sm`. Partirlas en dos filas de cuatro dejaba las
                muestras más cómodas de acertar, pero también dejaba la mitad de
                la paleta en un segundo renglón que se lee como otra cosa; verlas
                de un tirón vale ese apretón. El tamaño se declara una vez, aquí. */}
            <div
              role="radiogroup"
              aria-label="Color del recuadro"
              onKeyDown={moveColor}
              className="grid grid-cols-[repeat(8,1.6rem)] gap-2 sm:grid-cols-[repeat(8,3.2rem)]"
            >
              {DAY_COLORS.map((option) => {
                const selected = option.id === color;
                const name = labelFor(palette, option.id);
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    aria-label={name}
                    title={name}
                    onClick={() => pickColor(option.id)}
                    style={{ backgroundColor: colorVar(option.id) }}
                    className={
                      // El radio baja con la muestra: a estos tamaños `rounded-lg`
                      // pesaba de más y redondeaba el recuadro casi a pastilla.
                      'flex aspect-square w-full items-center justify-center rounded-md transition ' +
                      'focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:outline-none ' +
                      (selected
                        ? 'ring-2 ring-ink ring-offset-2 ring-offset-canvas'
                        : 'hover:brightness-90') +
                      (marked ? '' : ' opacity-60')
                    }
                  >
                    {selected && (
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                        <path
                          d="M2.5 6.3l2.4 2.4L9.6 4"
                          stroke="#ffffff"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
            {!marked && (
              <p className="mt-2 text-xs text-ink-muted">
                Elegir un color marcará el día automáticamente.
              </p>
            )}

            {/* Marcar un tramo sin Shift. Guarda el día tal cual esté y pinta los
                demás de su color; el aviso del pie lo deshace todo junto. */}
            {onMarkRange && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label htmlFor={rangeId} className="text-sm text-ink-soft">
                  Marcar también hasta el
                </label>
                <input
                  id={rangeId}
                  type="date"
                  value={rangeEnd}
                  min={`${rangeYear}-01-01`}
                  max={`${rangeYear}-12-31`}
                  onChange={(event) => setRangeEnd(event.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-edge bg-raised px-3 py-2 text-sm text-ink focus:border-accent focus:ring-2 focus:ring-accent/30 focus:outline-none sm:flex-none"
                />
                <button
                  type="button"
                  disabled={rangeKeys.length === 0 || processing}
                  onClick={() => onMarkRange(dateKey, rangeEnd, { ...draft(), marked: true })}
                  className="rounded-xl border border-edge bg-raised px-3 py-2 text-sm font-semibold text-ink-soft transition-colors enabled:hover:bg-edge enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none"
                >
                  {rangeKeys.length > 0 ? `Marcar ${rangeKeys.length} días` : 'Marcar tramo'}
                </button>
              </div>
            )}
          </fieldset>

          {/* Las etiquetas van pegadas al color porque son lo mismo para quien
              mira: las dos clasifican el día sin escribir nada. La diferencia es
              que el color es uno y estas son varias. */}
          <fieldset className="mt-4">
            <legend className="mb-2 flex w-full items-baseline justify-between text-sm font-medium text-ink-soft">
              <span>Etiquetas</span>
              {tags.length > 0 && (
                <span className="text-xs font-normal text-ink-muted">{tags.length} puestas</span>
              )}
            </legend>
            <TagPicker catalogue={catalogue} value={tags} onChange={setTags} />
          </fieldset>

          <div className="mt-4">
            <label htmlFor={noteId} className="mb-2 block text-sm font-medium text-ink-soft">
              Nota del día
            </label>
            <textarea
              id={noteId}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={4}
              placeholder="Qué pasa este día: reunión, pendiente, idea…"
              className="w-full resize-none rounded-xl border border-edge bg-raised px-4 py-3 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:ring-2 focus:ring-accent/30 focus:outline-none"
            />
          </div>

          <ReminderField dateKey={dateKey} note={note} value={reminders} onChange={setReminders} />

          {/* Repetir va **después** de los recordatorios porque copia lo de
              arriba: primero se compone el día y luego se dice en cuántos más
              tiene que aparecer.

              No se ofrece con la fecha tocada: mudarse y repetirse a la vez no
              tiene una lectura única, y el botón de guardar ya está haciendo otra
              cosa. Tampoco en un día vacío, que no tendría nada que copiar. */}
          {!moves && hasDraftContent && (
            <RepeatField
              dateKey={dateKey}
              value={repeat}
              onChange={setRepeat}
              hasImages={dropsImages(pending)}
            />
          )}

          <div className="mt-4">
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-sm font-medium text-ink-soft">Imagen adjunta</span>
              <span id={imageHelpId} className="text-xs text-ink-muted">
                JPG, PNG o WebP
              </span>
            </div>

            {images.length > 0 && (
              <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {images.map((image, index) => (
                  <li key={image} className="relative">
                    {/* La miniatura abre el visor; la X de quitar es su hermana,
                        no su hija, así que pulsarla nunca lo abre. */}
                    <button
                      ref={(node) => {
                        thumbRefs.current[index] = node;
                      }}
                      type="button"
                      onClick={() => setViewing(index)}
                      aria-label={`Ampliar imagen ${index + 1} de ${images.length}`}
                      className="block w-full cursor-zoom-in rounded-lg focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none"
                    >
                      <img
                        src={srcOf(image, dateKey, index, 'thumb')}
                        alt=""
                        className="aspect-square w-full rounded-lg object-cover ring-1 ring-edge transition hover:brightness-90"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeImage(index)}
                      aria-label={`Quitar imagen ${index + 1}`}
                      title="Quitar imagen"
                      className="absolute top-1 right-1 rounded-full bg-scrim/60 p-1 text-white shadow transition-colors hover:bg-scrim focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                    >
                      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path
                          d="M4 4l8 8M12 4l-8 8"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {missing > 0 && (
              <p
                className={
                  'mb-3 flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs ' +
                  (imagesLost
                    ? 'border-highlight/40 bg-highlight-soft text-highlight'
                    : 'border-edge bg-surface text-ink-muted')
                }
              >
                {imagesLost
                  ? `No se pudieron traer ${missing === 1 ? 'la imagen' : `las ${missing} imágenes`} de tu cuenta. Siguen guardadas; puedes editar el resto del día sin riesgo.`
                  : `Trayendo ${missing === 1 ? 'una imagen' : `${missing} imágenes`} de tu cuenta…`}
              </p>
            )}

            <button
              ref={attachRef}
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={processing || remaining === 0 || !ready}
              aria-describedby={imageHelpId}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-edge bg-surface px-4 py-3 text-sm font-medium text-ink-soft transition-colors hover:border-accent hover:text-accent-ink-strong disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-edge disabled:hover:text-ink-soft focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect
                  x="2"
                  y="3"
                  width="12"
                  height="10"
                  rx="1.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M2.5 11l3.2-3.2a1 1 0 011.4 0L10 10.7l1.3-1.3a1 1 0 011.4 0l.8.8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="10.5" cy="6.5" r="1" fill="currentColor" />
              </svg>
              {!ready
                ? 'Esperando a las imágenes de tu cuenta'
                : processing
                ? 'Procesando imágenes…'
                : remaining === 0
                  ? `Máximo ${MAX_IMAGES_PER_DAY} imágenes`
                  : images.length === 0
                    ? 'Adjuntar imágenes'
                    : 'Añadir más imágenes'}
            </button>

            {images.length > 0 && (
              <p className="mt-2 text-xs text-ink-muted">
                {images.length} de {MAX_IMAGES_PER_DAY}
                {totalBytes > 0 && ` · ${formatBytes(totalBytes)} por subir`}
                {unsaved && ' · sin guardar'}
              </p>
            )}

            {/* El input real queda oculto: el botón lo dispara y el `accept`
                filtra el diálogo, aunque la validación de verdad es prepareImage. */}
            <input
              ref={fileRef}
              type="file"
              accept={IMAGE_ACCEPT}
              multiple
              onChange={pickImages}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
            />

            {imageError && (
              <p role="alert" className="mt-2 text-xs font-medium text-danger">
                {imageError}
              </p>
            )}
          </div>

          {/* La salida hacia la rejilla, para quien edita desde otra página y
              quiere ver el día en su sitio, con el mes alrededor. Secundaria a
              propósito: aquí ya se puede hacer todo, y el enlace se lleva por
              delante lo que no se haya guardado. */}
          {showCalendarLink && (
            <p className="mt-6 text-center">
              <a
                href={dayHref(dateKey)}
                className="rounded text-xs font-medium text-ink-muted underline underline-offset-2 transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              >
                Ver día completo en el calendario
              </a>
            </p>
          )}
        </div>

        {/* En un teléfono, «Guardar» ocupa la fila entera y las otras dos
            comparten la de abajo: apiladas en columna, las tres hacían de la
            botonera fija una tercera parte de la pantalla. */}
        <div className="grid grid-cols-2 gap-2 border-t border-edge px-6 py-4 sm:flex sm:flex-row-reverse">
          <button
            type="button"
            onClick={save}
            disabled={processing || !validDay}
            style={marked ? { backgroundColor: colorVar(color) } : undefined}
            className={
              'col-span-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition sm:flex-1 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none ' +
              (marked ? 'hover:brightness-90' : 'bg-accent hover:bg-accent-strong')
            }
          >
            Guardar
          </button>
          <button
            type="button"
            onClick={() => (inSeries ? setAsking(true) : onClear(dateKey))}
            disabled={!hasStoredData}
            className="rounded-xl border border-danger/40 bg-danger-soft px-4 py-2.5 text-sm font-semibold text-danger transition-colors hover:border-danger-solid hover:bg-danger-solid hover:text-white disabled:cursor-not-allowed disabled:border-edge disabled:bg-surface disabled:text-ink-muted disabled:hover:bg-surface disabled:hover:text-ink-muted focus-visible:ring-2 focus-visible:ring-danger focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <span className="sm:hidden">Eliminar</span>
            <span className="hidden sm:inline">Eliminar nota / desmarcar</span>
          </button>
          <button
            type="button"
            onClick={requestClose}
            className="rounded-xl border border-edge bg-raised px-4 py-2.5 text-sm font-medium text-ink-soft transition-colors hover:bg-surface focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none sm:flex-none"
          >
            Cerrar
          </button>
        </div>
      </div>

      {viewing !== null && images.length > 0 && (
        <DayImageViewer
          dateKey={dateKey}
          images={images}
          start={viewing}
          onClose={(index) => {
            setViewing(null);
            requestAnimationFrame(() => thumbRefs.current[index]?.focus());
          }}
        />
      )}

      {discarding && (
        <DiscardDialog onDiscard={onClose} onClose={() => setDiscarding(false)} />
      )}

      {asking && counts && (
        <SeriesDeleteDialog
          dateKey={dateKey}
          counts={counts}
          onPick={(scope) => {
            setAsking(false);
            onClear(dateKey, scope);
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}
