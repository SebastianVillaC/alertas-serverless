import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth, ApiCreatedResponse, ApiDefaultResponse, ApiOkResponse, ApiOperation, ApiTags,
} from '@nestjs/swagger';
import { GestionarTareas } from '../aplicacion/gestionar-tareas';
import type { Pagina } from '../aplicacion/puertos';
import type { Envio } from '../dominio/envio';
import type { Tarea } from '../dominio/tarea';
import {
  CrearTareaDto, EditarTareaDto, ListarTareasQuery, PaginacionQuery, PaginaEnvios, PaginaTareas, TareaRespuesta,
} from './dto/tareas.dto';
import { Problema } from './problema';

@ApiTags('tareas')
@ApiBearerAuth()
@ApiDefaultResponse({ type: Problema, description: 'Error' })
@Controller('tareas')
export class TareasController {
  constructor(private readonly tareas: GestionarTareas) {}

  @Post()
  @ApiOperation({ summary: 'Crea una tarea' })
  @ApiCreatedResponse({ type: TareaRespuesta })
  crear(@Body() datos: CrearTareaDto): Promise<Tarea> {
    return this.tareas.crear(datos);
  }

  @Get()
  @ApiOperation({ summary: 'Lista tareas por estado, de la que vence antes a la que vence después' })
  @ApiOkResponse({ type: PaginaTareas })
  listar(@Query() { estado, cursor }: ListarTareasQuery): Promise<Pagina<Tarea>> {
    return this.tareas.listar(estado, cursor);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta una tarea' })
  @ApiOkResponse({ type: TareaRespuesta })
  obtener(@Param('id', ParseUUIDPipe) id: string): Promise<Tarea> {
    return this.tareas.obtener(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cambia los campos enviados' })
  @ApiOkResponse({ type: TareaRespuesta })
  editar(@Param('id', ParseUUIDPipe) id: string, @Body() cambios: EditarTareaDto): Promise<Tarea> {
    return this.tareas.editar(id, cambios);
  }

  @Post(':id/completar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Completa una tarea; repetirlo no cambia nada' })
  @ApiOkResponse({ type: TareaRespuesta })
  completar(@Param('id', ParseUUIDPipe) id: string): Promise<Tarea> {
    return this.tareas.completar(id);
  }

  @Get(':id/envios')
  @ApiOperation({ summary: 'Historial de avisos, del más reciente al más antiguo' })
  @ApiOkResponse({ type: PaginaEnvios })
  historial(@Param('id', ParseUUIDPipe) id: string, @Query() { cursor }: PaginacionQuery): Promise<Pagina<Envio>> {
    return this.tareas.historial(id, cursor);
  }
}
