import { ErrorDeValidacion } from './errores';

declare const marca: unique symbol;

/** Fecha sin hora, `AAAA-MM-DD`. Solo se obtiene con `crearFecha`, así que siempre es válida. */
export type Fecha = string & { readonly [marca]: 'Fecha' };

const MS_POR_DIA = 86_400_000;

const aMedianocheUtc = (valor: string): number => Date.parse(`${valor}T00:00:00Z`);

export function crearFecha(valor: string, campo = 'fecha'): Fecha {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? aMedianocheUtc(valor) : NaN;
  // La ida y vuelta descarta días que no existen, como el 30 de febrero.
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== valor) {
    throw new ErrorDeValidacion(campo, `"${valor}" no es una fecha AAAA-MM-DD válida`);
  }
  return valor as Fecha;
}

/** Días de `desde` a `hasta`; negativo si `hasta` es anterior. En UTC todos los días duran 24 horas. */
export function diasEntre(desde: Fecha, hasta: Fecha): number {
  return (aMedianocheUtc(hasta) - aMedianocheUtc(desde)) / MS_POR_DIA;
}
