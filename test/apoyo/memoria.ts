import type {
  ColaAvisos, MensajeAviso, Notificador, Pagina, Reloj, RepositorioEnvios, RepositorioReglas,
  RepositorioTareas, ResultadoReserva,
} from '../../src/aplicacion/puertos';
import { claveDeIdempotencia, type ClaveEnvio, type Envio } from '../../src/dominio/envio';
import { ConflictoDeVersion } from '../../src/dominio/errores';
import { crearFecha, type Fecha } from '../../src/dominio/fecha';
import type { Regla } from '../../src/dominio/regla';
import type { Tarea } from '../../src/dominio/tarea';

const enUnaPagina = <T>(elementos: T[]): Promise<Pagina<T>> => Promise.resolve({ elementos, cursor: null });

export class TareasEnMemoria implements RepositorioTareas {
  private readonly datos = new Map<string, Tarea>();

  /** Solo para preparar pruebas: guarda sin revisar la versión. */
  poner(tarea: Tarea): void {
    this.datos.set(tarea.id, tarea);
  }

  crear(tarea: Tarea): Promise<void> {
    this.poner(tarea);
    return Promise.resolve();
  }

  actualizar(tarea: Tarea): Promise<Tarea> {
    if (this.datos.get(tarea.id)?.version !== tarea.version) {
      return Promise.reject(new ConflictoDeVersion('tarea', tarea.id));
    }
    const siguiente = { ...tarea, version: tarea.version + 1 };
    this.poner(siguiente);
    return Promise.resolve(siguiente);
  }

  buscar(id: string): Promise<Tarea | null> {
    return Promise.resolve(this.datos.get(id) ?? null);
  }

  listar(estado: Tarea['estado']): Promise<Pagina<Tarea>> {
    return enUnaPagina([...this.datos.values()].filter((tarea) => tarea.estado === estado));
  }

  async *pendientes(): AsyncIterable<Tarea> {
    for (const tarea of this.datos.values()) {
      if (tarea.estado === 'pendiente') yield await Promise.resolve(tarea);
    }
  }
}

export class ReglasEnMemoria implements RepositorioReglas {
  private readonly datos = new Map<string, Regla>();
  lecturas = 0;

  /** Solo para preparar pruebas: guarda sin revisar la versión. */
  poner(regla: Regla): void {
    this.datos.set(regla.id, regla);
  }

  crear(regla: Regla): Promise<void> {
    this.poner(regla);
    return Promise.resolve();
  }

  actualizar(regla: Regla): Promise<Regla> {
    if (this.datos.get(regla.id)?.version !== regla.version) {
      return Promise.reject(new ConflictoDeVersion('regla', regla.id));
    }
    const siguiente = { ...regla, version: regla.version + 1 };
    this.poner(siguiente);
    return Promise.resolve(siguiente);
  }

  buscar(id: string): Promise<Regla | null> {
    this.lecturas++;
    return Promise.resolve(this.datos.get(id) ?? null);
  }

  listar(): Promise<Pagina<Regla>> {
    return enUnaPagina([...this.datos.values()]);
  }
}

export class EnviosEnMemoria implements RepositorioEnvios {
  private readonly datos = new Map<string, { envio: Envio; venceReserva: Date }>();

  // Sin `await` entre leer y escribir: por eso es atómica en un solo proceso.
  reservar(clave: ClaveEnvio, ahora: Date, venceReserva: Date): Promise<ResultadoReserva> {
    const id = claveDeIdempotencia(clave);
    const actual = this.datos.get(id);
    if (actual?.envio.estado === 'enviado') return Promise.resolve({ tipo: 'ya_enviado' });
    if (actual?.envio.estado === 'en_proceso' && actual.venceReserva > ahora) {
      return Promise.resolve({ tipo: 'en_proceso' });
    }
    const envio: Envio = {
      ...clave,
      estado: 'en_proceso',
      intentos: (actual?.envio.intentos ?? 0) + 1,
      ultimoError: actual?.envio.ultimoError ?? null,
    };
    this.datos.set(id, { envio, venceReserva });
    return Promise.resolve({ tipo: 'reservado', envio });
  }

  guardarResultado(envio: Envio): Promise<void> {
    const actual = this.datos.get(claveDeIdempotencia(envio));
    if (actual?.envio.estado === 'en_proceso' && actual.envio.intentos === envio.intentos) {
      actual.envio = envio;
    }
    return Promise.resolve();
  }

  listar(tareaId: string): Promise<Pagina<Envio>> {
    return enUnaPagina(this.todos().filter((envio) => envio.tareaId === tareaId));
  }

  todos(): Envio[] {
    return [...this.datos.values()].map(({ envio }) => envio);
  }
}

export class ColaEnMemoria implements ColaAvisos {
  readonly mensajes: MensajeAviso[] = [];

  encolar(mensajes: readonly MensajeAviso[]): Promise<void> {
    this.mensajes.push(...mensajes);
    return Promise.resolve();
  }
}

export class NotificadorEnMemoria implements Notificador {
  readonly canal = 'webhook';
  readonly claves: string[] = [];
  /** Se ejecuta durante el envío; permite simular fallos o demoras. */
  alEnviar: () => Promise<void> = () => Promise.resolve();

  async enviar(_tarea: Tarea, _fechaAviso: Fecha, claveIdempotencia: string): Promise<void> {
    await this.alEnviar();
    this.claves.push(claveIdempotencia);
  }
}

export class RelojFijo implements Reloj {
  constructor(private instante = new Date('2026-03-10T13:00:00Z')) {}

  ahora(): Date {
    return this.instante;
  }

  hoy(): Fecha {
    return crearFecha(this.instante.toISOString().slice(0, 10));
  }

  avanzar(ms: number): void {
    this.instante = new Date(this.instante.getTime() + ms);
  }
}
