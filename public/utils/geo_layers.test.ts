/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import {
  buildArc,
  buildGeoLayers,
  GEO_LAYER_IDS,
  MAX_CLUSTER_MEMBERS,
  type GeoDevice,
  type GeoLink,
} from './geo_layers';
import { FAN_BANDS, OVERVIEW_MAX_ZOOM } from './geo_fan_out';

const colors = { up: '#0a0', down: '#a00', degraded: '#aa0', unknown: '#888' };

const devices: GeoDevice[] = [
  { id: 'a', label: 'A', type: 'router', status: 'up', lat: 10, lon: 20, locationSource: 'site' },
  { id: 'b', label: 'B', type: 'switch', status: 'down', lat: 30, lon: 40, locationSource: 'snmp' },
];

const featuresOf = (layer: { sourceDescriptor: unknown } | undefined) =>
  (layer?.sourceDescriptor as { __featureCollection: { features: any[] } }).__featureCollection
    .features;

describe('buildArc', () => {
  it('starts and ends exactly on the endpoints', () => {
    const arc = buildArc([20, 10], [40, 30]);
    expect(arc[0]).toEqual([20, 10]);
    expect(arc[arc.length - 1]).toEqual([40, 30]);
  });

  it('bows north regardless of which end is the source', () => {
    const eastbound = buildArc([0, 0], [10, 0], 0.2, 2);
    const westbound = buildArc([10, 0], [0, 0], 0.2, 2);
    expect(eastbound[1][1]).toBeGreaterThan(0);
    expect(westbound[1][1]).toBeCloseTo(eastbound[1][1]);
  });

  it('is straight when bulge is 0', () => {
    const straight = buildArc([0, 0], [10, 0], 0, 2);
    expect(straight[1]).toEqual([5, 0]);
  });
});

const layerWith = (layers: Array<{ id: string }>, id: string) =>
  layers.find((layer) => layer.id === id) as
    | (typeof layers)[number] & { minZoom?: number; maxZoom?: number; sourceDescriptor: unknown }
    | undefined;

describe('buildGeoLayers without shared coordinates', () => {
  it('emits one link layer and one device layer, visible at every zoom', () => {
    const links: GeoLink[] = [{ id: 'l', source: 'a', target: 'b', status: 'up' }];
    const { layers, unplacedLinkCount } = buildGeoLayers(devices, links, colors);

    expect(layers.map((l) => l.id)).toEqual([GEO_LAYER_IDS.links, GEO_LAYER_IDS.devices]);
    expect(layers.every((l) => l.minZoom === undefined && l.maxZoom === undefined)).toBe(true);
    expect(unplacedLinkCount).toBe(0);
    expect(featuresOf(layers[1])[0].geometry.coordinates).toEqual([20, 10]);
    expect(featuresOf(layers[0])[0].properties).toMatchObject({ status: 'up', source: 'A' });
  });

  it('drops and counts links whose endpoint has no location', () => {
    const links: GeoLink[] = [
      { id: 'ok', source: 'a', target: 'b', status: 'up' },
      { id: 'bad', source: 'a', target: 'missing', status: 'up' },
    ];
    const { layers, unplacedLinkCount } = buildGeoLayers(devices, links, colors);
    expect(unplacedLinkCount).toBe(1);
    expect(featuresOf(layers[0])).toHaveLength(1);
  });

  it('colours by status using the supplied palette', () => {
    const { layers } = buildGeoLayers(devices, [], colors);
    const style = layers[1].style as unknown as { properties: { fillColor: any } };
    expect(style.properties.fillColor.options.customColorPalette).toEqual([
      { stop: 'up', color: '#0a0' },
      { stop: 'degraded', color: '#aa0' },
      { stop: 'down', color: '#a00' },
    ]);
  });

  it('flags site-placed devices as approximate and reported ones as exact', () => {
    const { layers } = buildGeoLayers(devices, [], colors);
    const props = featuresOf(layers[1]).map((f) => [f.properties.id, f.properties.approximate]);
    expect(props).toEqual([
      ['a', 'yes'],
      ['b', 'no'],
    ]);
  });
});

