import { ValidateIf, type ValidationError } from 'class-validator';

/** A diferencia de `@IsOptional`, solo permite omitir el campo: un `null` se rechaza. */
export const SiEstaPresente = () => ValidateIf((_objeto, valor) => valor !== undefined);

const MENSAJES: Record<string, string> = {
  isString: 'debe ser texto',
  isNotEmpty: 'es obligatorio',
  maxLength: 'es demasiado largo',
  isEmail: 'debe ser un correo válido',
  isUuid: 'debe ser un UUID',
  isObject: 'debe ser un objeto',
  isArray: 'debe ser una lista',
  arrayMaxSize: 'tiene demasiados elementos',
  isInt: 'debe ser un número entero',
  min: 'es demasiado pequeño',
  max: 'es demasiado grande',
  isBoolean: 'debe ser true o false',
  isIn: 'no es una opción válida',
  whitelistValidation: 'no se reconoce',
};

export interface ErrorDeCampo {
  readonly campo: string;
  readonly mensaje: string;
}

export function aErroresDeCampo(errores: ValidationError[], prefijo = ''): ErrorDeCampo[] {
  return errores.flatMap(({ property, constraints = {}, children = [] }) => [
    ...Object.entries(constraints).map(([tipo, original]) => ({
      campo: prefijo + property,
      mensaje: MENSAJES[tipo] ?? original,
    })),
    ...aErroresDeCampo(children, `${prefijo}${property}.`),
  ]);
}
