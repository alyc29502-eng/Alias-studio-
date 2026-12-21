import { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { Book, Chapter } from '../types/book';

export function toSafeFirestoreId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 110);
  return cleaned.length >= 1 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

export function buildShareableBookUrl(shareId: string): string {
  if (typeof window === 'undefined') {
    return `?book=${encodeURIComponent(shareId)}`;
  }
  // If user is on AI Studio dev preview (ais-dev-*), convert to Shared App public origin (ais-pre-*)
  const origin = window.location.origin.replace('://ais-dev-', '://ais-pre-');
  return `${origin}/?book=${encodeURIComponent(shareId)}`;
}

function stripUndefinedAndNull<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined && item !== null)
      .map((item) => stripUndefinedAndNull(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    if (value instanceof Timestamp) return value;
    // Preserve Firestore FieldValue sentinels (e.g., serverTimestamp())
    if (Object.getPrototypeOf(value) !== Object.prototype) {
      return value;
    }
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v === undefined || v === null) continue;
      out[k] = stripUndefinedAndNull(v);
    }
    return out as T;
  }
  return value;
}

function clampString(val: unknown, maxLen: number, fallback?: string): string | undefined {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function clampInt(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function timestampToIso(val: unknown): string {
  if (val && typeof (val as any).toDate === 'function') {
    try {
      return (val as Timestamp).toDate().toISOString();
    } catch {
      // ignore
    }
  }
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

async function compressDataUriForCloud(
  dataUrl: string | undefined,
  maxWidth: number,
  maxHeight: number,
  maxChars = 190000
): Promise<string | undefined> {
  if (!dataUrl || typeof dataUrl !== 'string') return undefined;
  if (!dataUrl.startsWith('data:image/')) {
    return dataUrl.length <= 440000 ? dataUrl : undefined;
  }
  if (dataUrl.length <= maxChars) return dataUrl;
  if (typeof document === 'undefined') {
    return dataUrl.length <= 440000 ? dataUrl : undefined;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const ratio = Math.min(1, maxWidth / Math.max(1, img.width), maxHeight / Math.max(1, img.height));
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl.length <= 440000 ? dataUrl : undefined);
          return;
        }
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        for (const quality of [0.8, 0.68, 0.54, 0.42]) {
          const encoded = canvas.toDataURL('image/jpeg', quality);
          if (encoded.length <= maxChars) {
            resolve(encoded);
            return;
          }
        }
        const smallest = canvas.toDataURL('image/jpeg', 0.35);
        resolve(smallest.length <= 440000 ? smallest : undefined);
      } catch {
        resolve(dataUrl.length <= 440000 ? dataUrl : undefined);
      }
    };
    img.onerror = () => resolve(dataUrl.length <= 440000 ? dataUrl : undefined);
    img.src = dataUrl;
  });
}

function normalizeParagraphsForCloud(paragraphs: string[] | undefined): string[] {
  const clean = (paragraphs || [])
    .filter((p) => typeof p === 'string')
    .map((p) => p.trim())
    .filter(Boolean);
  if (clean.length <= 120) return clean;
  // Combine overflow paragraphs into the 120th paragraph so verbatim text is never lost while staying <= 120 items
  const head = clean.slice(0, 119);
  const tail = clean.slice(119).join('\n\n');
  return [...head, tail];
}

