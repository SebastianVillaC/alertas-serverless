# ADR 4: DynamoDB con una sola tabla

Estado: aceptada (2026-12-23)

## Contexto
Las consultas se conocen de antemano: leer por id, listar tareas por estado, listar reglas y ver el historial de una tarea. El volumen es bajo y no se quiere pagar por servidores encendidos.

## Decisión
Una tabla con un índice (`GSI1`), diseñada desde las consultas:

- **Tarea:** `PK=TAREA#<id>`, `SK=META`, `GSI1PK=PENDIENTE|COMPLETADA`, `GSI1SK=<venceEl>#<id>`.
- **Regla:** `PK=REGLA#<id>`, `SK=META`, `GSI1PK=REGLA`, `GSI1SK=<nombre>#<id>`.
- **Envío:** `PK=TAREA#<id>`, `SK=ENVIO#<fecha>#<reglaId>#<canal>`.

Al completar una tarea, cambia de partición en el índice en vez de salir de él. Así se listan las completadas sin otro índice.

Tareas y reglas llevan `version`. Cada cambio exige la versión leída; si otro la cambió antes, la API responde 409. Sin esto, una edición lenta podría reabrir una tarea completada.

La paginación usa la última clave leída, codificada como cursor opaco. El servidor comprueba que pertenezca a la misma consulta.

## Alternativas
- **PostgreSQL:** más flexible para consultas nuevas, pero implica un servidor con costo fijo o conexiones que administrar desde Lambda.
- **Una tabla por entidad:** más fácil de leer, pero son tres recursos y permisos para el mismo resultado.
- **Quitar las completadas del índice:** índice más pequeño, pero listarlas exigiría otro índice o recorrer toda la tabla.

## Costos y límites
- **Una consulta nueva puede exigir otro índice** y rellenar datos existentes.
- **El índice tiene un retraso breve.** Una tarea recién creada puede no aparecer de inmediato en la lista. Las lecturas por id usan la tabla con lectura consistente.
- **`PENDIENTE` concentra la carga en una partición.** Una partición admite unas 1.000 escrituras o 3.000 unidades de lectura por segundo, suficiente para este volumen. Si creciera, se repartiría en `PENDIENTE#0` a `PENDIENTE#N` según el id, y se consultarían todas en paralelo.
- **Las completadas se acumulan** en el índice y ocupan espacio.
- **Si el total es múltiplo de 20,** la última página puede llegar vacía.
