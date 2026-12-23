import { ErrorDeValidacion } from './errores';
import { crearFecha, type Fecha } from './fecha';

export interface Responsable {
  readonly nombre: string;
  readonly correo: string;
}

export interface Tarea {
  readonly id: string;
  readonly titulo: string;
  readonly responsable: Responsable;
  readonly venceEl: Fecha;
  readonly estado: 'pendiente' | 'completada';
  readonly reglaId: string;
  /** Sube con cada cambio; evita que una escritura pise a otra. */
  readonly version: number;
}

export interface DatosTarea {
  readonly titulo: string;
  readonly responsable: Responsable;
  readonly venceEl: string;
  readonly reglaId: string;
}

export function crearTarea(id: string, datos: DatosTarea): Tarea {
  return { id, estado: 'pendiente', version: 1, ...validar(datos) };
}

export function editarTarea(tarea: Tarea, cambios: Partial<DatosTarea>): Tarea {
  const { id, estado, version, ...actuales } = tarea;
  return { id, estado, version, ...validar({ ...actuales, ...cambios }) };
}

export function completarTarea(tarea: Tarea): Tarea {
  return { ...tarea, estado: 'completada' };
}

function validar(datos: DatosTarea): Omit<Tarea, 'id' | 'estado' | 'version'> {
  const correo = datos.responsable.correo.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    throw new ErrorDeValidacion('responsable.correo', 'El correo del responsable no es válido');
  }
  return {
    titulo: textoObligatorio('titulo', datos.titulo),
    responsable: { nombre: textoObligatorio('responsable.nombre', datos.responsable.nombre), correo },
    venceEl: crearFecha(datos.venceEl, 'venceEl'),
    reglaId: textoObligatorio('reglaId', datos.reglaId),
  };
}

function textoObligatorio(campo: string, valor: string): string {
  const limpio = valor.trim();
  if (limpio === '') throw new ErrorDeValidacion(campo, `${campo} es obligatorio`);
  return limpio;
}
