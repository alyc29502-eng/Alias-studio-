import React, { useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  Book,
  BookType,
  IllustrationMode,
  LayoutTemplate,
  TextDensity,
  VisualStyle,
  WritingStyle,
} from './types/book';
import { AiAppAction } from './types/aiActions';
import { getSavedBooks, loadPersistentBooks, saveBook, deleteBook } from './utils/storage';
import { auth, googleProvider } from './firebase';
import {
  deleteBookFromCloud,
  ensureUserProfileDoc,
  fetchSharedBookByShareId,
  fetchUserBooksFromCloud,
  publishSharedBook,
  toSafeFirestoreId,
  upsertBookToCloud,
} from './utils/firebaseBooks';
import { Navigation, TabType } from './components/Navigation';
import { HomeScreen } from './components/HomeScreen';
import { LibraryScreen } from './components/LibraryScreen';
import { ExploreScreen } from './components/ExploreScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { StoresManagerPanel } from './components/StoresManagerPanel';
import { ExercisesSolverScreen } from './components/ExercisesSolverScreen';
import { AiChatScreen } from './components/AiChatScreen';
import { useAppSettings } from './context/AppSettingsContext';
import { BookCreationModal } from './components/BookCreationModal';
import { GenerationScreen } from './components/GenerationScreen';
import { BookCoverPreview } from './components/BookCoverPreview';
import { BookReader } from './components/BookReader';
import { BookEditorModal } from './components/BookEditorModal';
import { DownloadModal } from './components/DownloadModal';
import { SalesDescriptionModal } from './components/SalesDescriptionModal';
import { CoverEditorModal } from './components/CoverEditorModal';
import { ContinuityContext } from './engine/chapterGenerator';
import { buildVerbatimBook } from './engine/verbatimBookBuilder';
import { OfflineIndicator } from './components/OfflineIndicator';
import { generateCoverImageWithAiHorde } from './utils/aiHordeImage';
import {
  assignIllustrationSlotsToBook,
  getMissingIllustrationTargets,
} from './utils/illustrationPlanner';
import { runResilientIllustrationBatch } from './utils/illustrationBatchRunner';
import {
  buildPersuasiveSalesDescription,
  generateAiSalesDescription,
} from './utils/salesDescriptionBuilder';
import { estimateDefaultBookStructure } from './utils/structureEstimator';
import { exportBookToPdfWithResult } from './utils/pdfExport';
import { downloadEpubBook, downloadTextFile } from './utils/textExport';
import { detectLanguageCode } from './utils/offlineTranslator';
import { BiometricLockScreen } from './components/BiometricLockScreen';
import { isBiometricLockActive, loadBiometricLockConfig } from './utils/biometricLock';

