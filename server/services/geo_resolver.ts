/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type {
  GeoDevice,
  GeoLink,
  GeoPoint,
  GeoResponse,
  LocationEntry,
  LocationSource,
  TopologyGraph,
  UnplacedDevice,
} from '../../common';

type ResolvedGeo = Pick<GeoResponse, 'devices' | 'links' | 'unplaced' | 'unplacedLinkCount'>;

const indexByName = (entries: readonly LocationEntry[], kind: LocationEntry['kind']) =>
  new Map(entries.filter((entry) => entry.kind === kind).map((entry) => [entry.name, entry]));

/**
 * Places each polled device and keeps the links whose two ends are both placed.
 * Precedence: device override, then the device's own SNMP-reported position, then its
 * site's coordinates. Devices known only from ARP/BGP are not polled, so they are
 * neither placed nor reported as unplaced.
 */
export const resolveGeo = (
  graph: Pick<TopologyGraph, 'nodes' | 'links'>,
  stored: readonly LocationEntry[]
): ResolvedGeo => {
  const deviceOverrides = indexByName(stored, 'device');
  const siteLocations = indexByName(stored, 'site');

  const devices: GeoDevice[] = [];
  const unplaced: UnplacedDevice[] = [];
  const placedIds = new Set<string>();

  for (const node of graph.nodes) {
    if (node.managed === false) continue;

    const candidates: Array<[LocationSource, GeoPoint | undefined]> = [
      ['device', deviceOverrides.get(node.id)],
      ['snmp', node.location],
      ['site', node.site ? siteLocations.get(node.site) : undefined],
    ];
    const resolved = candidates.find(([, point]) => point !== undefined);
    if (!resolved || !resolved[1]) {
      unplaced.push({ id: node.id, label: node.label, site: node.site });
      continue;
    }

    const [locationSource, { lat, lon }] = resolved;
    placedIds.add(node.id);
    devices.push({
      id: node.id,
      label: node.label,
      type: node.type,
      status: node.status,
      site: node.site,
      lat,
      lon,
      locationSource,
    });
  }

  const links: GeoLink[] = [];
  let unplacedLinkCount = 0;
  for (const link of graph.links) {
    if (placedIds.has(link.source) && placedIds.has(link.target)) {
      links.push({ id: link.id, source: link.source, target: link.target, status: link.status });
    } else {
      unplacedLinkCount++;
    }
  }

  return { devices, links, unplaced, unplacedLinkCount };
};
