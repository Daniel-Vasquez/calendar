import { colorVar } from '../lib/palette';
import type { DayTimeState } from '../lib/calendar';
import { imageCount, type DayEntry } from '../lib/storage';
import { previewSrc } from '../lib/gallery';
import { BellIcon } from './ReminderChip';
import RepeatIcon from './RepeatIcon';

type Props = {
  day: number;
  isWeekend: boolean;
  entry?: DayEntry;
  timeState: DayTimeState;
  /** Clave `YYYY-MM-DD`; queda en el DOM para localizar la casilla al navegar. */
  dateKey: string;
  label: string;
  /** Encabezado del popover de nota; `label` añade además el estado temporal. */
  dateLabel: string;
  /** 0 = lunes … 6 = domingo. Decide hacia dónde se ancla el popover. */
  weekday: number;
  /** 0 en la única casilla tabulable del mes, -1 en el resto (ver MonthCard). */
  tabIndex: number;
  /** `extend` avisa de que el clic traía Shift: marcar rango, no abrir el día. */
  onSelect: (extend: boolean) => void;
};

/**
 * Rótulo de cada apartado del popover: el icono, y al lado una palabra que
 * dice de qué se está hablando.
 *
 * Existe porque el popover pasó a enseñar **dos cosas distintas**. Con una sola
 * bastaba el contenido: una hora suelta arriba solo podía ser un aviso. Con las
 * dos apiladas, «09:00» sobre un párrafo es ambiguo hasta que algo dice cuál es
 * cuál, y el icono solo no basta — una campana de diez píxeles se reconoce si
 * ya sabes lo que buscas.
 */
function SectionLabel({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-ink-muted uppercase">
      <span className="shrink-0">{icon}</span>
      {children}
    </p>
  );
}

/** Hoja con un renglón: el mismo trazo que el resto de iconos del proyecto. */
function NoteIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M4 2h5l3 3v9H4V2z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M9 2v3h3M6 9h4M6 11.5h2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const BASE =
  'relative flex aspect-square w-full items-center justify-center rounded-lg text-sm font-semibold ' +
  'pressable outline-none focus-visible:ring-2 focus-visible:ring-accent ' +
  'focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

/**
 * Aparición compartida por la tarjeta de la nota y su punta: crece un poco
 * desde la casilla mientras entra en opacidad.
 *
 * `pointer-events-none` es imprescindible: la tarjeta se dibuja justo encima
 * de la fila superior, así que sin él robaría el cursor a la casilla que la
 * abre y el hover parpadearía al alternar entre ambas.
 */
const REVEAL =
  'pointer-events-none scale-95 opacity-0 transition duration-150 ease-out ' +
  'group-hover:scale-100 group-hover:opacity-100 ' +
  'group-has-[:focus-visible]:scale-100 group-has-[:focus-visible]:opacity-100 ' +
  'motion-reduce:transition-none';

/**
 * El popover mide bastante más que una casilla: en las columnas de los
 * extremos se ancla por su borde —y escala desde esa misma esquina— para no
 * desbordar la tarjeta del mes ni el ancho de la pantalla.
 */
function popoverAlign(weekday: number): string {
  if (weekday <= 1) return 'left-0 origin-bottom-left';
  if (weekday >= 5) return 'right-0 origin-bottom-right';
  return 'left-1/2 -translate-x-1/2 origin-bottom';
}

/**
 * Resuelve el aspecto de una celda según su posición en el tiempo.
 *
 * El día actual tiene prioridad visual sobre el color guardado: se pinta con
 * su anillo distintivo aunque esté marcado —el color sigue intacto en
 * localStorage— y lo recupera solo al pasar a día pasado.
 */
