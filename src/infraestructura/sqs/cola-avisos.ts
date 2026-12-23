import { setTimeout as esperar } from 'node:timers/promises';
import { SendMessageBatchCommand, type SQSClient } from '@aws-sdk/client-sqs';
import type { ColaAvisos, MensajeAviso } from '../../aplicacion/puertos';
import { escribirMensaje } from './mensaje';

const MAXIMO_POR_LOTE = 10;
const INTENTOS = 3;

export class ColaAvisosSqs implements ColaAvisos {
  constructor(
    private readonly cliente: SQSClient,
    private readonly url: string,
  ) {}

  async encolar(mensajes: readonly MensajeAviso[]): Promise<void> {
    let rechazados = 0;
    for (let i = 0; i < mensajes.length; i += MAXIMO_POR_LOTE) {
      rechazados += await this.enviarLote(mensajes.slice(i, i + MAXIMO_POR_LOTE));
    }
    // Se falla al final, para que un lote con problemas no impida enviar los demás.
    if (rechazados > 0) throw new Error(`SQS rechazó ${rechazados} de ${mensajes.length} avisos`);
  }

  /** SQS puede responder 200 y aun así rechazar parte del lote. Devuelve cuántos no se enviaron. */
  private async enviarLote(lote: readonly MensajeAviso[]): Promise<number> {
    let pendientes = lote.map((mensaje, i) => ({ Id: String(i), MessageBody: escribirMensaje(mensaje) }));
    for (let intento = 1; intento <= INTENTOS && pendientes.length > 0; intento++) {
      if (intento > 1) await esperar(100 * 2 ** intento);
      const { Failed = [] } = await this.cliente.send(
        new SendMessageBatchCommand({ QueueUrl: this.url, Entries: pendientes }),
      );
      const fallidos = new Set(Failed.map(({ Id }) => Id));
      pendientes = pendientes.filter(({ Id }) => fallidos.has(Id));
    }
    return pendientes.length;
  }
}
