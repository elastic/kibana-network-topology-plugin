/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { DeviceStatus, GeoPoint } from '../../common';

/**
 * Devices that share a coordinate (typically everything inheriting a site's location)
 * would draw on top of one another. The map handles them in two ways, both driven by layer
 * zoom bounds because the Maps embeddable exposes neither the zoom level nor the map instance:
 *   - at or below FAN_START_ZOOM, each shared coordinate is one cluster marker with a count;
 *   - above it, site-placed members fan out on rings around the shared coordinate.
 * A ring's offset is fixed in degrees, so it grows on screen as the user zooms in. The fan-out
 * zoom range is therefore split into bands, each with its own offsets sized for the middle of
 * that band, which keeps the on-screen spread within a factor of two of its target.
 */

export const FAN_START_ZOOM = 8;
const FAN_BAND_WIDTH = 2;
const FAN_BAND_COUNT = 5;
const MAX_ZOOM = 24;
/** Maps layer zoom bounds are inclusive at both ends, so adjacent bands need a gap. */
const ZOOM_EPSILON = 0.01;
/** MapLibre renders the world as 512px tiles at zoom 0. */
const TILE_SIZE_PX = 512;
/** Distance between neighbouring markers on a ring, and between rings, at a band's middle zoom. */
const RING_SPACING_PX = 34;

export interface ZoomBand {
  index: number;
  minZoom: number;
  maxZoom: number;
  /** Zoom the band's offsets are sized for. */
  referenceZoom: number;
}

/** Zoom range below which cluster markers are shown instead of individual devices. */
export const OVERVIEW_MAX_ZOOM = FAN_START_ZOOM;

export const FAN_BANDS: readonly ZoomBand[] = Array.from({ length: FAN_BAND_COUNT }, (_, index) => {
  const start = FAN_START_ZOOM + index * FAN_BAND_WIDTH;
  return {
    index,
    minZoom: start + ZOOM_EPSILON,
    maxZoom: index === FAN_BAND_COUNT - 1 ? MAX_ZOOM : start + FAN_BAND_WIDTH,
    referenceZoom: start + FAN_BAND_WIDTH / 2,
  };
});

/** Coordinates equal to about a metre share a key. */
export const locationKey = ({ lat, lon }: GeoPoint): string => `${lat.toFixed(5)},${lon.toFixed(5)}`;

export const groupByLocation = <T extends GeoPoint>(items: readonly T[]): Map<string, T[]> => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = locationKey(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
};

export interface PixelOffset {
  /** Pixels east of the anchor. */
  x: number;
  /** Pixels north of the anchor. */
  y: number;
}

/** Offsets for `count` markers on concentric rings: 6 on the first ring, 12 on the second, and so on. */
export const ringOffsetsPx = (count: number): PixelOffset[] => {
  const offsets: PixelOffset[] = [];
  for (let ring = 1; offsets.length < count; ring++) {
    const capacity = 6 * ring;
    const radius = ring * RING_SPACING_PX;
    // Alternate rings are rotated half a step so markers do not line up radially.
    const phase = Math.PI / 2 + (ring % 2 === 0 ? Math.PI / capacity : 0);
    for (let slot = 0; slot < capacity && offsets.length < count; slot++) {
      const angle = phase - (2 * Math.PI * slot) / capacity;
      offsets.push({ x: radius * Math.cos(angle), y: radius * Math.sin(angle) });
    }
  }
  return offsets;
};

/**
 * Moves `anchor` by a pixel offset as seen at `zoom`. Web Mercator stretches latitude by
 * 1/cos(lat), so a degree of latitude is shorter on screen near the equator than near the
 * poles; scaling by cos(lat) keeps the ring round.
 */
export const offsetPosition = (
  anchor: GeoPoint,
  { x, y }: PixelOffset,
  zoom: number
): [number, number] => {
  const degreesPerPixel = 360 / (TILE_SIZE_PX * 2 ** zoom);
  return [
    anchor.lon + x * degreesPerPixel,
    anchor.lat + y * degreesPerPixel * Math.cos((anchor.lat * Math.PI) / 180),
  ];
};

const STATUS_SEVERITY: Readonly<Record<DeviceStatus, number>> = {
  up: 0,
  unknown: 1,
  degraded: 2,
  down: 3,
};

export const worstStatus = <T extends DeviceStatus>(statuses: readonly T[]): T =>
  statuses.reduce((worst, status) =>
    STATUS_SEVERITY[status] > STATUS_SEVERITY[worst] ? status : worst
  );