async function buildCloudBookPayload(
  book: Book,
  ownerId: string,
  bookId: string,
  existingCreatedAt?: unknown,
  extraFields?: Record<string, any>
): Promise<Record<string, any>> {
  const compressedCover = await compressDataUriForCloud(book.coverImage, 720, 1020, 195000);
  const chapterCount = Math.max(0, Math.min(100, (book.chapters || []).length));

  const payload: Record<string, any> = stripUndefinedAndNull({
    id: bookId,
    ownerId,
    title: clampString(book.title, 400, 'Livre sans titre')!,
    subtitle: clampString(book.subtitle, 500),
    authorName: clampString(book.authorName, 160),
    publisherName: clampString(book.publisherName, 160),
    storeName: clampString(book.storeName, 160),
    storeUrl: clampString(book.storeUrl, 500),
    description: clampString(book.description, 12000),
    salesDescription: clampString(book.salesDescription, 15000),
    generalIntroduction: clampString(book.generalIntroduction, 25000),
    generalConclusion: clampString(book.generalConclusion, 25000),
    type: clampString(book.type, 40, 'autre')!,
    language: clampString(book.language, 60, 'Français')!,
    targetAudience: clampString(book.targetAudience, 200, 'Tous publics') ?? '',
    writingStyle: clampString(book.writingStyle, 40, 'creatif')!,
    visualStyle: clampString(book.visualStyle, 40, 'realiste')!,
    layoutTemplate: clampString(book.layoutTemplate, 40, 'roman_illustre')!,
    enableImages: Boolean(book.enableImages),
    enableVoice: Boolean(book.enableVoice),
    chapterCount,
    targetChapters: clampInt(book.targetChapters, 1, 100),
    targetPages: clampInt(book.targetPages, 1, 500),
    textDensity: clampString(book.textDensity, 40),
    wordsPerPage: clampInt(book.wordsPerPage, 50, 1200),
    coverImage: compressedCover,
    coverMode: clampString(book.coverMode, 20),
    coverColor: clampString(book.coverColor, 20),
    coverPrompt: clampString(book.coverPrompt, 2000),
    coverUpdatedAt: clampString(book.coverUpdatedAt, 60),
    coverBrief: book.coverBrief,
    characters: Array.isArray(book.characters) ? book.characters.slice(0, 50) : undefined,
    glossary: Array.isArray(book.glossary) ? book.glossary.slice(0, 150) : undefined,
    bibliography: Array.isArray(book.bibliography) ? book.bibliography.slice(0, 100) : undefined,
    specification: book.specification,
    qualityAudit: book.qualityAudit,
    researchDossier: book.researchDossier,
    translations: book.translations,
    imageGenerationNotice: clampString(book.imageGenerationNotice, 1000),
    isUserCreation: typeof book.isUserCreation === 'boolean' ? book.isUserCreation : true,
    isVerbatimUserText:
      typeof book.isVerbatimUserText === 'boolean' ? book.isVerbatimUserText : undefined,
    lastReadPage: clampInt(book.lastReadPage, 0, 5000),
    readingProgress: clampInt(book.readingProgress, 0, 100),
    bookmarks: Array.isArray(book.bookmarks)
      ? book.bookmarks
          .filter((n) => typeof n === 'number' && Number.isFinite(n))
          .map((n) => Math.round(n))
          .slice(0, 200)
      : undefined,
    shareId: book.shareId ? toSafeFirestoreId(book.shareId, 'share') : undefined,
    ...(extraFields || {}),
  });

  // Stay strictly below Firestore's 1 MiB document size limit
  const approxBytes = () => new Blob([JSON.stringify(payload)]).size;
  if (approxBytes() > 750000) {
    delete payload.translations;
  }
  if (approxBytes() > 780000) {
    delete payload.researchDossier;
  }
  if (approxBytes() > 820000) {
    delete payload.coverImage;
  }

  payload.createdAt = existingCreatedAt ?? serverTimestamp();
  payload.updatedAt = serverTimestamp();
  return payload;
}

async function buildCloudChapterPayload(
  ch: Chapter,
  idx: number,
  ownerId: string,
  parentKey: 'bookId' | 'shareId',
  parentId: string,
  chapterId: string,
  existingCreatedAt?: unknown
): Promise<Record<string, any>> {
  const compressedScenes = await Promise.all(
    (ch.scenes || []).slice(0, 40).map(async (sc) => {
      const compressedUrl = await compressDataUriForCloud(sc.imageUrl, 640, 480, 125000);
      return stripUndefinedAndNull({
        ...sc,
        imageUrl: compressedUrl,
      });
    })
  );

  const payload: Record<string, any> = stripUndefinedAndNull({
    id: chapterId,
    ownerId,
    [parentKey]: parentId,
    number: Math.max(1, Math.min(200, Math.round(ch.number || idx + 1))),
    title: clampString(ch.title, 400, `Chapitre ${idx + 1}`)!,
    objective: clampString(ch.objective, 1000),
    notions: Array.isArray(ch.notions) ? ch.notions.slice(0, 50) : undefined,
    epigraph: clampString(ch.epigraph, 1000),
    paragraphs: normalizeParagraphsForCloud(ch.paragraphs),
    scenes: compressedScenes,
  });

  // Progressive compression pass if a single chapter holds many illustrated pages
  if (new Blob([JSON.stringify(payload)]).size > 820000) {
    payload.scenes = await Promise.all(
      (payload.scenes || []).map(async (sc: any) => {
        if (!sc.imageUrl) return sc;
        const tighterUrl = await compressDataUriForCloud(sc.imageUrl, 448, 336, 62000);
        return stripUndefinedAndNull({
          ...sc,
          imageUrl: tighterUrl,
        });
      })
    );
  }

  // Last-resort tail trim only (keeps earliest chapter images intact instead of wiping all)
  if (new Blob([JSON.stringify(payload)]).size > 820000) {
    const scenesCopy = [...(payload.scenes || [])];
    for (let i = scenesCopy.length - 1; i >= 0; i--) {
      if (new Blob([JSON.stringify({ ...payload, scenes: scenesCopy })]).size <= 820000) {
        break;
      }
      if (scenesCopy[i]?.imageUrl) {
        const stripped = { ...scenesCopy[i] };
        delete stripped.imageUrl;
        scenesCopy[i] = stripped;
      }
    }
    payload.scenes = scenesCopy;
  }

  payload.createdAt = existingCreatedAt ?? serverTimestamp();
  payload.updatedAt = serverTimestamp();
  return payload;
}

