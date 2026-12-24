import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { ConsoleLogger } from '@nestjs/common';
import serverlessExpress from '@codegenie/serverless-express';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2, Context } from 'aws-lambda';
import { crearApp } from '../api/crear-app';
import { configuracionApi } from '../infraestructura/configuracion';

type Handler = (evento: APIGatewayProxyEventV2, contexto: Context) => Promise<APIGatewayProxyResultV2>;

/** El secreto se lee al arrancar. Así no aparece en la configuración de la Lambda ni en Terraform. */
async function leerSecretoJwt(): Promise<string> {
  const { Parameter } = await new SSMClient().send(
    new GetParameterCommand({ Name: process.env['JWT_PARAMETRO'], WithDecryption: true }),
  );
  return Parameter?.Value ?? '';
}

async function iniciar(): Promise<Handler> {
  const configuracion = configuracionApi({ ...process.env, JWT_SECRETO: await leerSecretoJwt() });
  const app = await crearApp(configuracion, new ConsoleLogger({ json: true, logLevels: ['warn', 'error'] }));
  await app.init();
  return serverlessExpress({ app: app.getHttpAdapter().getInstance() as never }) as unknown as Handler;
}

// Empieza durante el arranque en frío; las peticiones siguientes reutilizan la misma aplicación.
const preparada = iniciar();

export const handler: Handler = async (evento, contexto) => (await preparada)(evento, contexto);
