/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { LOCATIONS_LIMITS } from '../../common';
import { locationsToCsv, parseLocationsCsv } from './locations_csv';

describe('parseLocationsCsv', () => {
  it('reads three columns as sites and four as kind, name, lat, lon', () => {
    const { entries, issues } = parseLocationsCsv('HQ,39.04,-77.48\ndevice,hq-fw-01,39.05,-77.49');
    expect(issues).toEqual([]);
    expect(entries).toEqual([
      { kind: 'site', name: 'HQ', lat: 39.04, lon: -77.48 },
      { kind: 'device', name: 'hq-fw-01', lat: 39.05, lon: -77.49 },
    ]);
  });

  it('uses a header to find columns in any order, with common aliases', () => {
    const { entries, issues } = parseLocationsCsv('Longitude,Site,Latitude\n-77.48,HQ,39.04');
    expect(issues).toEqual([]);
    expect(entries).toEqual([{ kind: 'site', name: 'HQ', lat: 39.04, lon: -77.48 }]);
  });

  it('does not mistake a first data row for a header', () => {
    // "1,2,3" is a site named "1": a numeric cell means this is data, not column names.
    const { entries } = parseLocationsCsv('1,2,3\nHQ,4,5');
    expect(entries.map((e) => e.name)).toEqual(['1', 'HQ']);
  });

  it('handles quotes, embedded commas and quotes, CRLF line endings and a BOM', () => {
    const text = '﻿name,lat,lon\r\n"Fort ""A"", North",10,20\r\n"Two\nLines",30,40\r\n';
    const { entries, issues } = parseLocationsCsv(text);
    expect(issues).toEqual([]);
    expect(entries.map((e) => e.name)).toEqual(['Fort "A", North', 'Two\nLines']);
  });

  it('accepts a tab-separated paste from a spreadsheet', () => {
    const { entries } = parseLocationsCsv('site\tlat\tlon\nHQ\t39.04\t-77.48');
    expect(entries).toEqual([{ kind: 'site', name: 'HQ', lat: 39.04, lon: -77.48 }]);
  });

  it('skips blank lines and reports bad rows with their line numbers', () => {
    const { entries, issues } = parseLocationsCsv(
      ['name,lat,lon', 'ok,1,2', '', 'badlat,95,2', 'badlon,1,200', ',1,2', 'x,y,z', 'only,two'].join(
        '\n'
      )
    );
    expect(entries.map((e) => e.name)).toEqual(['ok']);
    expect(issues.map((i) => i.line)).toEqual([4, 5, 6, 7, 8]);
    expect(issues[0].message).toMatch(/Latitude/);
    expect(issues[1].message).toMatch(/Longitude/);
    expect(issues[2].message).toMatch(/Name is empty/);
  });

  it('rejects an unknown kind', () => {
    const { entries, issues } = parseLocationsCsv('router,hq,1,2');
    expect(entries).toEqual([]);
    expect(issues[0].message).toMatch(/Kind must be/);
  });

  it('lets the last row win for a repeated kind and name, and counts the repeats', () => {
    const { entries, duplicateCount } = parseLocationsCsv('HQ,1,1\nB,2,2\nHQ,3,3');
    expect(duplicateCount).toBe(1);
    expect(entries.find((e) => e.name === 'HQ')).toMatchObject({ lat: 3, lon: 3 });
    expect(entries).toHaveLength(2);
  });

  it('treats the same name as different entries for a site and a device', () => {
    const { entries } = parseLocationsCsv('site,x,1,1\ndevice,x,2,2');
    expect(entries).toHaveLength(2);
  });

  it('keeps (0, 0) and ignores empty input', () => {
    expect(parseLocationsCsv('Null Island,0,0').entries).toHaveLength(1);
    expect(parseLocationsCsv('')).toEqual({ entries: [], issues: [], duplicateCount: 0 });
    expect(parseLocationsCsv('\n\n  \n').entries).toEqual([]);
  });

  it('imports no more than the API accepts and says how many were left out', () => {
    const max = LOCATIONS_LIMITS.maxEntriesPerWrite;
    const text = Array.from({ length: max + 3 }, (_, i) => `s${i},1,1`).join('\n');
    const { entries, issues } = parseLocationsCsv(text);
    expect(entries).toHaveLength(max);
    expect(issues).toEqual([{ line: 0, message: expect.stringContaining('3 more were ignored') }]);
  });
});

describe('locationsToCsv', () => {
  it('round-trips through the parser, including awkward names', () => {
    const entries = [
      { kind: 'site' as const, name: 'Fort "A", North', lat: 1.5, lon: -2.25 },
      { kind: 'device' as const, name: 'plain', lat: 0, lon: 0 },
      { kind: 'site' as const, name: 'Two\nLines', lat: -90, lon: 180 },
    ];
    expect(parseLocationsCsv(locationsToCsv(entries)).entries).toEqual(entries);
  });

  it('defuses names a spreadsheet would run as formulas, and the parser undoes it', () => {
    const entries = [
      { kind: 'site' as const, name: '=HYPERLINK("http://x")', lat: 1, lon: 2 },
      { kind: 'site' as const, name: '@SUM(A1)', lat: 1, lon: 2 },
      { kind: 'site' as const, name: '-cmd', lat: 1, lon: 2 },
    ];
    const csv = locationsToCsv(entries);
    for (const line of csv.split('\n').slice(1, 4)) {
      expect(line.split(',')[1].replace(/^"/, '')).toMatch(/^'/);
    }
    expect(parseLocationsCsv(csv).entries).toEqual(entries);
  });

  it('writes a header row', () => {
    expect(locationsToCsv([]).split('\n')[0]).toBe('kind,name,lat,lon');
  });
});
