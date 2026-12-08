/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { GeoPoint } from '../../common';

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)$/;

const parseBounded = (raw: string, limit: number): number | undefined => {
  const text = raw.trim();
  if (!DECIMAL.test(text)) return undefined;
  const value = Number(text);
  return Math.abs(value) <= limit ? value : undefined;
};

/** Degrees as a plain decimal in [-90, 90]; anything else (blank, "N 38", 1e1) is rejected. */
export const parseLatitude = (raw: string): number | undefined => parseBounded(raw, 90);

/** Degrees as a plain decimal in [-180, 180]. */
export const parseLongitude = (raw: string): number | undefined => parseBounded(raw, 180);

/**
 * Reads a "lat, lon" pair as copied from a map application, e.g. "38.9072, -77.0369".
 * Returns undefined unless the text is exactly two valid coordinates.
 */
export const parseCoordinatePair = (raw: string): GeoPoint | undefined => {
  const parts = raw.split(/[,;\t]|\s+/).filter((part) => part !== '');
  if (parts.length !== 2) return undefined;
  const lat = parseLatitude(parts[0]);
  const lon = parseLongitude(parts[1]);
  return lat === undefined || lon === undefined ? undefined : { lat, lon };
};
