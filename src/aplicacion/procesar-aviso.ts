import { debeAvisar } from '../dominio/debe-avisar';
import { claveDeIdempotencia, type ClaveEnvio } from '../dominio/envio';
import { NoEncontrado } from '../dominio/errores';
import type {
  MensajeAviso, Notificador, Reloj, RepositorioEnvios, RepositorioReglas, RepositorioTareas,
} from './puertos';

export type ResultadoAviso = 'enviado' | 'omitido' | 'ya_enviado';

/** Otra ejecución tiene el envío. El mensaje debe volver a la cola por si esa ejecución murió. */
export class EnvioEnProceso extends Error {
  constructor(clave: string) {
    super(`El envío ${clave} está reservado por otra ejecución`);
    this.name = 'EnvioEnProceso';
  }
}

export class ProcesarAviso {
  constructor(
    private readonly tareas: RepositorioTareas,
    private readonly reglas: RepositorioReglas,
    private readonly envios: RepositorioEnvios,
    private readonly notificador: Notificador,
    private readonly reloj: Reloj,
    private readonly duracionReservaMs: number,
  ) {}

  /** Si termina, el mensaje se puede borrar de la cola. Si lanza un error, se debe reintentar. */
  async ejecutar({ tareaId, reglaId, fechaAviso }: MensajeAviso): Promise<ResultadoAviso> {
    const [tarea, regla] = await Promise.all([this.tareas.buscar(tareaId), this.reglas.buscar(reglaId)]);
    if (!tarea) throw new NoEncontrado('tarea', tareaId);
    if (!regla) throw new NoEncontrado('regla', reglaId);

    // La tarea o la regla pudieron cambiar mientras el mensaje esperaba en la cola.
    if (tarea.reglaId !== reglaId || !debeAvisar(tarea, regla, fechaAviso)) return 'omitido';

    const clave: ClaveEnvio = { tareaId, reglaId, fechaAviso, canal: this.notificador.canal };
    const idempotencia = claveDeIdempotencia(clave);
    const ahora = this.reloj.ahora();
    const reserva = await this.envios.reservar(clave, ahora, new Date(ahora.getTime() + this.duracionReservaMs));
    if (reserva.tipo === 'ya_enviado') return 'ya_enviado';
    if (reserva.tipo === 'en_proceso') throw new EnvioEnProceso(idempotencia);

    try {
      await this.notificador.enviar(tarea, fechaAviso, idempotencia);
    } catch (error) {
      const ultimoError = error instanceof Error ? error.message : String(error);
      await this.envios.guardarResultado({ ...reserva.envio, estado: 'fallido', ultimoError });
      throw error;
    }

    // Límite conocido: si el proceso muere justo aquí, el reintento enviará un duplicado con la
    // misma clave de idempotencia, para que el receptor pueda descartarlo.
    await this.envios.guardarResultado({ ...reserva.envio, estado: 'enviado', ultimoError: null });
    return 'enviado';
  }
}
