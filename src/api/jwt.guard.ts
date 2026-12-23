import type { IncomingMessage } from 'node:http';
import {
  Injectable, SetMetadata, UnauthorizedException, type CanActivate, type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { JWT } from '../infraestructura/jwt';

const PUBLICA = 'publica';

/** Permite usar una ruta sin token. Todas las demás lo exigen. */
export const Publica = () => SetMetadata(PUBLICA, true);

@Injectable()
export class JwtGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(PUBLICA, [contexto.getHandler(), contexto.getClass()])) {
      return true;
    }
    const encabezado = contexto.switchToHttp().getRequest<IncomingMessage>().headers.authorization ?? '';
    const token = /^Bearer (\S+)$/i.exec(encabezado)?.[1];
    if (token === undefined) throw new UnauthorizedException('Falta el token de acceso');
    try {
      await this.jwt.verifyAsync(token, {
        algorithms: [JWT.algoritmo],
        issuer: JWT.emisor,
        audience: JWT.audiencia,
        // También rechaza tokens emitidos sin vencimiento.
        maxAge: JWT.vigencia,
      });
      return true;
    } catch {
      throw new UnauthorizedException('El token no es válido o ya venció');
    }
  }
}
