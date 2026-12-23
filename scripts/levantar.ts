import { spawn } from 'node:child_process';

/** Inicia la API, el receptor y el consumidor. Si uno termina, detiene los demás. */
const procesos = ['dist/api/local.js', 'scripts/receptor.ts', 'scripts/consumir-cola.ts'].map((archivo) =>
  spawn(process.execPath, [...process.execArgv, archivo], { stdio: 'inherit' }));

let deteniendo = false;
function detener(codigo: number): void {
  if (deteniendo) return;
  deteniendo = true;
  process.exitCode = codigo;
  for (const proceso of procesos) proceso.kill();
}

for (const proceso of procesos) proceso.on('exit', (codigo) => detener(codigo ?? 0));
process.on('SIGINT', () => detener(0));
process.on('SIGTERM', () => detener(0));
