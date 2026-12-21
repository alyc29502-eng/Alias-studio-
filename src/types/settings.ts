export type AppLanguageCode = 'fr' | 'en' | 'es' | 'ar' | 'zh' | 'pt' | 'de' | 'it';

export type TtsVoiceName = 'Kore' | 'Achernar' | 'Zephyr' | 'Iapetus' | 'Algieba' | 'Achird';

export type TtsVoiceGender = 'female' | 'male';

export type DefaultReaderTheme = 'sepia' | 'light' | 'dark' | 'oled';

export interface AppLanguageOption {
  code: AppLanguageCode;
  nativeName: string;
  frenchName: string;
  shortTag: string;
  bcp47: string;
  bookLanguageLabel: string;
  dir: 'ltr' | 'rtl';
  sampleSpeechText: string;
}

export const APP_LANGUAGE_OPTIONS: AppLanguageOption[] = [
  {
    code: 'fr',
    nativeName: 'Français',
    frenchName: 'Français',
    shortTag: 'FR',
    bcp47: 'fr-FR',
    bookLanguageLabel: 'Français',
    dir: 'ltr',
    sampleSpeechText:
      'Bonjour ! Je suis la voix d’ALIAS, l’application créée par Mamadou Aliou Camara. Heureux de vous accompagner aujourd’hui !',
  },
  {
    code: 'en',
    nativeName: 'English',
    frenchName: 'Anglais',
    shortTag: 'EN',
    bcp47: 'en-US',
    bookLanguageLabel: 'English',
    dir: 'ltr',
    sampleSpeechText:
      'Hello! I am the voice of ALIAS, created by Mamadou Aliou Camara. Happy to assist you today!',
  },
  {
    code: 'es',
    nativeName: 'Español',
    frenchName: 'Espagnol',
    shortTag: 'ES',
    bcp47: 'es-ES',
    bookLanguageLabel: 'Español',
    dir: 'ltr',
    sampleSpeechText:
      '¡Hola! Soy la voz de ALIAS, la aplicación creada por Mamadou Aliou Camara. ¡Encantado de acompañarte hoy!',
  },
  {
    code: 'ar',
    nativeName: 'العربية',
    frenchName: 'Arabe',
    shortTag: 'AR',
    bcp47: 'ar-EG',
    bookLanguageLabel: 'العربية',
    dir: 'rtl',
    sampleSpeechText:
      'مرحباً! أنا صوت تطبيق ALIAS الذي أنشأه Mamadou Aliou Camara. يسعدني مساعدتك اليوم!',
  },
  {
    code: 'zh',
    nativeName: '中文',
    frenchName: 'Chinois',
    shortTag: 'ZH',
    bcp47: 'cmn-CN',
    bookLanguageLabel: '中文',
    dir: 'ltr',
    sampleSpeechText:
      '你好！我是 ALIAS 的语音助手，这个应用由 Mamadou Aliou Camara 创建。很高兴为您服务！',
  },
  {
    code: 'pt',
    nativeName: 'Português',
    frenchName: 'Portugais',
    shortTag: 'PT',
    bcp47: 'pt-BR',
    bookLanguageLabel: 'Português',
    dir: 'ltr',
    sampleSpeechText:
      'Olá! Eu sou a voz do ALIAS, o aplicativo criado por Mamadou Aliou Camara. É um prazer acompanhar você hoje!',
  },
  {
    code: 'de',
    nativeName: 'Deutsch',
    frenchName: 'Allemand',
    shortTag: 'DE',
    bcp47: 'de-DE',
    bookLanguageLabel: 'Deutsch',
    dir: 'ltr',
    sampleSpeechText:
      'Hallo! Ich bin die Stimme von ALIAS, entwickelt von Mamadou Aliou Camara. Schön, dich heute zu begleiten!',
  },
  {
    code: 'it',
    nativeName: 'Italiano',
    frenchName: 'Italien',
    shortTag: 'IT',
    bcp47: 'it-IT',
    bookLanguageLabel: 'Italiano',
    dir: 'ltr',
    sampleSpeechText:
      'Ciao! Sono la voce di ALIAS, l’applicazione creata da Mamadou Aliou Camara. Felice di accompagnarti oggi!',
  },
];

export interface TtsVoiceOption {
  id: TtsVoiceName;
  label: string;
  gender: TtsVoiceGender;
  tone: string;
  badge?: string;
}

