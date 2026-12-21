import React from 'react';
import {
  User,
  BookOpen,
  Award,
  Sparkles,
  Shield,
  DownloadCloud,
  Cloud,
  LogOut,
  Loader2,
  Settings,
  ChevronRight,
  Mail,
  Pencil,
  Store,
} from 'lucide-react';
import { Book } from '../types/book';
import { PWAInstallButton } from './PWAInstallButton';
import { useAppSettings } from '../context/AppSettingsContext';
import { loadConnectedStores, getPlatformInfo } from '../utils/salesStores';

interface ProfileScreenProps {
  books: Book[];
  authUserEmail?: string | null;
  authDisplayName?: string | null;
  isSyncingCloud?: boolean;
  onSignInGoogle?: () => void;
  onSignOut?: () => void;
  onOpenSettings?: () => void;
  onOpenStores?: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  books,
  authUserEmail,
  authDisplayName,
  isSyncingCloud,
  onSignInGoogle,
  onSignOut,
  onOpenSettings,
  onOpenStores,
}) => {
  const { settings, languageOption, t } = useAppSettings();
  const connectedStores = React.useMemo(() => loadConnectedStores(), []);
  const primaryStore = connectedStores.find((s) => s.isPrimary) || connectedStores[0] || null;
  const userCreations = books.filter((b) => b.isUserCreation);
  const totalPagesRead = books.reduce((acc, b) => acc + (b.lastReadPage || 0), 0);

  const customName = settings.profileName.trim();
  const customRole = settings.profileRole.trim();
  const customBio = settings.profileBio.trim();
  const customEmail = settings.profileEmail.trim();
  const customAvatar = settings.profileAvatar.trim();

  const displayName = customName || authDisplayName || t('profile.title');
  const displayEmail = customEmail || authUserEmail || '';

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-6 max-w-4xl mx-auto w-full pb-24 space-y-6 text-slate-100">
      {/* User Header */}
      <div className="p-5 sm:p-6 rounded-3xl bg-slate-900 border border-slate-800 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-indigo-600/40 shrink-0 overflow-hidden border border-slate-700/80">
              {customAvatar ? (
                <img
                  src={customAvatar}
                  alt={displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-8 h-8 sm:w-9 sm:h-9" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold text-white truncate">
                  {displayName}
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 text-[10px] font-semibold border border-indigo-500/30 whitespace-nowrap">
                  Pro Studio
                </span>
              </div>
              {customRole && (
                <p className="text-xs font-medium text-indigo-300 mt-0.5 truncate">
                  {customRole}
                </p>
              )}
              <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5 min-w-0">
                {displayEmail ? (
                  <>
                    <Mail className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                    <span className="truncate">
                      {authUserEmail ? `${t('profile.cloudSynced')} · ${displayEmail}` : displayEmail}
                    </span>
                  </>
                ) : (
                  <span className="truncate">{t('profile.localMode')}</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 shrink-0 text-indigo-300" />
                <span>{settings.language === 'en' ? 'Edit profile' : 'Modifier le profil'}</span>
              </button>
            )}
            {authUserEmail ? (
              onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                >
                  {isSyncingCloud ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{t('profile.signOut')}</span>
                </button>
              )
            ) : (
              onSignInGoogle && (
                <button
                  type="button"
                  onClick={onSignInGoogle}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 shadow-lg shadow-indigo-600/25"
                >
                  <Cloud className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('profile.signInGoogle')}</span>
                </button>
              )
            )}
          </div>
        </div>

        {customBio && (
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed pt-3 border-t border-slate-800/80 whitespace-pre-line">
            {customBio}
          </p>
        )}
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800 text-center min-w-0">
          <BookOpen className="w-5 h-5 text-indigo-400 mx-auto mb-1.5" />
          <div className="text-lg font-bold text-white tabular-nums">{books.length}</div>
          <div className="text-[10px] text-slate-400 leading-tight break-words">
            {t('profile.totalBooks')}
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800 text-center min-w-0">
          <Sparkles className="w-5 h-5 text-amber-400 mx-auto mb-1.5" />
          <div className="text-lg font-bold text-white tabular-nums">{userCreations.length}</div>
          <div className="text-[10px] text-slate-400 leading-tight break-words">
            {t('profile.createdByYou')}
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800 text-center min-w-0">
          <Award className="w-5 h-5 text-emerald-400 mx-auto mb-1.5" />
          <div className="text-lg font-bold text-white tabular-nums">{totalPagesRead}</div>
          <div className="text-[10px] text-slate-400 leading-tight break-words">
            {t('profile.pagesRead')}
          </div>
        </div>
      </div>

      {/* App Settings Shortcut Card */}
      {onOpenSettings && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full p-4 rounded-2xl bg-indigo-950/35 hover:bg-indigo-950/55 border border-indigo-500/40 flex items-center justify-between gap-3 transition-colors text-left"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/25 border border-indigo-500/40 flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5 text-indigo-300" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">
                {t('profile.settingsCardTitle')}
              </div>
              <p className="text-xs text-indigo-200/80 mt-0.5 truncate">
                {languageOption.nativeName} ({languageOption.shortTag}) · {settings.ttsVoice} · {settings.speechRate}×
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-300 shrink-0">
            <span className="hidden sm:inline">{t('profile.openSettings')}</span>
            <ChevronRight className="w-4 h-4" />
          </span>
        </button>
      )}

      {/* Stores & Sales Platforms Shortcut Card */}
      {onOpenStores && (
        <button
          type="button"
          onClick={onOpenStores}
          className="w-full p-4 rounded-2xl bg-emerald-950/35 hover:bg-emerald-950/55 border border-emerald-500/40 flex items-center justify-between gap-3 transition-colors text-left"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/25 border border-emerald-500/40 flex items-center justify-center shrink-0">
              <Store className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">
                Mes boutiques & plateformes de vente
              </div>
              <p className="text-xs text-emerald-200/80 mt-0.5 truncate">
                {primaryStore
                  ? `${connectedStores.length} boutique${connectedStores.length > 1 ? 's' : ''} · Principale : ${primaryStore.shopName} (${getPlatformInfo(primaryStore.platformId).name})`
                  : 'Relier Chariow, Maketou, Selar, Gumroad, Amazon KDP...'}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300 shrink-0">
            <span className="hidden sm:inline">Gérer</span>
            <ChevronRight className="w-4 h-4" />
          </span>
        </button>
      )}

      {/* Features Settings & Info */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
          {t('profile.capabilitiesTitle')}
        </h3>
        <div className="space-y-2 bg-slate-900/60 rounded-2xl border border-slate-800 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl text-xs">
            <span className="flex items-center space-x-2 text-slate-300 min-w-0">
              <Shield className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>Modèle IA de rédaction</span>
            </span>
            <span className="font-mono text-indigo-300 text-right break-words">Gemini 3.8 Flash</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl text-xs border-t border-slate-800">
            <span className="flex items-center space-x-2 text-slate-300 min-w-0">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Modèle d'illustrations IA</span>
            </span>
            <span className="font-mono text-amber-300 text-right break-words">Gemini 3.1 Flash Lite Image</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl text-xs border-t border-slate-800">
            <span className="flex items-center space-x-2 text-slate-300 min-w-0">
              <DownloadCloud className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Format d'exportation</span>
            </span>
            <span className="font-mono text-blue-300 text-right break-words">PDF Éditeur Haute Définition</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl text-xs border-t border-slate-800">
            <span className="flex items-center space-x-2 text-slate-300 min-w-0">
              <User className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{t('profile.creatorLabel')}</span>
            </span>
            <span className="font-semibold text-emerald-300 text-right break-words">Mamadou Aliou Camara</span>
          </div>
        </div>
      </div>

      {/* Mobile & APK Installation */}
      <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-white">{t('profile.mobileTitle')}</h3>
          <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
            {t('profile.mobileDesc')}
          </p>
        </div>
        <PWAInstallButton variant="button" className="self-start sm:self-auto shrink-0" />
      </div>
    </div>
  );
};
