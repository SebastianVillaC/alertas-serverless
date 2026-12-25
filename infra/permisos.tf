data "aws_caller_identity" "actual" {}

locals {
  indice_arn = "${aws_dynamodb_table.alertas.arn}/index/GSI1"
  ssm_arn    = "arn:aws:ssm:${var.region}:${data.aws_caller_identity.actual.account_id}:parameter"

  # Lo mínimo que usa cada función. Lo que no aparece aquí queda negado.
  permisos = {
    api = [
      { acciones = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:Query"], recurso = aws_dynamodb_table.alertas.arn },
      { acciones = ["dynamodb:Query"], recurso = local.indice_arn },
      { acciones = ["ssm:GetParameter"], recurso = "${local.ssm_arn}${var.jwt_parametro}" },
    ]
    programador = [
      { acciones = ["dynamodb:Query"], recurso = local.indice_arn },
      { acciones = ["dynamodb:GetItem"], recurso = aws_dynamodb_table.alertas.arn },
      { acciones = ["sqs:SendMessage"], recurso = aws_sqs_queue.avisos.arn },
    ]
    notificador = concat([
      { acciones = ["dynamodb:GetItem", "dynamodb:UpdateItem"], recurso = aws_dynamodb_table.alertas.arn },
      { acciones = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"], recurso = aws_sqs_queue.avisos.arn },
      ], local.por_correo ? [
      { acciones = ["ssm:GetParameter"], recurso = "${local.ssm_arn}${var.resend_parametro}" },
    ] : [])
  }
}

# Quién puede usar el rol: solo el servicio Lambda.
data "aws_iam_policy_document" "confianza_lambda" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "funcion" {
  for_each           = local.funciones
  name               = "${var.nombre}-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.confianza_lambda.json
}

# Qué puede hacer el rol.
data "aws_iam_policy_document" "funcion" {
  for_each = local.permisos

  dynamic "statement" {
    for_each = each.value
    content {
      actions   = statement.value.acciones
      resources = [statement.value.recurso]
    }
  }

  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.funcion[each.key].arn}:*"]
  }
}

resource "aws_iam_role_policy" "funcion" {
  for_each = local.permisos
  name     = "permisos"
  role     = aws_iam_role.funcion[each.key].id
  policy   = data.aws_iam_policy_document.funcion[each.key].json
}
