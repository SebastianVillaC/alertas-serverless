import { GetQueueAttributesCommand, SQSClient } from '@aws-sdk/client-sqs';

async function ver(): Promise<void> {
  const cliente = new SQSClient();
  const url = process.env['COLA_URL'] ?? '';
  for (const [nombre, QueueUrl] of [['avisos', url], ['avisos-dlq', `${url}-dlq`]] as const) {
    const { Attributes: a = {} } = await cliente.send(
      new GetQueueAttributesCommand({ QueueUrl, AttributeNames: ['All'] }),
    );
    const ocultos = a['ApproximateNumberOfMessagesNotVisible'];
    console.log(`${nombre}: ${a['ApproximateNumberOfMessages']} en espera, ${ocultos} en proceso`);
  }
}

void ver();
