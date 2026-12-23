import { EnvioEnProceso, ProcesarAviso } from '../../src/aplicacion/procesar-aviso';
import { ProgramarAvisos } from '../../src/aplicacion/programar-avisos';
import type { MensajeAviso } from '../../src/aplicacion/puertos';
import { crearFecha } from '../../src/dominio/fecha';
import { completarTarea, editarTarea } from '../../src/dominio/tarea';
import { unaRegla, unaTarea } from '../apoyo/datos';
import {
  ColaEnMemoria, EnviosEnMemoria, NotificadorEnMemoria, ReglasEnMemoria, RelojFijo, TareasEnMemoria,
} from '../apoyo/memoria';

const RESERVA_MS = 90_000;
const CLAVE = 'tarea-1#2026-03-10#regla-1#webhook';

/** Una tarea que vence hoy, 2026-03-10, y una regla que avisa ese día. */
function preparar() {
  const tareas = new TareasEnMemoria();
  const reglas = new ReglasEnMemoria();
  const envios = new EnviosEnMemoria();
  const cola = new ColaEnMemoria();
  const notificador = new NotificadorEnMemoria();
  const reloj = new RelojFijo();
  reglas.poner(unaRegla());
  tareas.poner(unaTarea());
  return {
    tareas, reglas, envios, cola, notificador, reloj,
    programar: new ProgramarAvisos(tareas, reglas, cola, reloj),
    procesar: new ProcesarAviso(tareas, reglas, envios, notificador, reloj, RESERVA_MS),
  };
}

const mensaje: MensajeAviso = { tareaId: 'tarea-1', reglaId: 'regla-1', fechaAviso: crearFecha('2026-03-10') };

describe('ProgramarAvisos', () => {
  it('encola solo lo que toca hoy, con ids y fecha', async () => {
    const { programar, tareas, cola } = preparar();
    tareas.poner(unaTarea({ venceEl: '2026-03-12' }, 'no-toca'));
    tareas.poner(completarTarea(unaTarea({}, 'completada')));

    expect(await programar.ejecutar()).toEqual({ fecha: '2026-03-10', revisadas: 2, encoladas: 1, sinRegla: [] });
    expect(cola.mensajes).toEqual([mensaje]);
  });

  it('acepta una fecha manual para recuperar un día perdido', async () => {
    const { programar, cola } = preparar();
    await programar.ejecutar(crearFecha('2026-03-09'));
    expect(cola.mensajes).toEqual([{ ...mensaje, fechaAviso: '2026-03-09' }]);
  });

  it('una tarea sin regla no detiene las demás', async () => {
    const { programar, tareas } = preparar();
    tareas.poner(unaTarea({ reglaId: 'perdida' }, 'huerfana'));
    expect(await programar.ejecutar()).toMatchObject({ encoladas: 1, sinRegla: ['huerfana'] });
  });

  it('lee una sola vez una regla compartida', async () => {
    const { programar, tareas, reglas } = preparar();
    tareas.poner(unaTarea({}, 'tarea-2'));
    await programar.ejecutar();
    expect(reglas.lecturas).toBe(1);
  });

  it('ejecutarlo dos veces el mismo día no duplica avisos', async () => {
    const { programar, procesar, cola, notificador } = preparar();
    await programar.ejecutar();
    await programar.ejecutar();
    const resultados = [];
    for (const m of cola.mensajes) resultados.push(await procesar.ejecutar(m));

    expect(resultados).toEqual(['enviado', 'ya_enviado']);
    expect(notificador.claves).toEqual([CLAVE]);
  });
});

