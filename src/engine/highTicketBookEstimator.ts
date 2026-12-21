import { GoogleGenAI, Type } from '@google/genai';
import { BookType, VisualStyle } from '../types/book';
import { callGeminiWithResilience, GeminiErrorDetails, safeParseLlmJson } from './geminiResilience';

export type HighTicketPriceRange = '15_29' | '25_49' | '39_99' | 'all_high';
export type SalesVelocityLevel = 'TRES_RAPIDE' | 'RAPIDE' | 'REGULIERE';

export interface VerifiedMarketEvidence {
  title: string;
  source: 'Apple Books' | 'OpenLibrary' | 'Hacker News';
  priceObserved?: string;
  engagement?: string;
  url: string;
}

export interface HighTicketBookEstimate {
  id: string;
  title: string;
  niche: string;
  bookType: BookType;
  visualStyle: VisualStyle;
  targetAudience: string;
  estimatedPriceRange: string;
  observedMarketPrices: string;
  salesVelocity: SalesVelocityLevel;
  profitabilityScore: number;
  demandScore: number;
  whyHighPrice: string;
  whyFastSelling: string;
  winningAngle: string;
  ideaPrompt: string;
  evidence: VerifiedMarketEvidence[];
}

export interface HighTicketBookEstimatesReport {
  nicheQuery: string;
  language: string;
  priceRange: HighTicketPriceRange;
  analyzedAt: string;
  modelUsed: string;
  signalsCount: number;
  paidBooksObservedCount: number;
  methodologyNote: string;
  marketTakeaway: string;
  estimates: HighTicketBookEstimate[];
}

interface RawSignal {
  source: 'Apple Books' | 'OpenLibrary' | 'Hacker News';
  title: string;
  snippet: string;
  url: string;
  priceValue?: number;
  currency?: string;
  priceObserved?: string;
  ratingCount?: number;
  rating?: number;
  editionCount?: number;
  engagement?: string;
}

const DEFAULT_HIGH_VALUE_QUERIES: Record<string, string[]> = {
  fr: [
    'immobilier investissement patrimoine guide',
    'finance personnelle bourse gestion argent',
    'intelligence artificielle productivite entreprise',
    'sante naturelle sommeil nutrition guide pratique',
    'marketing vente negociation business',
  ],
  en: [
    'real estate investing wealth building workbook',
    'ai automation business playbook',
    'personal finance investing guide',
    'b2b sales negotiation handbook',
    'medical exam prep clinical handbook',
  ],
  es: [
    'finanzas personales inversion guia practica',
    'bienes raices patrimonio negocios',
    'inteligencia artificial productividad empresa',
    'marketing ventas negociacion libro',
  ],
  ar: [
    'الاستثمار العقاري التمويل الشخصي',
    'ريادة الأعمال التسويق المبيعات',
    'الذكاء الاصطناعي الإنتاجية',
  ],
};

