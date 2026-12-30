// Connection status. Lists are kept for reading offline (src/data/liveTable.ts); saving needs internet.
import React, { createContext, useContext, useState, useEffect } from 'react';
import { useNotification } from './NotificationContext';

const SyncContext = createContext<{ isOnline: boolean } | undefined>(undefined);

export const SyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const { success, warning } = useNotification();

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      success('Back online', 'You can save again.');
    };
    const handleOffline = () => {
      setIsOnline(false);
      warning('No internet', 'You can read saved lists, but changes cannot be saved until you reconnect.');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [success, warning]);

  return <SyncContext.Provider value={{ isOnline }}>{children}</SyncContext.Provider>;
};

export const useSync = () => {
  const context = useContext(SyncContext);
  if (!context) throw new Error('useSync must be used within a SyncProvider');
  return context;
};
