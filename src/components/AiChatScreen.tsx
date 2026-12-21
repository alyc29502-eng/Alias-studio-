import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquare,
  Send,
  Sparkles,
  BookOpen,
  Copy,
  Check,
  Square,
  AlertCircle,
  Plus,
  Bot,
  User as UserIcon,
  History,
  Trash2,
  Pencil,
  X,
  Search,
  Wand2,
  Mic,
  Volume2,
  VolumeX,
  Loader2,
  Paperclip,
  Film,
  Image as ImageIcon,
  FileAudio,
  FileText,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { Book } from '../types/book';
import { AiAppAction, AppTab } from '../types/aiActions';
import { useAppSettings } from '../context/AppSettingsContext';
import {
  speakTextSmart,
  stopAllSpeech,
  warmUpBrowserVoices,
} from '../utils/speechPlayback';
import {
  getTotalIllustrationSlotsCount,
  resolveEffectiveIllustrationMode,
} from '../utils/illustrationPlanner';

export interface AiChatAttachment {
  id: string;
  kind: 'image' | 'video' | 'audio' | 'pdf';
  name: string;
  mimeType: string;
  sizeBytes: number;
  fileUri?: string;
  previewDataUrl?: string;
  status: 'uploading' | 'ready' | 'error';
  errorMessage?: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: string;
  actions?: AiAppAction[];
  attachments?: AiChatAttachment[];
}

export interface AiChatThread {
  id: string;
  title: string;
  messages: AiChatMessage[];
  selectedBookId: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiChatAppState {
  currentTab: AppTab;
  booksCount: number;
  authUserEmail?: string | null;
  isSyncingCloud?: boolean;
  isCreationModalOpen?: boolean;
  activeView?: string | null;
  activeViewBookTitle?: string | null;
}

interface AiChatScreenProps {
  books: Book[];
  appState?: AiChatAppState;
  onCreateBookFromChat: (payload: { title: string; idea: string }) => void;
  onExecuteAiActions?: (actions: AiAppAction[]) => void;
  onOpenSettings?: () => void;
}

const LEGACY_CHAT_STORAGE_KEY = 'alias_ai_chat_history_v1';
const THREADS_STORAGE_KEY = 'alias_ai_chat_threads_v1';
const AUTO_SPEAK_STORAGE_KEY = 'alias_chat_auto_speak_v1';

const STARTER_PROMPTS = [
  {
    label: 'Automatiser un livre & fond',
    prompt:
      "Configure-moi un livre de 20 pages sur les plantes médicinales du quotidien, avec un fond crème #FFF8E7 pour les pages et les illustrations clés.",
  },
  {
    label: 'Discuter librement',
    prompt:
      "Parlons comme deux amis : quels sont selon toi les 3 leviers les plus efficaces pour développer une discipline personnelle durable ?",
  },
  {
    label: 'Piloter l’application',
    prompt:
      "Montre-moi un résumé de mes livres actuels et explique-moi comment personnaliser l'arrière-plan du document, la boutique et l'export.",
  },
  {
    label: 'Préparer un exposé ou cours',
    prompt:
      "J'ai besoin de préparer un exposé oral clair et complet pour la classe. Quelles étapes et problématiques me conseilles-tu ?",
  },
];

function createEmptyThread(selectedBookId = ''): AiChatThread {
  const now = new Date().toISOString();
  return {
    id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: 'Nouvelle discussion',
    messages: [],
    selectedBookId,
    createdAt: now,
    updatedAt: now,
  };
}

function deriveThreadTitle(firstUserPrompt: string): string {
  const cleaned = firstUserPrompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Nouvelle discussion';
  return cleaned.length > 44 ? `${cleaned.slice(0, 41).trim()}...` : cleaned;
}

function formatThreadTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const date = new Date(ts);
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();
  if (isToday) {
    return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

function loadInitialChatState(): { threads: AiChatThread[]; activeThreadId: string } {
  try {
    const rawThreads = localStorage.getItem(THREADS_STORAGE_KEY);
    if (rawThreads) {
      const parsed = JSON.parse(rawThreads);
      if (Array.isArray(parsed?.threads) && parsed.threads.length > 0) {
        const validThreads: AiChatThread[] = parsed.threads
          .filter((t: any) => t && typeof t.id === 'string' && Array.isArray(t.messages))
          .map((t: any) => ({
            id: t.id,
            title: String(t.title || 'Discussion'),
            messages: t.messages,
            selectedBookId: typeof t.selectedBookId === 'string' ? t.selectedBookId : '',
            createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString(),
            updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : new Date().toISOString(),
          }));
        if (validThreads.length > 0) {
          const activeExists = validThreads.some((t) => t.id === parsed.activeThreadId);
          return {
            threads: validThreads,
            activeThreadId: activeExists ? parsed.activeThreadId : validThreads[0].id,
          };
        }
      }
    }

    // Seamless migration from single-thread legacy storage if present
    const legacyRaw = localStorage.getItem(LEGACY_CHAT_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      const legacyMsgs: AiChatMessage[] = Array.isArray(legacy?.messages) ? legacy.messages : [];
      if (legacyMsgs.length > 0) {
        const firstUser = legacyMsgs.find((m) => m.role === 'user');
        const migrated = createEmptyThread(
          typeof legacy?.selectedBookId === 'string' ? legacy.selectedBookId : ''
        );
        migrated.messages = legacyMsgs;
        migrated.title = firstUser ? deriveThreadTitle(firstUser.text) : 'Discussion précédente';
        migrated.updatedAt =
          legacyMsgs[legacyMsgs.length - 1]?.createdAt || new Date().toISOString();
        return {
          threads: [migrated],
          activeThreadId: migrated.id,
        };
      }
    }
  } catch {
    // ignore invalid cache
  }

  const fresh = createEmptyThread();
  return {
    threads: [fresh],
    activeThreadId: fresh.id,
  };
}

function renderFormattedInline(line: string): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-800/90 text-indigo-300 font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderFormattedMessage(text: string): React.ReactNode {
  const blocks = text.split(/\n{2,}/);
  return blocks.map((block, bIdx) => {
    const lines = block.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length === 0) return null;

    const isBulletBlock = lines.every((l) => /^\s*[-*•]\s+/.test(l));
    if (isBulletBlock) {
      return (
        <ul key={bIdx} className="list-disc pl-5 space-y-1.5 my-2">
          {lines.map((line, lIdx) => (
            <li key={lIdx} className="leading-relaxed">
              {renderFormattedInline(line.replace(/^\s*[-*•]\s+/, ''))}
            </li>
          ))}
        </ul>
      );
    }

    const isOrderedBlock = lines.every((l) => /^\s*\d+[.)]\s+/.test(l));
    if (isOrderedBlock) {
      return (
        <ol key={bIdx} className="list-decimal pl-5 space-y-1.5 my-2">
          {lines.map((line, lIdx) => (
            <li key={lIdx} className="leading-relaxed">
              {renderFormattedInline(line.replace(/^\s*\d+[.)]\s+/, ''))}
            </li>
          ))}
        </ol>
      );
    }

    return (
      <div key={bIdx} className="space-y-1.5 my-2 first:mt-0 last:mb-0">
        {lines.map((line, lIdx) => {
          const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
          if (headingMatch) {
            return (
              <h4 key={lIdx} className="font-semibold text-white text-sm sm:text-[15px] pt-1">
                {renderFormattedInline(headingMatch[2])}
              </h4>
            );
          }
          return (
            <p key={lIdx} className="leading-relaxed">
              {renderFormattedInline(line)}
            </p>
          );
        })}
      </div>
    );
  });
}

