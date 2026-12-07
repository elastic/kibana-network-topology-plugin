/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { parseGeoPoint } from './geo';

describe('parseGeoPoint', () => {
  it.each([
    ['object', { lat: 38.9, lon: -77.04 }],
    ['object with numeric strings', { lat: '38.9', lon: '-77.04' }],
    ['"lat,lon" string', '38.9,-77.04'],
    ['[lon, lat] array', [-77.04, 38.9]],
    ['WKT', 'POINT (-77.04 38.9)'],
  ])('reads %s', (_label, raw) => {
    expect(parseGeoPoint(raw)).toEqual({ lat: 38.9, lon: -77.04 });
  });

  it('keeps (0, 0) rather than treating it as missing', () => {
    expect(parseGeoPoint({ lat: 0, lon: 0 })).toEqual({ lat: 0, lon: 0 });
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['out-of-range latitude', { lat: 91, lon: 0 }],
    ['out-of-range longitude', '0,181'],
    ['non-numeric', { lat: 'north', lon: 'west' }],
    ['geohash', 'drm3btev3e86'],
    ['short array', [1]],
    ['empty string', ''],
  ])('rejects %s', (_label, raw) => {
    expect(parseGeoPoint(raw)).toBeUndefined();
  });
});
