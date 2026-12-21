import { GoogleGenAI, Type } from '@google/genai';
import { BookType, VisualStyle } from '../types/book';
import { callGeminiWithResilience, GeminiErrorDetails, safeParseLlmJson } from './geminiResilience';

export interface FreeSourceSignal {
  source:
    | 'Hacker News'
    | 'Reddit'
    | 'Apple Books'
    | 'OpenLibrary'
    | 'Wikipedia'
    | 'OpenAlex'
    | 'Serper.dev'
    | 'Tavily'
    | 'Product Hunt';
  title: string;
  snippet: string;
  url: string;
  priceObserved?: string;
  engagement?: string;
  authorOrDomain?: string;
}

export interface FreeSourceStatus {
  name: string;
  tier: '100% Gratuit (Sans clé)' | 'Gratuit avec clé optionnelle';
  active: boolean;
  itemsFound: number;
  note?: string;
}

export interface MarketCompetitorItem {
  name: string;
  priceObserved: string;
  positioning: string;
  source: string;
  url: string;
}

export interface CustomerComplaintItem {
  complaint: string;
  impact: string;
  source: string;
  url: string;
}

export interface FreeMarketValidationReport {
  query: string;
  language: string;
  analyzedAt: string;
  modelUsed: string;
  opportunityScore: number;
  riskScore: number;
  verdict: 'FORT_POTENTIEL' | 'OPPORTUNITE_A_DIFFERENCIER' | 'MARCHE_SATURE_PRUDENCE' | 'PIVOT_CONSEILLE';
  executiveSummary: string;
  pricingAnalysis: string;
  competitors: MarketCompetitorItem[];
  customerComplaints: CustomerComplaintItem[];
  opportunities: string[];
  risks: string[];
  differentiationPlan: string[];
  recommendedBookIdea: {
    title: string;
    idea: string;
    bookType: BookType;
    targetAudience: string;
    visualStyle: VisualStyle;
  };
  sourcesStatus: FreeSourceStatus[];
  rawSignalsCount: number;
  rawSignalsSample: FreeSourceSignal[];
}

