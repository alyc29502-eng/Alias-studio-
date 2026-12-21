import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-4 right-4 sm:right-auto max-w-[calc(100vw-2rem)] z-50 flex items-center gap-2 rounded-xl bg-amber-950/95 border border-amber-500/40 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-xl backdrop-blur-md">
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span className="min-w-0 break-words leading-snug">Mode hors ligne · Lecture de vos e-books enregistrés disponible</span>
    </div>
  );
};
