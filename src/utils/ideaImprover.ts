import { BookType } from '../types/book';

export interface ImproveIdeaRequest {
  title?: string;
  idea: string;
  bookType: BookType;
  language?: string;
  targetAudience?: string;
}

export interface ImproveIdeaResult {
  improvedTitle: string;
  improvedIdea: string;
  keyAngles: string[];
  claritySummary: string;
}

export async function improveBookIdea(params: ImproveIdeaRequest): Promise<ImproveIdeaResult> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(new Error('CLIENT_REQUEST_TIMEOUT')),
    45000
  );

  try {
    const response = await fetch('/api/improve-idea', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.success === false) {
      throw new Error(
        data?.error || `Impossible d'améliorer votre idée (erreur ${response.status}).`
      );
    }

    return {
      improvedTitle: String(data.improvedTitle || '').trim(),
      improvedIdea: String(data.improvedIdea || '').trim(),
      keyAngles: Array.isArray(data.keyAngles)
        ? data.keyAngles.map((a: unknown) => String(a).trim()).filter(Boolean)
        : [],
      claritySummary: String(data.claritySummary || '').trim(),
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error("L'amélioration de votre idée a pris trop de temps. Réessayez.");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
