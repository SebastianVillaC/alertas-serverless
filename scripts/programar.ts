import { pathToFileURL } from 'node:url';

/** Ejecuta el handler de `programador`: `npm run programar` o `npm run programar -- 2026-12-20`. */
async function programar(): Promise<void> {
  const ruta = pathToFileURL('dist/lambdas/programador.js').href;
  const { handler } = (await import(ruta)) as typeof import('../src/lambdas/programador.ts');
  const fecha = process.argv[2];
  await handler(fecha === undefined ? {} : { fecha });
}

void programar();
