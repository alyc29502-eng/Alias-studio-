export type BookType =
  | 'roman'
  | 'guide'
  | 'scolaire'
  | 'professionnel'
  | 'religieux'
  | 'jeunesse'
  | 'conte'
  | 'philosophie'
  | 'motivation'
  | 'expose'
  | 'remede'
  | 'entretien_physique'
  | 'formation'
  | 'autre';

export type WritingStyle =
  | 'simple'
  | 'professionnel'
  | 'creatif'
  | 'academique'
  | 'poetique'
  | 'journalistique'
  | 'ami_conteur';

export type VisualStyle =
  | 'realiste'
  | 'peinture'
  | 'manga'
  | 'digital_art'
  | 'aquarelle'
  | 'concept_art'
  | '3d_cinematic'
  | 'illustration_jeunesse';

export type LayoutTemplate =
  | 'roman_illustre'
  | 'album_jeunesse'
  | 'manuel_scolaire'
  | 'guide_pratique'
  | 'livre_pro';

export interface CharacterSheet {
  id: string;
  name: string;
  role: string; // ex: protagoniste, mentor, rival
  age: string;
  appearance: string; // visage, yeux, cheveux, taille
  clothing: string; // vêtements distinctifs stables
  distinctiveFeatures: string; // cicatrice, lunettes, accessoire clé
  colorPalette: string[];
}

export type IllustrationMode = 'essential' | 'all' | 'selected' | 'none';

export interface VisualScene {
  id: string;
  sceneNumber: number;
  paragraphIndex: number; // associé au paragraphe exact
  targetPageOrdinal?: number; // index 1-based de la page de contenu visée (toutes/choisies)
  charactersPresent: string[]; // noms des personnages présents
  location: string;
  timeOfDay: string;
  atmosphere: string;
  actions: string;
  emotions: string;
  imageUrl?: string;
  imagePrompt: string;
  caption?: string;
  comprehensionReason?: string;
}

export interface GlossaryEntry {
  term: string;
  definition: string;
}

export interface Chapter {
  id: string;
  number: number;
  title: string;
  objective?: string;
  notions?: string[];
  epigraph?: string;
  paragraphs: string[];
  scenes: VisualScene[];
}

export type TextDensity = 'courte' | 'moyenne' | 'bien_remplie' | 'personnalisee';

export interface BookStructureConfig {
  targetChapters: number;
  targetPages: number;
  textDensity: TextDensity;
  customWordsPerPage?: number;
  illustrationsCount?: number;
  includeFrontMatterInCount?: boolean;
}

export type BookCategory =
  | 'academic_stem'
  | 'science_tech'
  | 'essay_philosophy'
  | 'fiction_novel'
  | 'children_tale'
  | 'practical_business'
  | 'spiritual_humanities'
  | 'religious_hadith'
  | 'history_humanities'
  | 'expose_presentation'
  | 'physical_fitness'
  | 'training_course'
  | 'general';

export interface BookSpecification {
  exactSubject: string;
  bookCategory: BookCategory;
  resolvedBookType?: BookType;
  targetAudience: string;
  audienceLevel: string;
  bookGoal: string;
  knowledgeGoals?: string[];
  toneAndStyle: string;
  language?: string;
  targetChapters: number;
  targetPages: number;
  minChapterPages?: number;
  textDensity: TextDensity;
  targetWordsPerChapter?: number;
  specialInstructions?: string;
  isSocialViral?: boolean;
  isBusinessLaunch?: boolean;
  necessiteSourcesVerifiees?: boolean;
}

export interface CoverArtBrief {
  image_prompt: string;
  negative_prompt: string;
  style_visuel: string;
  palette_dominante: string[];
  zone_libre_pour_titre: 'haut' | 'bas' | 'centre';
  contient_personnes_reelles_identifiables: boolean;
  contient_figures_religieuses: boolean;
}

export interface QualityAuditScores {
  subjectRelevance: number; // Max 25
  accuracyAndFactuality: number; // Max 20
  depthAndUtility: number; // Max 15
  originalityAndAntiRepetition: number; // Max 15
  coherenceAndStructure: number; // Max 10
  languageQuality: number; // Max 10
  layoutAndPageCompliance: number; // Max 5
}

export interface EditorialChecksAtoF {
  A_fidelity: boolean;
  B_coherence: boolean;
  C_nonRepetition: boolean;
  D_accuracyAndHonesty: boolean;
  E_structureAlignment: boolean;
  F_commercialQuality: boolean;
}

export interface AuditAxisStatus {
  id: 'A' | 'B' | 'C' | 'D';
  label: string;
  passed: boolean;
  summary: string;
  errors: string[];
}

