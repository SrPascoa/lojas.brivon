// Ramos de negócio e aparência das lojas. Cada loja guarda as escolhas em stores.settings;
// o ramo dá os valores por omissão (textos, formato das fotografias, IVA, categorias iniciais).

export type VerticalId =
  | 'moda' | 'alimentar' | 'beleza' | 'casa' | 'eletronica' | 'desporto' | 'criancas'
  | 'animais' | 'saude' | 'livros' | 'artesanato' | 'bricolage' | 'geral';
export type PaletteId =
  | 'esmeralda' | 'oceano' | 'terracota' | 'oliva' | 'vinho' | 'rosa' | 'ameixa' | 'turquesa' | 'dourado' | 'grafite';
export type FontId = 'moderno' | 'elegante' | 'tecnico' | 'amigavel';
export type AspectId = 'retrato' | 'quadrado' | 'paisagem';
export type TemplateId = 'classico' | 'boutique' | 'mercado';
type Returns = 'standard' | 'perishable' | 'hygiene';

export const PROMO_COLORS = {
  red: { label: 'Vermelho', style: 'bg-red-600' },
  blue: { label: 'Azul', style: 'bg-blue-700' },
  green: { label: 'Verde', style: 'bg-emerald-800' },
  dark: { label: 'Escuro', style: 'bg-slate-900' },
} as const;

export type SideCards = {
  promoLabel?: string; promoColor?: keyof typeof PROMO_COLORS; hidePromo?: boolean;
  productId?: string; productLabel?: string; hideProduct?: boolean;
};

export type HomeBanner = {
  sideCards?: SideCards;
  image?: string; eyebrow?: string; title?: string; description?: string;
  button?: string; category?: string; hidden?: boolean;
};

export type StoreSettings = {
  vertical?: VerticalId; template?: TemplateId; palette?: PaletteId; accent?: string; font?: FontId; image_aspect?: AspectId;
  main_banner?: HomeBanner; promo_banner?: HomeBanner;
  tagline?: string; hero_text?: string; free_shipping_banner?: string;
  instagram_url?: string; facebook_url?: string; tiktok_url?: string; whatsapp?: string;
  /** Marketing (Painel → Marketing). Só carregam depois de o visitante aceitar cookies. */
  ga4_id?: string; google_ads_id?: string; meta_pixel_id?: string;
};

export type Vertical = {
  label: string;
  palette: PaletteId; font: FontId; aspect: AspectId; template: TemplateId; tax: 'normal' | 'intermediate' | 'reduced';
  returns: Returns;
  /** Palavras usadas na montra: botão do hero, título da lista e "peças/produtos". */
  cta: string; listTitle: string; items: [string, string];
  hints: { name: string; brand: string; options: string; sku: string; category: string };
  categories: string[];
};

