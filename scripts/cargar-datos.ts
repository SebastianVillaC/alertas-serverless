import { emitirToken, secretoDelEntorno } from './token.ts';

/** Carga datos ficticios por la API, así pasan por las mismas validaciones que los reales. */
const url = `http://127.0.0.1:${process.env['PUERTO'] ?? '3000'}`;
const token = emitirToken(secretoDelEntorno());

async function publicar(ruta: string, cuerpo?: object): Promise<{ id: string }> {
  const respuesta = await fetch(url + ruta, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(cuerpo && { body: JSON.stringify(cuerpo) }),
  });
  if (!respuesta.ok) throw new Error(`${ruta} respondió ${respuesta.status}: ${await respuesta.text()}`);
  return (await respuesta.json()) as { id: string };
}

const enDias = (dias: number): string => {
  // 'en-CA' escribe la fecha como AAAA-MM-DD.
  const formato = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' });
  return formato.format(Date.now() + dias * 86_400_000);
};

async function cargar(): Promise<void> {
  const estandar = await publicar('/reglas', { nombre: 'Estándar', diasAntes: [7, 3, 1, 0] });
  const insistente = await publicar('/reglas', {
    nombre: 'Insistente', diasAntes: [1, 0], repetirVencidaCadaDias: 2,
  });
  const ana = { nombre: 'Ana Ficticia', correo: 'ana@example.com' };
  const leo = { nombre: 'Leo Inventado', correo: 'leo@example.com' };

  const tareas = [
    { titulo: 'Revisar accesos', responsable: ana, venceEl: enDias(0), reglaId: estandar.id },
    { titulo: 'Renovar certificado', responsable: leo, venceEl: enDias(3), reglaId: estandar.id },
    { titulo: 'Cambiar claves', responsable: ana, venceEl: enDias(-4), reglaId: insistente.id },
    { titulo: 'Probar respaldos', responsable: leo, venceEl: enDias(30), reglaId: estandar.id },
  ];
  for (const tarea of tareas) await publicar('/tareas', tarea);
  const completada = await publicar('/tareas', {
    titulo: 'Actualizar inventario', responsable: ana, venceEl: enDias(0), reglaId: estandar.id,
  });
  await publicar(`/tareas/${completada.id}/completar`);
  console.log('Listo: 2 reglas y 5 tareas, una de ellas completada');
}

void cargar();
