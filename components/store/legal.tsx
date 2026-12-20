import type { Store } from '@/lib/stores';
import { VERTICALS, verticalOf } from '@/lib/verticals';

// Textos legais base para lojas em Portugal. São um ponto de partida: cada empresa deve
// revê-los com o seu jurista. Os dados da empresa vêm das Definições do painel.

type Legal = Store & { legal_name?: string | null; nif?: string | null; address?: Record<string, string> | null };

function Company({ store }: { store: Legal }) {
  const a = store.address ?? {};
  return (
    <p>
      <strong>{store.legal_name || store.name}</strong>
      {store.nif && <>, NIF {store.nif}</>}
      {a.line1 && <>, com sede em {a.line1}, {a.postal_code} {a.city}</>}
      {store.email && <>. Contacto: <a href={`mailto:${store.email}`}>{store.email}</a></>}
      {store.phone && <> · {store.phone}</>}.
    </p>
  );
}

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-semibold">{title}</h1>
      <div className="prose-legal mt-6 space-y-4 text-[15px] leading-relaxed text-slate-700 [&_h2]:mt-8 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-ink [&_a]:underline">
        {children}
      </div>
    </main>
  );
}

export function Terms({ store }: { store: Legal }) {
  const returns = VERTICALS[verticalOf(store.settings)].returns;
  return (
    <>
      <h2>1. Identificação</h2>
      <Company store={store} />
      <h2>2. Encomendas e preços</h2>
      <p>Os preços incluem IVA à taxa legal em vigor. Os portes são apresentados antes da confirmação da encomenda. O contrato considera-se celebrado com a confirmação do pagamento.</p>
      <h2>3. Pagamento</h2>
      <p>Aceitamos MB WAY, referência Multibanco e cartão (incluindo Apple Pay e Google Pay), conforme disponível no checkout. As referências Multibanco e os pedidos MB WAY têm prazo; se o pagamento não for feito a tempo, a encomenda é cancelada e os artigos voltam a ficar disponíveis.</p>
      <h2>4. Entrega</h2>
      <p>Os prazos indicados no checkout são estimativas da transportadora. O prazo máximo de entrega é de 30 dias, salvo acordo em contrário (art. 19.º do Decreto-Lei n.º 24/2014).</p>
      <h2 id="devolucoes" className="scroll-mt-32">5. Direito de livre resolução (14 dias)</h2>
      <p>Pode desistir da compra no prazo de 14 dias a contar da receção dos artigos, sem indicar motivo, contactando-nos por escrito. Devolvemos todos os pagamentos recebidos, incluindo os portes de envio standard, até 14 dias após sermos informados, podendo reter o reembolso até recebermos os artigos. Os custos de devolução ficam a cargo do cliente, salvo indicação em contrário da loja.</p>
      {returns === 'perishable' && (
        <p><strong>Produtos alimentares:</strong> por serem bens suscetíveis de se deteriorarem rapidamente, os produtos perecíveis não estão abrangidos pelo direito de livre resolução. Se receber um produto danificado ou fora de prazo, contacte-nos no dia da entrega para o substituirmos ou reembolsarmos.</p>
      )}
      {returns === 'hygiene' && (
        <p><strong>Produtos selados:</strong> por razões de saúde e higiene, os produtos cujo selo tenha sido aberto após a entrega não podem ser devolvidos. Os produtos por abrir podem ser devolvidos no prazo de 14 dias.</p>
      )}
      <p>Nos termos do art. 17.º do Decreto-Lei n.º 24/2014, não há direito de livre resolução em: bens feitos por medida ou personalizados; bens que se possam deteriorar ou ficar rapidamente fora de prazo; bens selados que não possam ser devolvidos por razões de saúde ou higiene e cujo selo tenha sido aberto; gravações de áudio ou vídeo e programas informáticos selados cujo selo tenha sido aberto; jornais e revistas.</p>
      <h2>6. Garantia</h2>
      <p>Os bens têm a garantia legal de conformidade de 3 anos (Decreto-Lei n.º 84/2021).</p>
      <h2>7. Resolução de litígios</h2>
      <p>Em caso de litígio de consumo, o consumidor pode recorrer a uma entidade de resolução alternativa de litígios (Lei n.º 144/2015), como o CNIACC — Centro Nacional de Informação e Arbitragem de Conflitos de Consumo (<a href="https://www.cniacc.pt" target="_blank" rel="noopener">www.cniacc.pt</a>). A lista completa de entidades está no Portal do Consumidor (<a href="https://www.consumidor.gov.pt" target="_blank" rel="noopener">www.consumidor.gov.pt</a>). Dispomos de <a href="https://www.livroreclamacoes.pt" target="_blank" rel="noopener">Livro de Reclamações Eletrónico</a>.</p>
    </>
  );
}

export function Privacy({ store }: { store: Legal }) {
  return (
    <>
      <h2>1. Responsável pelo tratamento</h2>
      <Company store={store} />
      <h2>2. Que dados tratamos e porquê</h2>
      <p>Nome, contactos, moradas, NIF e dados da encomenda, para executar o contrato (entregas, pagamentos, apoio ao cliente) e cumprir obrigações legais (faturação). Com o seu consentimento, o e-mail para envio de novidades e cookies de análise e marketing.</p>
      <h2>3. Com quem partilhamos</h2>
      <p>Prestadores necessários à encomenda: plataforma da loja (Brivon), alojamento (Supabase, Netlify), pagamentos (ifthenpay, Stripe), transportadoras (ex.: CTT), faturação certificada e envio de e-mails. Não vendemos dados pessoais.</p>
      <h2>4. Durante quanto tempo</h2>
      <p>Os dados de faturação são guardados durante 10 anos (obrigação fiscal). Os restantes, enquanto a relação comercial se mantiver ou até retirar o consentimento.</p>
      <h2>5. Os seus direitos</h2>
      <p>Pode pedir acesso, retificação, apagamento, limitação, portabilidade e opor-se ao tratamento, contactando-nos pelo e-mail acima. Se tiver conta, em &quot;A minha conta → Privacidade&quot; pode descarregar os seus dados, gerir a newsletter e apagar os seus dados. Pode retirar o consentimento a qualquer momento. Tem o direito de apresentar reclamação à CNPD (<a href="https://www.cnpd.pt" target="_blank" rel="noopener">www.cnpd.pt</a>).</p>
      <h2 id="cookies" className="scroll-mt-32">6. Cookies</h2>
      <p><strong>Essenciais</strong> (sempre ativos, não precisam de consentimento): sessão, cesto de compras e início de sessão na conta. <strong>Análise e marketing</strong> (só com o seu consentimento, se a loja os usar): Google Analytics, Google Ads e Meta Pixel, para medir visitas e mostrar anúncios relevantes. Pode mudar a sua escolha a qualquer momento em &quot;Preferências de cookies&quot;, no rodapé da loja.</p>
      <h2>7. Início de sessão com Google</h2>
      <p>Se entrar com a sua conta Google, recebemos apenas o seu nome e e-mail, para criar e identificar a sua conta.</p>
    </>
  );
}
