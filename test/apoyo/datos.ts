import { crearRegla, type DatosRegla, type Regla } from '../../src/dominio/regla';
import { crearTarea, type DatosTarea, type Tarea } from '../../src/dominio/tarea';

export const datosTarea = (cambios: Partial<DatosTarea> = {}): DatosTarea => ({
  titulo: 'Renovar certificado de pruebas',
  responsable: { nombre: 'Ana Ficticia', correo: 'ana@example.com' },
  venceEl: '2026-03-10',
  reglaId: 'regla-1',
  ...cambios,
});

export const datosRegla = (cambios: Partial<DatosRegla> = {}): DatosRegla => ({
  nombre: 'Estándar',
  diasAntes: [7, 3, 1, 0],
  ...cambios,
});

export const unaTarea = (cambios: Partial<DatosTarea> = {}, id = 'tarea-1'): Tarea =>
  crearTarea(id, datosTarea(cambios));

export const unaRegla = (cambios: Partial<DatosRegla> = {}, id = 'regla-1'): Regla =>
  crearRegla(id, datosRegla(cambios));
