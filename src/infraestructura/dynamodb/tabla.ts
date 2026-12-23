import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, type QueryCommandInput, type QueryCommandOutput } from '@aws-sdk/lib-dynamodb';
import type { Pagina } from '../../aplicacion/puertos';
import { ErrorDeValidacion } from '../../dominio/errores';

export const POR_PAGINA = 20;

/** Conexión a la tabla única. El cliente se comparte entre los repositorios. */
export interface Tabla {
  readonly cliente: DynamoDBDocumentClient;
  readonly nombre: string;
}

export type Item = Record<string, unknown>;

export function conectarTabla(nombre: string, endpoint?: string): Tabla {
  const cliente = new DynamoDBClient(endpoint === undefined ? {} : { endpoint });
  return { cliente: DynamoDBDocumentClient.from(cliente), nombre };
}

export const esCondicionFallida = (error: unknown): error is ConditionalCheckFailedException =>
  error instanceof ConditionalCheckFailedException;

/**
 * Qué se consulta: una partición de la tabla o del índice, y opcionalmente un prefijo de la
 * clave de ordenamiento.
 */
export interface Particion {
  readonly indice?: 'GSI1';
  readonly valor: string;
  readonly prefijo?: string;
  readonly descendente?: boolean;
}

export async function consultarPagina<T>(
  tabla: Tabla, particion: Particion, aEntidad: (item: Item) => T, cursor?: string,
): Promise<Pagina<T>> {
  const { Items = [], LastEvaluatedKey } = await tabla.cliente.send(new QueryCommand({
    ...consulta(tabla, particion),
    Limit: POR_PAGINA,
    ...(cursor !== undefined && { ExclusiveStartKey: leerCursor(cursor, particion) }),
  }));
  return {
    elementos: Items.map(aEntidad),
    cursor: LastEvaluatedKey ? Buffer.from(JSON.stringify(LastEvaluatedKey)).toString('base64url') : null,
  };
}

/** Recorre toda la partición, página por página, sin cargarla completa en memoria. */
export async function* recorrer(tabla: Tabla, particion: Particion): AsyncIterable<Item> {
  let desde: Item | undefined;
  do {
    const pagina: QueryCommandOutput = await tabla.cliente.send(new QueryCommand({
      ...consulta(tabla, particion),
      ...(desde && { ExclusiveStartKey: desde }),
    }));
    yield* pagina.Items ?? [];
    desde = pagina.LastEvaluatedKey;
  } while (desde);
}

function consulta(tabla: Tabla, { indice, valor, prefijo, descendente }: Particion): QueryCommandInput {
  const [pk, sk] = indice ? ['GSI1PK', 'GSI1SK'] : ['PK', 'SK'];
  return {
    TableName: tabla.nombre,
    ...(indice && { IndexName: indice }),
    KeyConditionExpression: `${pk} = :pk${prefijo === undefined ? '' : ` AND begins_with(${sk}, :sk)`}`,
    ExpressionAttributeValues: { ':pk': valor, ...(prefijo !== undefined && { ':sk': prefijo }) },
    ScanIndexForward: !descendente,
  };
}

/** El cursor viene del cliente: se acepta solo si apunta a la misma partición que se consulta. */
function leerCursor(cursor: string, { indice, valor, prefijo = '' }: Particion): Record<string, string> {
  const campos = indice ? ['PK', 'SK', 'GSI1PK', 'GSI1SK'] : ['PK', 'SK'];
  try {
    const clave = JSON.parse(Buffer.from(cursor, 'base64url').toString()) as Record<string, unknown>;
    const valida =
      Object.keys(clave).length === campos.length &&
      campos.every((campo) => typeof clave[campo] === 'string' && clave[campo] !== '') &&
      clave[indice ? 'GSI1PK' : 'PK'] === valor &&
      (clave[indice ? 'GSI1SK' : 'SK'] as string).startsWith(prefijo);
    if (valida) return clave as Record<string, string>;
  } catch {
    // No era JSON: se informa igual que cualquier otro cursor inválido.
  }
  throw new ErrorDeValidacion('cursor', 'El cursor no es válido para esta consulta');
}
