import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth, ApiCreatedResponse, ApiDefaultResponse, ApiOkResponse, ApiOperation, ApiTags,
} from '@nestjs/swagger';
import { GestionarReglas } from '../aplicacion/gestionar-reglas';
import type { Pagina } from '../aplicacion/puertos';
import type { Regla } from '../dominio/regla';
import { CrearReglaDto, EditarReglaDto, PaginaReglas, ReglaRespuesta } from './dto/reglas.dto';
import { PaginacionQuery } from './dto/tareas.dto';
import { Problema } from './problema';

@ApiTags('reglas')
@ApiBearerAuth()
@ApiDefaultResponse({ type: Problema, description: 'Error' })
@Controller('reglas')
export class ReglasController {
  constructor(private readonly reglas: GestionarReglas) {}

  @Post()
  @ApiOperation({ summary: 'Crea una regla de aviso' })
  @ApiCreatedResponse({ type: ReglaRespuesta })
  crear(@Body() datos: CrearReglaDto): Promise<Regla> {
    return this.reglas.crear(datos);
  }

  @Get()
  @ApiOperation({ summary: 'Lista las reglas por nombre' })
  @ApiOkResponse({ type: PaginaReglas })
  listar(@Query() { cursor }: PaginacionQuery): Promise<Pagina<Regla>> {
    return this.reglas.listar(cursor);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cambia los campos enviados' })
  @ApiOkResponse({ type: ReglaRespuesta })
  editar(@Param('id', ParseUUIDPipe) id: string, @Body() cambios: EditarReglaDto): Promise<Regla> {
    return this.reglas.editar(id, cambios);
  }
}
