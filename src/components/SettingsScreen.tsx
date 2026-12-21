import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Globe,
  Volume2,
  BookOpen,
  Sparkles,
  Check,
  Play,
  Square,
  Loader2,
  RotateCcw,
  Sliders,
  User,
  Camera,
  Trash2,
} from 'lucide-react';
import { useAppSettings } from '../context/AppSettingsContext';
import {
  APP_LANGUAGE_OPTIONS,
  AppLanguageCode,
  buildVoicePresentationText,
  DefaultReaderTheme,
  TTS_VOICE_OPTIONS,
  TtsVoiceName,
} from '../types/settings';
import {
  speakTextSmart,
  stopAllSpeech,
  warmUpBrowserVoices,
} from '../utils/speechPlayback';
import { BiometricSettingsCard } from './BiometricSettingsCard';

interface SettingsScreenProps {
  onBack: () => void;
}

const SPEED_PRESETS = [0.75, 0.9, 1.0, 1.15, 1.3, 1.5];

const PROFILE_COPY: Record<
  AppLanguageCode,
  {
    sectionTitle: string;
    sectionDesc: string;
    uploadPhoto: string;
    changePhoto: string;
    removePhoto: string;
    photoHint: string;
    photoErrorType: string;
    photoErrorLoad: string;
    nameLabel: string;
    namePlaceholder: string;
    roleLabel: string;
    rolePlaceholder: string;
    emailLabel: string;
    emailPlaceholder: string;
    bioLabel: string;
    bioPlaceholder: string;
    syncNote: string;
    voicePreviewLabel: string;
  }
