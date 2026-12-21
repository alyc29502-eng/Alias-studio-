import React from 'react';
import { Home, BookMarked, Plus, Compass, User, Calculator, MessageSquare } from 'lucide-react';
import { useAppSettings } from '../context/AppSettingsContext';

export type TabType = 'home' | 'library' | 'exercises' | 'chat' | 'explore' | 'profile' | 'settings' | 'stores';

interface NavigationProps {
  currentTab: TabType;
  onSelectTab: (tab: TabType) => void;
  onCreateNew: () => void;
}

export const Navigation: React.FC<NavigationProps> = ({
  currentTab,
  onSelectTab,
  onCreateNew,
}) => {
  const { t } = useAppSettings();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur-xl border-t border-slate-800/80 px-1 sm:px-4 py-2">
      <div className="max-w-xl mx-auto flex items-center justify-between gap-0.5 relative">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 px-0.5 sm:px-2 py-1 transition-colors whitespace-nowrap ${
            currentTab === 'home' ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Home className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0" />
          <span className="text-[9px] min-[375px]:text-[10px] sm:text-[11px] font-medium truncate max-w-full">
            {t('nav.home')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('library')}
          className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 px-0.5 sm:px-2 py-1 transition-colors whitespace-nowrap ${
            currentTab === 'library' ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <BookMarked className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0" />
          <span className="text-[9px] min-[375px]:text-[10px] sm:text-[11px] font-medium sm:hidden truncate max-w-full">
            {t('nav.libraryShort')}
          </span>
          <span className="text-[11px] font-medium hidden sm:inline">{t('nav.library')}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('exercises')}
          className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 px-0.5 sm:px-2 py-1 transition-colors whitespace-nowrap ${
            currentTab === 'exercises' ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Calculator className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0" />
          <span className="text-[9px] min-[375px]:text-[10px] sm:text-[11px] font-medium sm:hidden truncate max-w-full">
            {t('nav.exercisesShort')}
          </span>
          <span className="text-[11px] font-medium hidden sm:inline">{t('nav.exercises')}</span>
        </button>

        <div className="relative -top-3.5 sm:-top-4 shrink-0 px-0.5">
          <button
            type="button"
            onClick={onCreateNew}
            className="w-9 h-9 min-[375px]:w-11 min-[375px]:h-11 sm:w-12 sm:h-12 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white shadow-xl shadow-indigo-600/40 flex items-center justify-center border-4 border-slate-950 transition-colors"
            title={t('nav.createNew')}
          >
            <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('chat')}
          className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 px-0.5 sm:px-2 py-1 transition-colors whitespace-nowrap ${
            currentTab === 'chat' ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MessageSquare className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0" />
          <span className="text-[9px] min-[375px]:text-[10px] sm:text-[11px] font-medium sm:hidden truncate max-w-full">
            {t('nav.chatShort')}
          </span>
          <span className="text-[11px] font-medium hidden sm:inline">{t('nav.chat')}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('explore')}
          className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 px-0.5 sm:px-2 py-1 transition-colors whitespace-nowrap ${
            currentTab === 'explore' ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Compass className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0" />
          <span className="text-[9px] min-[375px]:text-[10px] sm:text-[11px] font-medium truncate max-w-full">
            {t('nav.explore')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('profile')}
          className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 px-0.5 sm:px-2 py-1 transition-colors whitespace-nowrap ${
            currentTab === 'profile' || currentTab === 'settings' || currentTab === 'stores'
              ? 'text-indigo-400'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <User className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0" />
          <span className="text-[9px] min-[375px]:text-[10px] sm:text-[11px] font-medium truncate max-w-full">
            {t('nav.profile')}
          </span>
        </button>
      </div>
    </nav>
  );
};