function stripHtml(raw: string): string {
  return (raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 6500): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'BookStudioResearch/1.0' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function getLangBucket(language: string): {
  bucket: 'fr' | 'en' | 'es' | 'ar';
  country: string;
  currencyHint: string;
} {
  const l = (language || '').toLowerCase();
  if (l.startsWith('en') || l.includes('ang')) return { bucket: 'en', country: 'US', currencyHint: 'USD ($)' };
  if (l.startsWith('es') || l.includes('esp')) return { bucket: 'es', country: 'ES', currencyHint: 'EUR (€)' };
  if (l.startsWith('ar') || l.includes('arab') || l.includes('عرب')) return { bucket: 'ar', country: 'AE', currencyHint: 'USD ($)' };
  return { bucket: 'fr', country: 'FR', currencyHint: 'EUR (€)' };
}

function getPriceRangeBounds(range: HighTicketPriceRange): { min: number; max: number; label: string } {
  switch (range) {
    case '15_29':
      return { min: 15, max: 29, label: '15 – 29' };
    case '25_49':
      return { min: 25, max: 49, label: '25 – 49' };
    case '39_99':
      return { min: 39, max: 99, label: '39 – 99' };
    default:
      return { min: 15, max: 120, label: 'Tous prix élevés (15+)' };
  }
}

async function fetchAppleBooksSignals(term: string, country: string): Promise<RawSignal[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=ebook&country=${country}&limit=12`;
  const data = await fetchJsonWithTimeout(url);
  if (!Array.isArray(data?.results)) return [];

  return data.results
    .filter((item: any) => item && typeof item.trackViewUrl === 'string' && /^https?:\/\//i.test(item.trackViewUrl))
    .map((item: any) => {
      const priceVal = typeof item.price === 'number' ? item.price : undefined;
      const currency = typeof item.currency === 'string' ? item.currency : '';
      const priceObserved =
        item.formattedPrice ||
        (typeof priceVal === 'number'
          ? priceVal === 0
            ? 'Gratuit'
            : `${priceVal.toFixed(2)} ${currency}`.trim()
          : undefined);
      const ratingCount = typeof item.userRatingCount === 'number' ? item.userRatingCount : 0;
      const rating = typeof item.averageUserRating === 'number' ? item.averageUserRating : undefined;
      const engagement =
        rating !== undefined
          ? `Note ${rating.toFixed(1)}/5 (${ratingCount} avis)`
          : ratingCount > 0
          ? `${ratingCount} avis`
          : undefined;
      return {
        source: 'Apple Books' as const,
        title: `${item.trackName || 'E-book'} — ${item.artistName || 'Auteur'}`,
        snippet: stripHtml(item.description || '').slice(0, 220),
        url: item.trackViewUrl,
        priceValue: priceVal,
        currency,
        priceObserved,
        ratingCount,
        rating,
        engagement,
      };
    });
}

async function fetchOpenLibrarySignals(term: string): Promise<RawSignal[]> {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(term)}&limit=8`;
  const data = await fetchJsonWithTimeout(url);
  if (!Array.isArray(data?.docs)) return [];

  return data.docs
    .filter((doc: any) => doc && typeof doc.key === 'string')
    .map((doc: any) => {
      const authors = Array.isArray(doc.author_name)
        ? doc.author_name.slice(0, 2).join(', ')
        : 'Auteur non précisé';
      const editions = typeof doc.edition_count === 'number' ? doc.edition_count : 1;
      return {
        source: 'OpenLibrary' as const,
        title: `${doc.title || 'Ouvrage'} (${doc.first_publish_year || 's.d.'})`,
        snippet: `Par ${authors} • ${editions} édition(s)`,
        url: `https://openlibrary.org${doc.key}`,
        editionCount: editions,
        engagement: `${editions} édition${editions > 1 ? 's' : ''}`,
      };
    });
}

async function fetchHackerNewsSignals(term: string): Promise<RawSignal[]> {
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(`${term} book OR guide`)}&tags=story&hitsPerPage=6`;
  const data = await fetchJsonWithTimeout(url);
  if (!Array.isArray(data?.hits)) return [];

  return data.hits
    .filter((hit: any) => hit && (hit.url || hit.objectID))
    .map((hit: any) => {
      const hitUrl =
        typeof hit.url === 'string' && /^https?:\/\//i.test(hit.url)
          ? hit.url
          : `https://news.ycombinator.com/item?id=${hit.objectID}`;
      return {
        source: 'Hacker News' as const,
        title: stripHtml(hit.title || 'Discussion'),
        snippet: `${hit.points || 0} pts • ${hit.num_comments || 0} commentaires`,
        url: hitUrl,
        engagement: `${hit.points || 0} pts / ${hit.num_comments || 0} com.`,
      };
    });
}

