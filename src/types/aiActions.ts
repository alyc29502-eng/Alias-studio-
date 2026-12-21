import {
  BookType,
  IllustrationMode,
  LayoutTemplate,
  TextDensity,
  VisualStyle,
  WritingStyle,
} from './book';

export type AppTab = 'home' | 'library' | 'exercises' | 'chat' | 'explore' | 'profile' | 'settings';

export type AiBookOpenMode =
  | 'reader'
  | 'preview'
  | 'downloads'
  | 'coverEditor'
  | 'salesDescription'
  | 'editor';

export type AiAppAction =
  | {
      type: 'configure_or_create_book';
      launchImmediately: boolean;
      params: {
        title?: string;
        idea?: string;
        bookType?: BookType;
        language?: string;
        targetAudience?: string;
        chaptersCount?: number;
        targetPages?: number;
        textDensity?: TextDensity;
        writingStyle?: WritingStyle;
        visualStyle?: VisualStyle;
        layoutTemplate?: LayoutTemplate;
        coverColor?: string;
        documentBackgroundMode?: 'default' | 'color' | 'image';
        documentBackgroundColor?: string;
        authorName?: string;
        storeName?: string;
        storeUrl?: string;
        enableImages?: boolean;
        illustrationMode?: IllustrationMode;
        selectedIllustrationPages?: number[];
        enableVoice?: boolean;
        enableWebResearch?: boolean;
        autoOrientCategory?: boolean;
      };
      summary: string;
    }
  | {
      type: 'navigate_tab';
      tab: AppTab;
      summary: string;
    }
  | {
      type: 'open_book';
      bookId?: string;
      titleQuery?: string;
      mode: AiBookOpenMode;
      summary: string;
    }
  | {
      type: 'update_book';
      bookId?: string;
      titleQuery?: string;
      updates: {
        title?: string;
        subtitle?: string;
        authorName?: string;
        storeName?: string;
        storeUrl?: string;
        language?: string;
        targetAudience?: string;
        writingStyle?: WritingStyle;
        targetPages?: number;
        illustrationMode?: IllustrationMode;
        selectedIllustrationPages?: number[];
        coverColor?: string;
        documentBackgroundMode?: 'default' | 'color' | 'image';
        documentBackgroundColor?: string;
        salesDescription?: string;
        regenerateSalesDescription?: boolean;
        generateMissingIllustrations?: boolean;
        regenerateCover?: boolean;
      };
      summary: string;
    }
  | {
      type: 'export_book';
      bookId?: string;
      titleQuery?: string;
      format?: 'pdf' | 'epub' | 'txt' | 'downloads';
      language?: string;
      summary: string;
    }
  | {
      type: 'share_book';
      bookId?: string;
      titleQuery?: string;
      summary: string;
    }
  | {
      type: 'delete_book';
      bookId?: string;
      titleQuery?: string;
      summary: string;
    };
