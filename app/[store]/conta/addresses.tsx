'use client';

import { MapPin, Plus } from 'lucide-react';
import { useState } from 'react';
import { countryName } from '@/lib/countries';
import { removeAddress, setDefaultAddress } from './actions';
import { AddressForm, type AddressValue } from './forms';

export function AddressBook({ slug, addresses }: { slug: string; addresses: (AddressValue & { id: string })[] }) {
  const [editing, setEditing] = useState<string | null>(addresses.length ? null : 'new');
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {addresses.map((a) => editing === a.id ? (
        <div key={a.id} className="rounded-card border border-ink bg-surface p-4 sm:p-5 md:col-span-2">
          <p className="mb-4 font-semibold">Editar morada</p>
          <AddressForm slug={slug} address={a} onDone={() => setEditing(null)} />
        </div>
      ) : (
        <div key={a.id} className="flex flex-col rounded-card border border-line bg-surface p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="flex items-center gap-2 font-semibold"><MapPin className="size-4 text-muted" aria-hidden />{a.label || `${a.first_name} ${a.last_name}`}</p>
            {a.is_default_shipping && <span className="rounded-full bg-emerald-soft px-2.5 py-0.5 text-xs font-semibold text-emerald">Principal</span>}
          </div>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">
            {a.label && <>{a.first_name} {a.last_name}<br /></>}
            {a.company && <>{a.company}<br /></>}
            {a.line1}{a.line2 && `, ${a.line2}`}<br />{a.postal_code} {a.city}<br />{countryName(a.country_code)}
            {a.phone && <><br />{a.phone}</>}
          </p>
          <div className="mt-4 flex flex-wrap gap-x-5 border-t border-line pt-1 text-sm font-semibold sm:gap-x-4 sm:gap-y-2 sm:pt-3 max-sm:[&_button]:min-h-11">
            <button type="button" onClick={() => setEditing(a.id)} className="text-cobalt hover:underline">Editar</button>
            {!a.is_default_shipping && (
              <form action={setDefaultAddress.bind(null, slug, a.id)}><button className="hover:underline">Tornar principal</button></form>
            )}
            <form action={removeAddress.bind(null, slug, a.id)}><button className="text-red-700 hover:underline">Remover</button></form>
          </div>
        </div>
      ))}

      {editing === 'new' ? (
        <div className="rounded-card border border-ink bg-surface p-4 sm:p-5 md:col-span-2">
          <p className="mb-4 font-semibold">Nova morada</p>
          <AddressForm slug={slug} onDone={() => setEditing(null)} />
        </div>
      ) : (
        <button type="button" onClick={() => setEditing('new')}
          className="flex min-h-28 flex-col sm:min-h-40 items-center justify-center gap-2 rounded-card border-2 border-dashed border-line-strong text-sm font-semibold text-muted transition hover:border-ink hover:text-ink">
          <Plus className="size-6" aria-hidden /> Adicionar morada
        </button>
      )}
    </div>
  );
}