> = {
  fr: {
    sectionTitle: 'Profil personnel',
    sectionDesc: 'Écrivez votre nom, importez votre photo de profil et personnalisez votre fiche d’auteur.',
    uploadPhoto: 'Importer une photo',
    changePhoto: 'Changer la photo',
    removePhoto: 'Retirer',
    photoHint: 'Image JPG, PNG ou WebP recadrée automatiquement en carré.',
    photoErrorType: 'Veuillez choisir une image valide (JPG, PNG ou WebP).',
    photoErrorLoad: 'Impossible de traiter cette image. Essayez un autre fichier.',
    nameLabel: 'Nom complet / Nom d’auteur',
    namePlaceholder: 'Ex. Mamadou Aliou Camara',
    roleLabel: 'Rôle / Spécialité',
    rolePlaceholder: 'Ex. Auteur, enseignant, entrepreneur...',
    emailLabel: 'E-mail de contact',
    emailPlaceholder: 'Ex. nom@exemple.com',
    bioLabel: 'Biographie courte',
    bioPlaceholder: 'Présentez-vous en quelques lignes...',
    syncNote: 'Votre photo et votre nom s’affichent dans Profil et pré-remplissent le nom d’auteur de vos nouveaux livres.',
    voicePreviewLabel: 'Phrase de présentation lue avec la voix choisie :',
  },
  en: {
    sectionTitle: 'Personal Profile',
    sectionDesc: 'Write your name, upload your profile photo, and personalize your author details.',
    uploadPhoto: 'Upload photo',
    changePhoto: 'Change photo',
    removePhoto: 'Remove',
    photoHint: 'JPG, PNG, or WebP image automatically cropped to a square.',
    photoErrorType: 'Please select a valid image file (JPG, PNG, or WebP).',
    photoErrorLoad: 'Could not process this image. Please try another file.',
    nameLabel: 'Full name / Author name',
    namePlaceholder: 'E.g. Mamadou Aliou Camara',
    roleLabel: 'Role / Specialty',
    rolePlaceholder: 'E.g. Author, educator, entrepreneur...',
    emailLabel: 'Contact email',
    emailPlaceholder: 'E.g. name@example.com',
    bioLabel: 'Short bio',
    bioPlaceholder: 'Introduce yourself in a few lines...',
    syncNote: 'Your photo and name appear in Profile and pre-fill the author name on new books.',
    voicePreviewLabel: 'Introduction phrase spoken with the selected voice:',
  },
  es: {
    sectionTitle: 'Perfil personal',
    sectionDesc: 'Escribe tu nombre, sube tu foto de perfil y personaliza tus datos de autor.',
    uploadPhoto: 'Subir foto',
    changePhoto: 'Cambiar foto',
    removePhoto: 'Quitar',
    photoHint: 'Imagen JPG, PNG o WebP recortada automáticamente en cuadrado.',
    photoErrorType: 'Selecciona un archivo de imagen válido.',
    photoErrorLoad: 'No se pudo procesar la imagen. Prueba otro archivo.',
    nameLabel: 'Nombre completo / Autor',
    namePlaceholder: 'Ej. Mamadou Aliou Camara',
    roleLabel: 'Rol / Especialidad',
    rolePlaceholder: 'Ej. Autor, profesor, creador...',
    emailLabel: 'Correo de contacto',
    emailPlaceholder: 'Ej. nombre@ejemplo.com',
    bioLabel: 'Biografía corta',
    bioPlaceholder: 'Preséntate en pocas líneas...',
    syncNote: 'Tu foto y nombre aparecen en Perfil y completan el autor en nuevos libros.',
    voicePreviewLabel: 'Frase de presentación leída con la voz elegida:',
  },
  ar: {
    sectionTitle: 'الملف الشخصي',
    sectionDesc: 'اكتب اسمك وأضف صورتك الشخصية ومعلوماتك كمؤلف.',
    uploadPhoto: 'رفع صورة',
    changePhoto: 'تغيير الصورة',
    removePhoto: 'حذف',
    photoHint: 'صورة JPG أو PNG أو WebP تُقص تلقائياً بشكل مربع.',
    photoErrorType: 'يرجى اختيار صورة صالحة.',
    photoErrorLoad: 'تعذر معالجة الصورة. جرب ملفاً آخر.',
    nameLabel: 'الاسم الكامل / اسم المؤلف',
    namePlaceholder: 'مثال: Mamadou Aliou Camara',
    roleLabel: 'الدور / التخصص',
    rolePlaceholder: 'مثال: مؤلف، معلم...',
    emailLabel: 'البريد الإلكتروني',
    emailPlaceholder: 'name@example.com',
    bioLabel: 'نبذة قصيرة',
    bioPlaceholder: 'عرّف بنفسك في سطور قليلة...',
    syncNote: 'تظهر صورتك واسمك في الملف الشخصي وتُملأ تلقائياً في الكتب الجديدة.',
    voicePreviewLabel: 'جملة التقديم المقروءة بالصوت المختار:',
  },
  zh: {
    sectionTitle: '个人资料',
    sectionDesc: '填写您的姓名、上传头像并完善作者信息。',
    uploadPhoto: '上传头像',
    changePhoto: '更换头像',
    removePhoto: '移除',
    photoHint: '支持 JPG、PNG 或 WebP，自动裁剪为正方形。',
    photoErrorType: '请选择有效的图片文件。',
    photoErrorLoad: '无法处理该图片，请重试。',
    nameLabel: '姓名 / 作者名',
    namePlaceholder: '例如：Mamadou Aliou Camara',
    roleLabel: '角色 / 专长',
    rolePlaceholder: '例如：作者、教师、创作者...',
    emailLabel: '联系邮箱',
    emailPlaceholder: 'name@example.com',
    bioLabel: '个人简介',
    bioPlaceholder: '用几句话介绍您自己...',
    syncNote: '您的头像和姓名将显示在个人页面并自动填入新书作者。',
    voicePreviewLabel: '当前所选语音朗读的介绍语：',
  },
  pt: {
    sectionTitle: 'Perfil pessoal',
    sectionDesc: 'Escreva seu nome, envie sua foto de perfil e personalize seus dados de autor.',
    uploadPhoto: 'Enviar foto',
    changePhoto: 'Trocar foto',
    removePhoto: 'Remover',
    photoHint: 'Imagem JPG, PNG ou WebP recortada em quadrado.',
    photoErrorType: 'Selecione uma imagem válida.',
    photoErrorLoad: 'Não foi possível processar esta imagem.',
    nameLabel: 'Nome completo / Autor',
    namePlaceholder: 'Ex. Mamadou Aliou Camara',
    roleLabel: 'Função / Especialidade',
    rolePlaceholder: 'Ex. Autor, professor...',
    emailLabel: 'E-mail de contato',
    emailPlaceholder: 'nome@exemplo.com',
    bioLabel: 'Biografia curta',
    bioPlaceholder: 'Apresente-se em poucas linhas...',
    syncNote: 'Sua foto e nome aparecem no Perfil e preenchem o autor em novos livros.',
    voicePreviewLabel: 'Frase de apresentação lida com a voz escolhida:',
  },
  de: {
    sectionTitle: 'Persönliches Profil',
    sectionDesc: 'Gib deinen Namen ein, lade ein Profilfoto hoch und ergänze deine Autorendaten.',
    uploadPhoto: 'Foto hochladen',
    changePhoto: 'Foto ändern',
    removePhoto: 'Entfernen',
    photoHint: 'JPG, PNG oder WebP – automatisch quadratisch zugeschnitten.',
    photoErrorType: 'Bitte wähle eine gültige Bilddatei aus.',
    photoErrorLoad: 'Bild konnte nicht verarbeitet werden.',
    nameLabel: 'Vollständiger Name / Autor',
    namePlaceholder: 'Z. B. Mamadou Aliou Camara',
    roleLabel: 'Rolle / Fachgebiet',
    rolePlaceholder: 'Z. B. Autor, Lehrer...',
    emailLabel: 'Kontakt-E-Mail',
    emailPlaceholder: 'name@beispiel.de',
    bioLabel: 'Kurze Biografie',
    bioPlaceholder: 'Stelle dich in wenigen Zeilen vor...',
    syncNote: 'Foto und Name erscheinen im Profil und füllen neue Bücher automatisch aus.',
    voicePreviewLabel: 'Vorstellungssatz mit der gewählten Stimme:',
  },
  it: {
    sectionTitle: 'Profilo personale',
    sectionDesc: 'Scrivi il tuo nome, carica la foto profilo e personalizza i dati autore.',
    uploadPhoto: 'Carica foto',
    changePhoto: 'Cambia foto',
    removePhoto: 'Rimuovi',
    photoHint: 'Immagine JPG, PNG o WebP ritagliata in quadrato.',
    photoErrorType: 'Seleziona un’immagine valida.',
    photoErrorLoad: 'Impossibile elaborare questa immagine.',
    nameLabel: 'Nome completo / Autore',
    namePlaceholder: 'Es. Mamadou Aliou Camara',
    roleLabel: 'Ruolo / Specialità',
    rolePlaceholder: 'Es. Autore, insegnante...',
    emailLabel: 'Email di contatto',
    emailPlaceholder: 'nome@esempio.it',
    bioLabel: 'Breve biografia',
    bioPlaceholder: 'Presentati in poche righe...',
    syncNote: 'Foto e nome appaiono nel Profilo e precompilano l’autore dei nuovi libri.',
    voicePreviewLabel: 'Frase di presentazione letta con la voce scelta:',
  },
};

function processProfileAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('READ_ERROR'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('EMPTY_DATA'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('IMAGE_LOAD_ERROR'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('CANVAS_ERROR'));
          return;
        }
        const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
        const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - side) / 2));
        const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - side) / 2));
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        let output = canvas.toDataURL('image/jpeg', 0.78);
        if (output.length > 240_000) {
          output = canvas.toDataURL('image/jpeg', 0.62);
        }
        resolve(output);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ onBack }) => {
  const { settings, languageOption, updateSettings, resetSettings, t } = useAppSettings();
  const [savedPulse, setSavedPulse] = useState(false);
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [isSpeakingTest, setIsSpeakingTest] = useState(false);
  const [activePreviewVoice, setActivePreviewVoice] = useState<TtsVoiceName | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);
  const [fallbackVoiceNote, setFallbackVoiceNote] = useState<string | null>(null);

  const testAudioRef = useRef<HTMLAudioElement | null>(null);
  const testAbortRef = useRef<AbortController | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const profileCopy = PROFILE_COPY[settings.language] || PROFILE_COPY.fr;
  const activePresentationText = buildVoicePresentationText(
    settings.language,
    settings.ttsVoice,
    settings.profileName
  );

  const flashSaved = () => {
    setSavedPulse(true);
    window.setTimeout(() => setSavedPulse(false), 1400);
  };

  const applySetting = (patch: Parameters<typeof updateSettings>[0]) => {
    updateSettings(patch);
    flashSaved();
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarError(null);
    if (!file.type.startsWith('image/')) {
      setAvatarError(profileCopy.photoErrorType);
      return;
    }
    setIsProcessingAvatar(true);
    try {
      const processed = await processProfileAvatarFile(file);
      applySetting({ profileAvatar: processed });
    } catch {
      setAvatarError(profileCopy.photoErrorLoad);
    } finally {
      setIsProcessingAvatar(false);
    }
  };

  const stopVoiceTest = () => {
    stopAllSpeech(testAbortRef);
    setIsTestingVoice(false);
    setIsSpeakingTest(false);
    setActivePreviewVoice(null);
  };

  useEffect(() => {
    const cleanupVoices = warmUpBrowserVoices();
    return () => {
      cleanupVoices();
      stopAllSpeech(testAbortRef);
    };
  }, []);

  const playVoicePresentation = (voiceOverride?: TtsVoiceName) => {
    const targetVoice = voiceOverride ?? settings.ttsVoice;
    setIsTestingVoice(false);
    setIsSpeakingTest(false);
    setFallbackVoiceNote(null);

    const text = buildVoicePresentationText(
      settings.language,
      targetVoice,
      settings.profileName
    );
    setActivePreviewVoice(targetVoice);

    void speakTextSmart({
      text,
      bcp47: languageOption.bcp47,
      voice: targetVoice,
      rate: settings.speechRate,
      abortRef: testAbortRef,
      onLoading: () => {
        setIsTestingVoice(true);
        setIsSpeakingTest(false);
      },
      onStart: () => {
        setIsTestingVoice(false);
        setIsSpeakingTest(true);
      },
      onEnd: () => {
        setIsTestingVoice(false);
        setIsSpeakingTest(false);
        setActivePreviewVoice(null);
      },
      onError: (msg) => {
        setIsTestingVoice(false);
        setIsSpeakingTest(false);
        setActivePreviewVoice(null);
        setFallbackVoiceNote(msg);
      },
      onBrowserFallbackInfo: ({ voiceName, usedPitchShiftFallback, isMaleRequested }) => {
        if (usedPitchShiftFallback && isMaleRequested) {
          const localName = voiceName ? `« ${voiceName} »` : 'locale';
          setFallbackVoiceNote(
            settings.language === 'en'
              ? `Your device currently has no native male voice in this language, so the tone of ${localName} is lowered automatically. For true studio male voices, upgrade the Gemini API key quota.`
              : `Votre navigateur ne dispose pas de voix masculine native dans cette langue : le ton de la voix ${localName} est abaissé automatiquement. Les vraies voix masculines studio (Iapetus, Algieba, Achird) reviennent dès que le quota Gemini TTS est disponible.`
          );
        } else {
          setFallbackVoiceNote(null);
        }
      },
    });
  };

  const handleTestVoice = () => {
    if (isTestingVoice || isSpeakingTest) {
      stopVoiceTest();
      return;
    }
    playVoicePresentation(settings.ttsVoice);
  };

  const renderToggle = (
    checked: boolean,
    onChange: (next: boolean) => void,
    label: string,
    description: string
  ) => (
    <div className="flex items-start justify-between gap-4 py-3 border-t border-slate-800/80 first:border-t-0 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <div className="text-xs sm:text-sm font-medium text-white">{label}</div>
        <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5 leading-relaxed">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors ${
          checked
            ? 'bg-indigo-600 border-indigo-500'
            : 'bg-slate-800 border-slate-700'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-[1px] ${
            checked ? 'translate-x-5' : 'translate-x-[1px]'
          }`}
        />
      </button>
    </div>
  );

  const themeOptions: Array<{ id: DefaultReaderTheme; label: string; swatch: string }> = [
    { id: 'sepia', label: t('settings.themeSepia'), swatch: 'bg-[#fbf4e4] border-[#d6c2a2]' },
    { id: 'light', label: t('settings.themeLight'), swatch: 'bg-white border-slate-300' },
    { id: 'dark', label: t('settings.themeDark'), swatch: 'bg-[#121929] border-slate-600' },
    { id: 'oled', label: t('settings.themeOled'), swatch: 'bg-black border-slate-700' },
  ];

  const previewThemeClass =
    settings.defaultReaderTheme === 'light'
      ? 'bg-white text-slate-900 border-slate-300'
      : settings.defaultReaderTheme === 'dark'
      ? 'bg-[#121929] text-slate-100 border-slate-700'
      : settings.defaultReaderTheme === 'oled'
      ? 'bg-black text-slate-100 border-slate-700'
      : 'bg-[#fbf4e4] text-[#2e2318] border-[#e2cfa9]';

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-5 max-w-4xl mx-auto w-full pb-28 space-y-6 text-slate-100">
      {/* HEADER */}
      <header className="flex items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 transition-colors shrink-0"
            title={t('common.back')}
            aria-label={t('common.back')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-serif font-bold text-white truncate flex items-center gap-2">
              <Sliders className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>{t('settings.title')}</span>
            </h1>
            <p className="text-xs text-slate-400 truncate mt-0.5">{t('settings.subtitle')}</p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-opacity shrink-0 ${
            savedPulse
              ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 opacity-100'
              : 'bg-slate-900/60 border border-slate-800 text-slate-400 opacity-80'
          }`}
        >
          <Check className="w-3 h-3" />
          <span>{t('common.saved')}</span>
        </span>
      </header>

      {/* 0. PERSONAL PROFILE EDITOR */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-purple-600/20 border border-purple-500/35 flex items-center justify-center shrink-0">
            <User className="w-4 h-4 text-purple-300" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-white">
              {profileCopy.sectionTitle}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              {profileCopy.sectionDesc}
            </p>
          </div>
        </div>

        {/* Avatar Upload Row */}
        <div className="flex flex-wrap items-center gap-4 pt-1">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 border border-slate-700 overflow-hidden flex items-center justify-center shrink-0 shadow-lg shadow-indigo-600/20">
            {settings.profileAvatar ? (
              <img
                src={settings.profileAvatar}
                alt={settings.profileName || 'Profil'}
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-9 h-9 text-white/90" />
            )}
          </div>

          <div className="flex-1 min-w-[200px] space-y-2">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/*"
              onChange={(e) => void handleAvatarUpload(e)}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={isProcessingAvatar}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors shadow-lg shadow-indigo-600/20"
              >
                {isProcessingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                <span>
                  {settings.profileAvatar ? profileCopy.changePhoto : profileCopy.uploadPhoto}
                </span>
              </button>

              {settings.profileAvatar && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarError(null);
                    applySetting({ profileAvatar: '' });
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/50 text-xs font-semibold text-slate-200 hover:text-rose-200 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{profileCopy.removePhoto}</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-400">{profileCopy.photoHint}</p>
            {avatarError && (
              <p className="text-[11px] text-rose-300 font-medium">{avatarError}</p>
            )}
          </div>
        </div>

        {/* Profile Form Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
          <div className="space-y-1">
            <label htmlFor="alias-profile-name" className="block text-xs font-medium text-slate-200">
              {profileCopy.nameLabel}
            </label>
            <input
              id="alias-profile-name"
              type="text"
              maxLength={80}
              value={settings.profileName}
              onChange={(e) => applySetting({ profileName: e.target.value })}
              placeholder={profileCopy.namePlaceholder}
              dir={languageOption.dir}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 focus:border-indigo-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="alias-profile-role" className="block text-xs font-medium text-slate-200">
              {profileCopy.roleLabel}
            </label>
            <input
              id="alias-profile-role"
              type="text"
              maxLength={80}
              value={settings.profileRole}
              onChange={(e) => applySetting({ profileRole: e.target.value })}
              placeholder={profileCopy.rolePlaceholder}
              dir={languageOption.dir}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 focus:border-indigo-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="alias-profile-email" className="block text-xs font-medium text-slate-200">
              {profileCopy.emailLabel}
            </label>
            <input
              id="alias-profile-email"
              type="email"
              maxLength={120}
              value={settings.profileEmail}
              onChange={(e) => applySetting({ profileEmail: e.target.value })}
              placeholder={profileCopy.emailPlaceholder}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 focus:border-indigo-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="alias-profile-bio" className="block text-xs font-medium text-slate-200">
              {profileCopy.bioLabel}
            </label>
            <textarea
              id="alias-profile-bio"
              rows={2}
              maxLength={320}
              value={settings.profileBio}
              onChange={(e) => applySetting({ profileBio: e.target.value })}
              placeholder={profileCopy.bioPlaceholder}
              dir={languageOption.dir}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 focus:border-indigo-500 focus:outline-none text-sm text-white placeholder:text-slate-500 resize-none leading-relaxed"
            />
          </div>
        </div>

        <p className="text-[11px] text-slate-400 leading-relaxed">{profileCopy.syncNote}</p>
      </section>

      {/* 1. LANGUAGE SELECTION */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/35 flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-white">
              {t('settings.langSectionTitle')}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              {t('settings.langSectionDesc')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {APP_LANGUAGE_OPTIONS.map((opt) => {
            const isSelected = settings.language === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => {
                  stopVoiceTest();
                  applySetting({ language: opt.code });
                }}
                className={`p-3 rounded-2xl border text-left transition-colors flex flex-col gap-1 min-w-0 ${
                  isSelected
                    ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-md shadow-indigo-600/10'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-indigo-300">
                    {opt.shortTag}
                  </span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                </div>
                <span className="text-sm font-semibold truncate">{opt.nativeName}</span>
                <span className="text-[10px] text-slate-400 truncate">{opt.frenchName}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. AUDIO & VOICE */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/35 flex items-center justify-center shrink-0">
              <Volume2 className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-white">
                {t('settings.audioSectionTitle')}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {t('settings.audioSectionDesc')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleTestVoice()}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 ${
              isSpeakingTest
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/20'
            }`}
          >
            {isTestingVoice ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{t('settings.testingVoiceBtn')}</span>
              </>
            ) : isSpeakingTest ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                <span>{t('settings.stopVoiceBtn')}</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>
                  {t('settings.testVoiceBtn')} ({languageOption.shortTag})
                </span>
              </>
            )}
          </button>
        </div>

        <div className="space-y-3 pt-1">
          {renderToggle(
            settings.audioFollowsAppLanguage,
            (next) => applySetting({ audioFollowsAppLanguage: next }),
            t('settings.audioFollowsAppLabel'),
            t('settings.audioFollowsAppDesc')
          )}

          {/* Voice picker */}
          <div className="pt-3 border-t border-slate-800/80 space-y-3.5">
            <div className="text-xs sm:text-sm font-medium text-white">
              {t('settings.voiceLabel')}
            </div>

            {(
              [
                {
                  gender: 'female' as const,
                  heading:
                    settings.language === 'en'
                      ? 'Female voices (soft & clear)'
                      : 'Voix féminines (douces & claires)',
                  accent: 'text-emerald-300',
                  activeCard: 'bg-emerald-500/15 border-emerald-500/60 text-white',
                  iconColor: 'text-emerald-300',
                },
                {
                  gender: 'male' as const,
                  heading:
                    settings.language === 'en'
                      ? 'Male voices (similar, soft & clear)'
                      : 'Voix masculines (similaires, douces & claires)',
                  accent: 'text-sky-300',
                  activeCard: 'bg-sky-500/15 border-sky-500/60 text-white',
                  iconColor: 'text-sky-300',
                },
              ]
            ).map((group) => (
              <div key={group.gender} className="space-y-2">
                <div className={`text-[11px] font-semibold tracking-wide ${group.accent}`}>
                  {group.heading}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {TTS_VOICE_OPTIONS.filter((v) => v.gender === group.gender).map((v) => {
                    const active = settings.ttsVoice === v.id;
                    const isThisLoading = isTestingVoice && activePreviewVoice === v.id;
                    const isThisSpeaking = isSpeakingTest && activePreviewVoice === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          if (isThisLoading || isThisSpeaking) {
                            stopVoiceTest();
                            return;
                          }
                          applySetting({ ttsVoice: v.id });
                          void playVoicePresentation(v.id);
                        }}
                        className={`p-3 rounded-xl border text-left transition-colors ${
                          active
                            ? group.activeCard
                            : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-semibold truncate">{v.label}</span>
                            {v.badge && (
                              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                                {v.badge}
                              </span>
                            )}
                          </div>
                          {isThisLoading ? (
                            <Loader2 className={`w-3.5 h-3.5 ${group.iconColor} animate-spin shrink-0`} />
                          ) : isThisSpeaking ? (
                            <Volume2 className={`w-3.5 h-3.5 ${group.iconColor} animate-pulse shrink-0`} />
                          ) : active ? (
                            <Play className={`w-3 h-3 ${group.iconColor} fill-current shrink-0`} />
                          ) : null}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1 leading-snug">{v.tone}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800/90 space-y-1">
              <div className="text-[11px] font-medium text-emerald-300">
                {profileCopy.voicePreviewLabel}
              </div>
              <p
                dir={languageOption.dir}
                className="text-xs text-slate-200 italic leading-relaxed"
              >
                « {activePresentationText} »
              </p>
            </div>

            {fallbackVoiceNote && (
              <p className="text-[11px] text-amber-200/90 bg-amber-950/35 border border-amber-500/30 rounded-xl px-3 py-2 leading-relaxed">
                {fallbackVoiceNote}
              </p>
            )}
          </div>

          {/* Speech rate */}
          <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-medium text-white">
                {t('settings.speedLabel')}
              </span>
              <span className="font-mono text-xs font-semibold text-indigo-300 tabular-nums">
                {settings.speechRate.toFixed(2).replace(/\.00$/, '')}×
              </span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.5}
              step={0.05}
              value={settings.speechRate}
              onChange={(e) => applySetting({ speechRate: Number(e.target.value) })}
              className="w-full accent-indigo-500 cursor-pointer"
            />
            <div className="flex flex-wrap gap-1.5">
              {SPEED_PRESETS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => applySetting({ speechRate: rate })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors ${
                    Math.abs(settings.speechRate - rate) < 0.01
                      ? 'bg-indigo-600/25 border-indigo-500 text-indigo-200'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {rate}×
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800/80">
            {renderToggle(
              settings.autoSpeakChat,
              (next) => applySetting({ autoSpeakChat: next }),
              t('settings.autoSpeakChatLabel'),
              t('settings.autoSpeakChatDesc')
            )}
            {renderToggle(
              settings.readerSoundEffects,
              (next) => applySetting({ readerSoundEffects: next }),
              t('settings.pageTurnSoundLabel'),
              t('settings.pageTurnSoundDesc')
            )}
          </div>
        </div>
      </section>

      {/* 3. BOOK CREATION DEFAULTS */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-600/20 border border-amber-500/35 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-amber-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-white">
              {t('settings.creationSectionTitle')}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              {t('settings.creationSectionDesc')}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-950/70 border border-slate-800 text-xs">
          <span className="text-slate-300">{t('settings.defaultBookLangNote')}</span>
          <span className="font-semibold text-indigo-300">
            {languageOption.nativeName} ({languageOption.shortTag})
          </span>
        </div>

        <div className="space-y-2">
          <div className="text-xs sm:text-sm font-medium text-white">
            {t('settings.defaultDensityLabel')}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'courte', label: t('settings.densityShort') },
                { id: 'moyenne', label: t('settings.densityBalanced') },
                { id: 'bien_remplie', label: t('settings.densityRich') },
              ] as const
            ).map((d) => {
              const active = settings.defaultTextDensity === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => applySetting({ defaultTextDensity: d.id })}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-indigo-600/20 border-indigo-500 text-white'
                      : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>

        {renderToggle(
          settings.defaultEnableImages,
          (next) => applySetting({ defaultEnableImages: next }),
          t('settings.defaultImagesLabel'),
          t('settings.defaultImagesDesc')
        )}
      </section>

      {/* 4. READER DEFAULTS */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/35 flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4 text-blue-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-white">
              {t('settings.readerSectionTitle')}
            </h2>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="text-xs sm:text-sm font-medium text-white">
            {t('settings.readerThemeLabel')}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {themeOptions.map((th) => {
              const active = settings.defaultReaderTheme === th.id;
              return (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => applySetting({ defaultReaderTheme: th.id })}
                  className={`p-2.5 rounded-xl border flex items-center gap-2 transition-colors ${
                    active
                      ? 'bg-indigo-600/20 border-indigo-500 text-white'
                      : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className={`w-5 h-5 rounded-md border shrink-0 ${th.swatch}`} />
                  <span className="text-xs font-medium truncate">{th.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-medium text-white">
              {t('settings.fontSizeLabel')}
            </span>
            <span className="font-mono text-xs text-indigo-300 font-semibold tabular-nums">
              {settings.defaultReaderFontSize} px
            </span>
          </div>
          <input
            type="range"
            min={14}
            max={24}
            step={1}
            value={settings.defaultReaderFontSize}
            onChange={(e) => applySetting({ defaultReaderFontSize: Number(e.target.value) })}
            className="w-full accent-indigo-500 cursor-pointer"
          />
          <div
            dir={languageOption.dir}
            style={{ fontSize: `${settings.defaultReaderFontSize}px` }}
            className={`p-3.5 rounded-2xl border font-serif leading-relaxed ${previewThemeClass}`}
          >
            {t('settings.fontPreview')}
          </div>
        </div>
      </section>

      {/* 4.5. BIOMETRIC & PIN SECURITY */}
      <BiometricSettingsCard />

      {/* 5. RESET */}
      <section className="rounded-3xl bg-slate-900/60 border border-slate-800 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-white">{t('settings.resetTitle')}</h2>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              {t('settings.resetDesc')}
            </p>
          </div>
          {!showResetConfirm && (
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('common.reset')}</span>
            </button>
          )}
        </div>

        {showResetConfirm && (
          <div className="p-3 rounded-2xl bg-rose-950/50 border border-rose-500/40 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-100">
            <span>{t('settings.resetConfirmMsg')}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopVoiceTest();
                  resetSettings();
                  setShowResetConfirm(false);
                  flashSaved();
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold"
              >
                {t('common.confirm')}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
