/** Lo que la API exige y el script de prueba emite. El algoritmo es fijo: no se confía en el del token. */
export const JWT = {
  algoritmo: 'HS256',
  emisor: 'alertas-serverless',
  audiencia: 'alertas-api',
  vigencia: '1h',
} as const;
