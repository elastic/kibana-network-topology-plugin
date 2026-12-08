/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { LocationEntry } from '../../common';
import { buildLocationRows } from './location_rows';

const site = (name: string, lat = 1, lon = 2): LocationEntry => ({ kind: 'site', name, lat, lon });

describe('buildLocationRows', () => {
  it('lists observed sites that have no coordinates as unmapped, ahead of mapped ones', () => {
    const rows = buildLocationRows(
      [site('HQ'), { kind: 'device', name: 'hq-fw-01', lat: 3, lon: 4 }],
      [
        { site: 'HQ', deviceCount: 14 },
        { site: 'Field', deviceCount: 3 },
      ]
    );
    expect(rows.map((r) => [r.id, r.status, r.deviceCount])).toEqual([
      ['site:Field', 'unmapped', 3],
      ['site:HQ', 'mapped', 14],
      ['device:hq-fw-01', 'mapped', undefined],
    ]);
  });

  it('keeps stored sites that were not seen in the time range, without a device count', () => {
    const [row] = buildLocationRows([site('Old')], []);
    expect(row).toMatchObject({ id: 'site:Old', status: 'mapped', deviceCount: undefined });
  });

  it('does not treat a device override as mapping a site of the same name', () => {
    const rows = buildLocationRows(
      [{ kind: 'device', name: 'HQ', lat: 1, lon: 1 }],
      [{ site: 'HQ', deviceCount: 2 }]
    );
    expect(rows.map((r) => r.id).sort()).toEqual(['device:HQ', 'site:HQ']);
  });

  it('sorts by name within each group', () => {
    const rows = buildLocationRows([site('b'), site('a')], [{ site: 'z', deviceCount: 1 }, { site: 'y', deviceCount: 1 }]);
    expect(rows.map((r) => r.name)).toEqual(['y', 'z', 'a', 'b']);
  });
});
