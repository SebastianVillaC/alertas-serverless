import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min,
} from 'class-validator';
import type { Pagina } from '../../aplicacion/puertos';
import type { DatosRegla, Regla } from '../../dominio/regla';
import { SiEstaPresente } from './validadores';

export class CrearReglaDto implements DatosRegla {
  @ApiProperty({ example: 'Estándar', maxLength: 100 })
  @IsString() @IsNotEmpty() @MaxLength(100)
  nombre!: string;

  @ApiProperty({ type: [Number], example: [7, 3, 1, 0], description: '0 es el día del vencimiento' })
  @IsArray() @ArrayMaxSize(50)
  @IsInt({ each: true }) @Min(0, { each: true }) @Max(3650, { each: true })
  diasAntes!: number[];

  @ApiPropertyOptional({ type: Number, nullable: true, example: 3, description: '`null`: no insiste' })
  @IsOptional() @IsInt() @Min(1) @Max(3650)
  repetirVencidaCadaDias?: number | null;

  @ApiPropertyOptional({ default: true })
  @SiEstaPresente() @IsBoolean()
  activa?: boolean;
}

export class EditarReglaDto extends PartialType(CrearReglaDto, { skipNullProperties: false }) {}

export class ReglaRespuesta implements Record<keyof Regla, unknown> {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty({ type: [Number] }) diasAntes!: number[];
  @ApiProperty({ type: Number, nullable: true }) repetirVencidaCadaDias!: number | null;
  @ApiProperty() activa!: boolean;
  @ApiProperty({ description: 'Sube con cada cambio' }) version!: number;
}

export class PaginaReglas implements Record<keyof Pagina<Regla>, unknown> {
  @ApiProperty({ type: [ReglaRespuesta] }) elementos!: ReglaRespuesta[];
  @ApiProperty({ type: String, nullable: true }) cursor!: string | null;
}
