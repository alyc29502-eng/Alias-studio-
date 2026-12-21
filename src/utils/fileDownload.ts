export interface PreparedDownload {
  blob: Blob;
  url: string;
  dataUrl?: string;
  serverUrl?: string;
  filename: string;
  mimeType: string;
  inIframe: boolean;
  inAndroidWebView: boolean;
}

const activeBlobUrls = new Set<string>();

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/**
 * Detects Android WebView APK wrappers (such as FreeWebToApk / WebIntoApp / generic Android WebView)
 * where blob:/data: downloads and WebAuthn biometrics are commonly restricted by Android defaults.
 */
export function isAndroidWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (!/Android/i.test(ua)) return false;
  if (/;\s*wv\)/i.test(ua) || /\bwv\b/i.test(ua)) return true;
  if (/Version\/\d+\.\d+\s+Chrome\//i.test(ua) && !/EdgA|OPR|SamsungBrowser/i.test(ua)) {
    return true;
  }
  return false;
}

export function sanitizeClientFilename(rawFilename: string, fallback = 'document_alias.pdf'): string {
  const cleaned = String(rawFilename || fallback)
    .replace(/[\r\n"\\/:*?<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function registerPersistentBlobUrl(blob: Blob): string {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return '';
  }
  const url = URL.createObjectURL(blob);
  activeBlobUrls.add(url);
  if (activeBlobUrls.size > 16) {
    const oldest = activeBlobUrls.values().next().value;
    if (oldest) {
      activeBlobUrls.delete(oldest);
      try {
        URL.revokeObjectURL(oldest);
      } catch {
        // Ignore
      }
    }
  }
  return url;
}

async function blobToDataUrl(blob: Blob, maxBytes = 12 * 1024 * 1024): Promise<string | undefined> {
  if (typeof FileReader === 'undefined' || !blob || blob.size === 0 || blob.size > maxBytes) {
    return undefined;
  }
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        resolve(typeof reader.result === 'string' ? reader.result : undefined);
      };
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    } catch {
      resolve(undefined);
    }
  });
}

export function triggerAnchorClick(href: string, downloadFilename?: string): void {
  if (typeof document === 'undefined' || !href) return;
  const a = document.createElement('a');
  a.href = href;
  if (downloadFilename) {
    a.download = downloadFilename;
  }
  // Never use target="_blank" to avoid leaving SPA or triggering cookie interstitials.
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (document.body.contains(a)) {
      document.body.removeChild(a);
    }
  }, 1500);
}

/**
 * Uploads the generated file briefly (20 min TTL) to the server's ephemeral HTTPS download endpoint
 * so Android WebView APKs (which reject blob:/data: links) can download it via DownloadManager.
 */
export async function stageServerDownload(
  blob: Blob,
  filename: string,
  mimeType?: string
): Promise<string | undefined> {
  if (typeof window === 'undefined' || !blob || blob.size === 0 || blob.size > 55 * 1024 * 1024) {
    return undefined;
  }
  const safeFilename = sanitizeClientFilename(filename);
  const cleanMime = (mimeType || blob.type || 'application/octet-stream').split(';')[0].trim();

  try {
    const resp = await fetch('/api/prepare-download-raw', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-download-filename': encodeURIComponent(safeFilename),
        'x-download-mime': cleanMime,
      },
      body: blob,
      signal: AbortSignal.timeout(25_000),
    });
    if (!resp.ok) return undefined;
    const data = await resp.json().catch(() => null);
    if (data?.success && typeof data.downloadUrl === 'string' && data.downloadUrl.startsWith('/api/download-file/')) {
      return `${window.location.origin}${data.downloadUrl}`;
    }
  } catch {
    // Fallback gracefully to blob:/data: if offline or timeout
  }
  return undefined;
}

/**
 * Uses a real HTTPS Content-Disposition: attachment URL inside a hidden iframe/anchor so
 * Android WebView receives a standard HTTP file download without unloading the SPA.
 */
export function triggerServerAttachmentDownload(serverUrl: string, filename: string): void {
  if (typeof document === 'undefined' || !serverUrl) return;
  try {
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.src = serverUrl;
    document.body.appendChild(iframe);
    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
    }, 30_000);
  } catch {
    triggerAnchorClick(serverUrl, filename);
  }
}

/**
 * Reliable cross-browser & Android APK download helper:
 * - In Android WebView APKs: stages the file on the server HTTPS endpoint first so native
 *   DownloadManager can save it cleanly to Downloads (since WebView ignores blob:/data: links).
 * - In standard browsers: triggers synchronous blob: click immediately and stages a backup
 *   HTTPS link only on demand (or inside WebView).
 */
