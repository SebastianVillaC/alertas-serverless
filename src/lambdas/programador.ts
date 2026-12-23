import { SQSClient } from '@aws-sdk/client-sqs';
import { ProgramarAvisos, type ResumenProgramacion } from '../aplicacion/programar-avisos';
import { crearFecha } from '../dominio/fecha';
import { configuracionProgramador } from '../infraestructura/configuracion';
import { RepositorioReglasDynamo } from '../infraestructura/dynamodb/repositorio-reglas';
import { RepositorioTareasDynamo } from '../infraestructura/dynamodb/repositorio-tareas';
import { conectarTabla } from '../infraestructura/dynamodb/tabla';
import { registrar } from '../infraestructura/registro';
import { RelojDelSistema } from '../infraestructura/reloj';
import { ColaAvisosSqs } from '../infraestructura/sqs/cola-avisos';

export interface EventoProgramador {
  /** `AAAA-MM-DD`, para recuperar un día perdido. Sin ella se usa la fecha de hoy. */
  readonly fecha?: string;
}

// Fuera del handler: se crea una vez por entorno y se reutiliza entre ejecuciones.
const configuracion = configuracionProgramador();
const tabla = conectarTabla(configuracion.tabla, configuracion.endpointDynamo);
const programar = new ProgramarAvisos(
  new RepositorioTareasDynamo(tabla),
  new RepositorioReglasDynamo(tabla),
  new ColaAvisosSqs(new SQSClient(), configuracion.colaUrl),
  new RelojDelSistema(),
);

export const handler = async ({ fecha }: EventoProgramador): Promise<ResumenProgramacion> => {
  const resumen = await programar.ejecutar(fecha === undefined ? undefined : crearFecha(fecha));
  registrar(resumen.sinRegla.length > 0 ? 'error' : 'info', 'avisos_programados', { ...resumen });
  return resumen;
};
