# HTTP API: más barata y simple que REST API, y suficiente para pasar las peticiones a NestJS.
resource "aws_apigatewayv2_api" "api" {
  name          = var.nombre
  protocol_type = "HTTP"
}

resource "aws_apigatewayv2_integration" "api" {
  api_id                 = aws_apigatewayv2_api.api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.funcion["api"].invoke_arn
  payload_format_version = "2.0"
}

# Una sola ruta: NestJS decide qué hacer con cada dirección.
resource "aws_apigatewayv2_route" "todas" {
  api_id    = aws_apigatewayv2_api.api.id
  route_key = "$default"
  target    = "integrations/${aws_apigatewayv2_integration.api.id}"
}

resource "aws_apigatewayv2_stage" "api" {
  api_id      = aws_apigatewayv2_api.api.id
  name        = "$default"
  auto_deploy = true

  # Al superarlo responde 429 sin ejecutar la Lambda. Limita el gasto ante un abuso.
  default_route_settings {
    throttling_rate_limit  = 5
    throttling_burst_limit = 10
  }
}

# Permite que solo esta API invoque la función.
resource "aws_lambda_permission" "api" {
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.funcion["api"].function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.api.execution_arn}/*"
}
