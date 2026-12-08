#!/usr/bin/env node
/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

// Smoke test for the Geographic Map API against the data from generate_sample_data.mjs.
//
//   node scripts/generate_sample_data.mjs <es-url> <user> <pass>   # seeds docs + locations
//   node scripts/smoke_test_geo.mjs <kibana-url> <user> <pass>     # asserts the outcome
//
// Run it within a few minutes of generating: the default window is the last 15 minutes.

const KIBANA = (process.argv[2] || 'http://localhost:5601').replace(/\/$/, '');
const USER = process.argv[3] || 'elastic';
const PASS = process.argv[4] || 'changeme';
const FROM = process.argv[5] || 'now-15m';
const AUTH = Buffer.from(`${USER}:${PASS}`).toString('base64');

// Keep in step with the fixtures in generate_sample_data.mjs.
const EXPECTED_PLACED = {
  // Stored device override beats the stale position the documents report.
  'hq-fw-01': { source: 'device', lat: 39.047, lon: -77.492 },
  // Positions reported in the documents, one per accepted geo_point format.
  'hq-ap-01': { source: 'snmp', lat: 39.0481, lon: -77.4728 }, // {lat, lon}
  'hq-ap-02': { source: 'snmp', lat: 39.0412, lon: -77.4801 }, // "lat,lon"
  'nyc-rtr-01': { source: 'snmp', lat: 40.758, lon: -73.9855 }, // [lon, lat]
  'chi-ap-01': { source: 'snmp', lat: 41.8827, lon: -87.6233 }, // WKT
  'fld-ap-01': { source: 'snmp', lat: 35.0844, lon: -106.6504 }, // in an unmapped site
  // Inherit their site's stored coordinates.
  'hq-core-rtr-01': { source: 'site', lat: 39.0438, lon: -77.4874 },
  'nyc-sw-01': { source: 'site', lat: 40.7128, lon: -74.006 },
  'chi-rtr-01': { source: 'site', lat: 41.8781, lon: -87.6298 },
};
// No position anywhere: must be listed as unplaced and never drawn.
const EXPECTED_UNPLACED = ['fld-rtr-01', 'fld-sw-01'];

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
  console.log(`${condition ? '  ok  ' : ' FAIL '} ${message}`);
};
const near = (a, b) => Math.abs(a - b) < 1e-4;

const get = async (path) => {
  const response = await fetch(`${KIBANA}${path}`, {
    headers: { Authorization: `Basic ${AUTH}`, 'kbn-xsrf': 'true' },
  });
  if (!response.ok) throw new Error(`GET ${path} → ${response.status} ${await response.text()}`);
  return response.json();
};

const main = async () => {
  console.log(`=== Geographic Map smoke test → ${KIBANA} (from ${FROM}) ===`);
  const geo = await get(`/api/network_topology/geo?from=${encodeURIComponent(FROM)}`);
  const placed = new Map(geo.devices.map((d) => [d.id, d]));
  const unplacedIds = new Set(geo.unplaced.map((d) => d.id));

  check(geo.locationsAccessible === true, 'locations index is readable');

  for (const [name, want] of Object.entries(EXPECTED_PLACED)) {
    const got = placed.get(name);
    check(
      got && got.locationSource === want.source && near(got.lat, want.lat) && near(got.lon, want.lon),
      `${name} placed from ${want.source} at ${want.lat}, ${want.lon}` +
        (got ? ` (got ${got.locationSource} ${got.lat}, ${got.lon})` : ' (not placed)')
    );
  }

  for (const name of EXPECTED_UNPLACED) {
    check(unplacedIds.has(name) && !placed.has(name), `${name} is unplaced and not drawn`);
  }

  check(
    geo.links.every((l) => placed.has(l.source) && placed.has(l.target)),
    'every returned link has both ends placed'
  );
  check(
    geo.links.every((l) => !EXPECTED_UNPLACED.includes(l.source) && !EXPECTED_UNPLACED.includes(l.target)),
    'no link touches an unplaced device'
  );
  check(geo.unplacedLinkCount >= 1, `links to unplaced devices are counted (${geo.unplacedLinkCount})`);
  check(
    geo.devices.every((d) => Math.abs(d.lat) <= 90 && Math.abs(d.lon) <= 180),
    'all coordinates are in range'
  );
  check(
    geo.devices.every((d) => !(d.lat === 0 && d.lon === 0)),
    'no device was placed at a default (0, 0)'
  );

  const stored = await get('/api/network_topology/geo/locations');
  const storedKeys = new Set(stored.entries.map((e) => `${e.kind}:${e.name}`));
  for (const key of ['site:HQ-DC1', 'site:Branch-NYC', 'site:Branch-CHI', 'device:hq-fw-01']) {
    check(storedKeys.has(key), `locations index holds ${key}`);
  }
  check(!storedKeys.has('site:Field-Unmapped'), 'Field-Unmapped has no stored coordinates');

  console.log(
    `\n${placed.size} placed, ${unplacedIds.size} unplaced, ${geo.links.length} links shown, ` +
      `${geo.unplacedLinkCount} hidden`
  );
  if (failures.length > 0) {
    console.error(`\n${failures.length} check(s) failed`);
    process.exit(1);
  }
  console.log('\nAll checks passed');
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
