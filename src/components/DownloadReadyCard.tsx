import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  Link2,
  Loader2,
  Printer,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import {
  PreparedDownload,
  canUseNativeFileShare,
  isAndroidWebView,
  savePreparedFileDirect,
  sharePreparedFile,
  stageServerDownload,
} from '../utils/fileDownload';

interface DownloadReadyCardProps {
  file: PreparedDownload;
  title?: string;
  formatLabel?: string;
  compact?: boolean;
  onClose?: () => void;
}

export const DownloadReadyCard: React.FC<DownloadReadyCardProps> = ({
  file,
  title,
  formatLabel,
  compact = false,
  onClose,
}) => {
  const showNativeShare = canUseNativeFileShare();
  const inApkWebView = Boolean(file.inAndroidWebView || isAndroidWebView());
  const primaryHref = file.url || file.dataUrl || '';
  const altHref = file.dataUrl && file.dataUrl !== primaryHref ? file.dataUrl : '';
  const baseMime = (file.mimeType || file.blob.type || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const isTextLike =
    baseMime === 'text/plain' ||
    baseMime === 'text/html' ||
    baseMime === 'text/csv' ||
    baseMime === 'text/markdown' ||
    baseMime === 'application/json' ||
    /\.(txt|json|csv|md|html?)$/i.test(file.filename);
  const isHtml = baseMime === 'text/html' || /\.html?$/i.test(file.filename);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [textContent, setTextContent] = useState<string>('');
  const [copiedText, setCopiedText] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [stagedUrl, setStagedUrl] = useState<string | undefined>(file.serverUrl);
  const [isStagingLink, setIsStagingLink] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const htmlIframeRef = useRef<HTMLIFrameElement | null>(null);

  const ensureServerLink = async (): Promise<string | undefined> => {
    if (stagedUrl) return stagedUrl;
    setIsStagingLink(true);
    setStatusNotice(null);
    const url = await stageServerDownload(file.blob, file.filename, file.mimeType);
    setIsStagingLink(false);
    if (url) {
      setStagedUrl(url);
    }
    return url;
  };

  const handleDirectApkDownload = async () => {
    setStatusNotice(null);
    setIsStagingLink(true);
    const url = await savePreparedFileDirect(
      { ...file, serverUrl: stagedUrl },
      true
    );
    setIsStagingLink(false);
    if (url) {
      setStagedUrl(url);
      setStatusNotice(
        'Téléchargement direct lancé. Si votre APK bloque la sauvegarde, appuyez sur « Copier le lien » puis ouvrez-le dans Chrome.'
      );
    } else {
      setStatusNotice(
        'Connexion serveur indisponible pour créer le lien direct. Utilisez « Enregistrer / Partager » ou « Aperçu intégré ».'
      );
    }
  };

  const handleCopyDownloadLink = async () => {
    setStatusNotice(null);
    const url = await ensureServerLink();
    if (!url) {
      setStatusNotice('Impossible de générer le lien temporaire hors connexion.');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setStatusNotice('Lien valable 20 min copié ! Collez-le dans Chrome pour enregistrer le fichier.');
      setTimeout(() => setCopiedLink(false), 2600);
    } catch {
      setStatusNotice(`Lien direct : ${url}`);
    }
  };

  const handlePrintFromViewer = () => {
    try {
      if (isHtml && htmlIframeRef.current?.contentWindow) {
        htmlIframeRef.current.contentWindow.focus();
        htmlIframeRef.current.contentWindow.print();
        return;
      }
      window.print();
    } catch {
      setStatusNotice('Utilisez « Enregistrer / Partager » ou « Lien direct (APK) » pour sauvegarder ce document.');
    }
  };

  const handleOpenInAppViewer = async () => {
    setStatusNotice(null);
    if (isTextLike && !textContent) {
      try {
        const raw = await file.blob.text();
        setTextContent(raw);
      } catch {
        setTextContent('Aperçu texte indisponible.');
      }
    }
    setViewerOpen(true);
  };

  const handleShareNow = async () => {
    setStatusNotice(null);
    const ok = await sharePreparedFile(file, title);
    if (!ok) {
      setStatusNotice(
        'Le partage direct est bloqué par ce navigateur/APK. Utilisez « Lien direct (APK) » ou « Copier le lien » pour l’ouvrir dans Chrome.'
      );
    }
  };

  const handleCopyText = async () => {
    try {
      const txt = textContent || (await file.blob.text());
      await navigator.clipboard.writeText(txt);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2200);
    } catch {
      setStatusNotice('Copie impossible automatiquement.');
    }
  };

  const viewerModal = viewerOpen ? (
    <div className="fixed inset-0 z-[95] bg-black/90 backdrop-blur-sm flex flex-col p-3 sm:p-5">
      <div className="w-full max-w-4xl mx-auto flex-1 min-h-0 bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden flex flex-col shadow-2xl">
        <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">
            <p className="text-xs sm:text-sm font-bold text-white truncate">{file.filename}</p>
            <p className="text-[11px] text-slate-400">Aperçu intégré sans quitter l’application</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isTextLike && (
              <button
                type="button"
                onClick={() => void handleCopyText()}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-1"
              >
                {copiedText ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedText ? 'Copié' : 'Copier tout'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopyDownloadLink()}
              disabled={isStagingLink}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
              <span>{copiedLink ? 'Lien copié' : 'Copier le lien'}</span>
            </button>
            {showNativeShare && (
              <button
                type="button"
                onClick={() => void handleShareNow()}
                className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Partager / Enregistrer</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void savePreparedFileDirect({ ...file, serverUrl: stagedUrl }, inApkWebView)}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Télécharger</span>
            </button>
            {typeof window !== 'undefined' && typeof window.print === 'function' && (
              <button
                type="button"
                onClick={handlePrintFromViewer}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimer / PDF</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewerOpen(false)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              aria-label="Fermer l'aperçu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-4 bg-slate-950">
          {isHtml ? (
            <iframe
              ref={htmlIframeRef}
              srcDoc={textContent}
              sandbox=""
              title={file.filename}
              className="w-full h-full min-h-[65vh] rounded-xl bg-white border border-slate-700"
            />
          ) : isTextLike ? (
            <pre className="whitespace-pre-wrap break-words text-xs sm:text-sm font-mono text-slate-200 leading-relaxed bg-slate-900 border border-slate-800 rounded-xl p-4">
              {textContent}
            </pre>
          ) : (
            <div className="w-full h-full min-h-[65vh] flex flex-col gap-3">
              <object
                data={primaryHref}
                type="application/pdf"
                className="w-full flex-1 min-h-[55vh] rounded-xl bg-white border border-slate-700"
              >
                <div className="p-6 text-center space-y-3 bg-slate-900 rounded-xl border border-slate-800">
                  <p className="text-xs sm:text-sm text-slate-200">
                    Cet APK / navigateur mobile n’affiche pas les PDF intégrés. Utilisez « Télécharger », « Lien direct (APK) » ou « Copier le lien » pour l’ouvrir dans Chrome.
                  </p>
                </div>
              </object>
            </div>
          )}
        </div>
      </div>
    </div>
  ) : null;

  if (compact) {
    return (
      <>
        <div className="bg-emerald-950/95 border border-emerald-500/50 text-emerald-100 px-3.5 py-2 rounded-2xl text-xs shadow-2xl flex flex-wrap items-center gap-2 max-w-[calc(100vw-2rem)]">
          <button
            type="button"
            onClick={() => void handleDirectApkDownload()}
            disabled={isStagingLink}
            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 max-w-[180px] disabled:opacity-60"
          >
            {isStagingLink ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">{file.filename}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyDownloadLink()}
            disabled={isStagingLink}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-[11px] font-semibold inline-flex items-center gap-1"
          >
            {copiedLink ? <Check className="w-3 h-3 text-emerald-400" /> : <Link2 className="w-3 h-3" />}
            <span>{copiedLink ? 'Copié' : 'Lien'}</span>
          </button>
          {showNativeShare && (
            <button
              type="button"
              onClick={() => void handleShareNow()}
              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Share2 className="w-3 h-3 shrink-0" />
              <span>Enregistrer</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleOpenInAppViewer()}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-[11px] font-semibold inline-flex items-center gap-1"
          >
            <Eye className="w-3 h-3 shrink-0" />
            <span>Aperçu</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="p-1 rounded-lg hover:bg-emerald-900 text-emerald-300 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {viewerModal}
      </>
    );
  }

  return (
    <>
      <div className="p-3.5 rounded-2xl bg-emerald-950/45 border border-emerald-500/40 space-y-2.5 min-w-0 text-left">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <span className="text-xs font-semibold text-emerald-200 break-words min-w-0 flex-1">
            {formatLabel ? `Fichier ${formatLabel} prêt` : 'Fichier prêt'} : {file.filename}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="text-[11px] text-slate-300 hover:text-white font-medium shrink-0"
            >
              Fermer
            </button>
          )}
        </div>

        <p className="text-[11px] text-slate-300 break-words leading-relaxed">
          {inApkWebView ? (
            <>
              Mode <strong className="text-amber-300">APK détecté</strong> : appuyez sur <strong className="text-white">Lien direct (APK)</strong>. Si votre APK bloque le téléchargement, utilisez <strong className="text-white">Copier le lien</strong> puis collez-le dans Chrome.
            </>
          ) : (
            <>
              Choisissez <strong className="text-white">Télécharger</strong>, ou sur mobile/APK <strong className="text-white">Lien direct (APK)</strong> / <strong className="text-white">Copier le lien</strong> si le téléchargement est bloqué.
            </>
          )}
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleDirectApkDownload()}
            disabled={isStagingLink}
            className="flex-1 min-w-[145px] py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 text-center disabled:opacity-60"
          >
            {isStagingLink ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{inApkWebView ? 'Lien direct (APK)' : 'Télécharger (direct)'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyDownloadLink()}
            disabled={isStagingLink}
            className="flex-1 min-w-[130px] py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 text-center disabled:opacity-60"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <Link2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{copiedLink ? 'Lien copié !' : 'Copier le lien'}</span>
          </button>

          {showNativeShare && (
            <button
              type="button"
              onClick={() => void handleShareNow()}
              className="py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 text-center"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>Partager</span>
            </button>
          )}

          {!inApkWebView && altHref && (
            <a
              href={altHref}
              download={file.filename}
              className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 text-center"
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>Mode mobile</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => void handleOpenInAppViewer()}
            className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>Aperçu</span>
          </button>
        </div>

        {statusNotice && (
          <p className="text-[11px] text-amber-300 break-words leading-relaxed">{statusNotice}</p>
        )}
      </div>
      {viewerModal}
    </>
  );
};
