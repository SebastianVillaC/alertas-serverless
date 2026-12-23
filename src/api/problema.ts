import { STATUS_CODES, type ServerResponse } from 'node:http';
import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ConflictoDeVersion, ErrorDeValidacion, NoEncontrado } from '../dominio/errores';
import type { ErrorDeCampo } from './dto/validadores';

class CampoInvalido implements ErrorDeCampo {
  @ApiProperty() campo!: string;
  @ApiProperty() mensaje!: string;
}

/** Formato de todos los errores: Problem Details, RFC 9457. */
export class Problema {
  @ApiProperty({ example: 'about:blank' }) type!: string;
  @ApiProperty({ example: 'Bad Request' }) title!: string;
  @ApiProperty({ example: 400 }) status!: number;
  @ApiProperty() detail!: string;
  @ApiPropertyOptional({ type: [CampoInvalido] }) errores?: readonly CampoInvalido[];
}

/** Entrada rechazada por los DTO, con todos los campos que fallaron. */
export class EntradaInvalida extends Error {
  constructor(readonly errores: readonly ErrorDeCampo[]) {
    super('La entrada no es válida');
  }
}

@Catch()
export class FiltroDeProblemas implements ExceptionFilter {
  private readonly logger = new Logger(FiltroDeProblemas.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const problema = this.traducir(error);
    const respuesta = host.switchToHttp().getResponse<ServerResponse>();
    if (problema.status === 401) respuesta.setHeader('WWW-Authenticate', 'Bearer');
    respuesta.statusCode = problema.status;
    respuesta.setHeader('Content-Type', 'application/problem+json; charset=utf-8');
    respuesta.end(JSON.stringify(problema));
  }

  private traducir(error: unknown): Problema {
    if (error instanceof EntradaInvalida) return crear(400, error.message, error.errores);
    if (error instanceof ErrorDeValidacion) {
      return crear(400, 'La entrada no es válida', [{ campo: error.campo, mensaje: error.message }]);
    }
    if (error instanceof NoEncontrado) return crear(404, error.message);
    if (error instanceof ConflictoDeVersion) return crear(409, error.message);
    if (error instanceof HttpException && error.getStatus() < 500) {
      return crear(error.getStatus(), error.message);
    }
    // El detalle queda en los logs; al cliente no se le muestran datos internos.
    this.logger.error(error instanceof Error ? error.stack : String(error));
    return crear(500, 'Ocurrió un error inesperado');
  }
}

const crear = (status: number, detail: string, errores?: readonly ErrorDeCampo[]): Problema => ({
  type: 'about:blank',
  title: STATUS_CODES[status] ?? 'Error',
  status,
  detail,
  ...(errores && { errores }),
});
