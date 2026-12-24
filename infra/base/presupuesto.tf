# Avisa, pero no detiene nada: AWS no corta el servicio al superar un presupuesto.
resource "aws_budgets_budget" "mensual" {
  name         = "alertas-mensual"
  budget_type  = "COST"
  limit_amount = "5"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  # Se espera gastar menos de 1 USD al mes: llegar a esa cifra ya merece una revisión.
  notification {
    notification_type          = "ACTUAL"
    comparison_operator        = "GREATER_THAN"
    threshold                  = 1
    threshold_type             = "ABSOLUTE_VALUE"
    subscriber_email_addresses = [var.correo_alertas]
  }

  notification {
    notification_type          = "FORECASTED"
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    subscriber_email_addresses = [var.correo_alertas]
  }
}
