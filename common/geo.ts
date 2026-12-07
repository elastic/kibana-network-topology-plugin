/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { GeoPoint } from './types';

const toFiniteNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
};

/** Returns the point when it is a real position; (0, 0) is kept, since it is a valid coordinate. */
const validPoint = (lat: number | undefined, lon: number | undefined): GeoPoint | undefined => {
  if (lat === undefined || lon === undefined) return undefined;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return undefined;
  return { lat, lon };
};

const WKT_POINT = /^POINT\s*\(\s*(\S+)\s+(\S+)\s*\)$/i;

/**
 * Reads a `geo_point` as Elasticsearch returns it from `_source`, which is whatever
 * format was indexed: `{ lat, lon }`, `"lat,lon"`, `[lon, lat]`, or WKT `POINT (lon lat)`.
 * Returns undefined for anything else, including out-of-range values. Geohashes are not supported.
 */
export const parseGeoPoint = (raw: unknown): GeoPoint | undefined => {
  if (Array.isArray(raw)) {
    // GeoJSON order: longitude first.
    return raw.length >= 2 ? validPoint(toFiniteNumber(raw[1]), toFiniteNumber(raw[0])) : undefined;
  }
  if (typeof raw === 'string') {
    const wkt = WKT_POINT.exec(raw.trim());
    if (wkt) return validPoint(toFiniteNumber(wkt[2]), toFiniteNumber(wkt[1]));
    const parts = raw.split(',');
    return parts.length === 2
      ? validPoint(toFiniteNumber(parts[0]), toFiniteNumber(parts[1]))
      : undefined;
  }
  if (raw !== null && typeof raw === 'object') {
    const { lat, lon } = raw as { lat?: unknown; lon?: unknown };
    return validPoint(toFiniteNumber(lat), toFiniteNumber(lon));
  }
  return undefined;
};
