import Image from 'next/image';
import { cn } from '@/lib/utils';

// Logótipo da plataforma Brivon (public/brand/brivon-logo.png, proporção 684×954).
// Usar só nas áreas da plataforma — cada loja mostra o seu próprio logótipo.
const RATIO = 684 / 954;

export function BrivonLogo({
  height = 32,
  withText = false,
  priority = false,
  className,
}: {
  height?: number;
  withText?: boolean;
  priority?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <Image
        src="/brand/brivon-logo.png"
        alt={withText ? '' : 'Brivon'}
        width={Math.round(height * RATIO)}
        height={height}
        priority={priority}
        style={{ height, width: 'auto' }}
      />
      {withText && <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap text-ink">Lojas Brivon</span>}
    </span>
  );
}
