'use client';

import { useActionState } from 'react';
import { ActionForm, Field, FormMessage, SelectField, SubmitButton, TextareaField } from '@/components/form-ui';
import { addDomain, connectIntegration, inviteMember, testIntegration, updateLegal, updateOperations, updateStore } from './actions';

export function StoreIdentityForm({ storeId, name, slug, host }: { storeId: string; name: string; slug: string; host: string }) {
  const [state, action] = useActionState(updateStore.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} className="flex flex-col gap-4">
      <Field label="Nome da loja" name="name" defaultValue={name} required />
      <Field label="Link da loja" name="slug" defaultValue={slug} required prefix={`${host}/`}
        hint="Letras, números e hífens. Ao mudar o link, o antigo deixa de funcionar." />
      <Field label="Logótipo" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml"
        hint="PNG, JPG, WebP, AVIF ou SVG até 5 MB. Deixe vazio para manter o atual." />
      <FormMessage state={state} />
      <div><SubmitButton>Guardar alterações</SubmitButton></div>
    </ActionForm>
  );
}

export function InviteMemberForm({ storeId }: { storeId: string }) {
  const [state, action] = useActionState(inviteMember.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} reset className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
      <div className="min-w-60 flex-1"><Field label="E-mail" name="email" type="email" required placeholder="nome@empresa.pt" /></div>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-slate-700">Papel</span>
        <select name="role" defaultValue="catalog_manager"
          className="h-11 rounded-lg border border-line-strong bg-canvas px-3 text-[15px] focus:border-ink focus:outline-none">
          <option value="admin">Administrador</option>
          <option value="orders_manager">Gestor de encomendas</option>
          <option value="catalog_manager">Gestor de catálogo</option>
          <option value="owner">Owner (CEO)</option>
        </select>
      </label>
      <SubmitButton>Convidar</SubmitButton>
      <div className="sm:basis-full"><FormMessage state={state} /></div>
    </ActionForm>
  );
}

export function LegalForm({ storeId, store }: {
  storeId: string;
  store: { legal_name: string | null; nif: string | null; email: string | null; phone: string | null; address: Record<string, string> };
}) {
  const [state, action] = useActionState(updateLegal.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Denominação social" name="legal_name" defaultValue={store.legal_name ?? ''} placeholder="Empresa, Lda." />
        <Field label="NIF / NIPC" name="nif" defaultValue={store.nif ?? ''} inputMode="numeric" placeholder="509999990" />
        <Field label="E-mail de contacto" name="email" type="email" defaultValue={store.email ?? ''} />
        <Field label="Telefone" name="phone" defaultValue={store.phone ?? ''} placeholder="+351 210 000 000" />
      </div>
      <Field label="Morada da sede" name="line1" defaultValue={store.address?.line1 ?? ''} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Código postal" name="postal_code" defaultValue={store.address?.postal_code ?? ''} placeholder="1000-001" />
        <Field label="Localidade" name="city" defaultValue={store.address?.city ?? ''} />
      </div>
      <p className="text-xs text-muted">Aparecem no rodapé da loja, nos Termos e no Livro de Reclamações (obrigatório por lei).</p>
      <FormMessage state={state} />
      <div><SubmitButton>Guardar dados</SubmitButton></div>
    </ActionForm>
  );
}

export function OperationsForm({ storeId, returnDays, staffAlerts, storeEmail }: {
  storeId: string; returnDays: number; staffAlerts: boolean; storeEmail: string | null;
}) {
  const [state, action] = useActionState(updateOperations.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <div className="max-w-xs">
        <Field label="Prazo para pedidos de devolução (dias)" name="return_days" inputMode="numeric"
          defaultValue={String(returnDays)} required hint="Mínimo legal em Portugal e na UE: 14 dias após a entrega." />
      </div>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" name="staff_alerts" defaultChecked={staffAlerts} className="mt-0.5 size-4 accent-ink" />
        <span>
          <strong className="font-medium">Alertas por e-mail para a equipa</strong>
          <span className="block text-xs text-muted">
            Envia aviso de cada nova encomenda paga, pedidos de devolução e variantes com stock baixo
            {storeEmail ? ` para ${storeEmail}.` : ' (defina o e-mail de contacto nos Dados legais acima).'}
          </span>
        </span>
      </label>
      <FormMessage state={state} />
      <div><SubmitButton>Guardar opções</SubmitButton></div>
    </ActionForm>
  );
}

