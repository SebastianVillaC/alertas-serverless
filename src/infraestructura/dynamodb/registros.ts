import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { esCondicionFallida, type Item, type Tabla } from './tabla';

/** Operaciones comunes de tareas y reglas: un registro por id, protegido por su versión. */
export async function leer(tabla: Tabla, pk: string): Promise<Item | null> {
  const { Item: item } = await tabla.cliente.send(new GetCommand({
    TableName: tabla.nombre,
    Key: { PK: pk, SK: 'META' },
    ConsistentRead: true,
  }));
  return item ?? null;
}

export async function insertar(tabla: Tabla, item: Item): Promise<void> {
  await tabla.cliente.send(new PutCommand({
    TableName: tabla.nombre,
    Item: item,
    ConditionExpression: 'attribute_not_exists(PK)',
  }));
}

/** Devuelve `false` si el registro ya no tiene la versión que se leyó. */
export async function reemplazar(tabla: Tabla, item: Item, versionLeida: number): Promise<boolean> {
  try {
    await tabla.cliente.send(new PutCommand({
      TableName: tabla.nombre,
      Item: item,
      ConditionExpression: '#version = :version',
      ExpressionAttributeNames: { '#version': 'version' },
      ExpressionAttributeValues: { ':version': versionLeida },
    }));
    return true;
  } catch (error) {
    if (esCondicionFallida(error)) return false;
    throw error;
  }
}
