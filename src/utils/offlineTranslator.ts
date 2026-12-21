import {
  Book,
  BookTranslationSnapshot,
  Chapter,
  PdfLanguageCode,
  TranslatedChapterSnapshot,
} from '../types/book';

export interface PdfLanguageMeta {
  code: PdfLanguageCode;
  nativeName: string;
  frenchName: string;
  shortTag: string;
  dir: 'ltr' | 'rtl';
  requiresCanvasPage: boolean;
}

export const PDF_LANGUAGE_OPTIONS: PdfLanguageMeta[] = [
  {
    code: 'fr',
    nativeName: 'Français',
    frenchName: 'Français',
    shortTag: 'FR',
    dir: 'ltr',
    requiresCanvasPage: false,
  },
  {
    code: 'en',
    nativeName: 'English',
    frenchName: 'Anglais',
    shortTag: 'EN',
    dir: 'ltr',
    requiresCanvasPage: false,
  },
  {
    code: 'es',
    nativeName: 'Español',
    frenchName: 'Espagnol',
    shortTag: 'ES',
    dir: 'ltr',
    requiresCanvasPage: false,
  },
  {
    code: 'ar',
    nativeName: 'العربية',
    frenchName: 'Arabe',
    shortTag: 'AR',
    dir: 'rtl',
    requiresCanvasPage: true,
  },
  {
    code: 'zh',
    nativeName: '中文',
    frenchName: 'Chinois',
    shortTag: 'ZH',
    dir: 'ltr',
    requiresCanvasPage: true,
  },
];

export interface PdfUiLocaleStrings {
  tocTitle: string;
  chapterWord: string;
  collectionLabel: string;
  languageLabel: string;
  audienceLabel: string;
  bookLabel: string;
  digitalEditionLabel: string;
  characterGalleryTitle: string;
  ageLabel: string;
  appearanceLabel: string;
  clothingLabel: string;
  featureLabel: string;
  languageSelectorTitle: string;
  languageSelectorSubtitle: string;
  openEditionCta: string;
  backToLanguageMenu: string;
  offlineBadge: string;
  pageAbbr: string;
  editionWord: string;
  generalIntroTitle: string;
  generalConclusionTitle: string;
  glossaryTitle: string;
  bibliographyTitle: string;
  editionPrefix: string;
  byPrefix: string;
  allRightsReserved: string;
  presentationTitle: string;
  forewordTitle: string;
  charactersTitle: string;
  synthesisTitle: string;
  bibliographyFullTitle: string;
  firstEditionLabel: string;
  editionInLangPrefix: string;
  sectionWord: string;
  independentEditionFallback: string;
  digitalPublishingCreator: string;
  pbuHonorific: string;
  figWord: string;
  bookTypes: Record<string, string>;
}

