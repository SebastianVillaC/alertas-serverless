import { debeAvisar } from '../../src/dominio/debe-avisar';
import { crearFecha } from '../../src/dominio/fecha';
import { completarTarea } from '../../src/dominio/tarea';
import { unaRegla, unaTarea } from '../apoyo/datos';

const avisa = (venceEl: string, hoy: string, regla = unaRegla()): boolean =>
  debeAvisar(unaTarea({ venceEl }), regla, crearFecha(hoy));

describe('debeAvisar', () => {
  it.each([
    ['2026-03-02', false],
    ['2026-03-03', true],
    ['2026-03-04', false],
    ['2026-03-07', true],
    ['2026-03-09', true],
    ['2026-03-10', true],
  ])('vence el 2026-03-10 con [7, 3, 1, 0]: el %s devuelve %s', (hoy, esperado) => {
    expect(avisa('2026-03-10', hoy)).toBe(esperado);
  });

  it('no avisa el día del vencimiento si la regla no incluye 0', () => {
    const regla = unaRegla({ diasAntes: [1], repetirVencidaCadaDias: 3 });
    expect(avisa('2026-03-10', '2026-03-10', regla)).toBe(false);
  });

  it.each(['2026-03-11', '2026-03-13', '2026-03-17'])('vencida sin repetición: el %s no avisa', (hoy) => {
    expect(avisa('2026-03-10', hoy)).toBe(false);
  });

  it.each([
    ['2026-03-11', false],
    ['2026-03-12', false],
    ['2026-03-13', true],
    ['2026-03-14', false],
    ['2026-03-16', true],
    ['2026-04-09', true],
  ])('vencida con repetición cada 3 días: el %s devuelve %s', (hoy, esperado) => {
    expect(avisa('2026-03-10', hoy, unaRegla({ repetirVencidaCadaDias: 3 }))).toBe(esperado);
  });

  it('no avisa si la tarea está completada', () => {
    expect(debeAvisar(completarTarea(unaTarea()), unaRegla(), crearFecha('2026-03-10'))).toBe(false);
  });

  it('no avisa si la regla está inactiva', () => {
    expect(avisa('2026-03-10', '2026-03-10', unaRegla({ activa: false }))).toBe(false);
  });

  it.each([
    ['cambio de mes', '2026-05-02', '2026-04-29', true],
    ['cambio de año', '2027-01-02', '2026-12-30', true],
    ['febrero bisiesto: 3 días antes', '2028-03-01', '2028-02-27', true],
    ['febrero bisiesto: 2 días antes', '2028-03-01', '2028-02-28', false],
    ['febrero bisiesto: 1 día antes', '2028-03-01', '2028-02-29', true],
    ['febrero no bisiesto: 1 día antes', '2027-03-01', '2027-02-28', true],
    ['vence un 29 de febrero', '2028-02-29', '2028-02-22', true],
  ])('%s', (_caso, venceEl, hoy, esperado) => {
    expect(avisa(venceEl, hoy)).toBe(esperado);
  });
});