export const TTS_VOICE_OPTIONS: TtsVoiceOption[] = [
  {
    id: 'Kore',
    label: 'Kore',
    gender: 'female',
    tone: 'Douce & claire (voix d’origine)',
    badge: 'Originale',
  },
  {
    id: 'Achernar',
    label: 'Achernar',
    gender: 'female',
    tone: 'Très douce & apaisante',
  },
  {
    id: 'Zephyr',
    label: 'Zephyr',
    gender: 'female',
    tone: 'Claire & lumineuse',
  },
  {
    id: 'Iapetus',
    label: 'Iapetus',
    gender: 'male',
    tone: 'Claire & posée',
  },
  {
    id: 'Algieba',
    label: 'Algieba',
    gender: 'male',
    tone: 'Douce & fluide',
  },
  {
    id: 'Achird',
    label: 'Achird',
    gender: 'male',
    tone: 'Chaleureuse & amicale',
  },
];

export function isTtsVoiceName(value: unknown): value is TtsVoiceName {
  return TTS_VOICE_OPTIONS.some((opt) => opt.id === value);
}

export function getTtsVoiceOption(voiceName?: string | null): TtsVoiceOption {
  return TTS_VOICE_OPTIONS.find((opt) => opt.id === voiceName) || TTS_VOICE_OPTIONS[0];
}

export function getTtsVoiceGender(voiceName?: string | null): TtsVoiceGender {
  return getTtsVoiceOption(voiceName).gender;
}

export function buildVoicePresentationText(
  langCode: AppLanguageCode,
  voiceName: TtsVoiceName,
  userProfileName?: string
): string {
  const cleanUser = String(userProfileName || '').trim();
  const hasDistinctUser =
    Boolean(cleanUser) && cleanUser.toLowerCase() !== 'mamadou aliou camara';
  const isFemale = getTtsVoiceGender(voiceName) === 'female';

  switch (langCode) {
    case 'en':
      return hasDistinctUser
        ? `Hello ${cleanUser}! I am ${voiceName}, your voice on ALIAS, created by Mamadou Aliou Camara. I am ready to read your books and talk with you.`
        : `Hello! I am ${voiceName}, your voice on ALIAS, created by Mamadou Aliou Camara. I am ready to read your books and talk with you.`;
    case 'es': {
      const ready = isFemale ? 'lista' : 'listo';
      return hasDistinctUser
        ? `¡Hola ${cleanUser}! Soy ${voiceName}, tu voz en ALIAS, la aplicación creada por Mamadou Aliou Camara. Estoy ${ready} para leer tus libros y conversar contigo.`
        : `¡Hola! Soy ${voiceName}, tu voz en ALIAS, la aplicación creada por Mamadou Aliou Camara. Estoy ${ready} para leer tus libros y conversar contigo.`;
    }
    case 'ar':
      return hasDistinctUser
        ? `مرحباً ${cleanUser}! أنا الصوت ${voiceName} في تطبيق ALIAS الذي أنشأه Mamadou Aliou Camara. يسعدني قراءة كتبك والتحدث معك.`
        : `مرحباً! أنا الصوت ${voiceName} في تطبيق ALIAS الذي أنشأه Mamadou Aliou Camara. يسعدني قراءة كتبك والتحدث معك.`;
    case 'zh':
      return hasDistinctUser
        ? `你好 ${cleanUser}！我是 ${voiceName}，这是由 Mamadou Aliou Camara 创建的 ALIAS 应用语音。我随时准备为您朗读和交流。`
        : `你好！我是 ${voiceName}，这是由 Mamadou Aliou Camara 创建的 ALIAS 应用语音。我随时准备为您朗读和交流。`;
    case 'pt': {
      const ready = isFemale ? 'pronta' : 'pronto';
      return hasDistinctUser
        ? `Olá ${cleanUser}! Eu sou ${voiceName}, a sua voz no ALIAS, o aplicativo criado por Mamadou Aliou Camara. Estou ${ready} para ler seus livros e conversar com você.`
        : `Olá! Eu sou ${voiceName}, a sua voz no ALIAS, o aplicativo criado por Mamadou Aliou Camara. Estou ${ready} para ler seus livros e conversar com você.`;
    }
    case 'de':
      return hasDistinctUser
        ? `Hallo ${cleanUser}! Ich bin ${voiceName}, deine Stimme in ALIAS, entwickelt von Mamadou Aliou Camara. Ich freue mich darauf, dir vorzulesen und mit dir zu sprechen.`
        : `Hallo! Ich bin ${voiceName}, deine Stimme in ALIAS, entwickelt von Mamadou Aliou Camara. Ich freue mich darauf, dir vorzulesen und mit dir zu sprechen.`;
    case 'it': {
      const ready = isFemale ? 'pronta' : 'pronto';
      return hasDistinctUser
        ? `Ciao ${cleanUser}! Sono ${voiceName}, la tua voce su ALIAS, creata da Mamadou Aliou Camara. Sono ${ready} a leggere i tuoi libri e a parlare con te.`
        : `Ciao! Sono ${voiceName}, la tua voce su ALIAS, creata da Mamadou Aliou Camara. Sono ${ready} a leggere i tuoi libri e a parlare con te.`;
    }
    case 'fr':
    default: {
      const ready = isFemale ? 'prête' : 'prêt';
      return hasDistinctUser
        ? `Bonjour ${cleanUser} ! Je suis ${voiceName}, votre voix sur ALIAS, l’application créée par Mamadou Aliou Camara. Je suis ${ready} à lire vos livres et à discuter avec vous.`
        : `Bonjour ! Je suis ${voiceName}, votre voix sur ALIAS, l’application créée par Mamadou Aliou Camara. Je suis ${ready} à lire vos livres et à discuter avec vous.`;
    }
  }
}

