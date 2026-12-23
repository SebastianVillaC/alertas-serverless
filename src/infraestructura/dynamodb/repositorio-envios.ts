import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { Pagina, RepositorioEnvios, ResultadoReserva } from '../../aplicacion/puertos';
import type { ClaveEnvio, Envio } from '../../dominio/envio';
import { consultarPagina, esCondicionFallida, type Item, type Tabla } from './tabla';

const claveDe = ({ tareaId, reglaId, fechaAviso, canal }: ClaveEnvio) => ({
  PK: `TAREA#${tareaId}`,
  SK: `ENVIO#${fechaAviso}#${reglaId}#${canal}`,
});

function aEnvio(item: Item): Envio {
  const { tareaId, reglaId, fechaAviso, canal, estado, intentos, ultimoError } = item as unknown as Envio;
  return { tareaId, reglaId, fechaAviso, canal, estado, intentos, ultimoError };
}

export class RepositorioEnviosDynamo implements RepositorioEnvios {
  constructor(private readonly tabla: Tabla) {}

  async reservar(clave: ClaveEnvio, ahora: Date, venceReserva: Date): Promise<ResultadoReserva> {
    try {
      // DynamoDB evalúa la condición y escribe en un solo paso: por eso solo una llamada gana.
      const { Attributes = {} } = await this.tabla.cliente.send(new UpdateCommand({
        TableName: this.tabla.nombre,
        Key: claveDe(clave),
        ConditionExpression:
          'attribute_not_exists(PK) OR estado = :fallido OR (estado = :enProceso AND venceReserva <= :ahora)',
        UpdateExpression:
          'SET estado = :enProceso, venceReserva = :vence, tareaId = :tareaId, reglaId = :reglaId, ' +
          'fechaAviso = :fechaAviso, canal = :canal, intentos = if_not_exists(intentos, :cero) + :uno, ' +
          'ultimoError = if_not_exists(ultimoError, :nulo)',
        ExpressionAttributeValues: {
          ':fallido': 'fallido',
          ':enProceso': 'en_proceso',
          ':ahora': ahora.getTime(),
          ':vence': venceReserva.getTime(),
          ':tareaId': clave.tareaId,
          ':reglaId': clave.reglaId,
          ':fechaAviso': clave.fechaAviso,
          ':canal': clave.canal,
          ':cero': 0,
          ':uno': 1,
          ':nulo': null,
        },
        ReturnValues: 'ALL_NEW',
        ReturnValuesOnConditionCheckFailure: 'ALL_OLD',
      }));
      return { tipo: 'reservado', envio: aEnvio(Attributes) };
    } catch (error) {
      if (!esCondicionFallida(error)) throw error;
      // En los errores, el SDK entrega el registro en el formato original de DynamoDB.
      return { tipo: error.Item?.['estado']?.S === 'enviado' ? 'ya_enviado' : 'en_proceso' };
    }
  }

  async guardarResultado(envio: Envio): Promise<void> {
    try {
      await this.tabla.cliente.send(new UpdateCommand({
        TableName: this.tabla.nombre,
        Key: claveDe(envio),
        ConditionExpression: 'estado = :enProceso AND intentos = :intentos',
        UpdateExpression: 'SET estado = :estado, ultimoError = :error REMOVE venceReserva',
        ExpressionAttributeValues: {
          ':enProceso': 'en_proceso',
          ':intentos': envio.intentos,
          ':estado': envio.estado,
          ':error': envio.ultimoError,
        },
      }));
    } catch (error) {
      // Otra ejecución tomó el envío: su resultado es el que vale.
      if (!esCondicionFallida(error)) throw error;
    }
  }

  listar(tareaId: string, cursor?: string): Promise<Pagina<Envio>> {
    const particion = { valor: `TAREA#${tareaId}`, prefijo: 'ENVIO#', descendente: true };
    return consultarPagina(this.tabla, particion, aEnvio, cursor);
  }
}
