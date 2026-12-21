import React, { useState, useEffect, useCallback } from 'react';
import { Fingerprint, Lock, Delete, ShieldCheck, Loader2, KeyRound } from 'lucide-react';
import {
  loadBiometricLockConfig,
  verifyBiometricCredential,
  verifyStoredPin,
} from '../utils/biometricLock';
import { isAndroidWebView } from '../utils/fileDownload';

interface BiometricLockScreenProps {
  profileName?: string;
  profileAvatar?: string;
  onUnlock: () => void;
}

export const BiometricLockScreen: React.FC<BiometricLockScreenProps> = ({
  profileName,
  profileAvatar,
  onUnlock,
}) => {
  const [config, setConfig] = useState(() => loadBiometricLockConfig());
  const hasBiometric = Boolean(config.biometricEnrolled && config.credentialId);
  const hasPin = Boolean(config.pinHash && config.pinSalt);
  const expectedPinLen = config.pinLength || 4;

  const [mode, setMode] = useState<'biometric' | 'pin'>(() =>
    hasBiometric && !(isAndroidWebView() && hasPin) ? 'biometric' : 'pin'
  );
  const [pinInput, setPinInput] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(() => {
    const rem = Math.ceil((config.lockedUntilMs - Date.now()) / 1000);
    return rem > 0 ? rem : 0;
  });

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      const rem = Math.ceil((loadBiometricLockConfig().lockedUntilMs - Date.now()) / 1000);
      if (rem <= 0) {
        setLockoutSeconds(0);
        setErrorMsg(null);
      } else {
        setLockoutSeconds(rem);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  const handleBiometricUnlock = useCallback(async () => {
    if (isVerifying) return;
    setIsVerifying(true);
    setErrorMsg(null);
    const result = await verifyBiometricCredential(config.credentialId);
    setIsVerifying(false);
    if (result.ok) {
      onUnlock();
    } else {
      setErrorMsg(result.error || 'Vérification biométrique impossible.');
    }
  }, [config.credentialId, isVerifying, onUnlock]);

  const submitPin = useCallback(
    async (value: string) => {
      if (isVerifying || lockoutSeconds > 0 || value.length < 4) return;
      setIsVerifying(true);
      setErrorMsg(null);
      const res = await verifyStoredPin(value);
      setIsVerifying(false);
      setConfig(loadBiometricLockConfig());

      if (res.ok) {
        setPinInput('');
        onUnlock();
      } else {
        setPinInput('');
        if (res.lockedSeconds > 0) {
          setLockoutSeconds(res.lockedSeconds);
        }
        setErrorMsg(res.error || 'Code PIN incorrect.');
      }
    },
    [isVerifying, lockoutSeconds, onUnlock]
  );

  const handleDigit = (digit: string) => {
    if (isVerifying || lockoutSeconds > 0) return;
    if (pinInput.length >= 6) return;
    const next = pinInput + digit;
    setPinInput(next);
    setErrorMsg(null);
    if (next.length === expectedPinLen) {
      void submitPin(next);
    }
  };

  const handleBackspace = () => {
    if (isVerifying) return;
    setPinInput((prev) => prev.slice(0, -1));
  };

  return (
    <div className="fixed inset-0 z-[200] bg-[#070b16] text-slate-100 flex flex-col items-center justify-center p-5 select-none">
      <div className="w-full max-w-sm rounded-3xl bg-slate-900/90 border border-slate-800 shadow-2xl p-6 space-y-5 text-center">
        {/* Identity */}
        <div className="space-y-2.5">
          {profileAvatar ? (
            <img
              src={profileAvatar}
              alt={profileName || 'Profil'}
              className="w-16 h-16 rounded-2xl object-cover border border-indigo-500/40 mx-auto shadow-lg"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 flex items-center justify-center mx-auto shadow-lg">
              <Lock className="w-7 h-7" />
            </div>
          )}

          <div>
            <h1 className="text-lg font-bold text-white">ALIAS verrouillé</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {profileName?.trim()
                ? `Bonjour ${profileName.trim()} — confirmez votre identité pour entrer.`
                : 'Confirmez votre empreinte ou votre code PIN pour accéder à l’application.'}
            </p>
          </div>
        </div>

        {/* Biometric Mode */}
        {mode === 'biometric' && hasBiometric && (
          <div className="space-y-4 py-2">
            <button
              type="button"
              onClick={() => void handleBiometricUnlock()}
              disabled={isVerifying}
              className="w-24 h-24 rounded-full bg-indigo-600/20 hover:bg-indigo-600/30 border-2 border-indigo-400/70 text-indigo-200 flex items-center justify-center mx-auto transition-all active:scale-95 shadow-lg shadow-indigo-950/50 disabled:opacity-60"
              aria-label="Déverrouiller avec votre empreinte"
            >
              {isVerifying ? (
                <Loader2 className="w-10 h-10 animate-spin text-indigo-300" />
              ) : (
                <Fingerprint className="w-11 h-11 text-indigo-300" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleBiometricUnlock()}
              disabled={isVerifying}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {isVerifying ? 'Vérification en cours...' : 'Déverrouiller par empreinte'}
            </button>

            {hasPin && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setMode('pin');
                }}
                className="text-xs font-medium text-slate-400 hover:text-white inline-flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Utiliser mon code PIN</span>
              </button>
            )}
          </div>
        )}

        {/* PIN Mode */}
        {mode === 'pin' && hasPin && (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-3 py-1">
              {Array.from({ length: expectedPinLen }).map((_, idx) => (
                <span
                  key={idx}
                  className={`w-3.5 h-3.5 rounded-full border transition-all ${
                    idx < pinInput.length
                      ? 'bg-indigo-400 border-indigo-300 scale-110'
                      : 'bg-slate-950 border-slate-700'
                  }`}
                />
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2.5 max-w-[260px] mx-auto">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleDigit(digit)}
                  disabled={isVerifying || lockoutSeconds > 0}
                  className="h-12 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-white text-lg font-semibold transition-colors active:scale-95 disabled:opacity-50"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={handleBackspace}
                disabled={isVerifying || pinInput.length === 0}
                className="h-12 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center justify-center transition-colors disabled:opacity-40"
                aria-label="Effacer"
              >
                <Delete className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => handleDigit('0')}
                disabled={isVerifying || lockoutSeconds > 0}
                className="h-12 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-white text-lg font-semibold transition-colors active:scale-95 disabled:opacity-50"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => void submitPin(pinInput)}
                disabled={isVerifying || lockoutSeconds > 0 || pinInput.length < 4}
                className="h-12 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center transition-colors disabled:opacity-40"
                aria-label="Valider"
              >
                {isVerifying ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-5 h-5" />
                )}
              </button>
            </div>

            {hasBiometric && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setPinInput('');
                  setMode('biometric');
                }}
                className="text-xs font-medium text-indigo-300 hover:text-white inline-flex items-center gap-1.5"
              >
                <Fingerprint className="w-3.5 h-3.5" />
                <span>Utiliser mon empreinte</span>
              </button>
            )}
          </div>
        )}

        {errorMsg && (
          <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-xl px-3 py-2 leading-relaxed">
            {errorMsg}
          </p>
        )}

        <p className="text-[11px] text-slate-500 leading-relaxed">
          Protection locale sur cet appareil (aucune empreinte n’est stockée ni transmise).
        </p>
      </div>
    </div>
  );
};
