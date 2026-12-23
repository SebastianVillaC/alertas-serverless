import { debeAvisar } from '../dominio/debe-avisar';
import type { Fecha } from '../dominio/fecha';
import type { Regla } from '../dominio/regla';
import type { ColaAvisos, MensajeAviso, Reloj, RepositorioReglas, RepositorioTareas } from './puertos';

export interface ResumenProgramacion {
  readonly fecha: Fecha;
  readonly revisadas: number;
  readonly encoladas: number;
  /** Tareas cuya regla no existe. Se informan sin detener los demás avisos. */
  readonly sinRegla: readonly string[];
}

export class ProgramarAvisos {
  constructor(
    private readonly tareas: RepositorioTareas,
    private readonly reglas: RepositorioReglas,
    private readonly cola: ColaAvisos,
    private readonly reloj: Reloj,
  ) {}

  /** `fecha` permite recuperar un día perdido; por defecto se usa la de hoy. */
  async ejecutar(fecha: Fecha = this.reloj.hoy()): Promise<ResumenProgramacion> {
    const reglas = new Map<string, Regla | null>();
    const mensajes: MensajeAviso[] = [];
    const sinRegla: string[] = [];
    let revisadas = 0;

    for await (const tarea of this.tareas.pendientes()) {
      revisadas++;
      // Muchas tareas comparten regla: cada una se lee una sola vez.
      let regla = reglas.get(tarea.reglaId);
      if (regla === undefined) {
        regla = await this.reglas.buscar(tarea.reglaId);
        reglas.set(tarea.reglaId, regla);
      }
      if (!regla) sinRegla.push(tarea.id);
      else if (debeAvisar(tarea, regla, fecha)) {
        mensajes.push({ tareaId: tarea.id, reglaId: regla.id, fechaAviso: fecha });
      }
    }

    await this.cola.encolar(mensajes);
    return { fecha, revisadas, encoladas: mensajes.length, sinRegla };
  }
}
