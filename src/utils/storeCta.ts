import { Book, PdfLanguageCode } from '../types/book';
import { detectLanguageCode } from './offlineTranslator';

export const STORE_DEFAULTS_STORAGE_KEY = 'alias_author_store_defaults_v1';

export function sanitizeStoreUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^(?:javascript|data|vbscript|file):/i.test(trimmed)) return '';

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (!parsed.hostname || !parsed.hostname.includes('.')) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function getBookStoreLabel(
  book: Pick<Book, 'storeName' | 'storeUrl' | 'authorName' | 'language'>,
  langOverride?: PdfLanguageCode
): string {
  const explicit = (book.storeName || '').trim();
  if (explicit) return explicit;

  const cleanUrl = sanitizeStoreUrl(book.storeUrl);
  if (cleanUrl) {
    try {
      const host = new URL(cleanUrl).hostname.replace(/^www\./i, '');
      if (host) return host;
    } catch {
      // ignore
    }
  }

  const author = (book.authorName || '').trim();
  const langCode = langOverride || detectLanguageCode(book.language);
  if (langCode === 'en') return author ? `${author}'s Store` : 'Official Store';
  if (langCode === 'es') return author ? `Tienda de ${author}` : 'Tienda oficial';
  if (langCode === 'ar') return author ? `متجر ${author}` : 'المتجر الرسمي';
  if (langCode === 'zh') return author ? `${author} 的官方商店` : '官方商店';
  return author ? `Boutique de ${author}` : 'Boutique officielle';
}

export function hasConfiguredBookStore(
  book: Pick<Book, 'storeName' | 'storeUrl'>
): boolean {
  return Boolean((book.storeName || '').trim() || sanitizeStoreUrl(book.storeUrl));
}

