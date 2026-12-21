import { GoogleGenAI } from '@google/genai';
import { BookSpecification, CoverArtBrief } from '../types/book';
import { callGeminiWithResilience, safeParseLlmJson } from './geminiResilience';

const HEX_COLOR_LABELS: Record<string, string> = {
  '#0F172A': 'deep midnight navy blue',
  '#1E3A8A': 'imperial royal blue',
  '#065F46': 'rich emerald forest green',
  '#581C87': 'deep imperial purple plum',
  '#7F1D1D': 'prestigious burgundy crimson',
  '#92400E': 'warm antique amber gold',
  '#115E59': 'deep ocean teal',
  '#1E293B': 'sleek slate charcoal',
};

function describeCoverColor(coverColor?: string): string | null {
  if (!coverColor || !coverColor.trim()) return null;
  const upper = coverColor.trim().toUpperCase();
  const label = HEX_COLOR_LABELS[upper];
  return label
    ? `Dominant primary cover color tone: ${label} (${upper})`
    : `Dominant primary cover color theme matching hex ${upper}`;
}

function withUserCoverColor(brief: CoverArtBrief, coverColor?: string): CoverArtBrief {
  const colorDesc = describeCoverColor(coverColor);
  if (!colorDesc || !coverColor) return brief;
  const normalizedHex = coverColor.trim();
  const filteredPalette = (brief.palette_dominante || []).filter(
    (c) => c.toLowerCase() !== normalizedHex.toLowerCase()
  );
  return {
    ...brief,
    image_prompt: `${colorDesc}. ${brief.image_prompt}`,
    palette_dominante: [normalizedHex, ...filteredPalette].slice(0, 4),
  };
}

/**
 * Procedural artistic director brief builder.
 * Guarantees domain-compliant art direction even during quota spikes or offline operation.
 */
