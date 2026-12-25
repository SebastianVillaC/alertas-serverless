import type { SQSBatchResponse, SQSEvent, SQSRecord } from 'aws-lambda';
import { ProcesarAviso } from '../aplicacion/procesar-aviso';
import { configuracionNotificador } from '../infraestructura/configuracion';
import { NotificadorCorreoResend } from '../infraestructura/correo-resend';
import { RepositorioEnviosDynamo } from '../infraestructura/dynamodb/repositorio-envios';
import { RepositorioReglasDynamo } from '../infraestructura/dynamodb/repositorio-reglas';
import { RepositorioTareasDynamo } from '../infraestructura/dynamodb/repositorio-tareas';
import { conectarTabla } from '../infraestructura/dynamodb/tabla';
import { leerSecreto } from '../infraestructura/parametro';
import { registrar } from '../infraestructura/registro';
import { RelojDelSistema } from '../infraestructura/reloj';
import { leerMensaje } from '../infraestructura/sqs/mensaje';
import { NotificadorWebhook } from '../infraestructura/webhook';

async function iniciar(): Promise<ProcesarAviso> {
  // Con webhook no hay clave que leer.
  const RESEND_CLAVE = process.env['CANAL'] === 'correo' ? await leerSecreto(process.env['RESEND_PARAMETRO']) : undefined;
  const { destino, esperaMs, reservaMs, ...datos } = configuracionNotificador({ ...process.env, RESEND_CLAVE });
  const tabla = conectarTabla(datos.tabla, datos.endpointDynamo);
  return new ProcesarAviso(
    new RepositorioTareasDynamo(tabla),
    new RepositorioReglasDynamo(tabla),
    new RepositorioEnviosDynamo(tabla),
    destino.canal === 'correo'
      ? new NotificadorCorreoResend(destino.clave, destino.remitente, esperaMs)
      : new NotificadorWebhook(destino.url, esperaMs),
    new RelojDelSistema(),
    reservaMs,
  );
}

// Empieza durante el arranque en frío; las invocaciones siguientes reutilizan el resultado.
const preparado = iniciar();

/** Devuelve solo los mensajes que fallaron: SQS borra los demás y reintenta esos. */
export const handler = async ({ Records }: SQSEvent): Promise<SQSBatchResponse> => {
  // Fuera del bloque que captura errores: una configuración inválida debe activar la alarma.
  const procesar = await preparado;
  const salieronBien = await Promise.all(Records.map((mensaje) => procesarMensaje(procesar, mensaje)));
  return {
    batchItemFailures: Records
      .filter((_mensaje, i) => !salieronBien[i])
      .map(({ messageId }) => ({ itemIdentifier: messageId })),
  };
};

/** Nunca lanza un error: así, un mensaje con problemas no hace repetir todo el lote. */
async function procesarMensaje(
  procesar: ProcesarAviso, { messageId, body, attributes }: SQSRecord,
): Promise<boolean> {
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
