import type { AddressInfo } from 'node:net';
import { SendMessageCommand } from '@aws-sdk/client-sqs';
import type { SQSEvent, SQSRecord } from 'aws-lambda';
import { ReceptorWebhook } from '../../scripts/receptor-webhook.ts';
import { entregarLote } from '../../scripts/simular-sqs.ts';
import { crearFecha } from '../../src/dominio/fecha';
import { completarTarea } from '../../src/dominio/tarea';
import { RepositorioEnviosDynamo } from '../../src/infraestructura/dynamodb/repositorio-envios';
import { RepositorioReglasDynamo } from '../../src/infraestructura/dynamodb/repositorio-reglas';
import { RepositorioTareasDynamo } from '../../src/infraestructura/dynamodb/repositorio-tareas';
import { unaRegla, unaTarea } from '../apoyo/datos';
import { ENDPOINT, tablaDePrueba } from '../apoyo/dynamo-local';
import { colasDePrueba, type ColasDePrueba } from '../apoyo/sqs-local';

type Programador = typeof import('../../src/lambdas/programador');
type Notificador = typeof import('../../src/lambdas/notificador');

const receptor = new ReceptorWebhook();
const lineas: string[] = [];
let colas: ColasDePrueba;
let tareas: RepositorioTareasDynamo;
let envios: RepositorioEnviosDynamo;
let programador: Programador['handler'];
let notificador: Notificador['handler'];
let borrarTabla: () => Promise<void>;

beforeAll(async () => {
  const [prueba, creadas] = await Promise.all([tablaDePrueba(), colasDePrueba()]);
  await new Promise<void>((listo) => receptor.servidor.listen(0, '127.0.0.1', listo));
  colas = creadas;
  borrarTabla = prueba.borrar;
  tareas = new RepositorioTareasDynamo(prueba.tabla);
  envios = new RepositorioEnviosDynamo(prueba.tabla);
  await new RepositorioReglasDynamo(prueba.tabla).crear(unaRegla({ diasAntes: [0] }));

  // Los handlers leen su configuración al cargarse, igual que en Lambda.
  Object.assign(process.env, {
    TABLA: prueba.tabla.nombre,
    DYNAMODB_ENDPOINT: ENDPOINT,
    AWS_ENDPOINT_URL_SQS: 'http://127.0.0.1:9324',
    COLA_URL: colas.url,
    WEBHOOK_URL: `http://127.0.0.1:${(receptor.servidor.address() as AddressInfo).port}/avisos`,
    WEBHOOK_ESPERA_MS: '300',
    RESERVA_MS: '600',
  });
  programador = jest.requireActual<Programador>('../../src/lambdas/programador').handler;
  notificador = jest.requireActual<Notificador>('../../src/lambdas/notificador').handler;

  const guardar = (linea: string) => void lineas.push(linea);
  jest.spyOn(console, 'info').mockImplementation(guardar);
  jest.spyOn(console, 'error').mockImplementation(guardar);
});

beforeEach(() => {
  receptor.recepciones.length = 0;
  receptor.fallosPendientes = 0;
  receptor.debeFallar = () => false;
});

afterAll(async () => {
  receptor.servidor.close();
  await Promise.all([borrarTabla(), colas.borrar()]);
});

/** Cada prueba usa su propia fecha, así `programador` solo encuentra sus tareas. */
async function crearTareas(fecha: string, ...ids: string[]): Promise<void> {
  await Promise.all(ids.map((id) => tareas.crear(unaTarea({ titulo: id, venceEl: fecha }, id))));
}

async function vaciarCola(): Promise<void> {
  const limite = Date.now() + 15_000;
  while ((await colas.pendientes()) > 0) {
    if (Date.now() > limite) throw new Error('La cola no se vació a tiempo');
    await entregarLote(colas.cliente, colas.url, notificador);
  }
}

const titulos = (status: number): string[] =>
  receptor.recepciones.filter((r) => r.status === status).map((r) => r.titulo).sort();

const evento = (...cuerpos: string[]): SQSEvent => ({
  Records: cuerpos.map((body, i) =>
    ({ messageId: `m${i}`, body, attributes: { ApproximateReceiveCount: '1' } }) as SQSRecord),
});
const cuerpo = (tareaId: string, fechaAviso: string): string =>
  JSON.stringify({ tareaId, reglaId: 'regla-1', fechaAviso });

it('un aviso va de la tabla al webhook y queda en el historial', async () => {
  await crearTareas('2026-01-01', 'completa');
  expect(await programador({ fecha: '2026-01-01' })).toMatchObject({ encoladas: 1 });
  await vaciarCola();

  expect(receptor.recepciones).toMatchObject([{
    clave: 'completa#2026-01-01#regla-1#webhook',
    cuerpo: {
      tareaId: 'completa', titulo: 'completa', venceEl: '2026-01-01', fechaAviso: '2026-01-01',
      responsable: { nombre: 'Ana Ficticia', correo: 'ana@example.com' },
    },
  }]);
  expect((await envios.listar('completa')).elementos).toMatchObject([{ estado: 'enviado', intentos: 1 }]);
});