export const VERTICALS: Record<VerticalId, Vertical> = {
  moda: {
    label: 'Moda e acessórios', palette: 'esmeralda', font: 'moderno', aspect: 'retrato', template: 'boutique', tax: 'normal', returns: 'standard',
    cta: 'Ver a coleção', listTitle: 'A coleção', items: ['peça', 'peças'],
    hints: { name: 'Casaco de Lã Merino', brand: 'Marca ou origem', options: 'Tamanho: M, Cor: Azul', sku: 'CAS-MER-M', category: 'Vestuário' },
    categories: ['Novidades', 'Vestuário', 'Calçado', 'Acessórios'],
  },
  alimentar: {
    label: 'Alimentação e bebidas', palette: 'oliva', font: 'elegante', aspect: 'quadrado', template: 'classico', tax: 'reduced', returns: 'perishable',
    cta: 'Ver produtos', listTitle: 'Os nossos produtos', items: ['produto', 'produtos'],
    hints: { name: 'Azeite Virgem Extra 750 ml', brand: 'Produtor ou região', options: 'Formato: 750 ml', sku: 'AZ-750', category: 'Mercearia' },
    categories: ['Mercearia', 'Bebidas', 'Doces e compotas', 'Cabazes'],
  },
  beleza: {
    label: 'Beleza e cosmética', palette: 'rosa', font: 'elegante', aspect: 'quadrado', template: 'boutique', tax: 'normal', returns: 'hygiene',
    cta: 'Descobrir', listTitle: 'Os nossos produtos', items: ['produto', 'produtos'],
    hints: { name: 'Sérum Hidratante 30 ml', brand: 'Marca', options: 'Tamanho: 30 ml', sku: 'SER-30', category: 'Rosto' },
    categories: ['Rosto', 'Corpo', 'Cabelo', 'Maquilhagem'],
  },
  casa: {
    label: 'Casa e decoração', palette: 'terracota', font: 'elegante', aspect: 'quadrado', template: 'boutique', tax: 'normal', returns: 'standard',
    cta: 'Ver a coleção', listTitle: 'A coleção', items: ['peça', 'peças'],
    hints: { name: 'Jarra de Cerâmica Vidrada', brand: 'Atelier ou origem', options: 'Cor: Azul, Tamanho: Grande', sku: 'JAR-AZ-G', category: 'Decoração' },
    categories: ['Decoração', 'Mesa e cozinha', 'Têxteis', 'Iluminação'],
  },
  eletronica: {
    label: 'Eletrónica e tecnologia', palette: 'oceano', font: 'tecnico', aspect: 'quadrado', template: 'mercado', tax: 'normal', returns: 'standard',
    cta: 'Ver produtos', listTitle: 'Produtos', items: ['produto', 'produtos'],
    hints: { name: 'Auscultadores Bluetooth', brand: 'Marca', options: 'Cor: Preto, Capacidade: 128 GB', sku: 'AUS-BT-PR', category: 'Áudio' },
    categories: ['Smartphones', 'Computadores', 'Áudio', 'Acessórios'],
  },
  desporto: {
    label: 'Desporto e lazer', palette: 'turquesa', font: 'tecnico', aspect: 'quadrado', template: 'mercado', tax: 'normal', returns: 'standard',
    cta: 'Ver produtos', listTitle: 'Produtos', items: ['produto', 'produtos'],
    hints: { name: 'Sapatilhas de Corrida', brand: 'Marca', options: 'Tamanho: 42, Cor: Preto', sku: 'SAP-42-PR', category: 'Calçado' },
    categories: ['Vestuário', 'Calçado', 'Equipamento', 'Acessórios'],
  },
  criancas: {
    label: 'Bebé e criança', palette: 'oceano', font: 'amigavel', aspect: 'quadrado', template: 'classico', tax: 'normal', returns: 'standard',
    cta: 'Ver produtos', listTitle: 'Produtos', items: ['produto', 'produtos'],
    hints: { name: 'Body de Algodão Orgânico', brand: 'Marca', options: 'Idade: 6-12 meses', sku: 'BOD-6M', category: 'Roupa' },
    categories: ['Roupa', 'Brinquedos', 'Puericultura', 'Quarto'],
  },
  animais: {
    label: 'Animais de estimação', palette: 'dourado', font: 'amigavel', aspect: 'quadrado', template: 'mercado', tax: 'normal', returns: 'standard',
    cta: 'Ver produtos', listTitle: 'Produtos', items: ['produto', 'produtos'],
    hints: { name: 'Ração para Cão Adulto 12 kg', brand: 'Marca', options: 'Peso: 12 kg', sku: 'RAC-12', category: 'Cães' },
    categories: ['Cães', 'Gatos', 'Alimentação', 'Acessórios'],
  },
  saude: {
    label: 'Saúde e bem-estar', palette: 'turquesa', font: 'moderno', aspect: 'quadrado', template: 'classico', tax: 'normal', returns: 'hygiene',
    cta: 'Ver produtos', listTitle: 'Produtos', items: ['produto', 'produtos'],
    hints: { name: 'Suplemento de Magnésio 60 cápsulas', brand: 'Marca', options: 'Embalagem: 60 cápsulas', sku: 'MAG-60', category: 'Suplementos' },
    categories: ['Suplementos', 'Cuidados pessoais', 'Bem-estar', 'Natural'],
  },
  livros: {
    label: 'Livros, papelaria e arte', palette: 'vinho', font: 'elegante', aspect: 'retrato', template: 'classico', tax: 'reduced', returns: 'standard',
    cta: 'Ver o catálogo', listTitle: 'Catálogo', items: ['título', 'títulos'],
    hints: { name: 'Caderno A5 Pontilhado', brand: 'Editora ou autor', options: 'Formato: A5', sku: 'CAD-A5', category: 'Papelaria' },
    categories: ['Livros', 'Papelaria', 'Arte', 'Presentes'],
  },
  artesanato: {
    label: 'Artesanato e presentes', palette: 'terracota', font: 'elegante', aspect: 'quadrado', template: 'boutique', tax: 'normal', returns: 'standard',
    cta: 'Ver a coleção', listTitle: 'A coleção', items: ['peça', 'peças'],
    hints: { name: 'Manta Bordada Tradicional', brand: 'Artesão ou região', options: 'Cor: Natural', sku: 'MAN-NAT', category: 'Têxteis' },
    categories: ['Cerâmica', 'Têxteis', 'Madeira', 'Presentes'],
  },
  bricolage: {
    label: 'Bricolage, jardim e auto', palette: 'dourado', font: 'tecnico', aspect: 'quadrado', template: 'mercado', tax: 'normal', returns: 'standard',
    cta: 'Ver produtos', listTitle: 'Produtos', items: ['produto', 'produtos'],
    hints: { name: 'Berbequim sem Fios 18V', brand: 'Marca', options: 'Voltagem: 18V', sku: 'BER-18V', category: 'Ferramentas' },
    categories: ['Ferramentas', 'Jardim', 'Automóvel', 'Construção'],
  },
  geral: {
    label: 'Outro / loja geral', palette: 'grafite', font: 'moderno', aspect: 'quadrado', template: 'mercado', tax: 'normal', returns: 'standard',
    cta: 'Ver produtos', listTitle: 'Produtos', items: ['produto', 'produtos'],
    hints: { name: 'Nome do produto', brand: 'Marca ou origem', options: 'Tamanho: M, Cor: Azul', sku: 'PROD-001', category: 'Categoria' },
    categories: [],
  },
};