function hydrateBookFromDocs(bookData: Record<string, any>, chaptersData: Record<string, any>[]): Book {
  const chapters: Chapter[] = chaptersData
    .slice()
    .sort((a, b) => (a.number || 0) - (b.number || 0))
    .map((cd, idx) => ({
      id: String(cd.id || `ch_${idx + 1}`),
      number: typeof cd.number === 'number' ? cd.number : idx + 1,
      title: String(cd.title || `Chapitre ${idx + 1}`),
      objective: cd.objective,
      notions: Array.isArray(cd.notions) ? cd.notions : undefined,
      epigraph: cd.epigraph,
      paragraphs: Array.isArray(cd.paragraphs) ? cd.paragraphs : [],
      scenes: Array.isArray(cd.scenes) ? cd.scenes : [],
    }));

  return {
    id: String(bookData.id || bookData.bookId),
    ownerId: bookData.ownerId,
    shareId: bookData.shareId,
    title: String(bookData.title || 'Livre ALIAS'),
    subtitle: bookData.subtitle,
    authorName: bookData.authorName,
    publisherName: bookData.publisherName,
    storeName: bookData.storeName,
    storeUrl: bookData.storeUrl,
    description: String(bookData.description || ''),
    salesDescription: bookData.salesDescription,
    generalIntroduction: bookData.generalIntroduction,
    generalConclusion: bookData.generalConclusion,
    glossary: Array.isArray(bookData.glossary) ? bookData.glossary : undefined,
    bibliography: Array.isArray(bookData.bibliography) ? bookData.bibliography : undefined,
    type: bookData.type || 'autre',
    language: String(bookData.language || 'Français'),
    targetAudience: String(bookData.targetAudience || 'Tous publics'),
    writingStyle: bookData.writingStyle || 'creatif',
    visualStyle: bookData.visualStyle || 'realiste',
    layoutTemplate: bookData.layoutTemplate || 'roman_illustre',
    enableImages: Boolean(bookData.enableImages),
    enableVoice: Boolean(bookData.enableVoice),
    targetChapters: bookData.targetChapters,
    targetPages: bookData.targetPages,
    textDensity: bookData.textDensity,
    wordsPerPage: bookData.wordsPerPage,
    coverImage: bookData.coverImage,
    coverMode: bookData.coverMode,
    coverColor: bookData.coverColor,
    coverPrompt: bookData.coverPrompt,
    coverBrief: bookData.coverBrief,
    coverUpdatedAt: bookData.coverUpdatedAt,
    characters: Array.isArray(bookData.characters) ? bookData.characters : [],
    chapters,
    createdAt: timestampToIso(bookData.createdAt),
    updatedAt: timestampToIso(bookData.updatedAt),
    lastReadPage: bookData.lastReadPage,
    readingProgress: bookData.readingProgress,
    bookmarks: Array.isArray(bookData.bookmarks) ? bookData.bookmarks : undefined,
    isUserCreation: typeof bookData.isUserCreation === 'boolean' ? bookData.isUserCreation : true,
    isVerbatimUserText: bookData.isVerbatimUserText,
    specification: bookData.specification,
    qualityAudit: bookData.qualityAudit,
    researchDossier: bookData.researchDossier,
    translations: bookData.translations,
    imageGenerationNotice: bookData.imageGenerationNotice,
  };
}