export async function findHighTicketBookEstimates(
  ai: GoogleGenAI,
  options: {
    niche?: string;
    language?: string;
    priceRange?: HighTicketPriceRange;
  }
): Promise<HighTicketBookEstimatesReport> {
  const cleanNiche = String(options.niche || '').trim().slice(0, 180);
  const language = String(options.language || 'Français').trim();
  const priceRange: HighTicketPriceRange =
    options.priceRange === '15_29' ||
    options.priceRange === '25_49' ||
    options.priceRange === '39_99' ||
    options.priceRange === 'all_high'
      ? options.priceRange
      : 'all_high';

  const { bucket, country, currencyHint } = getLangBucket(language);
  const bounds = getPriceRangeBounds(priceRange);

  const searchTerms = cleanNiche
    ? [
        cleanNiche,
        `${cleanNiche} guide pratique`,
        `${cleanNiche} formation methode`,
      ]
    : DEFAULT_HIGH_VALUE_QUERIES[bucket].slice(0, 4);

  const tasks: Array<Promise<RawSignal[]>> = [];
  for (const term of searchTerms) {
    tasks.push(fetchAppleBooksSignals(term, country));
    tasks.push(fetchOpenLibrarySignals(term));
  }
  tasks.push(fetchHackerNewsSignals(cleanNiche || searchTerms[0]));

  const settled = await Promise.allSettled(tasks);
  const deduped = new Map<string, RawSignal>();
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    for (const sig of res.value) {
      if (!sig.url || deduped.has(sig.url)) continue;
      deduped.set(sig.url, sig);
    }
  }

  const allSignals = Array.from(deduped.values());
  const paidAppleBooks = allSignals
    .filter((s) => s.source === 'Apple Books' && typeof s.priceValue === 'number' && s.priceValue > 0)
    .sort((a, b) => {
      // Prioritize higher real prices combined with real rating count (velocity proxy)
      const scoreA = (a.priceValue || 0) * 1.4 + Math.min(50, (a.ratingCount || 0) * 0.6);
      const scoreB = (b.priceValue || 0) * 1.4 + Math.min(50, (b.ratingCount || 0) * 0.6);
      return scoreB - scoreA;
    });

  const openLibraryTop = allSignals
    .filter((s) => s.source === 'OpenLibrary')
    .sort((a, b) => (b.editionCount || 0) - (a.editionCount || 0))
    .slice(0, 10);

  const hnTop = allSignals.filter((s) => s.source === 'Hacker News').slice(0, 6);

  const curatedSignals = [
    ...paidAppleBooks.slice(0, 22),
    ...openLibraryTop,
    ...hnTop,
  ];

  const allowedEvidenceMap = new Map<string, RawSignal>();
  for (const s of allSignals) {
    allowedEvidenceMap.set(s.url, s);
  }

  const signalDigest = curatedSignals
    .map(
      (s, i) =>
        `[${i + 1}] (${s.source}) ${s.title}${s.priceObserved ? ` | Prix réel: ${s.priceObserved}` : ''}${s.engagement ? ` | ${s.engagement}` : ''} | URL: ${s.url}${s.snippet ? ` | ${s.snippet.slice(0, 130)}` : ''}`
    )
    .join('\n');

  const prompt = `Tu es un analyste de marché éditorial exigeant.
L'utilisateur demande expressément les MEILLEURES ESTIMATIONS de livres numériques qui peuvent se vendre CHER ET VITE sur le marché, en se basant UNIQUEMENT sur les signaux réels collectés ci-dessous.

PARAMÈTRES DEMANDÉS :
- Niche ciblée : ${cleanNiche || 'Multi-niches rentables (finance, business, immobilier, IA pratique, santé/bien-être, compétences pro)'}
- Langue / marché cible : ${language} (devise indicative : ${currencyHint})
- Fourchette de prix visée : ${bounds.label} ${currencyHint}

RÈGLES STRICTES D'HONNÊTETÉ (OBLIGATOIRE) :
1. N'invente JAMAIS de prix observé, de nombre de ventes, de note ou d'URL.
2. Pour chaque estimation, cite uniquement des URLs présentes EXACTEMENT dans la liste ci-dessous dans "evidenceUrls".
3. Distingue clairement les prix RÉELLEMENT observés (dans "observedMarketPrices") de la fourchette estimée recommandée (dans "estimatedPriceRange"). Si aucun livre payant n'est présent dans les signaux pour une sous-niche, indique-le honnêtement ("Peu de prix payants exposés — estimation basée sur le positionnement guide pratique").
4. Privilégie les livres résolvant un problème URGENT, mesurable ou professionnel (finance, business, carrière, compétence rentable, santé/sommeil structuré, guide actionnable) qui justifient un prix premium et un achat rapide.
5. Propose 5 estimations concrètes et distinctes (ou 4 si peu de signaux). Rédige tout en ${language}.
6. Utilise OBLIGATOIREMENT une échelle entière de 0 à 100 pour "profitabilityScore" et "demandScore" (ex: 78, 84, 91 — jamais sur 10).

SIGNAUX RÉELS COLLECTÉS (${allSignals.length} au total, ${paidAppleBooks.length} e-books payants Apple Books) :
${signalDigest || 'Aucun signal externe direct retourné pour cette requête.'}`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      marketTakeaway: { type: Type.STRING },
      estimates: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            niche: { type: Type.STRING },
            bookType: {
              type: Type.STRING,
              description:
                'formation | guide | professionnel | remede | entretien_physique | scolaire | motivation | philosophie | roman | conte | autre | expose',
            },
            targetAudience: { type: Type.STRING },
            estimatedPriceRange: { type: Type.STRING },
            observedMarketPrices: { type: Type.STRING },
            salesVelocity: {
              type: Type.STRING,
              description: 'TRES_RAPIDE | RAPIDE | REGULIERE',
            },
            profitabilityScore: {
              type: Type.NUMBER,
              description: 'Score entier de rentabilité sur une échelle de 0 à 100 (ex: 75, 84, 92)',
            },
            demandScore: {
              type: Type.NUMBER,
              description: 'Score entier de vitesse/niveau de demande sur une échelle de 0 à 100 (ex: 70, 82, 90)',
            },
            whyHighPrice: { type: Type.STRING },
            whyFastSelling: { type: Type.STRING },
            winningAngle: { type: Type.STRING },
            ideaPrompt: { type: Type.STRING },
            evidenceUrls: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            'title',
            'niche',
            'bookType',
            'targetAudience',
            'estimatedPriceRange',
            'observedMarketPrices',
            'salesVelocity',
            'profitabilityScore',
            'demandScore',
            'whyHighPrice',
            'whyFastSelling',
            'winningAngle',
            'ideaPrompt',
            'evidenceUrls',
          ],
        },
      },
    },
    required: ['marketTakeaway', 'estimates'],
  };

  const res = await callGeminiWithResilience(ai, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    config: {
      responseMimeType: 'application/json',
      responseSchema,
    },
    timeoutMs: 32000,
    maxRetriesPerModel: 2,
    contextTag: 'High-Ticket Book Estimator Gemini',
    preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
  });

  if (!res.text) {
    const errDetails: GeminiErrorDetails | undefined = res.lastError;
    const err = new Error(
      errDetails?.message || 'Impossible de générer les estimations pour le moment.'
    ) as Error & { statusCode?: number; reason?: string };
    err.statusCode = typeof errDetails?.statusCode === 'number' ? errDetails.statusCode : 502;
    err.reason = errDetails?.reason || 'error';
    throw err;
  }

  const parsed = safeParseLlmJson<any>(res.text);
  const allowedBookTypes = new Set<BookType>([
    'formation',
    'guide',
    'professionnel',
    'remede',
    'entretien_physique',
    'scolaire',
    'motivation',
    'philosophie',
    'roman',
    'conte',
    'autre',
    'expose',
  ]);
  const allowedVelocity = new Set<SalesVelocityLevel>(['TRES_RAPIDE', 'RAPIDE', 'REGULIERE']);

  const rawList: any[] = Array.isArray(parsed?.estimates) ? parsed.estimates.slice(0, 6) : [];
  const estimates: HighTicketBookEstimate[] = rawList.map((item, idx) => {
    const rawUrls: string[] = Array.isArray(item?.evidenceUrls) ? item.evidenceUrls : [];
    const verifiedEvidence: VerifiedMarketEvidence[] = [];
    const seenEvidence = new Set<string>();
    for (const u of rawUrls) {
      const cleanUrl = String(u || '').trim();
      if (!cleanUrl || seenEvidence.has(cleanUrl)) continue;
      const sig = allowedEvidenceMap.get(cleanUrl);
      if (sig) {
        seenEvidence.add(cleanUrl);
        verifiedEvidence.push({
          title: sig.title,
          source: sig.source,
          priceObserved: sig.priceObserved,
          engagement: sig.engagement,
          url: sig.url,
        });
      }
      if (verifiedEvidence.length >= 3) break;
    }

    const profScore = Math.max(0, Math.min(100, Math.round(Number(item?.profitabilityScore) || 70)));
    const demScore = Math.max(0, Math.min(100, Math.round(Number(item?.demandScore) || 68)));
    const velocity: SalesVelocityLevel = allowedVelocity.has(item?.salesVelocity)
      ? item.salesVelocity
      : demScore >= 78
      ? 'TRES_RAPIDE'
      : demScore >= 60
      ? 'RAPIDE'
      : 'REGULIERE';

    return {
      id: `est_${Date.now().toString(36)}_${idx}`,
      title: String(item?.title || 'Concept de livre rentable').trim(),
      niche: String(item?.niche || cleanNiche || 'Marché porteur').trim(),
      bookType: allowedBookTypes.has(item?.bookType) ? (item.bookType as BookType) : 'guide',
      visualStyle: 'realiste' as VisualStyle,
      targetAudience: String(item?.targetAudience || 'Lecteurs ciblés').trim(),
      estimatedPriceRange: String(item?.estimatedPriceRange || `${bounds.label} ${currencyHint}`).trim(),
      observedMarketPrices: String(
        item?.observedMarketPrices || 'Prix payants non précisés sur cette source'
      ).trim(),
      salesVelocity: velocity,
      profitabilityScore: profScore,
      demandScore: demScore,
      whyHighPrice: String(item?.whyHighPrice || '').trim(),
      whyFastSelling: String(item?.whyFastSelling || '').trim(),
      winningAngle: String(item?.winningAngle || '').trim(),
      ideaPrompt: String(item?.ideaPrompt || item?.winningAngle || item?.title || '').trim(),
      evidence: verifiedEvidence,
    };
  });

  // Sort best profitability + demand estimates first
  estimates.sort(
    (a, b) =>
      b.profitabilityScore * 0.55 +
      b.demandScore * 0.45 -
      (a.profitabilityScore * 0.55 + a.demandScore * 0.45)
  );

  return {
    nicheQuery: cleanNiche,
    language,
    priceRange,
    analyzedAt: new Date().toISOString(),
    modelUsed: res.modelUsed || 'gemini-3.5-flash-lite',
    signalsCount: allSignals.length,
    paidBooksObservedCount: paidAppleBooks.length,
    methodologyNote:
      'Estimations générées à la demande à partir des prix réels Apple Books, éditions OpenLibrary et discussions Hacker News — les volumes de ventes exacts ne sont pas publics et restent des estimations stratégiques.',
    marketTakeaway: String(parsed?.marketTakeaway || '').trim(),
    estimates,
  };
}
