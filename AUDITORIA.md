# Auditoria da plataforma — dezembro 2026

Comparação com o que uma loja Shopify traz de base, mais a lei portuguesa e da UE.

## O que já está ao nível profissional
- **Isolamento entre lojas e clientes**: RLS em todas as tabelas, testado em PGlite (`supabase/tests`).
- **Preços, IVA e portes calculados no servidor**: Continente, Madeira, Açores, UE (OSS) e exportação.
- **Pagamentos**: Stripe, MB WAY, Multibanco e Cartões-oferta, com webhooks assinados e idempotentes, verificação do valor pago e confirmação direta no fornecedor quando o webhook falha.
- **Stock**: reservas durante o pagamento e expiração automática (`pg_cron` / função agendada).
- **Conta de cliente completa**: encomendas, seguimento, lista de desejos, moradas, avaliações verificadas, pedidos de devolução e RGPD (exportar e apagar).
- **Painel das empresas**: encomendas, devoluções e reembolsos, produtos (com importação/exportação CSV), clientes, promoções (cupões, descontos automáticos e cartões-oferta), envios e etiquetas CTT, finanças, faturação Brivon, marketing e avaliações.

## Corrigido na auditoria inicial
| Área | Problema | Correção |
|---|---|---|
| Segurança | A nota interna da equipa (`staff_note`) era legível pelo cliente (e pelo convidado) através da API | Coluna escondida; a equipa lê-a pela função `order_staff_note` (migration 0015) |
| Segurança | Sem cabeçalhos de segurança HTTP | HSTS, nosniff, anti-clickjacking, Referrer-Policy e Permissions-Policy (`next.config.ts`) |
| Fiabilidade | Os e-mails eram enviados com `void`: no Netlify a função pode terminar antes de o e-mail sair | `after()` do Next |
| Fiabilidade | Um webhook que falhava a meio nunca era reprocessado (a nova tentativa era ignorada como duplicada) | Eventos por processar voltam a correr (`recordEvent`) |
| Clientes | O cliente não era avisado quando a encomenda era enviada | E-mail "Encomenda enviada" com transportadora e número de seguimento |
| SEO | Sem `robots.txt` nem `sitemap.xml`; a mesma loja aparecia em dois endereços (domínio próprio e loja.brivon.pt) | robots e sitemap por loja (também nos domínios próprios), URL canónico, pesquisas sem indexação |
| Marketing | GA4, Google Ads e Meta Pixel configuráveis no painel, mas nunca carregados na loja | Carregados com Consent Mode v2, mais os eventos `add_to_cart` e `purchase` |
| Lei (RGPD) | Sem banner de cookies | Banner (só nas lojas com pixels), "Rejeitar" com o mesmo destaque que "Aceitar", prova do consentimento na BD, link "Preferências de cookies" no rodapé |
| Lei | Os termos referiam a plataforma europeia ODR, encerrada a 20/07/2025 | Texto de resolução alternativa de litígios (RAL) atualizado (Lei 144/2015) |
| Lei | A política de privacidade não falava de cookies, do Google nem da área de conta | Secções novas |
| Testes | O script de testes rebentava ao sair, no Windows | `process.exitCode` |

## Estado das funcionalidades construídas

### P0 — antes de vender a sério
1. ~~**Reembolsos e devoluções no painel**~~ — **feito** (migration 0018, `lib/payments/refunds.ts`, `/painel/[storeId]/devolucoes`, componente de pedido de devolução para clientes e convidados, reembolsos Stripe, ifthenpay, manuais e em cartão-oferta, reposição de stock).
2. ~~**Regra Omnibus (DL 109-G/2021)**~~ — **feito** (migration 0017, tabela `price_history`, cálculo automático do preço mais baixo dos 30 dias anteriores nos triggers da BD e aviso no painel).
3. ~~**E-mail com domínio próprio (código + teste no painel)**~~ — **feito no código** (`lib/email.ts`, `lib/notify.ts`, botão "Testar ligação" Resend em Definições → Ligações e documentação em `.env.example`). **Configuração externa em produção**: definir `RESEND_API_KEY` e `RESEND_FROM` no Netlify com domínio SPF/DKIM verificado no Resend.

