import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { GestionarReglas } from '../aplicacion/gestionar-reglas';
import { GestionarTareas } from '../aplicacion/gestionar-tareas';
import type { ConfiguracionApi } from '../infraestructura/configuracion';
import { RepositorioEnviosDynamo } from '../infraestructura/dynamodb/repositorio-envios';
import { RepositorioReglasDynamo } from '../infraestructura/dynamodb/repositorio-reglas';
import { RepositorioTareasDynamo } from '../infraestructura/dynamodb/repositorio-tareas';
import { conectarTabla } from '../infraestructura/dynamodb/tabla';
import { JwtGuard } from './jwt.guard';
import { FiltroDeProblemas } from './problema';
import { ReglasController } from './reglas.controller';
import { SaludController } from './salud.controller';
import { TareasController } from './tareas.controller';

/** Une los casos de uso con sus adaptadores. Así, `aplicacion` no necesita decoradores de NestJS. */
@Module({})
export class ApiModule {
  static con(configuracion: ConfiguracionApi): DynamicModule {
    const tabla = conectarTabla(configuracion.tabla, configuracion.endpointDynamo);
    const tareas = new RepositorioTareasDynamo(tabla);
    const reglas = new RepositorioReglasDynamo(tabla);
    const envios = new RepositorioEnviosDynamo(tabla);

    return {
      module: ApiModule,
      controllers: [SaludController, TareasController, ReglasController],
      providers: [
        { provide: GestionarTareas, useValue: new GestionarTareas(tareas, reglas, envios) },
        { provide: GestionarReglas, useValue: new GestionarReglas(reglas) },
        { provide: JwtService, useValue: new JwtService({ secret: configuracion.secretoJwt }) },
        { provide: APP_GUARD, useClass: JwtGuard },
        { provide: APP_FILTER, useClass: FiltroDeProblemas },
      ],
    };
  }
}
