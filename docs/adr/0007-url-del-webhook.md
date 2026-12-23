# ADR 7: URL del webhook por configuración del despliegue

Estado: aceptada (2026-12-23)

## Contexto
Si un cliente de la API pudiera elegir la URL, haría que el servicio llamara a direcciones que él no alcanza, como servicios internos. Ese ataque se llama SSRF.

## Decisión
- La URL se define al desplegar y es la misma para todos los avisos. La API no la recibe ni la muestra.
- Debe usar `https`, salvo en `127.0.0.1`, porque el aviso lleva el nombre y el correo del responsable.
- No se siguen redirecciones: el destino podría desviar el aviso a otra dirección.
- Los errores y logs no incluyen la URL, que puede contener un secreto.

## Alternativas
- **URL por regla o por tarea:** más flexible, pero obliga a validar destinos y a resolver DNS de forma segura.
- **Lista de dominios permitidos:** útil si hubiera varios destinos. Hoy hay uno.

## Costos y límites
- Cambiar el destino exige desplegar de nuevo.
- El receptor no puede comprobar quién envía el aviso: no se firma el contenido. La protección es mantener la URL en secreto.