export default function App() {
  const { settings, languageOption } = useAppSettings();
  const [books, setBooks] = useState<Book[]>([]);
  const [currentTab, setCurrentTab] = useState<TabType>('home');
  const previousTabRef = useRef<TabType>('home');
  const [isAppLocked, setIsAppLocked] = useState<boolean>(() => isBiometricLockActive());
  const hiddenAtRef = useRef<number | null>(null);

  useEffect(() => {
    const handleLockNow = () => {
      if (isBiometricLockActive()) {
        setIsAppLocked(true);
      }
    };
    const handleVisibilityChange = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
      } else if (hiddenAtRef.current !== null) {
        const elapsedMs = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        const cfg = loadBiometricLockConfig();
        if (elapsedMs >= 60_000 && cfg.lockOnBackground && isBiometricLockActive()) {
          setIsAppLocked(true);
        }
      }
    };
    window.addEventListener('alias:lock-now', handleLockNow);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('alias:lock-now', handleLockNow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handleOpenSettings = useCallback(() => {
    if (currentTab !== 'settings') {
      previousTabRef.current = currentTab;
    }
    setCurrentTab('settings');
  }, [currentTab]);

  const handleOpenStores = useCallback(() => {
    if (currentTab !== 'stores') {
      previousTabRef.current = currentTab;
    }
    setCurrentTab('stores');
  }, [currentTab]);

  // Modals & Active Views
  const [isCreationModalOpen, setIsCreationModalOpen] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationProgress, setGenerationProgress] = useState<number>(0);
  const [currentStepMessage, setCurrentStepMessage] = useState<string>('');
  const [completedSteps, setCompletedSteps] = useState<string[]>([]);
  const [isCancellingGeneration, setIsCancellingGeneration] = useState<boolean>(false);
  const generationAbortRef = useRef<AbortController | null>(null);

  // Active book views
  const [previewingBook, setPreviewingBook] = useState<Book | null>(null);
  const [readingBook, setReadingBook] = useState<Book | null>(null);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [downloadingBook, setDownloadingBook] = useState<Book | null>(null);
  const [salesDescriptionBook, setSalesDescriptionBook] = useState<Book | null>(null);
  const [coverEditingBook, setCoverEditingBook] = useState<Book | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [sharedBookLoading, setSharedBookLoading] = useState<boolean>(false);
  const [cloudNotice, setCloudNotice] = useState<{ text: string; url?: string } | null>(null);
  const [creationInitialData, setCreationInitialData] = useState<{
    mode?: 'idea' | 'existing_text';
    title?: string;
    authorName?: string;
    storeName?: string;
    storeUrl?: string;
    idea?: string;
    existingText?: string;
    type?: BookType;
    style?: VisualStyle;
    writingStyle?: WritingStyle;
    layoutTemplate?: LayoutTemplate;
    textDensity?: TextDensity;
    customWordsPerPage?: number;
    language?: string;
    targetAudience?: string;
    chaptersCount?: number;
    targetPages?: number;
    coverColor?: string;
    coverMode?: 'auto' | 'import';
    importedCoverImage?: string;
    documentBackgroundMode?: 'default' | 'color' | 'image';
    documentBackgroundColor?: string;
    documentBackgroundImage?: string;
    enableImages?: boolean;
    illustrationMode?: IllustrationMode;
    selectedIllustrationPages?: number[];
    enableVoice?: boolean;
    enableWebResearch?: boolean;
  } | null>(null);

  const syncWithCloud = useCallback(async (user: User) => {
    if (!user || user.emailVerified === false) return;
    setIsSyncingCloud(true);
    try {
      await ensureUserProfileDoc(user);
      const [localList, cloudList] = await Promise.all([
        loadPersistentBooks(),
        fetchUserBooksFromCloud(user.uid),
      ]);

      const localById = new Map<string, Book>();
      localList.forEach((b) => localById.set(toSafeFirestoreId(b.id, 'book'), b));

      const cloudById = new Map<string, Book>();
      cloudList.forEach((b) => cloudById.set(toSafeFirestoreId(b.id, 'book'), b));

      const uploads: Book[] = [];

      // Merge cloud books into local storage
      for (const [safeId, cBook] of cloudById.entries()) {
        const lBook = localById.get(safeId);
        if (!lBook) {
          saveBook(cBook);
        } else {
          const lTime = Date.parse(lBook.updatedAt || lBook.createdAt || '') || 0;
          const cTime = Date.parse(cBook.updatedAt || cBook.createdAt || '') || 0;
          if (cTime > lTime + 1500) {
            saveBook({
              ...cBook,
              coverImage: cBook.coverImage || lBook.coverImage,
            });
          } else if (lTime > cTime + 1500 && lBook.isUserCreation !== false) {
            uploads.push(lBook);
          }
        }
      }

      // Upload local user creations not yet present in cloud
      for (const [safeId, lBook] of localById.entries()) {
        if (lBook.isUserCreation && !cloudById.has(safeId)) {
          uploads.push(lBook);
        }
      }

      for (const bookToUpload of uploads) {
        await upsertBookToCloud(bookToUpload, user.uid);
      }

      const refreshed = await loadPersistentBooks();
      setBooks(refreshed);
    } catch (err: any) {
      console.warn('[ALIAS Cloud] Synchronisation partielle:', err?.message || err);
    } finally {
      setIsSyncingCloud(false);
    }
  }, []);

  // Load books on start + subscribe to Firebase Auth + resolve ?book=<shareId>
  useEffect(() => {
    const loaded = getSavedBooks();
    setBooks(loaded);
    let active = true;

    loadPersistentBooks()
      .then((persisted) => {
        if (active && Array.isArray(persisted) && persisted.length > 0) {
          setBooks(persisted);
        }
      })
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const sharedParam = params.get('book');
    if (sharedParam) {
      setSharedBookLoading(true);
      fetchSharedBookByShareId(sharedParam)
        .then((sharedBook) => {
          if (!active) return;
          if (sharedBook) {
            const saved = saveBook(sharedBook);
            setBooks(getSavedBooks());
            setPreviewingBook(saved);
            setCloudNotice({
              text: `Livre « ${saved.title} » ouvert depuis le lien partagé. Vous pouvez le lire et le télécharger.`,
            });
          } else {
            setErrorMessage(
              "Ce livre partagé est introuvable ou n'a pas encore été publié en ligne."
            );
          }
        })
        .catch(() => {
          if (active) {
            setErrorMessage('Impossible de charger le livre partagé pour le moment.');
          }
        })
        .finally(() => {
          if (active) setSharedBookLoading(false);
        });
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      setAuthUser(user);
      if (user && user.emailVerified !== false) {
        void syncWithCloud(user);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [syncWithCloud]);

  const handleSignInWithGoogle = async () => {
    try {
      setErrorMessage(null);
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        setCloudNotice({
          text: `Connecté en tant que ${cred.user.email || cred.user.displayName}. Synchronisation de vos livres en cours...`,
        });
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      setErrorMessage(err?.message || 'Connexion Google impossible pour le moment.');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setCloudNotice({ text: 'Déconnecté du cloud. Vos livres restent disponibles localement.' });
    } catch {
      // ignore
    }
  };

  const persistAndSyncBook = (book: Book): Book => {
    const saved = saveBook(book);
    setBooks(getSavedBooks());
    const currentUser = auth.currentUser;
    if (currentUser && currentUser.emailVerified !== false && saved.isUserCreation !== false) {
      void upsertBookToCloud(saved, currentUser.uid).catch((err) => {
        console.warn('[ALIAS Cloud] Upsert failed:', err);
      });
    }
    return saved;
  };

  const handleShareBook = async (book: Book): Promise<string | null> => {
    let currentUser = auth.currentUser;
    if (!currentUser) {
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        currentUser = cred.user;
      } catch (err: any) {
        const code = String(err?.code || '');
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return null;
        }
        throw new Error('Connectez-vous avec Google pour publier un lien de partage universel.');
      }
    }

    if (!currentUser || currentUser.emailVerified === false) {
      throw new Error('Un compte Google vérifié est requis pour partager ce livre.');
    }

    const { shareId, shareUrl } = await publishSharedBook(book, currentUser.uid);
    const updated = persistAndSyncBook({
      ...book,
      shareId,
      ownerId: currentUser.uid,
    });
    if (readingBook?.id === updated.id) setReadingBook(updated);
    if (previewingBook?.id === updated.id) setPreviewingBook(updated);
    if (downloadingBook?.id === updated.id) setDownloadingBook(updated);

    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Clipboard may require explicit gesture in some iframes; notice shows copyable link anyway
    }
    setCloudNotice({
      text: `Lien de partage prêt pour « ${updated.title} » !`,
      url: shareUrl,
    });
    return shareUrl;
  };

  const handleImportJsonBook = async (file: File) => {
    try {
      setErrorMessage(null);
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || !parsed.title || !Array.isArray(parsed.chapters)) {
        throw new Error('Ce fichier JSON ne correspond pas à une archive de livre ALIAS valide.');
      }
      const imported: Book = {
        ...parsed,
        id: toSafeFirestoreId(parsed.id || `book_${Date.now()}`, 'book'),
        isUserCreation: true,
        updatedAt: new Date().toISOString(),
      };
      const saved = persistAndSyncBook(imported);
      setPreviewingBook(saved);
      setCloudNotice({ text: `Livre « ${saved.title} » importé dans votre bibliothèque !` });
    } catch (err: any) {
      setErrorMessage(err?.message || "Impossible d'importer ce fichier JSON.");
    }
  };

  const handleOpenBook = (book: Book) => {
    setReadingBook(book);
  };

  const handlePreviewBook = (book: Book) => {
    setPreviewingBook(book);
  };

  const handleSaveUpdatedBook = (updatedBook: Book) => {
    const saved = persistAndSyncBook(updatedBook);
    setReadingBook((prev) => (prev?.id === saved.id ? saved : prev));
    setPreviewingBook((prev) => (prev?.id === saved.id ? saved : prev));
    setDownloadingBook((prev) => (prev?.id === saved.id ? saved : prev));
    setSalesDescriptionBook((prev) => (prev?.id === saved.id ? saved : prev));
    setCoverEditingBook((prev) => (prev?.id === saved.id ? saved : prev));
  };

  const handleDeleteBook = (bookId: string) => {
    deleteBook(bookId);
    setBooks(getSavedBooks());
    const currentUser = auth.currentUser;
    if (currentUser && currentUser.emailVerified !== false) {
      void deleteBookFromCloud(bookId, currentUser.uid).catch((err) => {
        console.warn('[ALIAS Cloud] Delete failed:', err);
      });
    }
    if (readingBook?.id === bookId) setReadingBook(null);
    if (previewingBook?.id === bookId) setPreviewingBook(null);
    if (downloadingBook?.id === bookId) setDownloadingBook(null);
    if (salesDescriptionBook?.id === bookId) setSalesDescriptionBook(null);
    if (coverEditingBook?.id === bookId) setCoverEditingBook(null);
    if (editingBook?.id === bookId) setEditingBook(null);
  };

  // Active generation tracking
  const [generatingChapters, setGeneratingChapters] = useState<number>(6);
  const [generatingPages, setGeneratingPages] = useState<number>(24);

  const handleCancelGeneration = useCallback(() => {
    setIsCancellingGeneration(true);
    setCurrentStepMessage('Arrêt de la génération en cours...');
    const ctrl = generationAbortRef.current;
    if (ctrl && !ctrl.signal.aborted) {
      ctrl.abort(new DOMException('USER_ABORTED', 'AbortError'));
    }
  }, []);

  // -----------------------------------------------------------
  // GENERATION PIPELINE
  // -----------------------------------------------------------
  const handleStartGeneration = async (params: {
    mode: 'idea' | 'existing_text';
    title: string;
    authorName?: string;
    storeName?: string;
    storeUrl?: string;
    idea?: string;
    existingText?: string;
    bookType: BookType;
    lockCategory?: boolean;
    language: string;
    targetAudience: string;
    chaptersCount: number;
    targetPages: number;
    textDensity: any;
    customWordsPerPage?: number;
    writingStyle: WritingStyle;
    visualStyle: VisualStyle;
    layoutTemplate: LayoutTemplate;
    coverColor?: string;
    coverMode?: 'auto' | 'import';
    importedCoverImage?: string;
    documentBackgroundMode?: 'default' | 'color' | 'image';
    documentBackgroundColor?: string;
    documentBackgroundImage?: string;
    enableImages: boolean;
    illustrationMode?: IllustrationMode;
    selectedIllustrationPages?: number[];
    enableVoice: boolean;
    enableWebResearch?: boolean;
  }) => {
    generationAbortRef.current?.abort(new DOMException('USER_ABORTED', 'AbortError'));
    const masterAbort = new AbortController();
    generationAbortRef.current = masterAbort;

    const throwIfUserAborted = () => {
      if (masterAbort.signal.aborted) {
        throw new DOMException('USER_ABORTED', 'AbortError');
      }
    };

    setIsCreationModalOpen(false);
    setErrorMessage(null);
    setIsCancellingGeneration(false);
    setIsGenerating(true);
    setGeneratingChapters(params.chaptersCount);
    setGeneratingPages(params.targetPages);
    setGenerationProgress(8);
    setCurrentStepMessage(`Étape 1 : Cahier des charges, recherche documentaire & plan sur mesure (${params.chaptersCount} chapitres)...`);
    setCompletedSteps([]);

    const fetchJsonWithTimeout = async (url: string, body: any, timeoutMs: number) => {
      const maxAttempts = 3;
      let lastErr: any;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        throwIfUserAborted();
        const controller = new AbortController();
        const onMasterAbort = () => controller.abort(new DOMException('USER_ABORTED', 'AbortError'));
        masterAbort.signal.addEventListener('abort', onMasterAbort, { once: true });
        const timer = setTimeout(
          () => controller.abort(new Error('CLIENT_REQUEST_TIMEOUT')),
          timeoutMs
        );
        try {
          const resp = await fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify(body),
            signal: controller.signal,
          });
          const rawText = await resp.text().catch(() => '');
          const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
          const looksLikeHtml =
            contentType.includes('text/html') ||
            /^\s*(?:<!--[\s\S]*?-->\s*)*(?:<!doctype\s+html|<html\b)/i.test(rawText);
          let data: any = {};
          if (!looksLikeHtml && rawText) {
            try {
              data = JSON.parse(rawText);
            } catch {
              data = {};
            }
          }
          if (!resp.ok || data?.success === false || looksLikeHtml) {
            const shortEndpoint = url.replace(/^\/api\//, '');
            if (looksLikeHtml || !resp.ok) {
              console.warn('[ALIAS API Error]', {
                url,
                status: resp.status,
                contentType,
                responseUrl: resp.url,
                snippet: rawText.replace(/\s+/g, ' ').slice(0, 160),
              });
            }
            const retryableStatus =
              resp.status === 429 ||
              resp.status === 502 ||
              resp.status === 503 ||
              resp.status === 504;
            let errMsg = data?.error || `Erreur serveur (HTTP ${resp.status} · ${shortEndpoint})`;
            if (resp.redirected && resp.url && !errMsg.includes('→')) {
              const safeRedirect = resp.url.split('?')[0].slice(0, 120);
              errMsg = `${errMsg} (redirigé vers ${safeRedirect})`;
            }
            if (looksLikeHtml) {
              if (resp.status === 504 || resp.status === 502 || resp.status === 503) {
                errMsg = `Le serveur a mis trop de temps ou redémarre (HTTP ${resp.status} · ${shortEndpoint}). Réessayez dans un instant.`;
              } else if (resp.status === 413) {
                errMsg = `La requête est trop volumineuse (HTTP 413 · ${shortEndpoint}). Utilisez une image plus légère ou réduisez le texte.`;
              } else if (resp.status === 404) {
                errMsg = `Route serveur introuvable (HTTP 404 · ${shortEndpoint}). Rechargez la page.`;
              } else if (resp.status === 401 || resp.status === 403 || resp.status === 200) {
                errMsg = `Accès bloqué par une page de vérification (HTTP ${resp.status} · ${shortEndpoint}). Ouvrez le lien dans Chrome Android (connecté à votre compte), rechargez puis réessayez.`;
              } else {
                errMsg = `Réponse serveur inattendue (HTML · HTTP ${resp.status} · ${shortEndpoint}). Rechargez la page puis réessayez.`;
              }
            }
            if (retryableStatus && attempt < maxAttempts) {
              throwIfUserAborted();
              await new Promise((r) => setTimeout(r, 2000 * attempt));
              continue;
            }
            throw new Error(errMsg);
          }
          return data;
        } catch (fetchErr: any) {
          lastErr = fetchErr;
          if (masterAbort.signal.aborted || fetchErr?.message === 'USER_ABORTED') {
            throw new DOMException('USER_ABORTED', 'AbortError');
          }
          const isTimeout =
            fetchErr?.name === 'AbortError' ||
            fetchErr?.message === 'CLIENT_REQUEST_TIMEOUT' ||
            controller.signal.aborted;
          if (!isTimeout && attempt < maxAttempts && /fetch|network|reset|socket/i.test(String(fetchErr?.message || ''))) {
            await new Promise((r) => setTimeout(r, 2000 * attempt));
            continue;
          }
          if (isTimeout) {
            throw new Error(
              "La requête a dépassé le délai d'attente. Réessayez dans un instant ou réduisez le nombre de chapitres."
            );
          }
          throw fetchErr;
        } finally {
          clearTimeout(timer);
          masterAbort.signal.removeEventListener('abort', onMasterAbort);
        }
      }
      throw lastErr || new Error('Erreur réseau lors de la génération.');
    };

    if (params.mode === 'existing_text') {
      const verbatimBook = buildVerbatimBook({
        title: params.title,
        authorName: params.authorName,
        storeName: params.storeName,
        storeUrl: params.storeUrl,
        existingText: params.existingText || params.idea || '',
        bookType: params.bookType,
        language: params.language,
        targetAudience: params.targetAudience,
        textDensity: params.textDensity,
        customWordsPerPage: params.customWordsPerPage,
        writingStyle: params.writingStyle,
        visualStyle: params.visualStyle,
        layoutTemplate: params.layoutTemplate,
        coverColor: params.coverColor,
        coverMode: params.coverMode,
        importedCoverImage: params.importedCoverImage,
        documentBackgroundMode: params.documentBackgroundMode,
        documentBackgroundColor: params.documentBackgroundColor,
        documentBackgroundImage: params.documentBackgroundImage,
        enableImages: params.enableImages,
        enableVoice: params.enableVoice,
      });

      setGeneratingChapters(verbatimBook.chapters.length);
      setGeneratingPages(verbatimBook.targetPages || 1);

      let finalBook: Book = {
        ...verbatimBook,
        illustrationMode: params.enableImages ? params.illustrationMode || 'essential' : 'none',
        selectedIllustrationPages: params.selectedIllustrationPages,
      };
      if (params.enableImages) {
        finalBook = assignIllustrationSlotsToBook(finalBook);
      }
      finalBook.salesDescription = buildPersuasiveSalesDescription(finalBook);

      if (params.coverMode !== 'import' && params.enableImages) {
        setGenerationProgress(45);
        setCurrentStepMessage('Mise en livre de votre texte mot pour mot & création de la couverture...');
        setCompletedSteps(['Étape 1 : Texte original conservé à l’identique (zéro modification)']);
        try {
          const { importedCoverImage: _omitCover, documentBackgroundImage: _omitBg, ...lightParams } = params;
          const respData = await fetchJsonWithTimeout('/api/generate-book', lightParams, 12000);
          if (respData?.success && respData?.book?.isVerbatimUserText) {
            finalBook = {
              ...respData.book,
              illustrationMode: params.illustrationMode || 'essential',
              selectedIllustrationPages: params.selectedIllustrationPages,
              salesDescription: buildPersuasiveSalesDescription(respData.book),
            };
            if (params.enableImages) {
              finalBook = assignIllustrationSlotsToBook(finalBook);
            }
          }
        } catch {
          // Instant verbatim fallback if cover image API is unavailable or slow
        }
        if (!finalBook.coverImage && !masterAbort.signal.aborted) {
          try {
            const hordeCover = await generateCoverImageWithAiHorde(
              finalBook,
              { maxWaitMs: 42000, signal: masterAbort.signal },
              (msg) => setCurrentStepMessage(`Couverture : ${msg}`)
            );
            finalBook = {
              ...finalBook,
              coverImage: hordeCover.coverImage,
              coverBrief: hordeCover.coverBrief,
              imageGenerationNotice: undefined,
            };
          } catch {
            // Cover remains editable from preview
          }
        }
      }

      if (masterAbort.signal.aborted) {
        if (generationAbortRef.current === masterAbort) {
          generationAbortRef.current = null;
        }
        setIsGenerating(false);
        setIsCancellingGeneration(false);
        return;
      }

      setCompletedSteps([
        'Étape 1 : Texte original intégré mot pour mot, sans aucune modification',
        `Étape 2 : Mise en pages fidèle (${finalBook.chapters.length} ${finalBook.chapters.length > 1 ? 'sections' : 'section'} · ~${finalBook.targetPages || 1} pages)`,
      ]);
      setGenerationProgress(100);
      setCurrentStepMessage('Votre livre est prêt — texte conservé intégralement tel quel !');
      const savedVerbatim = persistAndSyncBook(finalBook);
      if (generationAbortRef.current === masterAbort) {
        generationAbortRef.current = null;
      }
      setIsGenerating(false);
      setIsCancellingGeneration(false);
      setPreviewingBook(savedVerbatim);
      return;
    }

    try {
      // 1. Step 1: Specification + Web Research + Outline + Cover Brief (omit heavy base64 images)
      const {
        importedCoverImage: _outlineOmitCover,
        documentBackgroundImage: _outlineOmitBg,
        ...outlineParams
      } = params;
      const outlineData = await fetchJsonWithTimeout(
        '/api/generate-book/outline',
        {
          ...outlineParams,
          targetChapters: params.chaptersCount,
        },
        62000
      );
      if (!outlineData.success || !outlineData.outline) {
        throw new Error(outlineData.error || 'Échec de la conception du plan éditorial');
      }

      const { specification, outline, coverBrief, researchDossier, resolvedBookType } = outlineData;
      const effectiveBookType: BookType = resolvedBookType || specification?.resolvedBookType || params.bookType;
      const effectiveLayoutTemplate: LayoutTemplate =
        !params.lockCategory && effectiveBookType !== params.bookType
          ? effectiveBookType === 'scolaire' || effectiveBookType === 'expose'
            ? 'manuel_scolaire'
            : effectiveBookType === 'guide' ||
              effectiveBookType === 'remede' ||
              effectiveBookType === 'entretien_physique' ||
              effectiveBookType === 'formation'
            ? 'guide_pratique'
            : effectiveBookType === 'professionnel'
            ? 'livre_pro'
            : effectiveBookType === 'jeunesse' || effectiveBookType === 'conte'
            ? 'album_jeunesse'
            : 'roman_illustre'
          : params.layoutTemplate;
      const effectiveParams = {
        ...params,
        bookType: effectiveBookType,
        layoutTemplate: effectiveLayoutTemplate,
      };
      const chaptersOutline = outline.chaptersOutline || [];
      const totalChapters = chaptersOutline.length || params.chaptersCount;

      setCompletedSteps([
        'Étape 1 : Cahier des charges interne & détection rigoureuse du domaine',
        'Étape 2 : Recherche documentaire & sources vérifiées',
        `Étape 3 : Plan éditorial sur mesure (${totalChapters} chapitres)`,
      ]);
      setGenerationProgress(30);

      // 2. Step 2: Generate 1 chapter per request so progress advances reliably without multi-chapter client timeouts
      const isDeepCommercialBook = (specification?.targetWordsPerChapter || 0) > 1050;
      const batchSize = 1;
      const batchTimeoutMs = isDeepCommercialBook ? 85000 : 65000;
      const allChapters: any[] = [];
      let collectedImageNotice: string | undefined;
      let continuity: ContinuityContext = {
        coveredTopics: [],
        activeCharactersOrEntities: (outline.characters || []).map((c: any) => c.name),
        lastChapterTitle: '',
        accumulatedSummary: '',
        lastChapterEnding: '',
        studiedHadithIds: [],
        studiedHadithRefs: [],
        chapterSummaries: [],
      };
      let previousParagraphs: string[][] = [];

      for (let start = 0; start < totalChapters; start += batchSize) {
        throwIfUserAborted();
        const end = Math.min(start + batchSize, totalChapters);
        setCurrentStepMessage(
          start + 1 === end
            ? `Étape 4 : Rédaction approfondie du chapitre ${start + 1} sur ${totalChapters}...`
            : `Étape 4 : Rédaction des chapitres ${start + 1} à ${end} sur ${totalChapters}...`
        );

        const batchData = await fetchJsonWithTimeout(
          '/api/generate-book/chapter-batch',
          {
            specification,
            outline,
            characters: outline.characters || [],
            startIndex: start,
            endIndex: end,
            language: params.language,
            targetAudience: params.targetAudience,
            targetPages: params.targetPages,
            textDensity: params.textDensity,
            customWordsPerPage: params.customWordsPerPage,
            writingStyle: params.writingStyle,
            visualStyle: params.visualStyle,
            enableImages: params.enableImages,
            totalChapters,
            bookType: effectiveBookType,
            title: params.title,
            idea: params.idea,
            continuity,
            previousParagraphs,
            researchDossier,
          },
          batchTimeoutMs
        );
        if (!batchData.success || !Array.isArray(batchData.chapters)) {
          throw new Error(batchData.error || `Échec lors de la rédaction des chapitres ${start + 1}-${end}`);
        }

        allChapters.push(...batchData.chapters);
        if (batchData.continuity) continuity = batchData.continuity;
        if (batchData.previousParagraphs) previousParagraphs = batchData.previousParagraphs;
        if (!collectedImageNotice && batchData.imageNotice) {
          collectedImageNotice = batchData.imageNotice;
        }

        const batchPct = 30 + Math.round((end / totalChapters) * 52);
        setGenerationProgress(batchPct);
      }

      throwIfUserAborted();
      setCompletedSteps((prev) => [
        ...prev,
        `Étape 4 : Rédaction intégrale des ${allChapters.length} chapitres sans répétition`,
      ]);
      setGenerationProgress(88);
      setCurrentStepMessage(`Étape 5 : Assemblage final, mise en page fidèle (plafond ${params.targetPages} pages) & contrôle qualité A-F...`);

      // 3. Step 3: Finalize cover & run 100-pt Quality Audit + 4-pt Relecture (keep heavy base64 images client-side)
      const {
        importedCoverImage: _finalOmitCover,
        documentBackgroundImage: _finalOmitBg,
        ...lightEffectiveParams
      } = effectiveParams;
      const finalData = await fetchJsonWithTimeout(
        '/api/generate-book/finalize',
        {
          params: lightEffectiveParams,
          specification,
          outline,
          coverBrief,
          chapters: allChapters,
          researchDossier,
          imageNotice: collectedImageNotice,
        },
        125000
      );
      if (!finalData.success || !finalData.book) {
        throw new Error(finalData.error || "Échec de l'audit final");
      }

      let newBook: Book = {
        ...finalData.book,
        coverImage:
          params.coverMode === 'import' && params.importedCoverImage
            ? params.importedCoverImage
            : finalData.book.coverImage,
        documentBackgroundMode:
          finalData.book.documentBackgroundMode || params.documentBackgroundMode || 'default',
        documentBackgroundColor:
          finalData.book.documentBackgroundColor || params.documentBackgroundColor,
        documentBackgroundImage:
          params.documentBackgroundMode === 'image' && params.documentBackgroundImage
            ? params.documentBackgroundImage
            : finalData.book.documentBackgroundImage,
        illustrationMode: params.enableImages ? params.illustrationMode || 'essential' : 'none',
        selectedIllustrationPages:
          params.illustrationMode === 'selected' ? params.selectedIllustrationPages : undefined,
      };
      if (newBook.enableImages && newBook.illustrationMode !== 'none') {
        newBook = assignIllustrationSlotsToBook(newBook);
      }
      if (!newBook.salesDescription || newBook.salesDescription.length < 900) {
        newBook.salesDescription = buildPersuasiveSalesDescription(newBook);
      }

      // Persist finalized book text immediately so progress is never lost if Step 6 images take long
      saveBook(newBook);
      setBooks(getSavedBooks());

      if (params.enableImages && newBook.illustrationMode !== 'none') {
        const needsCover = !newBook.coverImage && params.coverMode !== 'import';
        const missingTargets = getMissingIllustrationTargets(newBook);

        if (needsCover || missingTargets.length > 0) {
          const STEP6_MAX_INITIAL_MS = 85000;
          let lastImageError: string | null = null;
          setCurrentStepMessage('Étape 6 : Création parallèle de la couverture et des illustrations...');

          const parallelTasks: Promise<void>[] = [];

          if (needsCover) {
            parallelTasks.push(
              (async () => {
                try {
                  const hordeCover = await generateCoverImageWithAiHorde(
                    newBook,
                    { maxWaitMs: 42000, signal: masterAbort.signal },
                    (msg) => {
                      if (missingTargets.length === 0) {
                        setCurrentStepMessage(`Étape 6 (Couverture) : ${msg}`);
                      }
                    }
                  );
                  newBook = {
                    ...newBook,
                    coverImage: hordeCover.coverImage,
                    coverBrief: hordeCover.coverBrief,
                  };
                  saveBook(newBook);
                  setBooks(getSavedBooks());
                } catch (err: any) {
                  lastImageError = err?.message || lastImageError;
                }
              })()
            );
          }

          if (missingTargets.length > 0) {
            parallelTasks.push(
              (async () => {
                const batchRes = await runResilientIllustrationBatch({
                  book: newBook,
                  timeBudgetMs: STEP6_MAX_INITIAL_MS,
                  perImageMaxWaitMs: 45000,
                  signal: masterAbort.signal,
                  onProgress: (p) => {
                    setCurrentStepMessage(`Étape 6 : ${p.statusMessage}`);
                    setGenerationProgress(
                      90 + Math.min(9, Math.round((p.completed / Math.max(1, p.total)) * 9))
                    );
                  },
                  onBookUpdated: (updated) => {
                    newBook = {
                      ...updated,
                      coverImage: newBook.coverImage || updated.coverImage,
                      coverBrief: newBook.coverBrief || updated.coverBrief,
                    };
                    saveBook(newBook);
                    setBooks(getSavedBooks());
                  },
                });
                newBook = {
                  ...batchRes.book,
                  coverImage: newBook.coverImage || batchRes.book.coverImage,
                  coverBrief: newBook.coverBrief || batchRes.book.coverBrief,
                };
                if (batchRes.lastError && !lastImageError) {
                  lastImageError = batchRes.lastError;
                }
              })()
            );
          }

          await Promise.allSettled(parallelTasks);

          if (masterAbort.signal.aborted) {
            saveBook(newBook);
            setBooks(getSavedBooks());
            throw new DOMException('USER_ABORTED', 'AbortError');
          }

          const remainingMissingScenes = getMissingIllustrationTargets(newBook).length;
          const stillMissingCover = !newBook.coverImage && params.coverMode !== 'import';

          if (!stillMissingCover && remainingMissingScenes === 0) {
            newBook = { ...newBook, imageGenerationNotice: undefined };
          } else if (!newBook.imageGenerationNotice) {
            newBook = {
              ...newBook,
              imageGenerationNotice: lastImageError
                ? `${remainingMissingScenes} illustration(s) restante(s). Vous pouvez reprendre exactement ici via « Continuer les illustrations ».`
                : `${remainingMissingScenes} illustration(s) restante(s) sur les pages clés. Cliquez sur « Continuer les illustrations » pour finaliser.`,
            };
          }
        }
      }

      const scoreTxt = newBook.qualityAudit ? `Score ${newBook.qualityAudit.score}/100` : 'Certifié';

      setCompletedSteps((prev) => [
        ...prev,
        `Étape 5 : Composition et mise en page fidèle (${newBook.chapters.length} chapitres · plafond ${params.targetPages} p.)`,
        `Étape 6 : Contrôle qualité A–F (${scoreTxt}) & Validation`,
      ]);
      setGenerationProgress(100);
      setCurrentStepMessage(newBook.qualityAudit?.statusSummary || 'Votre e-book est certifié conforme et prêt !');

      throwIfUserAborted();

      // Save to library + sync to cloud and open immediately
      const savedBook = persistAndSyncBook(newBook);
      setIsGenerating(false);
      setPreviewingBook(savedBook);
    } catch (err: any) {
      const isUserAborted =
        masterAbort.signal.aborted || err?.message === 'USER_ABORTED';
      setIsGenerating(false);
      setIsCancellingGeneration(false);
      if (isUserAborted) {
        setErrorMessage(null);
        return;
      }
      const msg = String(err?.message || '');
      if (msg.includes('quota') || msg.includes('429')) {
        console.warn('[ALIAS Client] Quota Gemini atteint:', msg);
      } else {
        console.warn('[ALIAS Client] Generation interrupted:', msg);
      }
      const userMsg =
        err?.name === 'AbortError'
          ? "La génération a dépassé le délai d'attente. Réessayez dans un instant."
          : err?.message || 'La génération a échoué. Vérifiez la connexion ou réessayez.';
      setErrorMessage(userMsg);
    } finally {
      if (generationAbortRef.current === masterAbort) {
        generationAbortRef.current = null;
      }
      setIsCancellingGeneration(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#070b16] text-slate-100 flex flex-col font-sans selection:bg-indigo-500 selection:text-white">
      {readingBook ? (
        <BookReader
          book={readingBook}
          onBack={() => setReadingBook(null)}
          onUpdateBook={handleSaveUpdatedBook}
          onOpenPreview={(b) => {
            setReadingBook(null);
            setPreviewingBook(b);
          }}
          onEditBook={(b) => setEditingBook(b)}
          onOpenDownloads={(b) => setDownloadingBook(b)}
          onOpenSalesDescription={(b) => setSalesDescriptionBook(b)}
          onOpenCoverEditor={(b) => setCoverEditingBook(b)}
          onShareBook={handleShareBook}
          onDeleteBook={handleDeleteBook}
        />
      ) : previewingBook ? (
        <BookCoverPreview
          book={previewingBook}
          onBack={() => setPreviewingBook(null)}
          onRead={() => {
            setReadingBook(previewingBook);
            setPreviewingBook(null);
          }}
          onEdit={() => setEditingBook(previewingBook)}
          onDownload={() => setDownloadingBook(previewingBook)}
          onUpdateBook={handleSaveUpdatedBook}
          onOpenCoverEditor={(b) => setCoverEditingBook(b)}
          onShareBook={handleShareBook}
          onDelete={() => {
            handleDeleteBook(previewingBook.id);
            setPreviewingBook(null);
          }}
        />
      ) : (
        <>
      {/* MAIN ACTIVE TAB CONTENT */}
      <div className="flex-1 flex flex-col relative w-full min-w-0">
        <div className="flex-1 flex flex-col w-full min-w-0">
            {currentTab === 'home' && (
              <HomeScreen
                books={books}
                onOpenBook={handleOpenBook}
                onCreateNew={() => {
                  setCreationInitialData(null);
                  setIsCreationModalOpen(true);
                }}
                onQuickCreate={(quick) =>
                  handleStartGeneration({
                    mode: quick.mode,
                    title: quick.title,
                    storeName: quick.storeName,
                    storeUrl: quick.storeUrl,
                    idea: quick.idea,
                    existingText: quick.existingText,
                    bookType: quick.bookType,
                    lockCategory: quick.lockCategory ?? (quick.bookType !== 'autre'),
                    language: languageOption.bookLanguageLabel,
                    targetAudience: 'Tous publics',
                    chaptersCount: quick.chaptersCount,
                    targetPages: quick.targetPages,
                    textDensity:
                      quick.textDensity ||
                      (quick.mode === 'existing_text' ? undefined : settings.defaultTextDensity),
                    customWordsPerPage: quick.customWordsPerPage,
                    writingStyle: 'creatif',
                    visualStyle: 'realiste',
                    layoutTemplate:
                      quick.bookType === 'scolaire' || quick.bookType === 'expose'
                        ? 'manuel_scolaire'
                        : quick.bookType === 'guide' ||
                          quick.bookType === 'remede' ||
                          quick.bookType === 'entretien_physique' ||
                          quick.bookType === 'formation'
                        ? 'guide_pratique'
                        : quick.bookType === 'professionnel'
                        ? 'livre_pro'
                        : quick.bookType === 'jeunesse' || quick.bookType === 'conte'
                        ? 'album_jeunesse'
                        : 'roman_illustre',
                    coverColor: quick.coverColor,
                    coverMode: quick.coverMode,
                    importedCoverImage: quick.importedCoverImage,
                    documentBackgroundMode: quick.documentBackgroundMode,
                    documentBackgroundColor: quick.documentBackgroundColor,
                    documentBackgroundImage: quick.documentBackgroundImage,
                    enableImages: settings.defaultEnableImages,
                    enableVoice: false,
                  })
                }
                onOpenAdvancedWith={(quick) => {
                  setCreationInitialData({
                    mode: quick.mode,
                    title: quick.title,
                    storeName: quick.storeName,
                    storeUrl: quick.storeUrl,
                    idea: quick.idea,
                    existingText: quick.existingText,
                    type: quick.bookType,
                    textDensity: quick.textDensity,
                    customWordsPerPage: quick.customWordsPerPage,
                    chaptersCount: quick.chaptersCount,
                    targetPages: quick.targetPages,
                    coverColor: quick.coverColor,
                    coverMode: quick.coverMode,
                    importedCoverImage: quick.importedCoverImage,
                    documentBackgroundMode: quick.documentBackgroundMode,
                    documentBackgroundColor: quick.documentBackgroundColor,
                    documentBackgroundImage: quick.documentBackgroundImage,
                  });
                  setIsCreationModalOpen(true);
                }}
                onExplore={() => setCurrentTab('explore')}
                onOpenExercises={() => setCurrentTab('exercises')}
                onOpenChat={() => setCurrentTab('chat')}
                onOpenSettings={handleOpenSettings}
                onOpenDownloads={(b) => setDownloadingBook(b || books[0])}
                onOpenSalesDescription={(b) => setSalesDescriptionBook(b)}
                onOpenCoverEditor={(b) => setCoverEditingBook(b)}
                onShareBook={handleShareBook}
                onDeleteBook={handleDeleteBook}
                authUserEmail={authUser?.email || null}
                isSyncingCloud={isSyncingCloud}
                onSignInGoogle={handleSignInWithGoogle}
              />
            )}

            {currentTab === 'library' && (
              <LibraryScreen
                books={books}
                onOpenBook={handleOpenBook}
                onEditBook={(b) => setEditingBook(b)}
                onDeleteBook={handleDeleteBook}
                onCreateNew={() => {
                  setCreationInitialData(null);
                  setIsCreationModalOpen(true);
                }}
                onOpenDownloads={(b) => setDownloadingBook(b)}
                onOpenSalesDescription={(b) => setSalesDescriptionBook(b)}
                onOpenCoverEditor={(b) => setCoverEditingBook(b)}
                onShareBook={handleShareBook}
                onImportJsonBook={handleImportJsonBook}
                authUserEmail={authUser?.email || null}
                isSyncingCloud={isSyncingCloud}
                onSignInGoogle={handleSignInWithGoogle}
                onSignOut={handleSignOut}
                onOpenStores={handleOpenStores}
              />
            )}

            {currentTab === 'exercises' && (
              <ExercisesSolverScreen
                onSaveAsBook={(exoBook) => {
                  persistAndSyncBook(exoBook);
                }}
                onOpenBook={handleOpenBook}
              />
            )}

            {currentTab === 'chat' && (
              <AiChatScreen
                books={books}
                appState={{
                  currentTab,
                  booksCount: books.length,
                  authUserEmail: authUser?.email || null,
                  isSyncingCloud,
                  isCreationModalOpen,
                  activeView: editingBook
                    ? 'editor'
                    : downloadingBook
                    ? 'downloads'
                    : coverEditingBook
                    ? 'coverEditor'
                    : salesDescriptionBook
                    ? 'salesDescription'
                    : readingBook
                    ? 'reader'
                    : previewingBook
                    ? 'preview'
                    : null,
                  activeViewBookTitle:
                    (
                      editingBook ||
                      downloadingBook ||
                      coverEditingBook ||
                      salesDescriptionBook ||
                      readingBook ||
                      previewingBook
                    )?.title || null,
                }}
                onOpenSettings={handleOpenSettings}
                onCreateBookFromChat={({ title, idea }) => {
                  setCreationInitialData({
                    mode: 'idea',
                    title,
                    idea,
                  });
                  setIsCreationModalOpen(true);
                }}
                onExecuteAiActions={(actions) => {
                  const latestBooks = getSavedBooks();
                  const resolveTargetBook = (bookId?: string, titleQuery?: string): Book | null => {
                    if (bookId) {
                      const byId = latestBooks.find((b) => b.id === bookId);
                      if (byId) return byId;
                    }
                    if (titleQuery) {
                      const q = titleQuery.toLowerCase();
                      const byTitle = latestBooks.find((b) =>
                        (b.title || '').toLowerCase().includes(q)
                      );
                      if (byTitle) return byTitle;
                    }
                    return previewingBook || readingBook || latestBooks[0] || null;
                  };

                  for (const action of actions) {
                    if (action.type === 'configure_or_create_book') {
                      const p = action.params;
                      const resolvedType: BookType = p.bookType || 'autre';
                      const defaultLayout: LayoutTemplate =
                        resolvedType === 'scolaire' || resolvedType === 'expose'
                          ? 'manuel_scolaire'
                          : resolvedType === 'guide' ||
                            resolvedType === 'remede' ||
                            resolvedType === 'entretien_physique' ||
                            resolvedType === 'formation'
                          ? 'guide_pratique'
                          : resolvedType === 'professionnel'
                          ? 'livre_pro'
                          : resolvedType === 'jeunesse' || resolvedType === 'conte'
                          ? 'album_jeunesse'
                          : 'roman_illustre';

                      const estimatedStructure = estimateDefaultBookStructure({
                        title: p.title,
                        idea: p.idea,
                        bookType: resolvedType,
                        textDensity: p.textDensity || 'bien_remplie',
                        targetAudience: p.targetAudience || 'Tous publics',
                      });
                      const targetPages = p.targetPages || estimatedStructure.targetPages;
                      const chaptersCount =
                        p.chaptersCount ||
                        (p.targetPages
                          ? Math.max(
                              1,
                              Math.min(
                                50,
                                Math.round(
                                  p.targetPages /
                                    Math.max(
                                      2,
                                      Math.round(
                                        estimatedStructure.targetPages /
                                          Math.max(1, estimatedStructure.chaptersCount)
                                      )
                                    )
                                )
                              )
                            )
                          : estimatedStructure.chaptersCount);
                      const illMode = p.illustrationMode || (p.enableImages === false ? 'none' : 'essential');
                      const docBgMode =
                        p.documentBackgroundMode ||
                        (p.documentBackgroundColor ? 'color' : 'default');

                      if (action.launchImmediately) {
                        void handleStartGeneration({
                          mode: 'idea',
                          title: p.title || p.idea?.slice(0, 48) || 'Mon E-book',
                          authorName: p.authorName,
                          storeName: p.storeName,
                          storeUrl: p.storeUrl,
                          idea: p.idea || p.title || 'Ouvrage complet structuré',
                          bookType: resolvedType,
                          lockCategory: true,
                          language: p.language || 'Français',
                          targetAudience: p.targetAudience || 'Tous publics',
                          chaptersCount,
                          targetPages,
                          textDensity: p.textDensity || 'bien_remplie',
                          writingStyle: p.writingStyle || 'creatif',
                          visualStyle: 'realiste',
                          layoutTemplate: p.layoutTemplate || defaultLayout,
                          coverColor: p.coverColor || '#1E3A8A',
                          coverMode: 'auto',
                          documentBackgroundMode: docBgMode,
                          documentBackgroundColor: p.documentBackgroundColor,
                          enableImages: illMode !== 'none',
                          illustrationMode: illMode,
                          selectedIllustrationPages: p.selectedIllustrationPages,
                          enableVoice: typeof p.enableVoice === 'boolean' ? p.enableVoice : true,
                          enableWebResearch: true,
                        });
                      } else {
                        setCreationInitialData({
                          mode: 'idea',
                          title: p.title,
                          authorName: p.authorName,
                          storeName: p.storeName,
                          storeUrl: p.storeUrl,
                          idea: p.idea,
                          type: resolvedType,
                          style: 'realiste',
                          writingStyle: p.writingStyle || 'creatif',
                          layoutTemplate: p.layoutTemplate || defaultLayout,
                          textDensity: p.textDensity || 'bien_remplie',
                          language: p.language || 'Français',
                          targetAudience: p.targetAudience || 'Tous publics',
                          chaptersCount,
                          targetPages,
                          coverColor: p.coverColor || '#1E3A8A',
                          documentBackgroundMode: docBgMode,
                          documentBackgroundColor: p.documentBackgroundColor,
                          enableImages: illMode !== 'none',
                          illustrationMode: illMode,
                          selectedIllustrationPages: p.selectedIllustrationPages,
                          enableVoice: p.enableVoice,
                        });
                        setIsCreationModalOpen(true);
                        setCloudNotice({ text: action.summary });
                      }
                    } else if (action.type === 'navigate_tab') {
                      setReadingBook(null);
                      setPreviewingBook(null);
                      setCurrentTab(action.tab);
                    } else if (action.type === 'open_book') {
                      const target = resolveTargetBook(action.bookId, action.titleQuery);
                      if (!target) {
                        setCloudNotice({ text: "Aucun livre trouvé dans votre bibliothèque pour l'ouvrir." });
                        continue;
                      }
                      if (action.mode === 'reader') setReadingBook(target);
                      else if (action.mode === 'downloads') setDownloadingBook(target);
                      else if (action.mode === 'coverEditor') setCoverEditingBook(target);
                      else if (action.mode === 'salesDescription') setSalesDescriptionBook(target);
                      else if (action.mode === 'editor') setEditingBook(target);
                      else setPreviewingBook(target);
                    } else if (action.type === 'update_book') {
                      const target = resolveTargetBook(action.bookId, action.titleQuery);
                      if (!target) {
                        setCloudNotice({ text: "Aucun livre trouvé à mettre à jour." });
                        continue;
                      }
                      const u = action.updates;
                      const nextDocBgMode =
                        u.documentBackgroundMode ||
                        (u.documentBackgroundColor ? 'color' : target.documentBackgroundMode);
                      let updated: Book = {
                        ...target,
                        title: u.title || target.title,
                        subtitle: u.subtitle !== undefined ? u.subtitle : target.subtitle,
                        authorName: u.authorName !== undefined ? u.authorName : target.authorName,
                        storeName: u.storeName !== undefined ? u.storeName : target.storeName,
                        storeUrl: u.storeUrl !== undefined ? u.storeUrl : target.storeUrl,
                        language: u.language || target.language,
                        targetAudience: u.targetAudience || target.targetAudience,
                        writingStyle: u.writingStyle || target.writingStyle,
                        targetPages: u.targetPages || target.targetPages,
                        coverColor: u.coverColor || target.coverColor,
                        documentBackgroundMode: nextDocBgMode,
                        documentBackgroundColor:
                          u.documentBackgroundColor !== undefined
                            ? u.documentBackgroundColor
                            : target.documentBackgroundColor,
                        documentBackgroundImage:
                          nextDocBgMode === 'default'
                            ? undefined
                            : target.documentBackgroundImage,
                        illustrationMode:
                          u.illustrationMode || target.illustrationMode || (target.enableImages ? 'essential' : 'none'),
                        selectedIllustrationPages:
                          u.selectedIllustrationPages || target.selectedIllustrationPages,
                        enableImages: u.illustrationMode ? u.illustrationMode !== 'none' : target.enableImages,
                        salesDescription: u.salesDescription || target.salesDescription,
                        updatedAt: new Date().toISOString(),
                      };
                      if (updated.enableImages && updated.illustrationMode !== 'none') {
                        updated = assignIllustrationSlotsToBook(updated);
                      }
                      handleSaveUpdatedBook(updated);
                      setCloudNotice({ text: action.summary });

                      if (u.regenerateSalesDescription) {
                        void generateAiSalesDescription(updated)
                          .then((salesDesc) => {
                            handleSaveUpdatedBook({
                              ...updated,
                              salesDescription: salesDesc,
                              updatedAt: new Date().toISOString(),
                            });
                            setCloudNotice({
                              text: `Description vendeur longue mise à jour pour « ${updated.title} ».`,
                            });
                          })
                          .catch(() => {});
                      }
                      if (u.regenerateCover) {
                        void generateCoverImageWithAiHorde(updated, { coverColor: updated.coverColor })
                          .then((res) => {
                            handleSaveUpdatedBook({
                              ...updated,
                              coverImage: res.coverImage,
                              coverBrief: res.coverBrief,
                              updatedAt: new Date().toISOString(),
                            });
                          })
                          .catch(() => {});
                      }
                      if (u.generateMissingIllustrations) {
                        setPreviewingBook(updated);
                        const targets = getMissingIllustrationTargets(updated);
                        if (targets.length > 0) {
                          void runResilientIllustrationBatch({
                            book: updated,
                            perImageMaxWaitMs: 95000,
                            onBookUpdated: (nextBook) => {
                              updated = nextBook;
                              handleSaveUpdatedBook(nextBook);
                            },
                          }).then((res) => {
                            setCloudNotice({
                              text:
                                res.remainingCount === 0
                                  ? `Illustrations terminées pour « ${updated.title} » !`
                                  : `${res.generatedCount} illustration(s) ajoutée(s) pour « ${updated.title} » (${res.remainingCount} restante(s)).`,
                            });
                          });
                        }
                      }
                    } else if (action.type === 'export_book') {
                      const target = resolveTargetBook(action.bookId, action.titleQuery);
                      if (!target) {
                        setCloudNotice({ text: "Aucun livre trouvé à exporter." });
                        continue;
                      }
                      const fmt = action.format || 'downloads';
                      if (fmt === 'downloads') {
                        setDownloadingBook(target);
                        setCloudNotice({ text: `Centre de téléchargement ouvert pour « ${target.title} ».` });
                      } else if (fmt === 'epub') {
                        void downloadEpubBook(target)
                          .then(() => setCloudNotice({ text: `Fichier EPUB/HTML exporté pour « ${target.title} ».` }))
                          .catch(() => setDownloadingBook(target));
                      } else if (fmt === 'txt') {
                        void downloadTextFile(target)
                          .then(() => setCloudNotice({ text: `Fichier TXT exporté pour « ${target.title} ».` }))
                          .catch(() => setDownloadingBook(target));
                      } else {
                        const pdfLang =
                          action.language?.toLowerCase() === 'multi'
                            ? 'multi'
                            : action.language
                            ? detectLanguageCode(action.language)
                            : undefined;
                        setCloudNotice({ text: `Préparation de l'export PDF pour « ${target.title} »...` });
                        void exportBookToPdfWithResult(target, undefined, {
                          language: pdfLang,
                          onUpdateBook: handleSaveUpdatedBook,
                        })
                          .then(() => setCloudNotice({ text: `PDF prêt et téléchargé pour « ${target.title} » !` }))
                          .catch(() => setDownloadingBook(target));
                      }
                    } else if (action.type === 'share_book') {
                      const target = resolveTargetBook(action.bookId, action.titleQuery);
                      if (!target) {
                        setCloudNotice({ text: "Aucun livre trouvé à partager." });
                        continue;
                      }
                      void handleShareBook(target).catch((err: any) => {
                        setErrorMessage(err?.message || 'Impossible de partager ce livre pour le moment.');
                      });
                    } else if (action.type === 'delete_book') {
                      const target = resolveTargetBook(action.bookId, action.titleQuery);
                      if (!target) {
                        setCloudNotice({ text: "Aucun livre trouvé à supprimer." });
                        continue;
                      }
                      handleDeleteBook(target.id);
                      setCloudNotice({ text: `Livre « ${target.title} » supprimé de la bibliothèque.` });
                    }
                  }
                }}
              />
            )}

            {currentTab === 'explore' && (
              <ExploreScreen
                allBooks={books}
                onOpenBook={handleOpenBook}
                onSelectPrompt={({ title, idea, type, style, targetAudience, language }) => {
                  setCreationInitialData({
                    title,
                    idea,
                    type,
                    style,
                    ...(targetAudience ? { targetAudience } : {}),
                    ...(language ? { language } : {}),
                  });
                  setIsCreationModalOpen(true);
                }}
              />
            )}

            {currentTab === 'profile' && (
              <ProfileScreen
                books={books}
                authUserEmail={authUser?.email || null}
                authDisplayName={authUser?.displayName || null}
                isSyncingCloud={isSyncingCloud}
                onSignInGoogle={handleSignInWithGoogle}
                onSignOut={handleSignOut}
                onOpenSettings={handleOpenSettings}
                onOpenStores={handleOpenStores}
              />
            )}

            {currentTab === 'stores' && (
              <StoresManagerPanel
                books={books}
                onBack={() =>
                  setCurrentTab(
                    previousTabRef.current === 'stores' ? 'profile' : previousTabRef.current
                  )
                }
                onUpdateBook={handleSaveUpdatedBook}
                onOpenBookDownloads={(b) => setDownloadingBook(b)}
              />
            )}

            {currentTab === 'settings' && (
              <SettingsScreen
                onBack={() =>
                  setCurrentTab(
                    previousTabRef.current === 'settings' ? 'profile' : previousTabRef.current
                  )
                }
              />
            )}
        </div>
      </div>

      {/* 3. BOTTOM TAB NAVIGATION */}
      <Navigation
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        onCreateNew={() => {
          setCreationInitialData(null);
          setIsCreationModalOpen(true);
        }}
      />
        </>
      )}

      {/* 4. CREATION MODAL */}
      <BookCreationModal
        isOpen={isCreationModalOpen}
        initialData={creationInitialData}
        onClose={() => {
          setIsCreationModalOpen(false);
          setCreationInitialData(null);
        }}
        onStartGeneration={handleStartGeneration}
      />

      {/* 5. GENERATION SCREEN OVERLAY */}
      {isGenerating && (
        <GenerationScreen
          progressPercent={generationProgress}
          currentStepMessage={currentStepMessage}
          completedSteps={completedSteps}
          totalChapters={generatingChapters}
          targetPages={generatingPages}
          onCancel={handleCancelGeneration}
          isCancelling={isCancellingGeneration}
        />
      )}

      {/* 6. BOOK EDITOR MODAL */}
      {editingBook && (
        <BookEditorModal
          isOpen={true}
          book={editingBook}
          onClose={() => setEditingBook(null)}
          onSave={handleSaveUpdatedBook}
        />
      )}

      {/* 7. DEDICATED DOWNLOAD CENTER MODAL */}
      {downloadingBook && (
        <DownloadModal
          isOpen={true}
          book={downloadingBook}
          onClose={() => setDownloadingBook(null)}
          onUpdateBook={handleSaveUpdatedBook}
          onShareBook={handleShareBook}
        />
      )}

      {/* 8. DEDICATED SALES DESCRIPTION MODAL */}
      {salesDescriptionBook && (
        <SalesDescriptionModal
          isOpen={true}
          book={salesDescriptionBook}
          onClose={() => setSalesDescriptionBook(null)}
          onUpdateBook={handleSaveUpdatedBook}
          onOpenBookPreview={(b) => setPreviewingBook(b)}
        />
      )}

      {/* 9. DEDICATED COVER EDITOR MODAL */}
      {coverEditingBook && (
        <CoverEditorModal
          isOpen={true}
          book={coverEditingBook}
          onClose={() => setCoverEditingBook(null)}
          onUpdateBook={handleSaveUpdatedBook}
        />
      )}

      {/* Shared Book Loading Overlay */}
      {sharedBookLoading && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-2rem)] max-w-md bg-indigo-950/95 border border-indigo-500/60 text-indigo-100 px-4 py-3 rounded-2xl shadow-2xl backdrop-blur-md text-xs font-medium text-center">
          Chargement du livre partagé...
        </div>
      )}

      {/* Cloud & Share Link Banner */}
      {cloudNotice && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-2rem)] max-w-xl bg-emerald-950/95 border border-emerald-500/60 text-emerald-100 px-4 py-3 rounded-2xl shadow-2xl backdrop-blur-md space-y-2">
          <div className="flex items-start justify-between gap-3">
            <span className="text-xs sm:text-sm leading-relaxed font-medium min-w-0 flex-1 break-words">
              {cloudNotice.text}
            </span>
            <button
              type="button"
              onClick={() => setCloudNotice(null)}
              className="text-emerald-200 hover:text-white text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-900/80 hover:bg-emerald-800 transition-colors shrink-0"
            >
              Fermer
            </button>
          </div>
          {cloudNotice.url && (
            <div className="flex items-center gap-2 min-w-0">
              <input
                type="text"
                readOnly
                value={cloudNotice.url}
                onFocus={(e) => e.target.select()}
                className="flex-1 min-w-0 rounded-lg bg-slate-950/90 border border-emerald-500/40 px-2.5 py-1.5 text-[11px] text-emerald-100 font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(cloudNotice.url!).catch(() => {});
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0"
              >
                Copier
              </button>
            </div>
          )}
        </div>
      )}

      {/* Prominent Error Banner */}
      {errorMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-2rem)] max-w-xl bg-rose-950/95 border border-rose-500/60 text-rose-100 px-4 py-3.5 rounded-2xl shadow-2xl backdrop-blur-md flex items-start justify-between gap-3">
          <span className="text-xs sm:text-sm leading-relaxed font-medium min-w-0 flex-1 break-anywhere">{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-rose-200 hover:text-white text-xs font-semibold px-3 py-1.5 rounded-lg bg-rose-900/80 hover:bg-rose-800 transition-colors shrink-0"
          >
            Fermer
          </button>
        </div>
      )}

      <OfflineIndicator />

      {isAppLocked && (
        <BiometricLockScreen
          profileName={settings.profileName}
          profileAvatar={settings.profileAvatar}
          onUnlock={() => setIsAppLocked(false)}
        />
      )}
    </div>
  );
}
