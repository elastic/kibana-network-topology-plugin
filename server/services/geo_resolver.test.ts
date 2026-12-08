/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { LocationEntry, TopologyLink, TopologyNode } from '../../common';
import { resolveGeo } from './geo_resolver';

const node = (id: string, extra: Partial<TopologyNode> = {}): TopologyNode => ({
  id,
  label: id,
  ip: '10.0.0.1',
  type: 'router',
  status: 'up',
  ...extra,
});

const link = (source: string, target: string): TopologyLink => ({
  id: `${source}-${target}`,
  source,
  target,
  status: 'up',
  method: 'lldp',
});

const siteHq: LocationEntry = { kind: 'site', name: 'HQ', lat: 1, lon: 2 };

describe('resolveGeo', () => {
  it('prefers a device override over SNMP location over site location', () => {
    const nodes = [
      node('overridden', { site: 'HQ', location: { lat: 5, lon: 6 } }),
      node('reported', { site: 'HQ', location: { lat: 5, lon: 6 } }),
      node('inherits', { site: 'HQ' }),
    ];
    const stored: LocationEntry[] = [
      siteHq,
      { kind: 'device', name: 'overridden', lat: 9, lon: 9 },
    ];

    const { devices } = resolveGeo({ nodes, links: [] }, stored);
    const byId = Object.fromEntries(devices.map((d) => [d.id, d]));

    expect(byId.overridden).toMatchObject({ lat: 9, lon: 9, locationSource: 'device' });
    expect(byId.reported).toMatchObject({ lat: 5, lon: 6, locationSource: 'snmp' });
    expect(byId.inherits).toMatchObject({ lat: 1, lon: 2, locationSource: 'site' });
  });

  it('places a device at (0, 0) rather than treating it as unplaced', () => {
    const { devices, unplaced } = resolveGeo(
      { nodes: [node('null-island', { location: { lat: 0, lon: 0 } })], links: [] },
      []
    );
    expect(devices).toHaveLength(1);
    expect(unplaced).toHaveLength(0);
  });

  it('reports polled devices with no location, and ignores unmanaged ones', () => {
    const nodes = [
      node('lost', { site: 'Nowhere' }),
      node('discovered', { managed: false }),
    ];
    const { devices, unplaced } = resolveGeo({ nodes, links: [] }, [siteHq]);
    expect(devices).toEqual([]);
    expect(unplaced).toEqual([{ id: 'lost', label: 'lost', site: 'Nowhere' }]);
  });

  it('keeps only links with both ends placed and counts the rest', () => {
    const nodes = [node('a', { site: 'HQ' }), node('b', { site: 'HQ' }), node('c')];
    const links = [link('a', 'b'), link('a', 'c'), link('a', 'unmanaged-ip')];
    const result = resolveGeo({ nodes, links }, [siteHq]);
    expect(result.links.map((l) => l.id)).toEqual(['a-b']);
    expect(result.unplacedLinkCount).toBe(2);
  });
});
