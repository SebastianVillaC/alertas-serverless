import { SwaggerModule } from '@nestjs/swagger';
import { configuracionApi } from '../infraestructura/configuracion';
import { crearApp } from './crear-app';
import { crearOpenApi } from './openapi';

/** Servidor para desarrollo. En AWS la entrada es la Lambda, y `/docs` no se publica. */
async function iniciar(): Promise<void> {
  const app = await crearApp(configuracionApi());
  SwaggerModule.setup('docs', app, crearOpenApi(app));
  const puerto = Number(process.env['PUERTO'] ?? 3000);
  await app.listen(puerto, '127.0.0.1');
  console.log(`API en http://127.0.0.1:${puerto} y documentación en /docs`);
}

void iniciar();
