'use client';

import { usePathname } from 'next/navigation';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { recordConsent } from '@/app/[store]/actions';

// Cookies de análise e marketing (RGPD / Lei 41/2004): nada de Google ou Meta é carregado antes
// de o visitante aceitar. "Rejeitar" tem o mesmo destaque que "Aceitar" (orientações da CNPD).
// Só aparece em lojas que configuraram GA4, Google Ads ou Meta Pixel (Painel → Marketing).

type Choice = { analytics: boolean; marketing: boolean; at: string };
type Ids = { ga4?: string; ads?: string; pixel?: string };
const OPEN_EVENT = 'lo-consent-open';
const storageKey = (storeId: string) => `lo-consent:${storeId}`;
const VALID = { ga4: /^G-[A-Z0-9]{4,20}$/, ads: /^AW-\d{6,15}$/, pixel: /^\d{10,20}$/ };

declare global {
  interface Window { gtag?: (...args: unknown[]) => void; fbq?: (...args: unknown[]) => void }
}

function anonymousId(): string {
  let id = localStorage.getItem('lo-anon-id');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('lo-anon-id', id); }
  return id;
}

export function CookieConsent({ slug, storeId, ids, privacyHref }: { slug: string; storeId: string; ids: Ids; privacyHref: string }) {
  const safe: Ids = {
    ga4: ids.ga4 && VALID.ga4.test(ids.ga4) ? ids.ga4 : undefined,
    ads: ids.ads && VALID.ads.test(ids.ads) ? ids.ads : undefined,
    pixel: ids.pixel && VALID.pixel.test(ids.pixel) ? ids.pixel : undefined,
  };
  const [choice, setChoice] = useState<Choice | null | undefined>(undefined); // undefined = ainda a ler
  const [custom, setCustom] = useState(false);
  const [analytics, setAnalytics] = useState(true);
  const [marketing, setMarketing] = useState(true);

  useEffect(() => {
    try { setChoice(JSON.parse(localStorage.getItem(storageKey(storeId)) ?? 'null')); } catch { setChoice(null); }
    const open = () => { setChoice(null); setCustom(true); };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, [storeId]);

  function decide(c: Omit<Choice, 'at'>) {
    const previous = JSON.parse(localStorage.getItem(storageKey(storeId)) ?? 'null') as Choice | null;
    const value = { ...c, at: new Date().toISOString() };
    localStorage.setItem(storageKey(storeId), JSON.stringify(value));
    void recordConsent(slug, c, anonymousId());
    // Retirar um consentimento: recarrega para os scripts já carregados deixarem de correr.
    if (previous && ((previous.analytics && !c.analytics) || (previous.marketing && !c.marketing))) window.location.reload();
    else setChoice(value);
  }

  return (
    <>
      {choice && <Trackers ids={safe} analytics={choice.analytics} marketing={choice.marketing} />}
      {choice === null && (
        <div role="dialog" aria-label="Cookies" className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-50 mx-auto max-h-[80dvh] max-w-2xl overflow-y-auto overscroll-contain rounded-card border border-line bg-surface p-4 shadow-lift sm:p-5 sm:inset-x-6 sm:bottom-6">
          <p className="font-semibold">Cookies</p>
          <p className="mt-1 text-[13px] text-muted sm:text-sm">
            Usamos cookies essenciais para a loja funcionar (sessão e cesto). Com a sua autorização, usamos também cookies de
            análise{safe.pixel || safe.ads ? ' e de marketing (Google, Meta)' : ' (Google Analytics)'} para melhorar a loja e mostrar anúncios relevantes.{' '}
            <a href={privacyHref} className="underline">Saber mais</a>
          </p>
          {custom && (
            <div className="mt-3 text-sm max-sm:*:min-h-11 sm:mt-4 sm:space-y-2">
              <label className="flex items-center gap-2 text-muted"><input type="checkbox" checked disabled className="size-4" /> Essenciais (sempre ativos)</label>
              {safe.ga4 && <label className="flex items-center gap-2"><input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} className="size-4 accent-[var(--color-emerald)]" /> Análise (Google Analytics)</label>}
              {(safe.ads || safe.pixel) && <label className="flex items-center gap-2"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="size-4 accent-[var(--color-emerald)]" /> Marketing ({[safe.ads && 'Google Ads', safe.pixel && 'Meta'].filter(Boolean).join(', ')})</label>}
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-4 sm:grid-cols-3">
            <button type="button" onClick={() => decide({ analytics: false, marketing: false })}
              className="h-11 rounded-lg border border-line-strong bg-surface text-sm font-semibold hover:bg-elevated">Rejeitar</button>
            {custom
              ? <button type="button" onClick={() => decide({ analytics, marketing })} className="h-11 max-sm:order-last max-sm:col-span-2 rounded-lg border border-line-strong bg-surface text-sm font-semibold hover:bg-elevated">Guardar escolhas</button>
              : <button type="button" onClick={() => setCustom(true)} className="h-11 max-sm:order-last max-sm:col-span-2 rounded-lg border border-line-strong bg-surface text-sm font-semibold hover:bg-elevated">Personalizar</button>}
            <button type="button" onClick={() => decide({ analytics: true, marketing: true })}
              className="h-11 rounded-lg bg-ink text-sm font-semibold text-white hover:brightness-125">Aceitar todos</button>
          </div>
        </div>
      )}
    </>
  );
}

/** Link do rodapé para rever a escolha. */
export function CookieSettingsLink({ className }: { className?: string }) {
  return <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))} className={className}>Preferências de cookies</button>;
}

