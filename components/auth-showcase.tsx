'use client';

import { CreditCard, Euro, Package, Receipt, ShoppingBag, Smartphone, Store, Tag, Truck, type LucideIcon } from 'lucide-react';
import { BrivonLogo } from '@/components/brivon-logo';
import { Ripple, TechOrbitDisplay } from '@/components/ui/modern-animated-sign-in';

// Painel esquerdo do login: ícones de comércio em órbita à volta do nome da plataforma.
function OrbitIcon({ icon: Icon, tone }: { icon: LucideIcon; tone: string }) {
  return (
    <span className={`flex size-full items-center justify-center rounded-full bg-surface shadow-lift ring-1 ring-line ${tone}`}>
      <Icon className="size-1/2" strokeWidth={1.75} aria-hidden />
    </span>
  );
}

const icon = (Icon: LucideIcon, tone: string) => () => <OrbitIcon icon={Icon} tone={tone} />;

const iconsArray = [
  { component: icon(ShoppingBag, 'text-ink'),    className: 'size-[34px] border-none bg-transparent', radius: 140, duration: 20, delay: 20, path: false },
  { component: icon(Tag, 'text-brivon-orange'),        className: 'size-[34px] border-none bg-transparent', radius: 140, duration: 20, delay: 10, path: false },
  { component: icon(Smartphone, 'text-brivon-blue'),  className: 'size-[50px] border-none bg-transparent', radius: 230, duration: 20, path: false },
  { component: icon(CreditCard, 'text-ink'),     className: 'size-[50px] border-none bg-transparent', radius: 230, duration: 20, delay: 20, path: false },
  { component: icon(Truck, 'text-brivon-orange'),      className: 'size-[34px] border-none bg-transparent', radius: 185, duration: 20, delay: 20, path: false, reverse: true },
  { component: icon(Euro, 'text-brivon-blue'),        className: 'size-[34px] border-none bg-transparent', radius: 185, duration: 20, delay: 10, path: false, reverse: true },
  { component: icon(Store, 'text-ink'),          className: 'size-[50px] border-none bg-transparent', radius: 275, duration: 20, path: false, reverse: true },
  { component: icon(Receipt, 'text-brivon-orange'),    className: 'size-[50px] border-none bg-transparent', radius: 275, duration: 20, delay: 60, path: false, reverse: true },
  { component: icon(Package, 'text-brivon-blue'),     className: 'size-[50px] border-none bg-transparent', radius: 320, duration: 20, delay: 20, path: false },
];

export function AuthShowcase() {
  return (
    <div className="relative flex h-full w-full flex-col justify-center overflow-hidden" aria-hidden>
      <Ripple mainCircleSize={100} />
      <TechOrbitDisplay
        iconsArray={iconsArray}
        center={
          <div className="pointer-events-none flex flex-col items-center">
            <BrivonLogo height={120} priority />
            <span className="mt-3 font-display text-3xl font-bold tracking-tight text-ink">Lojas Brivon</span>
          </div>
        }
      />
      <p className="absolute inset-x-0 bottom-10 text-center text-sm text-muted">
        MB WAY · Multibanco · Cartão · CTT · Fatura certificada AT
      </p>
    </div>
  );
}