### P1 — conversão (o que o Shopify tem de base)
4. ~~**Faturas e notas de crédito automáticas (Moloni, InvoiceXpress)**~~ — **feito** (migrations 0016 e 0021, `lib/invoicing`): emissão idempotente de fatura-recibo ao confirmar o pagamento e de nota de crédito ao concluir um reembolso, com rotas de PDF e botão de nova tentativa. Por validar com conta real de cada programa antes da entrada em produção.
5. ~~**E-mails de carrinho abandonado (1 h e 24 h)**~~ — **feito** (migration 0019, `lib/cron.ts`, `/api/cron/tarefas`, `netlify/functions/tarefas.mts`, recuperação noutro dispositivo e link de descadastro).
6. ~~**"Avise-me quando voltar a haver stock"**~~ — **feito** (migration 0019, `stock_alerts`, subscrição na página de produto e disparo automático no agendamento periódico).
7. ~~**Filtros na montra (preço, opções, disponibilidade) e sugestões na pesquisa**~~ — **feito** (`components/store/product-filters.tsx`, `components/store/search-box.tsx`, `app/[store]/sugestoes/route.ts`).
8. ~~**"Faltam X € para portes grátis" no cesto**~~ — **feito** (`free_shipping_threshold` na migration 0019 e barra de progresso em `/[store]/carrinho`).
9. ~~**Cartões-oferta e descontos automáticos (sem código)**~~ — **feito** (migration 0020, `/painel/[storeId]/promocoes` e checkout: escolha automática da promoção mais vantajosa e pagamento parcial ou a 100% com cartão-oferta, com envio por e-mail e reposição automática se a encomenda expirar).

### P2 — operação e plataforma
10. ~~**Etiquetas e seguimento automáticos com a API dos CTT**~~ — **feito** (migration 0022, `lib/shipping/ctt.ts`, geração de etiqueta PDF A6 privada para a equipa, modo de teste incluído, botão de atualização e sincronização periódica de entregas).
11. ~~**Alertas para a equipa: nova encomenda e stock baixo, por e-mail**~~ — **feito** (`sendStaffOrderAlert`, `sendStaffLowStockAlert`, avisos de devolução e controlo em Definições → Notificações e devoluções).
12. ~~**Exportar encomendas e clientes em CSV; importar produtos por CSV**~~ — **feito** (`lib/csv.ts`, rotas `…/exportar` em Encomendas, Clientes e Produtos, modelo CSV descarregável e importação por SKU/slug no painel).
13. ~~**Planos e faturação da Brivon às empresas**~~ — **feito** (migrations 0023, 0027 e 0028, planos Essencial / Crescimento / Profissional editáveis na Developer Console `/developer/planos`, limites de catálogo e equipa, condições negociáveis, transferências bancárias anuais, lojas internas excluídas das métricas/faturação, emissão mensal de faturas em `/developer/faturacao` e consulta pela empresa em Finanças).
    - **Subscrição autónoma** — **feito** (migration 0025): registo de empresas com 14 dias grátis, cobrança mensal pela Stripe da Brivon (sem comissão), funcionalidades por plano e loja fechada sem plano pago. Pendente: e-mails de aviso antes do fim da experiência e fatura certificada da Brivon (a fatura da Stripe não é certificada pela AT).
14. ~~**Monitorização de erros e de disponibilidade**~~ — **feito** (migrations 0023 e 0028 `error_logs`, `instrumentation.ts` `onRequestError`, reencaminhamento opcional para Sentry via `SENTRY_DSN`, páginas `app/error.tsx` e `app/global-error.tsx`, sonda `GET /api/health`, erros agrupados em `/developer/erros` e diagnóstico de ambiente em `/developer/sistema`).
15. ~~**Limite de pedidos no registo e na recuperação de palavra-passe**~~ — **feito** (`rate_limit_hit` + `lib/rate-limit.ts` aplicados por IP e por e-mail no login, registo e recuperação das lojas e do painel).

## Checklist externo antes de abrir vendas reais
- Configurar `RESEND_API_KEY`, `RESEND_FROM` (com SPF/DKIM verificados) e `CRON_SECRET` nas variáveis de ambiente do Netlify.
- Configurar `SENTRY_DSN` (opcional) e apontar um monitor externo (ex.: BetterStack / UptimeRobot) para `GET /api/health`.
- Validar numa conta real Moloni / InvoiceXpress e CTT Expresso a emissão do primeiro documento e etiqueta.
