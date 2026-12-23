resource "aws_scheduler_schedule" "diario" {
  name                         = "${var.nombre}-diario"
  schedule_expression          = "cron(0 8 * * ? *)" # Cada día a las 8:00.
  schedule_expression_timezone = "America/Bogota"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_lambda_function.funcion["programador"].arn
    role_arn = aws_iam_role.horario.arn
    input    = jsonencode({}) # Sin fecha: `programador` usa la de hoy.

    # Repetir es seguro: `notificador` descarta los avisos ya enviados.
    retry_policy {
      maximum_retry_attempts       = 3
      maximum_event_age_in_seconds = 3600
    }
  }
}

data "aws_iam_policy_document" "confianza_horario" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["scheduler.amazonaws.com"]
    }
    # Evita que un horario de otra cuenta use este rol.
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.actual.account_id]
    }
  }
}

resource "aws_iam_role" "horario" {
  name               = "${var.nombre}-horario"
  assume_role_policy = data.aws_iam_policy_document.confianza_horario.json
}

data "aws_iam_policy_document" "horario" {
  statement {
    actions   = ["lambda:InvokeFunction"]
    resources = [aws_lambda_function.funcion["programador"].arn]
  }
}

resource "aws_iam_role_policy" "horario" {
  name   = "invocar-programador"
  role   = aws_iam_role.horario.id
  policy = data.aws_iam_policy_document.horario.json
}
