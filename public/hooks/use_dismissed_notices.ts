/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'networkTopology.dismissedNotices';

const readDismissed = (): Set<string> => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []);
  } catch {
    // Storage can be unavailable (private mode) or hold junk — treat as "none dismissed".
    return new Set();
  }
};

const writeDismissed = (ids: Set<string>): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Not persisting is acceptable; the notice just returns next visit.
  }
};

/**
 * Remembers which dismissible notices the operator has closed, across visits.
 * Notices are keyed by a stable id, e.g. 'connections-truncated'.
 */
export const useDismissedNotices = (): {
  isDismissed: (id: string) => boolean;
  dismiss: (id: string) => void;
} => {
  const [dismissed, setDismissed] = useState<Set<string>>(readDismissed);

  // Keeps several open tabs (and several views in this one) in step.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setDismissed(readDismissed());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const dismiss = useCallback((id: string) => {
    setDismissed((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev).add(id);
      writeDismissed(next);
      return next;
    });
  }, []);

  const isDismissed = useCallback((id: string) => dismissed.has(id), [dismissed]);

  return { isDismissed, dismiss };
};
