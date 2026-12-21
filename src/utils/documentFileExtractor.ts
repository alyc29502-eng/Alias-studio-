export const ACCEPTED_MANUSCRIPT_FILE_EXTENSIONS =
  '.txt,.md,.docx,.pdf,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface ExtractedDocumentFile {
  text: string;
  suggestedTitle: string;
  format: 'txt' | 'md' | 'docx' | 'pdf';
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function extractVerbatimTextFromFile(file: File): Promise<ExtractedDocumentFile> {
  const fileName = (file.name || 'manuscrit.txt').trim();
  const extMatch = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';
  const suggestedTitle = fileName.replace(/\.[^.]+$/, '').trim();

  if (ext === 'doc') {
    throw new Error(
      'Le format Word ancien (.doc) n’est pas supporté directement : enregistrez votre document en .docx, .pdf, .txt ou .md.'
    );
  }

  const isPlainText =
    ext === 'txt' ||
    ext === 'md' ||
    ext === 'text' ||
    ext === 'markdown' ||
    file.type === 'text/plain' ||
    file.type === 'text/markdown';

  if (isPlainText) {
    const raw = await file.text();
    const cleaned = raw.replace(/^\uFEFF/, '');
    if (!cleaned.trim()) {
      throw new Error('Ce fichier texte est vide.');
    }
    return {
      text: cleaned,
      suggestedTitle,
      format: ext === 'md' || ext === 'markdown' ? 'md' : 'txt',
    };
  }

  if (ext === 'docx' || ext === 'pdf') {
    const arrayBuffer = await file.arrayBuffer();
    if (arrayBuffer.byteLength > 35 * 1024 * 1024) {
      throw new Error('Ce fichier dépasse la taille maximale autorisée (35 Mo).');
    }

    const base64Data = arrayBufferToBase64(arrayBuffer);
    const resp = await fetch('/api/extract-document-text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName,
        mimeType: file.type || '',
        base64Data,
      }),
    });

    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.success || typeof data?.text !== 'string') {
      throw new Error(
        data?.error ||
          "Impossible d'extraire le texte exact de ce fichier. Vérifiez qu'il s'agit d'un fichier .docx, .pdf texte, .txt ou .md valide."
      );
    }

    return {
      text: data.text,
      suggestedTitle,
      format: ext as 'docx' | 'pdf',
    };
  }

  // Attempt UTF-8 read if unknown extension with text content
  const fallbackText = (await file.text()).replace(/^\uFEFF/, '');
  if (!fallbackText.trim() || /[\x00-\x08\x0E-\x1F]/.test(fallbackText.slice(0, 512))) {
    throw new Error(
      'Format de fichier non reconnu. Importez un fichier .txt, .md, .docx ou .pdf contenant votre texte.'
    );
  }

  return {
    text: fallbackText,
    suggestedTitle,
    format: 'txt',
  };
}
