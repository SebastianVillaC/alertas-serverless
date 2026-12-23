import { RepositorioEnviosDynamo } from '../../src/infraestructura/dynamodb/repositorio-envios';
import { RepositorioReglasDynamo } from '../../src/infraestructura/dynamodb/repositorio-reglas';
import { RepositorioTareasDynamo } from '../../src/infraestructura/dynamodb/repositorio-tareas';
import type { Tabla } from '../../src/infraestructura/dynamodb/tabla';
import type { ClaveEnvio } from '../../src/dominio/envio';
import { ConflictoDeVersion } from '../../src/dominio/errores';
import { crearFecha } from '../../src/dominio/fecha';
import { completarTarea } from '../../src/dominio/tarea';
import { unaRegla, unaTarea } from '../apoyo/datos';
import { tablaDePrueba } from '../apoyo/dynamo-local';

let tabla: Tabla;
let borrar: () => Promise<void>;
beforeAll(async () => ({ tabla, borrar } = await tablaDePrueba()));
afterAll(() => borrar());

describe('tareas y reglas', () => {
  it('guarda y recupera exactamente la misma entidad', async () => {
    const [tareas, reglas] = [new RepositorioTareasDynamo(tabla), new RepositorioReglasDynamo(tabla)];
    const [tarea, regla] = [unaTarea({}, 'ida-y-vuelta'), unaRegla({ repetirVencidaCadaDias: 2 }, 'r')];
    await Promise.all([tareas.crear(tarea), reglas.crear(regla)]);
    expect(await tareas.buscar(tarea.id)).toEqual(tarea);
    expect(await reglas.buscar(regla.id)).toEqual(regla);
    expect(await tareas.buscar('no-existe')).toBeNull();
  });

  it('entre dos escrituras con la misma versión, solo una se guarda', async () => {
    const tareas = new RepositorioTareasDynamo(tabla);
    const tarea = unaTarea({}, 'concurrente');
    await tareas.crear(tarea);

    const resultados = await Promise.allSettled([
      tareas.actualizar({ ...tarea, titulo: 'A' }), tareas.actualizar({ ...tarea, titulo: 'B' }),
    ]);
    const rechazadas = resultados.filter((r) => r.status === 'rejected');
    expect(rechazadas).toEqual([{ status: 'rejected', reason: expect.any(ConflictoDeVersion) as unknown }]);
    expect(await tareas.buscar(tarea.id)).toMatchObject({ version: 2 });
  });

  it('recorre todas las pendientes aunque ocupen varias páginas de DynamoDB', async () => {
    const propia = await tablaDePrueba();
    const tareas = new RepositorioTareasDynamo(propia.tabla);
    // DynamoDB corta cada página en 1 MB: 12 tareas de 200 KB obligan a pedir varias.
    const titulo = 'x'.repeat(200_000);
    const ids = Array.from({ length: 12 }, (_, i) => `grande-${String(i).padStart(2, '0')}`);
    await Promise.all(ids.map((id) => tareas.crear(unaTarea({ titulo }, id))));
    await tareas.crear(completarTarea(unaTarea({}, 'completada')));

    const enviar = jest.spyOn(propia.tabla.cliente, 'send');
    const leidas: string[] = [];
    for await (const { id } of tareas.pendientes()) leidas.push(id);

    expect(leidas).toEqual(ids);
    expect(enviar.mock.calls.length).toBeGreaterThan(1);
    await propia.borrar();
  });
});

describe('envíos', () => {
  const ahora = new Date('2026-03-10T13:00:00Z');
  const vence = new Date(ahora.getTime() + 90_000);
  const clave = (tareaId: string, fecha = '2026-03-10'): ClaveEnvio => ({
    tareaId, reglaId: 'regla-1', fechaAviso: crearFecha(fecha), canal: 'webhook',
  });

  it('de diez reservas simultáneas, solo una gana', async () => {
    const envios = new RepositorioEnviosDynamo(tabla);
    const resultados = await Promise.all(
      Array.from({ length: 10 }, () => envios.reservar(clave('t-simultanea'), ahora, vence)),
    );
    const tipos = resultados.map(({ tipo }) => tipo).sort();
    expect(tipos).toEqual([...Array<string>(9).fill('en_proceso'), 'reservado']);
  });

  it('una reserva se retoma justo al vencer, y el intento anterior ya no puede escribir', async () => {
    const envios = new RepositorioEnviosDynamo(tabla);
    const primera = await envios.reservar(clave('t-vence'), ahora, vence);
    if (primera.tipo !== 'reservado') throw new Error('La primera reserva debía funcionar');

    expect(await envios.reservar(clave('t-vence'), new Date(vence.getTime() - 1), vence)).toEqual({ tipo: 'en_proceso' });
    const despues = new Date(vence.getTime() + 90_000);
    expect(await envios.reservar(clave('t-vence'), vence, despues)).toMatchObject({ envio: { intentos: 2 } });

    await envios.guardarResultado({ ...primera.envio, estado: 'fallido', ultimoError: 'tarde' });
    expect((await envios.listar('t-vence')).elementos).toMatchObject([{ estado: 'en_proceso', intentos: 2 }]);
  });

  it('un envío fallido se puede retomar de inmediato; uno enviado, nunca', async () => {
    const envios = new RepositorioEnviosDynamo(tabla);
    const primera = await envios.reservar(clave('t-fallo'), ahora, vence);
    if (primera.tipo !== 'reservado') throw new Error('La primera reserva debía funcionar');
    await envios.guardarResultado({ ...primera.envio, estado: 'fallido', ultimoError: '503' });

    const segunda = await envios.reservar(clave('t-fallo'), ahora, vence);
    if (segunda.tipo !== 'reservado') throw new Error('El envío fallido debía poder retomarse');
    expect(segunda.envio).toMatchObject({ intentos: 2, ultimoError: '503' });
    await envios.guardarResultado({ ...segunda.envio, estado: 'enviado', ultimoError: null });

    const muchoDespues = new Date(vence.getTime() + 86_400_000);
    expect(await envios.reservar(clave('t-fallo'), muchoDespues, muchoDespues)).toEqual({ tipo: 'ya_enviado' });
  });

  it('el historial pagina del más reciente al más antiguo y no incluye la tarea', async () => {
    const envios = new RepositorioEnviosDynamo(tabla);
    await new RepositorioTareasDynamo(tabla).crear(unaTarea({}, 't-historial'));
    const fechas = Array.from({ length: 25 }, (_, i) => `2026-03-${String(i + 1).padStart(2, '0')}`);
    await Promise.all(fechas.map((fecha) => envios.reservar(clave('t-historial', fecha), ahora, vence)));

    const primera = await envios.listar('t-historial');
    const segunda = await envios.listar('t-historial', primera.cursor ?? '');
    expect(segunda.cursor).toBeNull();
    expect([...primera.elementos, ...segunda.elementos].map((e) => e.fechaAviso)).toEqual(fechas.reverse());
  });
});
