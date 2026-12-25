# Despliegue

La aplicación se despliega desde GitHub Actions. La base (presupuesto, estado y acceso de GitHub) se crea una sola vez desde tu equipo.

## 1. Crear la base
Con una sesión de administrador en tu cuenta personal, comprueba primero dónde estás:

```sh
aws sts get-caller-identity
cd infra/base
read -r "TF_VAR_correo_alertas?Correo para alertas: " && export TF_VAR_correo_alertas
```

El bucket del estado todavía no existe, así que la primera vez el estado se guarda en tu equipo:

```sh
printf 'terraform {\n  backend "local" {}\n}\n' > backend_override.tf
terraform init
terraform plan -out=base.tfplan
terraform apply base.tfplan
```

Luego se pasa al bucket:

```sh
BUCKET=$(terraform output -raw bucket_estado)
rm backend_override.tf
terraform init -migrate-state -backend-config="bucket=$BUCKET" -backend-config="region=us-east-1"
terraform plan   # debe decir que no hay cambios
rm -f base.tfplan terraform.tfstate terraform.tfstate.backup
```

## 2. Crear el secreto JWT
Se genera y se guarda sin mostrarlo. No pasa por Terraform, así que no queda en el estado:

```sh
aws ssm put-parameter --region us-east-1 --name /alertas/jwt-secreto --type SecureString \
  --value "$(openssl rand -base64 48)"
```

## Opcional: avisos por correo
Con un dominio verificado en [Resend](https://resend.com/domains), crea una clave con permiso **Sending access** y guárdala sin que quede en el historial de la terminal:

```sh
read -rs "CLAVE?Clave de Resend: "
aws ssm put-parameter --region us-east-1 --name /alertas/resend-clave --type SecureString --value "$CLAVE"
unset CLAVE
```

Después, en el entorno `produccion` de GitHub, crea la **variable** `CANAL` con el valor `correo` y el **secreto** `CORREO_REMITENTE`, por ejemplo `Alertas <avisos@tu-dominio>`. Para volver al webhook, cambia `CANAL` a `webhook`.

## 3. Configurar GitHub
En **Settings → Environments**, crea `produccion`:

- **Required reviewers:** tu usuario.
- **Deployment branches:** solo `main`.
- **Environment secrets:**
  - `AWS_ROL`: resultado de `terraform output -raw rol_despliegue`.
  - `BUCKET_ESTADO`: resultado de `terraform output -raw bucket_estado`.
  - `WEBHOOK_URL`: dirección `https` que recibe los avisos.
  - `CORREO_ALERTAS`: correo que recibe las alarmas.

## 4. Desplegar
En **Actions → Despliegue → Run workflow**, ejecuta `plan`, revisa los cambios y después ejecuta `apply`. AWS enviará un correo para confirmar la suscripción a las alarmas: sin confirmarla, no llegan.

Los logs de un repositorio público son visibles para todos. Los secretos y el número de la cuenta se ocultan.

## 5. Usar la API
```sh
JWT_SECRETO=$(aws ssm get-parameter --region us-east-1 --name /alertas/jwt-secreto \
  --with-decryption --query Parameter.Value --output text) node scripts/emitir-token.ts
```

Para recuperar un día perdido:

```sh
aws lambda invoke --region us-east-1 --function-name alertas-programador \
  --cli-binary-format raw-in-base64-out --payload '{"fecha":"2026-12-20"}' /dev/stdout
```

## 6. Borrar todo
Ejecuta el flujo con `destroy`: borra la aplicación y sus datos. Después, borra los secretos:

```sh
aws ssm delete-parameter --region us-east-1 --name /alertas/jwt-secreto
aws ssm delete-parameter --region us-east-1 --name /alertas/resend-clave   # si usaste correo
```

La base se conserva porque guarda el estado y casi no tiene costo.
