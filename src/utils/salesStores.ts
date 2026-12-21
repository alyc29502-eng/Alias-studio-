import { sanitizeStoreUrl, saveStoreDefaults } from './storeCta';
import { Book } from '../types/book';

export type SalesPlatformId =
  | 'chariow'
  | 'maketou'
  | 'selar'
  | 'gumroad'
  | 'amazon_kdp'
  | 'payhip'
  | 'systeme_io'
  | 'shopify'
  | 'woocommerce'
  | 'kofi'
  | 'kobo'
  | 'custom';

export type StoreCurrency = 'XOF' | 'EUR' | 'USD' | 'GNF' | 'MAD';
export type StoreStatus = 'active' | 'setup' | 'paused';

export interface SalesPlatformInfo {
  id: SalesPlatformId;
  name: string;
  regionLabel: string;
  summary: string;
  officialUrl: string;
  dashboardUrl: string;
  urlPlaceholder: string;
  defaultCurrency: StoreCurrency;
  typicalFeeHint: string;
  recommendedFormats: string[];
  accentClass: string;
}

export interface ConnectedStore {
  id: string;
  platformId: SalesPlatformId;
  shopName: string;
  shopUrl: string;
  handle: string;
  currency: StoreCurrency;
  commissionPercent: number;
  status: StoreStatus;
  isPrimary: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookStoreListing {
  id: string;
  bookId: string;
  storeId: string;
  productUrl: string;
  price: number;
  currency: StoreCurrency;
  isPublished: boolean;
  updatedAt: string;
}

const STORES_STORAGE_KEY = 'alias_connected_stores_v1';
const LISTINGS_STORAGE_KEY = 'alias_book_store_listings_v1';

export const STORE_CURRENCY_LABELS: Record<StoreCurrency, string> = {
  XOF: 'FCFA',
  EUR: '€',
  USD: '$',
  GNF: 'GNF',
  MAD: 'MAD',
};

export const STORE_STATUS_META: Record<
  StoreStatus,
  { label: string; badgeClass: string }
> = {
  active: {
    label: 'Active',
    badgeClass: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
  },
  setup: {
    label: 'En préparation',
    badgeClass: 'bg-amber-500/15 border-amber-500/35 text-amber-300',
  },
  paused: {
    label: 'En pause',
    badgeClass: 'bg-slate-700/40 border-slate-600/60 text-slate-300',
  },
};

export const SALES_PLATFORMS: SalesPlatformInfo[] = [
  {
    id: 'chariow',
    name: 'Chariow',
    regionLabel: 'Afrique francophone',
    summary: 'Idéal pour vendre des e-books avec Mobile Money et carte bancaire.',
    officialUrl: 'https://chariow.com',
    dashboardUrl: 'https://chariow.com',
    urlPlaceholder: 'https://chariow.com/votre-boutique',
    defaultCurrency: 'XOF',
    typicalFeeHint: 'Commission variable selon l’offre',
    recommendedFormats: ['PDF', 'EPUB 3'],
    accentClass: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
  },
  {
    id: 'maketou',
    name: 'Maketou',
    regionLabel: 'Afrique francophone',
    summary: 'Boutique rapide dédiée aux produits digitaux et e-books en Afrique.',
    officialUrl: 'https://www.maketou.com',
    dashboardUrl: 'https://www.maketou.com',
    urlPlaceholder: 'https://www.maketou.com/votre-boutique',
    defaultCurrency: 'XOF',
    typicalFeeHint: 'Vérifiez les frais sur votre compte',
    recommendedFormats: ['PDF', 'EPUB 3'],
    accentClass: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
  },
  {
    id: 'selar',
    name: 'Selar',
    regionLabel: 'Afrique & international',
    summary: 'Accepte les paiements multi-devises et livre automatiquement vos fichiers.',
    officialUrl: 'https://selar.com',
    dashboardUrl: 'https://selar.com',
    urlPlaceholder: 'https://selar.com/m/votre-boutique',
    defaultCurrency: 'XOF',
    typicalFeeHint: 'Frais par transaction selon devise',
    recommendedFormats: ['PDF', 'EPUB 3'],
    accentClass: 'text-purple-300 bg-purple-500/15 border-purple-500/30',
  },
  {
    id: 'gumroad',
    name: 'Gumroad',
    regionLabel: 'International',
    summary: 'Plateforme simple pour vendre vos livres PDF et EPUB dans le monde entier.',
    officialUrl: 'https://gumroad.com',
    dashboardUrl: 'https://gumroad.com/dashboard',
    urlPlaceholder: 'https://votrecompte.gumroad.com',
    defaultCurrency: 'EUR',
    typicalFeeHint: 'Frais plateforme + paiement',
    recommendedFormats: ['PDF', 'EPUB 3'],
    accentClass: 'text-pink-300 bg-pink-500/15 border-pink-500/30',
  },
  {
    id: 'amazon_kdp',
    name: 'Amazon KDP',
    regionLabel: 'Mondial',
    summary: 'Publiez sur Kindle (EPUB) et en format broché imprimé à la demande.',
    officialUrl: 'https://kdp.amazon.com',
    dashboardUrl: 'https://kdp.amazon.com',
    urlPlaceholder: 'https://www.amazon.fr/author/votre-nom',
    defaultCurrency: 'EUR',
    typicalFeeHint: 'Redevances 35 % à 70 %',
    recommendedFormats: ['EPUB 3', 'PDF'],
    accentClass: 'text-orange-300 bg-orange-500/15 border-orange-500/30',
  },
  {
    id: 'payhip',
    name: 'Payhip',
    regionLabel: 'International',
    summary: 'Livraison automatique sécurisée, codes promo et affiliation intégrée.',
    officialUrl: 'https://payhip.com',
    dashboardUrl: 'https://payhip.com/dashboard',
    urlPlaceholder: 'https://payhip.com/votre-boutique',
    defaultCurrency: 'EUR',
    typicalFeeHint: 'Offre gratuite avec frais par vente',
    recommendedFormats: ['PDF', 'EPUB 3'],
    accentClass: 'text-sky-300 bg-sky-500/15 border-sky-500/30',
  },
  {
    id: 'systeme_io',
    name: 'Systeme.io',
    regionLabel: 'Francophone & mondial',
    summary: 'Tunnels de vente, captures d’e-mails et pages de paiement tout-en-un.',
    officialUrl: 'https://systeme.io',
    dashboardUrl: 'https://systeme.io/dashboard',
    urlPlaceholder: 'https://votre-compte.systeme.io/boutique',
    defaultCurrency: 'EUR',
    typicalFeeHint: 'Plan gratuit pour démarrer',
    recommendedFormats: ['PDF', 'HTML'],
    accentClass: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30',
  },
  {
    id: 'kobo',
    name: 'Kobo Writing Life',
    regionLabel: 'International',
    summary: 'Distribution directe sur les liseuses Kobo et librairies partenaires.',
    officialUrl: 'https://www.kobo.com/writinglife',
    dashboardUrl: 'https://writinglife.kobobooks.com',
    urlPlaceholder: 'https://www.kobo.com/fr/fr/search?query=votre-nom',
    defaultCurrency: 'EUR',
    typicalFeeHint: 'Redevances variables par prix',
    recommendedFormats: ['EPUB 3'],
    accentClass: 'text-rose-300 bg-rose-500/15 border-rose-500/30',
  },
  {
    id: 'shopify',
    name: 'Shopify',
    regionLabel: 'E-commerce complet',
    summary: 'Votre propre boutique de marque avec domaine personnalisé.',
    officialUrl: 'https://www.shopify.com',
    dashboardUrl: 'https://admin.shopify.com',
    urlPlaceholder: 'https://votre-boutique.myshopify.com',
    defaultCurrency: 'EUR',
    typicalFeeHint: 'Abonnement + frais paiement',
    recommendedFormats: ['PDF', 'EPUB 3'],
    accentClass: 'text-lime-300 bg-lime-500/15 border-lime-500/30',
  },
  {
    id: 'woocommerce',
    name: 'WooCommerce',
    regionLabel: 'Site WordPress',
    summary: 'Boutique autonome hébergée sur votre propre site WordPress.',
    officialUrl: 'https://woocommerce.com',
    dashboardUrl: 'https://woocommerce.com',
    urlPlaceholder: 'https://votre-site.com/boutique',
    defaultCurrency: 'EUR',
    typicalFeeHint: 'Sans commission plateforme',
    recommendedFormats: ['PDF', 'EPUB 3'],
    accentClass: 'text-violet-300 bg-violet-500/15 border-violet-500/30',
  },
  {
    id: 'kofi',
    name: 'Ko-fi',
    regionLabel: 'Créateurs',
    summary: 'Boutique créateur légère pour vendre des guides et recevoir du soutien.',
    officialUrl: 'https://ko-fi.com',
    dashboardUrl: 'https://ko-fi.com/manage',
    urlPlaceholder: 'https://ko-fi.com/votre-nom/shop',
    defaultCurrency: 'EUR',
    typicalFeeHint: 'Vérifiez les frais sur votre compte',
    recommendedFormats: ['PDF', 'EPUB 3'],
    accentClass: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/30',
  },
  {
    id: 'custom',
    name: 'Autre boutique / Site perso',
    regionLabel: 'Personnalisé',
    summary: 'Reliez WhatsApp Business, votre propre site ou toute autre plateforme HTTPS.',
    officialUrl: '',
    dashboardUrl: '',
    urlPlaceholder: 'https://votre-boutique.com',
    defaultCurrency: 'XOF',
    typicalFeeHint: 'Selon votre prestataire',
    recommendedFormats: ['PDF', 'EPUB 3', 'HTML'],
    accentClass: 'text-slate-200 bg-slate-700/40 border-slate-600/60',
  },
];

export function getPlatformInfo(platformId: SalesPlatformId): SalesPlatformInfo {
  return SALES_PLATFORMS.find((p) => p.id === platformId) || SALES_PLATFORMS[SALES_PLATFORMS.length - 1];
}

export function loadConnectedStores(): ConnectedStore[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s) => s && typeof s === 'object' && typeof s.id === 'string')
      .map((s) => ({
        id: s.id,
        platformId: SALES_PLATFORMS.some((p) => p.id === s.platformId)
          ? (s.platformId as SalesPlatformId)
          : 'custom',
        shopName: String(s.shopName || '').trim().slice(0, 80),
        shopUrl: sanitizeStoreUrl(s.shopUrl) || '',
        handle: String(s.handle || '').trim().slice(0, 60),
        currency: (STORE_CURRENCY_LABELS[s.currency as StoreCurrency] ? s.currency : 'XOF') as StoreCurrency,
        commissionPercent: Math.min(95, Math.max(0, Number(s.commissionPercent) || 0)),
        status: (STORE_STATUS_META[s.status as StoreStatus] ? s.status : 'active') as StoreStatus,
        isPrimary: Boolean(s.isPrimary),
        notes: String(s.notes || '').trim().slice(0, 300),
        createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
        updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export function saveConnectedStores(stores: ConnectedStore[]): ConnectedStore[] {
  const normalized = stores.map((s) => ({
    ...s,
    shopUrl: sanitizeStoreUrl(s.shopUrl) || '',
  }));
  // Ensure at most one primary store; if active stores exist and none is primary, promote first active
  const primaryIdx = normalized.findIndex((s) => s.isPrimary);
  if (primaryIdx === -1 && normalized.length > 0) {
    const activeIdx = normalized.findIndex((s) => s.status === 'active');
    normalized[activeIdx >= 0 ? activeIdx : 0].isPrimary = true;
  } else if (primaryIdx >= 0) {
    for (let i = 0; i < normalized.length; i++) {
      normalized[i].isPrimary = i === primaryIdx;
    }
  }

  try {
    window.localStorage.setItem(STORES_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage errors
  }

  const primary = normalized.find((s) => s.isPrimary) || normalized[0];
  if (primary && (primary.shopName || primary.shopUrl)) {
    saveStoreDefaults(primary.shopName || getPlatformInfo(primary.platformId).name, primary.shopUrl);
  }
  return normalized;
}

export function getPrimaryStore(): ConnectedStore | null {
  const stores = loadConnectedStores();
  return stores.find((s) => s.isPrimary) || stores.find((s) => s.status === 'active') || stores[0] || null;
}

export function loadBookStoreListings(): BookStoreListing[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LISTINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((l) => l && typeof l === 'object' && typeof l.id === 'string' && l.bookId && l.storeId)
      .map((l) => ({
        id: l.id,
        bookId: String(l.bookId),
        storeId: String(l.storeId),
        productUrl: sanitizeStoreUrl(l.productUrl) || '',
        price: Math.max(0, Number(l.price) || 0),
        currency: (STORE_CURRENCY_LABELS[l.currency as StoreCurrency] ? l.currency : 'XOF') as StoreCurrency,
        isPublished: Boolean(l.isPublished),
        updatedAt: typeof l.updatedAt === 'string' ? l.updatedAt : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export function saveBookStoreListings(listings: BookStoreListing[]): BookStoreListing[] {
  try {
    window.localStorage.setItem(LISTINGS_STORAGE_KEY, JSON.stringify(listings));
  } catch {
    // ignore storage errors
  }
  return listings;
}

export function buildStoreBioKit(
  store: ConnectedStore,
  book?: Book | null,
  listing?: BookStoreListing | null
): string {
  const platform = getPlatformInfo(store.platformId);
  const label = store.shopName || platform.name;
  const link = sanitizeStoreUrl(listing?.productUrl) || sanitizeStoreUrl(store.shopUrl);
  const lines: string[] = [];

  if (book) {
    lines.push(`Nouvel e-book : « ${book.title} »`);
    if (listing && listing.price > 0) {
      lines.push(
        `Prix : ${listing.price.toLocaleString('fr-FR')} ${STORE_CURRENCY_LABELS[listing.currency]}`
      );
    }
    lines.push(`Disponible dès maintenant sur ${label}.`);
  } else {
    lines.push(`Boutique officielle : ${label}`);
    lines.push('Retrouvez tous nos e-books, guides et ressources numériques.');
  }

  if (link) {
    lines.push(`Accès direct : ${link}`);
  }
  return lines.join('\n');
}

export function exportStoresBackupJson(): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      stores: loadConnectedStores(),
      listings: loadBookStoreListings(),
    },
    null,
    2
  );
}

export function importStoresBackupJson(rawText: string): {
  stores: ConnectedStore[];
  listings: BookStoreListing[];
} {
  const parsed = JSON.parse(rawText);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.stores)) {
    throw new Error('Fichier de sauvegarde de boutiques invalide.');
  }
  const stores = saveConnectedStores(parsed.stores);
  const validStoreIds = new Set(stores.map((s) => s.id));
  const rawListings = Array.isArray(parsed.listings) ? parsed.listings : [];
  const listings = saveBookStoreListings(
    rawListings.filter(
      (l: any) => l && typeof l.bookId === 'string' && validStoreIds.has(l.storeId)
    )
  );
  return { stores, listings };
}