export const PDF_UI_STRINGS: Record<PdfLanguageCode, PdfUiLocaleStrings> = {
  fr: {
    tocTitle: 'TABLE DES MATIÈRES',
    chapterWord: 'Chapitre',
    collectionLabel: 'Collection',
    languageLabel: 'Langue',
    audienceLabel: 'Public',
    bookLabel: 'Ouvrage',
    digitalEditionLabel: 'Édition numérique',
    characterGalleryTitle: 'GALERIE DES PERSONNAGES',
    ageLabel: 'Âge',
    appearanceLabel: 'Apparence',
    clothingLabel: 'Vêtements',
    featureLabel: 'Signe',
    languageSelectorTitle: 'CHOISISSEZ VOTRE LANGUE DE LECTURE',
    languageSelectorSubtitle:
      'Cliquez sur une langue ci-dessous pour accéder directement à son édition complète (lecture hors ligne).',
    openEditionCta: 'Ouvrir l’édition',
    backToLanguageMenu: 'Changer de langue / Menu des langues',
    offlineBadge: 'Édition hors ligne autonome',
    pageAbbr: 'p.',
    editionWord: 'Édition française',
    generalIntroTitle: 'Introduction générale',
    generalConclusionTitle: 'Conclusion générale',
    glossaryTitle: 'Glossaire',
    bibliographyTitle: 'Bibliographie & Sources',
    editionPrefix: 'Édition',
    byPrefix: 'Par',
    allRightsReserved: 'Tous droits réservés',
    presentationTitle: 'PRÉSENTATION',
    forewordTitle: 'Avant-propos',
    charactersTitle: 'Personnages',
    synthesisTitle: 'Synthèse & perspectives',
    bibliographyFullTitle: 'Bibliographie & références',
    firstEditionLabel: 'Première édition',
    editionInLangPrefix: 'Édition en',
    sectionWord: 'Section',
    independentEditionFallback: 'Édition Indépendante',
    digitalPublishingCreator: 'Édition Numérique Professionnelle',
    pbuHonorific: '(paix et bénédictions sur lui)',
    figWord: 'Fig.',
    bookTypes: {
      roman: 'Roman & Fiction',
      conte: 'Conte & Merveilleux',
      guide: 'Guide Pratique',
      scolaire: 'Manuel Académique',
      professionnel: 'Stratégie & Pratique',
      religieux: 'Études & Sources Authentiques',
      jeunesse: 'Jeunesse & Récits',
      philosophie: 'Philosophie & Essai',
      motivation: 'Motivation & Discipline',
      expose: 'Exposé & Questions-Réponses',
      remede: 'Remèdes & Santé Naturelle',
      entretien_physique: 'Entretien Physique & Préparation Sportive',
      formation: 'Formation & Parcours Pratique',
      autre: 'Autres & Ouvrages Spécialisés',
    },
  },
  en: {
    tocTitle: 'TABLE OF CONTENTS',
    chapterWord: 'Chapter',
    collectionLabel: 'Collection',
    languageLabel: 'Language',
    audienceLabel: 'Audience',
    bookLabel: 'Book',
    digitalEditionLabel: 'Digital Edition',
    characterGalleryTitle: 'CHARACTER GALLERY',
    ageLabel: 'Age',
    appearanceLabel: 'Appearance',
    clothingLabel: 'Clothing',
    featureLabel: 'Distinctive Feature',
    languageSelectorTitle: 'CHOOSE YOUR READING LANGUAGE',
    languageSelectorSubtitle:
      'Click any language below to jump directly to its complete edition (works 100% offline).',
    openEditionCta: 'Open Edition',
    backToLanguageMenu: 'Change language / Language Menu',
    offlineBadge: 'Standalone Offline Edition',
    pageAbbr: 'p.',
    editionWord: 'English Edition',
    generalIntroTitle: 'General Introduction',
    generalConclusionTitle: 'General Conclusion',
    glossaryTitle: 'Glossary',
    bibliographyTitle: 'Bibliography & Sources',
    editionPrefix: 'Edition',
    byPrefix: 'By',
    allRightsReserved: 'All rights reserved',
    presentationTitle: 'OVERVIEW',
    forewordTitle: 'Foreword',
    charactersTitle: 'Characters',
    synthesisTitle: 'Synthesis & Outlook',
    bibliographyFullTitle: 'Bibliography & References',
    firstEditionLabel: 'First edition',
    editionInLangPrefix: 'Edition in',
    sectionWord: 'Section',
    independentEditionFallback: 'Independent Edition',
    digitalPublishingCreator: 'Professional Digital Edition',
    pbuHonorific: '(peace and blessings be upon him)',
    figWord: 'Fig.',
    bookTypes: {
      roman: 'Novel & Fiction',
      conte: 'Tale & Fable',
      guide: 'Practical Guide',
      scolaire: 'Academic Textbook',
      professionnel: 'Business & Strategy',
      religieux: 'Religious Studies & Authentic Texts',
      jeunesse: 'Children & Youth Stories',
      philosophie: 'Philosophy & Essay',
      motivation: 'Motivation & Discipline',
      expose: 'Academic Presentation & Q&A',
      remede: 'Natural Remedies & Care',
      entretien_physique: 'Physical Fitness & Conditioning',
      formation: 'Training Course & Workshops',
      autre: 'Other & Specialized Books',
    },
  },
  es: {
    tocTitle: 'ÍNDICE DE CONTENIDOS',
    chapterWord: 'Capítulo',
    collectionLabel: 'Colección',
    languageLabel: 'Idioma',
    audienceLabel: 'Público',
    bookLabel: 'Obra',
    digitalEditionLabel: 'Edición digital',
    characterGalleryTitle: 'GALERÍA DE PERSONAJES',
    ageLabel: 'Edad',
    appearanceLabel: 'Apariencia',
    clothingLabel: 'Vestimenta',
    featureLabel: 'Rasgo distintivo',
    languageSelectorTitle: 'ELIGE TU IDIOMA DE LECTURA',
    languageSelectorSubtitle:
      'Haz clic en cualquier idioma abajo para ir directamente a su edición completa (funciona sin conexión).',
    openEditionCta: 'Abrir edición',
    backToLanguageMenu: 'Cambiar idioma / Menú de idiomas',
    offlineBadge: 'Edición autónoma sin conexión',
    pageAbbr: 'pág.',
    editionWord: 'Edición en español',
    generalIntroTitle: 'Introducción general',
    generalConclusionTitle: 'Conclusión general',
    glossaryTitle: 'Glosario',
    bibliographyTitle: 'Bibliografía y Fuentes',
    editionPrefix: 'Edición',
    byPrefix: 'Por',
    allRightsReserved: 'Todos los derechos reservados',
    presentationTitle: 'PRESENTACIÓN',
    forewordTitle: 'Prólogo',
    charactersTitle: 'Personajes',
    synthesisTitle: 'Síntesis y perspectivas',
    bibliographyFullTitle: 'Bibliografía y referencias',
    firstEditionLabel: 'Primera edición',
    editionInLangPrefix: 'Edición en',
    sectionWord: 'Sección',
    independentEditionFallback: 'Edición Independiente',
    digitalPublishingCreator: 'Edición Digital Profesional',
    pbuHonorific: '(la paz y las bendiciones sean con él)',
    figWord: 'Fig.',
    bookTypes: {
      roman: 'Novela y Ficción',
      conte: 'Cuento y Fábula',
      guide: 'Guía Práctica',
      scolaire: 'Manual Académico',
      professionnel: 'Negocios y Estrategia',
      religieux: 'Estudios Religiosos y Fuentes Auténticas',
      jeunesse: 'Literatura Juvenil',
      philosophie: 'Filosofía y Ensayo',
      motivation: 'Motivación y Disciplina',
      expose: 'Exposición y Preguntas',
      remede: 'Remedios y Salud Natural',
      entretien_physique: 'Acondicionamiento Físico y Deporte',
      formation: 'Formación y Curso Práctico',
      autre: 'Otros y Obras Especializadas',
    },
  },
  ar: {
    tocTitle: 'فَهْرَسُ الْمُحْتَوَيَاتِ',
    chapterWord: 'الفصل',
    collectionLabel: 'السلسلة',
    languageLabel: 'اللغة',
    audienceLabel: 'الجمهور',
    bookLabel: 'الكتاب',
    digitalEditionLabel: 'الطبعة الرقمية',
    characterGalleryTitle: 'مَعْرِضُ الشَّخْصِيَّاتِ',
    ageLabel: 'العمر',
    appearanceLabel: 'المظهر',
    clothingLabel: 'الملابس',
    featureLabel: 'الميزة',
    languageSelectorTitle: 'اخْتَرْ لُغَةَ الْقِرَاءَةِ',
    languageSelectorSubtitle:
      'اضغط على اللغة المطلوبة أدناه للانتقال مباشرةً إلى النسخة الكاملة (يعمل دون إنترنت).',
    openEditionCta: 'فتح النسخة',
    backToLanguageMenu: 'تغيير اللغة / قائمة اللغات',
    offlineBadge: 'نسخة رقمية تعمل دون إنترنت',
    pageAbbr: 'ص',
    editionWord: 'الطبعة العربية',
    generalIntroTitle: 'مقدمة عامة',
    generalConclusionTitle: 'خاتمة عامة',
    glossaryTitle: 'مسرد المصطلحات',
    bibliographyTitle: 'المصادر والمراجع',
    editionPrefix: 'طبعة',
    byPrefix: 'تأليف',
    allRightsReserved: 'جميع الحقوق محفوظة',
    presentationTitle: 'نبذة عامة',
    forewordTitle: 'تمهيد',
    charactersTitle: 'الشخصيات',
    synthesisTitle: 'خلاصة وآفاق',
    bibliographyFullTitle: 'المصادر والمراجع',
    firstEditionLabel: 'الطبعة الأولى',
    editionInLangPrefix: 'طبعة باللغة',
    sectionWord: 'القسم',
    independentEditionFallback: 'إصدار مستقل',
    digitalPublishingCreator: 'نشر رقمي احترافي',
    pbuHonorific: 'ﷺ',
    figWord: 'شكل',
    bookTypes: {
      roman: 'رواية وقصة أدبية',
      conte: 'حكاية وقصة معبرة',
      guide: 'دليل عملي تطبيقي',
      scolaire: 'كتاب علمي وأكاديمي',
      professionnel: 'ريادة الأعمال والاستراتيجية',
      religieux: 'الدراسات الإسلامية والنصوص الموثقة',
      jeunesse: 'قصص الناشئة',
      philosophie: 'الفلسفة والفكر',
      motivation: 'التحفيز والانضباط',
      expose: 'عرض أكاديمي وأسئلة',
      remede: 'العلاجات الطبيعية والعناية الصحية',
      entretien_physique: 'اللياقة البدنية والإعداد الرياضي',
      formation: 'التكوين والتدريب العملي',
      autre: 'مواضيع أخرى وكتب متخصصة',
    },
  },
  zh: {
    tocTitle: '目录',
    chapterWord: '章',
    collectionLabel: '系列',
    languageLabel: '语言',
    audienceLabel: '读者对象',
    bookLabel: '书名',
    digitalEditionLabel: '数字版',
    characterGalleryTitle: '人物画廊',
    ageLabel: '年龄',
    appearanceLabel: '外貌',
    clothingLabel: '服饰',
    featureLabel: '特征',
    languageSelectorTitle: '选择您的阅读语言',
    languageSelectorSubtitle: '点击下方任意语言即可直接跳转至完整版本（支持完全离线阅读）。',
    openEditionCta: '打开版本',
    backToLanguageMenu: '切换语言 / 语言目录',
    offlineBadge: '离线独立版本',
    pageAbbr: '页',
    editionWord: '中文版',
    generalIntroTitle: '总序 / 引言',
    generalConclusionTitle: '总结与结语',
    glossaryTitle: '核心术语表',
    bibliographyTitle: '参考文献与资料来源',
    editionPrefix: '版本',
    byPrefix: '作者：',
    allRightsReserved: '保留所有权利',
    presentationTitle: '内容简介',
    forewordTitle: '前言',
    charactersTitle: '主要人物',
    synthesisTitle: '总结与展望',
    bibliographyFullTitle: '参考文献',
    firstEditionLabel: '第一版',
    editionInLangPrefix: '语言版本：',
    sectionWord: '节',
    independentEditionFallback: '独立出版',
    digitalPublishingCreator: '专业数字出版',
    pbuHonorific: '(愿主福安之)',
    figWord: '图',
    bookTypes: {
      roman: '小说与虚构文学',
      conte: '寓言与童话故事',
      guide: '实用操作指南',
      scolaire: '学术教材',
      professionnel: '商业实战与策略',
      religieux: '宗教研究与经典文献',
      jeunesse: '青少年读物',
      philosophie: '哲学与随笔',
      motivation: '励志与自律',
      expose: '学术报告与问答',
      remede: '自然疗法与健康护理',
      entretien_physique: '体能训练与科学健身',
      formation: '专业培训与实战课程',
      autre: '其他专题著作',
    },
  },
};

export function detectLanguageCode(langText?: string): PdfLanguageCode {
  const s = (langText || '').toLowerCase().trim();
  if (/^(en|ang|english)/i.test(s)) return 'en';
  if (/^(es|esp|spanish|español)/i.test(s)) return 'es';
  if (/^(ar|arab|عرب)/i.test(s) || /[\u0600-\u06FF]/.test(s)) return 'ar';
  if (/^(zh|chi|cn|mandarin|中文|汉语)/i.test(s) || /[\u4E00-\u9FFF]/.test(s)) return 'zh';
  return 'fr';
}

export function computeBookFingerprint(book: Book): string {
  const firstCh = book.chapters?.[0];
  const lastCh = book.chapters?.[Math.max(0, (book.chapters?.length || 1) - 1)];
  return [
    book.title || '',
    book.subtitle || '',
    (book.generalIntroduction || '').slice(0, 40),
    (book.generalConclusion || '').slice(0, 40),
    book.chapters?.length || 0,
    firstCh?.title || '',
    firstCh?.paragraphs?.[0]?.slice(0, 60) || '',
    lastCh?.title || '',
  ].join('|');
}