function getDayStyles(
  timeState: DayTimeState,
  marked: boolean,
  isWeekend: boolean,
  color?: string,
) {
  const isToday = timeState === 'today';
  const past = timeState === 'past';
  const showColor = marked && !isToday;

  const tone = isToday
    ? // El violeta está reservado a hoy, así que basta el relleno para
      // reconocerlo; el anillo del mismo tono lo separa de sus vecinos.
      'bg-today text-white shadow-sm ring-2 ring-today ring-offset-2 ring-offset-surface hover:brightness-110'
    : showColor
      ? 'text-white shadow-sm hover:brightness-90'
      : isWeekend
        ? `${past ? 'bg-raised/20' : 'bg-raised/40'} font-medium text-ink-muted hover:bg-edge`
        : `${past ? 'bg-raised/60 text-ink-muted' : 'bg-raised text-ink-soft'} font-medium hover:bg-edge`;

  // El tiempo transcurrido se dice con el tono, no con la opacidad de la
  // casilla entera. Aquella lo apagaba todo a la vez: el número de un fin de
  // semana pasado quedaba casi invisible, y la campana y el punto de nota
  // —que siguen importando— se desvanecían con él. Un día marcado conserva su
  // luminosidad, y con ella el contraste del número blanco: solo pierde color.
  const fade = past && showColor ? 'saturate-50 hover:saturate-100' : '';

  return {
    // El color marcado es dinámico por día, así que va como estilo en línea:
    // Tailwind no puede generar utilidades para valores decididos en runtime.
    // Y no es el hexadecimal sino su variable, para que retocar la categoría en
    // Ajustes repinte el año sin que a esta casilla llegue prop alguna.
    className: `${BASE} ${tone} ${fade}`.trimEnd(),
    style: showColor ? { backgroundColor: colorVar(color) } : undefined,
    // Fondo oscuro (violeta de hoy o color marcado): el texto va en blanco y
    // los puntos necesitan aro para no fundirse con él.
    solid: showColor || isToday,
  };
}

