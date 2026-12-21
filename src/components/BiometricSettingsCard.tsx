import React, { useState, useEffect } from 'react';
import {
  Fingerprint,
  Lock,
  KeyRound,
  ShieldCheck,
  Loader2,
  Trash2,
  AlertCircle,
  Check,
} from 'lucide-react';
import {
  BiometricLockConfig,
  derivePinHash,
  isLikelyRestrictedIframe,
  isLocalStorageWritable,
  isPlatformBiometricAvailable,
  isWebAuthnSupported,
  loadBiometricLockConfig,
  registerBiometricCredential,
  saveBiometricLockConfig,
  verifyBiometricCredential,
  verifyStoredPin,
} from '../utils/biometricLock';
import { isAndroidWebView } from '../utils/fileDownload';
import { useAppSettings } from '../context/AppSettingsContext';

export const BiometricSettingsCard: React.FC = () => {
  const { settings } = useAppSettings();
  const [config, setConfig] = useState<BiometricLockConfig>(() =>
    loadBiometricLockConfig()
  );
  const [platformSupported, setPlatformSupported] = useState<boolean | null>(null);
  const [inRestrictedIframe] = useState<boolean>(() => isLikelyRestrictedIframe());
  const [inApkWebView] = useState<boolean>(() => isAndroidWebView());
  const [storageOk] = useState<boolean>(() => isLocalStorageWritable());
  const [isBusy, setIsBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // PIN creation/update inline form (auto-open in APK if no PIN yet)
  const [showPinForm, setShowPinForm] = useState<boolean>(() => {
    const initial = loadBiometricLockConfig();
    return isAndroidWebView() && !initial.pinHash;
  });
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  // Verification dialog before disabling protection
  const [showDisableVerify, setShowDisableVerify] = useState(false);
  const [disablePin, setDisablePin] = useState('');

  useEffect(() => {
    let active = true;
    void isPlatformBiometricAvailable().then((avail) => {
      if (active) setPlatformSupported(avail);
    });
    return () => {
      active = false;
    };
  }, []);

  const hasBiometric = Boolean(config.biometricEnrolled && config.credentialId);
  const hasPin = Boolean(config.pinHash && config.pinSalt);
  const hasAnyFactor = hasBiometric || hasPin;

  const updateConfig = (next: BiometricLockConfig) => {
    const saved = saveBiometricLockConfig(next);
    setConfig(saved);
  };

  const handleEnrollFingerprint = async () => {
    setIsBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await registerBiometricCredential(settings.profileName || undefined);
    setIsBusy(false);

    if (!res.ok || !res.credentialId) {
      setErrorMsg(
        res.error ||
          'Impossible d’enregistrer l’empreinte sur ce navigateur. Configurez le code PIN de secours.'
      );
      if (!hasPin) setShowPinForm(true);
      return;
    }

    updateConfig({
      ...config,
      biometricEnrolled: true,
      credentialId: res.credentialId,
      credentialLabel: res.label || 'Cet appareil',
      enabled: true,
    });
    setStatusMsg(
      hasPin
        ? 'Empreinte enregistrée et verrouillage activé sur ce navigateur !'
        : 'Empreinte enregistrée et activée ! Ajoutez un code PIN de secours recommandé.'
    );
  };

  const handleRemoveFingerprint = () => {
    const nextEnabled = hasPin ? config.enabled : false;
    updateConfig({
      ...config,
      biometricEnrolled: false,
      credentialId: undefined,
      credentialLabel: undefined,
      enabled: nextEnabled,
    });
    setStatusMsg(
      hasPin
        ? 'Empreinte retirée. Le verrouillage continue avec votre code PIN.'
        : 'Empreinte retirée et verrouillage désactivé.'
    );
    setErrorMsg(null);
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    const p1 = newPin.trim();
    const p2 = confirmPin.trim();
    if (!/^\d{4,6}$/.test(p1)) {
      setErrorMsg('Le code PIN doit contenir entre 4 et 6 chiffres.');
      return;
    }
    if (p1 !== p2) {
      setErrorMsg('Les deux codes PIN ne correspondent pas.');
      return;
    }

    setIsBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const hashed = await derivePinHash(p1);
      updateConfig({
        ...config,
        ...hashed,
        enabled: true,
        failedAttempts: 0,
        lockedUntilMs: 0,
      });
      setNewPin('');
      setConfirmPin('');
      setShowPinForm(false);
      setStatusMsg('Code PIN chiffré enregistré et verrouillage activé.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Impossible d’enregistrer le code PIN.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleLock = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!config.enabled) {
      if (!hasAnyFactor) {
        setShowPinForm(true);
        setStatusMsg(
          'Enregistrez d’abord votre empreinte ou créez un code PIN de secours (4 à 6 chiffres).'
        );
        return;
      }
      updateConfig({ ...config, enabled: true });
      setStatusMsg('Verrouillage d’accès activé.');
    } else {
      setShowDisableVerify(true);
      setDisablePin('');
    }
  };

  const handleConfirmDisableWithPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsBusy(true);
    setErrorMsg(null);
    const res = await verifyStoredPin(disablePin);
    setIsBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Code PIN incorrect.');
      return;
    }
    updateConfig({ ...config, enabled: false });
    setShowDisableVerify(false);
    setDisablePin('');
    setStatusMsg('Verrouillage désactivé.');
  };

  const handleConfirmDisableWithBiometric = async () => {
    setIsBusy(true);
    setErrorMsg(null);
    const res = await verifyBiometricCredential(config.credentialId);
    setIsBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Vérification biométrique refusée.');
      return;
    }
    updateConfig({ ...config, enabled: false });
    setShowDisableVerify(false);
    setStatusMsg('Verrouillage désactivé.');
  };

  const handleLockNow = () => {
    if (!config.enabled || !hasAnyFactor) return;
    window.dispatchEvent(new CustomEvent('alias:lock-now'));
  };

  const webAuthnReady = isWebAuthnSupported();

  return (
    <section className="rounded-3xl bg-slate-900/60 border border-slate-800 p-4 sm:p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center shrink-0">
            <Fingerprint className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white">
              Sécurité & empreinte digitale
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Protégez l’entrée de l’application par empreinte / Face ID (et code PIN de secours sur tout navigateur).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleLock}
          className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
            config.enabled ? 'bg-emerald-500' : 'bg-slate-700'
          }`}
          role="switch"
          aria-checked={config.enabled}
          aria-label="Activer le verrouillage par empreinte"
        >
          <span
            className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
              config.enabled ? 'left-6' : 'left-1'
            }`}
          />
        </button>
      </div>

      {/* Honest compatibility hints */}
      {!storageOk && (
        <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2 text-[11px] text-rose-200 leading-relaxed">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>
            Le stockage local est bloqué sur cet APK/navigateur : les réglages risquent de ne pas être mémorisés. Ouvrez l’application dans <strong>Chrome Android</strong>.
          </span>
        </div>
      )}

      {inApkWebView && (
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2 text-[11px] text-amber-200 leading-relaxed">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong>Mode APK détecté :</strong> les APK basés sur WebView Android bloquent l’empreinte digitale système. Utilisez le <strong>code PIN (4 à 6 chiffres)</strong> ci-dessous pour verrouiller l’application dans l’APK, ou ouvrez le lien dans <strong>Chrome Android</strong> pour activer votre empreinte native.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const url = typeof window !== 'undefined' ? window.location.origin : '';
              if (url && navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(url).then(() => {
                  setStatusMsg('Lien copié ! Ouvrez Chrome et collez-le pour utiliser l’empreinte native.');
                });
              }
            }}
            className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-semibold"
          >
            Copier le lien pour Chrome
          </button>
        </div>
      )}

      {!inApkWebView && inRestrictedIframe && (
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2 text-[11px] text-amber-200 leading-relaxed">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Dans cet aperçu intégré, certains navigateurs bloquent le capteur d’empreinte. Utilisez le <strong>code PIN de secours</strong> ici, puis ouvrez le lien de l’application dans un onglet complet pour activer votre empreinte native.
          </span>
        </div>
      )}

      {/* Enrolled status strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Fingerprint className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span>Empreinte / Biométrie</span>
            </span>
            {hasBiometric && (
              <span className="text-[10px] font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                Active
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 leading-snug">
            {hasBiometric
              ? `Enregistrée sur : ${config.credentialLabel || 'ce navigateur'}`
              : inApkWebView
              ? 'Bloquée par le conteneur APK WebView — utilisez le code PIN ou Chrome Android.'
              : !webAuthnReady
              ? 'Capteur biométrique non détecté sur ce navigateur.'
              : platformSupported === false
              ? 'Aucun capteur d’empreinte détecté — utilisez le code PIN.'
              : 'Compatible Android, iPhone (Face ID / Touch ID), Mac et Windows Hello.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleEnrollFingerprint()}
              disabled={isBusy || !webAuthnReady || inApkWebView}
              className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Fingerprint className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{hasBiometric ? 'Remplacer' : 'Activer l’empreinte'}</span>
            </button>
            {hasBiometric && (
              <button
                type="button"
                onClick={handleRemoveFingerprint}
                className="p-2 rounded-xl bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition-colors"
                aria-label="Retirer l’empreinte"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Code PIN de secours</span>
            </span>
            {hasPin && (
              <span className="text-[10px] font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                Configuré
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 leading-snug">
            {hasPin
              ? `Code chiffré (${config.pinLength || 4} chiffres) utilisable si l’empreinte est indisponible.`
              : 'Recommandé pour ne jamais être bloqué sur un autre navigateur sans empreinte.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setShowPinForm((v) => !v);
              setErrorMsg(null);
            }}
            className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span>{hasPin ? 'Changer le code PIN' : 'Créer un code PIN'}</span>
          </button>
        </div>
      </div>

      {/* Inline PIN Setup Form */}
      {showPinForm && (
        <form
          onSubmit={(e) => void handleSavePin(e)}
          className="p-3.5 rounded-2xl bg-slate-950 border border-indigo-500/35 space-y-2.5"
        >
          <div className="text-xs font-semibold text-white">
            {hasPin ? 'Nouveau code PIN (4 à 6 chiffres)' : 'Créer votre code PIN de secours (4 à 6 chiffres)'}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Code PIN"
              className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Confirmer"
              className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowPinForm(false);
                setNewPin('');
                setConfirmPin('');
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 font-medium"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs text-white font-semibold inline-flex items-center gap-1 disabled:opacity-50"
            >
              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>Enregistrer</span>
            </button>
          </div>
        </form>
      )}

      {/* Disable Verification Prompt */}
      {showDisableVerify && (
        <div className="p-3.5 rounded-2xl bg-rose-950/35 border border-rose-500/40 space-y-2.5">
          <div className="text-xs font-semibold text-rose-100">
            Confirmez votre identité pour désactiver le verrouillage
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasBiometric && (
              <button
                type="button"
                onClick={() => void handleConfirmDisableWithBiometric()}
                disabled={isBusy}
                className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Fingerprint className="w-3.5 h-3.5" />
                <span>Confirmer par empreinte</span>
              </button>
            )}
            {hasPin && (
              <form
                onSubmit={(e) => void handleConfirmDisableWithPin(e)}
                className="flex items-center gap-2 flex-1 min-w-[180px]"
              >
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={disablePin}
                  onChange={(e) => setDisablePin(e.target.value.replace(/\D/g, ''))}
                  placeholder="Code PIN"
                  className="flex-1 min-w-0 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-400"
                />
                <button
                  type="submit"
                  disabled={isBusy || disablePin.length < 4}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Valider
                </button>
              </form>
            )}
            <button
              type="button"
              onClick={() => {
                setShowDisableVerify(false);
                setDisablePin('');
              }}
              className="px-2.5 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-medium"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Extra options when active */}
      {config.enabled && hasAnyFactor && (
        <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5">
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.lockOnBackground}
              onChange={(e) =>
                updateConfig({ ...config, lockOnBackground: e.target.checked })
              }
              className="rounded accent-indigo-500"
            />
            <span>Reverrouiller après 1 min d’absence</span>
          </label>

          <button
            type="button"
            onClick={handleLockNow}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5"
          >
            <Lock className="w-3.5 h-3.5 text-indigo-300" />
            <span>Tester / Verrouiller</span>
          </button>
        </div>
      )}

      {statusMsg && (
        <p className="text-xs text-emerald-300 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>{statusMsg}</span>
        </p>
      )}
      {errorMsg && <p className="text-xs text-rose-300">{errorMsg}</p>}
    </section>
  );
};
