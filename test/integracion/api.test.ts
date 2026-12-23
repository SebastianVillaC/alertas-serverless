import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { crearApp } from '../../src/api/crear-app';
import { crearOpenApi } from '../../src/api/openapi';
import { emitirToken } from '../../scripts/token.ts';
import { datosRegla, datosTarea } from '../apoyo/datos';
import { ENDPOINT, tablaDePrueba } from '../apoyo/dynamo-local';

const SECRETO = 'secreto-de-prueba-con-mas-de-32-bytes';
const TOKEN = emitirToken(SECRETO);

interface Respuesta {
  status: number;
  tipo: string | null;
  cuerpo: Record<string, unknown> & { id: string };
}
interface Lista { elementos: { id: string; venceEl: string }[]; cursor: string | null }

let app: NestExpressApplication;
let url: string;
let borrar: () => Promise<void>;

beforeAll(async () => {
  const prueba = await tablaDePrueba();
  borrar = prueba.borrar;
  app = await crearApp({ tabla: prueba.tabla.nombre, endpointDynamo: ENDPOINT, secretoJwt: SECRETO }, []);
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
});
afterAll(async () => {
  await app.close();
  await borrar();
});

async function pedir(metodo: string, ruta: string, cuerpo?: unknown, token: string | null = TOKEN): Promise<Respuesta> {
  const respuesta = await fetch(url + ruta, {
    method: metodo,
    headers: {
      ...(token !== null && { authorization: `Bearer ${token}` }),
      ...(cuerpo !== undefined && { 'content-type': 'application/json' }),
    },
    ...(cuerpo !== undefined && { body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) }),
  });
  return {
    status: respuesta.status,
    tipo: respuesta.headers.get('content-type'),
    cuerpo: (await respuesta.json()) as Respuesta['cuerpo'],
  };
}

const crearRegla = async (): Promise<string> => (await pedir('POST', '/reglas', datosRegla())).cuerpo.id;
const crearTarea = async (reglaId: string, venceEl = '2026-03-10'): Promise<string> =>
  (await pedir('POST', '/tareas', datosTarea({ reglaId, venceEl }))).cuerpo.id;

async function listarTodo(ruta: string): Promise<{ paginas: number; elementos: Lista['elementos'] }> {
  const elementos: Lista['elementos'] = [];
  let cursor: string | null = null;
  let paginas = 0;
  do {
    const separador = ruta.includes('?') ? '&' : '?';
    const { cuerpo } = await pedir('GET', cursor === null ? ruta : `${ruta}${separador}cursor=${cursor}`);
    const lista = cuerpo as unknown as Lista;
    elementos.push(...lista.elementos);
    cursor = lista.cursor;
    paginas++;
  } while (cursor !== null);
  return { paginas, elementos };
}

