import type { MensajeAviso } from '../../aplicacion/puertos';
import { crearFecha } from '../../dominio/fecha';

export const escribirMensaje = ({ tareaId, reglaId, fechaAviso }: MensajeAviso): string =>
  JSON.stringify({ tareaId, reglaId, fechaAviso });

export function leerMensaje(cuerpo: string): MensajeAviso {
  const { tareaId, reglaId, fechaAviso } = leerObjeto(cuerpo);
  if (typeof tareaId !== 'string' || typeof reglaId !== 'string' || typeof fechaAviso !== 'string') {
    throw new Error('Al mensaje le faltan datos');
  }
  return { tareaId, reglaId, fechaAviso: crearFecha(fechaAviso) };
}

function leerObjeto(cuerpo: string): Record<string, unknown> {
  try {
    // `Object` evita fallar al desestructurar si el JSON es `null`.
    return Object(JSON.parse(cuerpo)) as Record<string, unknown>;
  } catch {
    // El error original incluye parte del contenido, que no debe llegar a los logs.
    throw new Error('El mensaje no es JSON');
  }
}
