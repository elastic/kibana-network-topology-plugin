/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback, useEffect } from 'react';
import { useReactFlow, useStore, type OnMove } from '@xyflow/react';
import { isSameViewport, roundViewport, type MapViewport } from '../utils/url_state';

/**
 * Keeps React Flow's pan/zoom and the URL's `viewport` in step, in both directions.
 *
 * Out: pass the returned `onMoveEnd` to `<ReactFlow>`; each settled pan or zoom is
 * written with `replace`, so moving the map never floods the back-button history.
 * In: a viewport that changes from outside (back/forward) is applied to the map. The
 * first value needs no applying — pass it as `defaultViewport` — and the write-back of
 * our own moves is ignored by the closeness check.
 */
export const useViewportUrlSync = (
  viewport: MapViewport | null,
  onViewportChange: (viewport: MapViewport) => void
): { onMoveEnd: OnMove } => {
  const { getViewport, setViewport } = useReactFlow();
  // Not ready until the flow mounts; the views render a spinner before that.
  const isReady = useStore((s) => s.panZoom !== null);

  useEffect(() => {
    if (!isReady || !viewport || isSameViewport(getViewport(), viewport)) return;
    void setViewport(viewport);
  }, [isReady, viewport, getViewport, setViewport]);

  const onMoveEnd = useCallback<OnMove>(
    (_event, next) => onViewportChange(roundViewport(next)),
    [onViewportChange]
  );

  return { onMoveEnd };
};
