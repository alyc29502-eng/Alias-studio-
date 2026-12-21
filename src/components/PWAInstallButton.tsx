import React, { useState } from 'react';
import {
  Smartphone,
  Download,
  Check,
  Copy,
  X,
  ArrowRight,
  ExternalLink,
  Share2,
  Package
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'row' | 'button';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'row',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  const handlePrimaryClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Clipboard blocked in restricted frame
    }
  };

  if (isInstalled) {
    return null;
  }

  return (
    <>
      {variant === 'button' ? (
        <button
          type="button"
          onClick={handlePrimaryClick}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-600/15 hover:bg-indigo-600/25 border border-indigo-500/35 text-xs font-semibold text-indigo-200 transition-colors max-w-full text-center leading-snug ${className}`}
        >
          <Smartphone className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span>{isInstallable ? "Installer l'application" : 'Installer sur téléphone / APK'}</span>
        </button>
      ) : (
        <div className={`space-y-2 ${className}`}>
          <button
            type="button"
            onClick={handlePrimaryClick}
            className="w-full flex items-center justify-between gap-2 text-xs text-slate-300 hover:text-white transition-colors group text-left"
          >
            <span className="inline-flex items-center gap-2 font-medium min-w-0">
              <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="min-w-0 break-words">
                {isInstallable
                  ? "Installer l'app sur ce téléphone"
                  : 'Installer sur téléphone (Android / APK / iOS)'}
              </span>
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-300 transition-colors shrink-0" />
          </button>

          {isInstallable && (
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="text-[11px] text-slate-500 hover:text-slate-300 underline underline-offset-4 transition-colors"
            >
              Ou générer un fichier .apk Android
            </button>
          )}
        </div>
      )}

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-[#0c1222] border border-slate-800 shadow-2xl overflow-hidden text-slate-100 my-auto">
            <div className="px-4 sm:px-6 py-4 bg-[#070b16] border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Smartphone className="w-5 h-5 text-indigo-400 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white break-words">
                    Installer ALIAS sur téléphone & format APK
                  </h3>
                  <p className="text-xs text-slate-400 break-words">
                    Application prête pour Android (WebAPK & fichier .apk) et iOS
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-5 text-xs leading-relaxed">
              {/* App URL box for copying to mobile browser / PWABuilder */}
              {appUrl && (
                <div className="p-3.5 rounded-xl bg-[#060913] border border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-300">
                      Adresse de votre application
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      {copiedUrl ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-300">Copiée</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Copier le lien</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="font-mono text-[11px] text-indigo-300 break-all select-all">
                    {appUrl}
                  </p>
                  {isInIframe && (
                    <p className="text-[11px] text-amber-300/90">
                      Vous consultez l’application dans un aperçu intégré. Ouvrez ce lien directement dans Chrome sur votre téléphone pour lancer l’installation.
                    </p>
                  )}
                </div>
              )}

              {/* Option 1: Native Android WebAPK */}
              <div className="space-y-2 pb-4 border-b border-slate-800/80">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Download className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>1. Installation directe sur Android (WebAPK officiel)</span>
                </div>
                <p className="text-slate-300">
                  Chrome génère et installe automatiquement un WebAPK signé sur votre téléphone : icône ALIAS dans votre menu d’applications, affichage plein écran sans barre de navigateur et lecture hors ligne de vos livres.
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-400 pl-1">
                  <li>Ouvrez le lien ci-dessus dans <strong className="text-slate-200">Google Chrome</strong> sur votre téléphone Android.</li>
                  <li>Appuyez sur le menu <strong className="text-slate-200">⋮</strong> en haut à droite.</li>
                  <li>Sélectionnez <strong className="text-slate-200">« Installer l’application »</strong> (ou « Ajouter à l’écran d’accueil »).</li>
                </ol>
                {isInstallable && (
                  <button
                    type="button"
                    onClick={install}
                    className="mt-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Installer maintenant sur cet appareil</span>
                  </button>
                )}
              </div>

              {/* Option 2: Downloadable .apk file via PWABuilder */}
              <div className="space-y-2 pb-4 border-b border-slate-800/80">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Package className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>2. Obtenir un vrai fichier .apk gratuitement (sans payer Google Play)</span>
                </div>
                <p className="text-slate-300">
                  Vous n’avez besoin d’aucun compte Google Play payant pour avoir votre <span className="font-mono text-slate-200">.apk</span>. Votre application a déjà un manifeste PWA et des icônes Android prêtes — vous pouvez générer le fichier <span className="font-mono text-slate-200">.apk</span> gratuitement en 2 minutes :
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-400 pl-1">
                  <li>Copiez l’URL de l’application ci-dessus (<span className="font-mono text-slate-300">https://...</span>).</li>
                  <li>Ouvrez <strong className="text-slate-200">pwabuilder.com</strong> (100 % gratuit), collez l’URL et cliquez sur <strong className="text-slate-200">Start</strong>.</li>
                  <li>Cliquez sur <strong className="text-slate-200">Package for stores → Android → Download</strong>, puis installez directement le fichier <strong className="text-slate-200">.apk</strong> sur votre téléphone Android (sans passer par le Play Store).</li>
                </ol>
                <a
                  href="https://www.pwabuilder.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-indigo-300 hover:text-indigo-200 font-semibold pt-1"
                >
                  <span>Ouvrir PWABuilder</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {/* Option 3: iOS Safari */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Share2 className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>3. Sur iPhone / iPad (iOS Safari)</span>
                </div>
                <p className="text-slate-400">
                  {isIOS
                    ? 'Appuyez sur le bouton Partager en bas de Safari, puis choisissez « Sur l’écran d’accueil ».'
                    : 'Ouvrez l’application dans Safari, touchez le bouton Partager puis « Sur l’écran d’accueil ».'}
                </p>
              </div>
            </div>

            <div className="px-6 py-3.5 bg-[#070b16] border-t border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