describe('buildGeoLayers with shared coordinates', () => {
  const at = (id: string, source: GeoDevice['locationSource'], extra: Partial<GeoDevice> = {}) =>
    ({
      id,
      label: id.toUpperCase(),
      type: 'switch',
      status: 'up',
      site: 'HQ',
      lat: 39,
      lon: -77,
      locationSource: source,
      ...extra,
    } as GeoDevice);
  const lone = at('lone', 'snmp', { lat: 50, lon: 5, site: 'Far' });
  const stack = [at('s1', 'site'), at('s2', 'site'), at('s3', 'site', { status: 'down' })];
  const reported = at('gps', 'snmp'); // same coordinate as the stack, but a real position
  const all = [...stack, reported, lone];

  it('shows clusters only below the fan-out zoom, with a count and the worst status', () => {
    const { layers } = buildGeoLayers(all, [], colors);
    const clusters = layerWith(layers, GEO_LAYER_IDS.clusters);
    expect(clusters?.maxZoom).toBe(OVERVIEW_MAX_ZOOM);
    expect(clusters?.minZoom).toBeUndefined();
    const [cluster] = featuresOf(clusters);
    expect(featuresOf(clusters)).toHaveLength(1);
    expect(cluster.properties).toMatchObject({
      label: 'HQ',
      memberCount: 4,
      countLabel: '4',
      status: 'down',
    });
    expect(JSON.parse(cluster.properties.members).map((m: { id: string }) => m.id)).toEqual([
      's1',
      's2',
      's3',
      'gps',
    ]);
  });

  it('labels a cluster by device count when it spans several sites', () => {
    const mixed = [at('m1', 'site', { site: 'A' }), at('m2', 'site', { site: 'B' })];
    const { layers } = buildGeoLayers(mixed, [], colors);
    expect(featuresOf(layerWith(layers, GEO_LAYER_IDS.clusters))[0].properties.label).toBe(
      '2 devices'
    );
  });

  it('caps the members listed for a cluster but keeps the true count', () => {
    const crowd = Array.from({ length: MAX_CLUSTER_MEMBERS + 10 }, (_, i) => at(`d${i}`, 'site'));
    const { layers } = buildGeoLayers(crowd, [], colors);
    const [cluster] = featuresOf(layerWith(layers, GEO_LAYER_IDS.clusters));
    expect(cluster.properties.memberCount).toBe(MAX_CLUSTER_MEMBERS + 10);
    expect(JSON.parse(cluster.properties.members)).toHaveLength(MAX_CLUSTER_MEMBERS);
  });

  it('keeps ungrouped devices visible at every zoom', () => {
    const { layers } = buildGeoLayers(all, [], colors);
    const singles = layerWith(layers, GEO_LAYER_IDS.devices);
    expect(singles?.minZoom).toBeUndefined();
    expect(singles?.maxZoom).toBeUndefined();
    expect(featuresOf(singles).map((f) => f.properties.id)).toEqual(['lone']);
  });

  it('fans site-placed members out per band, and never moves a device with its own position', () => {
    const { layers } = buildGeoLayers(all, [], colors);
    for (const band of FAN_BANDS) {
      const layer = layerWith(layers, `${GEO_LAYER_IDS.devices}_${band.index}`);
      expect(layer?.minZoom).toBe(band.minZoom);
      expect(layer?.maxZoom).toBe(band.maxZoom);
      const byId = Object.fromEntries(featuresOf(layer).map((f) => [f.properties.id, f]));
      expect(byId.gps.geometry.coordinates).toEqual([-77, 39]);
      expect(byId.gps.properties.displaced).toBe('no');
      const moved = ['s1', 's2', 's3'].map((id) => byId[id].geometry.coordinates.join());
      expect(new Set(moved).size).toBe(3);
      expect(moved).not.toContain('-77,39');
      expect(byId.s1.properties.displaced).toBe('yes');
    }
  });

  it('shrinks the fan-out in degrees as the band zoom increases', () => {
    const { layers } = buildGeoLayers(all, [], colors);
    const spread = (index: number) => {
      const feature = featuresOf(layerWith(layers, `${GEO_LAYER_IDS.devices}_${index}`)).find(
        (f) => f.properties.id === 's1'
      );
      const [lon, lat] = feature.geometry.coordinates;
      return Math.hypot(lon + 77, lat - 39);
    };
    expect(spread(0)).toBeGreaterThan(spread(1));
    expect(spread(1)).toBeGreaterThan(spread(2));
  });

  it('draws leader lines and an anchor dot for each fanned-out group', () => {
    const { layers } = buildGeoLayers(all, [], colors);
    const features = featuresOf(layerWith(layers, `${GEO_LAYER_IDS.leaders}_0`));
    expect(features.filter((f) => f.geometry.type === 'Point')).toHaveLength(1);
    const lines = features.filter((f) => f.geometry.type === 'LineString');
    expect(lines).toHaveLength(3);
    expect(lines.every((f) => f.geometry.coordinates[0].join() === '-77,39')).toBe(true);
  });

  it('merges links between the same two clusters at overview zoom, with the worst status', () => {
    const far = [at('f1', 'site', { site: 'Far', lat: 10, lon: 10 }), at('f2', 'site', { site: 'Far', lat: 10, lon: 10 })];
    const links: GeoLink[] = [
      { id: 'x1', source: 's1', target: 'f1', status: 'up' },
      { id: 'x2', source: 's2', target: 'f2', status: 'degraded' },
      { id: 'x3', source: 's1', target: 's2', status: 'down' }, // inside one cluster
    ];
    const { layers } = buildGeoLayers([...stack, ...far], links, colors);

    const overview = layerWith(layers, GEO_LAYER_IDS.linksOverview);
    expect(overview?.maxZoom).toBe(OVERVIEW_MAX_ZOOM);
    const features = featuresOf(overview);
    expect(features).toHaveLength(1);
    expect(features[0].properties).toMatchObject({ status: 'degraded', count: 2 });
  });

  it('draws every link in the detail bands, including those inside one cluster', () => {
    const links: GeoLink[] = [{ id: 'x3', source: 's1', target: 's2', status: 'down' }];
    const { layers } = buildGeoLayers(stack, links, colors);
    for (const band of FAN_BANDS) {
      const detail = layerWith(layers, `${GEO_LAYER_IDS.links}_${band.index}`);
      expect(detail?.minZoom).toBe(band.minZoom);
      expect(featuresOf(detail)).toHaveLength(1);
    }
  });

  it('skips a detail link whose two ends share a position', () => {
    const links: GeoLink[] = [{ id: 'g', source: 'gps', target: 'lone', status: 'up' }];
    const colocated = [reported, at('gps2', 'snmp')];
    const same: GeoLink[] = [{ id: 'g2', source: 'gps', target: 'gps2', status: 'up' }];
    const { layers } = buildGeoLayers([...colocated, lone], [...links, ...same], colors);
    const detail = layerWith(layers, `${GEO_LAYER_IDS.links}_0`);
    expect(featuresOf(detail).map((f) => f.properties.id)).toEqual(['g']);
  });
});
