import {
  DeleteMessageCommand, ReceiveMessageCommand, type SQSClient,
} from '@aws-sdk/client-sqs';
import type { SQSBatchResponse, SQSEvent, SQSRecord } from 'aws-lambda';

type Handler = (evento: SQSEvent) => Promise<SQSBatchResponse>;

/**
 * Hace lo que AWS hace entre SQS y Lambda: recibe un lote, llama al handler y borra solo los
 * mensajes que no fallaron. Los demás reaparecen al terminar su tiempo de visibilidad.
 */
export async function entregarLote(cliente: SQSClient, colaUrl: string, handler: Handler): Promise<number> {
  const { Messages = [] } = await cliente.send(new ReceiveMessageCommand({
    QueueUrl: colaUrl,
    MaxNumberOfMessages: 5,
    WaitTimeSeconds: 1,
    MessageSystemAttributeNames: ['All'],
  }));
  if (Messages.length === 0) return 0;

  const Records = Messages.map((mensaje) => ({
    messageId: mensaje.MessageId,
    receiptHandle: mensaje.ReceiptHandle,
    body: mensaje.Body,
    attributes: mensaje.Attributes,
    messageAttributes: {},
    eventSource: 'aws:sqs',
  }) as SQSRecord);
  const { batchItemFailures } = await handler({ Records });

  const fallidos = new Set(batchItemFailures.map(({ itemIdentifier }) => itemIdentifier));
  await Promise.all(Records.filter(({ messageId }) => !fallidos.has(messageId)).map(({ receiptHandle }) =>
    cliente.send(new DeleteMessageCommand({ QueueUrl: colaUrl, ReceiptHandle: receiptHandle }))));
  return Records.length;
}
