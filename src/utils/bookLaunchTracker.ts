export type LaunchPlatform =
  | 'chariow'
  | 'gumroad'
  | 'amazon_kdp'
  | 'payhip'
  | 'kobo'
  | 'direct';

export interface SaleEntry {
  id: string;
  date: string; // YYYY-MM-DD
  quantity: number;
  amount: number; // total revenue for this entry in tracker currency
  platform: LaunchPlatform;
  note?: string;
}

export interface LaunchChecklistState {
  proofreadDone: boolean;
  coverReady: boolean;
  pdfExported: boolean;
  epubExported: boolean;
  salesCopyReady: boolean;
  voiceoverReady: boolean;
  bioLinkLive: boolean;
}

export interface BookLaunchTracker {
  bookId: string;
  currency: 'EUR' | 'USD' | 'XOF' | 'GNF' | 'MAD';
  unitPrice: number;
  platform: LaunchPlatform;
  listingUrl: string;
  checklist: LaunchChecklistState;
  sales: SaleEntry[];
  updatedAt: string;
}

const STORAGE_KEY = 'alias_book_launch_trackers_v1';

export const LAUNCH_PLATFORM_LABELS: Record<LaunchPlatform, string> = {
  chariow: 'Chariow',
  gumroad: 'Gumroad',
  amazon_kdp: 'Amazon KDP',
  payhip: 'Payhip',
  kobo: 'Kobo',
  direct: 'Vente directe',
};

export const CURRENCY_LABELS: Record<BookLaunchTracker['currency'], string> = {
  EUR: '€',
  USD: '$',
  XOF: 'FCFA',
  GNF: 'GNF',
  MAD: 'MAD',
};

export const LAUNCH_CHECKLIST_ITEMS: Array<{
  key: keyof LaunchChecklistState;
  label: string;
}> = [
  { key: 'proofreadDone', label: 'Relecture humaine finale (dont les [À VÉRIFIER])' },
  { key: 'coverReady', label: 'Couverture HD validée' },
  { key: 'pdfExported', label: 'PDF vérifié et prêt' },
  { key: 'epubExported', label: 'EPUB 3 exporté pour liseuses' },
  { key: 'salesCopyReady', label: 'Description commerciale en ligne' },
  { key: 'voiceoverReady', label: 'Vidéo / voix off (~10 s) publiée' },
  { key: 'bioLinkLive', label: 'Lien d’achat actif dans la bio' },
];

export function createDefaultBookLaunchTracker(bookId: string): BookLaunchTracker {
  return {
    bookId,
    currency: 'EUR',
    unitPrice: 9.9,
    platform: 'chariow',
    listingUrl: '',
    checklist: {
      proofreadDone: false,
      coverReady: false,
      pdfExported: false,
      epubExported: false,
      salesCopyReady: false,
      voiceoverReady: false,
      bioLinkLive: false,
    },
    sales: [],
    updatedAt: new Date().toISOString(),
  };
}

function loadAllTrackers(): Record<string, BookLaunchTracker> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveAllTrackers(map: Record<string, BookLaunchTracker>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function getBookLaunchTracker(bookId: string): BookLaunchTracker {
  const all = loadAllTrackers();
  const existing = all[bookId];
  if (!existing) return createDefaultBookLaunchTracker(bookId);
  const base = createDefaultBookLaunchTracker(bookId);
  return {
    ...base,
    ...existing,
    checklist: { ...base.checklist, ...(existing.checklist || {}) },
    sales: Array.isArray(existing.sales) ? existing.sales : [],
  };
}

export function saveBookLaunchTracker(tracker: BookLaunchTracker): BookLaunchTracker {
  const all = loadAllTrackers();
  const updated: BookLaunchTracker = {
    ...tracker,
    updatedAt: new Date().toISOString(),
  };
  all[tracker.bookId] = updated;
  saveAllTrackers(all);
  return updated;
}

export function markLaunchChecklistStep(
  bookId: string,
  key: keyof LaunchChecklistState,
  value = true
): BookLaunchTracker {
  const current = getBookLaunchTracker(bookId);
  return saveBookLaunchTracker({
    ...current,
    checklist: {
      ...current.checklist,
      [key]: value,
    },
  });
}

export function computeTrackerMetrics(tracker: BookLaunchTracker): {
  totalUnits: number;
  totalRevenue: number;
  averageOrderValue: number;
  checklistDone: number;
  checklistTotal: number;
} {
  const totalUnits = tracker.sales.reduce((sum, s) => sum + Math.max(0, Number(s.quantity) || 0), 0);
  const totalRevenue = tracker.sales.reduce((sum, s) => sum + Math.max(0, Number(s.amount) || 0), 0);
  const averageOrderValue = totalUnits > 0 ? totalRevenue / totalUnits : 0;
  const checklistDone = LAUNCH_CHECKLIST_ITEMS.filter(
    (item) => tracker.checklist[item.key]
  ).length;
  return {
    totalUnits,
    totalRevenue,
    averageOrderValue,
    checklistDone,
    checklistTotal: LAUNCH_CHECKLIST_ITEMS.length,
  };
}

export function computeCatalogRevenueSummary(): {
  totalBooksWithSales: number;
  totalUnits: number;
  byCurrency: Record<string, number>;
} {
  const all = loadAllTrackers();
  let totalBooksWithSales = 0;
  let totalUnits = 0;
  const byCurrency: Record<string, number> = {};

  for (const tracker of Object.values(all)) {
    const metrics = computeTrackerMetrics(tracker);
    if (metrics.totalUnits > 0 || metrics.totalRevenue > 0) {
      totalBooksWithSales += 1;
      totalUnits += metrics.totalUnits;
      byCurrency[tracker.currency] =
        (byCurrency[tracker.currency] || 0) + metrics.totalRevenue;
    }
  }

  return { totalBooksWithSales, totalUnits, byCurrency };
}

export function formatMoney(amount: number, currency: BookLaunchTracker['currency'] | string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const label = CURRENCY_LABELS[currency as BookLaunchTracker['currency']] || currency;
  const isWhole = currency === 'XOF' || currency === 'GNF';
  const formatted = safe.toLocaleString('fr-FR', {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  });
  return `${formatted} ${label}`;
}

export function buildSalesCsv(bookTitle: string, tracker: BookLaunchTracker): string {
  const escapeCsv = (val: string | number) =>
    `"${String(val ?? '').replace(/"/g, '""')}"`;
  const rows = [
    ['Livre', 'Date', 'Plateforme', 'Quantite', 'Montant', 'Devise', 'Note'].join(','),
    ...tracker.sales.map((s) =>
      [
        escapeCsv(bookTitle),
        escapeCsv(s.date),
        escapeCsv(LAUNCH_PLATFORM_LABELS[s.platform] || s.platform),
        s.quantity,
        s.amount,
        escapeCsv(tracker.currency),
        escapeCsv(s.note || ''),
      ].join(',')
    ),
  ];
  return rows.join('\n');
}
