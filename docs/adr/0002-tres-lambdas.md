# ADR 2: Tres Lambdas con el mismo código base

Estado: aceptada (2026-12-23)

## Contexto
La API, la revisión diaria y el envío se activan por eventos distintos y necesitan permisos y tiempos distintos.

## Decisión
Tres funciones en un solo repositorio, que comparten dominio y casos de uso:

- `api`: NestJS, activada por API Gateway.
- `programador`: activada cada día por EventBridge Scheduler.
- `notificador`: activada por SQS.

NestJS se usa solo en `api`, donde aporta rutas, validación y OpenAPI. Las otras dos son funciones `async` sin framework, para arrancar rápido. ESLint impide importar NestJS en ellas y en `infraestructura`.

## Alternativas
- **Una sola Lambda:** un despliegue más simple, pero con todos los permisos juntos y el arranque de NestJS en cada aviso.
- **Microservicios con repositorios separados:** agregan versiones y contratos para una aplicación pequeña.

## Costos
- Tres empaquetados, roles y grupos de logs que administrar.
- Las tres dependen del mismo esquema de tabla: un cambio de formato debe ser compatible con las versiones desplegadas.
