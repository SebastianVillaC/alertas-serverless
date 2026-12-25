import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail, IsIn, IsNotEmpty, IsObject, IsString, IsUUID, MaxLength, ValidateNested,
} from 'class-validator';
import type { Pagina } from '../../aplicacion/puertos';
import type { Envio } from '../../dominio/envio';
import type { DatosTarea, Tarea } from '../../dominio/tarea';
import { SiEstaPresente } from './validadores';

export class ResponsableDto {
  @ApiProperty({ example: 'Ana Ficticia', maxLength: 100 })
  @IsString() @IsNotEmpty() @MaxLength(100)
  nombre!: string;

  @ApiProperty({ example: 'ana@example.com' })
  @IsEmail()
  correo!: string;
}

export class CrearTareaDto implements DatosTarea {
  @ApiProperty({ example: 'Renovar certificado de pruebas', maxLength: 200 })
  @IsString() @IsNotEmpty() @MaxLength(200)
  titulo!: string;

  @ApiProperty({ type: ResponsableDto })
  @IsObject() @ValidateNested() @Type(() => ResponsableDto)
  responsable!: ResponsableDto;

  // El dominio comprueba que la fecha exista.
  @ApiProperty({ format: 'date', example: '2027-03-10' })
  @IsString()
  venceEl!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  reglaId!: string;
}

export class EditarTareaDto extends PartialType(CrearTareaDto, { skipNullProperties: false }) {}

export class PaginacionQuery {
  @ApiPropertyOptional({ description: 'Valor de `cursor` de la página anterior' })
  @SiEstaPresente() @IsString() @IsNotEmpty() @MaxLength(2048)
  cursor?: string;
}

export class ListarTareasQuery extends PaginacionQuery {
  @ApiPropertyOptional({ enum: ['pendiente', 'completada'], default: 'pendiente' })
  @SiEstaPresente() @IsIn(['pendiente', 'completada'])
  estado?: Tarea['estado'];
}

export class TareaRespuesta implements Record<keyof Tarea, unknown> {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() titulo!: string;
  @ApiProperty({ type: ResponsableDto }) responsable!: ResponsableDto;
  @ApiProperty({ format: 'date' }) venceEl!: string;
  @ApiProperty({ enum: ['pendiente', 'completada'] }) estado!: Tarea['estado'];
  @ApiProperty({ format: 'uuid' }) reglaId!: string;
  @ApiProperty({ description: 'Sube con cada cambio' }) version!: number;
}

export class EnvioRespuesta implements Record<keyof Envio, unknown> {
  @ApiProperty({ format: 'uuid' }) tareaId!: string;
  @ApiProperty({ format: 'uuid' }) reglaId!: string;
  @ApiProperty({ format: 'date' }) fechaAviso!: string;
  @ApiProperty({ enum: ['webhook', 'correo'] }) canal!: Envio['canal'];
  @ApiProperty({ enum: ['en_proceso', 'enviado', 'fallido'] }) estado!: Envio['estado'];
  @ApiProperty() intentos!: number;
  @ApiProperty({ type: String, nullable: true }) ultimoError!: string | null;
}

const CURSOR = {
  type: String,
  nullable: true,
  description: 'Pide la página siguiente; `null` si no hay más. La última página puede llegar vacía.',
} as const;

export class PaginaTareas implements Record<keyof Pagina<Tarea>, unknown> {
  @ApiProperty({ type: [TareaRespuesta] }) elementos!: TareaRespuesta[];
  @ApiProperty(CURSOR) cursor!: string | null;
}

export class PaginaEnvios implements Record<keyof Pagina<Envio>, unknown> {
  @ApiProperty({ type: [EnvioRespuesta] }) elementos!: EnvioRespuesta[];
  @ApiProperty(CURSOR) cursor!: string | null;
}
