import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import NavBar, { type NavUser } from './NavBar';
import { ListSkeleton } from './Skeleton';
import NoticeBar, { useNotice } from './NoticeBar';
import ReminderChip, { BellIcon } from './ReminderChip';
import ReminderModal from './ReminderModal';
import SyncBadge from './SyncBadge';
import { useCalendarStore } from './useCalendarStore';
import { useSettings } from './useSettings';
import { TagBadges } from './TagChips';
import {
  dayHref,
  dayTimeState,
  formatLongDate,
  formatWeekday,
  isCovered,
  MIN_DATE,
  todayKey,
} from '../lib/calendar';
import { colorVar } from '../lib/palette';
import { reminderText, type Reminder } from '../lib/reminder';
import {
  collectReminders,
  countReminders,
  matchesFilter,
  moveReminder,
  REMINDER_LABEL,
  removeReminder,
  remindersOf,
  splitReminders,
  upsertReminder,
  withDone,
  type ReminderFilter,
  type ReminderItem,
} from '../lib/reminders';
import { withTags } from '../lib/storage';
import type { Tag } from '../lib/tags';

/**
 * El orden de los filtros, y con él la puerta de entrada: primero la lista
 * entera y después los dos recortes. Empezar por «Pendientes» escondía de
 * salida lo que ya estaba hecho, y con ello la mitad del sentido de la página
 * —repasar *y* tachar—: había que darse cuenta de que la lista venía filtrada
 * para verlo. Con «Todos» delante no hay nada que descubrir.
 */
const TABS: { id: ReminderFilter; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'pending', label: 'Pendientes' },
  { id: 'done', label: 'Completados' },
];

const CHIP =
  'rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ' +
  'focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 ' +
  'focus-visible:outline-none';

const ROW_ACTION =
  'rounded-lg border border-edge bg-raised px-2.5 py-1 text-xs font-medium text-ink-soft ' +
  'transition-colors hover:bg-edge hover:text-ink ' +
  'focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none';

/**
 * Todos los recordatorios del año en una sola lista.
 *
 * El calendario responde a «¿qué pasa este día?» y la agenda a «¿qué tengo por
 * delante?»; esta página responde a la tercera pregunta, que hasta ahora no
 * tenía dónde hacerse: «¿qué me queda por hacer, y qué ya está?».
 *
 * Escribe en el mismo sitio que el calendario —`useCalendarStore`—, así que
 * marcar algo aquí es marcarlo allí: el día se guarda, se encola y sube a la
 * cuenta por la misma vía que una edición hecha en la rejilla.
 */
