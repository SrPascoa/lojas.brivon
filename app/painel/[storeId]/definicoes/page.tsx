import Image from 'next/image';
import { MiniSubmit, SubmitButton } from '@/components/form-ui';
import { Badge, Card, PageHeader } from '@/components/painel/ui';
import { UpgradeNote } from '@/components/painel/upgrade-note';
import { platformHost, ROLE_LABELS, siteUrl } from '@/lib/auth';
import { canSendEmail } from '@/lib/email';
import { can, formatDateTime, getStoreContext } from '@/lib/painel';
import { getStoreAccess, type Feature } from '@/lib/plans';
import { assetUrl } from '@/lib/supabase';
import { disableIntegration, removeDomain, removeMember } from '../actions';
import { AppearanceForm } from '../appearance-form';
import { DomainForm, IntegrationForm, InviteMemberForm, LegalForm, OperationsForm, StoreIdentityForm, TestIntegrationButton } from '../forms';
import { featuredCard } from '@/lib/product-display';
import { BannerEditor } from '../banner-editor';
import { homeBannerProducts, listProducts, listReviews, sortedImages } from '@/lib/stores';
import { storeTheme, type StoreSettings } from '@/lib/verticals';

type TeamMember = { member_id: string; user_id: string; email: string; role: string };

// URLs que a empresa tem de colar no backoffice de cada fornecedor (confirmação automática dos pagamentos).
const WEBHOOK: Record<string, { label: string; url: (site: string, storeId: string) => string; hint: string }> = {
  stripe: {
    label: 'Webhook a criar na Stripe (Developers → Webhooks)',
    url: (site, id) => `${site}/api/webhooks/stripe/${id}`,
    hint: 'Eventos: checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.expired. Copie o "Signing secret" (whsec_…) para as credenciais abaixo.',
  },
  ifthenpay: {
    label: 'URL de callback a enviar à ifthenpay (backoffice → callback)',
    url: (site, id) => `${site}/api/webhooks/ifthenpay/${id}?oid=[ID]&tid=[REQUEST_ID]&val=[AMOUNT]&apk=[ANTI_PHISHING_KEY]&ref=[REFERENCE]`,
    hint: 'Use a mesma chave anti-phishing que indicar nas credenciais. Ative o callback para MB WAY e Multibanco.',
  },
};

// Ligações que dependem do plano Brivon.
const PROVIDER_FEATURE: Record<string, Feature> = { moloni: 'invoicing', invoicexpress: 'invoicing', ctt: 'ctt' };

const INTEGRATIONS: { group: string; items: { provider: string; label: string; detail: string }[] }[] = [
  { group: 'Pagamentos', items: [
    { provider: 'stripe', label: 'Stripe', detail: 'Cartão, Apple Pay e Google Pay' },
    { provider: 'ifthenpay', label: 'ifthenpay', detail: 'MB WAY e referências Multibanco' },
  ] },
  { group: 'Faturação', items: [
    { provider: 'moloni', label: 'Moloni', detail: 'Fatura-recibo emitida automaticamente quando a encomenda é paga' },
    { provider: 'invoicexpress', label: 'InvoiceXpress', detail: 'Fatura-recibo emitida automaticamente quando a encomenda é paga' },
  ] },
  { group: 'Envios', items: [{ provider: 'ctt', label: 'CTT', detail: 'Etiquetas e seguimento de encomendas' }] },
  { group: 'E-mail', items: [{ provider: 'resend', label: 'Resend', detail: 'E-mails de encomenda com o domínio da loja' }] },
];