it('ejecutar programador dos veces y repetir mensajes no duplica avisos', async () => {
  const ids = Array.from({ length: 12 }, (_, i) => `repetida-${String(i).padStart(2, '0')}`);
  await crearTareas('2026-01-02', ...ids);
  await programador({ fecha: '2026-01-02' });
  await programador({ fecha: '2026-01-02' });
  expect(await colas.pendientes()).toBe(24);
  await vaciarCola();
  expect(titulos(204)).toEqual(ids);
});

it('un fallo temporal se recupera en el reintento', async () => {
  await crearTareas('2026-01-03', 'temporal');
  receptor.fallosPendientes = 1;
  await programador({ fecha: '2026-01-03' });
  await vaciarCola();

  expect(receptor.recepciones.map((r) => r.status)).toEqual([503, 204]);
  expect((await envios.listar('temporal')).elementos).toMatchObject([
    { estado: 'enviado', intentos: 2, ultimoError: null },
  ]);
  expect(await colas.leerDlq()).toEqual([]);
});

it('un fallo permanente llega a la DLQ tras tres intentos', async () => {
  await crearTareas('2026-01-04', 'permanente');
  receptor.debeFallar = () => true;
  await programador({ fecha: '2026-01-04' });
  await vaciarCola();

  expect(titulos(503)).toHaveLength(3);
  expect(await colas.leerDlq()).toEqual([cuerpo('permanente', '2026-01-04')]);
  expect((await envios.listar('permanente')).elementos).toMatchObject([
    { estado: 'fallido', intentos: 3, ultimoError: 'El webhook respondió 503' },
  ]);
});

it('en un lote mixto solo se reintenta el que falló', async () => {
  const buenas = ['buena-1', 'buena-2', 'buena-3'];
  await crearTareas('2026-01-05', ...buenas, 'mala');
  receptor.debeFallar = (titulo) => titulo === 'mala';
  const lote = evento(...[...buenas, 'mala'].map((id) => cuerpo(id, '2026-01-05')), '{mal', 'null', '{}');

  // Fallan la tarea mala y los tres mensajes mal formados.
  expect(await notificador(lote)).toEqual({
    batchItemFailures: ['m3', 'm4', 'm5', 'm6'].map((itemIdentifier) => ({ itemIdentifier })),
  });

  receptor.debeFallar = () => false;
  await programador({ fecha: '2026-01-05' });
  await vaciarCola();
  expect(titulos(204)).toEqual([...buenas, 'mala']);
});

it('un mensaje mal formado termina en la DLQ', async () => {
  await colas.cliente.send(new SendMessageCommand({ QueueUrl: colas.url, MessageBody: 'no es json' }));
  await vaciarCola();
  expect(await colas.leerDlq()).toEqual(['no es json']);
});

it('dos entregas simultáneas del mismo mensaje envían una sola vez', async () => {
  await crearTareas('2026-01-06', 'simultanea');
  const { batchItemFailures } = await notificador(
    evento(...Array<string>(5).fill(cuerpo('simultanea', '2026-01-06'))),
  );
  expect(receptor.recepciones).toHaveLength(1);
  // Los demás se devuelven a la cola o ven que ya se envió; ninguno vuelve a llamar al webhook.
  expect(batchItemFailures.length).toBeLessThanOrEqual(4);
});

it('no avisa si la tarea se completó mientras el mensaje esperaba', async () => {
  await crearTareas('2026-01-07', 'a-tiempo');
  await programador({ fecha: '2026-01-07' });
  await tareas.actualizar(completarTarea(unaTarea({ titulo: 'a-tiempo', venceEl: '2026-01-07' }, 'a-tiempo')));
  await vaciarCola();
  expect(receptor.recepciones).toEqual([]);
});

it('si una ejecución muere tras reservar, el reintento envía el aviso', async () => {
  await crearTareas('2026-01-08', 'interrumpida');
  const ahora = new Date();
  await envios.reservar(
    { tareaId: 'interrumpida', reglaId: 'regla-1', fechaAviso: crearFecha('2026-01-08'), canal: 'webhook' },
    ahora, new Date(ahora.getTime() + 600),
  );
  await programador({ fecha: '2026-01-08' });
  await vaciarCola();
  expect(titulos(204)).toEqual(['interrumpida']);
});

it('rechaza una fecha manual inválida', async () => {
  await expect(programador({ fecha: '2026-02-30' })).rejects.toThrow('no es una fecha');
});

it('los logs son JSON y no contienen datos personales ni la URL', () => {
  expect(lineas.length).toBeGreaterThan(20);
  for (const linea of lineas) expect(JSON.parse(linea)).toHaveProperty('evento');
  expect(lineas.join('\n')).not.toMatch(/@|Ana|127\.0\.0\.1/);
});
