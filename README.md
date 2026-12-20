# Lojas Online (Brivon)

Plataforma multi-loja: cada empresa tem a sua loja em `loja.brivon.pt/<slug>` (ou domínio próprio),
com as suas ligações (Stripe Connect, ifthenpay, Moloni ou InvoiceXpress, CTT, Resend).

## Estrutura
- `supabase/migrations/` — schema, RLS e regras (único sítio onde a base de dados muda)
- `supabase/seed.sql` — contas de TESTE com `password123` (só local, nunca num projeto online)
- `supabase/seeds/demo-lojas.sql` — lojas de exemplo Atelier Atlântico + AgroPascoa
- `supabase/tests/` — testes SQL (isolamento RLS, stock, soft-delete, encomendas, lojas)
- `scripts/test-db.mjs` — corre tudo em PGlite (Postgres em WASM), sem Docker

## Comandos
```bash
npm install
npm run test:db            # migrations + seed + testes
npm run test:db -- stock   # só os ficheiros cujo nome contém "stock"
```

Supabase real: `npx supabase init` (só a primeira vez), `npx supabase link`, `npx supabase db push`.

## Frontend (Next.js 16)
```bash
cp .env.example .env.local   # preencher URL e anon key do Supabase
npm run dev                  # http://localhost:3000/AtelierAtlantico
```

## Publicar no Netlify
1. **Supabase:** criar o projeto em supabase.com e depois
   `npx supabase link --project-ref <ref>` e `npx supabase db push` (**sem** `--include-seed`).
   Lojas de exemplo num projeto online, com um owner que já exista:
   ```bash
   # demo.sql = "select set_config('seed.owner_email', 'eu@exemplo.pt', false);" + seeds/demo-lojas.sql
   npx supabase db query --linked -f demo.sql
   ```
2. **Código no GitHub:** `git init`, commit e push para um repositório.
3. **Netlify:** Add new site → Import from Git → escolher o repositório.
   O `netlify.toml` já define o build. O Netlify instala sozinho o adaptador do Next.js.
4. **Variáveis** (Site configuration → Environment variables): `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` e `PLATFORM_HOSTS=loja.brivon.pt`. Depois, Deploy.
5. **Domínio da plataforma:** Domain management → Add domain `loja.brivon.pt`, e no DNS
   do brivon.pt criar `CNAME loja → <site>.netlify.app`.

Sem domínio, o site funciona logo em `https://<site>.netlify.app/AtelierAtlantico`.

### Domínio próprio de uma loja (ex.: atelieratlantico.pt)
1. Netlify → Domain management → Add domain alias `atelieratlantico.pt` (o certificado SSL é automático).
2. No DNS da empresa: `ALIAS/A` para o Netlify (ou `CNAME www → <site>.netlify.app`).
3. Na base de dados: registar o domínio em `store_domains` e marcá-lo como verificado
   (`verified_at`). Na Fase 5 o backoffice faz isto pela API do Netlify.

## Login de empresas e plataforma
- `/entrar`: login por e-mail e palavra-passe. `/recuperar-palavra-passe` envia um link.
- `/painel`: as lojas do utilizador. Cada loja tem nome, link, logótipo e equipa (convites pelo owner).
- `/developer`: **Developer Console** da Brivon (invisível a quem não é admin da plataforma; `/painel/plataforma` redireciona para cá). Reúne Dashboard (MRR, empresas pagantes, experiências a terminar, renovações, registos e vendas das lojas, sem lojas internas), Empresas e ficha de cada loja, Utilizadores, Planos contratados, Transferências, Faturação, Planos e preços, Avisos às empresas (no topo do painel de cada loja), Acessos de suporte (só leitura, 60 min), Erros agrupados e Estado do sistema.

### Planos e subscrição das empresas (`/planos`, `/criar-loja`, `/painel/<loja>/plano`)
- **Registo autónomo**: `/planos` (preços) → `/criar-loja` (conta + e-mail de confirmação pela Resend da plataforma)
  → `/painel/nova-loja` (link e ramo). A loja começa em rascunho com **14 dias grátis** e as funcionalidades do Crescimento.
  O registo dispensa a escolha de plano e o cartão. Nos últimos 3 dias, o painel lembra o responsável ou administrador de escolher um plano.
  Cada pessoa cria até 3 lojas sozinha; acima disso, pela Brivon.