export async function triggerReliableFileDownload(
  blob: Blob,
  filename: string,
  mimeType: string
): Promise<PreparedDownload> {
  const safeFilename = sanitizeClientFilename(filename);
  const inIframe = isRunningInIframe();
  const inAndroidWebView = isAndroidWebView();
  const blobUrl = registerPersistentBlobUrl(blob);

  let serverUrl: string | undefined;
  if (inAndroidWebView) {
    serverUrl = await stageServerDownload(blob, safeFilename, mimeType);
    if (serverUrl) {
      triggerServerAttachmentDownload(serverUrl, safeFilename);
    } else if (blobUrl) {
      triggerAnchorClick(blobUrl, safeFilename);
    }
  } else if (blobUrl) {
    triggerAnchorClick(blobUrl, safeFilename);
  }

  const dataUrl = await blobToDataUrl(blob);
  if (!blobUrl && !serverUrl && dataUrl) {
    triggerAnchorClick(dataUrl, safeFilename);
  }

  return {
    blob,
    url: blobUrl || dataUrl || serverUrl || '',
    dataUrl,
    serverUrl,
    filename: safeFilename,
    mimeType: mimeType || blob.type || 'application/octet-stream',
    inIframe,
    inAndroidWebView,
  };
}

/**
 * Direct save invoked from user click.
 * Uses server HTTPS attachment in Android WebView, File System Access API on desktop Chrome,
 * and blob:/data: anchor click elsewhere.
 */
export async function savePreparedFileDirect(
  prepared: Pick<
    PreparedDownload,
    'blob' | 'url' | 'dataUrl' | 'serverUrl' | 'filename' | 'mimeType' | 'inIframe' | 'inAndroidWebView'
  >,
  preferServerHttps = false
): Promise<string | undefined> {
  if (preferServerHttps || prepared.inAndroidWebView || isAndroidWebView()) {
    const stagedUrl =
      prepared.serverUrl ||
      (await stageServerDownload(prepared.blob, prepared.filename, prepared.mimeType));
    if (stagedUrl) {
      triggerServerAttachmentDownload(stagedUrl, prepared.filename);
      return stagedUrl;
    }
  }

  const cleanMime = (prepared.mimeType || 'application/octet-stream').split(';')[0].trim();
  const win = typeof window !== 'undefined' ? (window as any) : null;

  if (win && typeof win.showSaveFilePicker === 'function' && !prepared.inIframe) {
    try {
      const extMatch = prepared.filename.match(/\.([a-zA-Z0-9]+)$/);
      const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.bin';
      const handle = await win.showSaveFilePicker({
        suggestedName: prepared.filename,
        types: [
          {
            description: 'Document ALIAS',
            accept: { [cleanMime || 'application/octet-stream']: [ext] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(prepared.blob);
      await writable.close();
      return prepared.serverUrl;
    } catch (err: any) {
      if (err?.name === 'AbortError') return prepared.serverUrl;
      // Fall through to anchor download
    }
  }

  const href = prepared.url || prepared.dataUrl || '';
  if (href) {
    triggerAnchorClick(href, prepared.filename);
  }
  return prepared.serverUrl;
}

export function canUseNativeFileShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function sharePreparedFile(
  prepared: Pick<PreparedDownload, 'blob' | 'filename' | 'mimeType'>,
  title?: string
): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }

  const rawMime = (prepared.mimeType || prepared.blob.type || 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase();

  const candidates: File[] = [
    new File([prepared.blob], prepared.filename, {
      type: rawMime || 'application/octet-stream',
    }),
  ];

  if (rawMime === 'application/json' || prepared.filename.toLowerCase().endsWith('.json')) {
    candidates.push(
      new File([prepared.blob], prepared.filename.replace(/\.json$/i, '.txt'), {
        type: 'text/plain',
      })
    );
  }
  if (rawMime === 'text/html' || prepared.filename.toLowerCase().endsWith('.html')) {
    candidates.push(
      new File([prepared.blob], prepared.filename, {
        type: 'text/plain',
      })
    );
  }

  for (const file of candidates) {
    try {
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: title || prepared.filename,
          files: [file],
        });
        return true;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return false;
      }
    }
  }

  if (
    (rawMime.startsWith('text/') || rawMime === 'application/json') &&
    prepared.blob.size <= 180 * 1024
  ) {
    try {
      const text = await prepared.blob.text();
      await navigator.share({
        title: title || prepared.filename,
        text,
      });
      return true;
    } catch {
      // ignore
    }
  }

  return false;
}
