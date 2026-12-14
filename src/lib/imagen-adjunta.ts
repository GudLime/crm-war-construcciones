/**
 * 042 — Qué imagen acepta el compositor cuando llega del portapapeles (y, 043,
 * de un arrastre): una sola, JPEG/PNG/WebP, hasta 5 MB. Son los límites de
 * imagen de la Cloud API, los mismos que `MEDIA_LIMITS.image` del servidor
 * (una prueba los ata); aquí se adelantan para no subir algo que se va a
 * rechazar ni pisar el adjunto que ya estaba.
 */
export const IMAGEN_ADJUNTA = {
  maxBytes: 5 * 1024 * 1024,
  mimes: /^image\/(jpeg|png|webp)$/,
} as const;

export type OrigenImagen = "paste" | "drop";

/** El archivo si sirve, o el motivo en palabras del operador. */
export function validarImagenAdjunta(
  files: readonly File[],
  origen: OrigenImagen
): { ok: true; file: File } | { ok: false; error: string } {
  const verbo = origen === "paste" ? "Pega" : "Arrastra";
  if (files.length !== 1) return { ok: false, error: `${verbo} una imagen a la vez.` };
  const file = files[0]!;
  if (!IMAGEN_ADJUNTA.mimes.test(file.type)) {
    return { ok: false, error: `${verbo} una imagen JPEG, PNG o WebP.` };
  }
  if (file.size > IMAGEN_ADJUNTA.maxBytes) {
    return { ok: false, error: "La imagen pasa del límite de 5 MB de WhatsApp." };
  }
  return { ok: true, file };
}

/** v12 — Un PDF soltado sobre el chat (límite de documentos de la Cloud API). */
export const PDF_ADJUNTO = {
  maxBytes: 100 * 1024 * 1024,
  mimes: /^application\/pdf$/,
} as const;

/**
 * v12 — Lo que se suelta sobre el chat: una imagen (como 043) o un PDF. Queda
 * listo para mandar, igual que si se eligiera con el clip.
 */
export function validarArchivoSoltado(files: readonly File[]): { ok: true; file: File } | { ok: false; error: string } {
  const unico = files.length === 1 ? files[0]! : null;
  const esPdf = Boolean(unico && (PDF_ADJUNTO.mimes.test(unico.type) || /\.pdf$/i.test(unico.name)));
  if (!esPdf) {
    if (!unico) return { ok: false, error: "Arrastrá un archivo a la vez." };
    // Una imagen pasa por las reglas de siempre (tipo y 5 MB).
    if (unico.type.startsWith("image/")) return validarImagenAdjunta(files, "drop");
    return { ok: false, error: "Arrastrá una imagen (JPEG, PNG o WebP) o un PDF." };
  }
  if (unico!.size > PDF_ADJUNTO.maxBytes) return { ok: false, error: "El PDF pasa del límite de 100 MB de WhatsApp." };
  // Algunos sistemas no le ponen tipo: sin tipo, WhatsApp no lo acepta.
  const file = unico!.type ? unico! : new File([unico!], unico!.name, { type: "application/pdf" });
  return { ok: true, file };
}