export function buildProceduralCoverBrief(
  spec: BookSpecification,
  title: string,
  subtitle: string,
  visualStyle: string,
  coverColor?: string
): CoverArtBrief {
  const cleanTitle = title || spec.exactSubject || 'Livre ALIAS';
  const combinedTopic = `${cleanTitle} ${subtitle || ''} ${spec.exactSubject || ''}`;
  const category = spec.bookCategory;
  const isReligious =
    category === 'religious_hadith' ||
    /islam|hadith|hadîth|proph[èe]te|coran|coranique|chr[ée]t|juda[ïi]|bible|th[ée]olog/i.test(
      combinedTopic
    );
  const isRemedyOrHealth =
    /rem[èe]de|plante|phytoth[ée]rapie|herborist|tisane|infusion|miel|gingembre|sant[ée]|soin|naturel|m[ée]decin|pharmac|nutrition|vitamine|gu[ée]rir/i.test(
      combinedTopic
    );
  const isCulinary =
    /cuisine|recette|gastronomie|p[âa]tisserie|plat|chef|repas|caf[ée]|th[ée]|jus|smoothie/i.test(
      combinedTopic
    );
  const isAcademicStem =
    category === 'academic_stem' ||
    /physique|chimie|math[ée]matique|biologie|scolaire|cours|exercice|programmation|informatique|code|algorithm|ia\b/i.test(
      combinedTopic
    );
  const isHistoricalRealPersons =
    category === 'history_humanities' ||
    /r[ée]volution|1789|napol[ée]on|louis\s+xvi|empire|c[ée]sar|churchill|histoire/i.test(
      combinedTopic
    );
  const isPracticalBusiness =
    category === 'practical_business' ||
    spec.isSocialViral ||
    /tiktok|business|marketing|guide|finance|productivit[ée]|accroche|freelance|vente|entreprise/i.test(
      combinedTopic
    );
  const isFable =
    category === 'children_tale' ||
    /conte|fable|animaux|chien\s+et.*âne/i.test(combinedTopic);

  // 1. Religious domain: STRICT NON-FIGURATIVE RULE
  if (isReligious) {
    return withUserCoverColor(
      {
        image_prompt:
          'Open antique illuminated leather manuscript resting on a carved dark walnut wooden rehal stand, golden geometric arabesque archways, warm dawn sunlight streaming through a carved mashrabiya lattice window, brass oil lantern, non-figurative sacred architecture, sharp focus.',
        negative_prompt:
          'text, words, letters, typography, title, logo, watermark, human face, human figure, prophetic character, living creature, distorted hands, blurry, signature',
        style_visuel: visualStyle || 'realiste',
        palette_dominante: ['#0B1528', '#D4AF37', '#1E3A5F'],
        zone_libre_pour_titre: 'haut',
        contient_personnes_reelles_identifiables: false,
        contient_figures_religieuses: false,
      },
      coverColor
    );
  }

  const isPhysicalFitness =
    category === 'physical_fitness' ||
    /entretien\s+physique|musculation|cardio|mobilit[ée]|callisth[ée]nie|remise\s+en\s+forme|entra[îi]nement\s+sportif|kettlebell/i.test(
      combinedTopic
    );

  // 2. Physical Fitness, Strength & Mobility
  if (isPhysicalFitness) {
    return withUserCoverColor(
      {
        image_prompt: `Clean minimalist athletic training studio bathed in crisp morning sunlight, matte cast-iron kettlebells, wooden gymnastic rings, cork yoga mat and stainless water bottle on warm oak floor directly evoking ${cleanTitle}, sharp 35mm realism.`,
        negative_prompt:
          'text, words, letters, title, logo, watermark, distorted hands, steroids, cluttered gym ads, cartoon, blurry',
        style_visuel: visualStyle || 'realiste',
        palette_dominante: ['#0F172A', '#10B981', '#F59E0B'],
        zone_libre_pour_titre: 'haut',
        contient_personnes_reelles_identifiables: false,
        contient_figures_religieuses: false,
      },
      coverColor
    );
  }

  const isTrainingFormation =
    category === 'training_course' ||
    /\bformation\b|atelier\s+pratique|e-?learning|parcours\s+d['’]apprentissage/i.test(combinedTopic);

  // 2a-bis. Professional Training & Mastery Courses
  if (isTrainingFormation) {
    return withUserCoverColor(
      {
        image_prompt: `Clean modern craft and learning studio desk bathed in warm natural side light, open leather-bound workbook, brass drafting compass, precision tools and tactile materials arranged thoughtfully on solid walnut table evoking ${cleanTitle}, sharp 35mm DSLR photography, uncluttered top area.`,
        negative_prompt:
          'text, words, letters, title, logo, watermark, distorted hands, cartoon, 3D render, neon glow, blurry',
        style_visuel: visualStyle || 'realiste',
        palette_dominante: ['#1E1B4B', '#3B82F6', '#F59E0B'],
        zone_libre_pour_titre: 'haut',
        contient_personnes_reelles_identifiables: false,
        contient_figures_religieuses: false,
      },
      coverColor
    );
  }

  // 2b. Natural Remedies, Herbs, Health
  if (isRemedyOrHealth) {
    return withUserCoverColor(
      {
        image_prompt: `Fresh botanical medicinal herbs, glass jar of raw golden honey, sliced ginger root, stone mortar and pestle, dried chamomile blossoms and amber dropper bottles arranged neatly on weathered oak table, soft morning window light, sharp macro photography for ${cleanTitle}.`,
        negative_prompt:
          'text, words, letters, title, logo, watermark, pills with labels, distorted hands, blurry, synthetic neon, plastic',
        style_visuel: visualStyle || 'realiste',
        palette_dominante: ['#065F46', '#D97706', '#FEF3C7'],
        zone_libre_pour_titre: 'haut',
        contient_personnes_reelles_identifiables: false,
        contient_figures_religieuses: false,
      },
      coverColor
    );
  }

  // 3. Culinary & Gastronomy
  if (isCulinary) {
    return withUserCoverColor(
      {
        image_prompt: `Artisanal ceramic bowls with fresh aromatic spices, ripe vibrant ingredients, wooden cutting board, copper saucepan with rising steam in warm sunlit rustic kitchen, natural editorial food photography evoking ${cleanTitle}, crisp sharp focus.`,
        negative_prompt:
          'text, words, letters, title, logo, watermark, blurry, distorted utensils, burnt food',
        style_visuel: visualStyle || 'realiste',
        palette_dominante: ['#92400E', '#B91C1C', '#FDE68A'],
        zone_libre_pour_titre: 'haut',
        contient_personnes_reelles_identifiables: false,
        contient_figures_religieuses: false,
      },
      coverColor
    );
  }

  // 4. Real identifiable persons / Historical: ANONYMOUS SILHOUETTES & PERIOD SYMBOLS
  if (isHistoricalRealPersons) {
    return withUserCoverColor(
      {
        image_prompt:
          '18th century stone Parisian courtyard at dusk, antique parchment scroll with red wax seal, brass compass and feather quill on dark oak desk beside arched window, dramatic chiaroscuro candlelight, zero visible faces, sharp historical realism.',
        negative_prompt:
          'text, words, typography, title, logo, watermark, modern objects, photograph of recognizable celebrity, distorted faces, signature, drawing, painting, cartoon, 3d render, cgi',
        style_visuel: 'realiste',
        palette_dominante: ['#1A1423', '#8B0000', '#D4AF37'],
        zone_libre_pour_titre: 'haut',
        contient_personnes_reelles_identifiables: false,
        contient_figures_religieuses: false,
      },
      coverColor
    );
  }

  // 5. Academic STEM / Science / School
  if (isAcademicStem) {
    return withUserCoverColor(
      {
        image_prompt: `Clean physics optics prism refracting light beam, brass microscope, glass Erlenmeyer flasks and geometric wooden solids arranged on dark slate laboratory bench, calm crisp daylight photography directly evoking ${cleanTitle}.`,
        negative_prompt:
          'text, letters, illegible numbers, watermark, blurry, cluttered desk, cartoon',
        style_visuel: visualStyle || 'realiste',
        palette_dominante: ['#0F172A', '#2563EB', '#38BDF8'],
        zone_libre_pour_titre: 'haut',
        contient_personnes_reelles_identifiables: false,
        contient_figures_religieuses: false,
      },
      coverColor
    );
  }

  // 6. Practical / Business / Social viral: REALISTIC EDITORIAL ARTWORK
  if (isPracticalBusiness) {
    return withUserCoverColor(
      {
        image_prompt: `Crisp architectural glass building facade at golden sunrise, clean walnut desk with brass compass, leather planner and warm directional daylight evoking ${cleanTitle}, sharp 35mm realism, uncluttered top framing.`,
        negative_prompt:
          'text, title, font, letters, typography, watermark, human faces, ugly, cluttered, cartoon, fantasy, noisy, bad render',
        style_visuel: visualStyle || 'realiste',
        palette_dominante: ['#0A0F1D', '#6366F1', '#10B981'],
        zone_libre_pour_titre: 'haut',
        contient_personnes_reelles_identifiables: false,
        contient_figures_religieuses: false,
      },
      coverColor
    );
  }

  // 7. Children fable / Animals (still ultra-realistic photography per user requirement)
  if (isFable) {
    return withUserCoverColor(
      {
        image_prompt: `Ultra-realistic real-life 35mm DSLR photograph of a sunlit country cobblestone path winding past an ancient olive tree and rustic stone cottage at golden hour, warm natural light directly evoking ${cleanTitle}, calm clear upper sky, zero drawing.`,
        negative_prompt:
          'text, words, typography, title, watermark, creepy, scary, deformed anatomy, drawing, illustration, painting, watercolor, cartoon, 3d render, cgi',
        style_visuel: 'realiste',
        palette_dominante: ['#1E293B', '#F59E0B', '#3B82F6'],
        zone_libre_pour_titre: 'haut',
        contient_personnes_reelles_identifiables: false,
        contient_figures_religieuses: false,
      },
      coverColor
    );
  }

  // 8. General / Fiction / Other fallback: concrete evocative imagery tied to the subject
  return withUserCoverColor(
    {
      image_prompt: `Cinematic real-world atmosphere directly representing ${cleanTitle}: ${spec.exactSubject || cleanTitle}, dramatic golden hour sunlight, rich authentic foreground textures, uncluttered calm upper sky, crisp 35mm visual depth.`,
      negative_prompt:
        'text, words, letters, title, font, typography, watermark, signature, ugly, deformed, blurry',
      style_visuel: visualStyle || 'realiste',
      palette_dominante: ['#0F172A', '#38BDF8', '#F1F5F9'],
      zone_libre_pour_titre: 'haut',
      contient_personnes_reelles_identifiables: false,
      contient_figures_religieuses: false,
    },
    coverColor
  );
}

/**
 * Step 0.6: Cover Artistic Director Brief Generator.
 * Consumes the Step 0 specification and generates a rigorous CoverArtBrief.
 * Enforces domain constraints:
 * - Religious: strictly non-figurative (no human figures, no prophetic faces).
 * - Real/Historical persons: anonymous silhouette / period symbols, no portrait of real faces.
 * - Fiction: creative freedom.
 */
export async function generateCoverArtBrief(
  ai: GoogleGenAI | null,
  spec: BookSpecification,
  title: string,
  subtitle: string,
  visualStyle: string,
  coverColor?: string
): Promise<CoverArtBrief> {
  const fallbackBrief = buildProceduralCoverBrief(spec, title, subtitle, visualStyle, coverColor);

  if (!ai) {
    return fallbackBrief;
  }

  const colorInstruction = describeCoverColor(coverColor);
  const ficheJsonEtape0 = JSON.stringify(
    {
      titre: title || spec.exactSubject,
      sous_titre: subtitle,
      genre: spec.bookCategory,
      style: visualStyle || 'realiste',
      couleur_dominante_choisie: coverColor || undefined,
      public_cible: spec.targetAudience,
      necessite_sources_verifiees: !!spec.necessiteSourcesVerifiees,
      sujet_exact: spec.exactSubject,
    },
    null,
    2
  );

  const prompt = `Tu es directeur artistique pour une maison d'édition numérique. À partir de cette fiche livre :
${ficheJsonEtape0}

Génère un brief de couverture en JSON :

{
  "image_prompt": "Description CONCRÈTE en ANGLAIS (24 à 36 mots MAXIMUM). Décris UNIQUEMENT des objets physiques réels, décors, ingrédients, outils ou paysages directement liés au sujet exact du livre, placés dès les 12 premiers mots, avec lumière et cadrage. INTERDIT d'écrire 'book', 'cover', 'illustration', 'abstract symbols', 'background for', 'editorial design', ni aucun texte ou lettre.",
  "negative_prompt": "ce qu'il faut éviter (texte, logos, watermark, visages déformés, flou, etc.)",
  "style_visuel": "doit correspondre au style du livre (${visualStyle || 'realiste'})",
  "palette_dominante": ["couleur1", "couleur2", "couleur3"],
  "zone_libre_pour_titre": "haut",
  "contient_personnes_reelles_identifiables": false,
  "contient_figures_religieuses": false
}

RÈGLES STRICTES selon le domaine :
1. Si "necessite_sources_verifiees" = true ET le sujet est religieux (islam, christianisme, judaïsme...) : "contient_figures_religieuses" doit être impérativement false et l'image NON figurative — calligraphie, motifs géométriques/arabesques, paysage, livre ancien ouvert sur lutrin, lumière, architecture sacrée. Ne jamais représenter de personnage humain identifiable.
2. Si le livre évoque des personnes réelles, nommées et identifiables (historiques ou contemporaines) : NE PAS décrire de portrait reconnaissable d'une personne précise. Utilise plutôt une silhouette anonyme de dos, une époque suggérée par les objets et le décor, jamais un visage précis. "contient_personnes_reelles_identifiables" doit être false.
3. Si c'est un guide pratique, remède, cuisine, science ou business : décris les vrais objets concrets du sujet (plantes médicinales, miel et mortier ; ustensiles et plats ; instruments scientifiques ; environnement professionnel réel), JAMAIS d'icônes abstraites ni de texte.
${colorInstruction ? `4. Couleur principale exigée par l'auteur : intègre impérativement cette ambiance chromatique dans image_prompt et en première position de palette_dominante : ${colorInstruction}.` : ''}

Réponds UNIQUEMENT avec le bloc JSON valide, sans texte additionnel ni balises superflues.`;

  try {
    const result = await callGeminiWithResilience(ai, {
      contents: prompt,
      config: {
        systemInstruction:
          'Tu es un directeur artistique chevronné de renommée mondiale. Tu conçois des visuels concrets, ultra-fidèles au sujet du livre, respectant scrupuleusement les interdits iconographiques religieux.',
      },
      timeoutMs: 4500,
      totalBudgetMs: 5000,
      maxRetriesPerModel: 1,
      preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
      contextTag: 'Cover Art Director',
      tripCircuitBreaker: false,
    });

    const rawText = result.text || '';
    if (!rawText.trim()) {
      return fallbackBrief;
    }
    const parsed = safeParseLlmJson<any>(rawText);

    // Validate and sanitize the output
    const isReligiousTopic =
      spec.bookCategory === 'religious_hadith' ||
      /islam|hadith|hadîth|proph[èe]te|coran|coranique|chr[ée]t|juda[ïi]|bible/i.test(
        `${title} ${spec.exactSubject}`
      );

    const isHistoricalTopic =
      spec.bookCategory === 'history_humanities' ||
      /r[ée]volution|1789|napol[ée]on|louis\s+xvi|empire|histoire/i.test(
        `${title} ${spec.exactSubject}`
      );

    // Enforce Rule 1
    const contientFiguresReligieuses = isReligiousTopic
      ? false
      : !!parsed.contient_figures_religieuses;

    // Enforce Rule 2
    const contientPersonnesReelles = isHistoricalTopic
      ? false
      : !!parsed.contient_personnes_reelles_identifiables;

    let imagePrompt = parsed.image_prompt || fallbackBrief.image_prompt;
    if (isReligiousTopic) {
      // Clean any accidental mention of human characters
      imagePrompt = imagePrompt
        .replace(/\b(woman|man|face|portrait|person|human|girl|boy|prophet)\b/gi, 'sacred illumination')
        .concat(', non-figurative art, intricate sacred calligraphy, sacred architecture, divine light, no human faces');
    }

    const negativePrompt = (parsed.negative_prompt || '')
      .concat(', text, typography, letters, title, watermark, logo, blurry, bad anatomy')
      .trim();

    const zoneLibre: 'haut' | 'bas' | 'centre' =
      parsed.zone_libre_pour_titre === 'bas' || parsed.zone_libre_pour_titre === 'centre'
        ? parsed.zone_libre_pour_titre
        : 'haut';

    const baseBrief: CoverArtBrief = {
      image_prompt: imagePrompt,
      negative_prompt: negativePrompt,
      style_visuel: parsed.style_visuel || visualStyle || fallbackBrief.style_visuel,
      palette_dominante: Array.isArray(parsed.palette_dominante) && parsed.palette_dominante.length > 0
        ? parsed.palette_dominante
        : fallbackBrief.palette_dominante,
      zone_libre_pour_titre: zoneLibre,
      contient_personnes_reelles_identifiables: contientPersonnesReelles,
      contient_figures_religieuses: contientFiguresReligieuses,
    };

    return withUserCoverColor(baseBrief, coverColor);
  } catch (err) {
    console.warn('[CoverArtDirector] Fallback to procedural brief:', err);
    return fallbackBrief;
  }
}
