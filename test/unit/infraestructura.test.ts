import { createServer, type IncomingHttpHeaders, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SQSClient, type SendMessageBatchCommand } from '@aws-sdk/client-sqs';
import { crearFecha } from '../../src/dominio/fecha';
import { configuracionApi, configuracionNotificador } from '../../src/infraestructura/configuracion';
import { registrar } from '../../src/infraestructura/registro';
import { RelojDelSistema } from '../../src/infraestructura/reloj';
import { ColaAvisosSqs } from '../../src/infraestructura/sqs/cola-avisos';
import { NotificadorCorreoResend } from '../../src/infraestructura/correo-resend';
import { NotificadorWebhook } from '../../src/infraestructura/webhook';
import { unaTarea } from '../apoyo/datos';

const HOY = crearFecha('2026-03-10');

describe('ColaAvisosSqs', () => {
  const mensajes = Array.from({ length: 23 }, (_, i) => ({ tareaId: `t${i}`, reglaId: 'r', fechaAviso: HOY }));

  /** SQS simulado: `rechazar` decide qué tareas rechaza en cada llamada. */
  function preparar(rechazar: (tareaId: string, llamada: number) => boolean) {
    const llamadas: string[][] = [];
    const cliente = new SQSClient({ region: 'us-east-1' });
    jest.spyOn(cliente, 'send').mockImplementation(((comando: SendMessageBatchCommand) => {
      const entradas = (comando.input.Entries ?? []).map(({ Id, MessageBody = '' }) =>
        ({ Id, tareaId: (JSON.parse(MessageBody) as { tareaId: string }).tareaId }));
      llamadas.push(entradas.map(({ tareaId }) => tareaId));
      return Promise.resolve({ Failed: entradas.filter((e) => rechazar(e.tareaId, llamadas.length)) });
    }) as never);
    return { cola: new ColaAvisosSqs(cliente, 'http://cola'), llamadas };
  }

  it('divide en lotes de 10', async () => {
    const { cola, llamadas } = preparar(() => false);
    await cola.encolar(mensajes);
    expect(llamadas.map((l) => l.length)).toEqual([10, 10, 3]);
  });

  it('reenvía solo los rechazados', async () => {
    const { cola, llamadas } = preparar((id, llamada) => llamada === 1 && ['t2', 't7'].includes(id));
    await cola.encolar(mensajes.slice(0, 10));
    expect(llamadas.slice(1)).toEqual([['t2', 't7']]);
  });

  it('si uno nunca entra, envía los demás lotes y termina con error', async () => {
    const { cola, llamadas } = preparar((id) => id === 't0');
    await expect(cola.encolar(mensajes)).rejects.toThrow('SQS rechazó 1 de 23');
    expect(llamadas.map((l) => l.length)).toEqual([10, 1, 1, 10, 3]);
  });

  it('no llama a SQS si no hay avisos', async () => {
    const { cola, llamadas } = preparar(() => false);
    await cola.encolar([]);
    expect(llamadas).toEqual([]);
  });
});

describe('NotificadorWebhook', () => {
  let servidor: Server | undefined;
  afterEach(() => {
    servidor?.closeAllConnections();
    servidor?.close();
  });

  async function enviarA(responder: RequestListener): Promise<void> {
    const nuevo = createServer(responder);
    servidor = nuevo;
    await new Promise<void>((listo) => nuevo.listen(0, '127.0.0.1', listo));
    const url = `http://127.0.0.1:${(nuevo.address() as AddressInfo).port}/`;
    await new NotificadorWebhook(url, 100).enviar(unaTarea(), HOY, 'clave');
  }

  it.each([400, 500, 503])('falla si responde %s', async (codigo) => {
    await expect(enviarA((_p, r) => r.writeHead(codigo).end())).rejects.toThrow(`respondió ${codigo}`);
  });

  it('falla si tarda más de lo permitido', async () => {
    await expect(enviarA(() => undefined)).rejects.toThrow('no respondió en 100 ms');
  });

  it('no sigue redirecciones', async () => {
    let peticiones = 0;
    const redirigir: RequestListener = (_p, r) => {
      peticiones++;
      r.writeHead(307, { location: '/otra' }).end();
    };
    await expect(enviarA(redirigir)).rejects.toThrow('respondió 307');
    expect(peticiones).toBe(1);
  });

  it('si no puede conectarse, el error no muestra la URL', async () => {
    const envio = new NotificadorWebhook('http://127.0.0.1:1/secreto', 500).enviar(unaTarea(), HOY, 'clave');
    await expect(envio).rejects.toThrow(/^El webhook no aceptó la conexión$/);
  });
});