function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

async function createMediaPreviewThumbnail(
  file: File,
  kind: 'image' | 'video' | 'audio' | 'pdf'
): Promise<string | undefined> {
  if (kind === 'audio' || kind === 'pdf' || typeof document === 'undefined') return undefined;

  if (kind === 'image') {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 280;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || maxDim) * scale));
          const h = Math.max(1, Math.round((img.height || maxDim) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          URL.revokeObjectURL(url);
          resolve(dataUrl.length <= 45_000 ? dataUrl : undefined);
        } catch {
          URL.revokeObjectURL(url);
          resolve(undefined);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(undefined);
      };
      img.src = url;
    });
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let settled = false;
    const finish = (res?: string) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(res);
    };
    const timer = window.setTimeout(() => finish(undefined), 3500);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.onloadeddata = () => {
      try {
        video.currentTime = Math.min(0.4, (video.duration || 1) * 0.15);
      } catch {
        // capture frame 0 directly
      }
    };
    video.onseeked = () => {
      try {
        const vw = video.videoWidth || 320;
        const vh = video.videoHeight || 180;
        const scale = Math.min(1, 280 / Math.max(vw, vh));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vw * scale));
        canvas.height = Math.max(1, Math.round(vh * scale));
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
        window.clearTimeout(timer);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        finish(dataUrl.length <= 45_000 ? dataUrl : undefined);
      } catch {
        window.clearTimeout(timer);
        finish(undefined);
      }
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      finish(undefined);
    };
    video.src = url;
  });
}

