/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useEffect, useRef } from 'react';
import { useReactFlow, useStore } from '@xyflow/react';
import { getFitViewport, type Box } from '../utils/fit_viewport';

interface Options {
  /** Bounding boxes of the laid-out nodes currently being shown. */
  boxes: Box[];
  /**
   * Whether the data behind `boxes` was fetched for the inputs that are current now.
   * False while a refetch is pending after an input change: `boxes` is then the
   * previous graph, and fitting it would leave the new graph under the wrong viewport.
   */
  dataIsCurrent: boolean;
  /**
   * Identifies "which graph is this" — the inputs that change what is laid out. The
   * view is fitted once per distinct key, so a background refresh (same inputs, new
   * data) never moves the operator's pan and zoom.
   */
  fitKey: string;
  /**
   * Treat the first layout as already fitted — for a view opened with a restored
   * viewport (a shared link, a reload) that must not be moved. Later keys still fit.
   */
  skipInitialFit?: boolean;
}

/**
 * Fits the viewport to the whole layout, once per `fitKey`, as soon as the layout
 * for that key is available and the frame has a size.
 *
 * Deliberately keyed on data rather than on a "fit pending" flag. Inputs change
 * before their data arrives, and unrelated state resets (a fresh empty Set, say)
 * can re-derive the *old* layout in between; a flag is consumed by whichever layout
 * renders first, i.e. the wrong one. Requiring `dataIsCurrent` makes that
 * impossible whatever the render order.
 *
 * Returns the frame size, for callers that fit on demand (reset layout).
 */
export const useFitOnLayout = ({
  boxes,
  dataIsCurrent,
  fitKey,
  skipInitialFit = false,
}: Options): { width: number; height: number } => {
  const width = useStore((s) => s.width);
  const height = useStore((s) => s.height);
  const { setViewport } = useReactFlow();
  const fittedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!dataIsCurrent || fittedKeyRef.current === fitKey) return;
    if (skipInitialFit && fittedKeyRef.current === null) {
      fittedKeyRef.current = fitKey;
      return;
    }
    // Null while there are no nodes or the frame has no size yet; re-runs when either changes.
    const viewport = getFitViewport(boxes, { width, height });
    if (!viewport) return;
    fittedKeyRef.current = fitKey;
    void setViewport(viewport);
  }, [boxes, dataIsCurrent, fitKey, skipInitialFit, width, height, setViewport]);

  return { width, height };
};