export interface AppSettings {
  language: AppLanguageCode;
  audioFollowsAppLanguage: boolean;
  ttsVoice: TtsVoiceName;
  speechRate: number;
  autoSpeakChat: boolean;
  readerSoundEffects: boolean;
  defaultTextDensity: 'courte' | 'moyenne' | 'bien_remplie';
  defaultEnableImages: boolean;
  defaultReaderFontSize: number;
  defaultReaderTheme: DefaultReaderTheme;
  profileName: string;
  profileRole: string;
  profileBio: string;
  profileEmail: string;
  profileAvatar: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  language: 'fr',
  audioFollowsAppLanguage: true,
  ttsVoice: 'Kore',
  speechRate: 1.0,
  autoSpeakChat: false,
  readerSoundEffects: true,
  defaultTextDensity: 'bien_remplie',
  defaultEnableImages: true,
  defaultReaderFontSize: 17,
  defaultReaderTheme: 'sepia',
  profileName: '',
  profileRole: '',
  profileBio: '',
  profileEmail: '',
  profileAvatar: '',
};

export function resolveLanguageOption(code?: string | null): AppLanguageOption {
  const clean = String(code || '').trim().toLowerCase();
  const exact = APP_LANGUAGE_OPTIONS.find((opt) => opt.code === clean);
  if (exact) return exact;
  if (clean.startsWith('en')) return APP_LANGUAGE_OPTIONS[1];
  if (clean.startsWith('es') || clean.includes('esp')) return APP_LANGUAGE_OPTIONS[2];
  if (clean.startsWith('ar') || clean.includes('arab') || clean.includes('عرب')) return APP_LANGUAGE_OPTIONS[3];
  if (clean.startsWith('zh') || clean.startsWith('cmn') || clean.includes('chin') || clean.includes('中文')) return APP_LANGUAGE_OPTIONS[4];
  if (clean.startsWith('pt')) return APP_LANGUAGE_OPTIONS[5];
  if (clean.startsWith('de')) return APP_LANGUAGE_OPTIONS[6];
  if (clean.startsWith('it')) return APP_LANGUAGE_OPTIONS[7];
  return APP_LANGUAGE_OPTIONS[0];
}

export function resolveSpeechBcp47(langInput?: string | null, fallbackCode: AppLanguageCode = 'fr'): string {
  const clean = String(langInput || '').trim();
  if (!clean) return resolveLanguageOption(fallbackCode).bcp47;
  if (/^[a-z]{2,3}-[a-z]{2}$/i.test(clean)) return clean;
  return resolveLanguageOption(clean).bcp47;
}

