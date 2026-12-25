# ADR 8: Correo con Resend como segundo canal

Estado: aceptada (2026-12-24)

## Contexto
El webhook sirve para integrar otros sistemas, pero una persona espera un correo. El puerto `Notificador` permite agregar otro destino sin cambiar cuándo se avisa ni cómo se evitan duplicados.

## Decisión
- Un segundo adaptador llama a la API HTTP de Resend con `fetch`, sin dependencias nuevas.
- El canal se elige al desplegar, con `canal = "webhook"` o `"correo"`. Se usa uno a la vez.
- La clave de Resend se crea en SSM, fuera de Terraform. La Lambda solo puede leerla si el canal es `correo`.
- Se envía la misma clave de idempotencia. Resend la recuerda 24 horas, así que un reintento en ese plazo no repite el correo.
- El mensaje es solo texto: el título lo escribe un usuario y en HTML habría que escaparlo.
- Con correo, `notificador` procesa los avisos de uno en uno y con dos ejecuciones a la vez, porque Resend admite 10 peticiones por segundo.

## Alternativas
- **Amazon SES:** queda dentro de AWS y usa IAM en vez de una clave, pero exige verificar el dominio y pedir la salida del modo de pruebas. Con Resend el dominio ya estaba verificado.
- **SMTP:** funciona con cualquier proveedor, pero necesita una dependencia.
- **Los dos canales a la vez:** exigiría un mensaje por canal, para reintentar uno sin el otro.

## Costos y límites
- Otro proveedor recibe el nombre y el correo del responsable.
- El plan gratis permite 100 correos al día. Los que pasen de ahí fallan tres veces y llegan a la DLQ.
- Que Resend acepte el correo no garantiza que llegue: los rebotes no se registran.
