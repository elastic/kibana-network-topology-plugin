/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { LocationEntry, SiteHealth } from '../../common';

export type LocationStatus = 'mapped' | 'unmapped';

export interface LocationRow {
  /** `${kind}:${name}`, unique across the table. */
  id: string;
  kind: LocationEntry['kind'];
  name: string;
  lat?: number;
  lon?: number;
  status: LocationStatus;
  /** Devices seen at this site in the selected time range; undefined if the site was not seen. */
  deviceCount?: number;
}

/**
 * Merges stored locations with the sites observed in the data, so a site that has devices but
 * no coordinates shows up as a row to fill in. Unmapped rows sort first, then by name.
 */
export const buildLocationRows = (
  stored: readonly LocationEntry[],
  observedSites: ReadonlyArray<Pick<SiteHealth, 'site' | 'deviceCount'>>
): LocationRow[] => {
  const deviceCounts = new Map(observedSites.map(({ site, deviceCount }) => [site, deviceCount]));
  const storedSites = new Set(stored.filter(({ kind }) => kind === 'site').map(({ name }) => name));

  const mapped = stored.map(
    ({ kind, name, lat, lon }): LocationRow => ({
      id: `${kind}:${name}`,
      kind,
      name,
      lat,
      lon,
      status: 'mapped',
      deviceCount: kind === 'site' ? deviceCounts.get(name) : undefined,
    })
  );
  const unmapped = observedSites
    .filter(({ site }) => !storedSites.has(site))
    .map(
      ({ site, deviceCount }): LocationRow => ({
        id: `site:${site}`,
        kind: 'site',
        name: site,
        status: 'unmapped',
        deviceCount,
      })
    );

  return [...unmapped, ...mapped].sort(
    (a, b) =>
      Number(b.status === 'unmapped') - Number(a.status === 'unmapped') ||
      a.name.localeCompare(b.name)
  );
};
