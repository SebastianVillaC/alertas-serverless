locals {
  # GitHub agrega los ids numéricos: si alguien reutilizara el nombre, no podría entrar.
  sujeto = "repo:SebastianVillaC@104165424/alertas-serverless@1509329208:environment:produccion"
}

# AWS confía en los tokens que firma GitHub. Así no hay claves permanentes guardadas.
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
  depends_on     = [aws_budgets_budget.mensual]
}

# Solo entra un trabajo de este repositorio, en la rama main y con el entorno `produccion`,
# que exige aprobación manual.
data "aws_iam_policy_document" "confianza_github" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = [local.sujeto]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:ref"
      values   = ["refs/heads/main"]
    }
  }
}

# El nombre no empieza con `alertas-`: así, este rol no puede modificarse a sí mismo.
resource "aws_iam_role" "despliegue" {
  name                 = "github-despliegue-alertas"
  assume_role_policy   = data.aws_iam_policy_document.confianza_github.json
  max_session_duration = 3600
}

locals {
  cuenta = data.aws_caller_identity.actual.account_id
  zona   = "${var.region}:${local.cuenta}"
}

# Administra solo los recursos `alertas*`. Límite conocido: como puede crear roles con ese prefijo,
# podría darles más permisos. Lo controlan la aprobación manual y la rama main.
data "aws_iam_policy_document" "despliegue" {
  statement {
    sid       = "ListarEstado"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.estado.arn]
  }
  statement {
    sid       = "EstadoDeLaAplicacion"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.estado.arn}/app/*"]
  }
  statement {
    sid = "RecursosDeLaAplicacion"
    actions = [
      "dynamodb:*", "sqs:*", "sns:*", "scheduler:*", "lambda:*", "logs:*", "cloudwatch:*",
    ]
    resources = [
      "arn:aws:dynamodb:${local.zona}:table/alertas*",
      "arn:aws:sqs:${local.zona}:alertas-*",
      "arn:aws:sns:${local.zona}:alertas-*",
      "arn:aws:scheduler:${local.zona}:schedule/default/alertas-*",
      "arn:aws:lambda:${local.zona}:function:alertas-*",
      "arn:aws:logs:${local.zona}:log-group:/aws/lambda/alertas-*",
      "arn:aws:cloudwatch:${local.zona}:alarm:alertas-*",
    ]
  }
  # El id de estos recursos lo asigna AWS, así que no se puede filtrar por nombre.
  statement {
    sid       = "ApiGateway"
    actions   = ["apigateway:GET", "apigateway:POST", "apigateway:PATCH", "apigateway:PUT", "apigateway:DELETE", "apigateway:TagResource", "apigateway:UntagResource"]
    resources = ["arn:aws:apigateway:${var.region}::/apis", "arn:aws:apigateway:${var.region}::/apis/*", "arn:aws:apigateway:${var.region}::/tags/*"]
  }
  statement {
    sid       = "ConexionConLaCola"
    actions   = ["lambda:CreateEventSourceMapping", "lambda:UpdateEventSourceMapping", "lambda:DeleteEventSourceMapping"]
    resources = ["*"]
    condition {
      test     = "ArnLike"
      variable = "lambda:FunctionArn"
      values   = ["arn:aws:lambda:${local.zona}:function:alertas-*"]
    }
  }
  # AWS no permite limitar estas acciones a un recurso con nombre.
  statement {
    sid = "Consultas"
    actions = [
      "lambda:GetEventSourceMapping", "lambda:ListEventSourceMappings", "lambda:ListTags",
      "lambda:TagResource", "logs:DescribeLogGroups", "cloudwatch:DescribeAlarms",
    ]
    resources = ["*"]
  }
  statement {
    sid = "Roles"
    actions = [
      "iam:CreateRole", "iam:DeleteRole", "iam:GetRole", "iam:UpdateRole", "iam:UpdateAssumeRolePolicy",
      "iam:TagRole", "iam:UntagRole", "iam:PutRolePolicy", "iam:GetRolePolicy", "iam:DeleteRolePolicy",
      "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:ListInstanceProfilesForRole",
    ]
    resources = ["arn:aws:iam::${local.cuenta}:role/alertas-*"]
  }
  statement {
    sid       = "EntregarRoles"
    actions   = ["iam:PassRole"]
    resources = ["arn:aws:iam::${local.cuenta}:role/alertas-*"]
    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["lambda.amazonaws.com", "scheduler.amazonaws.com"]
    }
  }
}

resource "aws_iam_role_policy" "despliegue" {
  name   = "despliegue"
  role   = aws_iam_role.despliegue.id
  policy = data.aws_iam_policy_document.despliegue.json
}

output "rol_despliegue" {
  description = "Va en el secreto AWS_ROL de GitHub."
  value       = aws_iam_role.despliegue.arn
}

output "bucket_estado" {
  description = "Va en el secreto BUCKET_ESTADO de GitHub."
  value       = aws_s3_bucket.estado.bucket
}
