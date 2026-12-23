import { GestionarReglas } from '../../src/aplicacion/gestionar-reglas';
import { GestionarTareas } from '../../src/aplicacion/gestionar-tareas';
import { ConflictoDeVersion, ErrorDeValidacion, NoEncontrado } from '../../src/dominio/errores';
import { datosRegla, datosTarea } from '../apoyo/datos';
import { EnviosEnMemoria, ReglasEnMemoria, TareasEnMemoria } from '../apoyo/memoria';

function preparar() {
  const [tareas, reglas] = [new TareasEnMemoria(), new ReglasEnMemoria()];
  return { tareas, reglas, gestionTareas: new GestionarTareas(tareas, reglas, new EnviosEnMemoria()), gestionReglas: new GestionarReglas(reglas) };
}

describe('gestión de tareas y reglas', () => {
  it('crea, edita y completa una tarea', async () => {
    const { tareas, gestionTareas, gestionReglas } = preparar();
    const regla = await gestionReglas.crear(datosRegla());
    const { id } = await gestionTareas.crear(datosTarea({ reglaId: regla.id }));

    await gestionTareas.editar(id, { titulo: 'Revisar accesos' });
    await gestionTareas.completar(id);

    expect(await tareas.buscar(id)).toMatchObject({ titulo: 'Revisar accesos', estado: 'completada' });
  });

  it('completar dos veces da el mismo resultado', async () => {
    const { gestionTareas, gestionReglas } = preparar();
    const regla = await gestionReglas.crear(datosRegla());
    const { id } = await gestionTareas.crear(datosTarea({ reglaId: regla.id }));

    expect(await gestionTareas.completar(id)).toEqual(await gestionTareas.completar(id));
  });

  it('no permite asignar una regla que no existe', async () => {
    const { gestionTareas, gestionReglas } = preparar();
    const regla = await gestionReglas.crear(datosRegla());
    const { id } = await gestionTareas.crear(datosTarea({ reglaId: regla.id }));

    await expect(gestionTareas.crear(datosTarea({ reglaId: 'no-existe' }))).rejects.toThrow(ErrorDeValidacion);
    await expect(gestionTareas.editar(id, { reglaId: 'no-existe' })).rejects.toThrow(ErrorDeValidacion);
  });

  it('una edición simultánea no reabre una tarea completada', async () => {
    const { tareas, gestionTareas, gestionReglas } = preparar();
    const regla = await gestionReglas.crear(datosRegla());
    const { id } = await gestionTareas.crear(datosTarea({ reglaId: regla.id }));

    // Las dos leen la versión 1 antes de que alguna escriba.
    const resultados = await Promise.allSettled([
      gestionTareas.completar(id), gestionTareas.editar(id, { titulo: 'Otro' }),
    ]);

    expect(resultados).toMatchObject([
      { status: 'fulfilled' }, { status: 'rejected', reason: expect.any(ConflictoDeVersion) as unknown },
    ]);
    expect(await tareas.buscar(id)).toMatchObject({ estado: 'completada', version: 2 });
  });

  it('edita una regla', async () => {
    const { reglas, gestionReglas } = preparar();
    const { id } = await gestionReglas.crear(datosRegla());
    await gestionReglas.editar(id, { activa: false });
    expect(await reglas.buscar(id)).toMatchObject({ activa: false, nombre: 'Estándar' });
  });

  it('informa cuando la tarea o la regla no existe', async () => {
    const { gestionTareas, gestionReglas } = preparar();
    await expect(gestionTareas.obtener('x')).rejects.toThrow(NoEncontrado);
    await expect(gestionTareas.historial('x')).rejects.toThrow(NoEncontrado);
    await expect(gestionTareas.completar('x')).rejects.toThrow(NoEncontrado);
    await expect(gestionReglas.editar('x', {})).rejects.toThrow(NoEncontrado);
  });
});
