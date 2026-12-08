/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import type { LayerDescriptor } from '@kbn/maps-plugin/common';
import type { DeviceStatus, GeoDevice, GeoLink } from '../../common';
import { groupByLocation, worstStatus } from './geo_grouping';

export type { GeoDevice, GeoLink };

export type StatusColors = Readonly<Record<DeviceStatus, string>>;

export interface GeoLayers {
  layers: LayerDescriptor[];
  /** Links dropped because at least one endpoint has no location. */
  unplacedLinkCount: number;
}

/** Layer ids; the tooltip uses them to tell a cluster from a device from a link. */
export const GEO_LAYER_IDS = {
  links: 'network_topology_geo_links',
  devices: 'network_topology_geo_devices',
  clusters: 'network_topology_geo_clusters',
} as const;

/** Members listed in a cluster's tooltip; the rest are summarised as a count. */
export const MAX_CLUSTER_MEMBERS = 50;

export interface ClusterMember {
  id: string;
  label: string;
  type: GeoDevice['type'];
  status: DeviceStatus;
}

const ARC_SEGMENTS = 24;
/** Arc height as a fraction of the chord length; 0 draws a straight line. */
const ARC_BULGE = 0.18;

/**
 * Samples a quadratic Bezier in [lon, lat] space, bowed toward the north so every arc
 * reads as a frown regardless of which end is the link's source. This is a cosmetic
 * arc, not a geodesic, and does not handle the antimeridian.
 */
export const buildArc = (
  from: readonly [number, number],
  to: readonly [number, number],
  bulge: number = ARC_BULGE,
  segments: number = ARC_SEGMENTS
): Array<[number, number]> => {
  const [x0, y0] = from;
  const [x1, y1] = to;
  // The control point is computed from the west-to-east ordering of the endpoints, so
  // the bow side depends on geography and not on the order the link lists them in.
  const isWestToEast = x0 < x1 || (x0 === x1 && y0 <= y1);
  const [westX, westY, eastX, eastY] = isWestToEast ? [x0, y0, x1, y1] : [x1, y1, x0, y0];
  const controlX = (westX + eastX) / 2 - (eastY - westY) * bulge;
  const controlY = (westY + eastY) / 2 + (eastX - westX) * bulge;
  return Array.from({ length: segments + 1 }, (_, i) => {
    const t = i / segments;
    const u = 1 - t;
    return [
      u * u * x0 + 2 * u * t * controlX + t * t * x1,
      u * u * y0 + 2 * u * t * controlY + t * t * y1,
    ];
  });
};

const categoricalColor = (field: string, colors: StatusColors) => ({
  type: 'DYNAMIC',
  options: {
    type: 'CATEGORICAL',
    field: { name: field, origin: 'source' },
    useCustomColorPalette: true,
    customColorPalette: [
      { stop: 'up', color: colors.up },
      { stop: 'degraded', color: colors.degraded },
      { stop: 'down', color: colors.down },
    ],
    otherCategoryColor: colors.unknown,
    fieldMetaOptions: { isEnabled: false },
  },
});

const staticColor = (color: string) => ({ type: 'STATIC', options: { color } });
const staticSize = (size: number) => ({ type: 'STATIC', options: { size } });
const dynamicLabel = (field: string) => ({
  type: 'DYNAMIC',
  options: { field: { name: field, origin: 'source' } },
});

const geoJsonLayer = (
  id: string,
  label: string,
  features: Feature[],
  fieldNames: string[],
  styleProperties: Record<string, unknown>
): LayerDescriptor => {
  const featureCollection: FeatureCollection = { type: 'FeatureCollection', features };
  return {
    id,
    label,
    type: 'GEOJSON_VECTOR',
    visible: true,
    alpha: 1,
    sourceDescriptor: {
      type: 'GEOJSON_FILE',
      __featureCollection: featureCollection,
      __fields: fieldNames.map((name) => ({ name, type: 'string' })),
      areResultsTrimmed: false,
      tooltipContent: null,
      name: label,
    },
    // Maps merges these over its own defaults, so only the overrides are listed.
    style: { type: 'VECTOR', properties: styleProperties, isTimeAware: false },
    joins: [],
  } as LayerDescriptor;
};

type Position = readonly [number, number];

const positionOf = ({ lon, lat }: GeoDevice): Position => [lon, lat];

const DEVICE_FIELDS = ['id', 'label', 'type', 'status', 'site', 'locationSource', 'approximate'];
const LINK_FIELDS = ['id', 'status', 'source', 'target', 'count'];
const CLUSTER_FIELDS = [
  'id',
  'label',
  'status',
  'memberCount',
  'countLabel',
  'members',
  'locationSource',
];

