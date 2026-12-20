import type { NextConfig } from 'next';

// Cabeçalhos de segurança em todas as respostas. Sem CSP completa: as lojas carregam Stripe,
// Google e Meta (com consentimento), e uma CSP restrita partia-os; frame-ancestors chega
// para impedir que a loja ou o painel sejam embutidos noutro site (clickjacking).
const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://js.stripe.com")' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // A administração da Brivon passou de /painel/plataforma para a Developer Console (há links em e-mails já enviados).
  async redirects() {
    return [
      { source: '/painel/plataforma/lojas/:id', destination: '/developer/empresas/:id', permanent: false },
      { source: '/painel/plataforma', destination: '/developer', permanent: false },
    ];
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  experimental: {
    // Upload de logótipos até 5 MB (+ margem do multipart).
    serverActions: { bodySizeLimit: '6mb' },
  },
  images: {
    remotePatterns: [
      // Ficheiros públicos do Supabase Storage (logótipos e imagens das lojas).
      // Padrão fixo: não depende de a variável de ambiente existir quando o servidor arranca.
      { protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/v1/object/public/**' },
      // Imagens provisórias do seed (mockups)
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      // Fotografias das lojas de teste por ramo (supabase/seeds/demo-ramos.sql)
      { protocol: 'https', hostname: 'images.unsplash.com' },
    ],
  },
};

export default nextConfig;
