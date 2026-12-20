const eur = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

// Valores guardados em cêntimos → "149,00 €"
export function formatPrice(cents: number): string {
  return eur.format(cents / 100);
}
