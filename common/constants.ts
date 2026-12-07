/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

export const PLUGIN_ID = 'networkTopology';
export const PLUGIN_NAME = 'Network Topology';

export const SNMP_DATA_STREAM = 'logs-snmp.topology-default';
export const DEFAULT_SNMP_INDEX = 'logs-snmp.*';
export const DEFAULT_SYSLOG_INDEX = 'logs-*,filebeat-*';
export const DEFAULT_NETFLOW_INDEX = 'netflow-*';
export const DEFAULT_METRICS_INDEX = 'metricbeat-*';

/** Flow/event indices the Connections view aggregates over by default. */
export const DEFAULT_CONNECTIONS_INDEX = `${DEFAULT_NETFLOW_INDEX},logs-*`;

export const API_BASE = '/api/network_topology';
export const API_ROUTES = {
  TOPOLOGY: `${API_BASE}/topology`,
  SITES: `${API_BASE}/sites`,
  SEGMENTS: `${API_BASE}/segments`,
  DEVICES: `${API_BASE}/devices`,
  DEVICE_DETAIL: `${API_BASE}/device`,
  INTERFACES: `${API_BASE}/interfaces`,
  HEALTH: `${API_BASE}/health`,
  SETUP_HEALTH: `${API_BASE}/setup/health`,
  CONNECTIONS: `${API_BASE}/connections`,
  GEO: `${API_BASE}/geo`,
  GEO_LOCATIONS: `${API_BASE}/geo/locations`,
} as const;

/**
 * Hidden index holding plugin-owned state: site coordinates and per-device placement
 * overrides. Access is governed by ordinary Elasticsearch index privileges, so a role
 * needs `read` (and `write` to edit) on this index.
 */
export const LOCATIONS_INDEX = '.network-topology-locations';

/** Upper bound on entries accepted in one write and returned in one read. */
export const LOCATIONS_LIMITS = {
  maxEntriesPerWrite: 5000,
  maxEntriesPerRead: 10000,
} as const;

// ── Connections view ───────────────────────────────────────────────────────
// Convenience pairs for the field selectors. The selectors stay free-form —
// any aggregatable ip/keyword/numeric field is a valid pivot.
export const CONNECTION_FIELD_PRESETS: Array<{ label: string; src: string; dst: string }> = [
  { label: 'Source IP → Destination IP', src: 'source.ip', dst: 'destination.ip' },
  { label: 'Client IP → Server IP', src: 'client.ip', dst: 'server.ip' },
  { label: 'Source IP → Destination Port', src: 'source.ip', dst: 'destination.port' },
  { label: 'Host → Destination IP', src: 'host.name', dst: 'destination.ip' },
  { label: 'User → Host', src: 'user.name', dst: 'host.name' },
];

export const CONNECTIONS_DEFAULTS = {
  srcField: 'source.ip',
  dstField: 'destination.ip',
  maxSources: 50,
  maxDstPerSource: 10,
  minSessions: 1,
  maxGroups: 10,
} as const;

/**
 * Categorical colour palette for group-coloured source nodes.
 * Dark-background friendly; chosen to be perceptually distinct at small node sizes.
 */
export const CONNECTION_GROUP_PALETTE: string[] = [
  '#1BA9F5', // vivid blue
  '#F5A623', // amber
  '#D36086', // rose
  '#9170B8', // purple
  '#00BFB3', // teal
  '#F86B63', // coral
  '#54B399', // sage green
  '#E4D234', // yellow
  '#6092C0', // steel blue
  '#C47C15', // burnt orange
  '#DB1374', // magenta
  '#70C36D', // lime green
];

// Hard ceilings applied server-side regardless of request params. maxSources ×
// maxDstPerSource bounds the link count, which is what protects Elasticsearch
// and the renderer.
export const CONNECTIONS_LIMITS = {
  maxSources: 200,
  maxDstPerSource: 25,
} as const;

/** Metric fields summed per link. Absent from the mapping → the metric is omitted. */
export const CONNECTIONS_METRIC_FIELDS = {
  bytes: 'network.bytes',
  packets: 'network.packets',
} as const;

// Node fill by which side of the pair the value was seen on. Hex (not EUI
// semantic names) because these are consumed by the canvas renderer.
export const CONNECTION_ROLE_COLORS: Record<string, string> = {
  source: '#0077CC',
  destination: '#54B399',
  both: '#9170B8',
};

/**
 * Names of the icons EUI actually ships, as a literal union.
 *
 * Typed rather than left as `string` because EuiIcon does not fail loudly on a name
 * it doesn't know — it treats the value as an image URL and renders a broken image,
 * so a typo or an icon that only exists in a newer EUI turns into a silently broken
 * device on the map. Typing it moves that failure to `yarn type-check` and the IDE.
 *
 * Imported from the `src` path because that is what EUI's bundled ambient
 * declarations are keyed on, and as `import type` so nothing reaches runtime — this
 * module is shared with the server, which must not pull in browser code.
 * `EuiIconType` is not re-exported from the package root, and the root's `IconType`
 * is widened with `| string`, which would defeat the whole point.
 */
type EuiIconName = keyof typeof import('@elastic/eui/src/components/icon/icon_map').typeToPathMap;

export const DEVICE_TYPE_CONFIG: Record<string, { color: string; icon: EuiIconName }> = {
  router: { color: '#0077CC', icon: 'node' },
  switch: { color: '#00BFB3', icon: 'layers' },
  firewall: { color: '#F5A623', icon: 'lock' },
  server: { color: '#9170B8', icon: 'compute' },
  // EUI has no 'wifi' glyph; 'securitySignal' is its radiating-signal icon and the
  // closest available match for a wireless access point.
  ap: { color: '#54B399', icon: 'securitySignal' },
  unknown: { color: '#98A2B3', icon: 'question' },
};

// A device is considered down if no SNMP data has arrived within this window.
// Default: 5 minutes — roughly 5× the standard Logstash interface polling interval (60s).
export const DEVICE_DOWN_THRESHOLD_MS = 5 * 60 * 1000;

// EUI semantic colour names for use with EUI components (EuiHealth, EuiIcon, EuiBadge, etc.).
// These adapt automatically to Kibana's light/dark/high-contrast themes.
export const STATUS_EUI_COLORS: Record<string, string> = {
  up: 'success',
  down: 'danger',
  degraded: 'warning',
  unknown: 'subdued',
};

export const BGP_EUI_COLORS: Record<string, string> = {
  Established: 'success',
  Active: 'warning',
  Connect: 'warning',
  OpenSent: 'warning',
  OpenConfirm: 'warning',
  Idle: 'danger',
  Down: 'danger',
};

export const OSPF_EUI_COLORS: Record<string, string> = {
  Full: 'success',
  '2-Way': 'success',
  Loading: 'warning',
  Exchange: 'warning',
  ExStart: 'warning',
  Init: 'warning',
  Attempt: 'danger',
  Down: 'danger',
};
