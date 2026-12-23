import type { Pagina, RepositorioReglas } from '../../aplicacion/puertos';
import { ConflictoDeVersion } from '../../dominio/errores';
import type { Regla } from '../../dominio/regla';
import { insertar, leer, reemplazar } from './registros';
import { consultarPagina, type Item, type Tabla } from './tabla';

const pk = (id: string): string => `REGLA#${id}`;

const aItem = (regla: Regla): Item => ({
  ...regla,
  PK: pk(regla.id),
  SK: 'META',
  GSI1PK: 'REGLA',
  GSI1SK: `${regla.nombre}#${regla.id}`,
});

function aRegla(item: Item): Regla {
  const { id, nombre, diasAntes, repetirVencidaCadaDias, activa, version } = item as unknown as Regla;
  return { id, nombre, diasAntes, repetirVencidaCadaDias, activa, version };
}

export class RepositorioReglasDynamo implements RepositorioReglas {
  constructor(private readonly tabla: Tabla) {}

  crear(regla: Regla): Promise<void> {
    return insertar(this.tabla, aItem(regla));
  }

  async actualizar(regla: Regla): Promise<Regla> {
    const siguiente = { ...regla, version: regla.version + 1 };
    if (!(await reemplazar(this.tabla, aItem(siguiente), regla.version))) {
      throw new ConflictoDeVersion('regla', regla.id);
    }
    return siguiente;
  }

  async buscar(id: string): Promise<Regla | null> {
    const item = await leer(this.tabla, pk(id));
    return item && aRegla(item);
  }

  listar(cursor?: string): Promise<Pagina<Regla>> {
    return consultarPagina(this.tabla, { indice: 'GSI1', valor: 'REGLA' }, aRegla, cursor);
  }
}
