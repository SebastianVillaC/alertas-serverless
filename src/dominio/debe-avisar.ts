import { diasEntre, type Fecha } from './fecha';
import type { Regla } from './regla';
import type { Tarea } from './tarea';

/** Decide si hoy toca avisar. Es pura: con los mismos datos siempre responde lo mismo. */
export function debeAvisar(tarea: Tarea, regla: Regla, hoy: Fecha): boolean {
  if (tarea.estado === 'completada' || !regla.activa) return false;

  const diasParaVencer = diasEntre(hoy, tarea.venceEl);
  if (diasParaVencer >= 0) return regla.diasAntes.includes(diasParaVencer);

  const diasVencida = -diasParaVencer;
  return regla.repetirVencidaCadaDias !== null && diasVencida % regla.repetirVencidaCadaDias === 0;
}