- **Planos** (tabela `platform_plans`, editável em `/developer/planos`): Essencial 29 €, Crescimento 79 €, Profissional 199 € por mês + IVA,
  **sem comissão**. Limites de produtos/equipa e funcionalidades (`features`): domínio próprio, faturação Moloni/InvoiceXpress,
  CTT, carrinhos abandonados, cartões-oferta e pixels a partir do Crescimento; exportações CSV e suporte prioritário no Profissional.
- **Cobrança** pela conta Stripe **da Brivon** (cartão ou débito direto SEPA). Os produtos e preços são criados sozinhos na Stripe
  na primeira subscrição. Os dias de experiência que faltam mantêm-se ao subscrever. Mudar de plano no painel é proporcional;
  cartão, faturas, NIF e cancelamento ficam no portal da Stripe.
- **Transferência bancária** (como na app Brivon): só anual, 12 meses pelo preço de 10 + IVA. A empresa pede em "Plano", recebe a
  referência `LOJ-AAAA-NNNN`, transfere e anexa o comprovativo (bucket privado `payment-proofs`). A Brivon confirma em
  `/developer/transferencias`: só aí o plano fica ativo. Há 7 dias de cortesia, uma vez por período. O pedido caduca em
  14 dias sem comprovativo. Avisos de renovação a 30, 15 e 7 dias. **A fatura certificada é emitida à mão.**
- **Sem plano pago** (experiência terminada, ou a Stripe desistiu de cobrar): a montra mostra "temporariamente indisponível",
  a BD recusa encomendas novas e o painel só mostra a escolha de plano. Nada é apagado.
- Acordos diretos e lojas internas: em `/developer` a Brivon cria lojas já ativas (faturação manual em `/developer/faturacao`, só para lojas sem Stripe e não internas), prolonga experiências grátis e marca lojas internas de demonstração/teste para ficarem fora das métricas e da faturação.

Configurar (uma vez):
1. Variáveis: `BRIVON_STRIPE_SECRET_KEY`, `BRIVON_STRIPE_WEBHOOK_SECRET` (um webhook só para as lojas, diferente do da app) e, opcional,
   `BRIVON_STRIPE_TAX_RATE_ID` (sem ela, o IVA é calculado pelo Stripe Tax). Transferência: `BRIVON_IBAN`, `BRIVON_BANK_NAME`, `BRIVON_ADMIN_EMAIL`. Para o e-mail de registo: `RESEND_API_KEY` + `RESEND_FROM`.
2. Stripe → Webhooks: `https://<site>/api/webhooks/brivon` com `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`.
3. Stripe → Settings → Billing: ativar o **portal do cliente** (atualizar pagamento, faturas, cancelar no fim do período),
   ativar **SEPA Direct Debit** nos métodos de pagamento e, em Subscriptions → "Manage failed payments", escolher
   **cancelar a subscrição** (ou "marcar como unpaid") quando as tentativas falharem: é isso que fecha a loja.

### Configurar no Supabase (uma vez)
1. **Authentication → URL Configuration:** Site URL = `https://loja.brivon.pt`.
   Em Redirect URLs, acrescentar `http://localhost:3000/**` e `https://*.netlify.app/**`.
2. **(Só com SMTP próprio)** Authentication → Emails → Templates: nos templates **Invite user** e **Reset password**,
   trocar o link por:
   - Invite: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/nova-palavra-passe`
   - Reset:  `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/nova-palavra-passe`
3. **Variáveis do servidor** (`.env.local` e Netlify): `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API,
   chave `service_role`, **nunca** com prefixo `NEXT_PUBLIC_`) e `SITE_URL`.
4. **Primeiro admin da plataforma:** criar o utilizador em Authentication → Users → Add user
   e correr no SQL Editor:
   ```sql
   insert into public.platform_admins (user_id)
   select id from auth.users where email = 'o-teu-email@exemplo.pt';
   ```
   Localmente, o `seed.sql` já traz `admin@brivon.pt` / `password123`.
5. O e-mail de teste do Supabase só envia poucas mensagens por hora. Em produção, configurar SMTP
   (por exemplo o Resend) em Authentication → Emails → SMTP Settings.

### Contas de cliente nas lojas (`/<loja>/conta`)
Os clientes criam conta com e-mail + palavra-passe ou com o Google (`/conta/entrar`). A área de cliente tem:
- **Resumo:** encomenda em curso com progresso, avisos de pagamento pendente, contactos da loja.
- **Encomendas** (filtros) e **detalhe** com progresso, histórico, seguimento, artigos, fatura, "Comprar novamente",
  pedido de devolução (até 14 dias após a entrega, exceto perecíveis) e avaliação dos produtos comprados (compra verificada,
  fica pendente de moderação em Painel → Avaliações).
