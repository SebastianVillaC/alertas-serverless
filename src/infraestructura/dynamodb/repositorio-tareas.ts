import type { Pagina, RepositorioTareas } from '../../aplicacion/puertos';
import { ConflictoDeVersion } from '../../dominio/errores';
import type { Tarea } from '../../dominio/tarea';
import { insertar, leer, reemplazar } from './registros';
import { consultarPagina, recorrer, type Item, type Particion, type Tabla } from './tabla';

const pk = (id: string): string => `TAREA#${id}`;

const porEstado = (estado: Tarea['estado']): Particion => ({
  indice: 'GSI1',
  valor: estado === 'pendiente' ? 'PENDIENTE' : 'COMPLETADA',
});

const aItem = (tarea: Tarea): Item => ({
  ...tarea,
  PK: pk(tarea.id),
  SK: 'META',
  GSI1PK: porEstado(tarea.estado).valor,
  GSI1SK: `${tarea.venceEl}#${tarea.id}`,
});

function aTarea(item: Item): Tarea {
  const { id, titulo, responsable, venceEl, estado, reglaId, version } = item as unknown as Tarea;
  return { id, titulo, responsable, venceEl, estado, reglaId, version };
}

export class RepositorioTareasDynamo implements RepositorioTareas {
  constructor(private readonly tabla: Tabla) {}

  crear(tarea: Tarea): Promise<void> {
    return insertar(this.tabla, aItem(tarea));
  }

  async actualizar(tarea: Tarea): Promise<Tarea> {
    const siguiente = { ...tarea, version: tarea.version + 1 };
    if (!(await reemplazar(this.tabla, aItem(siguiente), tarea.version))) {
      throw new ConflictoDeVersion('tarea', tarea.id);
    }
    return siguiente;
  }

  async buscar(id: string): Promise<Tarea | null> {
    const item = await leer(this.tabla, pk(id));
    return item && aTarea(item);
  }

  listar(estado: Tarea['estado'], cursor?: string): Promise<Pagina<Tarea>> {
    return consultarPagina(this.tabla, porEstado(estado), aTarea, cursor);
  }

  async *pendientes(): AsyncIterable<Tarea> {
    for await (const item of recorrer(this.tabla, porEstado('pendiente'))) yield aTarea(item);
  }
}
