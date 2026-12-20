// Dados do modo demonstração (sem Supabase). Espelham supabase/seed.sql.
import type { Product, Store, Variant } from './stores';

const IMG = 'https://lh3.googleusercontent.com/aida-public/';

export const demoStores: Store[] = [
  {
    id: 'demo-atelier',
    slug: 'AtelierAtlantico',
    name: 'Atelier Atlântico',
    logo_path: null,
    email: 'ola@atelieratlantico.pt',
    phone: '+351 210 998 877',
    settings: {
      tagline: 'Elegância Atlântica. Raízes Artesanais.',
      free_shipping_banner: 'Envio grátis em compras superiores a 50€ | Entregas CTT 24h',
    },
  },
  {
    id: 'demo-agro',
    slug: 'AgroPascoa',
    name: 'AgroPascoa',
    logo_path: null,
    email: 'geral@agropascoa.pt',
    phone: null,
    settings: {},
  },
];

function product(
  slug: string, name: string, brand: string | null, description: string,
  price: number, compareAt: number | null, sku: string, sizes: [string, number][], image: string,
): Product {
  const product_variants: Variant[] = sizes.map(([size, stock], i) => ({
    id: `${sku}-${size}`,
    sku: `${sku}-${size}`,
    options: { Tamanho: size },
    price_cents: price,
    compare_at_price_cents: compareAt,
    stock_on_hand: stock,
    stock_reserved: 0,
    position: i + 1,
  }));
  return {
    id: slug, slug, name, brand, description, product_variants,
    product_images: [{ storage_path: IMG + image, alt: name, position: 0 }],
  };
}

