/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { getViewportForBounds, type FitViewOptions, type Viewport } from '@xyflow/react';

/**
 * Fit-to-data options shared by every way of fitting the view.
 *
 * `maxZoom` is the important one. React Flow fits by zooming until the nodes fill
 * the frame, capped only by the map's own maxZoom (4), so a small graph — a couple
 * of nodes — would be blown up to several times its natural size. Capping the fit at
 * 100% keeps small graphs at a readable size while large ones still zoom out to fit.
 * The padding leaves room for the toolbar overlaying the left edge.
 */
export const FIT_VIEW_OPTIONS: FitViewOptions = { maxZoom: 1, padding: 0.15 };

/** The minimum zoom the maps allow; fitting never goes below it. */
const FIT_MIN_ZOOM = 0.1;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The viewport that centres every box in a frame of the given size.
 *
 * Computed from layout positions and known node sizes rather than React Flow's
 * `fitView`, which only considers nodes it has measured in the DOM. A node that has
 * not been rendered yet (just replaced by a refetch, or culled off-screen by
 * `onlyRenderVisibleElements`) has no measurement and is silently left out, so the
 * fit lands on whichever nodes happened to be measured — typically the leftmost.
 *
 * Returns null when there is nothing to fit or the frame has no size yet.
 */
export const getFitViewport = (
  boxes: Box[],
  frame: { width: number; height: number },
  { minZoom = FIT_MIN_ZOOM, maxZoom = 1, padding = 0.1 }: FitViewOptions = FIT_VIEW_OPTIONS
): Viewport | null => {
  if (boxes.length === 0 || frame.width <= 0 || frame.height <= 0) return null;

  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));

  return getViewportForBounds(
    { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
    frame.width,
    frame.height,
    minZoom,
    maxZoom,
    padding
  );
};
