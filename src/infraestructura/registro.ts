/**
 * Escribe una línea JSON por evento, fácil de filtrar en CloudWatch. Solo se pasan ids, fechas y
 * conteos: nunca correos, tokens ni la URL del webhook.
 */
export function registrar(
  nivel: 'info' | 'error', evento: string, datos: Record<string, string | number | readonly string[]>,
): void {
  console[nivel](JSON.stringify({ nivel, evento, ...datos }));
}
