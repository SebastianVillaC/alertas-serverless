import 'reflect-metadata';
import { ValidationPipe, type LoggerService, type LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ConfiguracionApi } from '../infraestructura/configuracion';
import { ApiModule } from './api.module';
import { aErroresDeCampo } from './dto/validadores';
import { EntradaInvalida } from './problema';

/** La misma aplicación para el servidor local, las pruebas y la Lambda. */
export async function crearApp(
  configuracion: ConfiguracionApi, logger: LoggerService | LogLevel[] = ['log', 'warn', 'error'],
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(ApiModule.con(configuracion), { logger });
  app.disable('x-powered-by');
  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    exceptionFactory: (errores) => new EntradaInvalida(aErroresDeCampo(errores)),
  }));
  return app;
}
