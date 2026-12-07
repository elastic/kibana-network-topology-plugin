/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

export type DeviceType = 'router' | 'switch' | 'firewall' | 'server' | 'ap' | 'unknown';
export type DeviceStatus = 'up' | 'down' | 'degraded' | 'unknown';
export type NetworkRole = 'core' | 'distribution' | 'access' | 'server';
export type InterfaceStatus = 'up' | 'down' | 'testing' | 'unknown';

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface NetworkDevice {
  id: string;
  name: string;
  ip: string;
  mac?: string;
  type: DeviceType;
  vendor?: string;
  os?: string;
  status: DeviceStatus;
  site?: string;
  building?: string;
  role?: string;
  interfaceCount: number;
  downInterfaceCount: number;
  lastSeen: string;
}

export interface DeviceInterface {
  name: string;
  id: string;
  speed: number;
  adminStatus: InterfaceStatus;
  operStatus: InterfaceStatus;
  trafficIn: number;
  trafficOut: number;
  errorsIn: number;
  errorsOut: number;
  utilization?: number;
}

export interface TopologyNode {
  id: string;
  label: string;
  ip: string;
  type: DeviceType;
  status: DeviceStatus;
  site?: string;
  role?: NetworkRole;
  x?: number;
  y?: number;
  /** false = discovered from a neighbor's ARP table only; no direct SNMP polling data */
  managed?: boolean;
  /** Location reported by the device's own SNMP data (`host.geo.location`), when present. */
  location?: GeoPoint;
}

export interface TopologyLink {
  id: string;
  source: string;
  target: string;
  sourcePort?: string;
  targetPort?: string;
  status: 'up' | 'down' | 'degraded';
  trafficVolume?: number;
  method: 'arp' | 'mac' | 'lldp' | 'cdp' | 'bgp' | 'ospf' | 'manual';
}

export interface TopologyGraph {
  nodes: TopologyNode[];
  links: TopologyLink[];
  discoveredAt: string;
  method: string;
  _debug?: {
    /** The ES query params and per-step search bodies that produced this graph. */
    request: object;
    /** Raw aggregation responses for each step. Only populated when `debug=true`. */
    response?: object;
  };
}

/**
 * Which side of the configured field pair a connections node was seen on.
 * A node that appears as both a source and a destination is 'both'.
 */
export type ConnectionRole = 'source' | 'destination' | 'both';

export interface ConnectionsNode {
  /** Field value, e.g. "10.1.2.3". Source nodes include a `{group}::` prefix when a groupField is active. */
  id: string;
  role: ConnectionRole;
  /** Total doc_count across every link touching this node */
  sessions: number;
  /** Omitted when the metric field is absent from the index */
  bytes?: number;
  packets?: number;
  /** Number of links touching this node */
  degree: number;
  /** Set on source nodes when a groupField is active; extracted from the `{group}::` id prefix. */
  group?: string;
}

export interface ConnectionsLink {
  /** `${source}→${target}` */
  id: string;
  source: string;
  target: string;
  sessions: number;
  bytes?: number;
  packets?: number;
}

export interface ConnectionsGraph {
  nodes: ConnectionsNode[];
  links: ConnectionsLink[];
  /** True if the source or fan-out caps were hit — the graph is a top-N sample */
  truncated: boolean;
  /** Elasticsearch `took`, in ms */
  took: number;
  /**
   * Always populated by the server. Contains the exact ES search body that
   * produced this result, and — when `debug=true` is passed to the API —
   * the raw aggregation buckets as well. Optional in the type for unit-test
   * compatibility (`shapeConnectionsGraph` does not set it).
   */
  _debug?: {
    request: object;
    /** Only populated when `debug=true` is included in the API request. */
    response?: object;
  };
}

