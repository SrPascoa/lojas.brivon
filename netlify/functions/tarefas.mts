// Função agendada do Netlify: chama a rota de tarefas do site a cada 15 minutos.
// Requer a variável CRON_SECRET (a mesma no site). URL é definido pelo Netlify.
export default async () => {
  const res = await fetch(`${process.env.URL}/api/cron/tarefas`, {
    method: 'POST', headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  console.log('[tarefas]', res.status, await res.text());
  return new Response('ok');
};

export const config = { schedule: '*/15 * * * *' };
