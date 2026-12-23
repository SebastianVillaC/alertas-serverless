import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { crearTabla } from './tabla-local.ts';

const { TABLA, DYNAMODB_ENDPOINT } = process.env;
// Sin endpoint, el SDK iría a AWS y crearía una tabla real.
if (!TABLA || !DYNAMODB_ENDPOINT) throw new Error('Faltan TABLA y DYNAMODB_ENDPOINT; copia .env.example como .env');

void crearTabla(new DynamoDBClient({ endpoint: DYNAMODB_ENDPOINT }), TABLA).then(() => {
  console.log(`Tabla ${TABLA} lista`);
});
