locals {
  # Orden necesario: webhook < Lambda < reserva < visibilidad (ADR 3 y 5).
  webhook_espera_s = 5
  notificador_s    = 60
  reserva_s        = 90
  # AWS recomienda al menos 6 veces el tiempo de la Lambda.
  visibilidad_s = 6 * local.notificador_s
}

resource "aws_sqs_queue" "avisos" {
  name                       = "${var.nombre}-avisos"
  visibility_timeout_seconds = local.visibilidad_s

  # Al tercer intento fallido, SQS mueve el mensaje a la DLQ.
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dlq.arn
    maxReceiveCount     = 3
  })
}

resource "aws_sqs_queue" "dlq" {
  name                      = "${var.nombre}-avisos-dlq"
  message_retention_seconds = 14 * 24 * 60 * 60 # El máximo, para tener tiempo de revisarlos.
}

# Conecta la cola con la Lambda: AWS lee los mensajes, invoca y borra los que salieron bien.
resource "aws_lambda_event_source_mapping" "avisos" {
  event_source_arn        = aws_sqs_queue.avisos.arn
  function_name           = aws_lambda_function.funcion["notificador"].arn
  batch_size              = 5
  function_response_types = ["ReportBatchItemFailures"]

  # Limita los envíos simultáneos, para no saturar el webhook ni gastar intentos por concurrencia.
  scaling_config {
    maximum_concurrency = 5
  }

  # AWS comprueba los permisos al crear la conexión.
  depends_on = [aws_iam_role_policy.funcion]
}