export function DomainForm({ storeId }: { storeId: string }) {
  const [state, action] = useActionState(addDomain.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} reset className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
      <div className="flex-1"><Field label="Domínio próprio" name="hostname" required placeholder="www.aminhaloja.pt" /></div>
      <SubmitButton variant="secondary">Adicionar</SubmitButton>
      <div className="sm:basis-full"><FormMessage state={state} /></div>
    </ActionForm>
  );
}

const PROVIDER_HELP: Record<string, { id: string; secret: string }> = {
  stripe: { id: 'ID da conta Stripe (acct_…, opcional)', secret: 'Chave secreta (sk_…) e segredo do webhook (whsec_…), um por linha' },
  ifthenpay: { id: 'Entidade Multibanco (opcional)', secret: 'Uma por linha: mbway=XXX-000000 · multibanco=XXX-000000 · antiphishing=chave' },
  easypay: { id: 'Account ID', secret: 'API key' },
  moloni: { id: 'Company ID (opcional: usa a primeira empresa da conta)', secret: 'Uma por linha: client_id=… · client_secret=… · username=… · password=…' },
  invoicexpress: { id: 'Nome da conta (o início de conta.app.invoicexpress.com)', secret: 'API key (Conta → Integrações → API)' },
  ctt: { id: 'Código de cliente CTT', secret: 'Credenciais da API de expedição' },
  dpd: { id: 'Código de cliente', secret: 'Credenciais da API' },
  gls: { id: 'Código de cliente', secret: 'Credenciais da API' },
  resend: { id: 'Domínio de envio (ex.: loja.pt)', secret: 'API key (re_…)' },
};

const INVOICING = ['moloni', 'invoicexpress'];

export function TestIntegrationButton({ storeId, provider }: { storeId: string; provider: string }) {
  const [state, action] = useActionState(testIntegration.bind(null, storeId, provider), {});
  return (
    <ActionForm action={action} state={state} className="flex flex-wrap items-center gap-3">
      <SubmitButton variant="secondary">Testar ligação</SubmitButton>
      {state.ok && <span className="text-sm text-emerald">{state.ok}</span>}
      {state.error && <span className="text-sm text-red-700">{state.error}</span>}
    </ActionForm>
  );
}

export function IntegrationForm({ storeId, provider, label }: { storeId: string; provider: string; label: string }) {
  const [state, action] = useActionState(connectIntegration.bind(null, storeId), {});
  const help = PROVIDER_HELP[provider];
  return (
    <ActionForm action={action} state={state} reset className="grid gap-3">
      <input type="hidden" name="provider" value={provider} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={help.id} name="public_id" />
        {INVOICING.includes(provider)
          // Os programas de faturação não têm sandbox: cada documento é real e comunicado à AT.
          ? <input type="hidden" name="mode" value="live" />
          : <SelectField label="Modo" name="mode" defaultValue="test" options={[
              { value: 'test', label: 'Teste (sandbox)' }, { value: 'live', label: 'Produção' },
            ]} />}
      </div>
      <TextareaField label={help.secret} name="secret" rows={2} hint="Encriptado no Supabase Vault. Nem a equipa nem a Brivon o conseguem ler depois." />
      <FormMessage state={state} />
      <div><SubmitButton variant="secondary">Ligar {label}</SubmitButton></div>
    </ActionForm>
  );
}