const FEMALE_BROWSER_VOICE_HINTS = [
  'female',
  'femme',
  'feminine',
  'féminine',
  'woman',
  'mulher',
  'mujer',
  'donna',
  'frau',
  'amelie',
  'amélie',
  'aurelie',
  'aurélie',
  'audrey',
  'brigitte',
  'caroline',
  'celeste',
  'céleste',
  'celine',
  'céline',
  'charline',
  'coralie',
  'denise',
  'eloise',
  'éloïse',
  'hortense',
  'josephine',
  'joséphine',
  'julie',
  'lea',
  'léa',
  'marie',
  'sylvie',
  'vivienne',
  'ariane',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'tessa',
  'ava',
  'allison',
  'susan',
  'zira',
  'aria',
  'jenny',
  'sonia',
  'libby',
  'emma',
  'monica',
  'mónica',
  'paulina',
  'lucia',
  'lucía',
  'sofia',
  'sofía',
  'helena',
  'elena',
  'carmen',
  'elvira',
  'anna',
  'katja',
  'hedda',
  'alice',
  'federica',
  'elsa',
  'isabella',
  'luciana',
  'fernanda',
  'francisca',
  'salma',
  'laila',
  'zariyah',
  'tingting',
  'meijia',
  'xiaoxiao',
  'xiaoyi',
];

const MALE_BROWSER_VOICE_HINTS = [
  'male',
  'homme',
  'masculin',
  'masculine',
  'hombre',
  'homem',
  'uomo',
  'mann',
  'thomas',
  'antoine',
  'henri',
  'paul',
  'nicolas',
  'claude',
  'alain',
  'mathieu',
  'remy',
  'rémy',
  'jerome',
  'jérôme',
  'sebastien',
  'sébastien',
  'francois',
  'françois',
  'bernard',
  'michel',
  'laurent',
  'julien',
  'fabrice',
  'pierre',
  'jean',
  'marc',
  'bruno',
  'louis',
  'florian',
  'gerard',
  'gérard',
  'edouard',
  'édouard',
  'olivier',
  'maxime',
  'vivien',
  'corentin',
  'cedric',
  'cédric',
  'xavier',
  'yves',
  'thierry',
  'jacques',
  'daniel',
  'oliver',
  'arthur',
  'alex',
  'aaron',
  'david',
  'mark',
  'george',
  'guy',
  'william',
  'james',
  'john',
  'robert',
  'michael',
  'christopher',
  'brian',
  'andrew',
  'ryan',
  'eric',
  'adam',
  'nathan',
  'noah',
  'liam',
  'fred',
  'jorge',
  'diego',
  'carlos',
  'enrique',
  'miguel',
  'sergio',
  'manuel',
  'pablo',
  'alvaro',
  'álvaro',
  'arnau',
  'mateo',
  'luca',
  'matteo',
  'giuseppe',
  'antonio',
  'stefan',
  'markus',
  'hans',
  'conrad',
  'killian',
  'kasper',
  'felipe',
  'ricardo',
  'fabio',
  'donato',
  'julio',
  'hamed',
  'tarik',
  'shakir',
  'naayf',
  'salman',
  'fahed',
  'omar',
  'yunxi',
  'yunjian',
  'yunyang',
  'kangkang',
];