export default async function SettingsPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { db, store, role, user } = await getStoreContext(storeId);
  const manage = can(role, 'store');
  const isOwner = role === 'owner';
  const host = platformHost();

  const [{ data: team }, { data: domains }, { data: integrations }, emailReady, { data: supportAccess }, access, products, categories, reviews] = await Promise.all([
    db.rpc('store_team', { p_store_id: storeId }, { get: true }),
    db.from('store_domains').select('id, hostname, is_primary, verified_at').eq('store_id', storeId).is('deleted_at', null).order('created_at'),
    manage
      ? db.from('store_integrations').select('id, provider, mode, is_active, secret_id, connected_at, config').eq('store_id', storeId).is('deleted_at', null)
      : Promise.resolve({ data: [] as { id: string; provider: string; mode: string; is_active: boolean; secret_id: string | null; connected_at: string | null; config: Record<string, string> }[] }),
    manage ? canSendEmail(storeId) : Promise.resolve(false),
    // Transparência: acessos de consulta da equipa Brivon (modo suporte, só leitura).
    manage
      ? db.from('platform_support_sessions').select('id, reason, started_at, expires_at, ended_at')
          .eq('store_id', storeId).is('deleted_at', null).order('started_at', { ascending: false }).limit(10)
      : Promise.resolve({ data: [] as { id: string; reason: string; started_at: string; expires_at: string; ended_at: string | null }[] }),
    getStoreAccess(storeId),
    manage ? listProducts(storeId) : [],
    manage ? db.from('categories').select('slug, name').eq('store_id', storeId).is('deleted_at', null).order('position') : { data: [] },
    manage ? listReviews(storeId) : [],
  ]);
  const settings = store.settings as StoreSettings;
  const theme = storeTheme(settings);
  const { heroPicks, hasNew, onSale, maxDiscount, promoImage } = homeBannerProducts(products);
  const has = (f: Feature) => access.features.includes(f);
  const rawSettings = (store.settings ?? {}) as Record<string, unknown>;
  const returnDays = Math.max(14, Number(rawSettings.return_days) || 14);
  const staffAlerts = rawSettings.staff_alerts !== false;
  const members = (team ?? []) as TeamMember[];
  const logo = assetUrl(store.logo_path);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title="Definições" subtitle={`O seu papel: ${ROLE_LABELS[role]}`} />

      <Card title="Identidade da loja">
        <div className="mb-5 flex items-center gap-4">
          <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface font-display text-2xl font-bold">
            {logo ? <Image src={logo} alt="" width={64} height={64} className="size-16 object-contain p-1" /> : store.name[0]}
          </span>
          <div className="min-w-0">
            <p className="font-display text-lg font-semibold">{store.name}</p>
            <p className="text-sm text-muted">{host}/{store.slug}</p>
          </div>
        </div>
        {manage
          ? <StoreIdentityForm storeId={storeId} name={store.name} slug={store.slug} host={host} />
          : <p className="text-sm text-muted">Só o owner ou um administrador podem alterar o nome, o link e o logótipo.</p>}
      </Card>

      {manage && (
        <section id="aparencia" className="scroll-mt-24">
          <Card title="Loja online: aparência e conteúdos">
            <AppearanceForm storeId={storeId} settings={store.settings as StoreSettings} storeName={store.name} />
          </Card>
          <div id="banners" className="mt-6 scroll-mt-24">
            <Card title="Banners da página inicial">
              <p className="mb-4 text-sm text-muted">Preencha os campos que pretende personalizar. Os campos vazios usam o conteúdo automático da loja.</p>
              <BannerEditor storeId={storeId} kind="main_banner" variant={theme.layout.hero} saved={settings.main_banner ?? {}}
                featuredChoices={theme.layout.hero === 'banner' ? products.map(featuredCard).filter((p) => p !== undefined) : []}
                hero={{ picks: heroPicks, base: `/${store.slug}`, maxDiscount, saleCount: onSale.length,
                  rating: { count: reviews.length, avg: reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0 } }}
                themeStyle={theme.style} categories={categories.data ?? []} defaults={{
                  title: settings.tagline || store.name, description: settings.hero_text,
                  eyebrow: hasNew ? 'Novidades na loja' : theme.vertical.label, button: theme.vertical.cta,
                  image: heroPicks[0] && sortedImages(heroPicks[0])[0].storage_path,
                }} />
              <BannerEditor storeId={storeId} kind="promo_banner" variant={theme.layout.hero} saved={settings.promo_banner ?? {}}
                saleCount={onSale.length} defaults={{
                  eyebrow: 'Por tempo limitado', title: `Até −${maxDiscount}%`, image: promoImage, button: 'Ver promoções',
                  description: `${onSale.length} ${theme.vertical.items[onSale.length === 1 ? 0 : 1]} com preço especial, enquanto houver stock.`,
                }} />
            </Card>
          </div>
        </section>
      )}

      {manage && <Card title="Dados legais da empresa"><LegalForm storeId={storeId} store={store} /></Card>}

      {manage && (
        <Card title="Notificações e devoluções">
          <OperationsForm storeId={storeId} returnDays={returnDays} staffAlerts={staffAlerts} storeEmail={store.email} />
        </Card>
      )}

      <Card title="Domínio próprio">
        {(domains ?? []).length > 0 && (
          <ul className="mb-4 divide-y divide-elevated rounded-xl border border-line">
            {domains!.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="flex min-w-0 flex-wrap items-center gap-2 font-semibold [overflow-wrap:anywhere]">
                  {d.hostname}
                  {d.is_primary && <Badge>Principal</Badge>}
                  {d.verified_at ? <Badge tone="bg-emerald-soft text-emerald">Ativo</Badge> : <Badge tone="bg-amber-soft text-amber">A aguardar DNS</Badge>}
                </span>
                {manage && <form action={removeDomain.bind(null, storeId, d.id)}><MiniSubmit variant="danger">Remover</MiniSubmit></form>}
              </li>
            ))}
          </ul>
        )}
        {manage && !has('custom_domain') ? (
          <UpgradeNote storeId={storeId} feature="custom_domain" />
        ) : manage ? (
          <>
            <DomainForm storeId={storeId} />
            <div className="mt-4 rounded-xl bg-canvas p-4 text-sm">
              <p className="font-semibold">Como ligar o domínio</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
                <li>No fornecedor do domínio (PTisp, Amen, GoDaddy…), crie um registo <strong className="text-ink">CNAME</strong> de <code>www</code> para <code>{host}</code>.</li>
                <li>Para o domínio sem <code>www</code>, use o registo <strong className="text-ink">ALIAS/ANAME</strong> ou o reencaminhamento para <code>www</code>.</li>
                <li>A Brivon verifica o DNS e ativa o certificado SSL (pode levar até 24 h).</li>
              </ol>
            </div>
          </>
        ) : <p className="text-sm text-muted">Até ligar um domínio, a loja está em {host}/{store.slug}.</p>}
      </Card>

      {manage && (
        <Card title="Acessos de suporte da Brivon">
          <p className="mb-3 text-sm text-muted">
            A equipa Brivon só consulta o painel da sua loja em modo suporte: só leitura, com motivo registado e duração máxima de 60 minutos.
          </p>
          {(supportAccess ?? []).length === 0 ? (
            <p className="text-sm text-muted">Nenhum acesso de suporte até hoje.</p>
          ) : (
            <ul className="divide-y divide-elevated text-sm">
              {(supportAccess ?? []).map((a) => (
                <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="min-w-0"><span className="font-medium">Equipa Brivon</span><span className="text-muted"> · {a.reason}</span></span>
                  <span className="text-xs text-muted">{formatDateTime(a.started_at)} → {a.ended_at || new Date(a.expires_at) < new Date() ? formatDateTime(a.ended_at ?? a.expires_at) : 'em curso'}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card title="Equipa">
        <ul className="divide-y divide-elevated">
          {members.map((m) => (
            <li key={m.member_id} className="flex items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brivon-orange to-brivon-blue text-sm font-bold text-white">
                  {m.email[0].toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="text-[15px] font-medium [overflow-wrap:anywhere]">{m.email}{m.user_id === user.id && <span className="text-muted"> (eu)</span>}</p>
                  <p className="text-xs text-muted">{ROLE_LABELS[m.role]}</p>
                </div>
              </div>
              {isOwner && m.user_id !== user.id && (
                <form action={removeMember.bind(null, storeId, m.member_id)}><SubmitButton variant="danger">Remover</SubmitButton></form>
              )}
            </li>
          ))}
        </ul>
        {isOwner && (
          <div className="mt-6 border-t border-elevated pt-6">
            <h3 className="mb-3 text-[15px] font-semibold">Convidar membro</h3>
            <InviteMemberForm storeId={storeId} />
            <p className="mt-3 text-xs text-muted">
              Administrador: tudo exceto gerir a equipa. Gestor de encomendas: encomendas, clientes, finanças. Gestor de catálogo: produtos, stock e avaliações.
            </p>
          </div>
        )}
      </Card>

      {manage && (
        <section id="integracoes" className="scroll-mt-24">
          <h2 className="mb-1 font-display text-lg font-semibold">Ligações</h2>
          <p className="mb-4 text-sm text-muted">Cada empresa usa as suas próprias contas. As chaves ficam encriptadas no Vault.</p>
          <div className="space-y-4">
            {INTEGRATIONS.map((g) => (
              <Card key={g.group} title={g.group}>
                <div className="space-y-5">
                  {g.items.map((it) => {
                    const connected = (integrations ?? []).filter((i) => i.provider === it.provider && i.secret_id);
                    const lockedBy = PROVIDER_FEATURE[it.provider];
                    if (lockedBy && !has(lockedBy)) {
                      return (
                        <div key={it.provider}>
                          <p className="font-semibold">{it.label}</p>
                          <p className="mb-3 text-sm text-muted">{it.detail}</p>
                          {it.provider !== 'invoicexpress' && <UpgradeNote storeId={storeId} feature={lockedBy} />}
                        </div>
                      );
                    }
                    return (
                      <div key={it.provider}>
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold">{it.label}</p>
                            <p className="text-sm text-muted">{it.detail}</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {connected.length === 0 && (it.provider === 'resend' && emailReady
                              ? <Badge tone="bg-emerald-soft text-emerald">Via plataforma Brivon</Badge>
                              : <Badge>Por ligar</Badge>)}
                            {connected.map((c) => (
                              <span key={c.id} className="flex items-center gap-2">
                                <Badge tone={c.is_active ? 'bg-emerald-soft text-emerald' : 'bg-elevated text-muted'}>
                                  {c.mode === 'live' ? 'Produção' : 'Teste'} · {c.is_active ? 'ligado' : 'desativado'}
                                </Badge>
                                {c.is_active && <form action={disableIntegration.bind(null, storeId, c.id)}><MiniSubmit>Desativar</MiniSubmit></form>}
                              </span>
                            ))}
                          </div>
                        </div>
                        {WEBHOOK[it.provider] && (
                          <div className="mb-3 rounded-xl bg-canvas p-3 text-xs">
                            <p className="font-semibold">{WEBHOOK[it.provider].label}</p>
                            <code className="mt-1 block break-all rounded bg-white p-2 font-mono text-[11px]">{WEBHOOK[it.provider].url(siteUrl(), storeId)}</code>
                            <p className="mt-1 text-muted">{WEBHOOK[it.provider].hint}</p>
                          </div>
                        )}
                        {(((g.group === 'Faturação' || it.provider === 'ctt') && connected.some((c) => c.is_active))
                          || (it.provider === 'resend' && (connected.some((c) => c.is_active) || emailReady))) && (
                          <div className="mb-3"><TestIntegrationButton storeId={storeId} provider={it.provider} /></div>
                        )}
                        <details className="rounded-xl border border-line px-4 py-3">
                          <summary className="cursor-pointer py-3 text-sm font-semibold text-brivon-blue md:py-0">
                            {connected.length ? 'Atualizar credenciais' : `Ligar ${it.label}`}
                          </summary>
                          <div className="mt-3"><IntegrationForm storeId={storeId} provider={it.provider} label={it.label} /></div>
                        </details>
                      </div>
                    );
                  })}
                </div>
              </Card>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">Faturação: cada empresa usa o seu próprio programa certificado pela AT. Com o Moloni ou o InvoiceXpress ligados, a fatura-recibo é emitida sozinha quando o pagamento é confirmado e enviada ao cliente; se falhar (ex.: falta uma taxa de IVA na conta), o motivo aparece na encomenda e pode tentar de novo. Se ligar os dois, é usado o Moloni.</p>
          <p className="mt-3 text-xs text-muted">Com a Stripe ou a ifthenpay ligadas, os métodos de pagamento aparecem logo no checkout. Sem nenhuma ligação de pagamentos, a loja não consegue receber encomendas.</p>
        </section>
      )}
    </div>
  );
}