function stripHtmlTags(html: string): string {
  return (html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 6500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function queryHackerNewsFree(query: string): Promise<{ signals: FreeSourceSignal[]; status: FreeSourceStatus }> {
  try {
    const [storyRes, painRes] = await Promise.allSettled([
      fetchWithTimeout(
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=10`
      ),
      fetchWithTimeout(
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(`${query} pricing OR alternative OR issue`)}&tags=(story,comment)&hitsPerPage=8`
      ),
    ]);

    const signals: FreeSourceSignal[] = [];
    const seen = new Set<string>();

    for (const res of [storyRes, painRes]) {
      if (res.status !== 'fulfilled' || !res.value.ok) continue;
      const data: any = await res.value.json();
      for (const hit of data?.hits || []) {
        const id = String(hit.objectID || '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const title = stripHtmlTags(hit.title || hit.story_title || 'Discussion Hacker News');
        const text = stripHtmlTags(hit.comment_text || hit.story_text || '').slice(0, 280);
        const url = hit.url || `https://news.ycombinator.com/item?id=${id}`;
        const priceMatch = `${title} ${text}`.match(/(?:\$|€|USD|EUR)\s?\d+(?:[.,]\d+)?(?:\s*\/\s*(?:mo|month|mois|yr|year|an))?/i);
        signals.push({
          source: 'Hacker News',
          title,
          snippet: text || `${hit.points || 0} points • ${hit.num_comments || 0} commentaires sur Hacker News`,
          url,
          priceObserved: priceMatch ? priceMatch[0] : undefined,
          engagement: `${hit.points || 0} pts / ${hit.num_comments || 0} com.`,
          authorOrDomain: hit.author || 'hn',
        });
      }
    }

    return {
      signals: signals.slice(0, 12),
      status: {
        name: 'Hacker News (Algolia API)',
        tier: '100% Gratuit (Sans clé)',
        active: true,
        itemsFound: signals.slice(0, 12).length,
      },
    };
  } catch (err: any) {
    return {
      signals: [],
      status: {
        name: 'Hacker News (Algolia API)',
        tier: '100% Gratuit (Sans clé)',
        active: false,
        itemsFound: 0,
        note: err?.message || 'Indisponible temporairement',
      },
    };
  }
}

async function queryRedditFree(query: string): Promise<{ signals: FreeSourceSignal[]; status: FreeSourceStatus }> {
  try {
    const res = await fetchWithTimeout(
      `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&sort=relevance&limit=10`,
      {
        headers: {
          'User-Agent': 'BookStudioMarketResearch/1.0 (free research client)',
          Accept: 'application/json',
        },
      },
      6500
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data: any = await res.json();
    const children = data?.data?.children || [];
    const signals: FreeSourceSignal[] = [];

    for (const child of children) {
      const post = child?.data;
      if (!post?.title) continue;
      const body = stripHtmlTags(post.selftext || '').slice(0, 260);
      const priceMatch = `${post.title} ${body}`.match(/(?:\$|€|USD|EUR)\s?\d+(?:[.,]\d+)?/i);
      signals.push({
        source: 'Reddit',
        title: stripHtmlTags(post.title),
        snippet: body || `r/${post.subreddit || 'reddit'} • ${post.score || 0} votes, ${post.num_comments || 0} commentaires`,
        url: post.permalink ? `https://www.reddit.com${post.permalink}` : 'https://www.reddit.com',
        priceObserved: priceMatch ? priceMatch[0] : undefined,
        engagement: `r/${post.subreddit || 'general'} (${post.num_comments || 0} com.)`,
      });
    }

    return {
      signals,
      status: {
        name: 'Reddit Search JSON',
        tier: '100% Gratuit (Sans clé)',
        active: true,
        itemsFound: signals.length,
      },
    };
  } catch (err: any) {
    return {
      signals: [],
      status: {
        name: 'Reddit Search JSON',
        tier: '100% Gratuit (Sans clé)',
        active: false,
        itemsFound: 0,
        note: err?.message || 'Limité temporairement',
      },
    };
  }
}

async function queryAppleBooksFree(query: string, language: string): Promise<{ signals: FreeSourceSignal[]; status: FreeSourceStatus }> {
  try {
    const country = /^en/i.test(language) ? 'US' : 'FR';
    const res = await fetchWithTimeout(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=ebook&country=${country}&limit=10`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const results = data?.results || [];
    const signals: FreeSourceSignal[] = results.map((item: any) => {
      const priceLabel =
        item.formattedPrice ||
        (typeof item.price === 'number' ? (item.price === 0 ? 'Gratuit' : `${item.price} ${item.currency || 'EUR'}`) : undefined);
      const ratingInfo =
        typeof item.averageUserRating === 'number'
          ? `Note ${item.averageUserRating}/5 (${item.userRatingCount || 0} avis)`
          : undefined;
      return {
        source: 'Apple Books' as const,
        title: `${item.trackName || 'E-book'} — ${item.artistName || 'Auteur'}`,
        snippet: stripHtmlTags(item.description || '').slice(0, 260) || 'Ouvrage commercial référencé sur Apple Books',
        url: item.trackViewUrl || 'https://books.apple.com',
        priceObserved: priceLabel,
        engagement: ratingInfo,
        authorOrDomain: item.artistName,
      };
    });

    return {
      signals,
      status: {
        name: 'Apple Books / iTunes API',
        tier: '100% Gratuit (Sans clé)',
        active: true,
        itemsFound: signals.length,
      },
    };
  } catch (err: any) {
    return {
      signals: [],
      status: {
        name: 'Apple Books / iTunes API',
        tier: '100% Gratuit (Sans clé)',
        active: false,
        itemsFound: 0,
        note: err?.message || 'Indisponible',
      },
    };
  }
}

async function queryOpenLibraryFree(query: string): Promise<{ signals: FreeSourceSignal[]; status: FreeSourceStatus }> {
  try {
    const res = await fetchWithTimeout(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=8`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const docs = data?.docs || [];
    const signals: FreeSourceSignal[] = docs.map((doc: any) => {
      const authors = Array.isArray(doc.author_name) ? doc.author_name.slice(0, 2).join(', ') : 'Auteur non précisé';
      const subjects = Array.isArray(doc.subject) ? doc.subject.slice(0, 4).join(', ') : '';
      return {
        source: 'OpenLibrary' as const,
        title: `${doc.title || 'Ouvrage'} (${doc.first_publish_year || 's.d.'})`,
        snippet: `Par ${authors}${doc.edition_count ? ` • ${doc.edition_count} édition(s)` : ''}${subjects ? ` • Thèmes : ${subjects}` : ''}`,
        url: doc.key ? `https://openlibrary.org${doc.key}` : 'https://openlibrary.org',
        engagement: doc.edition_count ? `${doc.edition_count} éditions` : undefined,
        authorOrDomain: authors,
      };
    });

    return {
      signals,
      status: {
        name: 'OpenLibrary Search API',
        tier: '100% Gratuit (Sans clé)',
        active: true,
        itemsFound: signals.length,
      },
    };
  } catch (err: any) {
    return {
      signals: [],
      status: {
        name: 'OpenLibrary Search API',
        tier: '100% Gratuit (Sans clé)',
        active: false,
        itemsFound: 0,
        note: err?.message || 'Indisponible',
      },
    };
  }
}

async function queryWikipediaFree(query: string, language: string): Promise<{ signals: FreeSourceSignal[]; status: FreeSourceStatus }> {
  try {
    const wikiLang = /^en/i.test(language) ? 'en' : /^es/i.test(language) ? 'es' : /^ar/i.test(language) ? 'ar' : 'fr';
    const res = await fetchWithTimeout(
      `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=&format=json&srlimit=6`,
      {
        headers: { 'User-Agent': 'BookStudioResearch/1.0' },
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const list = data?.query?.search || [];
    const signals: FreeSourceSignal[] = list.map((item: any) => ({
      source: 'Wikipedia' as const,
      title: item.title || 'Article Wikipedia',
      snippet: stripHtmlTags(item.snippet || ''),
      url: `https://${wikiLang}.wikipedia.org/?curid=${item.pageid}`,
    }));

    return {
      signals,
      status: {
        name: `Wikipedia API (${wikiLang.toUpperCase()})`,
        tier: '100% Gratuit (Sans clé)',
        active: true,
        itemsFound: signals.length,
      },
    };
  } catch (err: any) {
    return {
      signals: [],
      status: {
        name: 'Wikipedia API',
        tier: '100% Gratuit (Sans clé)',
        active: false,
        itemsFound: 0,
        note: err?.message || 'Indisponible',
      },
    };
  }
}

async function queryOpenAlexFree(query: string): Promise<{ signals: FreeSourceSignal[]; status: FreeSourceStatus }> {
  try {
    const res = await fetchWithTimeout(
      `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=6&sort=cited_by_count:desc`,
      {
        headers: { 'User-Agent': 'BookStudioResearch/1.0' },
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const works = data?.results || [];
    const signals: FreeSourceSignal[] = works.map((w: any) => {
      const authors = Array.isArray(w.authorships)
        ? w.authorships
            .slice(0, 2)
            .map((a: any) => a?.author?.display_name)
            .filter(Boolean)
            .join(', ')
        : '';
      const venue = w.primary_location?.source?.display_name || '';
      return {
        source: 'OpenAlex' as const,
        title: w.title || 'Publication scientifique',
        snippet: [
          w.publication_year ? `Année ${w.publication_year}` : '',
          authors ? `Auteurs : ${authors}` : '',
          venue ? `Source : ${venue}` : '',
          typeof w.cited_by_count === 'number' ? `${w.cited_by_count} citations` : '',
        ]
          .filter(Boolean)
          .join(' • '),
        url: w.doi || w.id || 'https://openalex.org',
        engagement: typeof w.cited_by_count === 'number' ? `${w.cited_by_count} citations` : undefined,
        authorOrDomain: authors || venue,
      };
    });

    return {
      signals,
      status: {
        name: 'OpenAlex (Publications scientifiques)',
        tier: '100% Gratuit (Sans clé)',
        active: true,
        itemsFound: signals.length,
      },
    };
  } catch (err: any) {
    return {
      signals: [],
      status: {
        name: 'OpenAlex (Publications scientifiques)',
        tier: '100% Gratuit (Sans clé)',
        active: false,
        itemsFound: 0,
        note: err?.message || 'Indisponible',
      },
    };
  }
}

async function queryOptionalSerperFreeTier(query: string): Promise<{ signals: FreeSourceSignal[]; status: FreeSourceStatus } | null> {
  const key = process.env.SERPER_API_KEY?.trim();
  if (!key) return null;
  try {
    const res = await fetchWithTimeout('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: `${query} prix avis concurrents`, num: 8 }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const signals: FreeSourceSignal[] = (data?.organic || []).map((item: any) => {
      const priceMatch = `${item.title || ''} ${item.snippet || ''}`.match(/(?:\$|€|USD|EUR)\s?\d+(?:[.,]\d+)?/i);
      return {
        source: 'Serper.dev' as const,
        title: item.title || 'Résultat Google',
        snippet: item.snippet || '',
        url: item.link || '',
        priceObserved: priceMatch ? priceMatch[0] : undefined,
      };
    });
    return {
      signals,
      status: {
        name: 'Serper.dev (2 500 recherches gratuites)',
        tier: 'Gratuit avec clé optionnelle',
        active: true,
        itemsFound: signals.length,
      },
    };
  } catch (err: any) {
    return {
      signals: [],
      status: {
        name: 'Serper.dev (2 500 recherches gratuites)',
        tier: 'Gratuit avec clé optionnelle',
        active: false,
        itemsFound: 0,
        note: err?.message || 'Erreur requête Serper',
      },
    };
  }
}

async function queryOptionalTavilyFreeTier(query: string): Promise<{ signals: FreeSourceSignal[]; status: FreeSourceStatus } | null> {
  const key = process.env.TAVILY_API_KEY?.trim();
  if (!key) return null;
  try {
    const res = await fetchWithTimeout('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: key,
        query: `${query} pricing competitors customer complaints reviews`,
        search_depth: 'basic',
        max_results: 6,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const signals: FreeSourceSignal[] = (data?.results || []).map((item: any) => ({
      source: 'Tavily' as const,
      title: item.title || 'Résultat Tavily',
      snippet: String(item.content || '').slice(0, 280),
      url: item.url || '',
    }));
    return {
      signals,
      status: {
        name: 'Tavily (1 000 crédits gratuits/mois)',
        tier: 'Gratuit avec clé optionnelle',
        active: true,
        itemsFound: signals.length,
      },
    };
  } catch (err: any) {
    return {
      signals: [],
      status: {
        name: 'Tavily (1 000 crédits gratuits/mois)',
        tier: 'Gratuit avec clé optionnelle',
        active: false,
        itemsFound: 0,
        note: err?.message || 'Erreur requête Tavily',
      },
    };
  }
}

async function queryOptionalProductHuntFree(query: string): Promise<{ signals: FreeSourceSignal[]; status: FreeSourceStatus } | null> {
  const token = process.env.PRODUCTHUNT_TOKEN?.trim();
  if (!token) return null;
  try {
    const gql = `query SearchPosts($q: String!) {
      posts(first: 6, order: VOTES, postedAfter: "2022-01-01T00:00:00Z") {
        edges { node { name tagline url votesCount commentsCount } }
      }
    }`;
    const res = await fetchWithTimeout('https://api.producthunt.com/v2/api/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: gql, variables: { q: query } }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const words = query.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
    const edges = data?.data?.posts?.edges || [];
    const signals: FreeSourceSignal[] = edges
      .map((e: any) => e?.node)
      .filter(Boolean)
      .filter((n: any) => {
        const hay = `${n.name || ''} ${n.tagline || ''}`.toLowerCase();
        return words.length === 0 || words.some((w) => hay.includes(w));
      })
      .map((n: any) => ({
        source: 'Product Hunt' as const,
        title: n.name || 'Produit Product Hunt',
        snippet: n.tagline || '',
        url: n.url || 'https://www.producthunt.com',
        engagement: `${n.votesCount || 0} votes • ${n.commentsCount || 0} com.`,
      }));
    return {
      signals,
      status: {
        name: 'Product Hunt API',
        tier: 'Gratuit avec clé optionnelle',
        active: true,
        itemsFound: signals.length,
      },
    };
  } catch (err: any) {
    return {
      signals: [],
      status: {
        name: 'Product Hunt API',
        tier: 'Gratuit avec clé optionnelle',
        active: false,
        itemsFound: 0,
        note: err?.message || 'Erreur Product Hunt',
      },
    };
  }
}

export async function collectFreeRealPublicSignals(
  query: string,
  language = 'Français'
): Promise<{ signals: FreeSourceSignal[]; sourcesStatus: FreeSourceStatus[] }> {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery) {
    return { signals: [], sourcesStatus: [] };
  }

  const tasks = [
    queryHackerNewsFree(cleanQuery),
    queryAppleBooksFree(cleanQuery, language),
    queryOpenLibraryFree(cleanQuery),
    queryWikipediaFree(cleanQuery, language),
    queryOpenAlexFree(cleanQuery),
    queryRedditFree(cleanQuery),
    queryOptionalSerperFreeTier(cleanQuery),
    queryOptionalTavilyFreeTier(cleanQuery),
    queryOptionalProductHuntFree(cleanQuery),
  ];

  const settled = await Promise.allSettled(tasks);
  const signals: FreeSourceSignal[] = [];
  const sourcesStatus: FreeSourceStatus[] = [];

  for (const item of settled) {
    if (item.status === 'fulfilled' && item.value) {
      signals.push(...item.value.signals);
      sourcesStatus.push(item.value.status);
    }
  }

  return { signals, sourcesStatus };
}

export async function analyzeMarketOpportunityFree(
  ai: GoogleGenAI,
  query: string,
  language = 'Français'
): Promise<FreeMarketValidationReport> {
  const cleanQuery = (query || '').trim();
  if (cleanQuery.length < 3) {
    const err = new Error('Veuillez saisir un sujet, un produit ou une niche de marché (minimum 3 caractères).') as Error & {
      statusCode?: number;
      reason?: string;
    };
    err.statusCode = 400;
    err.reason = 'validation_error';
    throw err;
  }

  const { signals, sourcesStatus } = await collectFreeRealPublicSignals(cleanQuery, language);

  const formattedSignals =
    signals.length > 0
      ? signals
          .slice(0, 38)
          .map(
            (s, i) =>
              `[${i + 1}] Source: ${s.source} | Titre: ${s.title}${s.priceObserved ? ` | Prix observé: ${s.priceObserved}` : ''}${s.engagement ? ` | Signal: ${s.engagement}` : ''}\n    Détail: ${s.snippet}\n    URL: ${s.url}`
          )
          .join('\n')
      : 'Aucun résultat direct retourné sur ces mots-clés exacts par les API publiques gratuites (signale une niche potentiellement peu saturée ou à reformuler).';

  const prompt = `Tu es un analyste stratégique senior en validation de marché, édition numérique et positionnement concurrentiel.
Voici les DONNÉES RÉELLES RÉCUPÉRÉES EN DIRECT via des API 100 % gratuites (Hacker News, Apple Books, OpenLibrary, Reddit, Wikipedia, OpenAlex${process.env.SERPER_API_KEY ? ', Serper.dev' : ''}${process.env.TAVILY_API_KEY ? ', Tavily' : ''}${process.env.PRODUCTHUNT_TOKEN ? ', Product Hunt' : ''}) pour l'idée / niche suivante :

SUJET / MARCHÉ ANALYSÉ : « ${cleanQuery} »
LANGUE DE RÉPONSE OBLIGATOIRE : ${language}

SIGNAUX RÉELS COLLECTÉS (${signals.length} éléments) :
${formattedSignals}

RÈGLES D'HONNÊTETÉ ABSOLUE :
1. N'INVENTE JAMAIS un concurrent, un prix, une URL ou une plainte qui ne figure pas dans les signaux réels ci-dessus (si un prix n'apparaît pas dans les signaux pour un concurrent, écris honnêtement « Prix non communiqué / gratuit sur source publique »).
2. Calcule un score réaliste d'opportunité (0 à 100) et un score de risque (0 à 100) en tenant compte :
   - du nombre réel de concurrents trouvés et de leur niveau de notes/éditions,
   - des prix réellement observés sur Apple Books / discussions,
   - des plaintes, manques ou difficultés réels exprimés par les utilisateurs.
3. Propose un angle concret d'e-book ou de guide pratique à forte valeur différenciante pour transformer ces manques en avantage commercial.`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      opportunityScore: { type: Type.INTEGER },
      riskScore: { type: Type.INTEGER },
      verdict: {
        type: Type.STRING,
        description: 'FORT_POTENTIEL | OPPORTUNITE_A_DIFFERENCIER | MARCHE_SATURE_PRUDENCE | PIVOT_CONSEILLE',
      },
      executiveSummary: { type: Type.STRING },
      pricingAnalysis: { type: Type.STRING },
      competitors: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            priceObserved: { type: Type.STRING },
            positioning: { type: Type.STRING },
            source: { type: Type.STRING },
            url: { type: Type.STRING },
          },
          required: ['name', 'priceObserved', 'positioning', 'source', 'url'],
        },
      },
      customerComplaints: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            complaint: { type: Type.STRING },
            impact: { type: Type.STRING },
            source: { type: Type.STRING },
            url: { type: Type.STRING },
          },
          required: ['complaint', 'impact', 'source', 'url'],
        },
      },
      opportunities: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      risks: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      differentiationPlan: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      recommendedBookIdea: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          idea: { type: Type.STRING },
          bookType: {
            type: Type.STRING,
            description: 'formation | guide | professionnel | remede | entretien_physique | scolaire | motivation | philosophie | roman | conte | autre | expose',
          },
          targetAudience: { type: Type.STRING },
          visualStyle: {
            type: Type.STRING,
            description: 'realiste',
          },
        },
        required: ['title', 'idea', 'bookType', 'targetAudience', 'visualStyle'],
      },
    },
    required: [
      'opportunityScore',
      'riskScore',
      'verdict',
      'executiveSummary',
      'pricingAnalysis',
      'competitors',
      'customerComplaints',
      'opportunities',
      'risks',
      'differentiationPlan',
      'recommendedBookIdea',
    ],
  };

  const res = await callGeminiWithResilience(ai, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    config: {
      responseMimeType: 'application/json',
      responseSchema,
    },
    timeoutMs: 30000,
    maxRetriesPerModel: 2,
    contextTag: 'Free Market Intel Gemini',
    preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
  });

  if (!res.text) {
    const errDetails: GeminiErrorDetails | undefined = res.lastError;
    const err = new Error(
      errDetails?.message || 'Impossible de synthétiser les données marché avec Gemini pour le moment.'
    ) as Error & { statusCode?: number; reason?: string };
    err.statusCode = typeof errDetails?.statusCode === 'number' ? errDetails.statusCode : 502;
    err.reason = errDetails?.reason || 'error';
    throw err;
  }

  const parsed = safeParseLlmJson<any>(res.text);
  const allowedVerdicts = new Set([
    'FORT_POTENTIEL',
    'OPPORTUNITE_A_DIFFERENCIER',
    'MARCHE_SATURE_PRUDENCE',
    'PIVOT_CONSEILLE',
  ]);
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
  const oppScore = Math.max(0, Math.min(100, Math.round(Number(parsed.opportunityScore) || 65)));
  const rskScore = Math.max(0, Math.min(100, Math.round(Number(parsed.riskScore) || 35)));
  const verdict = allowedVerdicts.has(parsed.verdict)
    ? parsed.verdict
    : oppScore >= 72
    ? 'FORT_POTENTIEL'
    : oppScore >= 50
    ? 'OPPORTUNITE_A_DIFFERENCIER'
    : 'MARCHE_SATURE_PRUDENCE';

  const recBookType = allowedBookTypes.has(parsed.recommendedBookIdea?.bookType)
    ? (parsed.recommendedBookIdea.bookType as BookType)
    : 'guide';
  const recVisualStyle: VisualStyle = 'realiste';

  return {
    query: cleanQuery,
    language,
    analyzedAt: new Date().toISOString(),
    modelUsed: res.modelUsed || 'gemini-3.5-flash-lite',
    opportunityScore: oppScore,
    riskScore: rskScore,
    verdict,
    executiveSummary: String(parsed.executiveSummary || ''),
    pricingAnalysis: String(parsed.pricingAnalysis || ''),
    competitors: Array.isArray(parsed.competitors) ? parsed.competitors.slice(0, 10) : [],
    customerComplaints: Array.isArray(parsed.customerComplaints) ? parsed.customerComplaints.slice(0, 8) : [],
    opportunities: Array.isArray(parsed.opportunities) ? parsed.opportunities.slice(0, 6) : [],
    risks: Array.isArray(parsed.risks) ? parsed.risks.slice(0, 6) : [],
    differentiationPlan: Array.isArray(parsed.differentiationPlan) ? parsed.differentiationPlan.slice(0, 6) : [],
    recommendedBookIdea: {
      title: String(parsed.recommendedBookIdea?.title || cleanQuery),
      idea: String(parsed.recommendedBookIdea?.idea || cleanQuery),
      bookType: recBookType,
      targetAudience: String(parsed.recommendedBookIdea?.targetAudience || 'Lecteurs ciblés'),
      visualStyle: recVisualStyle,
    },
    sourcesStatus,
    rawSignalsCount: signals.length,
    rawSignalsSample: signals.slice(0, 18),
  };
}
