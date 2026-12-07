/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import {
  FAN_BANDS,
  FAN_START_ZOOM,
  groupByLocation,
  locationKey,
  offsetPosition,
  OVERVIEW_MAX_ZOOM,
  ringOffsetsPx,
  worstStatus,
} from './geo_fan_out';

describe('groupByLocation', () => {
  it('groups points that agree to about a metre and keeps the rest apart', () => {
    const groups = groupByLocation([
      { id: 'a', lat: 39.0438, lon: -77.4874 },
      { id: 'b', lat: 39.0438, lon: -77.4874 },
      { id: 'c', lat: 39.0438001, lon: -77.4874001 },
      { id: 'd', lat: 39.05, lon: -77.4874 },
    ]);
    expect([...groups.values()].map((g) => g.map((i) => i.id))).toEqual([['a', 'b', 'c'], ['d']]);
    expect(locationKey({ lat: 1, lon: 2 })).toBe('1.00000,2.00000');
  });
});

describe('ringOffsetsPx', () => {
  it('fills 6 on the first ring and 12 on the second, all distinct', () => {
    const offsets = ringOffsetsPx(18);
    const radii = offsets.map(({ x, y }) => Math.round(Math.hypot(x, y)));
    expect(radii.slice(0, 6).every((r) => r === radii[0])).toBe(true);
    expect(new Set(radii.slice(6, 18)).size).toBe(1);
    expect(radii[6]).toBe(radii[0] * 2);
    const unique = new Set(offsets.map(({ x, y }) => `${x.toFixed(3)},${y.toFixed(3)}`));
    expect(unique.size).toBe(18);
  });

  it('returns exactly the number asked for, and nothing for zero', () => {
    expect(ringOffsetsPx(0)).toEqual([]);
    expect(ringOffsetsPx(13)).toHaveLength(13);
  });

  it('keeps neighbours on a ring at least a marker apart', () => {
    const offsets = ringOffsetsPx(6);
    for (let i = 0; i < offsets.length; i++) {
      const next = offsets[(i + 1) % offsets.length];
      expect(Math.hypot(offsets[i].x - next.x, offsets[i].y - next.y)).toBeGreaterThan(30);
    }
  });
});

describe('offsetPosition', () => {
  it('converts pixels to degrees for the zoom, using 512px world tiles', () => {
    const [lon] = offsetPosition({ lat: 0, lon: 0 }, { x: 512, y: 0 }, 0);
    expect(lon).toBeCloseTo(360);
    const [zoomedLon] = offsetPosition({ lat: 0, lon: 0 }, { x: 512, y: 0 }, 1);
    expect(zoomedLon).toBeCloseTo(180);
  });

  it('shrinks the latitude step with cos(lat) so rings stay round at high latitude', () => {
    const [, equator] = offsetPosition({ lat: 0, lon: 0 }, { x: 0, y: 100 }, 8);
    const [, sixty] = offsetPosition({ lat: 60, lon: 0 }, { x: 0, y: 100 }, 8);
    expect(sixty - 60).toBeCloseTo(equator * 0.5, 6);
  });
});

describe('zoom bands', () => {
  it('start where the overview stops, never overlap, and have no gap larger than the epsilon', () => {
    expect(OVERVIEW_MAX_ZOOM).toBe(FAN_START_ZOOM);
    expect(FAN_BANDS[0].minZoom).toBeGreaterThan(OVERVIEW_MAX_ZOOM);
    expect(FAN_BANDS[0].minZoom - OVERVIEW_MAX_ZOOM).toBeLessThan(0.05);
    for (let i = 1; i < FAN_BANDS.length; i++) {
      expect(FAN_BANDS[i].minZoom).toBeGreaterThan(FAN_BANDS[i - 1].maxZoom);
      expect(FAN_BANDS[i].minZoom - FAN_BANDS[i - 1].maxZoom).toBeLessThan(0.05);
    }
  });

  it('size offsets for the middle of each band', () => {
    for (const band of FAN_BANDS) {
      expect(band.referenceZoom).toBeGreaterThan(band.minZoom);
      expect(band.referenceZoom).toBeLessThan(band.maxZoom);
    }
  });
});

describe('worstStatus', () => {
  it('ranks down above degraded above unknown above up', () => {
    expect(worstStatus(['up', 'degraded', 'up'])).toBe('degraded');
    expect(worstStatus(['up', 'down', 'degraded'])).toBe('down');
    expect(worstStatus(['up', 'unknown'])).toBe('unknown');
    expect(worstStatus(['up'])).toBe('up');
  });
});
