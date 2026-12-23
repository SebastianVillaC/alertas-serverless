import type { SQSBatchResponse, SQSEvent, SQSRecord } from 'aws-lambda';
import { ProcesarAviso } from '../aplicacion/procesar-aviso';
import { configuracionNotificador } from '../infraestructura/configuracion';
import { RepositorioEnviosDynamo } from '../infraestructura/dynamodb/repositorio-envios';
import { RepositorioReglasDynamo } from '../infraestructura/dynamodb/repositorio-reglas';
import { RepositorioTareasDynamo } from '../infraestructura/dynamodb/repositorio-tareas';
import { conectarTabla } from '../infraestructura/dynamodb/tabla';
import { registrar } from '../infraestructura/registro';
import { RelojDelSistema } from '../infraestructura/reloj';
import { leerMensaje } from '../infraestructura/sqs/mensaje';
import { NotificadorWebhook } from '../infraestructura/webhook';

const configuracion = configuracionNotificador();
const tabla = conectarTabla(configuracion.tabla, configuracion.endpointDynamo);
const procesar = new ProcesarAviso(
  new RepositorioTareasDynamo(tabla),
  new RepositorioReglasDynamo(tabla),
  new RepositorioEnviosDynamo(tabla),
  new NotificadorWebhook(configuracion.webhookUrl, configuracion.webhookEsperaMs),
  new RelojDelSistema(),
  configuracion.reservaMs,
);

/** Devuelve solo los mensajes que fallaron: SQS borra los demás y reintenta esos. */
export const handler = async ({ Records }: SQSEvent): Promise<SQSBatchResponse> => {
  const salieronBien = await Promise.all(Records.map(procesarMensaje));
  return {
    batchItemFailures: Records
      .filter((_mensaje, i) => !salieronBien[i])
      .map(({ messageId }) => ({ itemIdentifier: messageId })),
  };
};

/** Nunca lanza un error: así, un mensaje con problemas no hace repetir todo el lote. */
async function procesarMensaje({ messageId, body, attributes }: SQSRecord): Promise<boolean> {
  let contexto: Record<string, string | number> = {
    mensajeId: messageId, intento: Number(attributes.ApproximateReceiveCount),
  };
  try {
    const mensaje = leerMensaje(body);
    contexto = { ...contexto, ...mensaje };
    const resultado = await procesar.ejecutar(mensaje);
    registrar('info', 'aviso_procesado', { ...contexto, resultado });
    return true;
  } catch (error) {
    registrar('error', 'aviso_fallido', {
      ...contexto, error: error instanceof Error ? error.message : 'Error desconocido',
    });
    return false;
  }
}
