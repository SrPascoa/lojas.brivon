import type { Metadata, Viewport } from 'next';
import { Inter, Nunito, Playfair_Display, Plus_Jakarta_Sans, Space_Grotesk } from 'next/font/google';
import { isSupabaseConfigured } from '@/lib/supabase';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-jakarta' });
// Tipos de letra dos títulos das lojas (lib/verticals.ts → FONTS). Sem preload: só descarregam se a loja os usar.
const playfair = Playfair_Display({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-playfair', preload: false });
const grotesk = Space_Grotesk({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-grotesk', preload: false });
const nunito = Nunito({ subsets: ['latin'], weight: ['700', '800'], variable: '--font-nunito', preload: false });

export const metadata: Metadata = {
  title: { default: 'Lojas Brivon', template: '%s' },
  description: 'Lojas online de empresas portuguesas.',
};

// viewportFit 'cover': a página usa o ecrã todo e as barras fixas respeitam o recorte (env(safe-area-inset-*)).
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-PT" className={`${inter.variable} ${jakarta.variable} ${playfair.variable} ${grotesk.variable} ${nunito.variable}`}>
      <body className="min-h-dvh">
        {!isSupabaseConfigured && (
          <p className="bg-cobalt px-4 py-1.5 text-center text-xs font-medium text-white">
            Modo demonstração: dados de exemplo, sem base de dados ligada.
          </p>
        )}
        {children}
      </body>
    </html>
  );
}