export default function RemindersView({ user }: { user: NavUser }) {
  const { notice, announce, dismiss } = useNotice();
  const { data, setData, hydrated, sync, pending, retry } = useCalendarStore(announce);
  // De la paleta esta página no usa los nombres, solo el punto de color de cada
  // tarjeta, que sale de una variable CSS. Aun así el ejemplar tiene que ser
  // este y no otro: ver `useSettings`.
  const { catalogue, settings } = useSettings({ data, setData, announce });

  /** Se entra viéndolo todo; los dos recortes están a un clic. Ver `TABS`. */
  const [filter, setFilter] = useState<ReminderFilter>('all');
  /**
   * Qué hace el modal ahora mismo. Tres estados en uno: `null` cerrado,
   * `{ key: null, id: null }` creando y `{ key: '2026-…', id: '…' }` editando
   * **ese aviso de ese día**. Van juntos porque es un único modal con dos
   * modos, y tenerlos en dos banderas permitiría el estado imposible de crear y
   * editar a la vez.
   *
   * El `id` entra en la tanda 9: la clave del día ya no nombra un recordatorio,
   * porque puede haber cuatro.
   */
  const [editor, setEditor] = useState<{ key: string | null; id: string | null } | null>(null);
  /** Botón que abrió el modal: a él vuelve el foco al cerrarse. */
  const triggerRef = useRef<HTMLElement | null>(null);

  /**
   * El reloj de la página.
   *
   * Se guarda en el estado en vez de leerse al pintar por dos razones: el
   * primer render tiene que coincidir con el HTML del servidor —que no tiene
   * reloj—, y una lista que se deja abierta toda la mañana debe ir moviendo a
   * «pasados» lo que vaya venciendo sin que haya que recargarla.
   */
  const [clock, setClock] = useState({ now: 0, today: '' });

  useEffect(() => {
    function refresh() {
      setClock({ now: Date.now(), today: todayKey() });
    }
    function onVisible() {
      if (document.visibilityState === 'visible') refresh();
    }

    refresh();
    // Cada minuto basta: la hora de un aviso no tiene segundos.
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const items = useMemo(() => collectReminders(data, clock.now), [data, clock.now]);
  const counts = useMemo(() => countReminders(items), [items]);
  const visible = useMemo(
    () => items.filter((item) => matchesFilter(item, filter)),
    [items, filter],
  );
  const { upcoming, past } = useMemo(
    () => splitReminders(visible, clock.now),
    [visible, clock.now],
  );

  // Si el aviso que se está editando se va desde otra pestaña, el modal se
  // cierra solo en vez de quedarse editando algo que ya no existe. Se vigila
  // **ese** aviso y no su día: el día puede seguir ahí con los otros tres.
  // Creando no hay nada que vigilar: todavía no existe por definición.
  const editingKey = editor?.key ?? null;
  const editingId = editor?.id ?? null;
  const editingReminder =
    editingKey && editingId
      ? data[editingKey]?.reminders?.find((reminder) => reminder.id === editingId)
      : undefined;
  useEffect(() => {
    if (editingKey && !editingReminder) setEditor(null);
  }, [editingKey, editingReminder]);

  const handleToggle = useCallback(
    (key: string, id: string, done: boolean) => {
      setData((current) => withDone(current, key, id, done));
      dismiss();
    },
    [setData, dismiss],
  );

  const handleDelete = useCallback(
    (key: string, id: string) => {
      const snapshot = data;
      // La hora se lee antes de borrar, que es la única forma de poder nombrar
      // en el aviso cuál de los del día se ha ido.
      const hora = data[key]?.reminders?.find((reminder) => reminder.id === id)?.time;
      setData((current) => removeReminder(current, key, id));
      setEditor(null);
      announce(
        hora
          ? `Se borró el recordatorio de las ${hora} del ${formatLongDate(key)}.`
          : `Se borró el recordatorio del ${formatLongDate(key)}.`,
        () => setData(snapshot),
      );
    },
    [data, setData, announce],
  );

  /**
   * Guarda lo que salga del modal, venga de crear o de editar. La instantánea va
   * siempre: editar sustituye el texto y la hora anteriores, y mover saca el
   * aviso de un día para meterlo en otro. En los dos casos hay algo que deshacer.
   *
   * Lo que **ya no** puede pasar es pisar el aviso del día de destino: desde la
   * tanda 9 se suma a su lista, así que sobra el caso que había para avisarlo.
   */
  const handleSaveEditor = useCallback(
    (from: string | null, to: string, reminder: Reminder, tags: string[]) => {
      const snapshot = data;
      setData((current) => {
        const next =
          from === null
            ? upsertReminder(current, to, reminder)
            : moveReminder(current, from, to, reminder);
        // Las etiquetas son del día de destino, así que se escriben después de
        // mover: antes, `moveReminder` las dejaría en el día que se abandona.
        return withTags(next, to, tags);
      });
      setEditor(null);

      const cuando = formatLongDate(to);
      announce(
        from === null
          ? `Se creó el recordatorio del ${cuando}.`
          : from === to
            ? `Se guardó el recordatorio del ${cuando}.`
            : `El recordatorio se movió al ${cuando}.`,
        () => setData(snapshot),
      );
    },
    [data, setData, announce],
  );

  const countOf = useCallback((key: string) => remindersOf(data, key).length, [data]);
  const noteOf = useCallback((key: string) => data[key]?.note ?? '', [data]);
  const tagsOf = useCallback((key: string) => data[key]?.tags ?? [], [data]);

  /** Día que se propone al crear: hoy, o el primero que cubre el calendario. */
  const defaultKey = clock.today && isCovered(clock.today) ? clock.today : MIN_DATE;

  function openEditor(
    key: string | null,
    id: string | null,
    event: React.MouseEvent<HTMLElement>,
  ) {
    triggerRef.current = event.currentTarget;
    setEditor({ key, id });
  }

  const row = (item: ReminderItem) => (
    // La clave es el día **y** el aviso: un día puede poner cuatro tarjetas en
    // esta lista, y con la fecha sola React las vería como una sola repetida.
    <ReminderCard
      key={`${item.key}:${item.reminder.id}`}
      item={item}
      catalogue={catalogue}
      now={clock.now}
      today={clock.today}
      onToggle={handleToggle}
      onEdit={openEditor}
      onDelete={handleDelete}
    />
  );

  return (
    <>
      <NavBar current="reminders" user={user} settings={settings} />

      <main className="mx-auto w-full max-w-5xl px-4 pt-8 pb-10 sm:px-6">
        <header className="mb-8">
          <div className="flex flex-wrap items-end justify-between gap-4 sm:gap-6">
            <div>
              <p className="text-xs font-semibold tracking-[0.18em] text-highlight uppercase">
                Avisos programados
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                Recordatorios
              </h1>
              <p className="mt-2 text-sm text-ink-soft">
                {/* El recuento espera a la hidratación: en el servidor siempre sería cero. */}
                {!hydrated
                  ? 'Los recordatorios que pongas en tus días aparecen aquí.'
                  : counts.all === 0
                    ? 'Los recordatorios que pongas en tus días aparecen aquí.'
                    : counts.pending > 0
                      ? `${counts.pending} sin hacer de ${counts.all} en total.`
                      : `Los ${counts.all} están hechos.`}
              </p>
            </div>

            {/* En un teléfono estos dos caen bajo el título, no a su lado. */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <SyncBadge state={sync} pending={pending} onRetry={retry} />
              <button
                type="button"
                onClick={(event) => openEditor(null, null, event)}
                className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-strong focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none sm:px-4 sm:py-2.5"
              >
                Nuevo<span className="hidden sm:inline"> recordatorio</span>
              </button>
            </div>
          </div>
        </header>

        {/* Hasta hidratar no se sabe si hay avisos: mejor su silueta que un
            estado vacío que desaparece al instante. */}
        {!hydrated ? (
          <ListSkeleton />
        ) : counts.all === 0 ? (
          <EmptyState onCreate={openEditor} />
        ) : (
          <>
            <div
              role="group"
              aria-label="Filtrar recordatorios"
              className="mb-6 flex flex-wrap items-center gap-2"
            >
              {TABS.map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(tab.id)}
                    className={
                      CHIP +
                      (active
                        ? ' border-ink bg-ink text-canvas'
                        : ' border-edge bg-raised text-ink-soft hover:bg-edge')
                    }
                  >
                    {tab.label}
                    <span
                      className={
                        'ml-2 tabular-nums ' + (active ? 'text-canvas/70' : 'text-ink-muted')
                      }
                    >
                      {counts[tab.id]}
                    </span>
                  </button>
                );
              })}
            </div>

            {visible.length === 0 ? (
              // Con «Todos» esto no se alcanza —si no hubiera ninguno, arriba
              // habría ganado el estado vacío—, pero el texto se elige por el
              // filtro que hay y no por descarte: así ninguno de los tres puede
              // acabar leyendo el mensaje de otro.
              <p className="rounded-2xl border border-dashed border-edge bg-surface py-12 text-center text-sm text-ink-muted">
                {filter === 'done'
                  ? 'Todavía no has dado ninguno por hecho.'
                  : filter === 'pending'
                    ? 'No queda ninguno pendiente. Están todos hechos.'
                    : 'No hay ninguno que enseñar.'}
              </p>
            ) : (
              <div className="space-y-8">
                {upcoming.length > 0 && (
                  <section aria-labelledby="proximos">
                    <SectionTitle id="proximos" count={upcoming.length}>
                      Próximos
                    </SectionTitle>
                    <ul className="space-y-3">{upcoming.map(row)}</ul>
                  </section>
                )}

                {past.length > 0 && (
                  <section aria-labelledby="pasados">
                    <SectionTitle id="pasados" count={past.length}>
                      Ya pasaron
                    </SectionTitle>
                    <ul className="space-y-3">{past.map(row)}</ul>
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </main>

      <NoticeBar notice={notice} onDismiss={dismiss} />

      {editor && (editor.key === null || editingReminder) && (
        <ReminderModal
          dateKey={editor.key}
          reminder={editingReminder}
          defaultKey={defaultKey}
          noteOf={noteOf}
          countOf={countOf}
          catalogue={catalogue}
          tagsOf={tagsOf}
          triggerRef={triggerRef}
          onSave={handleSaveEditor}
          onDelete={handleDelete}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  );
}

function SectionTitle({
  id,
  count,
  children,
}: {
  id: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <h2 id={id} className="mb-3 flex items-baseline gap-2 text-sm font-semibold tracking-tight text-ink">
      {children}
      <span className="text-xs font-medium text-ink-muted tabular-nums">{count}</span>
    </h2>
  );
}

/**
 * Una tarjeta por recordatorio: cuándo, qué, en qué punto está y qué se puede
 * hacer con él. La casilla no abre nada —marcar algo como hecho es un clic y
 * no debería costar dos—, y el resto son acciones explícitas.
 *
 * **Solo la primera tarjeta de cada día enseña la fecha.** Desde la tanda 9 un
 * día puede poner cuatro seguidas, y repetir «miércoles 14 de marzo» cuatro
 * veces convierte la lista en ruido: lo que distingue a esas cuatro es la hora,
 * que ya va en el chip. Quien lee con lector de pantalla la recibe igual, en el
 * texto oculto — ahí no hay nada que ahorrar.
 */
function ReminderCard({
  item,
  catalogue,
  now,
  today,
  onToggle,
  onEdit,
  onDelete,
}: {
  item: ReminderItem;
  catalogue: Tag[];
  now: number;
  today: string;
  onToggle: (key: string, id: string, done: boolean) => void;
  onEdit: (key: string, id: string, event: React.MouseEvent<HTMLElement>) => void;
  onDelete: (key: string, id: string) => void;
}) {
  const { key, reminder, note, done, state, first } = item;
  const text = reminderText(reminder, note);
  /** Sin texto propio, lo que se manda es la nota: conviene decirlo. */
  const fromNote = !reminder.text?.trim();
  const timeState = dayTimeState(key, today);

  return (
    <li
      className={
        'rounded-2xl border border-edge bg-surface p-4 shadow-sm transition-opacity ' +
        (done ? 'opacity-70 hover:opacity-100' : '')
      }
    >
      <div className="flex items-start gap-3">
        <label className="mt-0.5 flex cursor-pointer items-center">
          <input
            type="checkbox"
            checked={done}
            onChange={(event) => onToggle(key, reminder.id, event.target.checked)}
            aria-label={`Dar por hecho: ${text}`}
            className="peer sr-only"
          />
          {/* El visto se oculta con `text-transparent` y no pintándolo del
              color del fondo: en claro coincidían y parecía lo mismo, pero en
              oscuro un visto blanco sobre la casilla apagada se vería siempre,
              y todo saldría marcado. */}
          <span className="flex h-5 w-5 items-center justify-center rounded-md border border-edge bg-raised text-transparent transition-colors peer-checked:border-accent peer-checked:bg-accent peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path
                d="M2.5 6.3l2.4 2.4L9.6 4"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </label>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <ReminderChip reminder={reminder} now={now} />
            {first ? (
              <span className="text-sm font-semibold text-ink">
                {formatWeekday(key)} {formatLongDate(key)}
              </span>
            ) : (
              <span className="text-sm font-medium text-ink-muted">
                <span className="sr-only">
                  {formatWeekday(key)} {formatLongDate(key)},{' '}
                </span>
                el mismo día
              </span>
            )}
            {first && timeState === 'today' && (
              <span className="rounded-full bg-today/10 px-2 py-0.5 text-[11px] font-semibold text-today-ink">
                Hoy
              </span>
            )}
            {item.marked && (
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: colorVar(item.color) }}
              />
            )}
            {/* Lo que ya no va a pasar se dice con palabras, no solo con el
                color del chip: «se pasó» y «enviado» no se adivinan. */}
            {(state === 'missed' || state === 'sent') && (
              <span className="text-[11px] font-medium text-ink-muted">
                {REMINDER_LABEL[state]}
              </span>
            )}
          </div>

          <p
            className={
              'mt-1 text-sm ' + (done ? 'text-ink-muted line-through' : 'text-ink-soft')
            }
          >
            {text}
          </p>
          {fromNote && (
            <p className="mt-0.5 text-xs text-ink-muted italic">Texto tomado de la nota del día</p>
          )}

          <TagBadges catalogue={catalogue} tags={item.tags} className="mt-2" />

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={(event) => onEdit(key, reminder.id, event)}
              className={ROW_ACTION}
            >
              Editar
            </button>
            <a href={dayHref(key)} className={ROW_ACTION + ' inline-block'}>
              Ver en el calendario
            </a>
            <button
              type="button"
              onClick={() => onDelete(key, reminder.id)}
              className={ROW_ACTION + ' hover:bg-danger-soft hover:text-danger'}
            >
              Eliminar
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}

/** Sin recordatorios todavía: explica qué son y ofrece las dos formas de poner uno. */
function EmptyState({
  onCreate,
}: {
  onCreate: (key: null, id: null, event: React.MouseEvent<HTMLElement>) => void;
}) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-edge bg-surface px-6 py-16 text-center">
      <span className="text-ink-muted">
        <BellIcon size={64} />
      </span>
      <h2 className="mt-5 text-lg font-semibold text-ink">Todavía no hay recordatorios</h2>
      <p className="mt-2 max-w-sm text-sm text-ink-soft">
        Un recordatorio es una hora de un día y un aviso que llega por Telegram. Un mismo día puede
        llevar varios, cada uno a su hora. Puedes crear uno aquí mismo, o añadirlo desde cualquier
        día del calendario: acaben donde acaben, se reúnen todos en esta lista para repasarlos y
        tacharlos.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={(event) => onCreate(null, null, event)}
          className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-strong focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          Crear el primero
        </button>
        <a
          href="/"
          className="rounded-xl border border-edge bg-raised px-4 py-2.5 text-sm font-semibold text-ink-soft transition-colors hover:bg-edge hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          Ir al calendario
        </a>
      </div>
    </div>
  );
}
