import { Book, BookType, PdfLanguageCode } from '../types/book';
import { detectLanguageCode } from './offlineTranslator';

export interface BookThankYouSection {
  sectionTitle: string;
  headline: string;
  paragraphs: string[];
  signature: string;
}

const BOOK_TYPE_SHORT_HOOK_FR: Record<BookType, string> = {
  roman: 'un roman captivant à dévorer dès ce soir',
  guide: 'le guide pratique pour passer à l’action sans perdre de temps',
  professionnel: 'la méthode claire pour booster vos résultats professionnels',
  religieux: 'une lecture apaisante et éclairante pour le cœur',
  scolaire: 'le manuel clair pour comprendre et réussir plus vite',
  jeunesse: 'une belle histoire pleine de découverte et de valeurs',
  conte: 'un conte inoubliable riche en images et en sagesse',
  philosophie: 'une réflexion lucide qui change votre regard',
  motivation: 'le déclic concret pour reprendre le contrôle de vos objectifs',
  expose: 'un exposé complet et structuré prêt à présenter',
  remede: 'des remèdes naturels simples et utiles au quotidien',
  entretien_physique: 'un programme clair pour retrouver forme et énergie',
  formation: 'une formation complète étape par étape pour maîtriser ce sujet',
  autre: 'un livre essentiel conçu pour aller droit au but',
};

