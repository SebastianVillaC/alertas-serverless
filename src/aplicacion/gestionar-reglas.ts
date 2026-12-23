import { randomUUID } from 'node:crypto';
import { NoEncontrado } from '../dominio/errores';
import { crearRegla, editarRegla, type DatosRegla, type Regla } from '../dominio/regla';
import type { Pagina, RepositorioReglas } from './puertos';

export class GestionarReglas {
  constructor(private readonly reglas: RepositorioReglas) {}

  async crear(datos: DatosRegla): Promise<Regla> {
    const regla = crearRegla(randomUUID(), datos);
    await this.reglas.crear(regla);
    return regla;
  }

  async editar(id: string, cambios: Partial<DatosRegla>): Promise<Regla> {
    const actual = await this.reglas.buscar(id);
    if (!actual) throw new NoEncontrado('regla', id);
    return this.reglas.actualizar(editarRegla(actual, cambios));
  }

  listar(cursor?: string): Promise<Pagina<Regla>> {
    return this.reglas.listar(cursor);
  }
}
