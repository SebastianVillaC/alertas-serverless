variable "region" {
  description = "Región de AWS."
  type        = string
  default     = "us-east-1"
}

variable "correo_alertas" {
  description = "Correo que recibe las alertas de presupuesto."
  type        = string
  sensitive   = true
}
