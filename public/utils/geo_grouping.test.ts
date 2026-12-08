/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { groupByLocation, locationKey, worstStatus } from './geo_grouping';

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

  it('preserves the order members were given in', () => {
    const groups = groupByLocation([
      { id: 'z', lat: 1, lon: 1 },
      { id: 'a', lat: 1, lon: 1 },
    ]);
    expect([...groups.values()][0].map((i) => i.id)).toEqual(['z', 'a']);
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
