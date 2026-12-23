import 'reflect-metadata';
import { JwtService } from '@nestjs/jwt';
import { JWT } from '../src/infraestructura/jwt.ts';

export function emitirToken(secreto: string): string {
  return new JwtService().sign({ sub: 'usuario-de-prueba' }, {
    secret: secreto,
    algorithm: JWT.algoritmo,
    issuer: JWT.emisor,
    audience: JWT.audiencia,
    expiresIn: JWT.vigencia,
  });
}

export function secretoDelEntorno(): string {
  const secreto = process.env['JWT_SECRETO'];
  if (!secreto) throw new Error('Falta JWT_SECRETO; copia .env.example como .env');
  return secreto;
}
