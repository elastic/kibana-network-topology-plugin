/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import type { LayerDescriptor } from '@kbn/maps-plugin/common';
import type { DeviceStatus, GeoDevice, GeoLink } from '../../common';
import {
  FAN_BANDS,
  OVERVIEW_MAX_ZOOM,
  groupByLocation,
  offsetPosition,
  ringOffsetsPx,
  worstStatus,
  type ZoomBand,
} from './geo_fan_out';

export type { GeoDevice, GeoLink };

export type StatusColors = Readonly<Record<DeviceStatus, string>>;

export interface GeoLayers {
  layers: LayerDescriptor[];
  /** Links dropped because at least one endpoint has no location. */
  unplacedLinkCount: number;
}

/** Layer ids; the tooltip uses them to tell a cluster from a device from a link. */
export const GEO_LAYER_IDS = {
  linksOverview: 'network_topology_geo_links_overview',
  links: 'network_topology_geo_links',
  devices: 'network_topology_geo_devices',
  clusters: 'network_topology_geo_clusters',
  leaders: 'network_topology_geo_leaders',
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

const LEADER_COLOR = '#98A2B3';

interface ZoomRange {
  minZoom?: number;
  maxZoom?: number;
}

const geoJsonLayer = (
  id: string,
  label: string,
  features: Feature[],
  fieldNames: string[],
  styleProperties: Record<string, unknown>,
  zoom: ZoomRange = {}
): LayerDescriptor => {
  const featureCollection: FeatureCollection = { type: 'FeatureCollection', features };
  return {
    id,
    label,
    type: 'GEOJSON_VECTOR',
    visible: true,
    alpha: 1,
    ...zoom,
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

const deviceFeature = (
  device: GeoDevice,
  position: Position,
  displaced: boolean
): Feature<Point> => ({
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
    displaced: displaced ? 'yes' : 'no',
  },
  geometry: { type: 'Point', coordinates: [...position] },
});

const linkFeature = (
  properties: Record<string, string | number>,
  from: Position,
  to: Position
): Feature<LineString> => ({
  type: 'Feature',
  properties,
  geometry: { type: 'LineString', coordinates: buildArc([...from], [...to]) },
});

const samePosition = (a: Position, b: Position): boolean => a[0] === b[0] && a[1] === b[1];

const deviceStyle = (colors: StatusColors) => ({
  fillColor: categoricalColor('status', colors),
  lineColor: staticColor('#FFFFFF'),
  iconSize: staticSize(12),
  labelText: dynamicLabel('label'),
});

const linkStyle = (colors: StatusColors) => ({
  lineColor: categoricalColor('status', colors),
  lineWidth: staticSize(3),
});

interface LocationGroup {
  key: string;
  anchor: Position;
  members: GeoDevice[];
}

/**
 * Builds the layers for the Maps embeddable from placed devices and links.
 *
 * Devices that share a coordinate are grouped. Zoomed out, each group is a single cluster
 * marker; zoomed in, its site-placed members fan out around the shared point on rings, joined
 * to it by leader lines. Members with their own position (a device override or an SNMP report)
 * are real and never move. See geo_fan_out.ts for why this is banded by zoom.
 */
export const buildGeoLayers = (
  devices: readonly GeoDevice[],
  links: readonly GeoLink[],
  colors: StatusColors
): GeoLayers => {
  const byId = new Map(devices.map((device) => [device.id, device]));
  const groups: LocationGroup[] = [...groupByLocation(devices).entries()].map(
    ([key, members]) => ({ key, anchor: positionOf(members[0]), members })
  );
  const singles = groups.filter(({ members }) => members.length === 1);
  const shared = groups.filter(({ members }) => members.length > 1);
  const groupOf = new Map<string, LocationGroup>();
  for (const group of groups) for (const { id } of group.members) groupOf.set(id, group);

  // Where each displaced device sits in each zoom band; absent means "at its real position".
  const displacedIn: Array<Map<string, Position>> = FAN_BANDS.map(() => new Map());
  for (const { anchor, members } of shared) {
    const movable = members.filter(({ locationSource }) => locationSource === 'site');
    const offsets = ringOffsetsPx(movable.length);
    for (const band of FAN_BANDS) {
      movable.forEach(({ id }, i) => {
        displacedIn[band.index].set(
          id,
          offsetPosition({ lon: anchor[0], lat: anchor[1] }, offsets[i], band.referenceZoom)
        );
      });
    }
  }
  const positionIn = (device: GeoDevice, band: ZoomBand): Position =>
    displacedIn[band.index].get(device.id) ?? positionOf(device);

  let unplacedLinkCount = 0;
  const placedLinks = links.flatMap((link) => {
    const source = byId.get(link.source);
    const target = byId.get(link.target);
    if (!source || !target) {
      unplacedLinkCount++;
      return [];
    }
    return [{ link, source, target }];
  });

  const linkFields = ['id', 'status', 'source', 'target', 'count'];
  const detailLinkFeatures = (band: ZoomBand): Feature[] =>
    placedLinks.flatMap(({ link, source, target }) => {
      const from = positionIn(source, band);
      const to = positionIn(target, band);
      if (samePosition(from, to)) return [];
      return [
        linkFeature(
          { id: link.id, status: link.status, source: source.label, target: target.label, count: 1 },
          from,
          to
        ),
      ];
    });

  const layers: LayerDescriptor[] = [];

  // Without shared coordinates nothing overlaps, so one set of layers serves every zoom.
  if (shared.length === 0) {
    layers.push(
      geoJsonLayer(
        GEO_LAYER_IDS.links,
        'Links',
        detailLinkFeatures(FAN_BANDS[0]),
        linkFields,
        linkStyle(colors)
      ),
      geoJsonLayer(
        GEO_LAYER_IDS.devices,
        'Devices',
        singles.map(({ anchor, members }) => deviceFeature(members[0], anchor, false)),
        DEVICE_FIELDS,
        deviceStyle(colors)
      )
    );
    return { layers, unplacedLinkCount };
  }

  // Zoomed out: links between clusters, merged per pair so a busy site pair draws one arc.
  const pairs = new Map<
    string,
    { from: LocationGroup; to: LocationGroup; statuses: GeoLink['status'][] }
  >();
  for (const { link, source, target } of placedLinks) {
    const from = groupOf.get(source.id);
    const to = groupOf.get(target.id);
    if (!from || !to || from === to) continue;
    const key = [from.key, to.key].sort().join('|');
    const pair = pairs.get(key);
    if (pair) pair.statuses.push(link.status);
    else pairs.set(key, { from, to, statuses: [link.status] });
  }
  const groupLabel = ({ members }: LocationGroup): string => {
    const sites = new Set(members.map(({ site }) => site));
    const [onlySite] = sites;
    return sites.size === 1 && onlySite ? onlySite : `${members.length} devices`;
  };
  layers.push(
    geoJsonLayer(
      GEO_LAYER_IDS.linksOverview,
      'Links',
      [...pairs.entries()].map(([key, { from, to, statuses }]) =>
        linkFeature(
          {
            id: key,
            status: worstStatus(statuses),
            source: from.members.length > 1 ? groupLabel(from) : from.members[0].label,
            target: to.members.length > 1 ? groupLabel(to) : to.members[0].label,
            count: statuses.length,
          },
          from.anchor,
          to.anchor
        )
      ),
      linkFields,
      linkStyle(colors),
      { maxZoom: OVERVIEW_MAX_ZOOM }
    )
  );

  // Zoomed in: one set of layers per band, with offsets sized for that band.
  for (const band of FAN_BANDS) {
    const zoom = { minZoom: band.minZoom, maxZoom: band.maxZoom };
    layers.push(
      geoJsonLayer(
        `${GEO_LAYER_IDS.links}_${band.index}`,
        'Links',
        detailLinkFeatures(band),
        linkFields,
        linkStyle(colors),
        zoom
      )
    );
  }
  for (const band of FAN_BANDS) {
    const leaderFeatures: Feature[] = shared.flatMap(({ anchor, members }) => {
      const moved = members.filter(({ id }) => displacedIn[band.index].has(id));
      if (moved.length === 0) return [];
      return [
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [...anchor] } },
        ...moved.map(
          (member): Feature => ({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [[...anchor], [...positionIn(member, band)]],
            },
          })
        ),
      ];
    });
    layers.push(
      geoJsonLayer(
        `${GEO_LAYER_IDS.leaders}_${band.index}`,
        'Fan-out lines',
        leaderFeatures,
        [],
        {
          lineColor: staticColor(LEADER_COLOR),
          lineWidth: staticSize(1),
          fillColor: staticColor(LEADER_COLOR),
          iconSize: staticSize(4),
        },
        { minZoom: band.minZoom, maxZoom: band.maxZoom }
      )
    );
  }

  layers.push(
    geoJsonLayer(
      GEO_LAYER_IDS.devices,
      'Devices',
      singles.map(({ anchor, members }) => deviceFeature(members[0], anchor, false)),
      DEVICE_FIELDS,
      deviceStyle(colors)
    )
  );
  for (const band of FAN_BANDS) {
    layers.push(
      geoJsonLayer(
        `${GEO_LAYER_IDS.devices}_${band.index}`,
        'Devices (fanned out)',
        shared.flatMap(({ members }) =>
          members.map((member) =>
            deviceFeature(
              member,
              positionIn(member, band),
              displacedIn[band.index].has(member.id)
            )
          )
        ),
        DEVICE_FIELDS,
        deviceStyle(colors),
        { minZoom: band.minZoom, maxZoom: band.maxZoom }
      )
    );
  }

  layers.push(
    geoJsonLayer(
      GEO_LAYER_IDS.clusters,
      'Clusters',
      shared.map((group): Feature<Point> => {
        const members: ClusterMember[] = group.members
          .slice(0, MAX_CLUSTER_MEMBERS)
          .map(({ id, label, type, status }) => ({ id, label, type, status }));
        return {
          type: 'Feature',
          properties: {
            id: `cluster:${group.key}`,
            label: groupLabel(group),
            status: worstStatus(group.members.map(({ status }) => status)),
            memberCount: group.members.length,
            countLabel: String(group.members.length),
            members: JSON.stringify(members),
          },
          geometry: { type: 'Point', coordinates: [...group.anchor] },
        };
      }),
      ['id', 'label', 'status', 'memberCount', 'countLabel', 'members'],
      {
        fillColor: categoricalColor('status', colors),
        lineColor: staticColor('#FFFFFF'),
        iconSize: staticSize(20),
        labelText: dynamicLabel('countLabel'),
        labelColor: staticColor('#FFFFFF'),
        labelBorderColor: staticColor('#343741'),
        labelBorderSize: { options: { size: 'MEDIUM' } },
        labelSize: staticSize(14),
      },
      { maxZoom: OVERVIEW_MAX_ZOOM }
    )
  );

  return { layers, unplacedLinkCount };
};
