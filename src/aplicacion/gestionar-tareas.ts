import { randomUUID } from 'node:crypto';
import type { Envio } from '../dominio/envio';
import { ErrorDeValidacion, NoEncontrado } from '../dominio/errores';
import { completarTarea, crearTarea, editarTarea, type DatosTarea, type Tarea } from '../dominio/tarea';
import type { Pagina, RepositorioEnvios, RepositorioReglas, RepositorioTareas } from './puertos';

export class GestionarTareas {
  constructor(
    private readonly tareas: RepositorioTareas,
    private readonly reglas: RepositorioReglas,
    private readonly envios: RepositorioEnvios,
  ) {}

  async crear(datos: DatosTarea): Promise<Tarea> {
    const tarea = crearTarea(randomUUID(), datos);
    await this.exigirRegla(tarea.reglaId);
    await this.tareas.crear(tarea);
    return tarea;
  }

  async editar(id: string, cambios: Partial<DatosTarea>): Promise<Tarea> {
    const tarea = editarTarea(await this.obtener(id), cambios);
    await this.exigirRegla(tarea.reglaId);
    return this.tareas.actualizar(tarea);
  }

  async completar(id: string): Promise<Tarea> {
    const tarea = await this.obtener(id);
    return tarea.estado === 'completada' ? tarea : this.tareas.actualizar(completarTarea(tarea));
  }

  async obtener(id: string): Promise<Tarea> {
    const tarea = await this.tareas.buscar(id);
    if (!tarea) throw new NoEncontrado('tarea', id);
    return tarea;
  }

  listar(estado: Tarea['estado'] = 'pendiente', cursor?: string): Promise<Pagina<Tarea>> {
    return this.tareas.listar(estado, cursor);
  }

  async historial(id: string, cursor?: string): Promise<Pagina<Envio>> {
    await this.obtener(id);
    return this.envios.listar(id, cursor);
  }

  private async exigirRegla(reglaId: string): Promise<void> {
    if (!(await this.reglas.buscar(reglaId))) {
      throw new ErrorDeValidacion('reglaId', `No existe la regla ${reglaId}`);
    }
  }
}
