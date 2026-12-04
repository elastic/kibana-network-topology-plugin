/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';

interface HighlightStore {
  get: () => string | null;
  set: (nodeId: string | null) => void;
  subscribe: (listener: () => void) => () => void;
}

const createHighlightStore = (): HighlightStore => {
  let highlighted: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => highlighted,
    set: (nodeId) => {
      if (nodeId === highlighted) return;
      highlighted = nodeId;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

const isIncident = (highlighted: string | null, source: string, target: string): boolean =>
  highlighted !== null && (highlighted === source || highlighted === target);

const HighlightContext = createContext<HighlightStore | null>(null);

/**
 * Holds the hovered node id outside React state. Hovering a node must light up its
 * edges without re-rendering every node and edge in the map, so subscribers select
 * a boolean (see `useIsIncidentToHighlighted`) and only re-render when it flips.
 */
export const HighlightedNodeProvider: React.FC<PropsWithChildren> = ({ children }) => {
  const store = useMemo(createHighlightStore, []);
  return <HighlightContext.Provider value={store}>{children}</HighlightContext.Provider>;
};

const useHighlightStore = (): HighlightStore => {
  const store = useContext(HighlightContext);
  if (!store) throw new Error('HighlightedNodeProvider is missing from the tree');
  return store;
};

/** Returns a stable setter for the hovered node id (null clears it). */
export const useSetHighlightedNode = (): ((nodeId: string | null) => void) => {
  const { set } = useHighlightStore();
  return set;
};

/**
 * True while the hovered node is either end of the given edge.
 *
 * Hand-rolled subscription rather than `useSyncExternalStore`: Kibana 8.x ships
 * React 17, where that hook does not exist (its @types/react is 18, so the type
 * check cannot catch a use of it). The state is a boolean, so a hover change only
 * re-renders the edges whose endpoint it touches.
 */
export const useIsIncidentToHighlighted = (source: string, target: string): boolean => {
  const { get, subscribe } = useHighlightStore();
  const [incident, setIncident] = useState(() => isIncident(get(), source, target));

  useEffect(() => {
    const sync = () => setIncident(isIncident(get(), source, target));
    // Catches a change that landed between the first render and this subscription.
    sync();
    return subscribe(sync);
  }, [get, subscribe, source, target]);

  return incident;
};
