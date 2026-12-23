import type { Notificador } from '../aplicacion/puertos';
import type { Fecha } from '../dominio/fecha';
import type { Tarea } from '../dominio/tarea';

export class NotificadorWebhook implements Notificador {
  readonly canal = 'webhook';

  constructor(
    private readonly url: string,
    private readonly esperaMs: number,
  ) {}

  async enviar(tarea: Tarea, fechaAviso: Fecha, claveDeIdempotencia: string): Promise<void> {
    const { id, titulo, responsable, venceEl } = tarea;
    const respuesta = await this.llamar({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': claveDeIdempotencia },
      body: JSON.stringify({ tareaId: id, titulo, responsable, venceEl, fechaAviso }),
      // Seguir una redirección permitiría desviar el aviso a otra dirección.
      redirect: 'manual',
    });
    // Solo importa el código. Descartar el cuerpo libera la conexión.
    await respuesta.body?.cancel();
    if (!respuesta.ok) throw new Error(`El webhook respondió ${respuesta.status}`);
  }

  /** Los errores propios no incluyen la URL, que puede contener un secreto. */
  private async llamar(peticion: RequestInit): Promise<Response> {
    const signal = AbortSignal.timeout(this.esperaMs);
    try {
      return await fetch(this.url, { ...peticion, signal });
    } catch (error) {
      throw new Error(
        signal.aborted ? `El webhook no respondió en ${this.esperaMs} ms` : 'No se pudo conectar con el webhook',
        { cause: error },
      );
    }
  }
}