function cleanShortText(raw?: string): string {
  return (raw || '')
    .replace(/\s+/g, ' ')
    .replace(/[#*_`>]+/g, '')
    .trim();
}

/**
 * Always returns a warm, ready-to-display "Thank you for your purchase" section
 * appended to the end of every book (in Reader, PDF, TXT, and HTML exports).
 */
export function buildPurchaseThankYouSection(
  book: Pick<Book, 'title' | 'authorName' | 'language' | 'type' | 'thankYouMessage' | 'publisherName'>,
  langOverride?: PdfLanguageCode
): BookThankYouSection {
  const langCode = langOverride || detectLanguageCode(book.language);
  const title = cleanShortText(book.title) || 'cet ouvrage';
  const author = cleanShortText(book.authorName) || cleanShortText(book.publisherName);
  const customBody = (book.thankYouMessage || '').trim();

  if (customBody) {
    const customParagraphs = customBody
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    const titleMap: Record<PdfLanguageCode, string> = {
      fr: 'Merci pour votre achat',
      en: 'Thank You for Your Purchase',
      es: 'Gracias por su compra',
      ar: 'شكرًا لشرائك هذا الكتاب',
      zh: '感谢您的购买',
    };
    const headlineMap: Record<PdfLanguageCode, string> = {
      fr: 'Toute notre gratitude, cher lecteur',
      en: 'With sincere gratitude',
      es: 'Con toda nuestra gratitud',
      ar: 'مع خالص الشكر والتقدير',
      zh: '诚挚感谢每一位读者',
    };
    const signMap: Record<PdfLanguageCode, string> = {
      fr: author ? `Avec toute ma reconnaissance,\n${author}` : 'Avec toute notre reconnaissance',
      en: author ? `With gratitude,\n${author}` : 'With sincere gratitude',
      es: author ? `Con gratitud,\n${author}` : 'Con sincera gratitud',
      ar: author ? `مع أطيب التحيات،\n${author}` : 'مع أطيب التحيات والتقدير',
      zh: author ? `谨致谢意，\n${author}` : '谨致谢意',
    };
    return {
      sectionTitle: titleMap[langCode] || titleMap.fr,
      headline: headlineMap[langCode] || headlineMap.fr,
      paragraphs: customParagraphs,
      signature: signMap[langCode] || signMap.fr,
    };
  }

  if (langCode === 'en') {
    return {
      sectionTitle: 'Thank You for Your Purchase',
      headline: 'Your trust means everything',
      paragraphs: [
        `Thank you warmly for purchasing and reading "${title}". Every page was crafted with care to give you real value, clarity, and lasting inspiration.`,
        'If this book helped you learn, grow, or move forward on a project, consider leaving a short honest review where you bought it — your feedback helps other readers discover it and supports future editions.',
        'Feel free to keep this copy close, revisit the passages that mattered most to you, and share it with someone who could benefit from it today.',
      ],
      signature: author ? `With sincere gratitude,\n${author}` : 'With sincere gratitude',
    };
  }

  if (langCode === 'es') {
    return {
      sectionTitle: 'Gracias por su compra',
      headline: 'Su confianza es nuestro mayor impulso',
      paragraphs: [
        `Muchas gracias por adquirir y leer « ${title} ». Cada página fue pensada con dedicación para ofrecerle claridad, valor práctico y una lectura memorable.`,
        'Si este libro le ha sido útil o le ha inspirado, una breve opinión sincera en la plataforma donde lo obtuvo ayudará a otros lectores a descubrirlo y respaldará futuras obras.',
        'Guarde este ejemplar cerca de usted, vuelva a sus pasajes favoritos cuando lo necesite y compártalo con quien pueda aprovecharlo hoy.',
      ],
      signature: author ? `Con todo mi agradecimiento,\n${author}` : 'Con todo nuestro agradecimiento',
    };
  }

  if (langCode === 'ar') {
    return {
      sectionTitle: 'شكرًا لشرائك هذا الكتاب',
      headline: 'ثقتكم محلّ تقدير وامتنان كبير',
      paragraphs: [
        `شكرًا جزيلًا لك على اقتناء وقراءة «${title}». لقد أُعدّت كل صفحة بعناية لتقدّم لك قيمة حقيقية ووضوحًا وفائدة عملية تدوم.`,
        'إذا أضاف لك هذا الكتاب معرفة أو خطوة جديدة نحو هدفك، فإن تقييمًا صادقًا وقصيرًا في المكان الذي اشتريته منه يساعد قرّاء آخرين على اكتشافه ويدعم إصداراتنا القادمة.',
        'احتفظ بنسختك قريبًا منك، وارجع إلى الفصول التي لامست احتياجك، وشارك الكتاب مع من ترى أنه قد يستفيد منه.',
      ],
      signature: author ? `مع خالص الامتنان،\n${author}` : 'مع خالص الشكر والامتنان',
    };
  }

  if (langCode === 'zh') {
    return {
      sectionTitle: '感谢您的购买',
      headline: '衷心感谢您的信任与支持',
      paragraphs: [
        `非常感谢您购买并阅读《${title}》。本书的每一页都倾注了诚意，希望能为您带来切实的启发与长久的价值。`,
        '如果这本书对您有所助益，欢迎在购买平台留下一句真诚的评价——您的反馈不仅能帮助更多读者发现好书，也是我们持续创作的重要动力。',
        '欢迎随时回看书中触动您的章节，并将它推荐给身边可能需要的朋友。',
      ],
      signature: author ? `诚挚致谢，\n${author}` : '诚挚致谢',
    };
  }

  return {
    sectionTitle: 'Merci pour votre achat',
    headline: 'Toute notre gratitude pour votre confiance',
    paragraphs: [
      `Merci chaleureusement d’avoir acheté et lu « ${title} ». Chaque page a été pensée avec soin pour vous apporter des repères clairs, concrets et utiles dès aujourd’hui.`,
      'Si cet ouvrage vous a apporté de la valeur, un court avis sincère là où vous l’avez obtenu aidera d’autres lecteurs à le découvrir et soutiendra la création des prochains livres.',
      'Conservez précieusement votre exemplaire, revenez aux passages qui comptent le plus pour vous et partagez-le autour de vous avec celles et ceux à qui il peut être utile.',
    ],
    signature: author ? `Avec toute ma reconnaissance,\n${author}` : 'Avec toute notre reconnaissance',
  };
}

/**
 * Generates a punchy ~10-second promotional voiceover script (~22–30 words)
 * briefly presenting the e-book and directing viewers to the bio link.
 */
export function buildPromoVoiceover10s(
  book: Pick<Book, 'title' | 'subtitle' | 'description' | 'type' | 'language'>,
  langOverride?: PdfLanguageCode
): string {
  const langCode = langOverride || detectLanguageCode(book.language);
  const title = cleanShortText(book.title) || 'cet e-book';
  const hookFr = BOOK_TYPE_SHORT_HOOK_FR[book.type] || BOOK_TYPE_SHORT_HOOK_FR.autre;

  if (langCode === 'en') {
    return `Discover "${title}", the clear, practical ebook designed to give you real results fast. Go to my bio right now to grab the link!`;
  }
  if (langCode === 'es') {
    return `Descubre « ${title} », el ebook claro y práctico pensado para ayudarte a avanzar rápido. ¡Ve a mi bio ahora mismo para encontrar el enlace!`;
  }
  if (langCode === 'ar') {
    return `اكتشف كتاب «${title}»، دليلك العملي والواضح لتحقيق نتائج سريعة. ادخل إلى البايو الآن واضغط على الرابط للحصول على نسختك!`;
  }
  if (langCode === 'zh') {
    return `想快速掌握核心方法吗？来看看《${title}》，清晰实用、直击重点。现在就点开我的简介链接获取电子书吧！`;
  }

  return `Découvre « ${title} », ${hookFr}. Va tout de suite dans ma bio pour trouver le lien et récupérer ton exemplaire !`;
}

export function estimateVoiceoverDuration(text: string): {
  words: number;
  seconds: number;
} {
  const clean = (text || '').trim();
  if (!clean) return { words: 0, seconds: 0 };
  const isCjk = /[\u4e00-\u9fff\u3040-\u30ff]/.test(clean);
  if (isCjk) {
    const chars = clean.replace(/[\s\p{P}]/gu, '').length;
    return { words: chars, seconds: Math.max(3, Math.round(chars / 4.2)) };
  }
  const words = clean.split(/\s+/).filter(Boolean).length;
  // Natural dynamic French/English promo ad read ~2.6 words/second
  const seconds = Math.max(3, Math.round(words / 2.6));
  return { words, seconds };
}

export async function generateAiPromoVoiceover10s(book: Book): Promise<string> {
  const resp = await fetch('/api/generate-promo-voiceover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: book.title,
      subtitle: book.subtitle || '',
      description: (book.description || '').slice(0, 400),
      type: book.type,
      language: book.language || 'Français',
      targetAudience: book.targetAudience || '',
      chapterTitles: (book.chapters || []).slice(0, 6).map((c) => c.title).filter(Boolean),
    }),
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.success || !data?.voiceoverText) {
    throw new Error(
      data?.error || 'Impossible de générer la voix off publicitaire pour le moment.'
    );
  }
  return String(data.voiceoverText).trim();
}
