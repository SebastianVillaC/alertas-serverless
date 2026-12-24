import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SQSClient, type SendMessageBatchCommand } from '@aws-sdk/client-sqs';
import { crearFecha } from '../../src/dominio/fecha';
import { configuracionApi, configuracionNotificador } from '../../src/infraestructura/configuracion';
import { registrar } from '../../src/infraestructura/registro';
import { RelojDelSistema } from '../../src/infraestructura/reloj';
import { ColaAvisosSqs } from '../../src/infraestructura/sqs/cola-avisos';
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
    await expect(envio).rejects.toThrow(/^No se pudo conectar con el webhook$/);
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
  const base = { TABLA: 't', WEBHOOK_URL: 'https://example.com', WEBHOOK_ESPERA_MS: '5000', RESERVA_MS: '90000' };

  it('acepta valores correctos', () => {
    expect(configuracionNotificador(base)).toMatchObject({ webhookEsperaMs: 5000, reservaMs: 90_000 });
  });

  it.each([
    ['falta la tabla', { TABLA: '' }, 'TABLA'],
    ['webhook sin cifrar', { WEBHOOK_URL: 'http://example.com' }, 'https'],
    ['reserva menor que la espera', { RESERVA_MS: '4000' }, 'mayor'],
    ['número inválido', { RESERVA_MS: 'abc' }, 'entero'],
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