export interface FourAxisQualityChecks {
  content: AuditAxisStatus;
  scientific: AuditAxisStatus;
  visual: AuditAxisStatus;
  document: AuditAxisStatus;
}

export interface QualityAuditReport {
  score: number; // Total / 100
  isApproved: boolean; // threshold >= 90
  scores: QualityAuditScores;
  editorialChecks?: EditorialChecksAtoF;
  fourAxisChecks?: FourAxisQualityChecks;
  criticalErrors?: string[];
  failingChapterNumbers?: number[];
  exportBlocked?: boolean;
  passedChecks: string[];
  unresolvedIssues: string[];
  repetitionCheckPassed: boolean;
  duplicatePhrasesDetected: number;
  statusSummary: string;
  reviewedAt: string;
}

export interface ResearchDossier {
  topic: string;
  domain: string;
  keyFacts: string[];
  technicalFormulasOrConcepts: string[];
  caseStudiesOrRealExamples: string[];
  citedAuthoritiesOrThinkers: string[];
  sourcesConsulted: string[];
  synthesisMarkdown: string;
  conductedAt: string;
}

export type PdfLanguageCode = 'fr' | 'en' | 'es' | 'ar' | 'zh';
export type PdfLanguageSelection = PdfLanguageCode | 'multi';

export interface TranslatedChapterSnapshot {
  number: number;
  title: string;
  epigraph?: string;
  paragraphs: string[];
  captions?: string[];
}

export interface BookTranslationSnapshot {
  targetLang: PdfLanguageCode;
  sourceFingerprint: string;
  mode: 'ai' | 'offline';
  title: string;
  subtitle?: string;
  description: string;
  generalIntroduction?: string;
  generalConclusion?: string;
  glossary?: GlossaryEntry[];
  bibliography?: string[];
  targetAudience?: string;
  characters?: Array<{
    id: string;
    role: string;
    age: string;
    appearance: string;
    clothing: string;
    distinctiveFeatures: string;
  }>;
  chapters: TranslatedChapterSnapshot[];
  updatedAt: string;
}

export interface Book {
  id: string;
  title: string;
  subtitle?: string;
  authorName?: string;
  publisherName?: string;
  storeName?: string;
  storeUrl?: string;
  description: string;
  generalIntroduction?: string;
  generalConclusion?: string;
  glossary?: GlossaryEntry[];
  bibliography?: string[];
  salesDescription?: string;
  thankYouMessage?: string;
  promoVoiceover10s?: string;
  type: BookType;
  language: string;
  targetAudience: string;
  writingStyle: WritingStyle;
  visualStyle: VisualStyle;
  layoutTemplate: LayoutTemplate;
  enableImages: boolean;
  illustrationMode?: IllustrationMode;
  selectedIllustrationPages?: number[];
  enableVoice: boolean;
  enableWebResearch?: boolean;
  targetChapters?: number;
  targetPages?: number;
  textDensity?: TextDensity;
  wordsPerPage?: number;
  totalPagesActual?: number;
  coverImage?: string;
  coverMode?: 'auto' | 'import';
  coverColor?: string;
  coverPrompt?: string;
  coverBrief?: CoverArtBrief;
  coverUpdatedAt?: string;
  documentBackgroundMode?: 'default' | 'color' | 'image';
  documentBackgroundColor?: string;
  documentBackgroundImage?: string;
  characters: CharacterSheet[];
  chapters: Chapter[];
  createdAt: string;
  updatedAt: string;
  lastReadPage?: number;
  bookmarks?: number[];
  rating?: number;
  readingProgress?: number; // 0 to 100
  isUserCreation?: boolean;
  isVerbatimUserText?: boolean;
  specification?: BookSpecification;
  qualityAudit?: QualityAuditReport;
  researchDossier?: ResearchDossier;
  imageGenerationNotice?: string;
  translations?: Partial<Record<PdfLanguageCode, BookTranslationSnapshot>>;
  shareId?: string;
  ownerId?: string;
}

export interface BookPage {
  pageNumber: number;
  type:
    | 'cover'
    | 'title'
    | 'toc'
    | 'intro'
    | 'character_gallery'
    | 'chapter_title'
    | 'content'
    | 'conclusion'
    | 'glossary'
    | 'bibliography'
    | 'thank_you'
    | 'store_promo';
  chapterIndex?: number;
  chapterTitle?: string;
  paragraphIndex?: number;
  text?: string[];
  image?: {
    url: string;
    caption?: string;
    sceneNumber?: number;
  };
  thankYou?: {
    headline: string;
    signature: string;
  };
  storeCta?: {
    headline: string;
    buttonLabel: string;
    storeUrl: string;
    storeLabel: string;
  };
  side: 'left' | 'right';
}
