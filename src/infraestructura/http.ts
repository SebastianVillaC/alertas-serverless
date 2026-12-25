export interface Peticion {
  /** Nombre para los errores. Nunca la URL, que puede contener un secreto. */
  readonly destino: string;
  readonly url: string;
  readonly headers: Record<string, string>;
  readonly cuerpo: object;
  readonly esperaMs: number;
}

/** Hace un POST con JSON. Falla si el destino no responde a tiempo o no responde 2xx. */
export async function publicarJson({ destino, url, headers, cuerpo, esperaMs }: Peticion): Promise<void> {
  const signal = AbortSignal.timeout(esperaMs);
  let respuesta: Response;
  try {
    respuesta = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(cuerpo),
      // Seguir una redirección permitiría desviar el aviso a otra dirección.
      redirect: 'manual',
      signal,
    });
  } catch (error) {
    throw new Error(
      signal.aborted ? `${destino} no respondió en ${esperaMs} ms` : `${destino} no aceptó la conexión`,
      { cause: error },
    );
  }
  // Solo importa el código. Descartar el cuerpo libera la conexión, y podría traer datos personales.
  await respuesta.body?.cancel();
  if (!respuesta.ok) throw new Error(`${destino} respondió ${respuesta.status}`);
}
