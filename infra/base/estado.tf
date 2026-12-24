data "aws_caller_identity" "actual" {}

# Guarda el estado de Terraform, que incluye la URL del webhook.
resource "aws_s3_bucket" "estado" {
  bucket = "alertas-estado-${data.aws_caller_identity.actual.account_id}"

  # El presupuesto se crea antes que todo lo demás.
  depends_on = [aws_budgets_budget.mensual]

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_public_access_block" "estado" {
  bucket                  = aws_s3_bucket.estado.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Permite recuperar un estado anterior si uno se daña.
resource "aws_s3_bucket_versioning" "estado" {
  bucket = aws_s3_bucket.estado.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "estado" {
  bucket     = aws_s3_bucket.estado.id
  depends_on = [aws_s3_bucket_versioning.estado]

  rule {
    id     = "borrar-versiones-antiguas"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }
}
