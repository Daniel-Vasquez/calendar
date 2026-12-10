import { srcOf, thumbSrc } from './image';
import type { CalendarData, DayEntry } from './storage';

/**
 * Un día de la galería: todas sus imágenes juntas.
 *
 * La galería enseñaba una tarjeta por imagen, numeradas `1/2`, `2/2`, y un día
 * con seis adjuntos ocupaba seis casillas seguidas con la misma fecha debajo.
 * Ahora es una tarjeta por día —portada, la primera— y el visor recorre el
 * resto.
 */
export type GalleryDay = {
  /** Clave `YYYY-MM-DD` de la nota; única en la galería. */
  key: string;
  /**
   * Los adjuntos tal y como los guarda el día, en el orden en que se
   * adjuntaron: referencias `cld:…` o, mientras estén sin subir, data URLs.
   * Quien los pinta los pasa por `srcOf` con su posición en esta lista.
   */
  images: string[];
  /** Texto de la nota; vacío si el día solo lleva imágenes. */
  note: string;
};

/** Los días con alguna imagen, en orden cronológico. */
export function collectDays(data: CalendarData): GalleryDay[] {
  // `YYYY-MM-DD` es de ancho fijo: ordenar como texto ya da el orden cronológico.
  return Object.keys(data)
    .sort()
    .flatMap((key) => {
      const { images = [], note } = data[key];
      return images.length ? [{ key, images, note }] : [];
    });
}

/**
 * La vista previa de un día para la rejilla y la agenda, o nada si no la hay.
 *
 * Dos procedencias y un orden claro: si este navegador tiene el adjunto se
 * pinta el suyo —incluida la data URL de uno recién elegido, que aún no existe
 * en ningún otro sitio—, y si no, la miniatura del día, que es lo único que
 * viaja dentro del documento y por eso está siempre, sin esperar a ninguna
 * descarga.
 *
 * Las dos acaban pidiendo la misma derivada de 192, así que un día ya subido
 * enseña exactamente lo mismo lo tenga descargado o no.
 */
export function previewSrc(entry: DayEntry | undefined, key: string): string | undefined {
  const first = entry?.images?.[0];
  if (first) return srcOf(first, key, 0, 'thumb');
  return entry?.thumb ? thumbSrc(key, entry.thumb) : undefined;
}
