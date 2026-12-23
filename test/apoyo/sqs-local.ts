import { randomUUID } from 'node:crypto';
import {
  CreateQueueCommand, DeleteQueueCommand, GetQueueAttributesCommand, ReceiveMessageCommand, SQSClient,
} from '@aws-sdk/client-sqs';

export interface ColasDePrueba {
  readonly cliente: SQSClient;
  readonly url: string;
  /** Mensajes en la cola principal, visibles u ocultos. */
  pendientes(): Promise<number>;
  /** Extrae lo que haya en la DLQ. */
  leerDlq(): Promise<string[]>;
  borrar(): Promise<void>;
}

/** Cola y DLQ propias por archivo de pruebas, con 1 segundo de visibilidad y 3 intentos. */
export async function colasDePrueba(): Promise<ColasDePrueba> {
  const cliente = new SQSClient({ endpoint: 'http://127.0.0.1:9324' });
  const nombre = `prueba-${randomUUID()}`;
  const crear = async (QueueName: string, Attributes: Record<string, string>): Promise<string> =>
    (await cliente.send(new CreateQueueCommand({ QueueName, Attributes }))).QueueUrl ?? '';

  const dlq = await crear(`${nombre}-dlq`, {});
  const { Attributes } = await cliente.send(
    new GetQueueAttributesCommand({ QueueUrl: dlq, AttributeNames: ['QueueArn'] }),
  );
  const url = await crear(nombre, {
    VisibilityTimeout: '1',
    RedrivePolicy: JSON.stringify({ deadLetterTargetArn: Attributes?.['QueueArn'], maxReceiveCount: 3 }),
  });

  return {
    cliente,
    url,
    pendientes: async () => {
      const { Attributes: a = {} } = await cliente.send(
        new GetQueueAttributesCommand({ QueueUrl: url, AttributeNames: ['All'] }),
      );
      return Number(a['ApproximateNumberOfMessages']) + Number(a['ApproximateNumberOfMessagesNotVisible']);
    },
    leerDlq: async () => {
      const { Messages = [] } = await cliente.send(
        new ReceiveMessageCommand({ QueueUrl: dlq, MaxNumberOfMessages: 10 }),
      );
      return Messages.map(({ Body = '' }) => Body);
    },
    borrar: async () => {
      await Promise.all([url, dlq].map((QueueUrl) => cliente.send(new DeleteQueueCommand({ QueueUrl }))));
      cliente.destroy();
    },
  };
}