export default function DayCell({
  day,
  isWeekend,
  entry,
  timeState,
  dateKey,
  label,
  dateLabel,
  weekday,
  tabIndex,
  onSelect,
}: Props) {
  const marked = entry?.marked ?? false;
  const note = entry?.note ?? '';
  // La cuenta llega con el día; las imágenes en sí puede que aún no estén
  // descargadas en este navegador, así que no sirven para contar.
  const total = imageCount(entry);
  // Ya vienen ordenados por hora: el primero es el más próximo del día, y es el
  // único cuya hora cabe en una casilla de 40 píxeles.
  const reminders = entry?.reminders ?? [];
  const next = reminders[0];
  /** ¿Pertenece a una serie? Es lo que distingue una copia de un día suelto. */
  const repeats = Boolean(entry?.series);
  // Una imagen sin texto también es una nota, y una hora sola también:
  // cualquiera de las tres enciende el punto y el popover.
  const hasNote = Boolean(note || total || reminders.length);
  /** ¿Hay algo que enseñar bajo el rótulo «Nota»? El texto, o un adjunto. */
  const hasNoteSection = Boolean(note) || total > 0;
  // La vista previa sale siempre del mismo sitio: el adjunto de aquí si lo
  // hay, y si no la miniatura que viaja con el día. Ver `previewSrc`.
  const preview = previewSrc(entry, dateKey);
  const isToday = timeState === 'today';

  const { className, style, solid } = getDayStyles(timeState, marked, isWeekend, entry?.color);

  // El popover vive fuera del botón: los días pasados marcados pierden color
  // con un filtro, y anidado lo heredaría.
  return (
    <div role="gridcell" className="group relative">
      <button
        type="button"
        onClick={(event) => onSelect(event.shiftKey)}
        data-date={dateKey}
        tabIndex={tabIndex}
        aria-haspopup="dialog"
        aria-current={isToday ? 'date' : undefined}
        className={className}
        style={style}
      >
        {/* El nombre del botón es su contenido, no un `aria-label`: un
            `aria-label` lo sustituiría entero y se tragaría los avisos y la
            repetición que se dicen más abajo en texto oculto. Por eso el número
            visible se calla —ya va dentro de `label`— y `label` abre la frase.

            Sin `aria-pressed`: pulsar no conmuta nada, abre el modal del día.
            Si está marcado, y en qué color, lo dice `label`. */}
        <span className="sr-only">{label}</span>
        <span aria-hidden="true" className={hasNote ? '-translate-y-0.5' : undefined}>
          {day}
        </span>

        {/* Hoy oculta su color de fondo: este punto recuerda que sigue guardado. */}
        {isToday && marked && (
          <span
            aria-hidden="true"
            className="absolute top-1 left-1 h-1.5 w-1.5 rounded-full ring-1 ring-white"
            style={{ backgroundColor: colorVar(entry?.color) }}
          />
        )}

        {/* La campana vive arriba a la derecha, lejos del punto del día
            marcado: las dos cosas pueden coincidir en la misma casilla.

            Aquí **se resume**, y es el único sitio de la aplicación donde se
            hace: la casilla mide cuarenta píxeles, así que se enseña una
            campana y, con más de un aviso, cuántos hay. Las horas se leen en el
            popover o en el modal.

            El icono es decorativo, así que lo que hay se dice aparte: `label`
            lo compone MonthCard y no sabe nada de los recordatorios. Ahí sí
            van todas las horas — en el texto oculto no hay sitio que
            ahorrar. */}
        {(note || total > 0) && <span className="sr-only">, con nota</span>}
        {repeats && <span className="sr-only">, se repite</span>}
        {next && (
          <span className="sr-only">
            {reminders.length === 1
              ? `, aviso a las ${next.time}`
              : `, ${reminders.length} avisos: a las ${reminders.map((item) => item.time).join(', ')}`}
          </span>
        )}
        {next && (
          <span
            aria-hidden="true"
            className={
              'absolute top-1 right-1 flex items-center gap-px ' +
              (solid ? 'text-white' : 'text-ink-muted')
            }
          >
            <svg width="10" height="10" viewBox="0 0 16 16" fill="none">
              <path
                d="M8 2a4 4 0 00-4 4v2.6L2.8 11h10.4L12 8.6V6a4 4 0 00-4-4z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <path
                d="M6.4 13a1.7 1.7 0 003.2 0"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            {reminders.length > 1 && (
              <span className="text-[9px] leading-none font-bold tabular-nums">
                {reminders.length}
              </span>
            )}
          </span>
        )}

        {/* La marca de repetición va abajo a la izquierda, en la esquina que
            quedaba libre: arriba a la derecha está la campana y abajo en medio
            el punto de la nota. Se apaga un poco —`opacity`— porque en una
            serie diaria sale en trescientas casillas seguidas y a plena tinta
            convertiría el mes en un enrejado. */}
        {repeats && (
          <span
            aria-hidden="true"
            className={
              'absolute bottom-1 left-1 ' +
              (solid ? 'text-white/80' : 'text-ink-muted/80')
            }
          >
            <RepeatIcon size={9} strokeWidth={2} />
          </span>
        )}

        {hasNote && (
          <span
            aria-hidden="true"
            className={
              'absolute bottom-1.5 h-1.5 w-1.5 rounded-full bg-highlight ' +
              // Sobre un día coloreado el ámbar puede fundirse con el fondo:
              // el aro blanco lo mantiene visible sea cual sea el color.
              (solid ? 'ring-2 ring-white' : '')
            }
          />
        )}
      </button>

      {/* La nota completa se lee en el modal; esta vista previa es decorativa
          y el lector de pantalla ya recibe el día por el `aria-label`.

          Enseña **lo que haya**: solo la nota, solo los avisos, o los dos
          apilados y separados por una línea. Cada apartado va rotulado, porque
          con los dos juntos el contenido ya no dice por sí solo cuál es cuál.

          El ancho es fijo —una casilla mide cuarenta píxeles y esto mide
          doscientos veinticuatro— con un tope de pantalla detrás: en un móvil
          estrecho, la columna del lunes anclada a la izquierda se saldría. */}
      {hasNote && (
        <>
          <div
            aria-hidden="true"
            className={`${REVEAL} absolute bottom-full z-30 mb-2 w-56 max-w-[calc(100vw-2rem)] ${popoverAlign(weekday)}`}
          >
            <div className="space-y-2 rounded-xl border border-edge bg-raised p-3 text-left shadow-lg">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-ink-muted uppercase">
                {dateLabel}
                {repeats && (
                  <span className="flex items-center gap-1 normal-case">
                    <RepeatIcon size={9} />
                    Se repite
                  </span>
                )}
              </p>

              {/* Los avisos van primero: tienen hora, y lo que tiene hora es lo
                  que se mira con prisa. */}
              {next && (
                <section>
                  <SectionLabel icon={<BellIcon />}>
                    {reminders.length === 1 ? 'Recordatorio' : `Recordatorios · ${reminders.length}`}
                  </SectionLabel>
                  <ul className="mt-1 space-y-0.5">
                    {/* Tres caben en el ancho del popover; lo que pase de ahí se
                        cuenta, que para eso está el modal del día. */}
                    {reminders.slice(0, 3).map((item) => (
                      <li key={item.id} className="flex items-baseline gap-1.5 text-xs">
                        <span className="shrink-0 font-semibold text-accent-ink-strong tabular-nums">
                          {item.time}
                        </span>
                        {/* El texto propio si lo hay. Si no, no se compone con
                            la nota —que es lo que haría `reminderText`— porque
                            la nota está aquí mismo, debajo, y repetirla sería
                            gastar dos renglones en decir lo mismo. */}
                        {item.text && (
                          <span className="min-w-0 truncate text-ink-soft">{item.text}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {reminders.length > 3 && (
                    <p className="mt-0.5 text-[10px] font-medium text-ink-muted">
                      +{reminders.length - 3} más
                    </p>
                  )}
                </section>
              )}

              {/* Y la nota debajo, con su adjunto. La línea solo aparece cuando
                  hay algo encima de lo que separarla. */}
              {hasNoteSection && (
                <section className={next ? 'border-t border-edge pt-2' : undefined}>
                  <SectionLabel icon={<NoteIcon />}>Nota</SectionLabel>

                  {/* Solo asoma la primera imagen; el resto se cuenta encima. */}
                  {total > 0 && preview && (
                    <span className="relative mt-1 block">
                      <img src={preview} alt="" className="h-24 w-full rounded-lg object-cover" />
                      {total > 1 && (
                        <span className="absolute right-1.5 bottom-1.5 rounded-md bg-scrim/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          +{total - 1}
                        </span>
                      )}
                    </span>
                  )}

                  {note ? (
                    <p className="mt-1 line-clamp-3 text-xs leading-relaxed whitespace-pre-line break-words text-ink-soft">
                      {note}
                    </p>
                  ) : (
                    // Queda el día que solo tiene adjuntos y este navegador aún
                    // no los ha descargado: sin esto el apartado sería un rótulo
                    // con nada debajo.
                    !preview && (
                      <p className="mt-1 text-xs text-ink-muted italic">
                        {total === 1 ? 'Una imagen adjunta' : `${total} imágenes adjuntas`}
                      </p>
                    )
                  )}
                </section>
              )}
            </div>
          </div>

          {/* Punta hacia la casilla. Va por encima de la tarjeta para tapar con
              su relleno blanco el tramo de borde que cruza y dejar una muesca
              limpia; el giro conserva el origen central para no descolocarse. */}
          <span
            aria-hidden="true"
            className={`${REVEAL} absolute bottom-full left-1/2 z-40 mb-1 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-r border-b border-edge bg-raised`}
          />
        </>
      )}
    </div>
  );
}
