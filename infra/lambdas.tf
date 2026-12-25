locals {
  funciones = {
    api = {
      handler = "dist/lambdas/api.handler"
      tiempo  = 15
      memoria = 1024 # Más memoria también da más CPU, y NestJS arranca más rápido.
      entorno = {
        JWT_PARAMETRO = var.jwt_parametro
        # NestJS 12 solo existe como ESM y nuestro código es CommonJS. Node 26 permite cargarlo con
        # require(), pero Lambda lo desactiva si no se pide aquí.
        NODE_OPTIONS = "--experimental-require-module"
      }
    }
    programador = {
      handler = "index.handler"
      tiempo  = 120
      memoria = 256
      entorno = { COLA_URL = aws_sqs_queue.avisos.url }
    }
    notificador = {
      handler = "index.handler"
      tiempo  = local.notificador_s
      memoria = 256
      entorno = merge({
        CANAL           = var.canal
        ENVIO_ESPERA_MS = tostring(local.envio_espera_s * 1000)
        RESERVA_MS      = tostring(local.reserva_s * 1000)
        }, local.por_correo ? {
        CORREO_REMITENTE = var.correo_remitente
        RESEND_PARAMETRO = var.resend_parametro
        } : {
        WEBHOOK_URL = var.webhook_url
      })
    }
  }
}

# Comprime lo que dejó `npm run empaquetar` en build/.
data "archive_file" "funcion" {
  for_each    = local.funciones
  type        = "zip"
  source_dir  = "${path.module}/../build/${each.key}"
  output_path = "${path.module}/../build/${each.key}.zip"
}

resource "aws_lambda_function" "funcion" {
  for_each = local.funciones

  function_name    = "${var.nombre}-${each.key}"
  role             = aws_iam_role.funcion[each.key].arn
  runtime          = "nodejs26.x"
  architectures    = ["arm64"]
  handler          = each.value.handler
  filename         = data.archive_file.funcion[each.key].output_path
  source_code_hash = data.archive_file.funcion[each.key].output_base64sha256
  timeout          = each.value.tiempo
  memory_size      = each.value.memoria

  environment {
    variables = merge({ TABLA = aws_dynamodb_table.alertas.name }, each.value.entorno)
  }

  logging_config {
    log_format = "JSON"
    log_group  = aws_cloudwatch_log_group.funcion[each.key].name
  }
}

# Se crean aquí para fijar la retención: los que crea Lambda guardan los logs para siempre.
resource "aws_cloudwatch_log_group" "funcion" {
  for_each          = local.funciones
  name              = "/aws/lambda/${var.nombre}-${each.key}"
  retention_in_days = 14
}
