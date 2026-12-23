import type { Canal, ClaveEnvio, Envio } from '../dominio/envio';
import type { Fecha } from '../dominio/fecha';
import type { Regla } from '../dominio/regla';
import type { Tarea } from '../dominio/tarea';

export interface Pagina<T> {
  readonly elementos: readonly T[];
  /** Se pasa tal cual para pedir la página siguiente; `null` si no hay más. */
  readonly cursor: string | null;
}

export interface RepositorioTareas {
  crear(tarea: Tarea): Promise<void>;
  /** Guarda con la versión siguiente. Lanza `ConflictoDeVersion` si la tarea cambió desde que se leyó. */
  actualizar(tarea: Tarea): Promise<Tarea>;
  buscar(id: string): Promise<Tarea | null>;
  listar(estado: Tarea['estado'], cursor?: string): Promise<Pagina<Tarea>>;
  /** Recorre todas las pendientes; el adaptador pide las páginas a medida que se consumen. */
  pendientes(): AsyncIterable<Tarea>;
}

export interface RepositorioReglas {
  crear(regla: Regla): Promise<void>;
  /** Igual que en las tareas: exige la versión leída y guarda la siguiente. */
  actualizar(regla: Regla): Promise<Regla>;
  buscar(id: string): Promise<Regla | null>;
  listar(cursor?: string): Promise<Pagina<Regla>>;
}

export type ResultadoReserva =
  | { readonly tipo: 'reservado'; readonly envio: Envio }
  | { readonly tipo: 'ya_enviado' }
  | { readonly tipo: 'en_proceso' };

export interface RepositorioEnvios {
  /**
   * Toma el envío de forma atómica: entre varias llamadas simultáneas, solo una lo reserva.
   * Se puede tomar si no existe, si falló o si su reserva ya venció. Suma un intento.
   */
  reservar(clave: ClaveEnvio, ahora: Date, venceReserva: Date): Promise<ResultadoReserva>;
  /**
   * Guarda el resultado solo si la reserva sigue siendo de este intento. Así, una ejecución
   * lenta no pisa el resultado de la que tomó su lugar.
   */
  guardarResultado(envio: Envio): Promise<void>;
  /** Historial de una tarea, del aviso más reciente al más antiguo. */
  listar(tareaId: string, cursor?: string): Promise<Pagina<Envio>>;
}

/** Solo ids y fecha: los datos personales no pasan por la cola. */
export interface MensajeAviso {
  readonly tareaId: string;
  readonly reglaId: string;
  readonly fechaAviso: Fecha;
}

export interface ColaAvisos {
  /** Falla si algún mensaje no se pudo encolar. */
  encolar(mensajes: readonly MensajeAviso[]): Promise<void>;
}

export interface Notificador {
  readonly canal: Canal;
  /** Falla si el destino no confirma la recepción. */
  enviar(tarea: Tarea, fechaAviso: Fecha, claveDeIdempotencia: string): Promise<void>;
}

export interface Reloj {
  ahora(): Date;
  /** Fecha actual en la zona horaria del negocio. */
  hoy(): Fecha;
}
