import {
  CreateTableCommand, ResourceInUseException, type DynamoDBClient,
} from '@aws-sdk/client-dynamodb';

/** Crea la tabla en DynamoDB Local. En AWS la creará Terraform con las mismas claves. */
export async function crearTabla(cliente: DynamoDBClient, nombre: string): Promise<void> {
  const texto = (AttributeName: string) => ({ AttributeName, AttributeType: 'S' as const });
  const claves = (pk: string, sk: string) => [
    { AttributeName: pk, KeyType: 'HASH' as const },
    { AttributeName: sk, KeyType: 'RANGE' as const },
  ];
  try {
    await cliente.send(new CreateTableCommand({
      TableName: nombre,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [texto('PK'), texto('SK'), texto('GSI1PK'), texto('GSI1SK')],
      KeySchema: claves('PK', 'SK'),
      GlobalSecondaryIndexes: [
        { IndexName: 'GSI1', KeySchema: claves('GSI1PK', 'GSI1SK'), Projection: { ProjectionType: 'ALL' } },
      ],
    }));
  } catch (error) {
    if (!(error instanceof ResourceInUseException)) throw error;
  }
}
