'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Fotografias do produto. Em telemóvel: de margem a margem, deslizam com o dedo, com contador e
 * miniaturas. Em ecrãs maiores: grelha com a primeira fotografia em destaque.
 */
export function ProductGallery({ images, name, aspect, children }: {
  images: { url: string; alt: string }[]; name: string; /** Classe do formato (lib/verticals.ts → ASPECTS). */ aspect: string;
  /** Botão por cima da fotografia (lista de desejos), só em telemóvel. */ children?: React.ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const many = images.length > 1;
  return (
    <div className="max-sm:-mx-4 lg:col-span-7">
      <div className="relative">
        <div ref={track} onScroll={(e) => setCurrent(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
          className="scroll-row flex snap-x snap-mandatory sm:grid sm:snap-none sm:grid-cols-2 sm:gap-4 sm:overflow-visible">
          {images.length === 0 && <div className={cn('w-full bg-elevated sm:col-span-2 sm:rounded-card', aspect)} />}
          {images.map((img, i) => (
            <div key={img.url} className={cn('relative w-full shrink-0 snap-center overflow-hidden bg-elevated max-sm:max-h-[66svh] sm:w-auto sm:rounded-card', aspect, i === 0 && 'sm:col-span-2')}>
              <Image src={img.url} alt={img.alt} fill priority={i === 0}
                sizes={i === 0 ? '(min-width: 1024px) 58vw, 100vw' : '(min-width: 1024px) 29vw, (min-width: 640px) 50vw, 100vw'} className="object-cover" />
            </div>
          ))}
        </div>
        {many && (
          <span className="tnum absolute bottom-3 left-4 rounded-full bg-surface/90 px-2.5 py-1 text-xs font-semibold sm:hidden" aria-hidden>{current + 1} / {images.length}</span>
        )}
        {children && <div className="absolute right-3 bottom-3 sm:hidden">{children}</div>}
      </div>
      {many && (
        <div className="scroll-row mt-2 flex gap-2 px-4 sm:hidden">
          {images.map((img, i) => (
            <button key={img.url} type="button" aria-label={`Fotografia ${i + 1} de ${name}`} aria-current={i === current || undefined}
              onClick={() => track.current?.scrollTo({ left: i * track.current.clientWidth, behavior: 'smooth' })}
              className={cn('relative size-14 shrink-0 overflow-hidden rounded-md border-2 bg-elevated', i === current ? 'border-ink' : 'border-transparent opacity-70')}>
              <Image src={img.url} alt="" fill sizes="56px" className="object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
