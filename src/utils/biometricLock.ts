import { isAndroidWebView } from './fileDownload';

export interface BiometricLockConfig {
  enabled: boolean;
  biometricEnrolled: boolean;
  credentialId?: string; // Base64URL-encoded WebAuthn credential ID (public identifier only)
  credentialLabel?: string;
  pinSalt?: string; // Base64 random 16-byte salt
  pinHash?: string; // Base64 PBKDF2-SHA256 derived hash (never raw PIN)
  pinLength?: number; // 4..6
  lockOnBackground: boolean;
  failedAttempts: number;
  lockedUntilMs: number;
  updatedAt: string;
}

const STORAGE_KEY = 'alias_biometric_lock_v1';
const PBKDF2_ITERATIONS = 100_000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30_000;

export function getDefaultLockConfig(): BiometricLockConfig {
  return {
    enabled: false,
    biometricEnrolled: false,
    lockOnBackground: true,
    failedAttempts: 0,
    lockedUntilMs: 0,
    updatedAt: new Date().toISOString(),
  };
}

export function loadBiometricLockConfig(): BiometricLockConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultLockConfig();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return getDefaultLockConfig();
    const base = getDefaultLockConfig();
    return {
      ...base,
      enabled: Boolean(parsed.enabled),
      biometricEnrolled: Boolean(parsed.biometricEnrolled && parsed.credentialId),
      credentialId: typeof parsed.credentialId === 'string' ? parsed.credentialId : undefined,
      credentialLabel:
        typeof parsed.credentialLabel === 'string' ? parsed.credentialLabel.slice(0, 60) : undefined,
      pinSalt: typeof parsed.pinSalt === 'string' ? parsed.pinSalt : undefined,
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : undefined,
      pinLength:
        typeof parsed.pinLength === 'number' && parsed.pinLength >= 4 && parsed.pinLength <= 6
          ? parsed.pinLength
          : undefined,
      lockOnBackground:
        typeof parsed.lockOnBackground === 'boolean' ? parsed.lockOnBackground : true,
      failedAttempts:
        typeof parsed.failedAttempts === 'number' && parsed.failedAttempts >= 0
          ? Math.floor(parsed.failedAttempts)
          : 0,
      lockedUntilMs:
        typeof parsed.lockedUntilMs === 'number' && Number.isFinite(parsed.lockedUntilMs)
          ? parsed.lockedUntilMs
          : 0,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : base.updatedAt,
    };
  } catch {
    return getDefaultLockConfig();
  }
}

export function isLocalStorageWritable(): boolean {
  try {
    const testKey = '__alias_storage_test__';
    localStorage.setItem(testKey, '1');
    localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

export function saveBiometricLockConfig(config: BiometricLockConfig): BiometricLockConfig {
  const next: BiometricLockConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // caller can check isLocalStorageWritable() to surface explicit warning
  }
  return next;
}

export function isBiometricLockActive(): boolean {
  const cfg = loadBiometricLockConfig();
  const hasUnlockFactor = Boolean((cfg.biometricEnrolled && cfg.credentialId) || (cfg.pinHash && cfg.pinSalt));
  return cfg.enabled && hasUnlockFactor;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return base64ToBytes(padded);
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function derivePinHash(pin: string, saltBase64?: string): Promise<{
  pinSalt: string;
  pinHash: string;
  pinLength: number;
}> {
  const cleanPin = pin.trim();
  if (!/^\d{4,6}$/.test(cleanPin)) {
    throw new Error('Le code PIN doit contenir entre 4 et 6 chiffres.');
  }
  const saltBytes = saltBase64
    ? base64ToBytes(saltBase64)
    : crypto.getRandomValues(new Uint8Array(16));

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(cleanPin),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: toArrayBuffer(saltBytes),
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    return {
      pinSalt: bytesToBase64(saltBytes),
      pinHash: bytesToBase64(new Uint8Array(derivedBits)),
      pinLength: cleanPin.length,
    };
  }

  throw new Error(
    'Ce navigateur/APK ne prend pas en charge le chiffrement sécurisé (WebCrypto). Ouvrez le lien dans Chrome Android.'
  );
}

export async function verifyStoredPin(pin: string): Promise<{
  ok: boolean;
  remainingAttempts: number;
  lockedSeconds: number;
  error?: string;
}> {
  const cfg = loadBiometricLockConfig();
  const now = Date.now();
  if (cfg.lockedUntilMs > now) {
    const lockedSeconds = Math.ceil((cfg.lockedUntilMs - now) / 1000);
    return {
      ok: false,
      remainingAttempts: 0,
      lockedSeconds,
      error: `Trop d’essais. Réessayez dans ${lockedSeconds} s.`,
    };
  }

  if (!cfg.pinSalt || !cfg.pinHash) {
    return {
      ok: false,
      remainingAttempts: 0,
      lockedSeconds: 0,
      error: 'Aucun code PIN de secours n’est configuré.',
    };
  }

  try {
    const candidate = await derivePinHash(pin, cfg.pinSalt);
    const match = constantTimeEqual(
      base64ToBytes(candidate.pinHash),
      base64ToBytes(cfg.pinHash)
    );
    if (match) {
      saveBiometricLockConfig({
        ...cfg,
        failedAttempts: 0,
        lockedUntilMs: 0,
      });
      return { ok: true, remainingAttempts: MAX_FAILED_ATTEMPTS, lockedSeconds: 0 };
    }
  } catch {
    // Treat invalid format as failed attempt
  }

  const nextAttempts = cfg.failedAttempts + 1;
  if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
    const lockedUntilMs = now + LOCKOUT_DURATION_MS;
    saveBiometricLockConfig({
      ...cfg,
      failedAttempts: 0,
      lockedUntilMs,
    });
    return {
      ok: false,
      remainingAttempts: 0,
      lockedSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
      error: `Code incorrect. Verrouillé temporairement (${Math.ceil(LOCKOUT_DURATION_MS / 1000)} s).`,
    };
  }

  saveBiometricLockConfig({
    ...cfg,
    failedAttempts: nextAttempts,
  });
  const remaining = MAX_FAILED_ATTEMPTS - nextAttempts;
  return {
    ok: false,
    remainingAttempts: remaining,
    lockedSeconds: 0,
    error: `Code PIN incorrect (${remaining} essai${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''}).`,
  };
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials?.create) &&
    Boolean(navigator.credentials?.get)
  );
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  try {
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return false;
  } catch {
    return false;
  }
}

