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

variable "canal" {
  description = "Cómo se envían los avisos: webhook o correo."
  type        = string
  default     = "webhook"

  validation {
    condition     = contains(["webhook", "correo"], var.canal)
    error_message = "El canal debe ser webhook o correo."
  }
}

variable "correo_remitente" {
  description = "Remitente de los avisos por correo, de un dominio verificado en Resend."
  type        = string
  default     = ""
  sensitive   = true

  validation {
    condition     = var.canal != "correo" || strcontains(var.correo_remitente, "@")
    error_message = "El canal correo necesita un remitente."
  }
}

variable "resend_parametro" {
  description = "Nombre del parámetro de SSM con la clave de Resend. Se crea fuera de Terraform."
  type        = string
  default     = "/alertas/resend-clave"
}

variable "webhook_url" {
  description = "Destino de los avisos por webhook. Queda en el estado de Terraform: trátalo como secreto."
  type        = string
  default     = ""
  sensitive   = true

  validation {
    condition     = var.canal != "webhook" || startswith(var.webhook_url, "https://")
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
