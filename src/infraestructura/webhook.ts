import type { Notificador } from '../aplicacion/puertos';
import type { Fecha } from '../dominio/fecha';
import type { Tarea } from '../dominio/tarea';
import { publicarJson } from './http';

export class NotificadorWebhook implements Notificador {
  readonly canal = 'webhook';

  constructor(
    private readonly url: string,
    private readonly esperaMs: number,
  ) {}

  async enviar(tarea: Tarea, fechaAviso: Fecha, claveDeIdempotencia: string): Promise<void> {
    const { id, titulo, responsable, venceEl } = tarea;
    await publicarJson({
      destino: 'El webhook',
      url: this.url,
      headers: { 'Idempotency-Key': claveDeIdempotencia },
      cuerpo: { tareaId: id, titulo, responsable, venceEl, fechaAviso },
      esperaMs: this.esperaMs,
    });
  }
}
