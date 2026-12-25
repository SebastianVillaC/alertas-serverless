# Alertas serverless

[English version](README.en.md) · [![CI](https://github.com/SebastianVillaC/alertas-serverless/actions/workflows/ci.yml/badge.svg)](https://github.com/SebastianVillaC/alertas-serverless/actions/workflows/ci.yml)

Avisa a los responsables antes de que venza una tarea, y sigue avisando si se venció. Hecho con Node.js, TypeScript, AWS Lambda, SQS, DynamoDB y Terraform.

Es un proyecto personal de aprendizaje. Todos los datos son ficticios.

## El problema
Revisar accesos, renovar certificados o probar respaldos son tareas que se olvidan. Un recordatorio parece sencillo, pero tiene dos dificultades:

- **No perder avisos** cuando el destino está caído.
- **No repetirlos** cuando un proceso se ejecuta dos veces o una cola entrega dos veces el mismo mensaje.

## Cómo funciona
```mermaid
flowchart LR
  U([Cliente]) -->|JWT| G[API Gateway] --> A[Lambda api<br/>NestJS]
  A --> D[(DynamoDB)]
  H[EventBridge<br/>cada día, 8:00] --> P[Lambda programador]
  P -->|lee pendientes| D
  P -->|un mensaje por aviso| Q[[SQS]]
  Q --> N[Lambda notificador]
  N -->|reserva y guarda el resultado| D
  N -->|POST| W([Webhook o correo])
  Q -->|tras 3 intentos| X[[DLQ]]
  X --> C[Alarma de CloudWatch] --> S([Correo por SNS])
```

Una **regla** dice cuándo avisar: por ejemplo, 7, 3 y 1 días antes, y cada 2 días si se venció. Cada **tarea** usa una regla. `notificador` reserva cada aviso en DynamoDB antes de enviarlo; por eso un mensaje repetido no vuelve a llegar al responsable. Los avisos salen por webhook o por correo, según se configure al desplegar.

## Probarlo en tu equipo
Necesitas Node 26 y Docker. No hace falta una cuenta de AWS.

```sh
cp .env.example .env
npm ci
npm run local
```

La documentación de la API queda en <http://127.0.0.1:3000/docs>. En otra terminal:

```sh
npm run datos       # crea reglas y tareas ficticias
npm run programar   # hace la revisión diaria: los avisos aparecen en la primera terminal
npm run token       # emite un token para usar la API
```

## Resultados medidos
Una medición en AWS (`us-east-1`) el 24 de diciembre de 2026, con 1.000 tareas ficticias y el canal webhook. El receptor estaba en un equipo en Colombia, detrás de un túnel, así que los tiempos de entrega incluyen esa conexión.

| Ronda | Entregados | Duplicados | En la DLQ | Último aviso |
|---|---|---|---|---|
| Normal | 1.000 | 0 | 0 | 32,4 s |
| La misma revisión, repetida | 0 | 0 | 0 | – |
| 100 avisos fallan la primera vez | 1.000 | 0 | 0 | 385,5 s |

En la última ronda, los 100 rechazados se entregaron en el segundo intento. Tardan porque la cola espera 6 minutos antes de reintentar.

- **API:** al crear tareas, la mitad de las peticiones respondió en 106 ms y el 95 % en 157 ms, medido desde Colombia.
- **Errores de las Lambdas:** 0 en 1.683 ejecuciones.
- **Arranque en frío:** son pocas muestras, así que sirven de orientación.

| Lambda | Muestras | Tiempo de inicio |
|---|---|---|
| `api`, con NestJS | 2 | 1,5 y 1,8 s |
| `programador` | 1 | 0,4 s |
| `notificador` | 8 | 0,2 a 0,4 s |

[Cómo repetir la medición](docs/medicion.md).

## Decisiones
| Decisión | Motivo |
|---|---|
| [Hexagonal en un solo paquete](docs/adr/0001-hexagonal-en-un-solo-paquete.md) | La lógica se prueba sin AWS, y ESLint impide mezclar capas |
| [Tres Lambdas](docs/adr/0002-tres-lambdas.md) | Cada una tiene sus permisos y tiempos; NestJS solo está en la API |
| [SQS y no Kafka](docs/adr/0003-sqs.md) | Un solo consumidor, reintentos incluidos y sin costo fijo |
| [DynamoDB con una tabla](docs/adr/0004-dynamodb-una-tabla.md) | Las consultas se conocen de antemano |
| [Idempotencia con escritura condicional](docs/adr/0005-idempotencia.md) | Evita duplicados sin otro servicio |
| [JWT validado en la API](docs/adr/0006-jwt.md) | Protege la API sin montar un sistema de usuarios |
| [URL del webhook por configuración](docs/adr/0007-url-del-webhook.md) | Evita que un cliente dirija las peticiones a otro lugar |
| [Correo con Resend](docs/adr/0008-correo-con-resend.md) | Segundo canal con el mismo puerto, sin dependencias nuevas |

## Límites conocidos
- **No garantiza "exactamente una vez".** Si el proceso muere después de enviar y antes de guardarlo, el reintento repite el aviso. Lleva la misma `Idempotency-Key` para que el receptor lo descarte.
- **El webhook no va firmado:** el receptor no puede comprobar quién lo envía.
- **Por correo, el plan gratis de Resend admite 100 avisos al día.** Los rebotes no se registran.
- **No hay usuarios ni roles.** Quien tenga el secreto puede emitir tokens.
- **La API usa una opción experimental de Lambda** para cargar NestJS 12, que solo existe como ESM. AWS deja fuera de su SLA las funciones que la usan. Se quitaría pasando el proyecto a ESM.
- **Ninguna alarma avisa si la revisión diaria no llega a ejecutarse.** Solo si se ejecuta y falla.
- **La alarma de la DLQ avisa una vez.** No repite el aviso hasta que la cola se vacía y vuelve a recibir mensajes.

## Costo
Menos de **1 USD al mes** estimado para uso bajo en `us-east-1`, sin contar la capa gratuita: unos 0,40 por las alarmas, 0,26 por las consultas de Lambda a la cola y 0,10 por el resto. No hay NAT Gateway, VPC ni servidores encendidos. Un presupuesto avisa al gastar 1 USD.

## Despliegue
GitHub Actions despliega con Terraform, tras una aprobación manual y sin claves de AWS guardadas: usa credenciales temporales por OIDC. [Guía paso a paso](docs/despliegue.md).

## Pruebas
```sh
npm test                    # unitarias, sin Docker
docker compose up -d --wait
npm run test:integracion    # contra DynamoDB Local y ElasticMQ
```
