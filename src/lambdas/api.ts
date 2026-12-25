import { ConsoleLogger } from '@nestjs/common';
import serverlessExpress from '@codegenie/serverless-express';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2, Context } from 'aws-lambda';
import { crearApp } from '../api/crear-app';
import { configuracionApi } from '../infraestructura/configuracion';
import { leerSecreto } from '../infraestructura/parametro';

type Handler = (evento: APIGatewayProxyEventV2, contexto: Context) => Promise<APIGatewayProxyResultV2>;

async function iniciar(): Promise<Handler> {
  const configuracion = configuracionApi({ ...process.env, JWT_SECRETO: await leerSecreto(process.env['JWT_PARAMETRO']) });
  const app = await crearApp(configuracion, new ConsoleLogger({ json: true, logLevels: ['warn', 'error'] }));
  await app.init();
  return serverlessExpress({ app: app.getHttpAdapter().getInstance() as never }) as unknown as Handler;
}

// Empieza durante el arranque en frío; las peticiones siguientes reutilizan la misma aplicación.
const preparada = iniciar();

export const handler: Handler = async (evento, contexto) => (await preparada)(evento, contexto);
