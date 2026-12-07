/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isEqual } from 'lodash';
import type { IKbnUrlStateStorage } from '@kbn/kibana-utils-plugin/public';

type Raw = Record<string, unknown>;

/**
 * A URL storage plus the writes it has accepted but not yet flushed. The storage
 * batches writes, so without this a second writer in the same tick would read the
 * URL as it was before the first and silently undo it.
 */
interface UrlStateStore {
  storage: IKbnUrlStateStorage;
  read: (key: string) => Raw;
  write: (key: string, value: Raw | null, replace: boolean) => void;
}

const UrlStateContext = createContext<UrlStateStore | null>(null);

const asRaw = (value: unknown): Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Raw) : {};

export const UrlStateProvider: React.FC<{
  storage: IKbnUrlStateStorage;
  children: React.ReactNode;
}> = ({ storage, children }) => {
  const store = useMemo<UrlStateStore>(() => {
    const pending = new Map<string, Raw | null>();
    return {
      storage,
      read: (key) => asRaw(pending.has(key) ? pending.get(key) : storage.get(key)),
      write: (key, value, replace) => {
        pending.set(key, value);
        void storage.set(key, value, { replace }).then(() => pending.delete(key));
      },
    };
  }, [storage]);
  return <UrlStateContext.Provider value={store}>{children}</UrlStateContext.Provider>;
};

const useUrlStateStore = (): UrlStateStore => {
  const store = useContext(UrlStateContext);
  if (!store) throw new Error('useUrlState must be used inside <UrlStateProvider>');
  return store;
};

export interface UrlStateUpdateOptions {
  /** Overwrite the current history entry instead of adding one (pan/zoom, typing, tidy-ups). */
  replace?: boolean;
  /** Drop every key under this URL key that the patch does not name — a context change. */
  reset?: boolean;
}

/**
 * Binds a typed slice of one URL key (`_g`, `_a`) to React state.
 *
 * The URL is the source of truth: writes go to it, and a change that arrives from
 * outside (back/forward, a pasted link) flows back in. Local state is updated
 * immediately so controlled inputs never wait on the address bar. Several slices can
 * share a key; each only reads and writes the fields it knows about.
 *
 * Values equal to their default are left out of the URL, keeping links short.
 * `sanitize` must be a stable (module-level) function.
 */
export const useUrlState = <T extends object>(
  key: string,
  sanitize: (raw: unknown) => T
): readonly [T, (patch: Partial<T>, options?: UrlStateUpdateOptions) => void] => {
  const store = useUrlStateStore();
  const [state, setState] = useState<T>(() => sanitize(store.read(key)));
  const latest = useRef(state);

  useEffect(() => {
    const subscription = store.storage.change$(key).subscribe((raw) => {
      const next = sanitize(raw);
      if (isEqual(next, latest.current)) return;
      latest.current = next;
      setState(next);
    });
    return () => subscription.unsubscribe();
  }, [store, key, sanitize]);

  const update = useCallback(
    (patch: Partial<T>, { replace = false, reset = false }: UrlStateUpdateOptions = {}) => {
      const changed = (Object.keys(patch) as Array<keyof T>).some(
        (k) => !isEqual(patch[k], latest.current[k])
      );
      if (!changed && !reset) return;

      const next = { ...latest.current, ...patch };
      latest.current = next;
      setState(next);

      // Merge into the raw object so other slices' keys survive, and strip defaults.
      const defaults = sanitize(undefined) as Raw;
      const raw = reset ? {} : { ...store.read(key) };
      for (const [field, value] of Object.entries(next as Raw)) {
        if (value === undefined || isEqual(value, defaults[field])) delete raw[field];
        else raw[field] = value;
      }
      store.write(key, Object.keys(raw).length > 0 ? raw : null, replace);
    },
    [store, key, sanitize]
  );

  return [state, update] as const;
};
