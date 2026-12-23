/** Base de los errores esperados del negocio. Los demás errores son fallos técnicos. */
export abstract class ErrorDeNegocio extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = new.target.name;
  }
}

export class ErrorDeValidacion extends ErrorDeNegocio {
  constructor(
    readonly campo: string,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export class NoEncontrado extends ErrorDeNegocio {
  constructor(entidad: 'tarea' | 'regla', id: string) {
    super(`No existe la ${entidad} ${id}`);
  }
}

/** Alguien cambió el registro después de que lo leímos. */
export class ConflictoDeVersion extends ErrorDeNegocio {
  constructor(entidad: 'tarea' | 'regla', id: string) {
    super(`La ${entidad} ${id} cambió mientras se editaba; vuelve a leerla e intenta de nuevo`);
  }
}