export async function ensureUserProfileDoc(user: User): Promise<void> {
  if (!user || user.emailVerified === false) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = clampString(user.displayName || user.email?.split('@')[0], 120, 'Auteur ALIAS')!;
    const email = clampString(user.email, 254, `${user.uid}@alias.local`)!;
    const photoURL = clampString(user.photoURL, 1000);

    if (!snap.exists()) {
      await setDoc(
        ref,
        stripUndefinedAndNull({
          uid: user.uid,
          displayName,
          email,
          photoURL,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      const existing = snap.data();
      await setDoc(
        ref,
        stripUndefinedAndNull({
          uid: existing.uid || user.uid,
          displayName,
          email,
          photoURL,
          createdAt: existing.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchUserBooksFromCloud(uid: string): Promise<Book[]> {
  if (!uid || auth.currentUser?.emailVerified === false) return [];
  const booksPath = `users/${uid}/books`;
  try {
    const booksQ = query(collection(db, 'users', uid, 'books'), where('ownerId', '==', uid));
    const booksSnap = await getDocs(booksQ);
    const books: Book[] = [];

    for (const bDoc of booksSnap.docs) {
      const bookData = bDoc.data();
      const chQ = query(
        collection(db, 'users', uid, 'books', bDoc.id, 'chapters'),
        where('ownerId', '==', uid)
      );
      const chSnap = await getDocs(chQ);
      const chaptersData = chSnap.docs.map((d) => d.data());
      books.push(hydrateBookFromDocs(bookData, chaptersData));
    }
    return books;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, booksPath);
  }
}

export async function upsertBookToCloud(book: Book, uid: string): Promise<void> {
  if (!uid || auth.currentUser?.emailVerified === false) return;
  const bookId = toSafeFirestoreId(book.id, 'book');
  const bookPath = `users/${uid}/books/${bookId}`;
  const bookRef = doc(db, 'users', uid, 'books', bookId);

  try {
    const existingBookSnap = await getDoc(bookRef);
    const existingCreatedAt = existingBookSnap.exists() ? existingBookSnap.data().createdAt : undefined;

    const bookPayload = await buildCloudBookPayload(book, uid, bookId, existingCreatedAt);
    // CRITICAL: Master Gate requires parent book doc to exist BEFORE chapter docs are created
    await setDoc(bookRef, bookPayload);

    const chaptersCol = collection(db, 'users', uid, 'books', bookId, 'chapters');
    const existingChaptersSnap = await getDocs(query(chaptersCol, where('ownerId', '==', uid)));
    const existingCreatedByChapterId = new Map<string, unknown>();
    existingChaptersSnap.docs.forEach((d) => {
      existingCreatedByChapterId.set(d.id, d.data().createdAt);
    });

    const targetChapters = book.chapters || [];
    const targetChapterIds = new Set<string>();
    const chapterPayloads: Array<{ chapterId: string; payload: Record<string, any> }> = [];

    for (let idx = 0; idx < targetChapters.length; idx++) {
      const ch = targetChapters[idx];
      const chapterId = toSafeFirestoreId(`ch_${String(idx + 1).padStart(3, '0')}`, 'ch');
      targetChapterIds.add(chapterId);
      const payload = await buildCloudChapterPayload(
        ch,
        idx,
        uid,
        'bookId',
        bookId,
        chapterId,
        existingCreatedByChapterId.get(chapterId)
      );
      chapterPayloads.push({ chapterId, payload });
    }

    // Write chapters in safe batches (< 400 ops per batch)
    const ops: Array<() => Promise<void>> = [];
    for (let i = 0; i < chapterPayloads.length; i += 200) {
      const chunk = chapterPayloads.slice(i, i + 200);
      ops.push(async () => {
        const batch = writeBatch(db);
        for (const item of chunk) {
          batch.set(doc(db, 'users', uid, 'books', bookId, 'chapters', item.chapterId), item.payload);
        }
        await batch.commit();
      });
    }
    for (const op of ops) {
      await op();
    }

    // Clean up obsolete chapter docs if chapter count shrank
    const staleIds = existingChaptersSnap.docs
      .map((d) => d.id)
      .filter((id) => !targetChapterIds.has(id));
    if (staleIds.length > 0) {
      const delBatch = writeBatch(db);
      staleIds.forEach((id) => {
        delBatch.delete(doc(db, 'users', uid, 'books', bookId, 'chapters', id));
      });
      await delBatch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, bookPath);
  }
}

export async function deleteBookFromCloud(bookIdRaw: string, uid: string): Promise<void> {
  if (!uid || auth.currentUser?.emailVerified === false) return;
  const bookId = toSafeFirestoreId(bookIdRaw, 'book');
  const bookPath = `users/${uid}/books/${bookId}`;

  try {
    const chSnap = await getDocs(
      query(collection(db, 'users', uid, 'books', bookId, 'chapters'), where('ownerId', '==', uid))
    );
    for (let i = 0; i < chSnap.docs.length; i += 200) {
      const batch = writeBatch(db);
      chSnap.docs.slice(i, i + 200).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', uid, 'books', bookId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, bookPath);
  }
}

export async function publishSharedBook(
  book: Book,
  uid: string
): Promise<{ shareId: string; shareUrl: string }> {
  if (!uid || auth.currentUser?.emailVerified === false) {
    throw new Error('Connectez-vous avec votre compte Google pour générer un lien de partage universel.');
  }

  const safeBookId = toSafeFirestoreId(book.id, 'book');
  const shareId = toSafeFirestoreId(
    book.shareId || `sh_${safeBookId}_${uid.slice(0, 8)}`,
    'share'
  );
  const sharePath = `sharedBooks/${shareId}`;
  const shareRef = doc(db, 'sharedBooks', shareId);

  try {
    const existingShareSnap = await getDoc(shareRef);
    const existingCreatedAt = existingShareSnap.exists() ? existingShareSnap.data().createdAt : undefined;

    const sharedBookPayload = await buildCloudBookPayload(book, uid, safeBookId, existingCreatedAt, {
      shareId,
      bookId: safeBookId,
      isPublished: true,
    });
    // SharedBook rules do not list `id`, `lastReadPage`, `readingProgress`, `bookmarks`, `imageGenerationNotice`
    delete sharedBookPayload.id;
    delete sharedBookPayload.lastReadPage;
    delete sharedBookPayload.readingProgress;
    delete sharedBookPayload.bookmarks;
    delete sharedBookPayload.imageGenerationNotice;

    // Master Gate: publish parent SharedBook first
    await setDoc(shareRef, sharedBookPayload);

    const chaptersCol = collection(db, 'sharedBooks', shareId, 'chapters');
    const existingChaptersSnap = await getDocs(chaptersCol);
    const existingCreatedByChapterId = new Map<string, unknown>();
    existingChaptersSnap.docs.forEach((d) => {
      existingCreatedByChapterId.set(d.id, d.data().createdAt);
    });

    const targetChapters = book.chapters || [];
    const targetChapterIds = new Set<string>();
    const chapterPayloads: Array<{ chapterId: string; payload: Record<string, any> }> = [];

    for (let idx = 0; idx < targetChapters.length; idx++) {
      const ch = targetChapters[idx];
      const chapterId = toSafeFirestoreId(`ch_${String(idx + 1).padStart(3, '0')}`, 'ch');
      targetChapterIds.add(chapterId);
      const payload = await buildCloudChapterPayload(
        ch,
        idx,
        uid,
        'shareId',
        shareId,
        chapterId,
        existingCreatedByChapterId.get(chapterId)
      );
      chapterPayloads.push({ chapterId, payload });
    }

    for (let i = 0; i < chapterPayloads.length; i += 200) {
      const batch = writeBatch(db);
      for (const item of chapterPayloads.slice(i, i + 200)) {
        batch.set(doc(db, 'sharedBooks', shareId, 'chapters', item.chapterId), item.payload);
      }
      await batch.commit();
    }

    const staleIds = existingChaptersSnap.docs
      .map((d) => d.id)
      .filter((id) => !targetChapterIds.has(id));
    if (staleIds.length > 0) {
      const delBatch = writeBatch(db);
      staleIds.forEach((id) => {
        delBatch.delete(doc(db, 'sharedBooks', shareId, 'chapters', id));
      });
      await delBatch.commit();
    }

    // Also keep user's cloud book updated with the shareId
    await upsertBookToCloud({ ...book, shareId, ownerId: uid }, uid);

    return {
      shareId,
      shareUrl: buildShareableBookUrl(shareId),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, sharePath);
  }
}

export async function fetchSharedBookByShareId(shareIdRaw: string): Promise<Book | null> {
  const shareId = toSafeFirestoreId(shareIdRaw, 'share');
  const sharePath = `sharedBooks/${shareId}`;
  const retryDelays = [450, 1000];

  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    try {
      const shareSnap = await getDoc(doc(db, 'sharedBooks', shareId));
      if (!shareSnap.exists()) return null;
      const shareData = shareSnap.data();
      if (shareData.isPublished !== true) return null;

      const chSnap = await getDocs(collection(db, 'sharedBooks', shareId, 'chapters'));
      const chaptersData = chSnap.docs.map((d) => d.data());
      const hydrated = hydrateBookFromDocs(
        {
          ...shareData,
          id: shareData.bookId || shareId,
          shareId,
          isUserCreation: true,
        },
        chaptersData
      );
      return hydrated;
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      const code = String(err?.code || '').toLowerCase();
      const isTransient =
        code === 'unavailable' ||
        msg.includes('offline') ||
        msg.includes('unavailable') ||
        msg.includes('network') ||
        msg.includes('failed to fetch');

      if (isTransient && attempt < retryDelays.length) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
        continue;
      }
      handleFirestoreError(err, OperationType.GET, sharePath);
    }
  }
  return null;
}