export function buildBookStoreCtaParagraphs(
  book: Book,
  langOverride?: PdfLanguageCode
): {
  sectionTitle: string;
  headline: string;
  paragraphs: string[];
  buttonLabel: string;
  storeUrl: string;
  storeLabel: string;
} | null {
  const cleanUrl = sanitizeStoreUrl(book.storeUrl);
  const explicitName = (book.storeName || '').trim();
  if (!cleanUrl && !explicitName) return null;

  const langCode = langOverride || detectLanguageCode(book.language);
  const storeLabel = getBookStoreLabel(book, langCode);
  const author = (book.authorName || '').trim();
  const isFormation = book.type === 'formation';

  if (langCode === 'en') {
    return {
      sectionTitle: 'Official Store & Next Steps',
      headline: `Continue with ${storeLabel}`,
      paragraphs: [
        `Thank you for reading "${book.title}". If you found real value in these pages, explore our complete catalog of ${isFormation ? 'training programs, workbooks, and practical guides' : 'books, editions, and complementary resources'} on ${storeLabel}.`,
        author
          ? `Visit ${author}'s official storefront to access new releases, bonus materials, and upcoming editions directly.`
          : 'Visit our official storefront to discover new releases, exclusive bundles, and practical resources.',
        cleanUrl ? `Official Store: ${cleanUrl}` : `Find our collection on: ${storeLabel}`,
      ],
      buttonLabel: `Visit ${storeLabel}`,
      storeUrl: cleanUrl,
      storeLabel,
    };
  }

  if (langCode === 'es') {
    return {
      sectionTitle: 'Tienda Oficial y Próximos Pasos',
      headline: `Continúa en ${storeLabel}`,
      paragraphs: [
        `Gracias por leer « ${book.title} ». Si este libro te ha aportado valor práctico, descubre nuestro catálogo completo de ${isFormation ? 'formaciones digitales y manuales prácticos' : 'libros y recursos complementarios'} en ${storeLabel}.`,
        author
          ? `Accede directamente a la tienda oficial de ${author} para conocer las novedades y próximos lanzamientos.`
          : 'Accede directamente a nuestra tienda oficial para descubrir novedades y recursos exclusivos.',
        cleanUrl ? `Tienda oficial : ${cleanUrl}` : `Encuéntranos en : ${storeLabel}`,
      ],
      buttonLabel: `Visitar ${storeLabel}`,
      storeUrl: cleanUrl,
      storeLabel,
    };
  }

  if (langCode === 'ar') {
    return {
      sectionTitle: 'المتجر الرسمي والخطوات التالية',
      headline: `تابع رحلتك عبر ${storeLabel}`,
      paragraphs: [
        `شكرًا لقراءتك «${book.title}». إذا وجدت في هذا الكتاب فائدة عملية حقيقية، ندعوك لاستكشاف مجموعتنا الكاملة من ${isFormation ? 'البرامج التدريبية والكتيبات التطبيقية' : 'الكتب والأدلة والموارد الإضافية'} مباشرةً على ${storeLabel}.`,
        author
          ? `تفضّل بزيارة المتجر الرسمي للمؤلف ${author} للاطلاع على أحدث الإصدارات والمحتويات الحصرية.`
          : 'تفضّل بزيارة متجرنا الرسمي للاطلاع على أحدث الإصدارات والمجموعات المتكاملة.',
        cleanUrl ? `رابط المتجر الرسمي: ${cleanUrl}` : `متوفر على: ${storeLabel}`,
      ],
      buttonLabel: `زيارة ${storeLabel}`,
      storeUrl: cleanUrl,
      storeLabel,
    };
  }

  if (langCode === 'zh') {
    return {
      sectionTitle: '官方商店与延伸资源',
      headline: `前往 ${storeLabel} 探索更多内容`,
      paragraphs: [
        `感谢阅读《${book.title}》。如果本书为您带来了切实启发，欢迎前往 ${storeLabel} 浏览我们完整的${isFormation ? '实战培训课程、练习手册与实用指南' : '图书系列与配套学习资源'}目录。`,
        author
          ? `访问 ${author} 的官方商店，第一时间获取最新作品、专享资料包及后续出版计划。`
          : '访问我们的官方商店，获取最新出版物、精选合集及实用拓展资源。',
        cleanUrl ? `官方商店直达链接：${cleanUrl}` : `官方商店：${storeLabel}`,
      ],
      buttonLabel: `访问 ${storeLabel}`,
      storeUrl: cleanUrl,
      storeLabel,
    };
  }

  return {
    sectionTitle: 'Pour aller plus loin & Boutique officielle',
    headline: `Retrouvez toute la collection sur ${storeLabel}`,
    paragraphs: [
      `Merci d’avoir lu « ${book.title} ». Si cet ouvrage vous a apporté des réponses claires et concrètes, vous pouvez passer à l’étape suivante dès maintenant en découvrant ${isFormation ? 'nos autres formations complètes, cahiers d’exercices et guides pratiques' : 'nos autres livres, guides et ressources complémentaires'} directement sur ${storeLabel}.`,
      author
        ? `Rendez-vous sur la boutique officielle de ${author} pour accéder aux nouveautés, coffrets thématiques et prochains ouvrages publiés.`
        : 'Rendez-vous sur notre boutique officielle pour accéder aux nouveautés, packs complets et ressources complémentaires.',
      cleanUrl
        ? `Accès direct à la boutique : ${cleanUrl}`
        : `Disponible sur la boutique : ${storeLabel}`,
    ],
    buttonLabel: `Accéder à ${storeLabel}`,
    storeUrl: cleanUrl,
    storeLabel,
  };
}

export function loadSavedStoreDefaults(): { storeName: string; storeUrl: string } {
  if (typeof window === 'undefined') return { storeName: '', storeUrl: '' };
  try {
    const raw = window.localStorage.getItem(STORE_DEFAULTS_STORAGE_KEY);
    if (!raw) return { storeName: '', storeUrl: '' };
    const parsed = JSON.parse(raw);
    return {
      storeName: typeof parsed?.storeName === 'string' ? parsed.storeName : '',
      storeUrl: typeof parsed?.storeUrl === 'string' ? parsed.storeUrl : '',
    };
  } catch {
    return { storeName: '', storeUrl: '' };
  }
}

export function saveStoreDefaults(storeName?: string, storeUrl?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const cleanName = (storeName || '').trim();
    const cleanUrl = sanitizeStoreUrl(storeUrl) || (storeUrl || '').trim();
    if (!cleanName && !cleanUrl) return;
    window.localStorage.setItem(
      STORE_DEFAULTS_STORAGE_KEY,
      JSON.stringify({ storeName: cleanName, storeUrl: cleanUrl })
    );
  } catch {
    // ignore storage failures
  }
}