// Cores de destaque com contraste AA (≥ 4,5:1) sobre branco: servem para botões e etiquetas com texto branco.
export const PALETTES: Record<PaletteId, { label: string; accent: string; ink: string }> = {
  esmeralda: { label: 'Esmeralda', accent: '#047857', ink: '#0f172a' },
  oceano: { label: 'Oceano', accent: '#1d4ed8', ink: '#0f172a' },
  turquesa: { label: 'Turquesa', accent: '#0f766e', ink: '#0b1f1e' },
  oliva: { label: 'Oliva', accent: '#4d7c0f', ink: '#1a2310' },
  terracota: { label: 'Terracota', accent: '#c2410c', ink: '#1c1917' },
  dourado: { label: 'Dourado', accent: '#a16207', ink: '#1c1917' },
  vinho: { label: 'Vinho', accent: '#9f1239', ink: '#1c1917' },
  rosa: { label: 'Rosa', accent: '#be185d', ink: '#1f1720' },
  ameixa: { label: 'Ameixa', accent: '#7e22ce', ink: '#1e1b2e' },
  grafite: { label: 'Grafite', accent: '#334155', ink: '#0f172a' },
};

export const FONTS: Record<FontId, { label: string; detail: string; css: string }> = {
  moderno: { label: 'Moderno', detail: 'Limpo e versátil', css: 'var(--font-jakarta), ui-sans-serif, system-ui, sans-serif' },
  elegante: { label: 'Elegante', detail: 'Serifado, premium', css: 'var(--font-playfair), Georgia, serif' },
  tecnico: { label: 'Técnico', detail: 'Geométrico, tecnologia', css: 'var(--font-grotesk), ui-sans-serif, system-ui, sans-serif' },
  amigavel: { label: 'Amigável', detail: 'Arredondado, próximo', css: 'var(--font-nunito), ui-rounded, system-ui, sans-serif' },
};

