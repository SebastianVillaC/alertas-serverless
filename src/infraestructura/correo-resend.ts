import type { Notificador } from '../aplicacion/puertos';
import { diasEntre, type Fecha } from '../dominio/fecha';
import type { Tarea } from '../dominio/tarea';
import { publicarJson } from './http';

/** Envía el aviso al correo del responsable con la API de Resend. */
export class NotificadorCorreoResend implements Notificador {
  readonly canal = 'correo';

  constructor(
    private readonly clave: string,
    private readonly remitente: string,
    private readonly esperaMs: number,
    private readonly url = 'https://api.resend.com/emails',
  ) {}

  async enviar(tarea: Tarea, fechaAviso: Fecha, claveDeIdempotencia: string): Promise<void> {
    const cuando = describirVencimiento(diasEntre(fechaAviso, tarea.venceEl));
    await publicarJson({
      destino: 'Resend',
      url: this.url,
      // Resend recuerda la clave 24 horas: si se repite la petición, no envía otro correo.
      headers: { Authorization: `Bearer ${this.clave}`, 'Idempotency-Key': claveDeIdempotencia },
      cuerpo: {
        from: this.remitente,
        to: [tarea.responsable.correo],
        // El asunto es una sola línea.
        subject: `${tarea.titulo.replace(/\s+/g, ' ')}: ${cuando}`,
        // Solo texto: el título lo escribe un usuario y en HTML habría que escaparlo.
        text: `Hola, ${tarea.responsable.nombre}:\n\nLa tarea "${tarea.titulo}" ${cuando} (${tarea.venceEl}).\n`,
      },
      esperaMs: this.esperaMs,
    });
  }
}

function describirVencimiento(dias: number): string {
  if (dias === 0) return 'vence hoy';
  const cantidad = Math.abs(dias) === 1 ? '1 día' : `${Math.abs(dias)} días`;
  return dias > 0 ? `vence en ${cantidad}` : `venció hace ${cantidad}`;
}
