import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { CreateQueueCommand, DeleteQueueCommand, SQSClient } from '@aws-sdk/client-sqs';
import { ReceptorWebhook } from './receptor-webhook.ts';
import { entregarLote } from './simular-sqs.ts';
import { crearTabla } from './tabla-local.ts';
import { emitirToken } from './token.ts';

/**
 * Prueba los paquetes ya construidos con los eventos que envía AWS. Se copian fuera del proyecto
 * para detectar dependencias que falten: aquí las encontrarían en el node_modules de la raíz.
 */
const SECRETO = 'secreto-de-prueba-con-mas-de-32-bytes';
const PUERTO_SSM = 4583;
const PUERTO_WEBHOOK = 4001;
/** Tabla y cola propias, para no tocar las que usa `npm run local`. */
const NOMBRE = `paquetes-${Date.now()}`;

Object.assign(process.env, {
  AWS_REGION: 'us-east-1',
  AWS_ACCESS_KEY_ID: 'local',
  AWS_SECRET_ACCESS_KEY: 'local',
  AWS_ENDPOINT_URL_SQS: 'http://127.0.0.1:9324',
  AWS_ENDPOINT_URL_SSM: `http://127.0.0.1:${PUERTO_SSM}`,
  DYNAMODB_ENDPOINT: 'http://127.0.0.1:8000',
  TABLA: NOMBRE,
  COLA_URL: `http://127.0.0.1:9324/000000000000/${NOMBRE}`,
  JWT_PARAMETRO: '/alertas/jwt-secreto',
  WEBHOOK_URL: `http://127.0.0.1:${PUERTO_WEBHOOK}/avisos`,
  WEBHOOK_ESPERA_MS: '2000',
  RESERVA_MS: '3000',
});

type Respuesta = { statusCode: number; body: string };

/**
 * Lambda desactiva opciones que Node trae activas, como cargar ESM con require(). Aquí se carga
 * cada paquete con esas restricciones y con el NODE_OPTIONS que Terraform le da a la API.
 */
async function cargarComoLambda(carpeta: string): Promise<void> {
  const terraform = await readFile('infra/lambdas.tf', 'utf8');
  const opcionesApi = /NODE_OPTIONS\s*=\s*"([^"]*)"/.exec(terraform)?.[1] ?? '';
  const paquetes = [['api/dist/lambdas/api.js', opcionesApi], ['programador/index.js', ''], ['notificador/index.js', '']] as const;

  await Promise.all(paquetes.map(async ([ruta, opciones]) => {
    const requireEsm = opciones.includes('--experimental-require-module') ? [] : ['--no-experimental-require-module'];
    const codigo = `process.exit(typeof require(${JSON.stringify(join(carpeta, ruta))}).handler === 'function' ? 0 : 1)`;
    await promisify(execFile)(process.execPath, ['--no-experimental-detect-module', ...requireEsm, '-e', codigo]);
  }));
  console.log('Los tres paquetes cargan con las restricciones de Lambda');
}

async function probar(carpeta: string): Promise<void> {
  const cargar = async (ruta: string) =>
    ((await import(pathToFileURL(join(carpeta, ruta)).href)) as { handler: (...args: unknown[]) => Promise<unknown> }).handler;

  const inicio = performance.now();
  const api = await cargar('api/dist/lambdas/api.js');
  const llamar = async (metodo: string, ruta: string, cuerpo?: object, token = emitirToken(SECRETO)) => {
    const respuesta = (await api({
      version: '2.0',
      routeKey: '$default',
      rawPath: ruta,
      rawQueryString: '',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      requestContext: { stage: '$default', http: { method: metodo, path: ruta, sourceIp: '127.0.0.1' } },
      ...(cuerpo && { body: JSON.stringify(cuerpo) }),
      isBase64Encoded: false,
    }, {})) as Respuesta;
    return { status: respuesta.statusCode, cuerpo: JSON.parse(respuesta.body) as { id: string; elementos: unknown[] } };
  };

  assert.equal((await llamar('GET', '/salud')).status, 200);
  console.log(`api: primera respuesta en ${Math.round(performance.now() - inicio)} ms`);
  assert.equal((await llamar('GET', '/tareas', undefined, 'falso')).status, 401);
  const regla = await llamar('POST', '/reglas', { nombre: 'Prueba', diasAntes: [0] });
  const tarea = await llamar('POST', '/tareas', {
    titulo: 'Paquete',
    responsable: { nombre: 'Ana Ficticia', correo: 'ana@example.com' },
    venceEl: '2030-01-01',
    reglaId: regla.cuerpo.id,
  });
  assert.equal(tarea.status, 201);

  const programador = await cargar('programador/index.js');
  assert.deepEqual(await programador({ fecha: '2030-01-01' }), {
    fecha: '2030-01-01', revisadas: 1, encoladas: 1, sinRegla: [],
  });

  const notificador = await cargar('notificador/index.js');
  assert.equal(await entregarLote(new SQSClient(), process.env['COLA_URL'] ?? '', notificador as never), 1);
  assert.deepEqual(receptor.recepciones.map(({ titulo, status }) => [titulo, status]), [['Paquete', 204]]);
  const historial = await llamar('GET', `/tareas/${tarea.cuerpo.id}/envios`);
  assert.partialDeepStrictEqual(historial.cuerpo.elementos, [{ estado: 'enviado', intentos: 1 }]);
}

const receptor = new ReceptorWebhook();
const ssm = createServer((_peticion, respuesta) => {
  respuesta.setHeader('content-type', 'application/x-amz-json-1.1');
  respuesta.end(JSON.stringify({ Parameter: { Name: 'jwt', Type: 'SecureString', Value: SECRETO } }));
});

async function principal(): Promise<void> {
  const carpeta = await mkdtemp(join(tmpdir(), 'alertas-paquetes-'));
  try {
    ssm.listen(PUERTO_SSM, '127.0.0.1');
    receptor.servidor.listen(PUERTO_WEBHOOK, '127.0.0.1');
    await cp('build', carpeta, { recursive: true, verbatimSymlinks: true });
    await crearTabla(new DynamoDBClient({ endpoint: process.env['DYNAMODB_ENDPOINT'] ?? '' }), NOMBRE);
    await new SQSClient().send(new CreateQueueCommand({ QueueName: NOMBRE }));
    await cargarComoLambda(carpeta);
    await probar(carpeta);
    await new SQSClient().send(new DeleteQueueCommand({ QueueUrl: process.env['COLA_URL'] }));
    console.log('Los tres paquetes funcionan');
  } finally {
    await rm(carpeta, { recursive: true });
  }
}

principal().then(() => process.exit(0), (error: unknown) => {
  console.error(error);
  process.exit(1);
});