describe('NotificadorCorreoResend', () => {
  /** Resend simulado: guarda la petición y responde con `codigo`. */
  async function enviar(codigo: number, titulo = 'Renovar', venceEl = '2026-03-13') {
    const recibido = { headers: {} as IncomingHttpHeaders, cuerpo: {} as Record<string, unknown> };
    const servidor = createServer((peticion, respuesta) => {
      let texto = '';
      peticion.on('data', (parte: Buffer) => (texto += parte.toString()));
      peticion.on('end', () => {
        Object.assign(recibido, { headers: peticion.headers, cuerpo: JSON.parse(texto) as unknown });
        respuesta.writeHead(codigo).end('{"message":"ana@example.com no es válido"}');
      });
    });
    await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo));
    const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/`;
    try {
      await new NotificadorCorreoResend('re_clave', 'Alertas <avisos@example.com>', 500, url)
        .enviar(unaTarea({ titulo, venceEl }), HOY, 'tarea#fecha');
    } finally {
      servidor.closeAllConnections();
      servidor.close();
    }
    return recibido;
  }

  it('envía el aviso al responsable con la clave de idempotencia', async () => {
    const { headers, cuerpo } = await enviar(200);
    expect(headers).toMatchObject({ authorization: 'Bearer re_clave', 'idempotency-key': 'tarea#fecha' });
    expect(cuerpo).toEqual({
      from: 'Alertas <avisos@example.com>',
      to: ['ana@example.com'],
      subject: 'Renovar: vence en 3 días',
      text: 'Hola, Ana Ficticia:\n\nLa tarea "Renovar" vence en 3 días (2026-03-13).\n',
    });
  });

  it.each([
    ['2026-03-10', 'vence hoy'], ['2026-03-11', 'vence en 1 día'],
    ['2026-03-09', 'venció hace 1 día'], ['2026-03-05', 'venció hace 5 días'],
  ])('si vence el %s dice "%s"', async (venceEl, texto) => {
    expect((await enviar(200, 'T', venceEl)).cuerpo['subject']).toBe(`T: ${texto}`);
  });

  it('deja el asunto en una sola línea', async () => {
    expect((await enviar(200, 'Uno\r\nBcc: otro')).cuerpo['subject']).toBe('Uno Bcc: otro: vence en 3 días');
  });

  it.each([409, 422, 429, 500])('falla si Resend responde %s, sin mostrar su respuesta', async (codigo) => {
    await expect(enviar(codigo)).rejects.toThrow(new RegExp(`^Resend respondió ${codigo}$`));
  });
});

it('el reloj usa la fecha de Bogotá, no la de UTC', () => {
  const reloj = new RelojDelSistema();
  const ahora = jest.spyOn(reloj, 'ahora');
  ahora.mockReturnValue(new Date('2026-03-11T04:59:59Z'));
  expect(reloj.hoy()).toBe('2026-03-10');
  ahora.mockReturnValue(new Date('2026-03-11T05:00:00Z'));
  expect(reloj.hoy()).toBe('2026-03-11');
});

describe('configuración', () => {
  const base = { TABLA: 't', WEBHOOK_URL: 'https://example.com', ENVIO_ESPERA_MS: '5000', RESERVA_MS: '90000' };

  it('acepta valores correctos', () => {
    expect(configuracionNotificador(base)).toMatchObject({
      destino: { canal: 'webhook', url: 'https://example.com' }, esperaMs: 5000, reservaMs: 90_000,
    });
  });

  it.each([
    ['falta la tabla', { TABLA: '' }, 'TABLA'],
    ['webhook sin cifrar', { WEBHOOK_URL: 'http://example.com' }, 'https'],
    ['reserva menor que la espera', { RESERVA_MS: '4000' }, 'mayor'],
    ['número inválido', { RESERVA_MS: 'abc' }, 'entero'],
    ['canal desconocido', { CANAL: 'sms' }, 'CANAL'],
    ['correo sin remitente', { CANAL: 'correo', RESEND_CLAVE: 'c' }, 'CORREO_REMITENTE'],
    ['correo sin clave', { CANAL: 'correo', CORREO_REMITENTE: 'a@example.com' }, 'RESEND_CLAVE'],
  ])('falla al arrancar: %s', (_caso, cambios, mensaje) => {
    expect(() => configuracionNotificador({ ...base, ...cambios })).toThrow(mensaje);
  });

  it('exige un secreto JWT de al menos 32 bytes', () => {
    expect(() => configuracionApi({ TABLA: 't', JWT_SECRETO: 'corto' })).toThrow('32 bytes');
  });
});

it('registra texto JSON en local y un objeto cuando Lambda usa formato JSON', () => {
  const info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
  registrar('info', 'prueba', { total: 1 });
  process.env['AWS_LAMBDA_LOG_FORMAT'] = 'JSON';
  registrar('info', 'prueba', { total: 1 });
  delete process.env['AWS_LAMBDA_LOG_FORMAT'];

  const linea = { nivel: 'info', evento: 'prueba', total: 1 };
  expect(info.mock.calls).toEqual([[JSON.stringify(linea)], [linea]]);
});