- **Lista de desejos** (coração na página de produto), **Moradas** (várias, principal usada no checkout),
  **Dados e segurança** (perfil, NIF, palavra-passe, métodos de entrada) e **Privacidade** (newsletter,
  descarregar dados em JSON, apagar dados — RGPD; as encomendas ficam guardadas pela obrigação fiscal).

As encomendas feitas como convidado com o mesmo e-mail aparecem na conta só depois de o e-mail estar confirmado.
O cesto de quem ainda não tinha entrado passa para a conta.

1. **Google:** em [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → Credentials →
   Create credentials → OAuth client ID → *Web application*. Em *Authorized redirect URIs* pôr
   `https://<ref>.supabase.co/auth/v1/callback`. Copiar o Client ID e o Secret para Supabase →
   Authentication → Sign In / Providers → Google (ativar). O botão "Continuar com Google" aparece sozinho
   na loja quando o Google está ativo.
2. **Redirect URLs** (Authentication → URL Configuration): além das do ponto 1 acima, acrescentar
   `https://<domínio-próprio>/**` de cada loja com domínio próprio (senão o regresso do Google falha nesse domínio).
3. **E-mails de confirmação e recuperação** saem pelo Resend da loja (Integrações) ou da plataforma
   (`RESEND_API_KEY` + `RESEND_FROM`). Sem nenhum, em produção o registo por e-mail fica indisponível
   (o Google continua a funcionar); em `next dev` o link aparece no ecrã para testar.

### Faturação automática (Moloni ou InvoiceXpress)
Cada empresa liga o seu programa certificado em **Definições → Ligações → Faturação** e usa **Testar ligação**.
- **Moloni**: credenciais da API (moloni.pt → Definições → API), uma por linha:
  `client_id=…`, `client_secret=…`, `username=…`, `password=…`. O Company ID é opcional (sem ele usa a primeira empresa).
- **InvoiceXpress**: nome da conta (o início de `conta.app.invoicexpress.com`) e API key.

O fluxo é este:
1. Quando o pagamento é confirmado, é emitida uma **fatura-recibo** (`lib/invoicing`, chamada em `confirmPayment`).
2. A fatura fica ligada à encomenda e é enviada ao cliente por e-mail, com o link do PDF.
3. A fatura aparece na conta do cliente e no painel.
4. Quando um reembolso é concluído numa encomenda faturada, é emitida automaticamente a respetiva **nota de crédito** (`issueCreditNote`), disponível em PDF no painel e na página da encomenda.

Se a emissão falhar, o motivo aparece na encomenda, com um botão **Tentar de novo**.

A função `invoice_claim` (e `credit_note_claim` nas notas de crédito) impede documentos duplicados. Os pagamentos simulados (sandbox) nunca faturam.

No Moloni, os artigos são procurados pelo SKU e, se não existirem, são criados na categoria "Loja online". Os portes usam a referência `PORTES`.

### Operação, conversão e plataforma
- **Tarefas periódicas (`/api/cron/tarefas` + `netlify/functions/tarefas.mts`)**: a cada 15 minutos (autenticado com `CRON_SECRET`) expira reservas por pagar, envia lembretes de carrinho abandonado (1 h e 24 h), dispara avisos "Voltou a haver stock" e atualiza o seguimento de envios CTT.
- **Promoções e cartões-oferta (`/painel/<loja>/promocoes`)**: cupões com código, descontos automáticos aplicados sozinhos no cesto e emissão de cartões-oferta (com envio opcional por e-mail e pagamento parcial ou total no checkout).
- **Importação e exportação CSV**: exportação de Encomendas, Clientes e Produtos (UTF-8 com BOM para Excel) e importação/atualização de catálogo por SKU em `/painel/<loja>/produtos`.
- **Etiquetas CTT (`/painel/<loja>/encomendas/<id>`)**: geração de guia e etiqueta PDF A6 privada (em produção com credenciais CTT Expresso ou em modo de ensaio).
- **Developer Console e monitorização (`/developer` e `/api/health`)**: administração centralizada da Brivon (empresas, planos contratados, transferências, faturação manual, edição de planos, avisos às equipas, modo suporte, erros agrupados e estado das ligações), sonda `GET /api/health` e captura automática de erros (`error_logs` + suporte `SENTRY_DSN`).
