locals {
  # Un solo evento basta para avisar.
  alarmas = {
    dlq = {
      descripcion = "Hay avisos que fallaron tres veces."
      espacio     = "AWS/SQS"
      metrica     = "ApproximateNumberOfMessagesVisible"
      estadistica = "Maximum"
      dimensiones = { QueueName = aws_sqs_queue.dlq.name }
    }
    # Incluye los 500 de NestJS, que para Lambda no cuentan como error.
    api = {
      descripcion = "La API respondió con un error interno."
      espacio     = "AWS/ApiGateway"
      metrica     = "5xx"
      estadistica = "Sum"
      dimensiones = { ApiId = aws_apigatewayv2_api.api.id }
    }
    programador = {
      descripcion = "La revisión diaria falló: hay que repetirla con la fecha de ese día."
      espacio     = "AWS/Lambda"
      metrica     = "Errors"
      estadistica = "Sum"
      dimensiones = { FunctionName = aws_lambda_function.funcion["programador"].function_name }
    }
    # Un aviso que falla no cuenta aquí: se reintenta, y si no sale, llega a la DLQ.
    notificador = {
      descripcion = "La función que envía avisos se interrumpió."
      espacio     = "AWS/Lambda"
      metrica     = "Errors"
      estadistica = "Sum"
      dimensiones = { FunctionName = aws_lambda_function.funcion["notificador"].function_name }
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "alarma" {
  for_each = local.alarmas

  alarm_name          = "${var.nombre}-${each.key}"
  alarm_description   = each.value.descripcion
  namespace           = each.value.espacio
  metric_name         = each.value.metrica
  statistic           = each.value.estadistica
  dimensions          = each.value.dimensiones
  period              = 60
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching" # Sin actividad no hay métricas, y eso es normal.
  alarm_actions       = [aws_sns_topic.alarmas.arn]
}

# CloudWatch publica aquí y SNS lo envía por correo. La suscripción se confirma desde el correo.
resource "aws_sns_topic" "alarmas" {
  name = "${var.nombre}-alarmas"
}

resource "aws_sns_topic_subscription" "correo" {
  topic_arn = aws_sns_topic.alarmas.arn
  protocol  = "email"
  endpoint  = var.correo_alertas
}
