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
  readonly webhookUrl: string;
  readonly webhookEsperaMs: number;
  readonly reservaMs: number;
}

export function configuracionApi(env: Entorno = process.env): ConfiguracionApi {
  const secretoJwt = obligatoria(env, 'JWT_SECRETO');
  if (Buffer.byteLength(secretoJwt) < 32) throw new Error('JWT_SECRETO debe tener al menos 32 bytes');
  return { ...configuracionTabla(env), secretoJwt };
}

export function configuracionProgramador(env: Entorno = process.env): ConfiguracionProgramador {
  return { ...configuracionTabla(env), colaUrl: obligatoria(env, 'COLA_URL') };
}

export function configuracionNotificador(env: Entorno = process.env): ConfiguracionNotificador {
  const webhookUrl = obligatoria(env, 'WEBHOOK_URL');
  const { protocol, hostname } = new URL(webhookUrl);
  // El aviso lleva datos personales: sin cifrar, solo dentro del mismo equipo.
  if (protocol !== 'https:' && hostname !== '127.0.0.1') throw new Error('WEBHOOK_URL debe usar https');

  const webhookEsperaMs = positiva(env, 'WEBHOOK_ESPERA_MS');
  const reservaMs = positiva(env, 'RESERVA_MS');
  if (reservaMs <= webhookEsperaMs) throw new Error('RESERVA_MS debe ser mayor que WEBHOOK_ESPERA_MS');
  return { ...configuracionTabla(env), webhookUrl, webhookEsperaMs, reservaMs };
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