function escapeRegexToken(token: string): string {
  return token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesAnyHint(text: string, hints: string[]): boolean {
  return hints.some((hint) => {
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegexToken(hint)}([^\\p{L}\\p{N}]|$)`, 'iu');
    return pattern.test(text);
  });
}

function detectVoiceGender(voice: SpeechSynthesisVoice): TtsVoiceGender | 'unknown' {
  const name = `${voice.name} ${voice.voiceURI}`;
  const hasFemale = matchesAnyHint(name, FEMALE_BROWSER_VOICE_HINTS);
  const hasMale = matchesAnyHint(name, MALE_BROWSER_VOICE_HINTS);
  if (hasMale && !hasFemale) return 'male';
  if (hasFemale && !hasMale) return 'female';
  // Common browser default voices with no gender word in their name are female on Chrome/Android
  const lower = voice.name.toLowerCase();
  if (
    lower.includes('google français') ||
    lower.includes('google francais') ||
    lower.includes('google us english') ||
    lower.includes('google español') ||
    lower.includes('google deutsch') ||
    lower.includes('google italiano') ||
    lower.includes('google português')
  ) {
    return 'female';
  }
  return 'unknown';
}

export interface BrowserVoiceProfile {
  voice: SpeechSynthesisVoice | null;
  pitch: number;
  rateMultiplier: number;
  detectedGender: TtsVoiceGender | 'unknown';
  usedPitchShiftFallback: boolean;
}

const VOICE_PITCH_TUNING: Record<
  TtsVoiceName,
  { matchedPitch: number; shiftedPitch: number; rateMultiplier: number }
> = {
  // Soft & clear female voices
  Kore: { matchedPitch: 1.0, shiftedPitch: 1.24, rateMultiplier: 1.0 },
  Achernar: { matchedPitch: 1.06, shiftedPitch: 1.3, rateMultiplier: 0.96 },
  Zephyr: { matchedPitch: 1.12, shiftedPitch: 1.34, rateMultiplier: 1.03 },
  // Soft & clear male voices (distinct lower register when OS only ships a female voice)
  Iapetus: { matchedPitch: 0.96, shiftedPitch: 0.72, rateMultiplier: 0.98 },
  Algieba: { matchedPitch: 0.9, shiftedPitch: 0.65, rateMultiplier: 0.95 },
  Achird: { matchedPitch: 1.02, shiftedPitch: 0.79, rateMultiplier: 1.0 },
};

function normalizeBcp47Tag(tag?: string | null): string {
  return String(tag || '').trim().replace(/_/g, '-').toLowerCase();
}

function voiceMatchesLanguage(voiceLang: string, targetBcp47: string): boolean {
  const vl = normalizeBcp47Tag(voiceLang);
  const target = normalizeBcp47Tag(targetBcp47);
  if (!vl || !target) return false;
  const prefix = target.split('-')[0];
  const altPrefix = prefix === 'cmn' ? 'zh' : prefix;
  return (
    vl === target ||
    vl.startsWith(`${prefix}-`) ||
    vl === prefix ||
    vl.startsWith(`${altPrefix}-`) ||
    vl === altPrefix
  );
}

export function pickBrowserVoiceForBcp47(
  bcp47: string,
  preferredGender?: TtsVoiceGender
): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return null;
  const target = normalizeBcp47Tag(bcp47);
  const prefix = target.split('-')[0];
  const altPrefix = prefix === 'cmn' ? 'zh' : prefix;

  const langMatches = voices.filter((v) => voiceMatchesLanguage(v.lang, target));

  // Never fall back to a voice from a different language (prevents English voices reading French text)
  if (langMatches.length === 0) return null;

  if (preferredGender) {
    const scored = langMatches
      .map((v) => {
        const g = detectVoiceGender(v);
        const vl = normalizeBcp47Tag(v.lang);
        const nameLower = v.name.toLowerCase();
        let score = 0;
        if (vl === target) score += 8;
        else if (vl.startsWith(`${prefix}-`) || vl === prefix || vl.startsWith(`${altPrefix}-`) || vl === altPrefix) {
          score += 4;
        }
        if (g === preferredGender) score += 30;
        else if (g !== 'unknown' && g !== preferredGender) score -= 25;
        if (nameLower.includes('natural') || nameLower.includes('online') || nameLower.includes('neural')) {
          score += 4;
        }
        if (nameLower.includes('google') && vl.startsWith(prefix)) {
          score += 3;
        }
        return { voice: v, score };
      })
      .sort((a, b) => b.score - a.score);

    if (scored[0]) return scored[0].voice;
  }

  const exactMatch = langMatches.find((v) => normalizeBcp47Tag(v.lang) === target);
  return exactMatch || langMatches[0] || null;
}

export function resolveBrowserVoiceProfile(
  bcp47: string,
  voiceName: TtsVoiceName
): BrowserVoiceProfile {
  const preferredGender = getTtsVoiceGender(voiceName);
  const tuning = VOICE_PITCH_TUNING[voiceName] || VOICE_PITCH_TUNING.Kore;
  const voice = pickBrowserVoiceForBcp47(bcp47, preferredGender);
  const detectedGender: TtsVoiceGender | 'unknown' = voice ? detectVoiceGender(voice) : 'unknown';

  const needsPitchShift =
    preferredGender === 'male'
      ? detectedGender !== 'male'
      : detectedGender === 'male';

  return {
    voice,
    pitch: needsPitchShift ? tuning.shiftedPitch : tuning.matchedPitch,
    rateMultiplier: tuning.rateMultiplier,
    detectedGender,
    usedPitchShiftFallback: needsPitchShift,
  };
}
