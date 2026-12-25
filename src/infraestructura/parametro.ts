import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';

/** Lee un secreto de SSM al arrancar. Así no aparece en la configuración de la Lambda ni en Terraform. */
export async function leerSecreto(nombre: string | undefined): Promise<string> {
  const { Parameter } = await new SSMClient().send(
    new GetParameterCommand({ Name: nombre, WithDecryption: true }),
  );
  return Parameter?.Value ?? '';
}
