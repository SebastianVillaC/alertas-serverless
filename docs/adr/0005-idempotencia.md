# ADR 5: Idempotencia con escritura condicional

Estado: aceptada (2026-12-23)

## Contexto
SQS puede repetir un mensaje, y `programador` se puede ejecutar dos veces el mismo día. El responsable no debe recibir avisos duplicados.

## Decisión
Cada aviso tiene una clave: tarea, fecha, regla y canal. Antes de llamar al webhook, `notificador` reserva esa clave en DynamoDB con una escritura condicional. La reserva se obtiene si el envío no existe, si falló o si la reserva anterior venció.

- **`enviado`:** se da por hecho y el mensaje se borra.
- **`en_proceso` vigente:** se devuelve a la cola. Darlo por hecho perdería el aviso si la otra ejecución murió.
- **Resultado tardío:** solo se guarda si el número de intento coincide, para no pisar a quien retomó el envío.

La reserva dura más que la Lambda y menos que la visibilidad. Así, nadie la toma mientras otro trabaja, y ya venció cuando llega el siguiente intento.

## Alternativas
- **Leer y luego escribir:** dos ejecuciones pueden leer "no existe" a la vez y enviar las dos.
- **Guardar solo después de enviar:** no protege de dos entregas simultáneas.
- **Un bloqueo en Redis:** otro servicio, con costo fijo, para algo que DynamoDB ya ofrece.

## Costos y límites
- **No es "exactamente una vez".** Si el proceso muere después de enviar y antes de guardar, el reintento envía un duplicado. También ocurre si el webhook acepta el aviso pero su respuesta llega tarde.
- Por eso el webhook lleva la clave en `Idempotency-Key`: el receptor debe descartar las que ya procesó.
- Cada aviso cuesta dos escrituras adicionales.
