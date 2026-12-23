import { ErrorDeValidacion } from '../../src/dominio/errores';
import { crearFecha, diasEntre } from '../../src/dominio/fecha';
import { editarRegla } from '../../src/dominio/regla';
import { completarTarea, editarTarea } from '../../src/dominio/tarea';
import { unaRegla, unaTarea } from '../apoyo/datos';

describe('Fecha', () => {
  it.each(['2026-02-29', '2026-02-30', '2026-13-01', '2026-3-1', '10/03/2026', '2026-03-10T00:00:00Z', ''])(
    'rechaza "%s"',
    (valor) => {
      expect(() => crearFecha(valor)).toThrow(ErrorDeValidacion);
    },
  );

  it('acepta el 29 de febrero de un año bisiesto', () => {
    expect(crearFecha('2028-02-29')).toBe('2028-02-29');
  });

  it('cuenta días con signo', () => {
    const [a, b] = [crearFecha('2026-12-30'), crearFecha('2027-01-02')];
    expect([diasEntre(a, b), diasEntre(b, a), diasEntre(a, a)]).toEqual([3, -3, 0]);
  });
});

describe('Tarea', () => {
  it('nace pendiente', () => {
    expect(unaTarea().estado).toBe('pendiente');
  });

  it.each([
    ['titulo', { titulo: '  ' }],
    ['responsable.nombre', { responsable: { nombre: '', correo: 'ana@example.com' } }],
    ['responsable.correo', { responsable: { nombre: 'Ana', correo: 'sin-arroba' } }],
    ['venceEl', { venceEl: '2026-02-30' }],
    ['reglaId', { reglaId: '' }],
  ])('indica el campo inválido: %s', (campo, cambios) => {
    expect(() => unaTarea(cambios)).toThrow(expect.objectContaining({ campo }) as Error);
  });

  it('al editar valida y conserva id y estado', () => {
    const completada = completarTarea(unaTarea());
    expect(editarTarea(completada, { titulo: 'Otro' })).toEqual({ ...completada, titulo: 'Otro' });
    expect(() => editarTarea(completada, { venceEl: 'mañana' })).toThrow(ErrorDeValidacion);
  });
});

describe('Regla', () => {
  it('quita repetidos y ordena los días', () => {
    expect(unaRegla({ diasAntes: [0, 7, 3, 7] }).diasAntes).toEqual([7, 3, 0]);
  });

  it.each([
    ['nombre', { nombre: ' ' }],
    ['diasAntes', { diasAntes: [-1] }],
    ['diasAntes', { diasAntes: [1.5] }],
    ['diasAntes', { diasAntes: [] }],
    ['repetirVencidaCadaDias', { repetirVencidaCadaDias: 0 }],
  ])('indica el campo inválido: %s', (campo, cambios) => {
    expect(() => unaRegla(cambios)).toThrow(expect.objectContaining({ campo }) as Error);
  });

  it('al editar permite quitar la repetición', () => {
    const regla = unaRegla({ repetirVencidaCadaDias: 3 });
    expect(editarRegla(regla, { repetirVencidaCadaDias: null }).repetirVencidaCadaDias).toBeNull();
  });
});