describe('autenticación', () => {
  it('/salud no exige token', async () => {
    expect(await pedir('GET', '/salud', undefined, null)).toMatchObject({ status: 200, cuerpo: { estado: 'ok' } });
  });

  const jwt = new JwtService();
  const base = { secret: SECRETO, algorithm: 'HS256', issuer: 'alertas-serverless', audience: 'alertas-api' } as const;
  const hace2h = Math.floor(Date.now() / 1000) - 7200;
  const sinFirma = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${TOKEN.split('.')[1]}.`;
  it.each([
    ['sin token', null],
    ['texto cualquiera', 'abc'],
    ['firma falsa', emitirToken('otro-secreto-con-mas-de-32-bytes-000')],
    ['vencido', jwt.sign({ iat: hace2h, exp: hace2h + 3600 }, base)],
    ['sin vencimiento y viejo', jwt.sign({ iat: hace2h }, base)],
    ['otra audiencia', jwt.sign({}, { ...base, audience: 'otra', expiresIn: '1h' })],
    ['otro emisor', jwt.sign({}, { ...base, issuer: 'otro', expiresIn: '1h' })],
    ['otro algoritmo', jwt.sign({}, { ...base, algorithm: 'HS512', expiresIn: '1h' })],
    ['sin firma (alg none)', sinFirma],
  ])('401: %s', async (_caso, token) => {
    const respuesta = await pedir('GET', '/tareas', undefined, token);
    expect(respuesta).toMatchObject({ status: 401, cuerpo: { status: 401, title: 'Unauthorized' } });
    expect(respuesta.tipo).toContain('application/problem+json');
  });
});

describe('tareas', () => {
  it('crea, consulta, edita solo lo enviado y completa', async () => {
    const reglaId = await crearRegla();
    const creada = await pedir('POST', '/tareas', datosTarea({ reglaId }));
    expect(creada).toMatchObject({ status: 201, cuerpo: { ...datosTarea({ reglaId }), estado: 'pendiente', version: 1 } });
    const ruta = `/tareas/${creada.cuerpo.id}`;

    const editada = await pedir('PATCH', ruta, { titulo: 'Nuevo título' });
    expect(editada).toMatchObject({ status: 200, cuerpo: { ...creada.cuerpo, titulo: 'Nuevo título', version: 2 } });

    const completada = await pedir('POST', `${ruta}/completar`);
    expect(completada).toMatchObject({ status: 200, cuerpo: { estado: 'completada', version: 3 } });
    expect((await pedir('POST', `${ruta}/completar`)).cuerpo).toEqual(completada.cuerpo);
    expect((await pedir('GET', ruta)).cuerpo).toEqual(completada.cuerpo);
    expect((await pedir('GET', `${ruta}/envios`)).cuerpo).toEqual({ elementos: [], cursor: null });
  });

  it('pagina por vencimiento sin repetir ni perder, y separa por estado', async () => {
    const reglaId = await crearRegla();
    const ids = await Promise.all(Array.from({ length: 45 }, (_, i) =>
      crearTarea(reglaId, `2030-01-${String((i % 28) + 1).padStart(2, '0')}`)));
    const completadas = ids.slice(0, 22);
    await Promise.all(completadas.map((id) => pedir('POST', `/tareas/${id}/completar`)));

    const listaPendientes = await listarTodo('/tareas');
    const listaCompletadas = await listarTodo('/tareas?estado=completada');
    const propios = (lista: Lista['elementos']) => lista.map(({ id }) => id).filter((id) => ids.includes(id)).sort();

    expect(listaPendientes.paginas).toBeGreaterThan(1);
    expect(listaCompletadas.paginas).toBeGreaterThan(1);
    expect(propios(listaPendientes.elementos)).toEqual(ids.slice(22).sort());
    expect(propios(listaCompletadas.elementos)).toEqual([...completadas].sort());
    const fechas = listaPendientes.elementos.map(({ venceEl }) => venceEl);
    expect(fechas).toEqual([...fechas].sort());
  });

  it('rechaza cursores alterados o de otra consulta', async () => {
    const { cuerpo } = await pedir('GET', '/tareas?estado=completada');
    const deCompletadas = cuerpo['cursor'] as string;
    expect(deCompletadas).toEqual(expect.any(String));
    const vacio = Buffer.from('{"PK":"","SK":"","GSI1PK":"PENDIENTE","GSI1SK":""}').toString('base64url');
    for (const cursor of ['abc', 'bnVsbA', vacio, deCompletadas]) {
      const respuesta = await pedir('GET', `/tareas?cursor=${cursor}`);
      expect(respuesta).toMatchObject({ status: 400, cuerpo: { errores: [{ campo: 'cursor' }] } });
    }
  });

  it('404 si la tarea no existe', async () => {
    const id = randomUUID();
    const respuestas = await Promise.all([
      pedir('GET', `/tareas/${id}`), pedir('PATCH', `/tareas/${id}`, { titulo: 'x' }),
      pedir('POST', `/tareas/${id}/completar`), pedir('GET', `/tareas/${id}/envios`),
      pedir('PATCH', `/reglas/${id}`, { activa: false }), pedir('GET', '/no-existe'),
    ]);
    for (const respuesta of respuestas) {
      expect(respuesta).toMatchObject({ status: 404, cuerpo: { title: 'Not Found' } });
      expect(respuesta.tipo).toContain('application/problem+json');
    }
  });

  it('ediciones simultáneas: se guarda una por versión y las demás reciben 409', async () => {
    const id = await crearTarea(await crearRegla());
    const respuestas = await Promise.all(Array.from({ length: 10 }, (_, i) =>
      pedir('PATCH', `/tareas/${id}`, { titulo: `Título ${i}` })));
    const guardadas = respuestas.filter(({ status }) => status === 200).length;
    expect(respuestas.filter(({ status }) => status === 409)).toHaveLength(10 - guardadas);
    expect((await pedir('GET', `/tareas/${id}`)).cuerpo['version']).toBe(1 + guardadas);
  });
});

describe('validación', () => {
  const uuid = randomUUID();
  it.each([
    ['titulo', { ...datosTarea({ reglaId: uuid }), titulo: '' }],
    ['titulo', { ...datosTarea({ reglaId: uuid }), titulo: '   ' }],
    ['titulo', { ...datosTarea({ reglaId: uuid }), titulo: 'x'.repeat(201) }],
    ['responsable', { ...datosTarea({ reglaId: uuid }), responsable: null }],
    ['responsable', { ...datosTarea({ reglaId: uuid }), responsable: [datosTarea().responsable] }],
    ['responsable.correo', { ...datosTarea({ reglaId: uuid }), responsable: { nombre: 'Ana', correo: 'x' } }],
    ['venceEl', { ...datosTarea({ reglaId: uuid }), venceEl: '2026-02-30' }],
    ['reglaId', datosTarea({ reglaId: 'no-es-uuid' })],
    ['reglaId', datosTarea({ reglaId: uuid })],
    ['estado', { ...datosTarea({ reglaId: uuid }), estado: 'completada' }],
  ])('POST /tareas responde 400 en %s', async (campo, cuerpo) => {
    const respuesta = await pedir('POST', '/tareas', cuerpo);
    expect(respuesta.status).toBe(400);
    expect(respuesta.cuerpo['errores']).toEqual(
      expect.arrayContaining([expect.objectContaining({ campo })]),
    );
  });

  it('PATCH no acepta null en campos obligatorios', async () => {
    const reglaId = await crearRegla();
    const id = await crearTarea(reglaId);
    for (const campo of ['titulo', 'responsable', 'venceEl', 'reglaId']) {
      expect((await pedir('PATCH', `/tareas/${id}`, { [campo]: null })).status).toBe(400);
    }
    for (const campo of ['nombre', 'diasAntes', 'activa']) {
      expect((await pedir('PATCH', `/reglas/${reglaId}`, { [campo]: null })).status).toBe(400);
    }
  });

  it('responde 400, nunca 500, ante peticiones mal formadas', async () => {
    const respuestas = await Promise.all([
      pedir('POST', '/tareas'), pedir('POST', '/tareas', '{mal'), pedir('POST', '/tareas', []),
      pedir('GET', '/tareas/no-es-uuid'), pedir('GET', '/tareas?estado=otra'), pedir('GET', '/tareas?cursor='),
      pedir('GET', '/tareas?cursor=a&cursor=b'), pedir('GET', '/tareas?otra=1'),
      pedir('POST', '/reglas', datosRegla({ diasAntes: [] })), pedir('POST', '/reglas', datosRegla({ diasAntes: [-1] })),
    ]);
    expect(respuestas.map(({ status }) => status)).toEqual(respuestas.map(() => 400));
  });
});

describe('reglas', () => {
  it('crea, edita, quita la repetición y lista por nombre', async () => {
    const { cuerpo } = await pedir('POST', '/reglas', datosRegla({ nombre: 'AAA', repetirVencidaCadaDias: 3 }));
    const editada = await pedir('PATCH', `/reglas/${cuerpo.id}`, { repetirVencidaCadaDias: null, activa: false });
    expect(editada).toMatchObject({
      status: 200, cuerpo: { ...cuerpo, repetirVencidaCadaDias: null, activa: false, version: 2 },
    });
    expect((await listarTodo('/reglas')).elementos[0]).toEqual(editada.cuerpo);
  });
});

it('un fallo interno responde 500 sin mostrar detalles', async () => {
  const rota = await crearApp({ tabla: 'no-existe', endpointDynamo: ENDPOINT, secretoJwt: SECRETO }, []);
  await rota.listen(0, '127.0.0.1');
  const respuesta = await fetch(`${await rota.getUrl()}/tareas`, { headers: { authorization: `Bearer ${TOKEN}` } });
  expect(respuesta.status).toBe(500);
  expect(await respuesta.json()).toEqual({
    type: 'about:blank', title: 'Internal Server Error', status: 500, detail: 'Ocurrió un error inesperado',
  });
  await rota.close();
});

it('OpenAPI documenta todas las rutas', () => {
  const { paths } = crearOpenApi(app);
  const rutas = Object.entries(paths).flatMap(([ruta, metodos]) =>
    Object.keys(metodos).map((metodo) => `${metodo.toUpperCase()} ${ruta}`));
  expect(rutas.sort()).toEqual([
    'GET /reglas', 'GET /salud', 'GET /tareas', 'GET /tareas/{id}', 'GET /tareas/{id}/envios',
    'PATCH /reglas/{id}', 'PATCH /tareas/{id}', 'POST /reglas', 'POST /tareas', 'POST /tareas/{id}/completar',
  ]);
});
