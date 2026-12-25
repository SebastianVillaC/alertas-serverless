import { execFile } from 'node:child_process';
import { setTimeout as esperar } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { GetQueueAttributesCommand, SQSClient } from '@aws-sdk/client-sqs';
import type { ResumenProgramacion } from '../src/aplicacion/programar-avisos.ts';
import { ReceptorWebhook } from './receptor-webhook.ts';
import { emitirToken, secretoDelEntorno } from './token.ts';

/**
 * Mide el recorrido completo con tareas ficticias (docs/medicion.md):
 *   cargar 1000          crea las tareas por la API
 *   ronda 2030-01-08     programa los avisos de esa fecha y espera a que se vacíe la cola
 *   ronda <fecha> --fallos   igual, pero 1 de cada 10 avisos falla la primera vez
 *
 * Las tareas vencen en 2030 y avisan en tres fechas: cada ronda usa una, sin cargarlas de nuevo
 * y sin que la revisión diaria las toque.
 */
const VENCE = '2030-01-10';
const FECHAS = ['2030-01-08', '2030-01-09', VENCE];
/** API Gateway admite 5 peticiones por segundo; se deja un margen. En local no hay límite. */
const PAUSA_MS = process.env['API_URL'] ? 230 : 10;

const segundos = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

function percentil(valores: readonly number[], p: number): number {
  const orden = [...valores].sort((a, b) => a - b);
  return Math.round(orden[Math.ceil((p / 100) * orden.length) - 1] ?? 0);
}

async function cargar(cantidad: number): Promise<void> {
  const url = process.env['API_URL'] ?? `http://127.0.0.1:${process.env['PUERTO'] ?? '3000'}`;
  const token = emitirToken(secretoDelEntorno());
  const latencias: number[] = [];
  let limitadas = 0;

  const publicar = async (ruta: string, cuerpo: object): Promise<{ id: string }> => {
    for (;;) {
      const inicio = performance.now();
      const respuesta = await fetch(url + ruta, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(cuerpo),
      });
      const datos = (await respuesta.json()) as { id: string };
      // Un 429 lo responde API Gateway sin ejecutar la Lambda: repetir no crea dos tareas.
      if (respuesta.status === 429) {
        limitadas++;
        await esperar(1000);
        continue;
      }
      if (!respuesta.ok) throw new Error(`${ruta} respondió ${respuesta.status}`);
      latencias.push(performance.now() - inicio);
      return datos;
    }
  };

  const regla = await publicar('/reglas', { nombre: 'Medición', diasAntes: [2, 1, 0] });
  const inicio = performance.now();
  const peticiones: Promise<unknown>[] = [];
  for (let i = 1; i <= cantidad; i++) {
    peticiones.push(publicar('/tareas', {
      titulo: `Tarea ficticia ${i}`,
      responsable: { nombre: 'Ana Ficticia', correo: 'ana@example.com' },
      venceEl: VENCE,
      reglaId: regla.id,
    }));
    await esperar(PAUSA_MS);
  }
  await Promise.all(peticiones);
  console.log({
    creadas: cantidad,
    duracion: segundos(performance.now() - inicio),
    latenciaMs: { p50: percentil(latencias, 50), p95: percentil(latencias, 95), max: percentil(latencias, 100) },
    limitadas429: limitadas,
  });
}

/** Con FUNCION, invoca la Lambda en AWS; sin ella, el código compilado en este equipo. */
async function programar(fecha: string): Promise<ResumenProgramacion> {
  const funcion = process.env['FUNCION'];
  if (!funcion) {
    const ruta = pathToFileURL('dist/lambdas/programador.js').href;
    const { handler } = (await import(ruta)) as typeof import('../src/lambdas/programador.ts');
    return handler({ fecha });
  }
  // La respuesta de la Lambda va a stderr, para no mezclarla con lo que escribe la CLI.
  const { stdout: error, stderr: respuesta } = await promisify(execFile)('aws', [
    'lambda', 'invoke', '--function-name', funcion, '--payload', JSON.stringify({ fecha }),
    '--cli-binary-format', 'raw-in-base64-out', '--cli-read-timeout', '130',
    '--query', 'FunctionError', '--output', 'text', '/dev/stderr',
  ]);
  if (error.trim() !== 'None') throw new Error(`programador falló: ${respuesta}`);
  return JSON.parse(respuesta) as ResumenProgramacion;
}

const sqs = new SQSClient();

async function mensajesEn(QueueUrl: string): Promise<number> {
  const { Attributes: a = {} } = await sqs.send(new GetQueueAttributesCommand({
    QueueUrl, AttributeNames: ['ApproximateNumberOfMessages', 'ApproximateNumberOfMessagesNotVisible'],
  }));
  return Number(a['ApproximateNumberOfMessages']) + Number(a['ApproximateNumberOfMessagesNotVisible']);
}

/** SQS da cifras aproximadas y a veces dice cero antes de tiempo: se exige verla vacía 30 segundos. */
async function esperarColaVacia(url: string): Promise<void> {
  for (let vacia = 0; vacia < 30; await esperar(1000)) vacia = (await mensajesEn(url)) === 0 ? vacia + 1 : 0;
}

async function ronda(fecha: string, conFallos: boolean): Promise<void> {
  if (!FECHAS.includes(fecha)) throw new Error(`Usa una de estas fechas: ${FECHAS.join(', ')}`);
  const cola = process.env['COLA_URL'] ?? '';
  const receptor = new ReceptorWebhook();
  const yaFallaron = new Set<string>();
  if (conFallos) {
    receptor.debeFallar = (titulo) => {
      if (!titulo.endsWith('0') || yaFallaron.has(titulo)) return false;
      yaFallaron.add(titulo);
      return true;
    };
  }

  let inicio = 0;
  const aceptadas: number[] = [];
  receptor.alRecibir = ({ status }) => {
    if (status === 204) aceptadas.push(performance.now() - inicio);
  };
  await new Promise<void>((listo) => receptor.servidor.listen(4000, '127.0.0.1', listo));

  const dlqAntes = await mensajesEn(`${cola}-dlq`);
  inicio = performance.now();
  const { revisadas, encoladas } = await programar(fecha);
  const programacion = performance.now() - inicio;
  await esperarColaVacia(cola);

  const recibidas = receptor.recepciones;
  console.log({
    fecha,
    revisadas,
    encoladas,
    programacion: segundos(programacion),
    recibidos: recibidas.length,
    rechazados503: recibidas.filter(({ status }) => status === 503).length,
    aceptadosUnicos: new Set(recibidas.filter(({ status }) => status === 204).map(({ clave }) => clave)).size,
    duplicados: recibidas.filter(({ repetida }) => repetida).length,
    enviadosA: aceptadas.length === 0 ? 'ninguno' : {
      mitad: segundos(percentil(aceptadas, 50)), p95: segundos(percentil(aceptadas, 95)), ultimo: segundos(Math.max(...aceptadas)),
    },
    nuevosEnDlq: (await mensajesEn(`${cola}-dlq`)) - dlqAntes,
  });
  receptor.servidor.close();
  receptor.servidor.closeAllConnections();
}

const [accion, valor = ''] = process.argv.slice(2);
if (accion === 'cargar') void cargar(Number(valor || 1000));
else if (accion === 'ronda') void ronda(valor, process.argv.includes('--fallos'));
else throw new Error('Usa: cargar <cantidad> | ronda <fecha> [--fallos]');
