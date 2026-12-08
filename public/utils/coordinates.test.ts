/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { parseCoordinatePair, parseLatitude, parseLongitude } from './coordinates';

describe('parseLatitude / parseLongitude', () => {
  it.each(['0', '38.9072', '-77.0369', '+5', '.5', '5.', '90', '-90'])('accepts %s', (text) => {
    expect(parseLatitude(text)).toBe(Number(text));
  });

  it.each(['', ' ', 'abc', '1e1', '38,9', 'N 38', '91', '-90.0001', '--1', '0x10', 'Infinity', 'NaN'])(
    'rejects latitude "%s"',
    (text) => {
      expect(parseLatitude(text)).toBeUndefined();
    }
  );

  it('uses a wider range for longitude', () => {
    expect(parseLongitude('180')).toBe(180);
    expect(parseLongitude('-180')).toBe(-180);
    expect(parseLongitude('181')).toBeUndefined();
    expect(parseLatitude('100')).toBeUndefined();
  });

  it('trims whitespace', () => {
    expect(parseLatitude('  12.5 ')).toBe(12.5);
  });
});

describe('parseCoordinatePair', () => {
  it.each([
    ['38.9072, -77.0369', { lat: 38.9072, lon: -77.0369 }],
    ['38.9072,-77.0369', { lat: 38.9072, lon: -77.0369 }],
    ['38.9072 -77.0369', { lat: 38.9072, lon: -77.0369 }],
    ['38.9072\t-77.0369', { lat: 38.9072, lon: -77.0369 }],
    [' 0 , 0 ', { lat: 0, lon: 0 }],
  ])('reads %j', (text, expected) => {
    expect(parseCoordinatePair(text)).toEqual(expected);
  });

  it.each(['38.9072', '1, 2, 3', 'a, b', '95, 10', '10, 200', ''])('rejects %j', (text) => {
    expect(parseCoordinatePair(text)).toBeUndefined();
  });
});
