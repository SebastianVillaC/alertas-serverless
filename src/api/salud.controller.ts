import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Publica } from './jwt.guard';

@ApiTags('salud')
@Controller('salud')
export class SaludController {
  @Get()
  @Publica()
  @ApiOperation({ summary: 'Indica si la API responde; no exige token' })
  consultar(): { estado: 'ok' } {
    return { estado: 'ok' };
  }
}
