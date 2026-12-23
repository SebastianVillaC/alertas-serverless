import { ErrorDeValidacion } from './errores';

export interface Regla {
  readonly id: string;
  readonly nombre: string;
  /** Días de anticipación en que se avisa; 0 es el mismo día del vencimiento. */
  readonly diasAntes: readonly number[];
  /** Cada cuántos días se insiste después de vencer; `null` si no se insiste. */
  readonly repetirVencidaCadaDias: number | null;
  readonly activa: boolean;
  /** Sube con cada cambio; evita que una escritura pise a otra. */
  readonly version: number;
}

export interface DatosRegla {
  readonly nombre: string;
  readonly diasAntes: readonly number[];
  readonly repetirVencidaCadaDias?: number | null;
  readonly activa?: boolean;
}

export function crearRegla(id: string, datos: DatosRegla): Regla {
  return validar({ id, version: 1, repetirVencidaCadaDias: null, activa: true, ...datos });
}

export function editarRegla(regla: Regla, cambios: Partial<DatosRegla>): Regla {
  return validar({ ...regla, ...cambios });
}

function validar(regla: Regla): Regla {
  const nombre = regla.nombre.trim();
  const { diasAntes, repetirVencidaCadaDias: repetir } = regla;

  if (nombre === '') throw new ErrorDeValidacion('nombre', 'nombre es obligatorio');
  if (!diasAntes.every((dias) => Number.isInteger(dias) && dias >= 0)) {
    throw new ErrorDeValidacion('diasAntes', 'diasAntes solo admite enteros desde 0');
  }
  if (repetir !== null && !(Number.isInteger(repetir) && repetir >= 1)) {
    throw new ErrorDeValidacion('repetirVencidaCadaDias', 'repetirVencidaCadaDias debe ser un entero desde 1');
  }
  if (diasAntes.length === 0 && repetir === null) {
    throw new ErrorDeValidacion('diasAntes', 'La regla nunca avisaría: indica diasAntes o repetirVencidaCadaDias');
  }
  // Sin repetidos y de mayor a menor anticipación.
  return { ...regla, nombre, diasAntes: [...new Set(diasAntes)].sort((a, b) => b - a) };
}
