/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { DeviceStatus, GeoPoint } from '../../common';

/** Coordinates equal to about a metre share a key. */
export const locationKey = ({ lat, lon }: GeoPoint): string => `${lat.toFixed(5)},${lon.toFixed(5)}`;

/**
 * Groups items that share a coordinate, typically everything inheriting a site's location.
 * Such a group cannot be told apart by zooming, so the map keeps it as one cluster marker.
 */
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