// Classes estáticas (o Tailwind só gera classes que aparecem escritas no código).
export const ASPECTS: Record<AspectId, { label: string; detail: string; className: string }> = {
  retrato: { label: 'Retrato', detail: '3:4, moda e livros', className: 'aspect-[3/4]' },
  quadrado: { label: 'Quadrado', detail: '1:1, a maioria dos produtos', className: 'aspect-square' },
  paisagem: { label: 'Paisagem', detail: '4:3, peças largas', className: 'aspect-[4/3]' },
};

// Modelos de loja: mudam a estrutura da montra (cabeçalho, destaque inicial, cartões de produto).
// Página de produto, cesto, checkout e conta são iguais em todos.
export type TemplateParts = { header: 'standard' | 'centered' | 'market'; hero: 'mosaic' | 'fullbleed' | 'banner'; card: 'standard' | 'editorial' | 'compact' };

export const TEMPLATES: Record<TemplateId, { label: string; detail: string; parts: TemplateParts }> = {
  classico: { label: 'Clássico', detail: 'Equilibrado, serve quase tudo', parts: { header: 'standard', hero: 'mosaic', card: 'standard' } },
  boutique: { label: 'Boutique', detail: 'Imagens grandes, ar editorial', parts: { header: 'centered', hero: 'fullbleed', card: 'editorial' } },
  mercado: { label: 'Mercado', detail: 'Muitos produtos, promoções à vista', parts: { header: 'market', hero: 'banner', card: 'compact' } },
};

export const RETURNS: Record<Returns, { title: string; text: string; checkout: string }> = {
  standard: { title: '14 dias para devolver', text: 'Direito de livre resolução', checkout: 'Livre resolução de 14 dias' },
  perishable: { title: 'Frescura garantida', text: 'Embalado à medida, enviado com cuidado', checkout: 'Produtos perecíveis sem direito de livre resolução' },
  hygiene: { title: 'Produtos selados', text: '14 dias para devolver por abrir', checkout: 'Livre resolução de 14 dias (embalagem selada)' },
};

const HEX_RE = /^#[0-9a-f]{6}$/i;

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste com texto branco (WCAG). Botões e etiquetas da loja usam a cor de destaque com texto branco. */
export function contrastWithWhite(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

export function isValidAccent(hex: string): boolean {
  return HEX_RE.test(hex) && contrastWithWhite(hex) >= 4.5;
}

export function verticalOf(settings: StoreSettings | null | undefined): VerticalId {
  const v = settings?.vertical;
  return v && v in VERTICALS ? v : 'geral';
}

/** Aparência resolvida da loja: escolhas da loja, ou as do ramo por omissão. */
export function storeTheme(settings: StoreSettings | null | undefined) {
  const s = settings ?? {};
  const verticalId = verticalOf(s);
  const vertical = VERTICALS[verticalId];
  const paletteId = s.palette && s.palette in PALETTES ? s.palette : vertical.palette;
  const palette = PALETTES[paletteId];
  const accent = s.accent && isValidAccent(s.accent) ? s.accent : palette.accent;
  const fontId = s.font && s.font in FONTS ? s.font : vertical.font;
  const aspectId = s.image_aspect && s.image_aspect in ASPECTS ? s.image_aspect : vertical.aspect;
  const templateId = s.template && s.template in TEMPLATES ? s.template : vertical.template;
  return {
    verticalId, vertical, paletteId, accent, fontId, aspectId, templateId,
    layout: TEMPLATES[templateId].parts,
    aspect: ASPECTS[aspectId].className,
    returns: RETURNS[vertical.returns],
    // As utilities do Tailwind (bg-emerald, text-ink, font-display…) leem estas variáveis.
    style: {
      '--color-emerald': accent,
      '--color-emerald-soft': `color-mix(in srgb, ${accent} 9%, white)`,
      '--color-ink': palette.ink,
      '--font-display': FONTS[fontId].css,
    } as React.CSSProperties,
  };
}

/** "912 345 678" / "+351912345678" → link do WhatsApp, ou null se não for um número válido. */
export function whatsappLink(raw: string | undefined): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (!digits) return null;
  const full = digits.length === 9 ? `351${digits}` : digits;
  return /^\d{10,15}$/.test(full) ? `https://wa.me/${full}` : null;
}

export function slugify(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'e')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}
