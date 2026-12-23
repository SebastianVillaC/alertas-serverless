import type { Reloj } from '../aplicacion/puertos';
import { crearFecha, type Fecha } from '../dominio/fecha';

// 'en-CA' escribe la fecha como AAAA-MM-DD.
const FORMATO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', dateStyle: 'short' });

export class RelojDelSistema implements Reloj {
  ahora(): Date {
    return new Date();
  }

  /** Lambda corre en UTC: a las 20:00 de Bogotá, allí ya es el día siguiente. */
  hoy(): Fecha {
    return crearFecha(FORMATO.format(this.ahora()));
  }
}
