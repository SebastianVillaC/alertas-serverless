import { ReceptorWebhook } from './receptor-webhook.ts';

const puerto = Number(new URL(process.env['WEBHOOK_URL'] ?? 'http://127.0.0.1:4000').port);
const receptor = new ReceptorWebhook();
receptor.alRecibir = ({ titulo, clave, status, repetida }) => {
  console.log(`[receptor] ${status} "${titulo}" ${clave}${repetida ? ' (repetido)' : ''}`);
};
receptor.servidor.listen(puerto, '127.0.0.1', () => {
  console.log(`[receptor] escuchando en http://127.0.0.1:${puerto}`);
});
