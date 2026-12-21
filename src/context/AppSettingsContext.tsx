import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  AppLanguageOption,
  AppSettings,
  DEFAULT_APP_SETTINGS,
  isTtsVoiceName,
  resolveLanguageOption,
  resolveSpeechBcp47,
} from '../types/settings';
import { AppTranslationKey, translateAppKey } from '../i18n/appTranslations';

const SETTINGS_STORAGE_KEY = 'alias_app_settings_v1';
const LEGACY_AUTO_SPEAK_KEY = 'alias_chat_auto_speak_v1';

interface AppSettingsContextValue {
  settings: AppSettings;
  languageOption: AppLanguageOption;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetSettings: () => void;
  t: (key: AppTranslationKey) => string;
  resolveAudioBcp47: (bookLanguage?: string | null) => string;
}

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const langOpt = resolveLanguageOption(parsed.language);
        const speed = Number(parsed.speechRate);
        const fontSize = Number(parsed.defaultReaderFontSize);
        return {
          language: langOpt.code,
          audioFollowsAppLanguage:
            typeof parsed.audioFollowsAppLanguage === 'boolean'
              ? parsed.audioFollowsAppLanguage
              : DEFAULT_APP_SETTINGS.audioFollowsAppLanguage,
          ttsVoice: isTtsVoiceName(parsed.ttsVoice)
            ? parsed.ttsVoice
            : DEFAULT_APP_SETTINGS.ttsVoice,
          speechRate: Number.isFinite(speed) ? Math.min(1.5, Math.max(0.75, speed)) : 1.0,
          autoSpeakChat:
            typeof parsed.autoSpeakChat === 'boolean'
              ? parsed.autoSpeakChat
              : localStorage.getItem(LEGACY_AUTO_SPEAK_KEY) === 'true',
          readerSoundEffects:
            typeof parsed.readerSoundEffects === 'boolean'
              ? parsed.readerSoundEffects
              : DEFAULT_APP_SETTINGS.readerSoundEffects,
          defaultTextDensity: ['courte', 'moyenne', 'bien_remplie'].includes(
            parsed.defaultTextDensity
          )
            ? parsed.defaultTextDensity
            : DEFAULT_APP_SETTINGS.defaultTextDensity,
          defaultEnableImages:
            typeof parsed.defaultEnableImages === 'boolean'
              ? parsed.defaultEnableImages
              : DEFAULT_APP_SETTINGS.defaultEnableImages,
          defaultReaderFontSize: Number.isFinite(fontSize)
            ? Math.min(24, Math.max(14, Math.round(fontSize)))
            : DEFAULT_APP_SETTINGS.defaultReaderFontSize,
          defaultReaderTheme: ['sepia', 'light', 'dark', 'oled'].includes(
            parsed.defaultReaderTheme
          )
            ? parsed.defaultReaderTheme
            : DEFAULT_APP_SETTINGS.defaultReaderTheme,
          profileName:
            typeof parsed.profileName === 'string' ? parsed.profileName.slice(0, 80) : '',
          profileRole:
            typeof parsed.profileRole === 'string' ? parsed.profileRole.slice(0, 80) : '',
          profileBio:
            typeof parsed.profileBio === 'string' ? parsed.profileBio.slice(0, 320) : '',
          profileEmail:
            typeof parsed.profileEmail === 'string' ? parsed.profileEmail.slice(0, 120) : '',
          profileAvatar:
            typeof parsed.profileAvatar === 'string' &&
            parsed.profileAvatar.startsWith('data:image/') &&
            parsed.profileAvatar.length <= 260_000
              ? parsed.profileAvatar
              : '',
        };
      }
    }

    const legacyAutoSpeak = localStorage.getItem(LEGACY_AUTO_SPEAK_KEY) === 'true';
    return {
      ...DEFAULT_APP_SETTINGS,
      autoSpeakChat: legacyAutoSpeak,
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

const AppSettingsContext = createContext<AppSettingsContextValue | null>(null);

export const AppSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);

  const languageOption = useMemo(
    () => resolveLanguageOption(settings.language),
    [settings.language]
  );

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      localStorage.setItem(LEGACY_AUTO_SPEAK_KEY, String(settings.autoSpeakChat));
    } catch {
      // ignore storage quota errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = languageOption.bcp47;
    }
  }, [settings, languageOption.bcp47]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
    }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings({ ...DEFAULT_APP_SETTINGS });
  }, []);

  const t = useCallback(
    (key: AppTranslationKey) => translateAppKey(settings.language, key),
    [settings.language]
  );

  const resolveAudioBcp47 = useCallback(
    (bookLanguage?: string | null) => {
      if (settings.audioFollowsAppLanguage || !bookLanguage) {
        return languageOption.bcp47;
      }
      return resolveSpeechBcp47(bookLanguage, settings.language);
    },
    [settings.audioFollowsAppLanguage, settings.language, languageOption.bcp47]
  );

  const value = useMemo<AppSettingsContextValue>(
    () => ({
      settings,
      languageOption,
      updateSettings,
      resetSettings,
      t,
      resolveAudioBcp47,
    }),
    [settings, languageOption, updateSettings, resetSettings, t, resolveAudioBcp47]
  );

  return <AppSettingsContext.Provider value={value}>{children}</AppSettingsContext.Provider>;
};

export function useAppSettings(): AppSettingsContextValue {
  const ctx = useContext(AppSettingsContext);
  if (!ctx) {
    throw new Error('useAppSettings must be used inside AppSettingsProvider');
  }
  return ctx;
}
