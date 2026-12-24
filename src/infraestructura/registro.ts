/**
 * Escribe un evento en JSON, fácil de filtrar en CloudWatch. Solo se pasan ids, fechas y conteos:
 * nunca correos, tokens ni la URL del webhook.
 */
export function registrar(
  nivel: 'info' | 'error', evento: string, datos: Record<string, string | number | readonly string[]>,
): void {
  const linea = { nivel, evento, ...datos };
  // Con formato JSON, Lambda convierte el objeto. Un texto quedaría como JSON dentro de JSON.
  console[nivel](process.env['AWS_LAMBDA_LOG_FORMAT'] === 'JSON' ? linea : JSON.stringify(linea));
}
