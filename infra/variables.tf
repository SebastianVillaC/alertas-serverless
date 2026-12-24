variable "region" {
  description = "Región de AWS donde se despliega todo."
  type        = string
  default     = "us-east-1"
}

variable "nombre" {
  description = "Prefijo de todos los recursos."
  type        = string
  default     = "alertas"
}

variable "webhook_url" {
  description = "Destino de los avisos. Queda en el estado de Terraform: trátalo como secreto."
  type        = string
  sensitive   = true

  validation {
    condition     = startswith(var.webhook_url, "https://")
    error_message = "El webhook debe usar https."
  }
}

variable "jwt_parametro" {
  description = "Nombre del parámetro de SSM con el secreto JWT. Se crea fuera de Terraform."
  type        = string
  default     = "/alertas/jwt-secreto"

  validation {
    condition     = startswith(var.jwt_parametro, "/")
    error_message = "El nombre debe empezar con /."
  }
}

variable "correo_alertas" {
  description = "Correo que recibe las alarmas."
  type        = string
  sensitive   = true
}
