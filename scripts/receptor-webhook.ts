import { createServer, type Server } from 'node:http';

export interface Recepcion {
  readonly clave: string;
  readonly titulo: string;
  readonly cuerpo: Record<string, unknown>;
  readonly status: number;
  /** Ya se había aceptado un aviso con la misma `Idempotency-Key`. */
  readonly repetida: boolean;
}

/** Destino de prueba para los avisos. Puede fallar a propósito y recuerda lo que recibió. */
export class ReceptorWebhook {
  readonly recepciones: Recepcion[] = [];
  /** Cuántas de las próximas peticiones responderán 503. */
  fallosPendientes = 0;
  /** Además, permite fallar solo con ciertos avisos. */
  debeFallar: (titulo: string) => boolean = () => false;
  alRecibir: (recepcion: Recepcion) => void = () => undefined;

  readonly servidor: Server = createServer((peticion, respuesta) => {
    const url = new URL(peticion.url ?? '/', 'http://local');
    const partes: Buffer[] = [];
    peticion.on('data', (parte: Buffer) => partes.push(parte));
    peticion.on('end', () => {
      if (url.pathname === '/fallar') {
        this.fallosPendientes = Number(url.searchParams.get('veces') ?? 1);
        respuesta.end(`Fallarán las próximas ${this.fallosPendientes} peticiones\n`);
        return;
      }
      respuesta.statusCode = this.recibir(
        String(peticion.headers['idempotency-key']),
        JSON.parse(Buffer.concat(partes).toString()) as Record<string, unknown>,
      );
      respuesta.end();
    });
  });

  private recibir(clave: string, cuerpo: Record<string, unknown>): number {
    const titulo = String(cuerpo['titulo']);
    const falla = this.fallosPendientes > 0 || this.debeFallar(titulo);
    if (this.fallosPendientes > 0) this.fallosPendientes--;
    const status = falla ? 503 : 204;
    const repetida = this.recepciones.some((r) => r.clave === clave && r.status === 204);
    const recepcion = { clave, titulo, cuerpo, status, repetida };
    this.recepciones.push(recepcion);
    this.alRecibir(recepcion);
    return status;
  }
}