describe('ProcesarAviso', () => {
  it('envía con la clave de idempotencia y guarda el resultado', async () => {
    const { procesar, envios, notificador } = preparar();
    expect(await procesar.ejecutar(mensaje)).toBe('enviado');
    expect(notificador.claves).toEqual([CLAVE]);
    expect(envios.todos()).toEqual([
      { ...mensaje, canal: 'webhook', estado: 'enviado', intentos: 1, ultimoError: null },
    ]);
  });

  it('conserva la fecha del mensaje aunque se procese al día siguiente', async () => {
    const { procesar, reloj, notificador } = preparar();
    reloj.avanzar(24 * 60 * 60 * 1000);
    await procesar.ejecutar(mensaje);
    expect(notificador.claves).toEqual([CLAVE]);
  });

  it('omite si la tarea se completó, cambió de fecha o cambió de regla', async () => {
    const { procesar, tareas, reglas, notificador, envios } = preparar();
    reglas.poner(unaRegla({}, 'regla-2'));
    const cambios = [
      completarTarea(unaTarea()),
      editarTarea(unaTarea(), { venceEl: '2026-04-30' }),
      editarTarea(unaTarea(), { reglaId: 'regla-2' }),
    ];
    for (const tarea of cambios) {
      tareas.poner(tarea);
      expect(await procesar.ejecutar(mensaje)).toBe('omitido');
    }
    expect(notificador.claves).toEqual([]);
    expect(envios.todos()).toEqual([]);
  });

  it('dos entregas simultáneas envían una vez, y la otra se reintenta', async () => {
    const { procesar, notificador } = preparar();
    const [a, b] = await Promise.allSettled([procesar.ejecutar(mensaje), procesar.ejecutar(mensaje)]);
    expect(a).toEqual({ status: 'fulfilled', value: 'enviado' });
    expect(b).toMatchObject({ status: 'rejected', reason: expect.any(EnvioEnProceso) as unknown });
    expect(notificador.claves).toHaveLength(1);
  });

  it('un fallo temporal queda registrado y el reintento lo recupera', async () => {
    const { procesar, notificador, envios } = preparar();
    notificador.alEnviar = () => Promise.reject(new Error('webhook respondió 503'));
    await expect(procesar.ejecutar(mensaje)).rejects.toThrow('503');
    expect(envios.todos()).toMatchObject([{ estado: 'fallido', intentos: 1, ultimoError: 'webhook respondió 503' }]);

    notificador.alEnviar = () => Promise.resolve();
    expect(await procesar.ejecutar(mensaje)).toBe('enviado');
    expect(envios.todos()).toMatchObject([{ estado: 'enviado', intentos: 2, ultimoError: null }]);
  });

  it('retoma una reserva solo cuando vence', async () => {
    const { procesar, envios, reloj } = preparar();
    const ahora = reloj.ahora();
    // Simula una ejecución que reservó y murió antes de enviar.
    await envios.reservar({ ...mensaje, canal: 'webhook' }, ahora, new Date(ahora.getTime() + RESERVA_MS));

    reloj.avanzar(RESERVA_MS - 1);
    await expect(procesar.ejecutar(mensaje)).rejects.toThrow(EnvioEnProceso);
    reloj.avanzar(1);
    expect(await procesar.ejecutar(mensaje)).toBe('enviado');
  });

  it('una ejecución lenta que falla no pisa el envío de la que tomó su lugar', async () => {
    const { procesar, notificador, envios, reloj } = preparar();
    const lenta = Promise.withResolvers<void>();
    const empezo = Promise.withResolvers<void>();
    notificador.alEnviar = () => {
      empezo.resolve();
      return lenta.promise;
    };
    const primera = procesar.ejecutar(mensaje);
    await empezo.promise;

    reloj.avanzar(RESERVA_MS);
    notificador.alEnviar = () => Promise.resolve();
    expect(await procesar.ejecutar(mensaje)).toBe('enviado');

    lenta.reject(new Error('tiempo agotado'));
    await expect(primera).rejects.toThrow('tiempo agotado');
    expect(envios.todos()).toMatchObject([{ estado: 'enviado', intentos: 2 }]);
  });

  it('una ejecución lenta que falla no libera la reserva de la que tomó su lugar', async () => {
    const { envios, reloj } = preparar();
    const clave = { ...mensaje, canal: 'webhook' } as const;
    const reservar = () =>
      envios.reservar(clave, reloj.ahora(), new Date(reloj.ahora().getTime() + RESERVA_MS));

    const primera = await reservar();
    reloj.avanzar(RESERVA_MS);
    expect(await reservar()).toMatchObject({ tipo: 'reservado', envio: { intentos: 2 } });

    if (primera.tipo !== 'reservado') throw new Error('La primera reserva debía funcionar');
    await envios.guardarResultado({ ...primera.envio, estado: 'fallido', ultimoError: 'tiempo agotado' });
    expect(await reservar()).toEqual({ tipo: 'en_proceso' });
  });

  it('falla si la tarea del mensaje no existe, para que termine en la DLQ', async () => {
    const { procesar } = preparar();
    await expect(procesar.ejecutar({ ...mensaje, tareaId: 'x' })).rejects.toThrow('No existe la tarea x');
  });
});
