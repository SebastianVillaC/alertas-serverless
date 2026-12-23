import { pathToFileURL } from 'node:url';
import { SQSClient } from '@aws-sdk/client-sqs';
import { entregarLote } from './simular-sqs.ts';

/** Reemplaza en local la conexión entre SQS y la Lambda `notificador`. */
async function consumir(): Promise<void> {
  const ruta = pathToFileURL('dist/lambdas/notificador.js').href;
  const { handler } = (await import(ruta)) as typeof import('../src/lambdas/notificador.ts');
  const cliente = new SQSClient();
  console.log('[notificador] esperando mensajes');
  for (;;) await entregarLote(cliente, process.env['COLA_URL'] ?? '', handler);
}

void consumir();
