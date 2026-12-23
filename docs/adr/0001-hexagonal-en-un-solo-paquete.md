# ADR 1: Hexagonal en un solo repositorio y paquete

Estado: aceptada (2026-12-23)

## Contexto
La misma lógica se usa desde tres Lambdas y se prueba sin AWS. Lo más delicado, cuándo avisar y cómo no duplicar, no debe depender de DynamoDB, SQS ni NestJS.

## Decisión
Un solo paquete con dependencias que apuntan hacia adentro:

- `dominio` solo importa de `dominio` y no lee el reloj.
- `aplicacion` solo importa de `aplicacion`, `dominio` y `node:crypto`. Define los puertos.
- `infraestructura`, `api` y `lambdas` conectan los puertos con herramientas concretas.

ESLint lo impide con `no-restricted-imports`. La regla enumera lo permitido, así que una dependencia nueva queda bloqueada en las capas internas sin cambiar la configuración.

## Alternativas
- **Lógica dentro de cada handler:** menos archivos, pero repite reglas y obliga a simular AWS en las pruebas.
- **Un paquete por capa (workspaces):** el límite es más fuerte, pero agrega compilación y versiones para una sola aplicación.
- **`eslint-plugin-boundaries`:** más expresivo, pero es otra dependencia para dos reglas simples.

## Costos
- Más archivos e interfaces que un CRUD directo.
- Los adaptadores en memoria pueden comportarse distinto a DynamoDB. Las pruebas de integración de la etapa 2 deben cubrir la reserva atómica.
- ESLint se puede desactivar con un comentario; el límite depende también de la revisión.