function extractBookSeedFromMessage(replyText: string, previousUserText?: string): {
  title: string;
  idea: string;
} {
  const firstHeading = replyText.match(/^#{1,3}\s+(.+)$/m)?.[1]?.replace(/\*\*/g, '').trim();
  const sourceTitle =
    firstHeading || previousUserText || replyText.split('\n')[0] || 'Nouveau projet';
  const cleanTitle =
    sourceTitle.length > 68 ? `${sourceTitle.slice(0, 65).trim()}...` : sourceTitle.trim();
  const ideaBody = replyText.slice(0, 1400).trim();
  return {
    title: cleanTitle || 'Nouveau livre',
    idea: ideaBody,
  };
}

export const AiChatScreen: React.FC<AiChatScreenProps> = ({
  books,
  appState,
  onCreateBookFromChat,
  onExecuteAiActions,
  onOpenSettings,
}) => {
  const { settings, languageOption, updateSettings, resolveAudioBcp47, t } = useAppSettings();
  const initialStateRef = useRef(loadInitialChatState());
  const [threads, setThreads] = useState<AiChatThread[]>(initialStateRef.current.threads);
  const [activeThreadId, setActiveThreadId] = useState<string>(
    initialStateRef.current.activeThreadId
  );

  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const [historySearch, setHistorySearch] = useState<string>('');
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [editingTitleDraft, setEditingTitleDraft] = useState<string>('');

  const [input, setInput] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [streamingText, setStreamingText] = useState<string>('');
  const [streamingThreadId, setStreamingThreadId] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Voice output (TTS) & Voice input (Microphone + STT) state
  const autoSpeak = settings.autoSpeakChat;
  const setAutoSpeak = (next: boolean) => updateSettings({ autoSpeakChat: next });
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [micPermissionBlocked, setMicPermissionBlocked] = useState<boolean>(false);
  const [pendingAttachments, setPendingAttachments] = useState<AiChatAttachment[]>([]);
  const [isDraggingMedia, setIsDraggingMedia] = useState<boolean>(false);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const audioFallbackInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const speechRecRef = useRef<any>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const autoSpeakRef = useRef<boolean>(autoSpeak);
  autoSpeakRef.current = autoSpeak;

  const activeThread =
    threads.find((t) => t.id === activeThreadId) || threads[0] || createEmptyThread();
  const messages = activeThread.messages;
  const selectedBookId = activeThread.selectedBookId || '';
  const selectedBook = books.find((b) => b.id === selectedBookId) || null;

  useEffect(() => {
    try {
      const compactThreads = threads.slice(0, 40).map((t) => ({
        ...t,
        messages: t.messages.slice(-60).map((m) => ({
          ...m,
          attachments: Array.isArray(m.attachments)
            ? m.attachments.map((att) => ({
                id: att.id,
                kind: att.kind,
                name: att.name,
                mimeType: att.mimeType,
                sizeBytes: att.sizeBytes,
                fileUri: att.fileUri,
                previewDataUrl:
                  att.previewDataUrl && att.previewDataUrl.length <= 45_000
                    ? att.previewDataUrl
                    : undefined,
                status: att.status,
              }))
            : undefined,
        })),
      }));
      localStorage.setItem(
        THREADS_STORAGE_KEY,
        JSON.stringify({
          threads: compactThreads,
          activeThreadId,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [threads, activeThreadId]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streamingText, chatError, activeThreadId]);

  const sortedThreads = [...threads].sort(
    (a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)
  );

  const filteredThreads = sortedThreads.filter((t) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      t.title.toLowerCase().includes(q) ||
      t.messages.some((m) => m.text.toLowerCase().includes(q))
    );
  });

  // autoSpeak persistence is managed by AppSettingsProvider

  const stopVoicePlayback = () => {
    stopAllSpeech(ttsAbortRef);
    setSpeakingMessageId(null);
    setLoadingTtsId(null);
  };

  useEffect(() => {
    const cleanupVoices = warmUpBrowserVoices();
    return () => {
      cleanupVoices();
      stopAllSpeech(ttsAbortRef);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      try {
        speechRecRef.current?.stop?.();
      } catch {
        // ignore
      }
      mediaStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
    };
  }, []);

  const handleToggleSpeakMessage = (msgId: string, rawText: string) => {
    if (speakingMessageId === msgId || loadingTtsId === msgId) {
      stopVoicePlayback();
      return;
    }

    const cleaned = rawText
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .trim();
    if (!cleaned) return;

    const targetBcp47 = resolveAudioBcp47(selectedBook?.language);

    void speakTextSmart({
      text: cleaned,
      bcp47: targetBcp47,
      voice: settings.ttsVoice,
      rate: settings.speechRate,
      abortRef: ttsAbortRef,
      onLoading: () => {
        setLoadingTtsId(msgId);
        setSpeakingMessageId(null);
      },
      onStart: () => {
        setLoadingTtsId(null);
        setSpeakingMessageId(msgId);
      },
      onEnd: () => {
        setLoadingTtsId((curr) => (curr === msgId ? null : curr));
        setSpeakingMessageId((curr) => (curr === msgId ? null : curr));
      },
      onError: () => {
        setLoadingTtsId((curr) => (curr === msgId ? null : curr));
        setSpeakingMessageId((curr) => (curr === msgId ? null : curr));
      },
    });
  };

  const transcribeAndSendAudioBlob = async (blob: Blob, mimeType: string) => {
    if (blob.size < 350) {
      setChatError('Enregistrement trop bref. Parlez un peu plus longtemps puis réessayez.');
      return;
    }

    setIsTranscribing(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error("Impossible de lire l'audio enregistré."));
        reader.readAsDataURL(blob);
      });
      const base64Audio = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

      const resp = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64Audio,
          mimeType,
          language: languageOption.bcp47,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success || !data?.text) {
        throw new Error(data?.error || 'Impossible de transcrire ce message vocal.');
      }
      setIsTranscribing(false);
      setMicPermissionBlocked(false);
      await sendMessage(String(data.text).trim(), true);
    } catch (err: any) {
      setIsTranscribing(false);
      setChatError(err?.message || 'Erreur lors de la transcription vocale.');
    }
  };

  const handleAudioFallbackFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setChatError(null);
    setMicPermissionBlocked(false);
    await transcribeAndSendAudioBlob(file, file.type || 'audio/mpeg');
  };

  const handleUploadMediaFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;
    setChatError(null);

    const remainingSlots = Math.max(0, 4 - pendingAttachments.length);
    if (remainingSlots === 0) {
      setChatError('Vous pouvez joindre jusqu’à 4 fichiers (PDF, vidéo, photo ou audio) par message.');
      return;
    }

    const filesToProcess = incoming.slice(0, remainingSlots);
    for (const file of filesToProcess) {
      const lower = file.name.toLowerCase();
      const rawType = (file.type || '').toLowerCase();
      const isPdf = rawType === 'application/pdf' || lower.endsWith('.pdf');
      const isVideo =
        rawType.startsWith('video/') ||
        /\.(mp4|mov|webm|m4v|avi|mkv|3gp)$/.test(lower);
      const isImage =
        rawType.startsWith('image/') ||
        /\.(png|jpe?g|webp|gif|heic)$/.test(lower);
      const isAudio =
        rawType.startsWith('audio/') ||
        /\.(mp3|wav|m4a|ogg|aac)$/.test(lower);

      if (!isPdf && !isVideo && !isImage && !isAudio) {
        setChatError(
          `Le fichier « ${file.name} » n’est pas pris en charge. Importez un fichier PDF, une vidéo (MP4, MOV, WebM), une photo (PNG, JPG, WebP) ou un audio.`
        );
        continue;
      }

      if (file.size > 98 * 1024 * 1024) {
        setChatError(
          `Le fichier « ${file.name} » dépasse 98 Mo. Compressez ou découpez le fichier puis réessayez.`
        );
        continue;
      }

      const kind: 'image' | 'video' | 'audio' | 'pdf' = isPdf
        ? 'pdf'
        : isVideo
        ? 'video'
        : isAudio
        ? 'audio'
        : 'image';
      const attId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const fallbackMime = isPdf
        ? 'application/pdf'
        : isVideo
        ? 'video/mp4'
        : isAudio
        ? 'audio/mpeg'
        : 'image/jpeg';

      setPendingAttachments((prev) => [
        ...prev,
        {
          id: attId,
          kind,
          name: file.name || 'media',
          mimeType: file.type || fallbackMime,
          sizeBytes: file.size,
          status: 'uploading',
        },
      ]);

      void (async () => {
        try {
          const [previewDataUrl, uploadResp] = await Promise.all([
            createMediaPreviewThumbnail(file, kind).catch(() => undefined),
            fetch('/api/chat/upload-media', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/octet-stream',
                'x-media-filename': encodeURIComponent(file.name || 'media'),
                'x-media-mime': file.type || fallbackMime,
              },
              body: file,
            }),
          ]);

          const data = await uploadResp.json().catch(() => ({}));
          if (!uploadResp.ok || !data?.success || !data?.fileUri) {
            throw new Error(
              data?.error || `Échec de l'envoi de « ${file.name} » (${uploadResp.status}).`
            );
          }

          setPendingAttachments((prev) =>
            prev.map((a) =>
              a.id === attId
                ? {
                    ...a,
                    status: 'ready',
                    fileUri: String(data.fileUri),
                    mimeType: String(data.mimeType || a.mimeType),
                    previewDataUrl: previewDataUrl || a.previewDataUrl,
                  }
                : a
            )
          );
        } catch (err: any) {
          const msg = err?.message || "Impossible d'importer ce fichier.";
          setPendingAttachments((prev) =>
            prev.map((a) =>
              a.id === attId ? { ...a, status: 'error', errorMessage: msg } : a
            )
          );
          setChatError(msg);
        }
      })();
    }
  };

  const handleToggleMicrophone = async () => {
    if (isTranscribing || isSending) return;

    if (isRecording) {
      setIsRecording(false);
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          // ignore
        }
        return;
      }
      try {
        if (mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.requestData?.();
        }
        mediaRecorderRef.current?.stop();
      } catch {
        mediaStreamRef.current?.getTracks().forEach((tr) => tr.stop());
        mediaStreamRef.current = null;
      }
      return;
    }

    stopVoicePlayback();
    setChatError(null);
    setMicPermissionBlocked(false);

    // Ensure any leftover microphone stream is fully released before re-opening
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
      await new Promise((r) => setTimeout(r, 120));
    }

    const startSpeechRecognitionFallback = (): boolean => {
      const SpeechRec =
        typeof window !== 'undefined'
          ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
          : null;
      if (!SpeechRec) return false;
      try {
        const recognition = new SpeechRec();
        recognition.lang = languageOption.bcp47;
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        let finalTranscript = '';

        recognition.onresult = (event: any) => {
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const tr = event.results[i]?.[0]?.transcript || '';
            if (event.results[i]?.isFinal) finalTranscript += ` ${tr}`;
          }
        };
        recognition.onerror = (ev: any) => {
          speechRecRef.current = null;
          setIsRecording(false);
          const errCode = String(ev?.error || '');
          if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
            setMicPermissionBlocked(true);
            setChatError(
              "Le navigateur ou le cadre bloque l'accès au microphone. Cliquez sur le cadenas (🔒) à gauche de l'adresse pour autoriser le Microphone, ou importez un mémo vocal."
            );
          } else if (errCode !== 'aborted' && errCode !== 'no-speech') {
            setChatError("Impossible d'écouter au microphone. Réessayez ou importez un fichier audio.");
          }
        };
        recognition.onend = () => {
          speechRecRef.current = null;
          setIsRecording(false);
          const clean = finalTranscript.trim();
          if (clean) {
            void sendMessage(clean, true);
          }
        };
        speechRecRef.current = recognition;
        recognition.start();
        setIsRecording(true);
        return true;
      } catch {
        return false;
      }
    };

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      if (startSpeechRecognitionFallback()) return;
      setMicPermissionBlocked(true);
      setChatError(
        "Votre navigateur ne permet pas la capture audio directe ici. Autorisez le microphone dans les réglages ou importez un fichier audio."
      );
      return;
    }

    try {
      if (navigator.permissions?.query) {
        const perm = await navigator.permissions
          .query({ name: 'microphone' as PermissionName })
          .catch(() => null);
        if (perm?.state === 'denied') {
          setMicPermissionBlocked(true);
          setChatError(
            "L'autorisation du microphone est actuellement refusée dans ce navigateur. Cliquez sur l'icône cadenas / paramètres (🔒) à côté de l'URL, passez « Microphone » sur Autoriser puis cliquez sur Réessayer (ou importez un fichier audio)."
          );
          return;
        }
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (firstErr: any) {
        if (
          firstErr?.name === 'OverconstrainedError' ||
          firstErr?.name === 'ConstraintNotSatisfiedError'
        ) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw firstErr;
        }
      }

      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg',
      ];
      const supportedType = preferredTypes.find(
        (t) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(t)
      );
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || supportedType || 'audio/webm';
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        mediaStreamRef.current?.getTracks().forEach((tr) => tr.stop());
        mediaStreamRef.current = null;

        if (!chunks.length) {
          setChatError('Aucun son capté. Vérifiez votre micro et parlez un peu plus longtemps.');
          return;
        }

        const blob = new Blob(chunks, { type: mimeType });
        await transcribeAndSendAudioBlob(blob, mimeType);
      };

      recorder.start(250);
      setIsRecording(true);
    } catch (err: any) {
      mediaStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
      setIsRecording(false);

      const errName = String(err?.name || '');
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
        setMicPermissionBlocked(true);
        setChatError(
          "L'accès au microphone a été refusé ou bloqué par votre navigateur. Cliquez sur le cadenas (🔒) à côté de l'URL pour mettre « Microphone » sur Autoriser, puis réessayez — ou envoyez directement un fichier audio."
        );
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        if (startSpeechRecognitionFallback()) return;
        setChatError(
          "Le microphone est actuellement utilisé par une autre application. Fermez-la puis réessayez."
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setMicPermissionBlocked(true);
        setChatError(
          "Aucun microphone détecté sur cet appareil. Branchez un micro ou importez directement un fichier audio."
        );
      } else {
        if (startSpeechRecognitionFallback()) return;
        setChatError(err?.message || "Impossible d'accéder au microphone.");
      }
    }
  };

  const handleStartNewDiscussion = () => {
    stopVoicePlayback();
    if (isSending) {
      abortControllerRef.current?.abort();
    }
    setChatError(null);
    setStreamingText('');
    setStreamingThreadId(null);

    // If current active thread is already empty, keep using it cleanly
    if (activeThread.messages.length === 0) {
      setIsHistoryOpen(false);
      textareaRef.current?.focus();
      return;
    }

    const fresh = createEmptyThread();
    setThreads((prev) => [fresh, ...prev]);
    setActiveThreadId(fresh.id);
    setIsHistoryOpen(false);
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const handleSelectThread = (threadId: string) => {
    if (threadId === activeThreadId) {
      setIsHistoryOpen(false);
      return;
    }
    stopVoicePlayback();
    if (isSending) {
      abortControllerRef.current?.abort();
    }
    setActiveThreadId(threadId);
    setChatError(null);
    setStreamingText('');
    setStreamingThreadId(null);
    setIsHistoryOpen(false);
  };

  const handleDeleteThread = (e: React.MouseEvent, threadId: string) => {
    e.stopPropagation();
    if (isSending && streamingThreadId === threadId) {
      abortControllerRef.current?.abort();
    }
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== threadId);
      if (remaining.length === 0) {
        const fresh = createEmptyThread();
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (activeThreadId === threadId) {
        const nextSorted = [...remaining].sort(
          (a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)
        );
        setActiveThreadId(nextSorted[0].id);
      }
      return remaining;
    });
    if (editingThreadId === threadId) {
      setEditingThreadId(null);
    }
  };

  const handleStartRenameThread = (e: React.MouseEvent, thread: AiChatThread) => {
    e.stopPropagation();
    setEditingThreadId(thread.id);
    setEditingTitleDraft(thread.title);
  };

  const handleCommitRenameThread = (threadId: string) => {
    const trimmed = editingTitleDraft.trim();
    if (trimmed) {
      setThreads((prev) =>
        prev.map((t) => (t.id === threadId ? { ...t, title: trimmed.slice(0, 80) } : t))
      );
    }
    setEditingThreadId(null);
  };

  const handleChangeBookContext = (nextBookId: string) => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id ? { ...t, selectedBookId: nextBookId } : t
      )
    );
  };

  const handleStopGeneration = () => {
    abortControllerRef.current?.abort();
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      // Clipboard blocked fallback
    }
  };

  const isUploadingMedia = pendingAttachments.some((a) => a.status === 'uploading');

  const sendMessage = async (overrideText?: string, forceSpeakReply = false) => {
    const readyAttachments = pendingAttachments.filter(
      (a) => a.status === 'ready' && Boolean(a.fileUri)
    );
    if (isUploadingMedia) {
      setChatError('Patientez quelques secondes que votre fichier termine son importation.');
      return;
    }

    const rawTrimmed = (overrideText !== undefined ? overrideText : input).trim();
    const hasPdf = readyAttachments.some((a) => a.kind === 'pdf');
    const hasVideo = readyAttachments.some((a) => a.kind === 'video');
    const hasAudio = readyAttachments.some((a) => a.kind === 'audio');
    const trimmed =
      rawTrimmed ||
      (readyAttachments.length > 0
        ? hasPdf
          ? 'Analyse attentivement ce document PDF sans rien inventer, résume son contenu fidèlement et demande-moi ce dont j’ai besoin.'
          : hasVideo
          ? 'Analyse cette vidéo image par image, seconde par seconde et scène par scène dans l’ordre chronologique exact avec ses dialogues.'
          : hasAudio
          ? 'Écoute et analyse ce fichier audio.'
          : 'Analyse cette photo / image en détail.'
        : '');

    if ((!trimmed && readyAttachments.length === 0) || isSending) return;

    stopVoicePlayback();
    const targetThreadId = activeThread.id;
    const nowIso = new Date().toISOString();
    const userMsg: AiChatMessage = {
      id: `user_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      role: 'user',
      text: trimmed,
      createdAt: nowIso,
      attachments: readyAttachments.length > 0 ? readyAttachments : undefined,
    };

    const historySnapshot = activeThread.messages.slice(-24).map((m) => ({
      role: m.role,
      text: m.text,
      attachments: Array.isArray(m.attachments)
        ? m.attachments
            .filter((a) => a.status === 'ready' && Boolean(a.fileUri))
            .map((a) => ({
              kind: a.kind,
              fileUri: a.fileUri,
              mimeType: a.mimeType,
              name: a.name,
            }))
        : undefined,
    }));

    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== targetThreadId) return t;
        const isFirstUserMsg = !t.messages.some((m) => m.role === 'user');
        return {
          ...t,
          title:
            isFirstUserMsg && t.title === 'Nouvelle discussion'
              ? deriveThreadTitle(
                  rawTrimmed || readyAttachments[0]?.name || 'Analyse média'
                )
              : t.title,
          messages: [...t.messages, userMsg],
          updatedAt: nowIso,
        };
      })
    );

    if (overrideText === undefined) {
      setInput('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }
    if (readyAttachments.length > 0) {
      setPendingAttachments([]);
    }
    setChatError(null);
    setMicPermissionBlocked(false);
    setStreamingText('');
    setStreamingThreadId(targetThreadId);
    setIsSending(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let accumulated = '';
    const collectedActions: AiAppAction[] = [];
    try {
      const booksSummary = books.slice(0, 20).map((b) => {
        const slotCounts = getTotalIllustrationSlotsCount(b);
        return {
          id: b.id,
          title: b.title,
          type: b.type,
          language: b.language,
          authorName: b.authorName,
          storeUrl: b.storeUrl,
          isVerbatimUserText: Boolean(b.isVerbatimUserText),
          documentBackgroundMode: b.documentBackgroundMode || 'default',
          documentBackgroundColor: b.documentBackgroundColor,
          targetPages: b.totalPagesActual || b.targetPages || 0,
          chaptersCount: b.chapters?.length || 0,
          illustrationMode: resolveEffectiveIllustrationMode(b),
          totalIllustrationsCount: slotCounts.total,
          completedIllustrationsCount: slotCounts.completed,
          missingIllustrationsCount: slotCounts.missing,
        };
      });

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          history: historySnapshot,
          attachments: readyAttachments.map((a) => ({
            kind: a.kind,
            fileUri: a.fileUri,
            mimeType: a.mimeType,
            name: a.name,
          })),
          stream: true,
          booksSummary,
          appState: {
            ...(appState || {}),
            preferredLanguage: languageOption.code,
            preferredLanguageName: languageOption.nativeName,
          },
          bookContext: selectedBook
            ? {
                title: selectedBook.title,
                type: selectedBook.type,
                description: selectedBook.description,
                language: selectedBook.language,
                chaptersCount: selectedBook.chapters?.length || 0,
              }
            : null,
        }),
      });

      const contentType = response.headers.get('content-type') || '';

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(
          errJson?.error || `Impossible de joindre ALIAS Chat (${response.status}).`
        );
      }

      if (contentType.includes('text/event-stream') && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const evt of events) {
            const lines = evt
              .split('\n')
              .map((l) => l.trim())
              .filter((l) => l.startsWith('data:'));

            for (const line of lines) {
              const payloadStr = line.slice(5).trim();
              if (!payloadStr) continue;
              let payload: any = null;
              try {
                payload = JSON.parse(payloadStr);
              } catch {
                continue;
              }
              if (payload?.error) {
                throw new Error(String(payload.error));
              }
              if (Array.isArray(payload?.actions) && payload.actions.length > 0) {
                const incomingActions = payload.actions as AiAppAction[];
                collectedActions.push(...incomingActions);
                onExecuteAiActions?.(incomingActions);
              }
              if (typeof payload?.delta === 'string' && payload.delta.length > 0) {
                accumulated += payload.delta;
                setStreamingText(accumulated);
              }
            }
          }
        }
      } else {
        const data = await response.json();
        if (Array.isArray(data?.actions) && data.actions.length > 0) {
          const incomingActions = data.actions as AiAppAction[];
          collectedActions.push(...incomingActions);
          onExecuteAiActions?.(incomingActions);
        }
        if (!data?.success || (!data?.reply && collectedActions.length === 0)) {
          throw new Error(data?.error || 'Réponse vide de ALIAS Chat.');
        }
        accumulated = String(data.reply || '');
      }

      const finalReply = accumulated.trim();
      if (finalReply || collectedActions.length > 0) {
        const replyTime = new Date().toISOString();
        const replyTextValue =
          finalReply ||
          collectedActions.map((a) => `✓ ${a.summary}`).join('\n');
        const modelMsg: AiChatMessage = {
          id: `model_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          role: 'model',
          text: replyTextValue,
          createdAt: replyTime,
          actions: collectedActions.length > 0 ? collectedActions : undefined,
        };
        setThreads((prev) =>
          prev.map((t) =>
            t.id === targetThreadId
              ? { ...t, messages: [...t.messages, modelMsg], updatedAt: replyTime }
              : t
          )
        );
        if (autoSpeakRef.current || forceSpeakReply) {
          void handleToggleSpeakMessage(modelMsg.id, replyTextValue);
        }
      }
      setStreamingText('');
      setStreamingThreadId(null);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        const partial = accumulated.trim();
        if (partial) {
          const abortTime = new Date().toISOString();
          setThreads((prev) =>
            prev.map((t) =>
              t.id === targetThreadId
                ? {
                    ...t,
                    messages: [
                      ...t.messages,
                      {
                        id: `model_${Date.now()}`,
                        role: 'model',
                        text: partial,
                        createdAt: abortTime,
                      },
                    ],
                    updatedAt: abortTime,
                  }
                : t
            )
          );
        }
        setStreamingText('');
        setStreamingThreadId(null);
      } else {
        setStreamingText('');
        setStreamingThreadId(null);
        setChatError(
          err?.message || "Une erreur est survenue pendant la conversation. Réessayez."
        );
      }
    } finally {
      setIsSending(false);
      abortControllerRef.current = null;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  };

  const historyListContent = (
    <div className="flex flex-col h-full min-h-0 min-w-0">
      <div className="p-3 border-b border-slate-800/80 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-indigo-400 shrink-0" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-200 truncate">
              Historique ({threads.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsHistoryOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
            aria-label="Fermer l'historique"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleStartNewDiscussion}
          className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-md shadow-indigo-600/20"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Nouvelle discussion</span>
        </button>

        {threads.length > 3 && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Rechercher..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#060913] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500/60"
            />
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
        {filteredThreads.length === 0 ? (
          <div className="text-center py-8 px-2 text-xs text-slate-500">
            Aucune discussion correspondante
          </div>
        ) : (
          filteredThreads.map((thread) => {
            const isActive = thread.id === activeThread.id;
            const isEditing = editingThreadId === thread.id;
            const msgCount = thread.messages.length;

            return (
              <div
                key={thread.id}
                onClick={() => {
                  if (!isEditing) handleSelectThread(thread.id);
                }}
                className={`group p-2.5 rounded-xl border transition-colors cursor-pointer min-w-0 ${
                  isActive
                    ? 'bg-indigo-600/15 border-indigo-500/45 text-white'
                    : 'bg-transparent border-transparent hover:bg-slate-900/90 hover:border-slate-800 text-slate-300'
                }`}
              >
                {isEditing ? (
                  <div
                    className="flex items-center gap-1.5 min-w-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="text"
                      autoFocus
                      value={editingTitleDraft}
                      onChange={(e) => setEditingTitleDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCommitRenameThread(thread.id);
                        if (e.key === 'Escape') setEditingThreadId(null);
                      }}
                      className="flex-1 min-w-0 rounded-lg bg-slate-950 border border-indigo-500/60 px-2 py-1 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleCommitRenameThread(thread.id)}
                      className="p-1 rounded-lg bg-indigo-600 text-white shrink-0"
                      title="Valider"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate leading-snug">
                        {thread.title}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1.5 truncate">
                        <span>
                          {msgCount === 0
                            ? 'Vide'
                            : `${msgCount} ${msgCount > 1 ? 'messages' : 'message'}`}
                        </span>
                        <span>·</span>
                        <span>{formatThreadTime(thread.updatedAt)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={(e) => handleStartRenameThread(e, thread)}
                        title="Renommer"
                        className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteThread(e, thread.id)}
                        title="Supprimer cette discussion"
                        className="p-1 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-950/50 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="p-2.5 border-t border-slate-800/80 text-[10px] text-slate-500 text-center leading-snug shrink-0 break-words">
        ALIAS Chat · Créé par <span className="text-slate-300 font-medium">Mamadou Aliou Camara</span>
      </div>
    </div>
  );

  const isStreamingActiveThread =
    isSending && streamingThreadId === activeThread.id;

  return (
    <div className="h-[calc(100dvh-4.25rem)] sm:h-[calc(100dvh-4.75rem)] flex max-w-6xl mx-auto w-full min-w-0 overflow-hidden px-2.5 sm:px-6 pt-3 sm:pt-4 pb-2 gap-4 relative">
      {/* DESKTOP PERSISTENT HISTORY SIDEBAR */}
      <aside className="hidden md:flex md:w-64 lg:w-72 shrink-0 flex-col rounded-2xl bg-[#0c1222] border border-slate-800/90 overflow-hidden min-h-0">
        {historyListContent}
      </aside>

      {/* MOBILE HISTORY DRAWER */}
      {isHistoryOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/75 backdrop-blur-sm flex"
          onClick={() => setIsHistoryOpen(false)}
        >
          <div
            className="w-[82%] max-w-xs h-full bg-[#0c1222] border-r border-slate-800 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {historyListContent}
          </div>
        </div>
      )}

      {/* MAIN CONVERSATION PANEL */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {/* HEADER */}
        <header className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-800/80 min-w-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setIsHistoryOpen(true)}
                className="md:hidden p-2 rounded-xl bg-[#0c1222] border border-slate-800 text-slate-300 hover:text-white shrink-0 relative"
                title="Historique des discussions"
                aria-label="Ouvrir l'historique des discussions"
              >
                <History className="w-4 h-4" />
                {threads.length > 1 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-indigo-600 text-[9px] font-bold text-white flex items-center justify-center">
                    {threads.length}
                  </span>
                )}
              </button>

              <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4 text-indigo-400" />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="text-base sm:text-lg font-serif font-bold text-white truncate">
                    ALIAS Chat
                  </h1>
                  <span className="hidden sm:inline-flex text-[10px] font-medium px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 truncate max-w-[180px]">
                    {activeThread.title}
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                  {t('chat.subtitle')} · {languageOption.shortTag}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 md:hidden shrink-0">
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  title={t('common.settings')}
                  aria-label={t('common.settings')}
                  className="p-2 rounded-xl bg-[#0c1222] border border-slate-800 text-slate-300 hover:text-white transition-colors"
                >
                  <Settings className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = !autoSpeak;
                  setAutoSpeak(next);
                  if (!next) stopVoicePlayback();
                }}
                title={autoSpeak ? 'Désactiver la voix automatique' : 'Activer la voix automatique'}
                className={`p-2 rounded-xl border transition-colors ${
                  autoSpeak
                    ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-[#0c1222] border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={handleStartNewDiscussion}
                title={t('chat.newBtn')}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('chat.newShort')}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <div className="relative flex-1 sm:flex-initial min-w-0">
              <select
                aria-label="Associer un livre à la conversation"
                value={selectedBookId}
                onChange={(e) => handleChangeBookContext(e.target.value)}
                className="w-full sm:max-w-[210px] rounded-xl bg-[#0c1222] border border-slate-800 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500/70 truncate"
              >
                <option value="">{t('chat.freeChat')}</option>
                {books.map((book) => (
                  <option key={book.id} value={book.id}>
                    Livre : {book.title}
                  </option>
                ))}
              </select>
            </div>

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                title={t('common.settings')}
                aria-label={t('common.settings')}
                className="hidden md:inline-flex p-2 rounded-xl bg-[#0c1222] border border-slate-800 text-slate-300 hover:text-white transition-colors shrink-0"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const next = !autoSpeak;
                setAutoSpeak(next);
                if (!next) stopVoicePlayback();
              }}
              title={autoSpeak ? 'Voix automatique activée' : 'Activer la voix automatique sur les réponses'}
              className={`hidden md:inline-flex px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors items-center gap-1.5 shrink-0 ${
                autoSpeak
                  ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-300'
                  : 'bg-[#0c1222] border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{autoSpeak ? t('chat.voiceOn') : t('chat.voiceOff')}</span>
            </button>

            <button
              type="button"
              onClick={handleStartNewDiscussion}
              title={t('chat.newBtn')}
              className="hidden md:inline-flex px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors items-center gap-1.5 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('chat.newBtn')}</span>
            </button>
          </div>
        </header>

        {/* ACTIVE BOOK CONTEXT BANNER */}
        {selectedBook && (
          <div className="shrink-0 mt-2.5 px-3 py-2 rounded-xl bg-indigo-950/35 border border-indigo-500/30 flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0 text-xs text-indigo-200">
              <BookOpen className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="truncate">
                Contexte actif : <strong className="text-white">{selectedBook.title}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleChangeBookContext('')}
              className="text-[11px] text-indigo-300 hover:text-white shrink-0 font-medium"
            >
              Détacher
            </button>
          </div>
        )}

        {/* MESSAGES SCROLL AREA */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-4 space-y-4 pr-1">
          {messages.length === 0 && !isStreamingActiveThread ? (
            <div className="h-full flex flex-col justify-center items-center text-center px-2 py-6 space-y-6">
              <div className="max-w-md space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/35 flex items-center justify-center mx-auto">
                  <Sparkles className="w-6 h-6 text-indigo-400" />
                </div>
                <h2 className="text-lg sm:text-xl font-serif font-bold text-white">
                  Bonjour, je suis ALIAS Chat
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Discutez avec moi, importez vos fichiers PDF, vidéos ou photos pour une analyse complète, parlez au micro ou demandez-moi de piloter ALIAS.
                </p>
                <p className="text-[11px] text-indigo-300/90 font-medium">
                  Application ALIAS créée et développée par Mamadou Aliou Camara
                </p>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => mediaInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-xs font-semibold text-indigo-200 transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Importer un PDF, vidéo ou photo</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-2xl">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => void sendMessage(item.prompt)}
                    className="text-left p-3.5 rounded-2xl bg-[#0c1222] hover:bg-slate-900 border border-slate-800/90 hover:border-indigo-500/40 transition-colors space-y-1 min-w-0"
                  >
                    <div className="text-xs font-semibold text-indigo-300 truncate">
                      {item.label}
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed break-words">
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const prevUserMsg =
                  !isUser && idx > 0 && messages[idx - 1].role === 'user'
                    ? messages[idx - 1].text
                    : undefined;

                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2.5 min-w-0 ${
                      isUser ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {!isUser && (
                      <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center shrink-0 mt-0.5">
                        <Bot className="w-4 h-4 text-indigo-400" />
                      </div>
                    )}

                    <div
                      className={`min-w-0 max-w-[88%] sm:max-w-[82%] space-y-1.5 ${
                        isUser ? 'items-end' : 'items-start'
                      }`}
                    >
                      {!isUser && (
                        <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-400">
                          ALIAS Chat
                        </div>
                      )}

                      {!isUser && msg.actions && msg.actions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pb-0.5">
                          {msg.actions.map((act, aIdx) => (
                            <span
                              key={aIdx}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[11px] font-medium"
                            >
                              <Wand2 className="w-3 h-3 text-emerald-400 shrink-0" />
                              <span className="break-words">{act.summary}</span>
                            </span>
                          ))}
                        </div>
                      )}

                      {isUser && msg.attachments && msg.attachments.length > 0 && (
                        <div className="flex flex-wrap justify-end gap-2 pb-1">
                          {msg.attachments.map((att) => (
                            <div
                              key={att.id}
                              className="flex items-center gap-2 rounded-xl bg-slate-900/90 border border-indigo-500/35 p-1.5 max-w-[230px]"
                            >
                              {att.previewDataUrl ? (
                                <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-slate-950">
                                  <img
                                    src={att.previewDataUrl}
                                    alt={att.name}
                                    className="w-full h-full object-cover"
                                  />
                                  {att.kind === 'video' && (
                                    <span className="absolute inset-0 bg-black/35 flex items-center justify-center">
                                      <Film className="w-4 h-4 text-white" />
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <div
                                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                    att.kind === 'pdf'
                                      ? 'bg-rose-500/20 text-rose-300'
                                      : 'bg-indigo-500/20 text-indigo-300'
                                  }`}
                                >
                                  {att.kind === 'pdf' ? (
                                    <FileText className="w-4 h-4" />
                                  ) : att.kind === 'video' ? (
                                    <Film className="w-4 h-4" />
                                  ) : att.kind === 'audio' ? (
                                    <FileAudio className="w-4 h-4" />
                                  ) : (
                                    <ImageIcon className="w-4 h-4" />
                                  )}
                                </div>
                              )}
                              <div className="min-w-0 pr-1">
                                <div className="text-[11px] font-medium text-white truncate">
                                  {att.name}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {att.kind === 'pdf'
                                    ? 'PDF'
                                    : att.kind === 'video'
                                    ? 'Vidéo'
                                    : att.kind === 'audio'
                                    ? 'Audio'
                                    : 'Photo'}
                                  {att.sizeBytes ? ` · ${formatBytesCompact(att.sizeBytes)}` : ''}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div
                        className={`px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-2xl text-xs sm:text-sm break-words ${
                          isUser
                            ? 'bg-indigo-600 text-white rounded-tr-sm whitespace-pre-wrap leading-relaxed'
                            : 'bg-[#0c1222] border border-slate-800/90 text-slate-200 rounded-tl-sm'
                        }`}
                      >
                        {isUser ? msg.text : renderFormattedMessage(msg.text)}
                      </div>

                      {!isUser && (
                        <div className="flex flex-wrap items-center gap-2 px-1">
                          <button
                            type="button"
                            onClick={() => void handleToggleSpeakMessage(msg.id, msg.text)}
                            className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                              speakingMessageId === msg.id || loadingTtsId === msg.id
                                ? 'text-emerald-400 hover:text-emerald-300'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {loadingTtsId === msg.id ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>Voix...</span>
                              </>
                            ) : speakingMessageId === msg.id ? (
                              <>
                                <Square className="w-3 h-3 fill-current" />
                                <span>Arrêter</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3 h-3" />
                                <span>Écouter</span>
                              </>
                            )}
                          </button>

                          <span className="text-slate-700">·</span>

                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg.id, msg.text)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-white transition-colors"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-400">Copié</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copier</span>
                              </>
                            )}
                          </button>

                          <span className="text-slate-700">·</span>

                          <button
                            type="button"
                            onClick={() =>
                              onCreateBookFromChat(
                                extractBookSeedFromMessage(msg.text, prevUserMsg)
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-400 hover:text-indigo-300 transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Créer un livre avec cette réponse</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {isUser && (
                      <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                        <UserIcon className="w-4 h-4 text-slate-300" />
                      </div>
                    )}
                  </div>
                );
              })}

              {isStreamingActiveThread && (
                <div className="flex items-start gap-2.5 justify-start min-w-0">
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-4 h-4 text-indigo-400" />
                  </div>
                  <div className="min-w-0 max-w-[88%] sm:max-w-[82%] space-y-1.5">
                    <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-400">
                      ALIAS Chat
                    </div>
                    <div className="px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-2xl rounded-tl-sm bg-[#0c1222] border border-slate-800/90 text-xs sm:text-sm text-slate-200 break-words">
                      {streamingText ? (
                        renderFormattedMessage(streamingText)
                      ) : (
                        <div className="flex items-center gap-2 text-slate-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
                          <span>ALIAS Chat réfléchit...</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {chatError && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="break-words leading-relaxed">{chatError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setChatError(null);
                    setMicPermissionBlocked(false);
                  }}
                  className="text-rose-300 hover:text-white font-semibold shrink-0"
                >
                  Fermer
                </button>
              </div>
              {micPermissionBlocked && (
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  <button
                    type="button"
                    onClick={() => void handleToggleMicrophone()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Réessayer le micro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => audioFallbackInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold transition-colors"
                  >
                    <FileAudio className="w-3 h-3 text-indigo-300" />
                    <span>Importer un fichier audio</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* HIDDEN FILE INPUTS FOR FILES (PDF / VIDEO / PHOTO / AUDIO) */}
        <input
          ref={mediaInputRef}
          type="file"
          accept="application/pdf,.pdf,image/*,video/*,audio/*"
          multiple
          onChange={(e) => {
            if (e.target.files) {
              void handleUploadMediaFiles(e.target.files);
            }
            e.target.value = '';
          }}
          className="hidden"
        />
        <input
          ref={audioFallbackInputRef}
          type="file"
          accept="audio/*"
          onChange={(e) => void handleAudioFallbackFile(e)}
          className="hidden"
        />

        {/* COMPOSER */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingMedia(true);
          }}
          onDragLeave={() => setIsDraggingMedia(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingMedia(false);
            if (e.dataTransfer?.files?.length) {
              void handleUploadMediaFiles(e.dataTransfer.files);
            }
          }}
          className="shrink-0 pt-2 border-t border-slate-800/80 space-y-1.5"
        >
          {(isRecording || isTranscribing) && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
              <div className="flex items-center gap-2 min-w-0">
                {isTranscribing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-300 shrink-0" />
                ) : (
                  <Mic className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                )}
                <span className="truncate font-medium">
                  {isTranscribing
                    ? 'Transcription vocale en cours...'
                    : 'Écoute en cours — parlez puis appuyez sur le bouton rouge pour envoyer'}
                </span>
              </div>
              {isRecording && (
                <button
                  type="button"
                  onClick={() => void handleToggleMicrophone()}
                  className="text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-500 px-2.5 py-0.5 rounded-lg shrink-0"
                >
                  Envoyer
                </button>
              )}
            </div>
          )}

          {pendingAttachments.length > 0 && (
            <div className="flex flex-wrap gap-2 px-1 py-1">
              {pendingAttachments.map((att) => (
                <div
                  key={att.id}
                  className={`flex items-center gap-2 rounded-xl border p-1.5 pr-2 max-w-[230px] ${
                    att.status === 'error'
                      ? 'bg-rose-950/50 border-rose-500/50'
                      : 'bg-[#0c1222] border-slate-700/90'
                  }`}
                >
                  {att.previewDataUrl ? (
                    <div className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-slate-950">
                      <img
                        src={att.previewDataUrl}
                        alt={att.name}
                        className="w-full h-full object-cover"
                      />
                      {att.kind === 'video' && (
                        <span className="absolute inset-0 bg-black/35 flex items-center justify-center">
                          <Film className="w-3.5 h-3.5 text-white" />
                        </span>
                      )}
                    </div>
                  ) : (
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        att.kind === 'pdf'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-indigo-500/15 text-indigo-300'
                      }`}
                    >
                      {att.status === 'uploading' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : att.kind === 'pdf' ? (
                        <FileText className="w-4 h-4" />
                      ) : att.kind === 'video' ? (
                        <Film className="w-4 h-4" />
                      ) : att.kind === 'audio' ? (
                        <FileAudio className="w-4 h-4" />
                      ) : (
                        <ImageIcon className="w-4 h-4" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-medium text-white truncate">
                      {att.name}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {att.status === 'uploading'
                        ? 'Import en cours...'
                        : att.status === 'error'
                        ? 'Erreur d’import'
                        : `${
                            att.kind === 'pdf'
                              ? 'PDF'
                              : att.kind === 'video'
                              ? 'Vidéo'
                              : att.kind === 'audio'
                              ? 'Audio'
                              : 'Photo'
                          } prêt`}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setPendingAttachments((prev) => prev.filter((p) => p.id !== att.id))
                    }
                    title="Retirer ce fichier"
                    className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div
            className={`flex items-end gap-1.5 sm:gap-2 rounded-2xl bg-[#0c1222] border p-2 transition-colors ${
              isDraggingMedia
                ? 'border-indigo-400 bg-indigo-950/30'
                : 'border-slate-800 focus-within:border-indigo-500/70'
            }`}
          >
            <button
              type="button"
              onClick={() => mediaInputRef.current?.click()}
              disabled={isSending || isTranscribing || pendingAttachments.length >= 4}
              title="Importer un fichier PDF, vidéo, photo ou audio"
              aria-label="Importer un fichier PDF, vidéo ou photo"
              className="w-9 h-9 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 disabled:opacity-50 flex items-center justify-center shrink-0 transition-colors"
            >
              {isUploadingMedia ? (
                <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
              ) : (
                <Paperclip className="w-4 h-4" />
              )}
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={handleTextareaChange}
              onKeyDown={handleKeyDown}
              onPaste={(e) => {
                const items = Array.from(e.clipboardData?.items || []);
                const pastedFiles = items
                  .filter((item) => item.kind === 'file')
                  .map((item) => item.getAsFile())
                  .filter((f): f is File => Boolean(f));
                if (pastedFiles.length > 0) {
                  e.preventDefault();
                  void handleUploadMediaFiles(pastedFiles);
                }
              }}
              placeholder={
                isRecording
                  ? 'Écoute au microphone active...'
                  : pendingAttachments.length > 0
                  ? 'Posez votre question sur ce fichier (ou envoyez directement)...'
                  : 'Écrivez, parlez ou importez un PDF, vidéo ou photo...'
              }
              disabled={isSending || isTranscribing}
              className="flex-1 min-w-0 bg-transparent px-2 py-1.5 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none resize-none max-h-[150px] leading-relaxed"
            />

            <button
              type="button"
              onClick={() => void handleToggleMicrophone()}
              disabled={isSending || isTranscribing}
              title={isRecording ? 'Arrêter et envoyer la voix' : 'Parler au microphone'}
              aria-label={isRecording ? 'Arrêter et envoyer la voix' : 'Parler au microphone'}
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                isRecording
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 disabled:opacity-50'
              }`}
            >
              {isTranscribing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isRecording ? (
                <Square className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>

            {isSending ? (
              <button
                type="button"
                onClick={handleStopGeneration}
                title="Arrêter la réponse"
                className="w-9 h-9 rounded-xl bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shrink-0 transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={
                  isUploadingMedia ||
                  isRecording ||
                  isTranscribing ||
                  (!input.trim() &&
                    !pendingAttachments.some((a) => a.status === 'ready' && Boolean(a.fileUri)))
                }
                title="Envoyer"
                className="w-9 h-9 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-white flex items-center justify-center shrink-0 transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
