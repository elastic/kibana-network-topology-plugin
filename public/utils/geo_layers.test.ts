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
    | ((typeof layers)[number] & {
          minZoom?: number;
          maxZoom?: number;
          sourceDescriptor: unknown;
          style?: unknown;
        })
    | undefined;

describe('buildGeoLayers', () => {
  it('emits links, devices and clusters layers, none limited by zoom', () => {
    const { layers } = buildGeoLayers(devices, [], colors);
    expect(layers.map((l) => l.id)).toEqual([
      GEO_LAYER_IDS.links,
      GEO_LAYER_IDS.devices,
      GEO_LAYER_IDS.clusters,
    ]);
    expect(layers.every((l) => l.minZoom === undefined && l.maxZoom === undefined)).toBe(true);
  });

  it('writes GeoJSON in [lon, lat] order and carries the link status', () => {
    const links: GeoLink[] = [{ id: 'l', source: 'a', target: 'b', status: 'up' }];
    const { layers, unplacedLinkCount } = buildGeoLayers(devices, links, colors);
    expect(unplacedLinkCount).toBe(0);
    expect(featuresOf(layerWith(layers, GEO_LAYER_IDS.devices))[0].geometry.coordinates).toEqual([
      20, 10,
    ]);
    expect(featuresOf(layerWith(layers, GEO_LAYER_IDS.links))[0].properties).toMatchObject({
      status: 'up',
      source: 'A',
      target: 'B',
      count: 1,
    });
  });

  it('drops and counts links whose endpoint has no location', () => {
    const links: GeoLink[] = [
      { id: 'ok', source: 'a', target: 'b', status: 'up' },
      { id: 'bad', source: 'a', target: 'missing', status: 'up' },
    ];
    const { layers, unplacedLinkCount } = buildGeoLayers(devices, links, colors);
    expect(unplacedLinkCount).toBe(1);
    expect(featuresOf(layerWith(layers, GEO_LAYER_IDS.links))).toHaveLength(1);
  });

  it('colours by status using the supplied palette', () => {
    const { layers } = buildGeoLayers(devices, [], colors);
    const style = layerWith(layers, GEO_LAYER_IDS.devices)?.style as unknown as {
      properties: { fillColor: any };
    };
    expect(style.properties.fillColor.options.customColorPalette).toEqual([
      { stop: 'up', color: '#0a0' },
      { stop: 'degraded', color: '#aa0' },
      { stop: 'down', color: '#a00' },
    ]);
  });

  it('flags site-placed devices as approximate and reported ones as exact', () => {
    const { layers } = buildGeoLayers(devices, [], colors);
    const props = featuresOf(layerWith(layers, GEO_LAYER_IDS.devices)).map((f) => [
      f.properties.id,
      f.properties.approximate,
    ]);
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
  const all = [...stack, lone];

  it('draws devices that share a coordinate as one cluster, never as individual markers', () => {
    const { layers } = buildGeoLayers(all, [], colors);
    const [cluster, ...rest] = featuresOf(layerWith(layers, GEO_LAYER_IDS.clusters));
    expect(rest).toHaveLength(0);
    expect(cluster.properties).toMatchObject({
      label: 'HQ',
      memberCount: 3,
      countLabel: '3',
      status: 'down',
      locationSource: 'site',
    });
    expect(cluster.geometry.coordinates).toEqual([-77, 39]);
    expect(JSON.parse(cluster.properties.members).map((m: { id: string }) => m.id)).toEqual([
      's1',
      's2',
      's3',
    ]);
    expect(featuresOf(layerWith(layers, GEO_LAYER_IDS.devices)).map((f) => f.properties.id)).toEqual(
      ['lone']
    );
  });

  it('never moves a device: every marker is at its real or inherited coordinate', () => {
    const { layers } = buildGeoLayers([...stack, at('gps', 'snmp')], [], colors);
    const coordinates = layers.flatMap((l) =>
      featuresOf(l)
        .filter((f) => f.geometry.type === 'Point')
        .map((f) => f.geometry.coordinates.join())
    );
    expect(new Set(coordinates)).toEqual(new Set(['-77,39']));
  });

  it('marks a cluster that mixes sources as mixed, and counts reported members in it', () => {
    const { layers } = buildGeoLayers([...stack, at('gps', 'snmp')], [], colors);
    const [cluster] = featuresOf(layerWith(layers, GEO_LAYER_IDS.clusters));
    expect(cluster.properties).toMatchObject({ memberCount: 4, locationSource: 'mixed' });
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

  it('merges links between the same two locations, keeping the worst status and a count', () => {
    const far = [
      at('f1', 'site', { site: 'Far', lat: 10, lon: 10 }),
      at('f2', 'site', { site: 'Far', lat: 10, lon: 10 }),
    ];
    const links: GeoLink[] = [
      { id: 'x1', source: 's1', target: 'f1', status: 'up' },
      { id: 'x2', source: 'f2', target: 's2', status: 'degraded' }, // reversed direction
    ];
    const { layers } = buildGeoLayers([...stack, ...far], links, colors);
    const features = featuresOf(layerWith(layers, GEO_LAYER_IDS.links));
    expect(features).toHaveLength(1);
    expect(features[0].properties).toMatchObject({
      status: 'degraded',
      count: 2,
      source: 'HQ',
      target: 'Far',
    });
  });

  it('does not draw links inside a cluster, and does not count them as unplaced', () => {
    const links: GeoLink[] = [{ id: 'in', source: 's1', target: 's2', status: 'down' }];
    const { layers, unplacedLinkCount } = buildGeoLayers(stack, links, colors);
    expect(featuresOf(layerWith(layers, GEO_LAYER_IDS.links))).toHaveLength(0);
    expect(unplacedLinkCount).toBe(0);
  });

  it('names a lone device by its label on a link to a cluster', () => {
    const links: GeoLink[] = [{ id: 'x', source: 'lone', target: 's1', status: 'up' }];
    const { layers } = buildGeoLayers(all, links, colors);
    expect(featuresOf(layerWith(layers, GEO_LAYER_IDS.links))[0].properties).toMatchObject({
      source: 'LONE',
      target: 'HQ',
    });
  });
});
