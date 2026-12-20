// Título animado: palavras entram em cascata, destaques com gradiente vivo e
// sublinhado desenhado. Só CSS (ver .hero-* em globals.css); respeita "reduzir movimento".
import { Fragment } from 'react';

const WORDS: { text: string; style?: 'shine' | 'underline' }[] = [
  { text: 'Tecnologia', style: 'shine' },
  { text: 'e' },
  { text: 'Performance', style: 'shine' },
  { text: 'Lado a Lado.', style: 'underline' },
];

export function HeroTitle() {
  return (
    <h1 className="font-display text-[clamp(2.125rem,11vw,2.75rem)] sm:text-[clamp(2.75rem,7vw,5.5rem)] font-bold leading-[1.02] tracking-[-0.03em]">
      {WORDS.map((w, i) => (
        <Fragment key={w.text}>
          <span className="hero-word" style={{ '--i': i } as React.CSSProperties}>
            <span className={w.style === 'shine' ? 'hero-shine' : w.style === 'underline' ? 'hero-underline' : undefined}>
              {w.text}
            </span>
          </span>{' '}
        </Fragment>
      ))}
    </h1>
  );
}
