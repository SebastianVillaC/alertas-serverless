import type { Fecha } from './fecha';

export type Canal = 'webhook' | 'correo';

/** Identifica un aviso: a lo sumo uno por tarea, regla, fecha y canal. */
export interface ClaveEnvio {
  readonly tareaId: string;
  readonly reglaId: string;
  readonly fechaAviso: Fecha;
  readonly canal: Canal;
}

export interface Envio extends ClaveEnvio {
  readonly estado: 'en_proceso' | 'enviado' | 'fallido';
  readonly intentos: number;
  readonly ultimoError: string | null;
}

/** Texto estable de la clave; viaja en el encabezado `Idempotency-Key`. */
export function claveDeIdempotencia(clave: ClaveEnvio): string {
  return [clave.tareaId, clave.fechaAviso, clave.reglaId, clave.canal].join('#');
}