export interface ConnectionsRequest {
  index: string;
  /** Aggregatable field for the left-hand side of the pair, e.g. 'source.ip' */
  srcField: string;
  /** Aggregatable field for the right-hand side of the pair, e.g. 'destination.ip' */
  dstField: string;
  from: string;
  to: string;
  /** Optional KQL, parsed server-side */
  kql?: string;
  /** JSON-serialized `Filter[]` from the search bar */
  filters?: string;
  /** Top-N sources; clamped server-side */
  maxSources: number;
  /** Top-M destinations per source; clamped server-side */
  maxDstPerSource: number;
  /** Drop links below this session count */
  minSessions: number;
  /** Optional field to distinguish same-value entities across different network contexts (e.g. observer.hostname, network.site). Source nodes are prefixed `{group}::` when set. */
  groupField?: string;
  /** Top-K groups retained in the three-level aggregation. No hard cap — oversized requests surface the ES error. */
  maxGroups?: number;
  /** When true, includes the raw ES aggregation response in `_debug.response`. */
  debug?: boolean;
}

export interface SiteHealth {
  site: string;
  deviceCount: number;
  upCount: number;
  downCount: number;
  degradedCount: number;
  worstStatus: DeviceStatus;
  topIssues: string[];
}

export interface SegmentHealth {
  /** CIDR notation, e.g. "192.168.1.0/24" */
  segment: string;
  deviceCount: number;
  upCount: number;
  downCount: number;
  degradedCount: number;
  /** ARP-discovered IPs in this subnet not being directly polled */
  discoveredCount: number;
  worstStatus: DeviceStatus;
}

export interface TopologyResponse {
  graph: TopologyGraph;
  timestamp: string;
  scope?: { site?: string; building?: string; role?: string };
}

export interface SitesResponse {
  sites: SiteHealth[];
  totalDevices: number;
  /** Unique IPs seen via ARP across all sites */
  discoveredCount: number;
  timestamp: string;
}

export interface SegmentsResponse {
  segments: SegmentHealth[];
  totalDevices: number;
  timestamp: string;
}

export interface DevicesResponse {
  devices: NetworkDevice[];
  total: number;
  page: number;
  pageSize: number;
}

export interface BGPPeerSession {
  remoteIP: string;
  remoteASN: number;
  localASN: number;
  state: string;
  prefixesReceived: number;
  prefixesSent: number;
  uptimeSeconds: number;
  inUpdates: number;
  outUpdates: number;
}

export interface OSPFNeighbor {
  neighborIP: string;
  routerID: string;
  state: string;
  areaID: string;
  priority: number;
  retransCount: number;
}

export interface DeviceDetailResponse {
  device: NetworkDevice;
  interfaces: DeviceInterface[];
  neighbors: Array<{ ip: string; mac: string }>;
  bgpPeers: BGPPeerSession[];
  ospfNeighbors: OSPFNeighbor[];
  recentEvents: Array<{ timestamp: string; message: string; level: string }>;
}

export interface SetupHealthResponse {
  indexTemplate: { installed: boolean };
  ingestPipeline: { installed: boolean };
  recentData: { hasData: boolean; deviceCount: number; siteCount: number };
  fieldCoverage: {
    interfaces: boolean;
    arpTable: boolean;
    macTable: boolean;
    ipAddrTable: boolean;
    bgpPeers: boolean;
    ospfNeighbors: boolean;
  };
}

// ── Geographic view ────────────────────────────────────────────────────────

/** Where a device's position came from, in descending precedence. */
export type LocationSource = 'device' | 'snmp' | 'site';

/** A stored coordinate for a whole site, or an override for a single device. */
export interface LocationEntry extends GeoPoint {
  kind: 'site' | 'device';
  /** Site name (`network.site`) or device name (`host.name`). */
  name: string;
}

export interface GeoDevice extends GeoPoint {
  id: string;
  label: string;
  type: DeviceType;
  status: DeviceStatus;
  site?: string;
  locationSource: LocationSource;
}

export interface GeoLink {
  id: string;
  source: string;
  target: string;
  status: 'up' | 'down' | 'degraded';
}

export interface UnplacedDevice {
  id: string;
  label: string;
  site?: string;
}

export interface GeoResponse {
  devices: GeoDevice[];
  /** Links whose endpoints are both placed. */
  links: GeoLink[];
  /** Polled devices with no resolvable location. */
  unplaced: UnplacedDevice[];
  /** Links dropped because at least one endpoint is unplaced. */
  unplacedLinkCount: number;
  /** False when the caller may not read the locations index; SNMP-reported positions still apply. */
  locationsAccessible: boolean;
  timestamp: string;
}

export interface LocationsResponse {
  entries: LocationEntry[];
}
