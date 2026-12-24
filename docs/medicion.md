# Medición

`scripts/medir.ts` crea tareas ficticias por la API, lanza la revisión y cuenta lo que llega a un receptor en tu equipo. AWS lo alcanza por un túnel temporal, así que **los tiempos incluyen tu conexión a internet**.

## 1. Abrir el túnel
```sh
cloudflared tunnel --config /dev/null --url http://127.0.0.1:4000
```

Pon la dirección `https` que muestra, seguida de `/avisos`, en el secreto `WEBHOOK_URL` y despliega con `apply`. El túnel debe seguir abierto hasta terminar: al reiniciarlo cambia la dirección.

## 2. Preparar la terminal
Con una sesión de AWS activa:

```sh
export AWS_REGION=us-east-1 FUNCION=alertas-programador
export API_URL=https://<id>.execute-api.us-east-1.amazonaws.com
export COLA_URL=$(aws sqs get-queue-url --region us-east-1 --queue-name alertas-avisos --query QueueUrl --output text)
export JWT_SECRETO=$(aws ssm get-parameter --region us-east-1 --name /alertas/jwt-secreto --with-decryption --query Parameter.Value --output text)
npm run build
```

## 3. Medir
```sh
npm run medir -- cargar 1000              # unos 4 minutos, por el límite de la API
npm run medir -- ronda 2030-01-08         # normal
npm run medir -- ronda 2030-01-08         # repetida: no debe llegar ningún aviso
npm run medir -- ronda 2030-01-09 --fallos   # 1 de cada 10 falla la primera vez; tarda más de 6 minutos
```

Las tareas vencen en 2030 para que la revisión diaria no las toque.

## 4. Arranque en frío
Lambda registra cada uno como `initDurationMs`:

```sh
aws logs filter-log-events --region us-east-1 --log-group-name /aws/lambda/alertas-notificador \
  --filter-pattern '{ $.record.metrics.initDurationMs > 0 }' --query 'events[].message' --output json |
  jq '[.[] | fromjson | .record.metrics.initDurationMs]'
```
