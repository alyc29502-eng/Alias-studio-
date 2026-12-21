/**
 * Converts a user-selected image file into a clean, compressed JPEG Data URL
 * suitable for localStorage persistence, preview rendering, and PDF export.
 */
async function processUploadedImageFile(
  file: File,
  options: { maxW: number; maxH: number; matteColor: string; quality: number }
): Promise<string> {
  if (!file) {
    throw new Error('Aucun fichier sélectionné.');
  }
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Veuillez sélectionner une image valide (JPG, PNG ou WebP).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        resolve(reader.result);
      } else {
        reject(new Error('Impossible de lire ce fichier image.'));
      }
    };
    reader.onerror = () => reject(new Error('Erreur lors de la lecture du fichier image.'));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(
        options.maxW / Math.max(1, img.width),
        options.maxH / Math.max(1, img.height),
        1
      );
      const targetW = Math.max(1, Math.round(img.width * ratio));
      const targetH = Math.max(1, Math.round(img.height * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }

      ctx.fillStyle = options.matteColor;
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      try {
        const compressed = canvas.toDataURL('image/jpeg', options.quality);
        resolve(compressed);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export async function processUploadedCoverFile(file: File): Promise<string> {
  return processUploadedImageFile(file, {
    maxW: 900,
    maxH: 1350,
    matteColor: '#0f172a',
    quality: 0.86,
  });
}

export async function processUploadedDocumentBackgroundFile(file: File): Promise<string> {
  return processUploadedImageFile(file, {
    maxW: 1050,
    maxH: 1485,
    matteColor: '#fcfaf6',
    quality: 0.84,
  });
}
