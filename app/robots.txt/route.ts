import { robotsFor } from '@/lib/seo';

// /robots.txt da plataforma ou do domínio próprio de uma loja (o proxy não reescreve .txt).
export async function GET(request: Request) {
  return robotsFor(request.headers.get('host') ?? '');
}

// Gerado a cada pedido (lojas, produtos e domínios mudam).
export const dynamic = 'force-dynamic';
