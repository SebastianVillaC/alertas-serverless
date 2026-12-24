terraform {
  required_version = "~> 1.17.2"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "6.75.0"
    }
  }

  # La primera vez el bucket todavía no existe: docs/despliegue.md explica cómo empezar.
  backend "s3" {
    key          = "base/terraform.tfstate"
    use_lockfile = true
  }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = { Proyecto = "alertas" }
  }
}
