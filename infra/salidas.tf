output "api_url" {
  description = "Dirección pública de la API."
  value       = aws_apigatewayv2_api.api.api_endpoint
}

output "dlq_url" {
  description = "Cola con los avisos que fallaron tres veces."
  value       = aws_sqs_queue.dlq.url
}
