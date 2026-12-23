import { randomUUID } from 'node:crypto';
import { DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { crearTabla } from '../../scripts/tabla-local.ts';
import { conectarTabla, type Tabla } from '../../src/infraestructura/dynamodb/tabla';

// Valores fijos: las pruebas nunca usan las credenciales ni la cuenta de AWS del equipo.
process.env['AWS_REGION'] = 'us-east-1';
process.env['AWS_ACCESS_KEY_ID'] = 'local';
process.env['AWS_SECRET_ACCESS_KEY'] = 'local';
delete process.env['AWS_SESSION_TOKEN'];
delete process.env['AWS_PROFILE'];

export const ENDPOINT = 'http://127.0.0.1:8000';

/** Cada archivo de pruebas usa su propia tabla, así pueden correr en paralelo. */
export async function tablaDePrueba(): Promise<{ tabla: Tabla; borrar: () => Promise<void> }> {
  const nombre = `prueba-${randomUUID()}`;
  const cliente = new DynamoDBClient({ endpoint: ENDPOINT });
  await crearTabla(cliente, nombre);
  const tabla = conectarTabla(nombre, ENDPOINT);
  return {
    tabla,
    borrar: async () => {
      await cliente.send(new DeleteTableCommand({ TableName: nombre }));
      cliente.destroy();
      tabla.cliente.destroy();
    },
  };
}