function Trackers({ ids, analytics, marketing }: { ids: Ids; analytics: boolean; marketing: boolean }) {
  const path = usePathname();
  const first = useRef(true);
  const ga4 = analytics ? ids.ga4 : undefined;
  const ads = marketing ? ids.ads : undefined;
  const pixel = marketing ? ids.pixel : undefined;
  const g = analytics ? 'granted' : 'denied';
  const m = marketing ? 'granted' : 'denied';

  // Meta: o PageView inicial vai no script; as navegações seguintes enviam-se aqui (o GA4 deteta-as sozinho).
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    window.fbq?.('track', 'PageView');
  }, [path]);

  return (
    <>
      {(ga4 || ads) && (
        <>
          <Script id="lo-gtag" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}window.gtag=gtag;
gtag('consent','default',{ad_storage:'denied',analytics_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
gtag('consent','update',{analytics_storage:'${g}',ad_storage:'${m}',ad_user_data:'${m}',ad_personalization:'${m}'});
gtag('js',new Date());${ga4 ? `gtag('config','${ga4}');` : ''}${ads ? `gtag('config','${ads}');` : ''}`}</Script>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${ga4 ?? ads}`} strategy="afterInteractive" />
        </>
      )}
      {pixel && (
        <Script id="lo-pixel" strategy="afterInteractive">{`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','${pixel}');fbq('track','PageView');`}</Script>
      )}
    </>
  );
}

const META_EVENTS: Record<string, string> = { add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout', purchase: 'Purchase', view_item: 'ViewContent' };

/** Evento de comércio para o Google e a Meta (só se o visitante aceitou; sem consentimento não faz nada). */
export function track(event: keyof typeof META_EVENTS, params: { value?: number; currency?: string; transaction_id?: string; items?: unknown[] }) {
  window.gtag?.('event', event, { currency: 'EUR', ...params });
  if (window.fbq) {
    const { value, currency = 'EUR', transaction_id } = params;
    window.fbq('track', META_EVENTS[event], { value, currency }, transaction_id ? { eventID: transaction_id } : undefined);
  }
}

/** Compra concluída (página da encomenda): envia uma só vez por encomenda. */
export function TrackPurchase({ orderId, number, valueCents }: { orderId: string; number: number; valueCents: number }) {
  useEffect(() => {
    const key = `lo-purchase:${orderId}`;
    if (localStorage.getItem(key)) return;
    // Os scripts carregam depois da página: espera um pouco antes de enviar.
    const t = setTimeout(() => {
      if (!window.gtag && !window.fbq) return;
      track('purchase', { value: valueCents / 100, transaction_id: String(number) });
      localStorage.setItem(key, '1');
    }, 2000);
    return () => clearTimeout(t);
  }, [orderId, number, valueCents]);
  return null;
}
