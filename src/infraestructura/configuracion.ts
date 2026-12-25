type Entorno = NodeJS.ProcessEnv;

/** Cada Lambda lee solo lo que usa, y falla al arrancar si le falta algo. */
export interface ConfiguracionTabla {
  readonly tabla: string;
  /** Solo en local; en AWS el SDK elige el servicio de la región. */
  readonly endpointDynamo?: string;
}

export interface ConfiguracionApi extends ConfiguracionTabla {
  readonly secretoJwt: string;
}

export interface ConfiguracionProgramador extends ConfiguracionTabla {
  readonly colaUrl: string;
}

export interface ConfiguracionNotificador extends ConfiguracionTabla {
  readonly destino: Destino;
  readonly esperaMs: number;
  readonly reservaMs: number;
}

export type Destino =
  | { readonly canal: 'webhook'; readonly url: string }
  | { readonly canal: 'correo'; readonly remitente: string; readonly clave: string };

export function configuracionApi(env: Entorno = process.env): ConfiguracionApi {
  const secretoJwt = obligatoria(env, 'JWT_SECRETO');
  if (Buffer.byteLength(secretoJwt) < 32) throw new Error('JWT_SECRETO debe tener al menos 32 bytes');
  return { ...configuracionTabla(env), secretoJwt };
}

export function configuracionProgramador(env: Entorno = process.env): ConfiguracionProgramador {
  return { ...configuracionTabla(env), colaUrl: obligatoria(env, 'COLA_URL') };
}

export function configuracionNotificador(env: Entorno = process.env): ConfiguracionNotificador {
  const esperaMs = positiva(env, 'ENVIO_ESPERA_MS');
  const reservaMs = positiva(env, 'RESERVA_MS');
  if (reservaMs <= esperaMs) throw new Error('RESERVA_MS debe ser mayor que ENVIO_ESPERA_MS');
  return { ...configuracionTabla(env), destino: configuracionDestino(env), esperaMs, reservaMs };
}

function configuracionDestino(env: Entorno): Destino {
  const canal = env['CANAL'] || 'webhook';
  if (canal === 'correo') {
    return { canal, remitente: obligatoria(env, 'CORREO_REMITENTE'), clave: obligatoria(env, 'RESEND_CLAVE') };
  }
  if (canal !== 'webhook') throw new Error('CANAL debe ser webhook o correo');

  const url = obligatoria(env, 'WEBHOOK_URL');
  const { protocol, hostname } = new URL(url);
  // El aviso lleva datos personales: sin cifrar, solo dentro del mismo equipo.
  if (protocol !== 'https:' && hostname !== '127.0.0.1') throw new Error('WEBHOOK_URL debe usar https');
  return { canal, url };
}

function configuracionTabla(env: Entorno): ConfiguracionTabla {
  const endpointDynamo = env['DYNAMODB_ENDPOINT'];
  return { tabla: obligatoria(env, 'TABLA'), ...(endpointDynamo && { endpointDynamo }) };
}

function obligatoria(env: Entorno, nombre: string): string {
  const valor = env[nombre];
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre}`);
  return valor;
}

function positiva(env: Entorno, nombre: string): number {
  const valor = Number(obligatoria(env, nombre));
  if (!Number.isInteger(valor) || valor <= 0) throw new Error(`${nombre} debe ser un entero positivo`);
  return valor;
}