export function isLikelyRestrictedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function getFriendlyWebAuthnError(err: any): string {
  const name = String(err?.name || '');
  const msg = String(err?.message || '').toLowerCase();

  if (isAndroidWebView()) {
    return 'Cet APK (WebView Android) bloque le capteur d’empreinte système. Utilisez le code PIN (4 à 6 chiffres) ci-dessous, ou ouvrez le lien dans Chrome Android pour activer l’empreinte native.';
  }
  if (name === 'SecurityError' || msg.includes('publickey-credentials') || msg.includes('permissions policy')) {
    return 'L’empreinte est bloquée dans cet aperçu intégré. Ouvrez l’application dans un onglet Chrome/Safari complet ou utilisez votre code PIN.';
  }
  if (name === 'NotAllowedError') {
    return 'Vérification annulée ou refusée. Réessayez ou utilisez votre code PIN de secours.';
  }
  if (name === 'NotSupportedError' || name === 'InvalidStateError') {
    return 'Cet appareil ne prend pas en charge l’empreinte WebAuthn sur ce navigateur. Utilisez le code PIN de secours.';
  }
  return 'Impossible d’activer l’empreinte sur ce navigateur. Vous pouvez utiliser votre code PIN de secours.';
}

export async function registerBiometricCredential(userDisplayName?: string): Promise<{
  ok: boolean;
  credentialId?: string;
  label?: string;
  error?: string;
}> {
  if (isAndroidWebView()) {
    return {
      ok: false,
      error:
        'Les APK WebView bloquent le capteur d’empreinte système. Configurez votre code PIN (4 à 6 chiffres) ci-dessous dans l’APK, ou ouvrez l’application dans Chrome Android pour utiliser votre empreinte.',
    };
  }
  if (!isWebAuthnSupported()) {
    return {
      ok: false,
      error: 'La biométrie (WebAuthn) n’est pas disponible sur ce navigateur. Utilisez le code PIN.',
    };
  }

  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cleanName = (userDisplayName || 'Utilisateur ALIAS').trim().slice(0, 64) || 'Utilisateur ALIAS';

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: toArrayBuffer(challenge),
        rp: {
          name: 'ALIAS Studio',
        },
        user: {
          id: toArrayBuffer(userId),
          name: cleanName.toLowerCase().replace(/\s+/g, '.') + '@alias.local',
          displayName: cleanName,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60_000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential || !credential.rawId) {
      return { ok: false, error: 'Enregistrement de l’empreinte annulé.' };
    }

    const credentialId = bytesToBase64Url(new Uint8Array(credential.rawId));
    const label = detectDeviceLabel();
    return { ok: true, credentialId, label };
  } catch (err: any) {
    return { ok: false, error: getFriendlyWebAuthnError(err) };
  }
}

export async function verifyBiometricCredential(credentialId?: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!isWebAuthnSupported()) {
    return {
      ok: false,
      error: 'La biométrie n’est pas disponible sur ce navigateur.',
    };
  }

  const targetCredId = credentialId || loadBiometricLockConfig().credentialId;
  if (!targetCredId) {
    return {
      ok: false,
      error: 'Aucune empreinte enregistrée sur ce navigateur.',
    };
  }

  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const allowCredentials: PublicKeyCredentialDescriptor[] = [
      {
        type: 'public-key',
        id: toArrayBuffer(base64UrlToBytes(targetCredId)),
      },
    ];

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: toArrayBuffer(challenge),
        allowCredentials,
        userVerification: 'required',
        timeout: 60_000,
      },
    });

    if (!assertion) {
      return { ok: false, error: 'Vérification biométrique annulée.' };
    }

    const cfg = loadBiometricLockConfig();
    saveBiometricLockConfig({
      ...cfg,
      failedAttempts: 0,
      lockedUntilMs: 0,
    });
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: getFriendlyWebAuthnError(err) };
  }
}

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Cet appareil';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone (Face ID / Touch ID)';
  if (/iPad/i.test(ua)) return 'iPad (Face ID / Touch ID)';
  if (/Android/i.test(ua)) return 'Android (Empreinte / Biométrie)';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac (Touch ID)';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  return 'Ce navigateur';
}
