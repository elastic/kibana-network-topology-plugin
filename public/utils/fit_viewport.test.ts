/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { FIT_VIEW_OPTIONS, getFitViewport, type Box } from './fit_viewport';

const frame = { width: 1000, height: 500 };

/** Where a point in flow space lands on screen under a viewport. */
const toScreen = (viewport: { x: number; y: number; zoom: number }, x: number, y: number) => ({
  x: viewport.x + x * viewport.zoom,
  y: viewport.y + y * viewport.zoom,
});

const centreOf = (boxes: Box[]) => {
  const minX = Math.min(...boxes.map((b) => b.x));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
};

describe('getFitViewport', () => {
  it('returns null when there is nothing to fit', () => {
    expect(getFitViewport([], frame)).toBeNull();
  });

  it('returns null until the frame has a size', () => {
    const boxes: Box[] = [{ x: 0, y: 0, width: 100, height: 100 }];

    expect(getFitViewport(boxes, { width: 0, height: 500 })).toBeNull();
    expect(getFitViewport(boxes, { width: 1000, height: 0 })).toBeNull();
  });

  it('does not magnify a small graph past 100%', () => {
    const viewport = getFitViewport([{ x: 0, y: 0, width: 100, height: 100 }], frame)!;

    expect(viewport.zoom).toBe(FIT_VIEW_OPTIONS.maxZoom);
  });

  it('centres a small graph in the frame', () => {
    const boxes: Box[] = [{ x: 0, y: 0, width: 100, height: 100 }];
    const viewport = getFitViewport(boxes, frame)!;

    const centre = toScreen(viewport, 50, 50);
    expect(centre.x).toBeCloseTo(frame.width / 2);
    expect(centre.y).toBeCloseTo(frame.height / 2);
  });

  it('zooms out to fit a graph wider than the frame', () => {
    const boxes: Box[] = [
      { x: 40, y: 40, width: 120, height: 92 },
      { x: 1640, y: 40, width: 120, height: 92 },
    ];
    const viewport = getFitViewport(boxes, frame)!;

    expect(viewport.zoom).toBeLessThan(1);
    // Both extremes are on screen, inside the frame.
    expect(toScreen(viewport, 40, 40).x).toBeGreaterThanOrEqual(0);
    expect(toScreen(viewport, 1760, 40).x).toBeLessThanOrEqual(frame.width);
  });

  // The regression: fitting only the leftmost nodes (the ones React Flow had measured)
  // centres the view on them. The fit must be centred on the whole layout.
  it('centres on the whole layout, not on the leftmost nodes', () => {
    const boxes: Box[] = [40, 200, 360, 520, 680, 840, 1000, 1160, 1320, 1480, 1640].map((x) => ({
      x,
      y: 40,
      width: 120,
      height: 92,
    }));
    const viewport = getFitViewport(boxes, frame)!;

    const whole = centreOf(boxes);
    const onScreen = toScreen(viewport, whole.x, whole.y);
    expect(onScreen.x).toBeCloseTo(frame.width / 2);
    expect(onScreen.y).toBeCloseTo(frame.height / 2);

    // Fitting just the leftmost nodes would put the whole layout's centre far off-screen.
    const leftOnly = getFitViewport(boxes.slice(0, 3), frame)!;
    expect(toScreen(leftOnly, whole.x, whole.y).x).not.toBeCloseTo(frame.width / 2, -1);
  });

  it('never zooms out past the minimum', () => {
    const viewport = getFitViewport([{ x: 0, y: 0, width: 1_000_000, height: 100 }], frame)!;

    expect(viewport.zoom).toBeGreaterThanOrEqual(0.1);
  });
});
