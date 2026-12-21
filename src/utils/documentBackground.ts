import { Book } from '../types/book';

export interface DocumentBackgroundColorPreset {
  hex: string;
  label: string;
}

export const DOCUMENT_BG_COLOR_PRESETS: DocumentBackgroundColorPreset[] = [
  { hex: '#FCFAF6', label: 'Crème Papier' },
  { hex: '#FFFFFF', label: 'Blanc Pur' },
  { hex: '#F4ECD8', label: 'Parchemin' },
  { hex: '#EEF4FF', label: 'Brume Bleue' },
  { hex: '#ECFDF5', label: 'Sauge Douce' },
  { hex: '#FDF2F8', label: 'Rose Poudré' },
  { hex: '#F5F3FF', label: 'Lavande' },
  { hex: '#1E293B', label: 'Ardoise' },
  { hex: '#0F172A', label: 'Nuit Profonde' },
  { hex: '#09090B', label: 'Noir Ébène' },
];

export function parseHexRgb(hex?: string): [number, number, number] | null {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

export function getRelativeLuminance(hex?: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 0.96;
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
}

export function isDarkBackgroundColor(hex?: string): boolean {
  return getRelativeLuminance(hex) < 0.52;
}

export interface DocumentThemePalette {
  hasCustomBg: boolean;
  mode: 'default' | 'color' | 'image';
  bgColor: string;
  bgRgb: [number, number, number];
  bgImage?: string;
  isDark: boolean;
  textHex: string;
  headingHex: string;
  mutedHex: string;
  borderHex: string;
  textRgb: [number, number, number];
  headingRgb: [number, number, number];
  mutedRgb: [number, number, number];
  borderRgb: [number, number, number];
  accentRgb: [number, number, number];
  calloutBgRgb: [number, number, number];
}

export function getDocumentThemePalette(
  source?: Pick<
    Book,
    'documentBackgroundMode' | 'documentBackgroundColor' | 'documentBackgroundImage'
  > | null
): DocumentThemePalette {
  const rawMode = source?.documentBackgroundMode;
  const hasImage = rawMode === 'image' && Boolean(source?.documentBackgroundImage);
  const hasColor = rawMode === 'color' && Boolean(parseHexRgb(source?.documentBackgroundColor));

  const mode: 'default' | 'color' | 'image' = hasImage ? 'image' : hasColor ? 'color' : 'default';
  const bgColor = hasColor ? (source?.documentBackgroundColor || '#FCFAF6').toUpperCase() : '#FCFAF6';
  const bgRgb = parseHexRgb(bgColor) || [252, 250, 246];
  // For imported background images, we apply a bright readable paper wash (0.80) so dark ink stays crisp
  const isDark = mode === 'color' ? isDarkBackgroundColor(bgColor) : false;

  if (isDark) {
    return {
      hasCustomBg: true,
      mode,
      bgColor,
      bgRgb,
      bgImage: undefined,
      isDark: true,
      textHex: '#E2E8F0',
      headingHex: '#FFFFFF',
      mutedHex: '#94A3B8',
      borderHex: '#475569',
      textRgb: [226, 232, 240],
      headingRgb: [255, 255, 255],
      mutedRgb: [148, 163, 184],
      borderRgb: [71, 85, 105],
      accentRgb: [129, 140, 248],
      calloutBgRgb: [30, 41, 59],
    };
  }

  return {
    hasCustomBg: mode !== 'default',
    mode,
    bgColor,
    bgRgb,
    bgImage: hasImage ? source?.documentBackgroundImage : undefined,
    isDark: false,
    textHex: '#1E293B',
    headingHex: '#0F172A',
    mutedHex: '#475569',
    borderHex: '#CBD5E1',
    textRgb: [30, 41, 59],
    headingRgb: [15, 23, 42],
    mutedRgb: [100, 116, 139],
    borderRgb: [220, 212, 195],
    accentRgb: [79, 70, 229],
    calloutBgRgb: [241, 245, 249],
  };
}