const deviceFeature = (device: GeoDevice): Feature<Point> => ({
  type: 'Feature',
  properties: {
    id: device.id,
    label: device.label,
    type: device.type,
    status: device.status,
    site: device.site ?? '',
    locationSource: device.locationSource,
    // Site-placed devices sit at their site's coordinate, not their own.
    approximate: device.locationSource === 'site' ? 'yes' : 'no',
  },
  geometry: { type: 'Point', coordinates: [...positionOf(device)] },
});

interface LocationGroup {
  key: string;
  members: GeoDevice[];
}

/** The site's name when every member is from one site; otherwise a device count. */
const groupLabel = ({ members }: LocationGroup): string => {
  const sites = new Set(members.map(({ site }) => site));
  const [onlySite] = sites;
  return sites.size === 1 && onlySite ? onlySite : `${members.length} devices`;
};

const endpointLabel = (group: LocationGroup): string =>
  group.members.length > 1 ? groupLabel(group) : group.members[0].label;

/**
 * Builds the layers for the Maps embeddable from placed devices and links.
 *
 * Devices sharing a coordinate (typically a whole site) are drawn as one cluster marker at
 * every zoom: they are at the same point, so no amount of zooming would separate them, and
 * the hover tooltip lists them. Links are merged per pair of locations, so a busy pair of
 * sites draws one arc showing the worst status, and links inside a cluster are not drawn.
 */
export const buildGeoLayers = (
  devices: readonly GeoDevice[],
  links: readonly GeoLink[],
  colors: StatusColors
): GeoLayers => {
  const groups: LocationGroup[] = [...groupByLocation(devices).entries()].map(
    ([key, members]) => ({ key, members })
  );
  const groupOf = new Map<string, LocationGroup>();
  for (const group of groups) for (const { id } of group.members) groupOf.set(id, group);

  let unplacedLinkCount = 0;
  const pairs = new Map<
    string,
    { from: LocationGroup; to: LocationGroup; statuses: GeoLink['status'][] }
  >();
  for (const link of links) {
    const from = groupOf.get(link.source);
    const to = groupOf.get(link.target);
    if (!from || !to) {
      unplacedLinkCount++;
      continue;
    }
    if (from === to) continue;
    const key = [from.key, to.key].sort().join('|');
    const pair = pairs.get(key);
    if (pair) pair.statuses.push(link.status);
    else pairs.set(key, { from, to, statuses: [link.status] });
  }

  const linkFeatures = [...pairs.entries()].map(
    ([key, { from, to, statuses }]): Feature<LineString> => ({
      type: 'Feature',
      properties: {
        id: key,
        status: worstStatus(statuses),
        source: endpointLabel(from),
        target: endpointLabel(to),
        count: statuses.length,
      },
      geometry: {
        type: 'LineString',
        coordinates: buildArc([...positionOf(from.members[0])], [...positionOf(to.members[0])]),
      },
    })
  );

  const singles = groups.filter(({ members }) => members.length === 1);
  const shared = groups.filter(({ members }) => members.length > 1);

  const clusterFeatures = shared.map((group): Feature<Point> => {
    const members: ClusterMember[] = group.members
      .slice(0, MAX_CLUSTER_MEMBERS)
      .map(({ id, label, type, status }) => ({ id, label, type, status }));
    const allFromSite = group.members.every(({ locationSource }) => locationSource === 'site');
    return {
      type: 'Feature',
      properties: {
        id: `cluster:${group.key}`,
        label: groupLabel(group),
        status: worstStatus(group.members.map(({ status }) => status)),
        memberCount: group.members.length,
        countLabel: String(group.members.length),
        members: JSON.stringify(members),
        locationSource: allFromSite ? 'site' : 'mixed',
      },
      geometry: { type: 'Point', coordinates: [...positionOf(group.members[0])] },
    };
  });

  const layers: LayerDescriptor[] = [
    geoJsonLayer(GEO_LAYER_IDS.links, 'Links', linkFeatures, LINK_FIELDS, {
      lineColor: categoricalColor('status', colors),
      lineWidth: staticSize(3),
    }),
    geoJsonLayer(
      GEO_LAYER_IDS.devices,
      'Devices',
      singles.map(({ members }) => deviceFeature(members[0])),
      DEVICE_FIELDS,
      {
        fillColor: categoricalColor('status', colors),
        lineColor: staticColor('#FFFFFF'),
        iconSize: staticSize(12),
        labelText: dynamicLabel('label'),
      }
    ),
    geoJsonLayer(GEO_LAYER_IDS.clusters, 'Clusters', clusterFeatures, CLUSTER_FIELDS, {
      fillColor: categoricalColor('status', colors),
      lineColor: staticColor('#FFFFFF'),
      iconSize: staticSize(20),
      labelText: dynamicLabel('countLabel'),
      labelColor: staticColor('#FFFFFF'),
      labelBorderColor: staticColor('#343741'),
      labelBorderSize: { options: { size: 'MEDIUM' } },
      labelSize: staticSize(14),
    }),
  ];

  return { layers, unplacedLinkCount };
};