// Canonical section headings mapped deterministically in all 5 languages
const HEADING_TRANSLATIONS: Array<{ rx: RegExp; map: Record<PdfLanguageCode, string> }> = [
  {
    rx: /^1\.\s*le\s+mod[èe]le\s+en\s+clair$/i,
    map: {
      fr: '1. Le modèle en clair',
      en: '1. The Model Explained Clearly',
      es: '1. El modelo explicado con claridad',
      ar: '1. شرح نموذج العمل بوضوح',
      zh: '1. 商业模式解析',
    },
  },
  {
    rx: /^2\.\s*structurer\s+l['’]?offre$/i,
    map: {
      fr: "2. Structurer l'offre",
      en: '2. Structuring the Offer',
      es: '2. Estructurar la oferta',
      ar: '2. هيكلة العرض التجاري',
      zh: '2. 构建产品与服务方案',
    },
  },
  {
    rx: /^3\.\s*[ée]tude\s+de\s+cas\s+chiffr[ée]e$/i,
    map: {
      fr: '3. Étude de cas chiffrée',
      en: '3. Quantified Field Case Study',
      es: '3. Estudio de caso con cifras reales',
      ar: '3. دراسة حالة ميدانية بالأرقام',
      zh: '3. 量化实战案例分析',
    },
  },
  {
    rx: /^4\.\s*plan\s+d['’]?action\s*&?\s*indicateurs.*$/i,
    map: {
      fr: '4. Plan d’action & indicateurs de suivi',
      en: '4. Action Plan & Tracking KPIs',
      es: '4. Plan de acción e indicadores (KPIs)',
      ar: '4. خطة العمل ومؤشرات المتابعة',
      zh: '4. 行动计划与核心指标',
    },
  },
  {
    rx: /^id[ée]e\s+principale$/i,
    map: {
      fr: 'Idée principale',
      en: 'Core Idea',
      es: 'Idea principal',
      ar: 'الفكرة الرئيسية',
      zh: '核心观点',
    },
  },
  {
    rx: /^explications?$/i,
    map: {
      fr: 'Explication',
      en: 'Detailed Explanation',
      es: 'Explicación detallada',
      ar: 'الشرح التفصيلي',
      zh: '深入解析',
    },
  },
  {
    rx: /^exemple\s+concret$/i,
    map: {
      fr: 'Exemple concret',
      en: 'Concrete Example',
      es: 'Ejemplo concreto',
      ar: 'مثال تطبيقي واقعي',
      zh: '具体实例',
    },
  },
  {
    rx: /^actions?\s+pratiques?$/i,
    map: {
      fr: 'Actions pratiques',
      en: 'Practical Actions',
      es: 'Acciones prácticas',
      ar: 'خطوات عملية',
      zh: '实操行动步骤',
    },
  },
  {
    rx: /^probl[ée]matique$/i,
    map: {
      fr: 'Problématique',
      en: 'Central Question',
      es: 'Problemática central',
      ar: 'الإشكالية الفلسفية',
      zh: '核心议题',
    },
  },
  {
    rx: /^analyse(?:\s+dialectique)?$/i,
    map: {
      fr: 'Analyse dialectique',
      en: 'Critical Analysis',
      es: 'Análisis crítico',
      ar: 'التحليل الفكري',
      zh: '深度思辨',
    },
  },
  {
    rx: /^illustration\s+philosophique$/i,
    map: {
      fr: 'Illustration philosophique',
      en: 'Philosophical Illustration',
      es: 'Ilustración filosófica',
      ar: 'توضيح فلسفي واقعي',
      zh: '哲学情境例证',
    },
  },
  {
    rx: /^perspectives?$/i,
    map: {
      fr: 'Perspectives',
      en: 'Perspectives',
      es: 'Perspectivas',
      ar: 'آفاق وتأملات',
      zh: '延伸思考',
    },
  },
  {
    rx: /^contexte\s+historique$/i,
    map: {
      fr: 'Contexte historique',
      en: 'Historical Context',
      es: 'Contexto histórico',
      ar: 'السياق التاريخي',
      zh: '历史背景',
    },
  },
  {
    rx: /^faits?\s*(?:&|et)?\s*acteurs?\s+dat[ée]s?$/i,
    map: {
      fr: 'Faits & Acteurs datés',
      en: 'Dated Facts & Key Figures',
      es: 'Hechos y protagonistas fechados',
      ar: 'الوقائع والشخصيات المؤرخة',
      zh: '史实与关键人物',
    },
  },
  {
    rx: /^fait\s+historique\s+document[ée]$/i,
    map: {
      fr: 'Fait historique documenté',
      en: 'Documented Historical Fact',
      es: 'Hecho histórico documentado',
      ar: 'واقعة تاريخية موثقة',
      zh: '文献记载史实',
    },
  },
  {
    rx: /^port[ée]e\s+historique$/i,
    map: {
      fr: 'Portée historique',
      en: 'Historical Impact',
      es: 'Alcance histórico',
      ar: 'الأثر التاريخي',
      zh: '历史影响',
    },
  },
  {
    rx: /^rep[èe]res\s+[àa]\s+retenir$/i,
    map: {
      fr: 'Repères à retenir',
      en: 'Key Takeaways',
      es: 'Puntos clave para recordar',
      ar: 'نقاط جوهرية للحفظ',
      zh: '核心要点',
    },
  },
  {
    rx: /^principe\s+(?:cl[ée]|spirituel)$/i,
    map: {
      fr: 'Principe spirituel',
      en: 'Spiritual Principle',
      es: 'Principio espiritual',
      ar: 'المبدأ الروحي',
      zh: '精神核心原则',
    },
  },
  {
    rx: /^texte\s+authentique$/i,
    map: {
      fr: 'Texte authentique',
      en: 'Authentic Text',
      es: 'Texto auténtico',
      ar: 'النص الأصيل الموثق',
      zh: '权威原文',
    },
  },
  {
    rx: /^r[ée]f[ée]rences?$/i,
    map: {
      fr: 'Références',
      en: 'References',
      es: 'Referencias',
      ar: 'المراجع والمصادر',
      zh: '文献出处',
    },
  },
  {
    rx: /^enseignement(?:\s*&\s*pratique)?$/i,
    map: {
      fr: 'Enseignement & Pratique',
      en: 'Teachings & Daily Practice',
      es: 'Enseñanza y práctica diaria',
      ar: 'الدروس المستفادة والتطبيق العملي',
      zh: '教义解析与日常践行',
    },
  },
  {
    rx: /^d[ée]finitions?\s*(?:&|et)?\s*lois$/i,
    map: {
      fr: 'Définitions & Lois',
      en: 'Definitions & Core Laws',
      es: 'Definiciones y leyes fundamentales',
      ar: 'التعريفات والقوانين الأساسية',
      zh: '核心定义与定律',
    },
  },
  {
    rx: /^d[ée]monstration\s*(?:&|et)?\s*formules$/i,
    map: {
      fr: 'Démonstration & Formules',
      en: 'Proof & Formulas',
      es: 'Demostración y fórmulas',
      ar: 'البرهان والمعادلات العلمية',
      zh: '推导过程与公式',
    },
  },
  {
    rx: /^exercice\s+r[ée]solu(?:\s*&\s*correction\s+d[ée]taill[ée]e)?$/i,
    map: {
      fr: 'Exercice résolu & Correction détaillée',
      en: 'Worked Exercise & Detailed Solution',
      es: 'Ejercicio resuelto y solución detallada',
      ar: 'تمرين محلول مع التصحيح المفصل',
      zh: '例题与分步详解',
    },
  },
  {
    rx: /^principes?\s+fondamentaux\s*(?:&|et)?\s*notations?$/i,
    map: {
      fr: 'Principes fondamentaux & Notations',
      en: 'Core Principles & Notation',
      es: 'Principios fundamentales y notación',
      ar: 'المبادئ الأساسية والرموز العلمية',
      zh: '核心原理与符号体系',
    },
  },
  {
    rx: /^m[ée]thodes?\s*(?:&|et)?\s*raisonnement$/i,
    map: {
      fr: 'Méthodes & Raisonnement',
      en: 'Methods & Reasoning',
      es: 'Métodos y razonamiento',
      ar: 'المنهجية والاستدلال',
      zh: '解题方法与推理过程',
    },
  },
  {
    rx: /^[àa]\s+retenir$/i,
    map: {
      fr: 'À retenir',
      en: 'Key Summary',
      es: 'Para recordar',
      ar: 'خلاصة مركزة',
      zh: '重点总结',
    },
  },
  {
    rx: /^introduction\s*(?:&|et)?\s*probl[ée]matique$/i,
    map: {
      fr: 'Introduction & Problématique',
      en: 'Introduction & Core Question',
      es: 'Introducción y problemática',
      ar: 'المقدمة والإشكالية',
      zh: '引言与核心论题',
    },
  },
  {
    rx: /^d[ée]veloppement\s*(?:&|et)?\s*argumentation$/i,
    map: {
      fr: 'Développement & Argumentation',
      en: 'Development & Arguments',
      es: 'Desarrollo y argumentación',
      ar: 'العرض والتحليل المنهجي',
      zh: '主体论述与论证',
    },
  },
  {
    rx: /^analyse\s*(?:&|et)?\s*r[ée]f[ée]rences\s+v[ée]rifi[ée]es$/i,
    map: {
      fr: 'Analyse & Références vérifiées',
      en: 'Analysis & Verified Sources',
      es: 'Análisis y fuentes verificadas',
      ar: 'التحليل والمصادر الموثقة',
      zh: '史料分析与权威依据',
    },
  },
  {
    rx: /^conclusion\s*(?:&|et)?\s*ouverture$/i,
    map: {
      fr: 'Conclusion & Ouverture',
      en: 'Conclusion & Broader Outlook',
      es: 'Conclusión y apertura',
      ar: 'الخاتمة والآفاق',
      zh: '总结与延伸展望',
    },
  },
  {
    rx: /^fiche\s+questions[- ]r[ée]ponses.*$/i,
    map: {
      fr: 'Fiche Questions-Réponses du jury',
      en: 'Examiner Q&A Sheet',
      es: 'Preguntas y respuestas del tribunal',
      ar: 'ورقة الأسئلة والأجوبة المتوقعة',
      zh: '答辩常见问答',
    },
  },
];

// Multi-word French phrases mapped to EN / ES / AR / ZH (applied longest-first in offline mode)
const PHRASE_DICT: Array<[string, Record<Exclude<PdfLanguageCode, 'fr'>, string>]> = [
  ['mise en place', { en: 'implementation', es: 'puesta en marcha', ar: 'التنفيذ العملي', zh: '落地实施' }],
  ['plan d\'action', { en: 'action plan', es: 'plan de acción', ar: 'خطة العمل', zh: '行动计划' }],
  ['plan d’action', { en: 'action plan', es: 'plan de acción', ar: 'خطة العمل', zh: '行动计划' }],
  ['étude de cas', { en: 'case study', es: 'estudio de caso', ar: 'دراسة حالة', zh: '案例研究' }],
  ['chiffre d\'affaires', { en: 'revenue', es: 'facturación', ar: 'رقم الأعمال', zh: '营业额' }],
  ['chiffre d’affaires', { en: 'revenue', es: 'facturación', ar: 'رقم الأعمال', zh: '营业额' }],
  ['marge nette', { en: 'net margin', es: 'margen neto', ar: 'صافي الربح', zh: '净利润' }],
  ['taux de conversion', { en: 'conversion rate', es: 'tasa de conversión', ar: 'معدل التحويل', zh: '转化率' }],
  ['taux de réponse', { en: 'response rate', es: 'tasa de respuesta', ar: 'معدل الاستجابة', zh: '回复率' }],
  ['temps passé', { en: 'time invested', es: 'tiempo invertido', ar: 'الوقت المستثمر', zh: '投入时间' }],
  ['faible capital initial', { en: 'low starting capital', es: 'bajo capital inicial', ar: 'رأس مال أولي بسيط', zh: '低启动资金' }],
  ['budget minimal', { en: 'minimal budget', es: 'presupuesto mínimo', ar: 'ميزانية محدودة', zh: '极低预算' }],
  ['frais cachés', { en: 'hidden costs', es: 'costos ocultos', ar: 'تكاليف خفية', zh: '隐性成本' }],
  ['tarif d\'entrée', { en: 'entry price', es: 'tarifa de entrada', ar: 'سعر البداية', zh: '入门定价' }],
  ['tarif d’entrée', { en: 'entry price', es: 'tarifa de entrada', ar: 'سعر البداية', zh: '入门定价' }],
  ['promesse de résultat', { en: 'result promise', es: 'promesa de resultado', ar: 'الوعد بالنتيجة', zh: '成果承诺' }],
  ['indicateurs de suivi', { en: 'tracking metrics', es: 'indicadores de seguimiento', ar: 'مؤشرات المتابعة', zh: '跟踪指标' }],
  ['retour sur investissement', { en: 'return on investment', es: 'retorno de inversión', ar: 'العائد على الاستثمار', zh: '投资回报率' }],
  ['tout au long', { en: 'throughout', es: 'a lo largo de', ar: 'طوال', zh: '贯穿' }],
  ['dès aujourd\'hui', { en: 'starting today', es: 'desde hoy', ar: 'بدءًا من اليوم', zh: '从今天开始' }],
  ['dès aujourd’hui', { en: 'starting today', es: 'desde hoy', ar: 'بدءًا من اليوم', zh: '从今天开始' }],
  ['au bout du', { en: 'at the end of the', es: 'al final del', ar: 'في نهاية', zh: '在尽头' }],
  ['tout à coup', { en: 'suddenly', es: 'de repente', ar: 'فجأة', zh: '突然之间' }],
  ['en réalité', { en: 'in reality', es: 'en realidad', ar: 'في الواقع', zh: '事实上' }],
  ['par exemple', { en: 'for example', es: 'por ejemplo', ar: 'على سبيل المثال', zh: '例如' }],
  ['c\'est pourquoi', { en: 'that is why', es: 'por eso', ar: 'ولهذا السبب', zh: '因此' }],
  ['c’est pourquoi', { en: 'that is why', es: 'por eso', ar: 'ولهذا السبب', zh: '因此' }],
  ['avant de', { en: 'before', es: 'antes de', ar: 'قبل', zh: '在……之前' }],
  ['afin de', { en: 'in order to', es: 'con el fin de', ar: 'من أجل', zh: '为了' }],
  ['grâce à', { en: 'thanks to', es: 'gracias a', ar: 'بفضل', zh: '得益于' }],
  ['il y a', { en: 'there is', es: 'hay', ar: 'يوجد', zh: '有' }],
  ['sans illusions', { en: 'without illusions', es: 'sin ilusiones', ar: 'دون أوهام', zh: '不抱幻想' }],
  ['étape par étape', { en: 'step by step', es: 'paso a paso', ar: 'خطوة بخطوة', zh: '循序渐进' }],
  ['ce que vous allez découvrir', { en: 'what you will discover', es: 'lo que descubrirás', ar: 'ما ستكتشفه', zh: '您将学到的内容' }],
  ['à qui s\'adresse ce livre', { en: 'who this book is for', es: 'a quién va dirigido este libro', ar: 'لمن هذا الكتاب', zh: '本书适合读者' }],
  ['question du professeur', { en: 'Examiner question', es: 'Pregunta del profesor', ar: 'سؤال الأستاذ', zh: '导师提问' }],
  ['réponse rédigée', { en: 'Written answer', es: 'Respuesta redactada', ar: 'الإجابة النموذجية', zh: '参考回答' }],
  ['jours 1-2', { en: 'Days 1-2', es: 'Días 1-2', ar: 'الأيام 1-2', zh: '第1-2天' }],
  ['jours 3-5', { en: 'Days 3-5', es: 'Días 3-5', ar: 'الأيام 3-5', zh: '第3-5天' }],
  ['jours 6-7', { en: 'Days 6-7', es: 'Días 6-7', ar: 'الأيام 6-7', zh: '第6-7天' }],
  ['semaine 1', { en: 'Week 1', es: 'Semana 1', ar: 'الأسبوع 1', zh: '第1周' }],
  ['semaine 2', { en: 'Week 2', es: 'Semana 2', ar: 'الأسبوع 2', zh: '第2周' }],
  ['tous publics', { en: 'General audience', es: 'Todo público', ar: 'جميع القرّاء', zh: '大众读者' }],
  ['débutants', { en: 'Beginners', es: 'Principiantes', ar: 'المبتدئون', zh: '初学者' }],
  ['avancés', { en: 'Advanced', es: 'Avanzados', ar: 'المتقدمون', zh: '进阶读者' }],
];

// High-coverage French -> EN/ES/AR/ZH lexicon for offline rendering
const WORD_DICT: Record<string, Record<Exclude<PdfLanguageCode, 'fr'>, string>> = {
  le: { en: 'the', es: 'el', ar: 'الـ', zh: '' },
  la: { en: 'the', es: 'la', ar: 'الـ', zh: '' },
  les: { en: 'the', es: 'los', ar: 'الـ', zh: '' },
  un: { en: 'a', es: 'un', ar: '', zh: '一个' },
  une: { en: 'a', es: 'una', ar: '', zh: '一个' },
  des: { en: 'some', es: 'unos', ar: '', zh: '一些' },
  du: { en: 'of the', es: 'del', ar: 'من', zh: '的' },
  de: { en: 'of', es: 'de', ar: 'من', zh: '的' },
  au: { en: 'at the', es: 'al', ar: 'في', zh: '在' },
  aux: { en: 'to the', es: 'a los', ar: 'إلى', zh: '向' },
  en: { en: 'in', es: 'en', ar: 'في', zh: '在' },
  son: { en: 'its', es: 'su', ar: '', zh: '其' },
  sa: { en: 'its', es: 'su', ar: '', zh: '其' },
  ses: { en: 'its', es: 'sus', ar: '', zh: '其' },
  mon: { en: 'my', es: 'mi', ar: 'الخاص بي', zh: '我的' },
  ma: { en: 'my', es: 'mi', ar: 'الخاص بي', zh: '我的' },
  mes: { en: 'my', es: 'mis', ar: 'الخاصة بي', zh: '我的' },
  ce: { en: 'this', es: 'este', ar: 'هذا', zh: '这' },
  cette: { en: 'this', es: 'esta', ar: 'هذه', zh: '这' },
  ces: { en: 'these', es: 'estos', ar: 'هؤلاء', zh: '这些' },
  qui: { en: 'who', es: 'que', ar: 'الذي', zh: '谁' },
  que: { en: 'that', es: 'que', ar: 'أن', zh: '那' },
  lancer: { en: 'launch', es: 'lanzar', ar: 'إطلاق', zh: '启动' },
  démarrer_une: { en: 'start', es: 'iniciar', ar: 'بدء', zh: '开始' },
  vendre_en_ligne: { en: 'sell online', es: 'vender en línea', ar: 'البيع عبر الإنترنت', zh: '线上销售' },
  et: { en: 'and', es: 'y', ar: 'و', zh: '与' },
  ou: { en: 'or', es: 'o', ar: 'أو', zh: '或' },
  mais: { en: 'but', es: 'pero', ar: 'لكن', zh: '但' },
  donc: { en: 'therefore', es: 'por tanto', ar: 'لذلك', zh: '因此' },
  car: { en: 'because', es: 'porque', ar: 'لأن', zh: '因为' },
  pour: { en: 'for', es: 'para', ar: 'لـ', zh: '为了' },
  avec: { en: 'with', es: 'con', ar: 'مع', zh: '与' },
  sans: { en: 'without', es: 'sin', ar: 'بدون', zh: '没有' },
  dans: { en: 'in', es: 'en', ar: 'في', zh: '在' },
  sur: { en: 'on', es: 'sobre', ar: 'على', zh: '关于' },
  sous: { en: 'under', es: 'bajo', ar: 'تحت', zh: '在……下' },
  entre: { en: 'between', es: 'entre', ar: 'بين', zh: '之间' },
  vers: { en: 'towards', es: 'hacia', ar: 'نحو', zh: '朝向' },
  chemins: { en: 'paths', es: 'caminos', ar: 'طرق', zh: '道路' },
  chemin: { en: 'path', es: 'camino', ar: 'طريق', zh: '道路' },
  route: { en: 'road', es: 'ruta', ar: 'طريق', zh: '路途' },
  livre: { en: 'book', es: 'libro', ar: 'كتاب', zh: '书' },
  guide: { en: 'guide', es: 'guía', ar: 'دليل', zh: '指南' },
  méthode: { en: 'method', es: 'método', ar: 'منهجية', zh: '方法' },
  méthodes: { en: 'methods', es: 'métodos', ar: 'أساليب', zh: '方法' },
  pratique: { en: 'practical', es: 'práctico', ar: 'عملي', zh: '实用' },
  pratiques: { en: 'practical', es: 'prácticos', ar: 'عملية', zh: '实用' },
  concret: { en: 'concrete', es: 'concreto', ar: 'ملموس', zh: '具体' },
  concrète: { en: 'concrete', es: 'concreta', ar: 'ملموسة', zh: '具体' },
  concrets: { en: 'concrete', es: 'concretos', ar: 'ملموسة', zh: '具体' },
  clair: { en: 'clear', es: 'claro', ar: 'واضح', zh: '清晰' },
  claire: { en: 'clear', es: 'clara', ar: 'واضحة', zh: '清晰' },
  simple: { en: 'simple', es: 'simple', ar: 'بسيط', zh: '简单' },
  réaliste: { en: 'realistic', es: 'realista', ar: 'واقعي', zh: '务实' },
  rentable: { en: 'profitable', es: 'rentable', ar: 'مربح', zh: '可盈利' },
  activité: { en: 'business', es: 'actividad', ar: 'نشاط', zh: '业务' },
  activités: { en: 'businesses', es: 'actividades', ar: 'أنشطة', zh: '业务' },
  entreprise: { en: 'company', es: 'empresa', ar: 'مشروع', zh: '企业' },
  client: { en: 'client', es: 'cliente', ar: 'عميل', zh: '客户' },
  clients: { en: 'clients', es: 'clientes', ar: 'عملاء', zh: '客户' },
  prospects: { en: 'prospects', es: 'prospectos', ar: 'عملاء محتملون', zh: '潜在客户' },
  offre: { en: 'offer', es: 'oferta', ar: 'عرض', zh: '方案' },
  offres: { en: 'offers', es: 'ofertas', ar: 'عروض', zh: '方案' },
  prix: { en: 'price', es: 'precio', ar: 'سعر', zh: '价格' },
  tarif: { en: 'rate', es: 'tarifa', ar: 'تسعيرة', zh: '定价' },
  coût: { en: 'cost', es: 'costo', ar: 'تكلفة', zh: '成本' },
  coûts: { en: 'costs', es: 'costos', ar: 'تكاليف', zh: '成本' },
  temps: { en: 'time', es: 'tiempo', ar: 'وقت', zh: '时间' },
  budget: { en: 'budget', es: 'presupuesto', ar: 'ميزانية', zh: '预算' },
  résultat: { en: 'result', es: 'resultado', ar: 'نتيجة', zh: '结果' },
  résultats: { en: 'results', es: 'resultados', ar: 'نتائج', zh: '结果' },
  livrables: { en: 'deliverables', es: 'entregables', ar: 'المخرجات', zh: '交付物' },
  objections: { en: 'objections', es: 'objeciones', ar: 'الاعتراضات', zh: '异议' },
  risques: { en: 'risks', es: 'riesgos', ar: 'المخاطر', zh: '风险' },
  limites: { en: 'limits', es: 'límites', ar: 'الحدود', zh: '局限' },
  avantages: { en: 'advantages', es: 'ventajas', ar: 'المزايا', zh: '优势' },
  outils: { en: 'tools', es: 'herramientas', ar: 'الأدوات', zh: '工具' },
  paiements: { en: 'payments', es: 'pagos', ar: 'المدفوعات', zh: '支付' },
  taxes: { en: 'taxes', es: 'impuestos', ar: 'الضرائب', zh: '税费' },
  vente: { en: 'sales', es: 'venta', ar: 'بيع', zh: '销售' },
  vendre: { en: 'sell', es: 'vender', ar: 'بيع', zh: '销售' },
  acheter: { en: 'buy', es: 'comprar', ar: 'شراء', zh: '购买' },
  argent: { en: 'money', es: 'dinero', ar: 'المال', zh: '资金' },
  revenus: { en: 'income', es: 'ingresos', ar: 'الدخل', zh: '收入' },
  succès: { en: 'success', es: 'éxito', ar: 'النجاح', zh: '成功' },
  réussite: { en: 'success', es: 'éxito', ar: 'النجاح', zh: '成功' },
  action: { en: 'action', es: 'acción', ar: 'عمل', zh: '行动' },
  actions: { en: 'actions', es: 'acciones', ar: 'إجراءات', zh: '行动' },
  étape: { en: 'step', es: 'paso', ar: 'خطوة', zh: '步骤' },
  étapes: { en: 'steps', es: 'pasos', ar: 'خطوات', zh: '步骤' },
  stratégie: { en: 'strategy', es: 'estrategia', ar: 'استراتيجية', zh: '策略' },
  objectif: { en: 'goal', es: 'objetivo', ar: 'هدف', zh: '目标' },
  lecteur: { en: 'reader', es: 'lector', ar: 'قارئ', zh: '读者' },
  lecteurs: { en: 'readers', es: 'lectores', ar: 'قراء', zh: '读者' },
  histoire: { en: 'story', es: 'historia', ar: 'قصة', zh: '故事' },
  conte: { en: 'tale', es: 'cuento', ar: 'حكاية', zh: '寓言故事' },
  fable: { en: 'fable', es: 'fábula', ar: 'أقصوصة', zh: '寓言' },
  chien: { en: 'dog', es: 'perro', ar: 'كلب', zh: '小狗' },
  âne: { en: 'donkey', es: 'burro', ar: 'حمار', zh: '毛驴' },
  loup: { en: 'wolf', es: 'lobo', ar: 'ذئب', zh: '狼' },
  forêt: { en: 'forest', es: 'bosque', ar: 'غابة', zh: '森林' },
  rivière: { en: 'river', es: 'río', ar: 'نهر', zh: '河流' },
  village: { en: 'village', es: 'pueblo', ar: 'قرية', zh: '村庄' },
  ferme: { en: 'farm', es: 'granja', ar: 'مزرعة', zh: '农场' },
  pré: { en: 'meadow', es: 'prado', ar: 'مرج', zh: '草地' },
  soleil: { en: 'sun', es: 'sol', ar: 'شمس', zh: '阳光' },
  matin: { en: 'morning', es: 'mañana', ar: 'صباح', zh: '清晨' },
  nuit: { en: 'night', es: 'noche', ar: 'ليل', zh: '夜晚' },
  amitié: { en: 'friendship', es: 'amistad', ar: 'صداقة', zh: '友谊' },
  courage: { en: 'courage', es: 'valor', ar: 'شجاعة', zh: '勇气' },
  patience: { en: 'patience', es: 'paciencia', ar: 'صبر', zh: '耐心' },
  sagesse: { en: 'wisdom', es: 'sabiduría', ar: 'حكمة', zh: '智慧' },
  morale: { en: 'moral', es: 'moraleja', ar: 'عبرة', zh: '寓意' },
  épreuve: { en: 'trial', es: 'prueba', ar: 'محنة', zh: '考验' },
  épreuves: { en: 'trials', es: 'pruebas', ar: 'محن', zh: '考验' },
  vérité: { en: 'truth', es: 'verdad', ar: 'حقيقة', zh: '真理' },
  vie: { en: 'life', es: 'vida', ar: 'حياة', zh: '人生' },
  monde: { en: 'world', es: 'mundo', ar: 'عالم', zh: '世界' },
  homme: { en: 'person', es: 'persona', ar: 'إنسان', zh: '人' },
  femme: { en: 'woman', es: 'mujer', ar: 'امرأة', zh: '女性' },
  enfant: { en: 'child', es: 'niño', ar: 'طفل', zh: '孩子' },
  enfants: { en: 'children', es: 'niños', ar: 'أطفال', zh: '孩子' },
  travail: { en: 'work', es: 'trabajo', ar: 'عمل', zh: '工作' },
  savoir: { en: 'knowledge', es: 'saber', ar: 'معرفة', zh: '知识' },
  connaissance: { en: 'knowledge', es: 'conocimiento', ar: 'علم', zh: '认知' },
  liberté: { en: 'freedom', es: 'libertad', ar: 'حرية', zh: '自由' },
  paix: { en: 'peace', es: 'paz', ar: 'سلام', zh: '平静' },
  lumière: { en: 'light', es: 'luz', ar: 'نور', zh: '光明' },
  ombre: { en: 'shadow', es: 'sombra', ar: 'ظل', zh: '阴影' },
  cœur: { en: 'heart', es: 'corazón', ar: 'قلب', zh: '心灵' },
  esprit: { en: 'mind', es: 'mente', ar: 'عقل', zh: '精神' },
  temps_investissement: { en: 'time commitment', es: 'inversión de tiempo', ar: 'استثمار الوقت', zh: '时间投入' },
  jour: { en: 'day', es: 'día', ar: 'يوم', zh: '天' },
  jours: { en: 'days', es: 'días', ar: 'أيام', zh: '天' },
  exemple: { en: 'example', es: 'ejemplo', ar: 'مثال', zh: '例子' },
  cas: { en: 'case', es: 'caso', ar: 'حالة', zh: '案例' },
  chapitre: { en: 'chapter', es: 'capítulo', ar: 'فصل', zh: '章' },
  partie: { en: 'part', es: 'parte', ar: 'جزء', zh: '部分' },
  nouveau: { en: 'new', es: 'nuevo', ar: 'جديد', zh: '新' },
  nouvelle: { en: 'new', es: 'nueva', ar: 'جديدة', zh: '新' },
  grand: { en: 'great', es: 'gran', ar: 'كبير', zh: '伟大' },
  grande: { en: 'great', es: 'gran', ar: 'كبيرة', zh: '伟大' },
  petit: { en: 'small', es: 'pequeño', ar: 'صغير', zh: '小' },
  petite: { en: 'small', es: 'pequeña', ar: 'صغيرة', zh: '小' },
  premier: { en: 'first', es: 'primer', ar: 'أول', zh: '第一' },
  première: { en: 'first', es: 'primera', ar: 'أولى', zh: '第一' },
  dernier: { en: 'last', es: 'último', ar: 'أخير', zh: '最后' },
  dernière: { en: 'last', es: 'última', ar: 'أخيرة', zh: '最后' },
  toujours: { en: 'always', es: 'siempre', ar: 'دائمًا', zh: '总是' },
  jamais: { en: 'never', es: 'nunca', ar: 'أبدًا', zh: '从不' },
  aussi: { en: 'also', es: 'también', ar: 'أيضًا', zh: '也' },
  encore: { en: 'still', es: 'todavía', ar: 'ما زال', zh: '依然' },
  alors: { en: 'then', es: 'entonces', ar: 'حينها', zh: '于是' },
  comment: { en: 'how', es: 'cómo', ar: 'كيف', zh: '如何' },
  pourquoi: { en: 'why', es: 'por qué', ar: 'لماذا', zh: '为什么' },
  quand: { en: 'when', es: 'cuando', ar: 'عندما', zh: '当' },
  chaque: { en: 'each', es: 'cada', ar: 'كل', zh: '每个' },
  tous: { en: 'all', es: 'todos', ar: 'جميع', zh: '所有' },
  toute: { en: 'all', es: 'toda', ar: 'كل', zh: '所有' },
  toutes: { en: 'all', es: 'todas', ar: 'كل', zh: '所有' },
  votre: { en: 'your', es: 'tu', ar: 'الخاص بك', zh: '您的' },
  vos: { en: 'your', es: 'tus', ar: 'الخاصة بك', zh: '您的' },
  notre: { en: 'our', es: 'nuestro', ar: 'الخاص بنا', zh: '我们的' },
  nos: { en: 'our', es: 'nuestros', ar: 'الخاصة بنا', zh: '我们的' },
  plus: { en: 'more', es: 'más', ar: 'أكثر', zh: '更多' },
  moins: { en: 'less', es: 'menos', ar: 'أقل', zh: '更少' },
  bien: { en: 'well', es: 'bien', ar: 'جيدًا', zh: '好' },
  mieux: { en: 'better', es: 'mejor', ar: 'أفضل', zh: '更好' },
  être: { en: 'to be', es: 'ser', ar: 'يكون', zh: '成为' },
  avoir: { en: 'to have', es: 'tener', ar: 'يمتلك', zh: '拥有' },
  faire: { en: 'to do', es: 'hacer', ar: 'يفعل', zh: '做' },
  démarrer: { en: 'start', es: 'comenzar', ar: 'البدء', zh: '启动' },
  comprendre: { en: 'understand', es: 'comprender', ar: 'فهم', zh: '理解' },
  construire: { en: 'build', es: 'construir', ar: 'بناء', zh: '建立' },
  développer: { en: 'grow', es: 'desarrollar', ar: 'تطوير', zh: '发展' },
  maîtriser: { en: 'master', es: 'dominar', ar: 'إتقان', zh: '掌握' },
  apprendre: { en: 'learn', es: 'aprender', ar: 'تعلّم', zh: '学习' },
  partager: { en: 'share', es: 'compartir', ar: 'مشاركة', zh: '分享' },
  protéger: { en: 'protect', es: 'proteger', ar: 'حماية', zh: '保护' },
  avancer: { en: 'move forward', es: 'avanzar', ar: 'التقدم', zh: '前进' },
  mesurer: { en: 'measure', es: 'medir', ar: 'قياس', zh: '衡量' },
  vérifier: { en: 'verify', es: 'verificar', ar: 'التحقق', zh: '验证' },
  choisir: { en: 'choose', es: 'elegir', ar: 'اختيار', zh: '选择' },
  créer: { en: 'create', es: 'crear', ar: 'إنشاء', zh: '创建' },
  suivre: { en: 'follow', es: 'seguir', ar: 'متابعة', zh: '跟进' },
  éviter: { en: 'avoid', es: 'evitar', ar: 'تجنب', zh: '避免' },
  améliorer: { en: 'improve', es: 'mejorar', ar: 'تحسين', zh: '改进' },
  renforcer: { en: 'strengthen', es: 'fortalecer', ar: 'تعزيز', zh: '加强' },
  présenter: { en: 'present', es: 'presentar', ar: 'تقديم', zh: '展示' },
  découvrir: { en: 'discover', es: 'descubrir', ar: 'اكتشاف', zh: '探索' },
  répondre: { en: 'answer', es: 'responder', ar: 'الرد', zh: '回答' },
  gagner: { en: 'earn', es: 'ganar', ar: 'تحقيق', zh: '获得' },
  perdre: { en: 'lose', es: 'perder', ar: 'خسارة', zh: '失去' },
  définir: { en: 'define', es: 'definir', ar: 'تحديد', zh: '定义' },
  analyser: { en: 'analyze', es: 'analizar', ar: 'تحليل', zh: '分析' },
  appliquer: { en: 'apply', es: 'aplicar', ar: 'تطبيق', zh: '应用' },
};

function preserveInitialCase(source: string, replacement: string): string {
  if (!source || !replacement) return replacement;
  if (source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function escapeRx(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function translateHeadingOffline(headingText: string, targetLang: PdfLanguageCode): string {
  const clean = headingText.replace(/^#{1,4}\s*/, '').trim();
  for (const entry of HEADING_TRANSLATIONS) {
    if (entry.rx.test(clean)) {
      return entry.map[targetLang];
    }
  }
  return translateTextOffline(clean, targetLang, 'fr');
}

export function translateTextOffline(
  text: string,
  targetLang: PdfLanguageCode,
  sourceLang: PdfLanguageCode = 'fr'
): string {
  if (!text) return '';
  if (targetLang === sourceLang) return text;

  // Preserve pure Arabic scripture quotes untouched when translating into other languages
  const hasRichArabicBlock = /[\u0600-\u06FF]{8,}/.test(text);
  const arabicBlocks: string[] = [];
  let working = text;

  if (hasRichArabicBlock && targetLang !== 'ar') {
    working = working.replace(/(«[\u0600-\u06FF\s،؛ـ؟.:ﷺ]*»|[\u0600-\u06FF\s،؛ـ؟.:ﷺ]{8,})/g, (match) => {
      const idx = arabicBlocks.push(match) - 1;
      return `@@AR_BLOCK_${idx}@@`;
    });
  }

  // Handle line-by-line to keep markdown ### headings and - bullets structurally intact
  const translatedLines = working.split('\n').map((rawLine) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return '';

    const headingMatch = trimmed.match(/^(#{1,4}\s+)(.+)$/);
    if (headingMatch) {
      return `${headingMatch[1]}${translateHeadingOffline(headingMatch[2], targetLang)}`;
    }

    const bulletMatch = trimmed.match(/^([-*]\s+)(.+)$/);
    const prefix = bulletMatch ? bulletMatch[1] : '';
    let body = bulletMatch ? bulletMatch[2] : trimmed;

    if (targetLang !== 'fr') {
      const tCode = targetLang as Exclude<PdfLanguageCode, 'fr'>;

      // 1. Multi-word phrase pass (longest first)
      for (const [phrase, translations] of PHRASE_DICT) {
        const rx = new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRx(phrase)})(?![\\p{L}\\p{N}])`, 'giu');
        body = body.replace(rx, (_full, sep, match) => `${sep}${preserveInitialCase(match, translations[tCode])}`);
      }

      // 2. Single-word dictionary pass
      body = body.replace(/[\p{L}’']+/gu, (token) => {
        const lower = token.toLowerCase();
        const entry = WORD_DICT[lower];
        if (!entry) return token;
        const rep = entry[tCode];
        if (rep === undefined) return token;
        if (rep === '') return '';
        return preserveInitialCase(token, rep);
      });

      // Clean extra spaces produced when removing articles in Arabic/Chinese
      body = body
        .replace(/\s{2,}/g, ' ')
        .replace(/الـ\s+/g, 'ال')
        .replace(/\s+([.,;:!?])/g, '$1')
        .trim();
    }

    return `${prefix}${body}`;
  });

  let joined = translatedLines.join('\n');
  if (arabicBlocks.length > 0) {
    joined = joined.replace(/@@AR_BLOCK_(\d+)@@/g, (_, idxStr) => arabicBlocks[Number(idxStr)] || '');
  }
  return joined;
}

export function getTranslatedBookForPdfOffline(book: Book, targetLang: PdfLanguageCode): Book {
  const sourceLang = detectLanguageCode(book.language);
  const fingerprint = computeBookFingerprint(book);

  // 1. Reuse persisted AI or offline snapshot if available and matching current book
  const cached = book.translations?.[targetLang];
  if (cached && cached.sourceFingerprint === fingerprint && cached.chapters.length === book.chapters.length) {
    return applySnapshotToBook(book, cached);
  }

  // 2. Source already in target language -> keep original untouched
  if (sourceLang === targetLang) {
    return book;
  }

  // 3. Reuse cached snapshot even if fingerprint slightly differs when genuinely offline as last cached version? Better re-run offline pass on live chapters so edits show up immediately.
  const ui = PDF_UI_STRINGS[targetLang];
  const chapters: Chapter[] = (book.chapters || []).map((ch) => ({
    ...ch,
    title: translateTextOffline(ch.title || '', targetLang, sourceLang),
    epigraph: ch.epigraph ? translateTextOffline(ch.epigraph, targetLang, sourceLang) : undefined,
    paragraphs: (ch.paragraphs || []).map((p) => translateTextOffline(p, targetLang, sourceLang)),
    scenes: (ch.scenes || []).map((sc) => ({
      ...sc,
      caption: sc.caption ? translateTextOffline(sc.caption, targetLang, sourceLang) : undefined,
    })),
  }));

  return {
    ...book,
    title: translateTextOffline(book.title || '', targetLang, sourceLang),
    subtitle: book.subtitle ? translateTextOffline(book.subtitle, targetLang, sourceLang) : undefined,
    description: translateTextOffline(book.description || '', targetLang, sourceLang),
    generalIntroduction: book.generalIntroduction
      ? translateTextOffline(book.generalIntroduction, targetLang, sourceLang)
      : undefined,
    generalConclusion: book.generalConclusion
      ? translateTextOffline(book.generalConclusion, targetLang, sourceLang)
      : undefined,
    glossary: book.glossary?.map((g) => ({
      term: translateTextOffline(g.term, targetLang, sourceLang),
      definition: translateTextOffline(g.definition, targetLang, sourceLang),
    })),
    bibliography: book.bibliography?.map((b) => translateTextOffline(b, targetLang, sourceLang)),
    targetAudience: translateTextOffline(book.targetAudience || ui.audienceLabel, targetLang, sourceLang),
    language: PDF_LANGUAGE_OPTIONS.find((l) => l.code === targetLang)?.nativeName || book.language,
    chapters,
  };
}

function countFrenchSnapshotSignals(text: string): number {
  const s = (text || '').toLowerCase();
  if (!s) return 0;
  const rx = /\b(?:chapitre|ouvrage|aujourd['’]hui|pourquoi|beaucoup|avec|dans|pour|vous|nous|cette|ces|cet|c['’]est|qu['’]il|qu['’]elle|qu['’]on|être|avoir|faut|peut|pouvez|pouvons|avons|sommes|mise\s+en\s+[œo]uvre|avant-propos|conclusions?|résumé|méthode|chaque|semaine|journées?|faute|sans\s+aucun|grâce\s+à|afin\s+de|parce\s+que|lorsque|puisque|ainsi|toujours|jamais|seulement|vraiment|cependant|toutefois|résultats?|étapes?|activités?|maîtriser)\b/gi;
  const matches = s.match(rx);
  return matches ? matches.length : 0;
}

function isFieldLikelyUntranslated(
  src: string,
  out: string,
  targetLang: PdfLanguageCode,
  sourceLang: PdfLanguageCode
): boolean {
  const cleanSrc = (src || '').trim();
  const cleanOut = (out || '').trim();
  if (!cleanSrc) return false;
  if (!cleanOut) return true;
  if (targetLang === 'fr' || targetLang === sourceLang) return false;

  if (targetLang === 'ar') {
    const arChars = (cleanOut.match(/[\u0600-\u06FF]/g) || []).length;
    if (cleanOut.length >= 20 && arChars < Math.min(8, Math.floor(cleanOut.length * 0.15))) return true;
  } else if (targetLang === 'zh') {
    const zhChars = (cleanOut.match(/[\u4E00-\u9FFF]/g) || []).length;
    if (cleanOut.length >= 12 && zhChars < Math.min(4, Math.floor(cleanOut.length * 0.12))) return true;
  }

  const stripped = cleanOut.replace(/«[\u0600-\u06FF\s،؛ـ؟.:ﷺ]*»/g, ' ').trim();
  if (cleanSrc.length >= 18 && stripped.toLowerCase() === cleanSrc.toLowerCase()) {
    return true;
  }
  if (targetLang === 'en' || targetLang === 'es') {
    const srcSignals = countFrenchSnapshotSignals(cleanSrc);
    const outSignals = countFrenchSnapshotSignals(stripped);
    if (srcSignals >= 1 && outSignals >= Math.max(2, Math.ceil(srcSignals * 0.35))) return true;
    if (outSignals >= 3) return true;
  }
  return false;
}

function isSnapshotLikelyUntranslated(book: Book, snap: BookTranslationSnapshot): boolean {
  const sourceLang = detectLanguageCode(book.language);
  if (snap.targetLang === sourceLang || snap.targetLang === 'fr') return false;
  if (!Array.isArray(snap.chapters) || snap.chapters.length !== (book.chapters || []).length) {
    return true;
  }

  if (book.title && isFieldLikelyUntranslated(book.title, snap.title, snap.targetLang, sourceLang)) return true;
  if (book.description && isFieldLikelyUntranslated(book.description, snap.description, snap.targetLang, sourceLang)) return true;
  if (
    book.generalIntroduction &&
    isFieldLikelyUntranslated(book.generalIntroduction, snap.generalIntroduction || '', snap.targetLang, sourceLang)
  ) {
    return true;
  }
  if (
    book.generalConclusion &&
    isFieldLikelyUntranslated(book.generalConclusion, snap.generalConclusion || '', snap.targetLang, sourceLang)
  ) {
    return true;
  }

  for (let i = 0; i < Math.min(book.chapters.length, snap.chapters.length); i++) {
    const srcCh = book.chapters[i];
    const trCh = snap.chapters[i];
    if (!trCh) return true;
    if (srcCh.title && isFieldLikelyUntranslated(srcCh.title, trCh.title || '', snap.targetLang, sourceLang)) {
      return true;
    }
    const pSrc = srcCh.paragraphs?.[0] || '';
    const pOut = trCh.paragraphs?.[0] || '';
    if (pSrc.length >= 25 && isFieldLikelyUntranslated(pSrc, pOut, snap.targetLang, sourceLang)) {
      return true;
    }
  }
  return false;
}

export function applySnapshotToBook(book: Book, snap: BookTranslationSnapshot): Book {
  const ui = PDF_UI_STRINGS[snap.targetLang];
  const langMeta = PDF_LANGUAGE_OPTIONS.find((l) => l.code === snap.targetLang);

  const translatedChapters: Chapter[] = (book.chapters || []).map((ch, idx) => {
    const tCh = snap.chapters.find((c) => c.number === ch.number) || snap.chapters[idx];
    if (!tCh) return ch;
    return {
      ...ch,
      title: tCh.title || ch.title,
      epigraph: tCh.epigraph ?? ch.epigraph,
      paragraphs:
        Array.isArray(tCh.paragraphs) && tCh.paragraphs.length > 0 ? tCh.paragraphs : ch.paragraphs,
      scenes: (ch.scenes || []).map((sc, sIdx) => ({
        ...sc,
        caption: tCh.captions?.[sIdx] || sc.caption,
      })),
    };
  });

  const translatedCharacters =
    Array.isArray(snap.characters) && snap.characters.length > 0 && Array.isArray(book.characters)
      ? book.characters.map((ch, idx) => {
          const tr = snap.characters!.find((c) => c.id === ch.id) || snap.characters![idx];
          if (!tr) return ch;
          return {
            ...ch,
            role: tr.role || ch.role,
            age: tr.age || ch.age,
            appearance: tr.appearance || ch.appearance,
            clothing: tr.clothing || ch.clothing,
            distinctiveFeatures: tr.distinctiveFeatures || ch.distinctiveFeatures,
          };
        })
      : book.characters;

  return {
    ...book,
    title: snap.title || book.title,
    subtitle: snap.subtitle ?? book.subtitle,
    description: snap.description || book.description,
    generalIntroduction: snap.generalIntroduction ?? book.generalIntroduction,
    generalConclusion: snap.generalConclusion ?? book.generalConclusion,
    glossary: snap.glossary ?? book.glossary,
    bibliography: snap.bibliography ?? book.bibliography,
    targetAudience: snap.targetAudience || book.targetAudience || ui.audienceLabel,
    characters: translatedCharacters,
    language: langMeta?.nativeName || book.language,
    chapters: translatedChapters,
  };
}

/**
 * Resolves a translated copy of the book for PDF/EPUB/TXT export:
 * - Uses persisted AI translation snapshot if cached & clean (works 100% offline!).
 * - When online and preferAiOnline is true, translates cleanly in chunked batches via /api/translate-book
 *   (with a 90s timeout per chunk) and persists onto book.translations[targetLang].
 * - Rejects cleanly if online AI translation fails so we never silently mix French into an exported book.
 * - Falls back to local dictionary only when offline or preferAiOnline === false.
 */
export async function resolveTranslatedBookForPdf(
  book: Book,
  targetLang: PdfLanguageCode,
  options?: {
    preferAiOnline?: boolean;
    onUpdateBook?: (updated: Book) => void;
    onProgress?: (msg: string) => void;
  }
): Promise<{ translatedBook: Book; snapshot?: BookTranslationSnapshot }> {
  const sourceLang = detectLanguageCode(book.language);
  const fingerprint = computeBookFingerprint(book);

  if (sourceLang === targetLang) {
    return { translatedBook: book };
  }

  const isOnline =
    typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  const preferAiOnline = options?.preferAiOnline !== false;

  const existing = book.translations?.[targetLang];
  if (
    existing &&
    existing.sourceFingerprint === fingerprint &&
    existing.chapters.length === book.chapters.length &&
    (existing.mode === 'ai' || !isOnline || !preferAiOnline) &&
    !isSnapshotLikelyUntranslated(book, existing)
  ) {
    return { translatedBook: applySnapshotToBook(book, existing), snapshot: existing };
  }

  if (preferAiOnline && isOnline && typeof fetch === 'function') {
    const langMeta = PDF_LANGUAGE_OPTIONS.find((l) => l.code === targetLang);
    const langDisplay = langMeta?.nativeName || targetLang;
    const allChapters = (book.chapters || []).map((c) => ({
      number: c.number,
      title: c.title,
      epigraph: c.epigraph || '',
      paragraphs: c.paragraphs || [],
      captions: (c.scenes || []).map((s) => s.caption || '').filter(Boolean),
    }));

    const CHUNK_SIZE = 3;
    const chunks: Array<typeof allChapters> = [];
    if (allChapters.length === 0) {
      chunks.push([]);
    } else {
      for (let i = 0; i < allChapters.length; i += CHUNK_SIZE) {
        chunks.push(allChapters.slice(i, i + CHUNK_SIZE));
      }
    }

    let mergedMeta: Omit<BookTranslationSnapshot, 'targetLang' | 'sourceFingerprint' | 'mode' | 'chapters' | 'updatedAt'> | null = null;
    const mergedChapters: TranslatedChapterSnapshot[] = [];

    for (let idx = 0; idx < chunks.length; idx++) {
      const chGroup = chunks[idx];
      const startNo = chGroup[0]?.number ?? 1;
      const endNo = chGroup[chGroup.length - 1]?.number ?? startNo;
      options?.onProgress?.(
        allChapters.length > 0
          ? `Traduction (${langDisplay}) : chapitres ${startNo}-${endNo}/${allChapters.length}...`
          : `Traduction (${langDisplay})...`
      );

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 90000);
      let res: Response;
      try {
        res = await fetch('/api/translate-book', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            skipMeta: idx > 0,
            sourceLang,
            targetLang,
            ...(idx === 0
              ? {
                  title: book.title,
                  subtitle: book.subtitle || '',
                  description: book.description || '',
                  generalIntroduction: book.generalIntroduction || '',
                  generalConclusion: book.generalConclusion || '',
                  glossary: book.glossary || [],
                  bibliography: book.bibliography || [],
                  targetAudience: book.targetAudience || '',
                  characters: (book.characters || []).map((c) => ({
                    id: c.id,
                    role: c.role,
                    age: c.age,
                    appearance: c.appearance,
                    clothing: c.clothing,
                    distinctiveFeatures: c.distinctiveFeatures,
                  })),
                }
              : {}),
            chapters: chGroup,
          }),
        });
      } catch (err: any) {
        clearTimeout(timer);
        if (err?.name === 'AbortError') {
          throw new Error(
            `Délai dépassé lors de la traduction vers ${langDisplay} (chapitres ${startNo}-${endNo}). Veuillez réessayer.`
          );
        }
        throw new Error(
          `Erreur réseau lors de la traduction vers ${langDisplay} : ${err?.message || 'connexion interrompue'}`
        );
      }
      clearTimeout(timer);

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok || !data?.success || !data.translation) {
        throw new Error(
          data?.error ||
            `Impossible de traduire intégralement le livre vers ${langDisplay} pour le moment.`
        );
      }

      if (idx === 0) {
        mergedMeta = {
          title: data.translation.title || book.title,
          subtitle: data.translation.subtitle ?? book.subtitle,
          description: data.translation.description || book.description,
          generalIntroduction: data.translation.generalIntroduction ?? book.generalIntroduction,
          generalConclusion: data.translation.generalConclusion ?? book.generalConclusion,
          glossary: Array.isArray(data.translation.glossary) ? data.translation.glossary : book.glossary,
          bibliography: Array.isArray(data.translation.bibliography) ? data.translation.bibliography : book.bibliography,
          targetAudience: data.translation.targetAudience || book.targetAudience,
          characters: Array.isArray(data.translation.characters) ? data.translation.characters : undefined,
        };
      }

      if (Array.isArray(data.translation.chapters)) {
        mergedChapters.push(...(data.translation.chapters as TranslatedChapterSnapshot[]));
      }
    }

    const snap: BookTranslationSnapshot = {
      targetLang,
      sourceFingerprint: fingerprint,
      mode: 'ai',
      title: mergedMeta?.title || book.title,
      subtitle: mergedMeta?.subtitle ?? book.subtitle,
      description: mergedMeta?.description || book.description,
      generalIntroduction: mergedMeta?.generalIntroduction ?? book.generalIntroduction,
      generalConclusion: mergedMeta?.generalConclusion ?? book.generalConclusion,
      glossary: mergedMeta?.glossary ?? book.glossary,
      bibliography: mergedMeta?.bibliography ?? book.bibliography,
      targetAudience: mergedMeta?.targetAudience || book.targetAudience,
      characters: mergedMeta?.characters,
      chapters: mergedChapters,
      updatedAt: new Date().toISOString(),
    };

    const updatedBook: Book = {
      ...book,
      translations: {
        ...(book.translations || {}),
        [targetLang]: snap,
      },
      updatedAt: new Date().toISOString(),
    };
    options?.onUpdateBook?.(updatedBook);
    return { translatedBook: applySnapshotToBook(updatedBook, snap), snapshot: snap };
  }

  return { translatedBook: getTranslatedBookForPdfOffline(book, targetLang) };
}
