// The findings being typed. Changes are saved by themselves, one save at a time.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { updateInspection } from '../../data/api';
import type { Inspection } from '../../data/types';
import { findingsOf, type Finding } from '../../lib/inspection';

export function useFindings(inspection: Inspection) {
  const { userProfile, role } = useAuth();
  const { error } = useNotification();
  const [items, setItems] = useState<Finding[]>(() => findingsOf(inspection));
  const [state, setState] = useState<'saved' | 'saving' | 'failed'>('saved');
  const latest = useRef(items);
  const version = useRef(0);
  const savedVersion = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const row = useRef(inspection);
  row.current = inspection;

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const writing = version.current;
      if (writing === savedVersion.current) return;
      const current = row.current;
      try {
        await updateInspection(current.id, {
          findings: { ...current.findings, items: latest.current },
          // The first finding starts the inspection; an entomologist working on it takes it on
          ...(current.status === 'needs_inspection' ? { status: 'in_progress' as const } : {}),
          ...(!current.inspector_id && role === 'entomologist' ? { inspector_id: userProfile!.id } : {}),
        });
        savedVersion.current = writing;
        if (version.current === writing) setState('saved');
      } catch (e) {
        setState('failed');
        error('Findings not saved', e instanceof Error ? e.message : String(e));
      }
    });
    return queue.current;
  }, [role, userProfile, error]);

  const change = useCallback(
    (next: (old: Finding[]) => Finding[]) => {
      latest.current = next(latest.current);
      version.current++;
      setItems(latest.current);
      setState('saving');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 800);
    },
    [flush]
  );

  // Take changes made elsewhere, but never over something not yet saved
  useEffect(() => {
    if (version.current !== savedVersion.current) return;
    latest.current = findingsOf(inspection);
    setItems(latest.current);
  }, [inspection]);

  // Leaving the page saves what is pending; closing the tab asks first
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => version.current !== savedVersion.current && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      void flushRef.current();
    };
  }, []);

  return { items, change, flush, state, unsaved: () => version.current !== savedVersion.current };
}