export const demoProducts: Record<string, Product[]> = {
  'demo-atelier': [
    product('casaco-la-merino', 'Casaco de Lã Merino', 'Atelier Atlântico · Guarda',
      'Lã 100% natural fiada na Serra da Estrela com corte contemporâneo e botões de osso reciclado.',
      14900, 18900, 'AT-MER', [['S', 4], ['M', 6], ['L', 5], ['XL', 3]],
      'AB6AXuAWacOxUahZMPdmvdtq1L3NiU1NeLuy5nEgm7XKp8yPrXPYGiYcFiUuMo5W9B6v8Ivn44nJHsDDy5-nqfUkNuQCxl5lVJlx3TINPS4DVKsPlrYfwB_euXNDI75xPOurDipSntYoKTcmU3EI41bEue1hrc-XhvIJsmXiZ4S64k-dSBu-YsDbZ5isXSo4tfRnXvl2xh8gcuZiND_IKxAwidisDlWET8IPKvEN_uEXxMFEX3gim4eGa2PoMQ'),
    product('camisa-linho-atlantico', 'Camisa Linho Atlântico', 'Atelier Atlântico · Guimarães',
      'Tecido pré-lavado que ganha maciez e nobreza com o uso diário. Gola desestruturada moderna.',
      7500, 9500, 'AT-LIN', [['S', 8], ['M', 10], ['L', 10], ['XL', 6]],
      'AB6AXuDMwEIaf_u_rc4c98X6eJNhSzbtGNZt9cZhZnGZFVNz5rlLkR_16BYZ668soZuZvIcTg7UPEuQHTaZcnfvam2QUzcx75O4INuUHaUFC-5a3qRDgU9WWMbjvwNkoPxMmg-OXn3OAGOm7XUctbnCbSlUDK7J4i829gVzgQw_fHzu_-PWE3lk9NDGfW3SGiQnecp5DxP6lvBzJhALon-YF-T3QuhXiYdtqxDT0Q7Dbs9osYpmN7gR3C9fOfg'),
    product('botas-artesanais-couro', 'Botas Artesanais Couro', 'S. João da Madeira',
      'Couro curtido de forma vegetal sem metais pesados. Sola de borracha vulcanizada antiderrapante.',
      18000, null, 'AT-BOT', [['40', 1], ['41', 1], ['42', 1], ['43', 0]],
      'AB6AXuDowJngRiboH4rJnOWMpwQA8rVN_YigGGgO4F_YbpLwh1ZJB2Y4UsdOWU_phnEfACIh3RRSxcryZAKwA87pkKQ-HC21Ctc9do4g-6RVDFTFBLb9zp9CNujUC6PR2ST5QOUNQPYpMJSkBN06T1Cfwk66oFAU9dx9rGhS9K1swReUjhH6t-hT7jht0ENHkqhk-f--3M_NsWCwRGLH1su2q9ZraeRWGRVO_Hv1Gd2OE1C_DgcG48MrT9wj8Q'),
    product('jarra-ceramica-vidrada', 'Jarra Cerâmica Vidrada', 'Caldas da Rainha',
      'Modelada manualmente em roda de oleiro com vidrado reativo único em cada exemplar.',
      4200, null, 'AT-JAR', [['Único', 12]],
      'AB6AXuCbnSz0ns8Vn2gcV4y-e-M3XaiEVofrePpbAa7jf2ep1rbfNzmOQLHn06WwGhnrQAsyiAZphqocHBbTbyOvvKRtwKU1h21mQT3EbB2Q7p0F1bWC78PSZbZ3pfZLfIYdsRm0ttUxU4Tvn7Fu_awbsS45KV7eEeChrj1mLSBXkNCAtXGMHUaNKCVuWQjcfP_LqcH_mOlGo5mhfsPq9OW_29jq5QorAniLh7rjeO5m1z8fQdrPGOuHJsUCZQ'),
    product('manta-bordada-tradicional', 'Manta Bordada Tradicional', 'Mértola · Alentejo',
      'Tecida em teares manuais de madeira centenários. Dimensão confortável de 140x200 cm.',
      8900, null, 'AT-MAN', [['140x200', 7]],
      'AB6AXuCtho_Ke2-KODKwhqt4Ck3DoEqoozx91WCIZeok05BueJYfaJraMIrZn3zO5n-jWTJNdZO7lhM_-d4LtQdx2R6yvDUN7f5d8CYI_dXIDfq2JGfzhvAtItboeAJ2VV-DGusT0e490sDfVgnAcQLKp66dv0yqCDneKRcdxYDh3S3PDPn2_MgZJBUt9o5X786i6g84vedN0YX2JRoZCj_O7UyP8Ag1NN15WlLOtDj4SGxFegm6BHGzBr3Teg'),
    product('mochila-urbana-impermeavel', 'Mochila Urbana Impermeável', 'Porto Design Lab',
      'Lona reciclada repelente de água com compartimento almofadado para portátil até 16".',
      11000, null, 'AT-MOC', [['Único', 0]],
      'AB6AXuAIHrn2wA4bkBM4yyK750SZKjZK17XevjC4zww4E6k_1zrV01-gsnUsoVS00wAzKLVwqZwigv5N2wwMX5S0ZOM08RQNxJ59JaYKmAML2Kw_WnI1nDWKEeB57cVf00sZ1wMlInTx0EHUSWDFHJG9bK-qz5-o2lHv76JmITiYXeyhTuWw0K22y7PtsuwB_sKgOr9lPHjY8Jz1zvAroZ4I7lGXVUQ-1ufpeb4NA_1xWklmKc0UQFePiYcSjg'),
    product('cinto-couro-artesanal', 'Cinto em Couro Artesanal', 'Acessórios · Couro Curtido Vegetal',
      'Couro curtido vegetal com fivela em latão escovado. Acabamento manual.',
      3900, null, 'AT-CIN', [['90', 5], ['100', 5], ['110', 5]],
      'AB6AXuDuoFgvIDec8GfeHzw8M6uiXce17UDCkaKguhDMukNrMEJUBZSVMvX2E07Qh-gwQzJae2nsrCAoP9dcY7WP5WuDMHV1JvTAxW8KCG8FitYG2v5dm1CMoJRiOP7i_bKFXv-iSLVJVHGq99i3B8K0amWp2ytxiy9KBzGf9T-XklVZoRsvwhPvZGR_oR1pwSvMPvGu4jm4H-KKkZp6F1ft5md8Sip_aVhDJkbZBsdDZNXxdxfofcSImBPZSg'),
  ],
  'demo-agro': [
    {
      id: 'cabaz-tradicional', slug: 'cabaz-tradicional', name: 'Cabaz Tradicional de Páscoa', brand: null,
      description: 'Folar, amêndoas e queijo da região.',
      product_variants: [{ id: 'AP-CAB-1', sku: 'AP-CAB-1', options: {}, price_cents: 3490,
        compare_at_price_cents: null, stock_on_hand: 40, stock_reserved: 0, position: 1 }],
      product_images: [],
    },
  ],
};
