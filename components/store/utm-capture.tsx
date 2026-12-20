'use client';

import { useEffect } from 'react';

// Guarda a origem da visita (utm_*) para a encomenda registar de onde veio a venda.
export function UtmCapture() {
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const utm = Object.fromEntries(['source', 'medium', 'campaign'].flatMap((k) => (q.get(`utm_${k}`) ? [[k, q.get(`utm_${k}`)!.slice(0, 80)]] : [])));
      if (!utm.source && document.referrer && !document.referrer.includes(window.location.host)) {
        utm.source = new URL(document.referrer).hostname.replace(/^www\./, '').split('.')[0];
      }
      if (Object.keys(utm).length && !sessionStorage.getItem('utm')) sessionStorage.setItem('utm', JSON.stringify(utm));
    } catch { /* sem storage */ }
  }, []);
  return null;
}
